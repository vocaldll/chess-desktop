use std::{io::Read, time::Duration};

use anyhow::Result;
use gpui_kit::{
    App, Context, Entity,
    component::{Disableable, Sizable, button::Button},
    prelude::*,
};
use semver::Version;
use serde::Deserialize;

use crate::{Desktop, links::REPOSITORY_URL};

const LATEST_RELEASE: &str = "https://api.github.com/repos/vocaldll/chess-desktop/releases/latest";

pub enum Status {
    Idle,
    Checking,
    Current,
    Available(Version),
    Failed,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
}

fn newer_version(current: &str, tag: &str) -> Result<Option<Version>> {
    let installed = Version::parse(current)?;
    let latest = Version::parse(tag.strip_prefix('v').unwrap_or(tag))?;
    Ok((latest.pre.is_empty() && latest.cmp_precedence(&installed).is_gt()).then_some(latest))
}

fn check() -> Result<Option<Version>> {
    let response = reqwest::blocking::Client::builder()
        .user_agent(concat!("chess-desktop/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(10))
        .https_only(true)
        .build()?
        .get(LATEST_RELEASE)
        .header("Accept", "application/vnd.github+json")
        .send()?
        .error_for_status()?;
    let mut body = Vec::new();
    response.take(1024 * 1024).read_to_end(&mut body)?;
    let release: Release = serde_json::from_slice(&body)?;
    newer_version(env!("CARGO_PKG_VERSION"), &release.tag_name)
}

impl Desktop {
    fn check_for_updates(&mut self, cx: &mut Context<Self>) {
        match self.update_status {
            Status::Checking => return,
            Status::Available(_) => {
                cx.open_url(&format!("{REPOSITORY_URL}/releases/latest"));
                return;
            }
            _ => {}
        }
        self.update_status = Status::Checking;
        cx.notify();
        let result = cx.background_spawn(async { check() });
        cx.spawn(async move |desktop, cx| {
            let status = match result.await {
                Ok(Some(version)) => Status::Available(version),
                Ok(None) => Status::Current,
                Err(error) => {
                    eprintln!("Could not check for updates: {error:#}");
                    Status::Failed
                }
            };
            let _ = desktop.update(cx, |this, cx| {
                this.update_status = status;
                cx.notify();
            });
        })
        .detach();
    }
}

pub fn button(desktop: &Entity<Desktop>, cx: &App) -> Button {
    let status = &desktop.read(cx).update_status;
    let (label, tooltip) = match status {
        Status::Idle => ("Check for updates".into(), "Check GitHub for a new release"),
        Status::Checking => ("Checking…".into(), "Checking for updates"),
        Status::Current => ("Up to date".into(), "Check again"),
        Status::Available(version) => (
            format!("View v{version}"),
            "Open the latest release on GitHub",
        ),
        Status::Failed => ("Try again".into(), "Couldn’t check for updates"),
    };
    let desktop = desktop.clone();
    Button::new("check-for-updates")
        .outline()
        .small()
        .label(label)
        .tooltip(tooltip)
        .disabled(matches!(status, Status::Checking))
        .when(!matches!(status, Status::Checking), |button| {
            button.cursor_pointer()
        })
        .on_click(move |_, _, cx| desktop.update(cx, |this, cx| this.check_for_updates(cx)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_newer_stable_releases_are_offered() {
        for tag in ["v0.8.4", "v1.0.0", "1.0.0+build.2", "v2.0.0-beta.1"] {
            assert_eq!(newer_version("1.0.0", tag).unwrap(), None, "{tag}");
        }
        assert_eq!(
            newer_version("1.9.0", "v1.10.0").unwrap(),
            Some(Version::new(1, 10, 0))
        );
        assert!(newer_version("1.0.0", "invalid").is_err());
    }
}
