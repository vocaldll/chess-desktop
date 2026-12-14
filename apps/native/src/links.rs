use gpui_kit::{Context, Window, component::WindowExt};
use url::Url;

use crate::{Desktop, Site};

pub const REPOSITORY_URL: &str = "https://github.com/vocaldll/chess-desktop";

pub fn web_url(address: &str) -> Option<Url> {
    let url = Url::parse(address).ok()?;
    let credentials = !url.username().is_empty() || url.password().is_some();
    (matches!(url.scheme(), "http" | "https") && url.host_str().is_some() && !credentials)
        .then_some(url)
}

fn external(site: Site, address: &str) -> Option<Url> {
    if site.allows(address) {
        return None;
    }
    web_url(address).or_else(|| {
        Url::parse(address)
            .ok()
            .filter(|url| url.scheme() == "mailto" && !url.path().is_empty())
    })
}

impl Desktop {
    pub fn open_link(
        &self,
        site: Site,
        address: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.active != site || window.has_active_dialog(cx) {
            return;
        }
        let view = &self.pages[&site].view;
        if site.allows(&address) {
            let _ = view.read(cx).raw().load_url(&address);
        } else if let Some(url) = external(site, &address) {
            cx.open_url(url.as_str());
        }
    }

    #[cfg(not(target_os = "macos"))]
    pub fn open_in_browser(&self, address: &str, cx: &mut Context<Self>) {
        if let Some(url) = web_url(address) {
            cx.open_url(url.as_str());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_hand_off_external_web_and_email_links() {
        for address in [
            "https://lichess.org/study",
            "http://example.org/",
            "mailto:me@example.org",
        ] {
            assert!(external(Site::ChessCom, address).is_some());
        }
        for address in [
            "https://www.chess.com/a",
            "file:///test",
            "javascript:void(0)",
            "data:text/html,test",
            "custom://host/",
            "https://name@example.org/",
        ] {
            assert!(external(Site::ChessCom, address).is_none(), "{address}");
        }
    }
}
