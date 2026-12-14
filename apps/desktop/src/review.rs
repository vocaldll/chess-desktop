use std::time::{Duration, Instant};

use gpui_kit::{Context, FutureExt, Task, Window, component::WindowExt};

use crate::{Desktop, Site, palette::palette};

const IMPORT_URL: &str = "https://lichess.org/paste";
pub const MAX_PGN: usize = 1_000_000;

#[derive(Default)]
pub struct Request {
    pending: Option<(String, Instant)>,
    exporting: bool,
}

impl Request {
    pub fn start(&mut self, view: &wry::WebView, url: &str) -> anyhow::Result<()> {
        let Some(game) = game_id(url) else {
            return Ok(());
        };
        let current = view.url()?;
        if game_id(&current).as_ref() != Some(&game) {
            view.load_url(url)?;
        }
        self.pending = Some((game, Instant::now()));
        self.exporting = false;
        self.loaded(view, &current);
        Ok(())
    }

    pub fn loaded(&mut self, view: &wry::WebView, url: &str) {
        let Some((game, clicked)) = &self.pending else {
            return;
        };
        if self.exporting
            || clicked.elapsed() >= Duration::from_secs(30)
            || game_id(url).as_ref() != Some(game)
        {
            return;
        }
        let script = format!("({})('{}')", include_str!("export.js"), game);
        self.exporting = view.evaluate_script(&script).is_ok();
    }

    pub fn accept(&mut self, game: &str) -> bool {
        if !self.exporting
            || !self.pending.as_ref().is_some_and(|(requested, clicked)| {
                requested == game && clicked.elapsed() < Duration::from_secs(30)
            })
        {
            return false;
        }
        *self = Self::default();
        true
    }
}

pub struct Import {
    pgn: Option<String>,
    failed: async_channel::Sender<()>,
    _timeout: Task<()>,
}

pub fn install(view: &wry::WebView, enabled: bool) -> anyhow::Result<()> {
    let script = format!(
        "({})({}, {}, {})",
        include_str!("review.js"),
        enabled,
        serde_json::to_string(include_str!("lichess.svg"))?,
        serde_json::to_string(&palette().css_variables())?
    );
    view.evaluate_script(&script)?;
    Ok(())
}

pub fn game_id(address: &str) -> Option<String> {
    let url = Site::ChessCom.allowed_url(address)?;
    if !matches!(url.host_str(), Some("www.chess.com" | "chess.com")) || url.port().is_some() {
        return None;
    }
    let path = url.path().strip_prefix("/analysis").unwrap_or(url.path());
    let mut parts = path
        .strip_prefix("/game/")?
        .trim_end_matches('/')
        .split('/');
    let first = parts.next()?;
    let id = match parts.next() {
        Some(id)
            if !first.is_empty() && first.bytes().all(|b| b.is_ascii_lowercase() || b == b'-') =>
        {
            id
        }
        None => first,
        _ => return None,
    };
    (parts.next().is_none() && !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
        .then(|| id.to_owned())
}

fn finished_game(pgn: &str) -> bool {
    pgn.len() <= MAX_PGN
        && pgn.trim_start().starts_with("[Event \"")
        && pgn.lines().any(|line| {
            matches!(
                line.trim(),
                "[Result \"1-0\"]" | "[Result \"0-1\"]" | "[Result \"1/2-1/2\"]"
            )
        })
}

impl Desktop {
    pub fn review_game(
        &mut self,
        game: String,
        pgn: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.active != Site::ChessCom
            || !self.settings.review_on_lichess
            || window.has_active_dialog(cx)
        {
            return;
        }
        let view = &self.pages[&Site::ChessCom].view;
        let current = view.read(cx).raw().url().ok().and_then(|url| game_id(&url));
        if current.as_ref() != Some(&game) {
            return;
        }
        if !finished_game(&pgn) {
            self.error = Some(
                "Could not read a finished game from Chess.com. Try opening the game again.".into(),
            );
            cx.notify();
            return;
        }
        self.select(Site::Lichess, window, cx);
        if self.active != Site::Lichess {
            return;
        }
        let view = self.pages[&Site::Lichess].view.read(cx);
        if view.raw().load_url(IMPORT_URL).is_err() {
            self.error = Some("Could not open the Lichess import page.".into());
            return;
        }
        let (failed, failure) = async_channel::bounded(1);
        let timeout = cx.spawn(async move |desktop, cx| {
            let result = failure
                .recv()
                .with_timeout(Duration::from_secs(20), cx.background_executor())
                .await;
            let _ = desktop.update(cx, |this, cx| {
                this.import = None;
                this.error = Some(if result.is_ok() {
                    "Could not submit the Lichess import form.".into()
                } else {
                    "Lichess import timed out. Check the page before trying again.".into()
                });
                cx.notify();
            });
        });
        self.import = Some(Import {
            pgn: Some(pgn),
            failed,
            _timeout: timeout,
        });
    }

    pub fn import_loaded(&mut self, url: &str, cx: &mut Context<Self>) {
        let Some(import) = &mut self.import else {
            return;
        };
        let view = self.pages[&Site::Lichess].view.read(cx).raw();
        if view.url().ok().as_deref() != Some(url) {
            return;
        }
        if import.pgn.is_some() && url != IMPORT_URL {
            return;
        }
        let Some(pgn) = import.pgn.take() else {
            self.import = None;
            if !is_imported_game(url) {
                self.error =
                    Some("Lichess could not import the game. Check the import page.".into());
            }
            return;
        };
        let script = format!(
            "({})({})",
            include_str!("import.js"),
            serde_json::to_string(&pgn).unwrap()
        );
        let failed = import.failed.clone();
        if view
            .evaluate_script_with_callback(&script, move |result| {
                if result != "true" {
                    let _ = failed.try_send(());
                }
            })
            .is_err()
        {
            self.import = None;
            self.error = Some("Could not submit the Lichess import form.".into());
        }
    }
}

fn is_imported_game(address: &str) -> bool {
    let Some(url) = Site::Lichess.allowed_url(address) else {
        return false;
    };
    let path = url
        .path()
        .strip_prefix("/game/")
        .unwrap_or(&url.path()[1..]);
    let id = path.split('/').next().unwrap_or_default();
    url.host_str() == Some("lichess.org")
        && url.port().is_none()
        && matches!(id.len(), 8 | 12)
        && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_review_click_accepts_one_matching_export() {
        let mut request = Request {
            pending: Some(("42".into(), Instant::now())),
            exporting: false,
        };
        assert!(!request.accept("42"));
        request.exporting = true;
        assert!(!request.accept("43"));
        assert!(request.accept("42"));
        assert!(!request.accept("42"));
    }

    #[test]
    fn only_chess_com_game_pages_can_request_review() {
        for path in [
            "/game/42",
            "/game/live/42?tab=review",
            "/analysis/game/daily/42",
        ] {
            assert_eq!(
                game_id(&format!("https://www.chess.com{path}")).as_deref(),
                Some("42")
            );
        }
        for url in [
            "https://example.com/game/live/42",
            "https://ads.chess.com/game/42",
            "https://www.chess.com:8888/game/42",
            "https://www.chess.com/game/live/42/extra",
            "https://www.chess.com/game/live/",
        ] {
            assert_eq!(game_id(url), None);
        }
    }

    #[test]
    fn rejects_incomplete_or_oversized_exports() {
        let pgn = "[Event \"Example\"]\r\n[Result \"1/2-1/2\"]\r\n\r\n1. e4 e5 1/2-1/2";
        assert!(finished_game(pgn));
        assert!(!finished_game(&pgn.replace("1/2-1/2", "*")));
        assert!(!finished_game("[Result \"1-0\"]"));
        assert!(!finished_game(&pgn.repeat(25_000)));
    }

    #[test]
    fn accepts_imported_games_only_on_lichess() {
        assert!(is_imported_game("https://lichess.org/AbCd1234"));
        assert!(is_imported_game("https://lichess.org/game/AbCd1234/black"));
        assert!(!is_imported_game(IMPORT_URL));
        assert!(!is_imported_game("https://example.org/AbCd1234"));
    }
}
