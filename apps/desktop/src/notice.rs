use std::{
    path::Path,
    time::{Duration, Instant},
};

use gpui_kit::Context;
use serde::Serialize;

use crate::{Desktop, Site, palette::palette, shortcuts::Command};

const DURATION: Duration = Duration::from_secs(4);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Icon {
    SoundOn,
    SoundOff,
    Pin,
    PinOff,
    SiteSwitch,
    Fullscreen,
    Download,
    Review,
    Alert,
}

#[derive(Clone, Debug, Serialize)]
pub struct Notice {
    icon: Icon,
    title: String,
    keys: Vec<String>,
    action: String,
}

pub struct Shown {
    site: Site,
    since: Instant,
    notice: Notice,
}

#[derive(Serialize)]
struct Script<'a> {
    #[serde(flatten)]
    notice: &'a Notice,
    duration: u128,
    zoom: f64,
}

impl Desktop {
    fn notice(
        &self,
        icon: Icon,
        title: impl Into<String>,
        command: Command,
        action: impl Into<String>,
    ) -> Notice {
        Notice {
            icon,
            title: title.into(),
            keys: self.shortcuts.label(command).into_iter().collect(),
            action: action.into(),
        }
    }

    pub fn notify_mute(&mut self, cx: &mut Context<Self>) {
        let muted = self.settings.sound_muted;
        let notice = if muted {
            self.notice(Icon::SoundOff, "Sound off", Command::Mute, "unmute")
        } else {
            self.notice(Icon::SoundOn, "Sound on", Command::Mute, "mute")
        };
        self.show_notice(notice, cx);
    }

    pub fn notify_always_on_top(&mut self, cx: &mut Context<Self>) {
        let notice = if self.settings.always_on_top {
            self.notice(
                Icon::Pin,
                "Always on top enabled",
                Command::AlwaysOnTop,
                "disable",
            )
        } else {
            self.notice(
                Icon::PinOff,
                "Always on top disabled",
                Command::AlwaysOnTop,
                "enable",
            )
        };
        self.show_notice(notice, cx);
    }

    pub fn notify_site_switch(&mut self, previous: Site, cx: &mut Context<Self>) {
        let back = match previous {
            Site::ChessCom => Command::ChessCom,
            Site::Lichess => Command::Lichess,
        };
        let notice = self.notice(
            Icon::SiteSwitch,
            format!("Switched to {}", self.active.name()),
            back,
            format!("go back to {}", previous.name()),
        );
        self.show_notice(notice, cx);
    }

    pub fn notify_fullscreen(&mut self, cx: &mut Context<Self>) {
        let mut notice = self.notice(
            Icon::Fullscreen,
            "You're in full screen",
            Command::Fullscreen,
            "exit",
        );
        notice.keys.insert(0, "Esc".into());
        self.show_notice(notice, cx);
    }

    pub fn clear_fullscreen_notice(&mut self, cx: &mut Context<Self>) {
        self.clear_icon(Icon::Fullscreen, cx);
    }

    fn clear_icon(&mut self, icon: Icon, cx: &mut Context<Self>) {
        if self
            .notice
            .as_ref()
            .is_some_and(|shown| shown.notice.icon == icon)
        {
            self.clear_notice(cx);
        }
    }

    pub fn clear_notice(&mut self, cx: &mut Context<Self>) {
        if let Some(shown) = self.notice.take() {
            self.render_notice(shown.site, None, cx);
        }
    }

    pub fn review_progress(&mut self, cx: &mut Context<Self>) {
        self.status_notice(Icon::Review, "Preparing Lichess review…", cx);
    }

    pub fn clear_review_progress(&mut self, cx: &mut Context<Self>) {
        self.clear_icon(Icon::Review, cx);
    }

    pub fn review_error(&mut self, title: &str, cx: &mut Context<Self>) {
        self.status_notice(Icon::Alert, title, cx);
    }

    pub fn notify_download(&mut self, path: Option<&Path>, success: bool, cx: &mut Context<Self>) {
        let icon = if success { Icon::Download } else { Icon::Alert };
        self.status_notice(icon, download_title(path, success), cx);
    }

    fn status_notice(&mut self, icon: Icon, title: impl Into<String>, cx: &mut Context<Self>) {
        let notice = Notice {
            icon,
            title: title.into(),
            keys: Vec::new(),
            action: String::new(),
        };
        self.display_notice(notice, cx);
    }

    fn show_notice(&mut self, notice: Notice, cx: &mut Context<Self>) {
        if self.settings.shortcut_messages {
            self.display_notice(notice, cx);
        }
    }

    fn display_notice(&mut self, notice: Notice, cx: &mut Context<Self>) {
        if let Some(shown) = self.notice.take()
            && shown.site != self.active
        {
            self.render_notice(shown.site, None, cx);
        }
        self.notice = Some(Shown {
            site: self.active,
            since: Instant::now(),
            notice,
        });
        self.restore_notice(self.active, cx);
    }

    /// A page load discards the toast, so a load that finishes while it is due
    /// shows it again for the time it has left.
    pub fn restore_notice(&mut self, site: Site, cx: &mut Context<Self>) {
        let Some(shown) = self.notice.as_ref().filter(|shown| shown.site == site) else {
            return;
        };
        let duration = if shown.notice.icon == Icon::Review {
            crate::review::IMPORT_TIMEOUT
        } else {
            DURATION
        };
        let Some(remaining) = duration.checked_sub(shown.since.elapsed()) else {
            self.notice = None;
            return;
        };
        let script = Script {
            notice: &shown.notice,
            duration: remaining.as_millis(),
            zoom: f64::from(self.settings.zoom.get(site)) / 100.,
        };
        self.render_notice(site, Some(&script), cx);
    }

    fn render_notice(&self, site: Site, script: Option<&Script>, cx: &mut Context<Self>) {
        let Some(page) = self.pages.get(&site) else {
            return;
        };
        let argument = script.map_or_else(
            || "null".into(),
            |script| serde_json::to_string(script).unwrap_or_else(|_| "null".into()),
        );
        let source = format!(
            "({})({argument}, {})",
            include_str!("notice.js"),
            serde_json::to_string(&palette().css_variables()).unwrap_or_default()
        );
        if let Err(error) = page.view.read(cx).raw().evaluate_script(&source) {
            eprintln!("Could not show notice: {error}");
        }
    }
}

fn download_title(path: Option<&Path>, success: bool) -> String {
    let name = |path: &Path| {
        path.file_name()
            .map(|name| name.to_string_lossy().into_owned())
    };
    let file = path.and_then(name);
    match (success, file) {
        (true, Some(file)) => match path.and_then(Path::parent).and_then(name) {
            Some(folder) => format!("Saved {file} to {folder}"),
            None => format!("Saved {file}"),
        },
        (true, None) => "Download complete".into(),
        (false, Some(file)) => format!("Couldn't download {file}"),
        (false, None) => "Download failed".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn download_titles_name_the_file_and_its_folder() {
        let path = Path::new("C:/Users/me/Downloads/game.pgn");
        assert_eq!(
            download_title(Some(path), true),
            "Saved game.pgn to Downloads"
        );
        assert_eq!(
            download_title(Some(path), false),
            "Couldn't download game.pgn"
        );
        assert_eq!(download_title(None, true), "Download complete");
        assert_eq!(download_title(None, false), "Download failed");
    }
}
