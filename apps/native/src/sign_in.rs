use gpui_kit::{
    Context, Window,
    component::{WindowExt, link::Link},
    prelude::*,
    px,
};

use crate::{Desktop, Site, titlebar::CenterOnPage};

const HELP_URL: &str = "https://support.chess.com/en/articles/15905869-i-signed-up-with-google-facebook-or-apple-how-do-i-log-in";
const ACCOUNT_URL: &str = "https://www.chess.com/settings/account";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Provider {
    Google,
    Facebook,
    Apple,
}

pub fn provider(site: Site, address: &str) -> Option<Provider> {
    if site != Site::ChessCom {
        return None;
    }
    let url = site.allowed_url(address)?;
    if !matches!(url.host_str(), Some("www.chess.com" | "chess.com")) || url.port().is_some() {
        return None;
    }
    match url.path().trim_end_matches('/') {
        "/login/google" => Some(Provider::Google),
        "/login-facebook" => Some(Provider::Facebook),
        "/login/apple" => Some(Provider::Apple),
        _ => None,
    }
}

impl Provider {
    fn instructions(self) -> String {
        let name = match self {
            Self::Google => "Google",
            Self::Facebook => "Facebook",
            Self::Apple => "Apple",
        };
        let mut steps = format!(
            "Add a Chess.com password to use this app. You can still sign in with {name} in your browser.\n\n\
             1. Open account settings and sign in with {name} if asked.\n\
             2. Under Settings → All Settings → Account, add an email address and a Chess.com password.\n\
             3. Log in here with your Chess.com username and new password."
        );
        if self == Self::Apple {
            steps.push_str("\n\nIf you chose Hide My Email, use your Chess.com username so you don't need to look up your Apple relay address.");
        }
        steps
    }
}

impl Desktop {
    pub fn sign_in_help(&self, provider: Provider, window: &mut Window, cx: &mut Context<Self>) {
        if self.active != Site::ChessCom || window.has_active_dialog(cx) {
            return;
        }
        let view = self.pages[&Site::ChessCom].view.clone();
        view.update(cx, |view, _| view.hide());
        window.open_alert_dialog(cx, move |alert, _, _| {
            let view = view.clone();
            alert
                .confirm()
                .center_on_page()
                .width(px(480.))
                .title("Sign in to Chess.com")
                .description(provider.instructions())
                .child(
                    Link::new("sign-in-guide")
                        .href(HELP_URL)
                        .child("View Chess.com guide"),
                )
                .cancel_text("Back to login")
                .ok_text("Open account settings")
                .on_ok(|_, _, cx| {
                    cx.open_url(ACCOUNT_URL);
                    true
                })
                .on_close(move |_, _, cx| view.update(cx, |view, _| view.show()))
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_provider_links_on_the_chess_com_login_page() {
        for (path, expected) in [
            ("/login/google", Provider::Google),
            ("/login-facebook", Provider::Facebook),
            ("/login/apple", Provider::Apple),
        ] {
            let url = format!("https://www.chess.com{path}");
            assert_eq!(provider(Site::ChessCom, &url), Some(expected));
            assert_eq!(provider(Site::Lichess, &url), None);
            assert_eq!(provider(Site::ChessCom, &format!("{url}/redirect")), None);
        }
        assert_eq!(
            provider(Site::ChessCom, "https://chess.com/login/apple/?next=/play"),
            Some(Provider::Apple)
        );
    }

    #[test]
    fn leaves_other_logins_and_untrusted_urls_alone() {
        for address in [
            "https://www.chess.com/login",
            "https://www.chess.com/login-facebook-check",
            "https://www.chess.com/forum/google",
            "http://www.chess.com/login/google",
            "https://www.chess.com.example.org/login/google",
            "https://www.chess.com:8000/login/google",
        ] {
            assert_eq!(provider(Site::ChessCom, address), None, "{address}");
        }
    }
}
