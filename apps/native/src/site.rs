use serde::{Deserialize, Serialize};
use url::Url;

#[derive(Clone, Copy, Default, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Site {
    #[default]
    ChessCom,
    Lichess,
}

impl Site {
    pub fn name(self) -> &'static str {
        match self {
            Self::ChessCom => "Chess.com",
            Self::Lichess => "Lichess",
        }
    }

    pub fn domain(self) -> &'static str {
        match self {
            Self::ChessCom => "chess.com",
            Self::Lichess => "lichess.org",
        }
    }

    pub fn home(self) -> &'static str {
        match self {
            Self::ChessCom => "https://www.chess.com/",
            Self::Lichess => "https://lichess.org/",
        }
    }

    pub fn address(self, input: &str) -> Option<String> {
        let value = input.trim();
        if value.is_empty() {
            return None;
        }
        let mut url = if value.starts_with('/') {
            Url::parse(self.home()).ok()?.join(value).ok()?
        } else if value.contains("://") {
            Url::parse(value).ok()?
        } else {
            Url::parse(&format!("https://{value}")).ok()?
        };
        if url.scheme() == "http" {
            url.set_scheme("https").ok()?;
        }
        self.allows(url.as_str()).then(|| url.into())
    }

    pub fn allows(self, address: &str) -> bool {
        self.allowed_url(address).is_some()
    }

    pub fn allowed_url(self, address: &str) -> Option<Url> {
        let url = Url::parse(address).ok()?;
        (url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.domain().is_some_and(|host| {
                host == self.domain()
                    || host
                        .strip_suffix(self.domain())
                        .is_some_and(|prefix| prefix.ends_with('.'))
            }))
        .then_some(url)
    }
}

#[cfg(test)]
mod tests {
    use super::Site::*;

    #[test]
    fn addresses_stay_within_the_selected_site() {
        assert_eq!(
            ChessCom.address(" /play ").as_deref(),
            Some("https://www.chess.com/play")
        );
        assert_eq!(
            Lichess.address("lichess.org/tv").as_deref(),
            Some("https://lichess.org/tv")
        );
        assert_eq!(
            Lichess.address("http://lichess.org").as_deref(),
            Some(Lichess.home())
        );
        for value in [
            "",
            "//example.org",
            "https://chess.com",
            "https://example.org@lichess.org",
            "javascript:alert(1)",
        ] {
            assert!(Lichess.address(value).is_none());
        }
    }

    #[test]
    fn each_profile_only_accepts_its_own_https_sites() {
        for site in [ChessCom, Lichess] {
            assert!(site.allows(site.home()));
        }
        assert!(ChessCom.allows("https://CHESS.com/play"));
        assert!(Lichess.allows("https://api.lichess.org/api"));
        assert!(!ChessCom.allows(Lichess.home()));
        assert!(!Lichess.allows(ChessCom.home()));
    }

    #[test]
    fn rejects_lookalikes_and_unsafe_schemes() {
        for url in [
            "https://chess.com.example.org/",
            "https://evilchess.com/",
            "https://chess.com@evil.example/",
            "http://www.chess.com/",
            "javascript:alert(1)",
            "file:///chess.com",
            "not a URL",
        ] {
            assert!(!ChessCom.allows(url), "{url}");
        }
    }
}
