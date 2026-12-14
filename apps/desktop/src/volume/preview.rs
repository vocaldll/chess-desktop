use std::{
    io::Cursor,
    sync::mpsc::{self, Receiver, Sender},
    thread,
    time::{Duration, Instant},
};

use rodio::{
    ChannelCount, Decoder, DeviceSinkBuilder, Player, SampleRate, Source, mixer::Mixer,
    source::UniformSourceIterator,
};

use crate::Site;

const INTERVAL: Duration = Duration::from_millis(300);

#[derive(Default)]
pub struct Preview {
    last: Option<(Site, u8, Instant)>,
    output: Option<Sender<(Site, u8)>>,
}

impl Preview {
    pub fn play(&mut self, site: Site, percent: u8, dragging: bool) {
        if percent == 0 {
            if self.last.take().is_none() {
                return;
            }
        } else {
            if let Some((previous, level, time)) = self.last
                && site == previous
                && time.elapsed() < INTERVAL
                && (dragging || level == percent)
            {
                return;
            }
            self.last = Some((site, percent, Instant::now()));
        }
        let output = self.output.get_or_insert_with(|| {
            let (send, receive) = mpsc::channel();
            thread::spawn(move || playback(receive));
            send
        });
        let _ = output.send((site, percent));
    }
}

fn sound(site: Site, percent: u8) -> anyhow::Result<impl Source> {
    let bytes: &[u8] = match site {
        Site::ChessCom => include_bytes!("../../resources/chesscom-move.mp3"),
        Site::Lichess => include_bytes!("../../resources/lichess-move.mp3"),
    };
    Ok(Decoder::new_mp3(Cursor::new(bytes))?.amplify(f32::from(percent) / 100.))
}

fn start_preview(
    mixer: &Mixer,
    channels: ChannelCount,
    sample_rate: SampleRate,
    source: impl Source + Send + 'static,
) -> Player {
    // The mixer reads the format on connection. An empty queue reports mono at 48 kHz.
    let (player, queue) = Player::new();
    player.append(UniformSourceIterator::new(source, channels, sample_rate));
    mixer.add(queue);
    player
}

fn playback(requests: Receiver<(Site, u8)>) {
    while let Ok(mut request) = requests.recv() {
        if request.1 == 0 {
            continue;
        }
        let Ok(mut stream) = DeviceSinkBuilder::from_default_device()
            .and_then(|device| device.open_sink_or_fallback())
        else {
            continue;
        };
        stream.log_on_drop(false);
        loop {
            // Device startup can outlast a drag. Only play the latest level.
            while let Ok(latest) = requests.try_recv() {
                request = latest;
            }
            let (site, percent) = request;
            if percent == 0 {
                break;
            }
            let Ok(source) = sound(site, percent) else {
                break;
            };
            let config = stream.config();
            let _player = start_preview(
                stream.mixer(),
                config.channel_count(),
                config.sample_rate(),
                source,
            );
            let Ok(next) = requests.recv_timeout(Duration::from_secs(2)) else {
                break;
            };
            request = next;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Site::{ChessCom, Lichess};
    use rodio::mixer::mixer;

    #[test]
    fn preview_preserves_the_move_sound_at_the_device_rate() {
        let stereo = ChannelCount::new(2).unwrap();
        for hz in [48_000, 44_100, 96_000] {
            let rate = SampleRate::new(hz).unwrap();
            for site in [ChessCom, Lichess] {
                let (direct, reference) = mixer(stereo, rate);
                direct.add(sound(site, 100).unwrap());
                let (output, mut preview) = mixer(stereo, rate);
                let _player = start_preview(&output, stereo, rate, sound(site, 100).unwrap());
                for (index, sample) in reference.enumerate() {
                    assert_eq!(
                        preview.next(),
                        Some(sample),
                        "{} at {hz} Hz, sample {index}",
                        site.name()
                    );
                }
            }
        }
    }

    #[test]
    fn both_move_sounds_decode_and_follow_slider_gain() {
        let samples = |site, level| sound(site, level).unwrap().collect::<Vec<_>>();
        let chess = samples(ChessCom, 100);
        let lichess = samples(Lichess, 100);
        assert!(chess != lichess);
        for (site, full) in [(ChessCom, chess), (Lichess, lichess)] {
            assert!(full.iter().any(|sample| sample.abs() > 0.01));
            let half = samples(site, 50);
            assert_eq!(half.len(), full.len());
            assert!(half.iter().zip(full).all(|(a, b)| *a == b * 0.5));
        }
    }

    #[test]
    fn drag_limits_repeats_but_release_and_mute_take_effect_immediately() {
        let (output, requests) = mpsc::channel();
        let mut preview = Preview {
            last: None,
            output: Some(output),
        };
        preview.play(ChessCom, 50, true);
        preview.play(ChessCom, 60, true);
        preview.play(ChessCom, 60, false);
        preview.play(ChessCom, 60, false);
        preview.play(Lichess, 60, true);
        preview.play(Lichess, 0, true);
        preview.play(Lichess, 0, false);
        preview.play(Lichess, 60, false);
        assert!(requests.try_iter().eq([
            (ChessCom, 50),
            (ChessCom, 60),
            (Lichess, 60),
            (Lichess, 0),
            (Lichess, 60)
        ]));
    }
}
