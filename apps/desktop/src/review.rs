use std::time::Duration;

use gpui_kit::{Context, Task, Window, component::WindowExt};
use gpui_webview::WebView;
use wry::{NewWindowResponse, PermissionResponse, WebViewBuilder};

use crate::{Desktop, Site, palette::palette};

pub const IMPORT_TIMEOUT: Duration = Duration::from_secs(20);
pub const IMPORT_URL: &str = "https://lichess.org/paste";
pub const MAX_PGN: usize = 1_000_000;

pub struct Import {
    stage: Stage,
    source_url: String,
    _timeout: Task<()>,
}

enum Stage {
    Exporting(String),
    ExportingHistory { _task: Task<()> },
    LoadingForm(String),
    Submitting,
    LoadingGame(String),
}

impl Stage {
    fn accepts_page_export(&self, game: &str) -> bool {
        matches!(self, Self::Exporting(expected) if expected == game)
    }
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

fn export_history(
    context: &mut wry::WebContext,
    url: &str,
    game: String,
    script: &str,
    window: &mut Window,
    cx: &mut Context<Desktop>,
) -> anyhow::Result<Task<()>> {
    let (sender, receiver) = async_channel::bounded(1);
    let on_load = format!(
        "if (window === window.top) window.addEventListener('load', () => {{ {script} }}, {{once: true}})"
    );
    let builder = WebViewBuilder::new_with_web_context(context)
        .with_visible(false)
        .with_focused(false)
        .with_initialization_script(include_str!("volume.js"))
        .with_initialization_script(on_load)
        .with_navigation_handler(|url| Site::ChessCom.allows(&url))
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_permission_handler(|_| PermissionResponse::Deny)
        .with_download_started_handler(|_, _| false)
        .with_ipc_handler(move |request| {
            if game_id(&request.uri().to_string()).as_ref() == Some(&game) {
                let pgn = request.into_body();
                let _ = sender.try_send(if pgn.len() <= MAX_PGN {
                    pgn
                } else {
                    String::new()
                });
            }
        });
    let export = WebView::build(builder, window, cx)?;
    // Chess.com only creates Share in a rendering document. Keep it outside the window.
    let size = window.viewport_size();
    let width = f32::from(size.width);
    export.set_bounds(wry::Rect {
        position: wry::dpi::LogicalPosition::new(-width - 1., 0.).into(),
        size: wry::dpi::LogicalSize::new(width, f32::from(size.height)).into(),
    })?;
    export.set_visible(true)?;
    export.raw().load_url(url)?;
    let task = cx.spawn_in(window, async move |desktop, cx| {
        let Ok(pgn) = receiver.recv().await else {
            return;
        };
        drop(export);
        let _ = desktop.update_in(cx, |this, window, cx| {
            this.submit_export(pgn, window, cx);
        });
    });
    Ok(task)
}

impl Desktop {
    pub fn start_review(
        &mut self,
        url: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> anyhow::Result<()> {
        if self.active != Site::ChessCom
            || !self.settings.review_on_lichess
            || self.import.is_some()
            || window.has_active_dialog(cx)
        {
            return Ok(());
        }
        let Some(game) = game_id(url) else {
            return Ok(());
        };
        if self
            .pages
            .get(&Site::Lichess)
            .is_some_and(|page| page.status.is_some_and(|status| status.playing))
        {
            self.review_error("Finish your Lichess game before starting a review.", cx);
            return Ok(());
        }
        let page = self.pages.get_mut(&Site::ChessCom).unwrap();
        let view = page.view.read(cx).raw();
        let source_url = view.url()?;
        let script = format!("({})('{}')", include_str!("export.js"), game);
        let stage = if game_id(&source_url).as_ref() == Some(&game) {
            view.evaluate_script(&script)?;
            Stage::Exporting(game)
        } else {
            let task = export_history(&mut page.context, url, game, &script, window, cx)?;
            Stage::ExportingHistory { _task: task }
        };
        let timeout = cx.spawn(async move |desktop, cx| {
            cx.background_executor().timer(IMPORT_TIMEOUT).await;
            let _ = desktop.update(cx, |this, cx| {
                this.fail_import("Lichess review timed out.", cx);
            });
        });
        self.import = Some(Import {
            stage,
            source_url,
            _timeout: timeout,
        });
        self.review_progress(cx);
        Ok(())
    }

    pub fn review_game(
        &mut self,
        game: &str,
        pgn: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if let Some(import) = &self.import
            && import.stage.accepts_page_export(game)
        {
            self.submit_export(pgn, window, cx);
        }
    }

    fn review_source_active(&self, window: &mut Window, cx: &mut Context<Self>) -> bool {
        let Some(import) = &self.import else {
            return false;
        };
        let source = self.pages[&Site::ChessCom].view.read(cx).raw().url();
        source.is_ok_and(|url| url == import.source_url)
            && self.active == Site::ChessCom
            && self.settings.review_on_lichess
            && !self.closing
            && self.tour.is_none()
            && !window.has_active_dialog(cx)
    }

    fn submit_export(&mut self, pgn: String, window: &mut Window, cx: &mut Context<Self>) {
        if !self.review_source_active(window, cx) {
            self.import = None;
            self.clear_review_progress(cx);
            return;
        }
        if !finished_game(&pgn) {
            self.fail_import("Could not read a finished game from Chess.com.", cx);
            return;
        }
        if let Err(error) = self.prepare_page(Site::Lichess, Some(IMPORT_URL), window, cx) {
            eprintln!("Could not open the Lichess import page: {error}");
            self.fail_import("Could not open the Lichess import page.", cx);
            return;
        }
        self.import.as_mut().unwrap().stage = Stage::LoadingForm(pgn);
    }

    pub fn fail_import(&mut self, message: &str, cx: &mut Context<Self>) {
        self.import = None;
        self.review_error(message, cx);
        self.unload_background_site(cx);
    }

    pub fn import_result(&mut self, url: &str, cx: &mut Context<Self>) {
        let Some(import) = &mut self.import else {
            return;
        };
        if !matches!(import.stage, Stage::Submitting) {
            return;
        }
        let view = self.pages[&Site::Lichess].view.read(cx).raw();
        if view.url().ok().as_deref() != Some(IMPORT_URL) {
            return;
        }
        if let Some(game) = imported_game_id(url) {
            let script = format!("location.replace({})", serde_json::to_string(url).unwrap());
            if view.evaluate_script(&script).is_ok() {
                import.stage = Stage::LoadingGame(game);
                return;
            }
        }
        self.fail_import("Could not submit the Lichess import form.", cx);
    }

    pub fn import_loaded(&mut self, url: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(import) = &mut self.import else {
            return;
        };
        let view = self.pages[&Site::Lichess].view.read(cx).raw();
        if view.url().ok().as_deref() != Some(url) {
            return;
        }
        match &import.stage {
            Stage::Exporting(_) | Stage::ExportingHistory { .. } => {}
            Stage::LoadingForm(pgn) if url == IMPORT_URL => {
                let script = format!(
                    "({})({})",
                    include_str!("import.js"),
                    serde_json::to_string(pgn).unwrap()
                );
                import.stage = Stage::Submitting;
                if view.evaluate_script(&script).is_err() {
                    self.fail_import("Could not submit the Lichess import form.", cx);
                }
            }
            Stage::LoadingGame(expected) if imported_game_id(url).as_ref() == Some(expected) => {
                // A failed WebView2 navigation also fires the finished event.
                let (sender, receiver) = async_channel::bounded(1);
                let result = view.evaluate_script_with_callback(
                    "!!document.querySelector('main.analyse, cg-board')",
                    move |json| {
                        let _ = sender.try_send(json == "true");
                    },
                );
                if result.is_err() {
                    self.fail_import("Could not load the Lichess review.", cx);
                    return;
                }
                let game = expected.clone();
                cx.spawn_in(window, async move |desktop, cx| {
                    let ready = receiver.recv().await.unwrap_or(false);
                    let _ = desktop.update_in(cx, |this, window, cx| {
                        this.finish_import(&game, ready, window, cx);
                    });
                })
                .detach();
            }
            Stage::Submitting if url == IMPORT_URL => {}
            _ => self.fail_import("Could not load the Lichess review.", cx),
        }
    }

    fn finish_import(
        &mut self,
        game: &str,
        ready: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(import) = &self.import else { return };
        if !matches!(&import.stage, Stage::LoadingGame(expected) if expected == game) {
            return;
        }
        if !ready {
            self.fail_import("Could not load the Lichess review.", cx);
            return;
        }
        let show = self.review_source_active(window, cx);
        self.import = None;
        self.clear_review_progress(cx);
        if show {
            self.select(Site::Lichess, window, cx);
        } else {
            self.unload_background_site(cx);
        }
    }
}

fn imported_game_id(address: &str) -> Option<String> {
    let url = Site::Lichess.allowed_url(address)?;
    let path = url
        .path()
        .strip_prefix("/game/")
        .unwrap_or(&url.path()[1..]);
    let id = path.split('/').next().unwrap_or_default();
    (url.host_str() == Some("lichess.org")
        && url.port().is_none()
        && matches!(id.len(), 8 | 12)
        && id.bytes().all(|b| b.is_ascii_alphanumeric()))
    .then(|| id[..8].to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_requested_game_can_supply_a_page_export() {
        let stage = Stage::Exporting("42".into());
        assert!(!stage.accepts_page_export("43"));
        assert!(stage.accepts_page_export("42"));
        assert!(!Stage::LoadingForm(String::new()).accepts_page_export("42"));
        assert!(
            !Stage::ExportingHistory {
                _task: Task::ready(())
            }
            .accepts_page_export("42")
        );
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
        let id = imported_game_id("https://lichess.org/AbCd1234");
        assert_eq!(id.as_deref(), Some("AbCd1234"));
        assert_eq!(
            imported_game_id("https://lichess.org/game/AbCd1234/black"),
            id
        );
        assert_eq!(imported_game_id("https://lichess.org/AbCd1234wxyz"), id);
        assert_ne!(imported_game_id("https://lichess.org/game/1234AbCd"), id);
        assert_eq!(imported_game_id(IMPORT_URL), None);
        assert_eq!(imported_game_id("https://example.org/AbCd1234"), None);
    }
}
