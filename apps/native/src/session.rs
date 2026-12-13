use std::{collections::HashMap, fs};

use serde::{Deserialize, Serialize};

use crate::{Site, settings::data_dir};

#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Session {
    pub active: Site,
    pages: HashMap<Site, String>,
}

impl Session {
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
