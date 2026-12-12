use std::{
    io, thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use anyhow::{Result, bail, ensure};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    sync::watch,
    time::{Instant, sleep, sleep_until, timeout},
};
use uuid::Uuid;

use crate::{Site, activity::Activity};

const CLIENT_ID: &str = "1534631869575073923";
const RETRY: Duration = Duration::from_secs(15);
const MIN_UPDATE: Duration = Duration::from_secs(4);
const HANDSHAKE: u32 = 0;
const FRAME: u32 = 1;
const CLOSE: u32 = 2;
const PING: u32 = 3;
const PONG: u32 = 4;

// Only these two enums cross from the webview into the Discord worker.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Presence(pub Site, pub Activity);

impl Presence {
    fn payload(self, start: u64) -> Value {
        let Self(site, activity) = self;
        let details = match activity {
            Activity::Browsing => "Browsing",
            Activity::Looking => "Looking for a game",
            Activity::Playing => "Playing a game",
            Activity::Watching => "Watching a game",
            Activity::Reviewing => "Reviewing a game",
            Activity::Puzzles => "Solving puzzles",
            Activity::Lesson => "Taking a lesson",
            Activity::Analysis => "Analyzing a position",
            Activity::Openings => "Studying openings",
        };
        let asset = match site {
            Site::ChessCom => "chesscom",
            Site::Lichess => "lichess",
        };
        json!({
            "details": details,
            "state": site.name(),
            "assets": { "large_image": asset, "large_text": site.name() },
            "timestamps": { "start": start },
            "buttons": [{ "label": "Chess Desktop", "url": "https://chessdesktop.app" }]
        })
    }
}

fn set_activity(activity: Value) -> Value {
    json!({
        "cmd": "SET_ACTIVITY",
        "nonce": Uuid::new_v4().to_string(),
        "args": { "pid": std::process::id(), "activity": activity }
    })
}

#[derive(Default)]
pub struct Discord {
    worker: Option<(watch::Sender<Option<Presence>>, thread::JoinHandle<()>)>,
}

impl Discord {
    pub fn update(&mut self, presence: Option<Presence>) -> io::Result<()> {
        if let Some((tx, _)) = &self.worker {
            tx.send_if_modified(|current| {
                let changed = *current != presence;
                *current = presence;
                changed
            });
        } else if presence.is_some() {
            let (tx, rx) = watch::channel(presence);
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()?;
            let worker = thread::Builder::new()
                .name("discord".into())
                .spawn(move || runtime.block_on(run(rx, connect)))?;
            self.worker = Some((tx, worker));
        }
        Ok(())
    }
}

impl Drop for Discord {
    fn drop(&mut self) {
        if let Some((tx, worker)) = self.worker.take() {
            drop(tx);
            let _ = worker.join();
        }
    }
}

#[cfg(windows)]
async fn connect() -> io::Result<tokio::net::windows::named_pipe::NamedPipeClient> {
    use tokio::net::windows::named_pipe::ClientOptions;
    for index in 0..10 {
        if let Ok(pipe) = ClientOptions::new().open(format!(r"\\?\pipe\discord-ipc-{index}")) {
            return Ok(pipe);
        }
    }
    Err(io::ErrorKind::NotFound.into())
}

#[cfg(unix)]
async fn connect() -> io::Result<tokio::net::UnixStream> {
    use std::{env, path::PathBuf};
    use tokio::net::UnixStream;
    let base = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
        .into_iter()
        .find_map(env::var_os)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/tmp"));
    for directory in ["", "snap.discord", "app/com.discordapp.Discord"] {
        for index in 0..10 {
            let path = base.join(directory).join(format!("discord-ipc-{index}"));
            if let Ok(socket) = UnixStream::connect(path).await {
                return Ok(socket);
            }
        }
    }
    Err(io::ErrorKind::NotFound.into())
}

async fn send(writer: &mut (impl AsyncWrite + Unpin), op: u32, body: &[u8]) -> Result<()> {
    let mut frame = Vec::with_capacity(8 + body.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&u32::try_from(body.len())?.to_le_bytes());
    frame.extend_from_slice(body);
    timeout(Duration::from_millis(500), writer.write_all(&frame)).await??;
    Ok(())
}

async fn read(reader: &mut (impl AsyncRead + Unpin)) -> Result<(u32, Vec<u8>)> {
    let op = reader.read_u32_le().await?;
    let len = reader.read_u32_le().await?;
    ensure!(len <= 1024 * 1024, "Oversized Discord frame");
    let mut body = vec![0; len as usize];
    reader.read_exact(&mut body).await?;
    Ok((op, body))
}

async fn handshake(stream: &mut (impl AsyncRead + AsyncWrite + Unpin)) -> Result<()> {
    let hello = json!({ "v": 1, "client_id": CLIENT_ID });
    send(stream, HANDSHAKE, hello.to_string().as_bytes()).await?;
    loop {
        let (op, body) = read(stream).await?;
        match op {
            PING => send(stream, PONG, &body).await?,
            FRAME if serde_json::from_slice::<Value>(&body)?["evt"] == "READY" => return Ok(()),
            _ => bail!("Discord rejected the handshake"),
        }
    }
}

async fn run<S, F>(mut updates: watch::Receiver<Option<Presence>>, mut open: impl FnMut() -> F)
where
    S: AsyncRead + AsyncWrite + Unpin,
    F: Future<Output = io::Result<S>>,
{
    while updates.has_changed().is_ok() && updates.wait_for(Option::is_some).await.is_ok() {
        let mut start = None;
        loop {
            let attempt = async {
                let mut stream = open().await?;
                handshake(&mut stream).await?;
                Ok::<_, anyhow::Error>(stream)
            };
            let result = tokio::select! {
                _ = updates.wait_for(Option::is_none) => break,
                result = timeout(Duration::from_secs(5), attempt) => result,
            };
            if let Ok(Ok(stream)) = result {
                let start = *start.get_or_insert_with(|| {
                    SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_secs()
                });
                if publish(stream, &mut updates, start).await.is_ok() {
                    break;
                }
            }
            tokio::select! {
                _ = updates.wait_for(Option::is_none) => break,
                _ = sleep(RETRY) => {}
            }
        }
    }
}

async fn publish(
    stream: impl AsyncRead + AsyncWrite + Unpin,
    updates: &mut watch::Receiver<Option<Presence>>,
    start: u64,
) -> Result<()> {
    let (mut reader, mut writer) = tokio::io::split(stream);
    let mut last = None;
    let mut next = Instant::now();
    loop {
        // Keep a partially read frame alive when an activity update wins the race.
        let mut incoming = std::pin::pin!(read(&mut reader));
        loop {
            let current = *updates.borrow_and_update();
            let Some(current) = current.filter(|_| updates.has_changed().is_ok()) else {
                send(
                    &mut writer,
                    FRAME,
                    set_activity(Value::Null).to_string().as_bytes(),
                )
                .await?;
                return Ok(());
            };
            tokio::select! {
                _ = updates.changed() => continue,
                frame = &mut incoming => {
                    let (op, body) = frame?;
                    match op {
                        PING => send(&mut writer, PONG, &body).await?,
                        CLOSE => bail!("Discord disconnected"),
                        _ => {}
                    }
                    break;
                }
                _ = sleep_until(next), if Some(current) != last => {
                    let activity = set_activity(current.payload(start));
                    send(&mut writer, FRAME, activity.to_string().as_bytes()).await?;
                    last = Some(current);
                    next = Instant::now() + MIN_UPDATE;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{DuplexStream, duplex};

    const BROWSING: Presence = Presence(Site::ChessCom, Activity::Browsing);

    async fn ready(server: &mut DuplexStream) {
        let (op, body) = read(server).await.unwrap();
        assert_eq!(op, HANDSHAKE);
        assert_eq!(
            serde_json::from_slice::<Value>(&body).unwrap(),
            json!({"client_id": CLIENT_ID, "v": 1})
        );
        send(server, FRAME, br#"{"evt":"READY"}"#).await.unwrap();
    }

    async fn activity(server: &mut DuplexStream) -> Value {
        let (op, body) = read(server).await.unwrap();
        assert_eq!(op, FRAME);
        let command = serde_json::from_slice::<Value>(&body).unwrap();
        assert_eq!(command["cmd"], "SET_ACTIVITY");
        command["args"]["activity"].clone()
    }

    #[tokio::test(start_paused = true)]
    async fn sends_only_latest_activity_and_clears_on_disable() {
        let (client, mut server) = duplex(4096);
        let (tx, mut rx) = watch::channel(Some(BROWSING));
        let task = tokio::spawn(async move { publish(client, &mut rx, 123).await });
        let first = activity(&mut server).await;
        assert_eq!(first["assets"]["large_image"], "chesscom");
        assert_eq!(first["timestamps"]["start"], 123);
        assert_eq!(first["buttons"][0]["url"], "https://chessdesktop.app");
        tx.send(Some(BROWSING)).unwrap();
        assert!(timeout(MIN_UPDATE, read(&mut server)).await.is_err());
        tx.send(Some(Presence(Site::ChessCom, Activity::Playing)))
            .unwrap();
        assert_eq!(activity(&mut server).await["details"], "Playing a game");
        tx.send(Some(BROWSING)).unwrap();
        assert!(
            timeout(Duration::from_secs(3), read(&mut server))
                .await
                .is_err()
        );
        tx.send(Some(Presence(Site::Lichess, Activity::Puzzles)))
            .unwrap();
        let latest = activity(&mut server).await;
        assert_eq!(latest["details"], "Solving puzzles");
        assert_eq!(latest["state"], "Lichess");
        assert_eq!(latest["assets"]["large_image"], "lichess");
        tx.send(None).unwrap();
        assert!(activity(&mut server).await.is_null());
        task.await.unwrap().unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn changing_activity_does_not_discard_a_partial_ping() {
        let (client, mut server) = duplex(4096);
        let (tx, mut rx) = watch::channel(Some(BROWSING));
        let task = tokio::spawn(async move { publish(client, &mut rx, 123).await });
        activity(&mut server).await;
        server.write_u32_le(PING).await.unwrap();
        tokio::task::yield_now().await;
        tx.send(Some(Presence(Site::Lichess, Activity::Lesson)))
            .unwrap();
        assert_eq!(activity(&mut server).await["details"], "Taking a lesson");
        server.write_u32_le(4).await.unwrap();
        server.write_all(b"ping").await.unwrap();
        assert_eq!(read(&mut server).await.unwrap(), (PONG, b"ping".to_vec()));
        drop(tx);
        task.await.unwrap().unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn reconnects_while_idle_and_clears_on_shutdown() {
        let (tx, rx) = watch::channel(None);
        let (servers, mut connections) = tokio::sync::mpsc::unbounded_channel();
        let task = tokio::spawn(async move {
            run(rx, || {
                let (client, server) = duplex(4096);
                servers.send(server).unwrap();
                std::future::ready(Ok(client))
            })
            .await
        });
        assert!(timeout(RETRY, connections.recv()).await.is_err());
        tx.send(Some(BROWSING)).unwrap();
        let mut server = connections.recv().await.unwrap();
        ready(&mut server).await;
        let initial = activity(&mut server).await;
        send(&mut server, PING, b"ping").await.unwrap();
        assert_eq!(read(&mut server).await.unwrap(), (PONG, b"ping".to_vec()));
        send(&mut server, CLOSE, b"{}").await.unwrap();
        assert!(
            timeout(Duration::from_secs(14), connections.recv())
                .await
                .is_err()
        );
        let mut next = connections.recv().await.unwrap();
        ready(&mut next).await;
        assert_eq!(activity(&mut next).await, initial);
        drop(tx);
        assert!(activity(&mut next).await.is_null());
        task.await.unwrap();
    }

    #[tokio::test]
    async fn rejects_failed_handshakes_and_oversized_frames() {
        let (mut client, mut server) = duplex(256);
        send(&mut server, FRAME, br#"{"evt":"ERROR"}"#)
            .await
            .unwrap();
        assert!(handshake(&mut client).await.is_err());
        server.write_u32_le(FRAME).await.unwrap();
        server.write_u32_le(u32::MAX).await.unwrap();
        assert!(read(&mut client).await.is_err());
    }
}
