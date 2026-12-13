use std::time::Duration;

use gpui_kit::{AsyncApp, Entity, FutureExt};
use gpui_webview::WebView;
use serde::Deserialize;
use url::Url;

use crate::Site;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Activity {
    Browsing,
    Looking,
    Playing,
    Watching,
    Reviewing,
    Puzzles,
    Lesson,
    Analysis,
    Openings,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Route {
    Page(Activity),
    Game(GameKind),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum GameKind {
    ChessCom,
    Archive,
    Solo,
    Lichess,
    LichessPlayer,
}

impl Route {
    fn from_url(site: Site, url: &Url) -> Self {
        use Activity::*;
        use Route::*;
        let mut path = url.path().trim_start_matches('/').split('/');
        let first = path.next().unwrap_or_default();
        let second = path.next().unwrap_or_default();
        let third = path.next().unwrap_or_default();
        let numeric = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());

        match site {
            Site::ChessCom => match first {
                "play" if matches!(second, "computer" | "coach") => Game(GameKind::Solo),
                "play" if matches!(third, "watch" | "tournaments") => Page(Browsing),
                "play" | "variants" => Page(Looking),
                "game" if numeric(second) || (second == "daily" && numeric(third)) => {
                    Game(GameKind::ChessCom)
                }
                "game" if numeric(third) => Game(GameKind::Archive),
                "analysis" if second == "game" => Page(Reviewing),
                "games" if second == "archive" => Page(Browsing),
                "games" | "analysis" => Page(Analysis),
                "lessons" if second == "learn-the-openings" => Page(Openings),
                "lessons"
                | "learn"
                | "courses"
                | "classroom"
                | "train"
                | "practice"
                | "vision"
                | "endgames"
                | "learn-how-to-play-chess" => Page(Lesson),
                "events" if !second.is_empty() => Page(Watching),
                "tv" | "computer-chess-championship" => Page(Watching),
                "puzzles" | "solo-chess" | "daily" => Page(Puzzles),
                "votechess" => Page(Playing),
                _ => Page(Browsing),
            },
            Site::Lichess => match first {
                "training" if second == "coordinate" => Page(Lesson),
                "training" | "puzzle" | "storm" | "racer" | "streak" => Page(Puzzles),
                "analysis" | "study" | "editor" | "paste" | "importer" => Page(Analysis),
                "opening" => Page(Openings),
                "tv" => Page(Watching),
                "broadcast" | "relay" if !second.is_empty() => Page(Watching),
                "learn" | "practice" | "coordinate" => Page(Lesson),
                id if id.bytes().all(|b| b.is_ascii_alphanumeric())
                    && id
                        .bytes()
                        .any(|b| b.is_ascii_uppercase() || b.is_ascii_digit()) =>
                {
                    match id.len() {
                        8 => Game(GameKind::Lichess),
                        12 => Game(GameKind::LichessPlayer),
                        _ => Page(Browsing),
                    }
                }
                _ => Page(Browsing),
            },
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    #[default]
    Unknown,
    Playing,
    Spectating,
    Finished,
    Aborted,
}

#[derive(Default)]
pub struct Detector {
    last_path: String,
    roles: RoleTracker,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Status {
    pub activity: Activity,
    pub playing: bool,
}

impl Detector {
    pub async fn detect(
        &mut self,
        site: Site,
        view: &Entity<WebView>,
        cx: &AsyncApp,
    ) -> Option<Status> {
        let current_url = || view.read_with(cx, |view, _| view.raw().url().ok());
        let address = current_url()?;
        let url = site.allowed_url(&address)?;
        if self.last_path != url.path() {
            self.roles = RoleTracker::default();
            self.last_path = url.path().to_owned();
        }
        match Route::from_url(site, &url) {
            Route::Page(activity) => Some(Status {
                activity,
                playing: false,
            }),
            Route::Game(game) => {
                let role = probe(view, cx).await;
                if current_url()? != address {
                    return None;
                }
                self.roles.observe(role).map(|role| Status {
                    activity: game.activity(role),
                    playing: game.playing(role),
                })
            }
        }
    }
}

pub async fn ongoing(site: Site, view: &Entity<WebView>, cx: &AsyncApp) -> bool {
    let url = view.read_with(cx, |view, _| view.raw().url().ok());
    let Some(url) = url.and_then(|url| site.allowed_url(&url)) else {
        return false;
    };
    match Route::from_url(site, &url) {
        Route::Game(game) => game.playing(probe(view, cx).await),
        Route::Page(_) => false,
    }
}

async fn probe(view: &Entity<WebView>, cx: &AsyncApp) -> Role {
    let (sender, receiver) = async_channel::bounded(1);
    let result = view.read_with(cx, |view, _| {
        view.raw()
            .evaluate_script_with_callback(include_str!("game-role.js"), move |json| {
                let _ = sender.try_send(serde_json::from_str(&json).unwrap_or_default());
            })
    });
    if result.is_err() {
        return Role::Unknown;
    }
    match receiver
        .recv()
        .with_timeout(Duration::from_secs(2), cx.background_executor())
        .await
    {
        Ok(Ok(role)) => role,
        _ => Role::Unknown,
    }
}

impl GameKind {
    fn playing(self, role: Role) -> bool {
        role == Role::Playing || (self == Self::LichessPlayer && role == Role::Unknown)
    }

    fn activity(self, role: Role) -> Activity {
        use Activity::*;
        match (self, role) {
            (_, Role::Playing) => Playing,
            (_, Role::Finished) => Reviewing,
            (Self::Solo, _) => Looking,
            (Self::Archive, _) | (Self::LichessPlayer, Role::Spectating) => Reviewing,
            (_, Role::Aborted) => Browsing,
            (Self::Lichess, _) | (_, Role::Spectating) => Watching,
            (_, Role::Unknown) => Playing,
        }
    }
}

/// Board controls can disappear briefly during a move or while the site renders.
#[derive(Default)]
struct RoleTracker {
    confirmed: Option<Role>,
    non_player: u8,
    unknown: u8,
}

impl RoleTracker {
    fn observe(&mut self, role: Role) -> Option<Role> {
        use Role::*;
        if role == Unknown {
            self.non_player = 0;
            self.unknown = self.unknown.saturating_add(1);
            if self.unknown >= 3 && self.confirmed.is_none() {
                self.confirmed = Some(Unknown);
            }
            return self.confirmed;
        }
        self.unknown = 0;
        if role == Playing {
            self.non_player = 0;
        } else {
            self.non_player = self.non_player.saturating_add(1);
            if self.non_player < 2 {
                return self.confirmed;
            }
        }
        self.confirmed = Some(match (self.confirmed, role) {
            (Some(Playing | Finished), Spectating) => Finished,
            (Some(Aborted), Spectating) => Aborted,
            _ => role,
        });
        self.confirmed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Activity::*;
    use Site::*;

    fn route(site: Site, path: &str) -> Route {
        Route::from_url(site, &Url::parse(site.home()).unwrap().join(path).unwrap())
    }

    #[test]
    fn classifies_pages_without_probing_the_board() {
        for (site, path, expected) in [
            (ChessCom, "/play/online", Looking),
            (ChessCom, "/play/online/watch", Browsing),
            (ChessCom, "/analysis/game/live/123", Reviewing),
            (ChessCom, "/lessons/learn-the-openings", Openings),
            (ChessCom, "/puzzles?theme=forks", Puzzles),
            (ChessCom, "/game/live/", Browsing),
            (Lichess, "/training", Puzzles),
            (Lichess, "/training/coordinate", Lesson),
            (Lichess, "/study/Ab12Cd34", Analysis),
            (Lichess, "/broadcast/event", Watching),
            (Lichess, "/abcdefgh", Browsing),
            (Lichess, "/settings", Browsing),
        ] {
            assert_eq!(route(site, path), Route::Page(expected), "{path}");
        }
    }

    #[test]
    fn game_status_depends_on_route_and_board_controls() {
        for (site, path, unknown, spectator) in [
            (ChessCom, "/play/computer", Looking, Looking),
            (ChessCom, "/game/live/123", Reviewing, Reviewing),
            (ChessCom, "/game/daily/456", Playing, Watching),
            (Lichess, "/Ab12Cd34/black", Watching, Watching),
            (Lichess, "/Ab12Cd34Ef56", Playing, Reviewing),
        ] {
            let Route::Game(game) = route(site, path) else {
                panic!("{path}")
            };
            assert_eq!(game.activity(Role::Unknown), unknown);
            assert_eq!(game.activity(Role::Spectating), spectator);
            assert_eq!(game.activity(Role::Playing), Playing);
            assert_eq!(game.activity(Role::Finished), Reviewing);
        }
        assert_eq!(GameKind::LichessPlayer.activity(Role::Aborted), Browsing);
    }

    #[test]
    fn protect_players_but_not_spectators_or_finished_games() {
        for game in [
            GameKind::ChessCom,
            GameKind::Archive,
            GameKind::Solo,
            GameKind::Lichess,
            GameKind::LichessPlayer,
        ] {
            assert!(game.playing(Role::Playing));
            for role in [Role::Spectating, Role::Aborted, Role::Finished] {
                assert!(!game.playing(role));
            }
            assert_eq!(game.playing(Role::Unknown), game == GameKind::LichessPlayer);
        }
    }

    #[test]
    fn waits_for_board_readiness_and_keeps_confirmed_roles() {
        let mut tracker = RoleTracker::default();
        assert_eq!(tracker.observe(Role::Unknown), None);
        assert_eq!(tracker.observe(Role::Unknown), None);
        assert_eq!(tracker.observe(Role::Unknown), Some(Role::Unknown));
        assert_eq!(tracker.observe(Role::Spectating), Some(Role::Unknown));
        assert_eq!(tracker.observe(Role::Spectating), Some(Role::Spectating));
        for _ in 0..3 {
            assert_eq!(tracker.observe(Role::Unknown), Some(Role::Spectating));
        }
    }

    #[test]
    fn transient_missing_controls_do_not_end_a_game() {
        use Role::{Finished, Playing, Spectating, Unknown};
        let mut tracker = RoleTracker::default();
        assert_eq!(tracker.observe(Unknown), None);
        assert_eq!(tracker.observe(Playing), Some(Playing));
        assert_eq!(tracker.observe(Spectating), Some(Playing));
        assert_eq!(tracker.observe(Unknown), Some(Playing));
        assert_eq!(tracker.observe(Spectating), Some(Playing));
        assert_eq!(tracker.observe(Spectating), Some(Finished));
    }
}
