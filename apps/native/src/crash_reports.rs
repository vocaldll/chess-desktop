use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use sentry::protocol::Event;

const DSN: &str = "https://b01655b5ac7e4a2cf30238248a906520@o4511889557422080.ingest.de.sentry.io/4511889566662736";

static ENABLED: AtomicBool = AtomicBool::new(false);

pub fn init(enabled: bool) -> Option<sentry::ClientInitGuard> {
    set_enabled(enabled);
    let development = std::env::var_os("SENTRY_ENABLE_IN_DEVELOPMENT").is_some_and(|v| v == "1");
    if cfg!(debug_assertions) && !development {
        return None;
    }
    let home = dirs::home_dir().map(|home| home.to_string_lossy().into_owned());
    Some(sentry::init((
        DSN,
        sentry::ClientOptions {
            release: Some(concat!("chess-desktop@", env!("CARGO_PKG_VERSION")).into()),
            environment: Some(
                if development {
                    "development"
                } else {
                    "production"
                }
                .into(),
            ),
            send_default_pii: false,
            max_breadcrumbs: 0,
            before_send: Some(Arc::new(move |event| {
                ENABLED
                    .load(Ordering::Relaxed)
                    .then(|| scrub(event, home.as_deref()))
            })),
            ..Default::default()
        },
    )))
}

pub fn set_enabled(enabled: bool) {
    ENABLED.store(enabled, Ordering::Relaxed);
}

fn scrub(mut event: Event<'static>, home: Option<&str>) -> Event<'static> {
    event.user = None;
    event.request = None;
    event.server_name = None;
    event.breadcrumbs = Default::default();
    event.extra.clear();
    event.transaction = None;
    let clean = |text: &str| {
        let text = redact_urls(text);
        match home.filter(|home| !home.is_empty()) {
            Some(home) => text.replace(home, "~"),
            None => text,
        }
    };
    event.message = event.message.as_deref().map(clean);
    for exception in &mut event.exception.values {
        exception.value = exception.value.as_deref().map(clean);
    }
    event
}

fn redact_urls(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = ["https://", "http://", "file://"]
        .iter()
        .filter_map(|scheme| rest.find(scheme))
        .min()
    {
        result.push_str(&rest[..start]);
        let end = rest[start..]
            .find(|c: char| c.is_whitespace() || "\"'<>)}]".contains(c))
            .map_or(rest.len(), |end| start + end);
        let address = &rest[start..end];
        result.push_str(&match url::Url::parse(address) {
            Ok(url) if url.scheme() == "file" => "file:///[redacted]".into(),
            Ok(url) => format!("{}/[redacted]", url.origin().ascii_serialization()),
            Err(_) => "[redacted-url]".into(),
        });
        rest = &rest[end..];
    }
    result.push_str(rest);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_drop_identifying_details() {
        let mut event = Event {
            message: Some(
                "Could not load https://www.chess.com/game/live/42?x=1 from C:\\Users\\me\\file"
                    .into(),
            ),
            server_name: Some("my-pc".into()),
            ..Default::default()
        };
        event
            .extra
            .insert("url".into(), "https://lichess.org/abc".into());
        let event = scrub(event, Some("C:\\Users\\me"));
        assert_eq!(
            event.message.as_deref(),
            Some("Could not load https://www.chess.com/[redacted] from ~\\file")
        );
        assert_eq!(event.server_name, None);
        assert!(event.extra.is_empty());
        assert_eq!(redact_urls("(file:///C:/x.txt)"), "(file:///[redacted])");
    }
}
