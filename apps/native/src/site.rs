use url::Url;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub enum Site {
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

    pub fn allows(self, address: &str) -> bool {
        let Ok(url) = Url::parse(address) else {
            return false;
        };
        url.scheme() == "https"
            && url.domain().is_some_and(|host| {
                host == self.domain()
                    || host
                        .strip_suffix(self.domain())
                        .is_some_and(|prefix| prefix.ends_with('.'))
            })
    }
}

#[cfg(test)]
mod tests {
    use super::Site::*;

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
