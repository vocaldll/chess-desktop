use gpui_kit::{Context, Window, component::WindowExt, px};

use crate::{Desktop, Site};

const HELP_URL: &str = "https://support.chess.com/en/articles/15905869-i-signed-up-with-google-facebook-or-apple-how-do-i-log-in";

pub fn is_google_login(site: Site, address: &str) -> bool {
    site == Site::ChessCom
        && site.allowed_url(address).is_some_and(|url| {
            matches!(url.host_str(), Some("www.chess.com" | "chess.com"))
                && url.port().is_none()
                && url.path().trim_end_matches('/') == "/login/google"
        })
}

impl Desktop {
    pub fn google_sign_in_help(&self, window: &mut Window, cx: &mut Context<Self>) {
        if self.active != Site::ChessCom || window.has_active_dialog(cx) {
            return;
        }
        let view = self.pages[&Site::ChessCom].view.clone();
        view.update(cx, |view, _| view.hide());
        window.open_alert_dialog(cx, move |alert, _, _| {
            let view = view.clone();
            alert
                .confirm()
                .centered()
                .width(px(460.))
                .title("Sign in to Chess.com")
                .description(concat!(
                    "Google sign-in requires a browser. You can keep using Google and add a Chess.com password for this app.\n\n",
                    "1. Sign in to Chess.com with Google in your browser.\n",
                    "2. Go to Settings → All Settings → Account and add an email address and password.\n",
                    "3. Return here and log in with that email and password."
                ))
                .cancel_text("Back to login")
                .ok_text("Open Chess.com guide")
                .on_ok(|_, _, cx| {
                    cx.open_url(HELP_URL);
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
    fn intercepts_only_the_chess_com_google_sign_in_link() {
        let login = "https://www.chess.com/login/google";
        assert!(is_google_login(Site::ChessCom, login));
        assert!(is_google_login(
            Site::ChessCom,
            "https://chess.com/login/google/?next=/play"
        ));
        assert!(!is_google_login(Site::Lichess, login));
        for address in [
            "https://www.chess.com/login",
            "https://www.chess.com/login/apple",
            "https://www.chess.com/login/google/redirect",
            "https://www.chess.com/forum/google",
            "http://www.chess.com/login/google",
            "https://www.chess.com.example.org/login/google",
            "https://www.chess.com:8000/login/google",
        ] {
            assert!(!is_google_login(Site::ChessCom, address), "{address}");
        }
    }
}
