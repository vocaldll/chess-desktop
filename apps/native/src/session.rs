use std::{collections::HashMap, fs};

use gpui_kit::{
    App, Bounds, Pixels, Size, WindowBounds, WindowOptions, component::TitleBar, point, px, size,
};
use serde::{Deserialize, Serialize};

use crate::{Site, settings::data_dir};

#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Session {
    pub active: Site,
    pages: HashMap<Site, String>,
    window: Option<Placement>,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
struct Placement {
    bounds: Bounds<Pixels>,
    maximized: bool,
}

fn minimum_size() -> Size<Pixels> {
    size(px(1024.), px(720.))
}

impl Placement {
    fn restore(self, area: Bounds<Pixels>) -> WindowBounds {
        let size = self.bounds.size.min(&area.size).max(&minimum_size());
        let last = point(area.right() - size.width, area.bottom() - size.height);
        let origin = if area.contains(&self.bounds.center()) {
            self.bounds
                .origin
                .clamp(&area.origin, &last.max(&area.origin))
        } else {
            // The previous monitor may have been disconnected.
            Bounds::centered_at(area.center(), size)
                .origin
                .max(&area.origin)
        };
        let bounds = Bounds::new(origin, size);
        if self.maximized {
            WindowBounds::Maximized(bounds)
        } else {
            WindowBounds::Windowed(bounds)
        }
    }
}

impl Session {
    pub fn remember_window(&mut self, window: WindowBounds) {
        self.window = Some(Placement {
            bounds: window.get_bounds(),
            maximized: matches!(window, WindowBounds::Maximized(_)),
        });
    }

    pub fn window_options(&self, cx: &App) -> WindowOptions {
        let mut options = WindowOptions {
            window_min_size: Some(minimum_size()),
            window_bounds: Some(WindowBounds::centered(None, size(px(1280.), px(820.)), cx)),
            ..TitleBar::window_options()
        };
        if let Some(saved) = self.window
            && let Some(display) = cx
                .displays()
                .into_iter()
                .find(|display| display.bounds().contains(&saved.bounds.center()))
                .or_else(|| cx.primary_display())
        {
            options.display_id = Some(display.id());
            options.window_bounds = Some(saved.restore(display.visible_bounds()));
        }
        options
    }

    pub fn load() -> Self {
        data_dir()
            .ok()
            .and_then(|dir| fs::read(dir.join("session.json")).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) {
        if let Err(error) = self.write() {
            eprintln!("Could not save the window session: {error}");
        }
    }

    fn write(&self) -> anyhow::Result<()> {
        let dir = data_dir()?;
        let temp = dir.join("session.json.tmp");
        fs::write(&temp, serde_json::to_vec_pretty(self)?)?;
        fs::rename(temp, dir.join("session.json"))?;
        Ok(())
    }

    pub fn start_url(&self, site: Site) -> &str {
        self.pages
            .get(&site)
            .map(String::as_str)
            .filter(|url| restorable(site, url))
            .unwrap_or(site.home())
    }

    pub fn remember(&mut self, site: Site, address: &str) -> bool {
        if self.pages.get(&site).is_some_and(|url| url == address) || !restorable(site, address) {
            return false;
        }
        self.pages.insert(site, address.to_owned());
        true
    }
}

fn restorable(site: Site, address: &str) -> bool {
    let Some(url) = site.allowed_url(address) else {
        return false;
    };
    // Login redirects can contain one-time codes, even on an allowed host.
    let sensitive = |key: &str| {
        matches!(
            key.to_ascii_lowercase().as_str(),
            "login"
                | "login-facebook"
                | "logout"
                | "signin"
                | "auth"
                | "oauth"
                | "callback"
                | "password"
                | "reset"
                | "token"
                | "access_token"
                | "id_token"
                | "code"
                | "session"
        )
    };
    !url.path().split('/').any(sensitive)
        && !url.query_pairs().any(|(key, _)| sensitive(&key))
        && !url
            .fragment()
            .is_some_and(|fragment| fragment.contains('='))
}

#[cfg(test)]
mod tests {
    use super::*;
    use Site::*;

    #[test]
    fn maximized_windows_keep_their_normal_bounds_on_a_secondary_display() {
        let display = Bounds::new(point(px(-1920.), px(0.)), size(px(1920.), px(1040.)));
        let bounds = Bounds::new(point(px(-1800.), px(40.)), size(px(1200.), px(800.)));
        let mut session = Session::default();
        for state in [
            WindowBounds::Maximized(bounds),
            WindowBounds::Windowed(bounds),
        ] {
            session.remember_window(state);
            let loaded: Session =
                serde_json::from_slice(&serde_json::to_vec(&session).unwrap()).unwrap();
            assert_eq!(loaded.window.unwrap().restore(display), state);
        }
    }

    #[test]
    fn missing_displays_and_changed_resolutions_keep_the_title_bar_reachable() {
        let display = Bounds::new(point(px(0.), px(0.)), size(px(1366.), px(768.)));
        let mut saved = Placement {
            bounds: Bounds::new(point(px(-1920.), px(0.)), size(px(800.), px(600.))),
            maximized: false,
        };
        assert_eq!(
            saved.restore(display).get_bounds(),
            Bounds::centered_at(display.center(), minimum_size())
        );
        saved.bounds = Bounds::new(point(px(-100.), px(-20.)), size(px(1600.), px(900.)));
        assert_eq!(saved.restore(display).get_bounds(), display);
    }

    #[test]
    fn restores_each_site_independently_and_skips_sign_in_redirects() {
        let mut session = Session::default();
        let chess = "https://www.chess.com/analysis/game/live/42?tab=review";
        let lichess = "https://lichess.org/study/Ab12Cd34#12";
        assert!(session.remember(ChessCom, chess));
        assert!(!session.remember(ChessCom, chess));
        assert!(session.remember(Lichess, lichess));
        for url in [
            lichess,
            "https://www.chess.com/login",
            "https://www.chess.com/login-facebook",
            "https://www.chess.com/?code=example",
            "https://chess.com/#access_token=example",
        ] {
            assert!(!session.remember(ChessCom, url));
        }
        let restored: Session =
            serde_json::from_slice(&serde_json::to_vec(&session).unwrap()).unwrap();
        assert_eq!(restored.start_url(ChessCom), chess);
        assert_eq!(restored.start_url(Lichess), lichess);
    }

    #[test]
    fn older_sessions_start_on_chess_com_until_the_user_switches() {
        let mut session: Session = serde_json::from_str(r#"{"pages":{}}"#).unwrap();
        assert!(session.active == ChessCom);
        session.active = Lichess;
        let restored: Session =
            serde_json::from_slice(&serde_json::to_vec(&session).unwrap()).unwrap();
        assert!(restored.active == Lichess);
    }

    #[test]
    fn rejects_off_site_addresses_in_saved_state() {
        let session: Session =
            serde_json::from_str(r#"{"pages":{"lichess":"https://lichess.org.example.com/"}}"#)
                .unwrap();
        assert_eq!(session.start_url(Lichess), Lichess.home());
        assert_eq!(session.start_url(ChessCom), ChessCom.home());
    }
}
