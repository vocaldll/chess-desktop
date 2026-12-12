use std::{fs, path::PathBuf};

use anyhow::{Context as _, Result};
use gpui_kit::{
    App, Context, Window,
    component::{ActiveTheme, Disableable, IconName, WindowExt, h_flex, switch::Switch, v_flex},
    div,
    prelude::*,
    px, rgb,
};
use serde::{Deserialize, Serialize};

use crate::{Desktop, Page, titlebar::icon_button};

const ZOOM: [u16; 11] = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    hide_chat: bool,
    hide_ratings: bool,
    zoom: u16,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            hide_chat: false,
            hide_ratings: false,
            zoom: 100,
        }
    }
}

pub fn data_dir() -> Result<PathBuf> {
    Ok(dirs::data_local_dir()
        .context("Missing local data directory")?
        .join("chess-desktop-native"))
}

impl Settings {
    fn parse(bytes: &[u8]) -> Self {
        let mut settings: Self = serde_json::from_slice(bytes).unwrap_or_default();
        if !ZOOM.contains(&settings.zoom) {
            settings.zoom = 100;
        }
        settings
    }

    pub fn load() -> Self {
        data_dir()
            .ok()
            .and_then(|dir| fs::read(dir.join("settings.json")).ok())
            .map(|bytes| Self::parse(&bytes))
            .unwrap_or_default()
    }

    fn save(self) -> Result<()> {
        let dir = data_dir()?;
        let temp = dir.join("settings.json.tmp");
        fs::write(&temp, serde_json::to_vec_pretty(&self)?)?;
        fs::rename(temp, dir.join("settings.json"))?;
        Ok(())
    }

    pub fn apply(self, page: &Page, cx: &App) -> Result<()> {
        let view = page.view.read(cx);
        view.set_zoom(f64::from(self.zoom) / 100.)?;
        let script = format!(
            "({})({}, {})",
            include_str!("visibility.js"),
            self.hide_chat,
            self.hide_ratings
        );
        view.raw().evaluate_script(&script)?;
        Ok(())
    }
}

impl Desktop {
    fn apply_settings(&mut self, settings: Settings, cx: &mut Context<Self>) {
        self.settings = settings;
        self.error = settings
            .save()
            .err()
            .map(|_| "Could not save settings.".into());
        for page in self.pages.values() {
            if let Err(error) = settings.apply(page, cx) {
                eprintln!("Could not apply settings: {error:#}");
                self.error = Some("Could not apply page settings.".into());
            }
        }
        cx.notify();
    }

    pub fn open_settings(&self, window: &mut Window, cx: &mut Context<Self>) {
        let view = self.pages.get(&self.active).map(|page| page.view.clone());
        if let Some(view) = &view {
            view.update(cx, |view, _| view.hide());
        }
        let desktop = cx.entity();
        window.open_dialog(cx, move |dialog, _, cx| {
            let current = desktop.read(cx).settings;
            let toggle = |label: &'static str,
                          detail: &'static str,
                          checked,
                          set: fn(&mut Settings, bool)| {
                let desktop = desktop.clone();
                setting_row(label, detail, cx).child(
                    Switch::new(label)
                        .checked(checked)
                        .accessibility_label(label)
                        .color(rgb(0x639f40))
                        .on_change(move |value, _, cx| {
                            desktop.update(cx, |this, cx| {
                                let mut next = this.settings;
                                set(&mut next, *value);
                                this.apply_settings(next, cx);
                            });
                        }),
                )
            };
            let index = ZOOM.iter().position(|&n| n == current.zoom).unwrap();
            let step = |label, icon, target: Option<&'static u16>| {
                let desktop = desktop.clone();
                icon_button(label, icon)
                    .disabled(target.is_none())
                    .on_click(move |_, _, cx| {
                        if let Some(&zoom) = target {
                            desktop.update(cx, |this, cx| {
                                this.apply_settings(
                                    Settings {
                                        zoom,
                                        ..this.settings
                                    },
                                    cx,
                                );
                            });
                        }
                    })
            };
            let view = view.clone();
            dialog
                .title("Settings")
                .centered()
                .width(px(480.))
                .on_close(move |_, _, cx| {
                    if let Some(view) = &view {
                        view.update(cx, |view, _| view.show());
                    }
                })
                .child(
                    v_flex()
                        .gap_2()
                        .child(
                            setting_row("Page zoom", "Scale both chess websites.", cx).child(
                                h_flex()
                                    .rounded_lg()
                                    .bg(rgb(0x171717))
                                    .p_0p5()
                                    .gap_1()
                                    .text_sm()
                                    .child(step(
                                        "Zoom out",
                                        IconName::Minus,
                                        index.checked_sub(1).and_then(|i| ZOOM.get(i)),
                                    ))
                                    .child(
                                        div()
                                            .w(px(42.))
                                            .text_center()
                                            .child(format!("{}%", current.zoom)),
                                    )
                                    .child(step("Zoom in", IconName::Plus, ZOOM.get(index + 1))),
                            ),
                        )
                        .child(div().h_px().bg(cx.theme().border))
                        .child(toggle(
                            "Hide ratings",
                            "Hide both players’ ratings.",
                            current.hide_ratings,
                            |s, v| s.hide_ratings = v,
                        ))
                        .child(div().h_px().bg(cx.theme().border))
                        .child(toggle(
                            "Hide chat",
                            "Hide game chat on both sites.",
                            current.hide_chat,
                            |s, v| s.hide_chat = v,
                        )),
                )
        });
    }
}

fn setting_row(
    label: &'static str,
    detail: &'static str,
    cx: &App,
) -> impl ParentElement + IntoElement {
    h_flex().py_2().justify_between().child(
        v_flex().gap_1().text_sm().child(label).child(
            div()
                .text_xs()
                .text_color(cx.theme().muted_foreground)
                .child(detail),
        ),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restores_preferences_and_defaults_missing_or_invalid_values() {
        let prefs = Settings {
            hide_chat: true,
            zoom: 125,
            ..Settings::default()
        };
        assert_eq!(Settings::parse(&serde_json::to_vec(&prefs).unwrap()), prefs);
        assert_eq!(
            Settings::parse(br#"{"zoom":0,"hideRatings":true}"#),
            Settings {
                hide_ratings: true,
                ..Settings::default()
            }
        );
        assert_eq!(Settings::parse(b"{"), Settings::default());
    }
}
