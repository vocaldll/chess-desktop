use std::{io::Read, time::Duration};

use anyhow::Result;
use gpui_kit::{
    Context, SharedString, Window,
    component::{
        WindowExt,
        link::Link,
        text::{TextView, TextViewStyle},
    },
    div,
    prelude::*,
    px,
};
use serde::Deserialize;

use crate::{Desktop, links::REPOSITORY_URL, titlebar::CenterOnPage, updates};

const VERSION: &str = env!("CARGO_PKG_VERSION");

pub struct Notes {
    version: SharedString,
    markdown: SharedString,
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    body: Option<String>,
}

/// GitHub appends a compare link that means nothing inside the app.
fn release_notes(body: &str) -> Option<String> {
    let notes = body.split("**Full Changelog**").next()?.trim_end();
    let notes = notes.strip_suffix("---").unwrap_or(notes).trim();
    (!notes.is_empty()).then(|| notes.to_owned())
}

/// Fetches the notes of `release`, a tag such as `tags/v1.0.0` or `latest`.
/// A missing release or one without notes gives `None`.
fn fetch(release: &str) -> Result<Option<Notes>> {
    let repository = REPOSITORY_URL.replace("https://github.com/", "https://api.github.com/repos/");
    let response = updates::client(Duration::from_secs(15))?
        .get(format!("{repository}/releases/{release}"))
        .header("Accept", "application/vnd.github+json")
        .send()?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let mut text = String::new();
    response
        .error_for_status()?
        .take(256 * 1024)
        .read_to_string(&mut text)?;
    let release: GitHubRelease = serde_json::from_str(&text)?;
    Ok(release
        .body
        .as_deref()
        .and_then(release_notes)
        .map(|markdown| Notes {
            version: release.tag_name.trim_start_matches('v').to_owned().into(),
            markdown: markdown.into(),
        }))
}

/// Electron versions kept their data here, so finding it means this launch is an upgrade.
fn upgraded_from_electron() -> bool {
    dirs::config_dir().is_some_and(|dir| dir.join("Chess Desktop").join("state.json").exists())
}

impl Desktop {
    pub fn start_whats_new(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if cfg!(debug_assertions) {
            return;
        }
        match self.session.last_version.as_deref() {
            Some(VERSION) => return,
            Some(_) => {}
            None if upgraded_from_electron() => {}
            None => return self.mark_whats_new_seen(),
        }
        let notes = cx.background_spawn(async { fetch(&format!("tags/v{VERSION}")) });
        cx.spawn_in(window, async move |desktop, cx| {
            let result = notes.await;
            let _ = desktop.update_in(cx, |this, window, cx| match result {
                Ok(Some(notes)) => this.offer_whats_new(notes, window, cx),
                Ok(None) => this.mark_whats_new_seen(),
                // Offline, so try again next launch.
                Err(error) => eprintln!("Could not load the release notes: {error:#}"),
            });
        })
        .detach();
    }

    pub fn offer_whats_new(&mut self, notes: Notes, window: &mut Window, cx: &mut Context<Self>) {
        if self.tour.is_some() {
            self.whats_new = Some(notes);
            return;
        }
        if self.closing || window.has_active_dialog(cx) {
            return;
        }
        self.mark_whats_new_seen();
        self.show_whats_new(notes, window, cx);
    }

    fn mark_whats_new_seen(&mut self) {
        self.session.last_version = Some(VERSION.into());
        self.session.save();
    }

    fn show_whats_new(&self, notes: Notes, window: &mut Window, cx: &mut Context<Self>) {
        let view = self.pages.get(&self.active).map(|page| page.view.clone());
        if let Some(view) = &view {
            view.update(cx, |view, _| view.hide());
        }
        let desktop = cx.entity();
        window.open_alert_dialog(cx, move |alert, _, _| {
            let desktop = desktop.clone();
            alert
                .center_on_page()
                .width(px(560.))
                .title(
                    div()
                        .text_lg()
                        .child(format!("What's new in v{}", notes.version)),
                )
                .child(
                    div()
                        .id("whats-new")
                        .max_h(px(420.))
                        .overflow_y_scroll()
                        .child(
                            TextView::markdown("whats-new-notes", notes.markdown.clone())
                                .style(TextViewStyle::default().heading_font_size(|_, _| px(15.))),
                        ),
                )
                .child(
                    div().pt_2().child(
                        Link::new("whats-new-release")
                            .href(format!("{REPOSITORY_URL}/releases/tag/v{}", notes.version))
                            .child("View on GitHub"),
                    ),
                )
                .ok_text("Got it")
                .on_close(move |_, _, cx| desktop.update(cx, |this, cx| this.show_current_page(cx)))
        });
    }

    #[cfg(debug_assertions)]
    pub fn preview_whats_new(&self, window: &mut Window, cx: &mut Context<Self>) {
        let notes = cx.background_spawn(async { fetch("latest") });
        cx.spawn_in(window, async move |desktop, cx| {
            let result = notes.await;
            let _ = desktop.update_in(cx, |this, window, cx| {
                this.error = match result {
                    Ok(Some(notes)) => return this.show_whats_new(notes, window, cx),
                    Ok(None) => Some("The latest release has no notes.".into()),
                    Err(error) => Some(format!("Could not load the release notes: {error:#}")),
                };
                cx.notify();
            });
        })
        .detach();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_notes_drop_the_compare_footer() {
        let body = "## Fixes\r\n- Fixed dragging\r\n\r\n---\r\n**Full Changelog**: https://github.com/o/r/compare/v0.8.3...v0.8.4";
        assert_eq!(
            release_notes(body).as_deref(),
            Some("## Fixes\r\n- Fixed dragging")
        );
        assert_eq!(
            release_notes("## Fixes\n- One").as_deref(),
            Some("## Fixes\n- One")
        );
        assert_eq!(
            release_notes("**Full Changelog**: https://example.com"),
            None
        );
        assert_eq!(release_notes("  \n"), None);
    }
}
