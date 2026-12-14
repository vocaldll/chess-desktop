use std::{fs, path::PathBuf};

use anyhow::{Context as _, Result};
use gpui_kit::{
    App, AssetSource, Context, Div, FontWeight, Window, assets,
    base::DialogClose,
    component::{
        ActiveTheme, Icon, IconName, Sizable, WindowExt,
        button::{Button, ButtonVariants},
        h_flex,
        switch::Switch,
        v_flex,
    },
    div,
    prelude::*,
    px, rgb,
};
use serde::{Deserialize, Serialize};

use crate::{
    Desktop, Page, Site,
    palette::palette,
    shortcuts,
    titlebar::{CenterOnPage, icon_button},
    volume::{self, Volume},
    zoom::{SiteZoom, Zoom},
};

assets::icon_assets!(SettingsIcons, [Keyboard]);

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub onboarding_completed: bool,
    pub always_on_top: bool,
    pub notifications_enabled: bool,
    pub discord_rpc_enabled: bool,
    pub hardware_acceleration: bool,
    pub keep_sites_loaded: bool,
    pub shortcut_messages: bool,
    pub anonymous_error_reporting: bool,
    pub automatic_updates: bool,
    hide_chat: bool,
    hide_opponent: bool,
    hide_ratings: bool,
    numbered_arrows: bool,
    pub review_on_lichess: bool,
    pub sound_muted: bool,
    pub volume: Volume,
    pub zoom: SiteZoom,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            onboarding_completed: false,
            always_on_top: false,
            notifications_enabled: true,
            discord_rpc_enabled: false,
            hardware_acceleration: true,
            keep_sites_loaded: true,
            shortcut_messages: true,
            anonymous_error_reporting: true,
            automatic_updates: true,
            hide_chat: false,
            hide_opponent: false,
            hide_ratings: false,
            numbered_arrows: false,
            review_on_lichess: true,
            sound_muted: false,
            volume: Volume::default(),
            zoom: SiteZoom::default(),
        }
    }
}

pub fn data_dir() -> Result<PathBuf> {
    Ok(dirs::data_local_dir()
        .context("Missing local data directory")?
        .join("chess-desktop"))
}

impl Settings {
    fn parse(bytes: &[u8]) -> Self {
        serde_json::from_slice(bytes).unwrap_or_default()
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

    pub fn apply(self, site: Site, page: &Page, cx: &App) -> Result<()> {
        let view = page.view.read(cx);
        view.set_zoom(f64::from(self.zoom.get(site)) / 100.)?;
        let script = format!(
            "({})({}, {}, {})",
            include_str!("visibility.js"),
            self.hide_chat,
            self.hide_ratings,
            self.hide_opponent
        );
        view.raw().evaluate_script(&script)?;
        let script = format!("({})({})", include_str!("arrows.js"), self.numbered_arrows);
        view.raw().evaluate_script(&script)?;
        if site == Site::ChessCom {
            crate::review::install(view.raw(), self.review_on_lichess)?;
        }
        self.volume.apply(self.sound_muted, view.raw())
    }
}

impl Desktop {
    pub fn change_zoom(&mut self, command: Zoom, cx: &mut Context<Self>) {
        let Some(page) = self.pages.get(&self.active) else {
            return;
        };
        let mut settings = self.settings;
        if !settings.zoom.change(self.active, command) {
            return;
        }
        let factor = f64::from(settings.zoom.get(self.active)) / 100.;
        if let Err(error) = page.view.read(cx).set_zoom(factor) {
            eprintln!("Could not apply zoom: {error}");
            self.error = Some("Could not change page zoom.".into());
        } else {
            self.save_settings(settings);
        }
        cx.notify();
    }

    pub fn save_settings(&mut self, settings: Settings) {
        self.settings = settings;
        self.error = settings
            .save()
            .err()
            .map(|_| "Could not save settings.".into());
    }

    pub fn apply_settings(
        &mut self,
        settings: Settings,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let previous = self.settings;
        if previous.always_on_top != settings.always_on_top
            && let Err(error) =
                crate::window_level::set_always_on_top(window, settings.always_on_top)
        {
            eprintln!("Could not change window level: {error:#}");
            self.error = Some("Could not change Always on top.".into());
            cx.notify();
            return;
        }
        self.save_settings(settings);
        if previous.notifications_enabled != settings.notifications_enabled {
            for (&_site, page) in &self.pages {
                page.notifications.set(settings.notifications_enabled);
                #[cfg(windows)]
                if let Err(error) = crate::notifications::set_permission(
                    page.view.read(cx).raw(),
                    _site,
                    settings.notifications_enabled,
                ) {
                    eprintln!("Could not update notifications: {error}");
                    self.error = Some("Could not change notification permissions.".into());
                }
            }
        }
        if previous.hardware_acceleration != settings.hardware_acceleration
            && self.startup_acceleration != settings.hardware_acceleration
            && self.error.is_none()
        {
            let desktop = cx.entity();
            window.open_alert_dialog(cx, move |alert, _, _| {
                let desktop = desktop.clone();
                alert.confirm().center_on_page()
                    .title("Restart Chess Desktop?")
                    .description("The hardware acceleration change takes effect the next time the app starts.")
                    .cancel_text("Later")
                    .ok_text("Restart now")
                    .on_ok(move |_, window, cx| {
                        let desktop = desktop.clone();
                        window.defer(cx, move |window, cx| {
                            desktop.update(cx, |this, cx| this.request_exit(true, window, cx));
                        });
                        true
                    })
            });
        }
        if previous.discord_rpc_enabled != settings.discord_rpc_enabled {
            self.update_presence();
        }
        if !settings.keep_sites_loaded && previous.keep_sites_loaded {
            Desktop::run_in_task(window, cx, |this, _, cx| this.unload_background_site(cx));
        }
        if !settings.shortcut_messages {
            self.clear_notice(cx);
        }
        crate::crash_reports::set_enabled(settings.anonymous_error_reporting);
        if settings.automatic_updates && !previous.automatic_updates {
            self.start_update_download(cx);
        }
        if previous.hide_chat != settings.hide_chat
            || previous.hide_opponent != settings.hide_opponent
            || previous.hide_ratings != settings.hide_ratings
            || previous.numbered_arrows != settings.numbered_arrows
            || previous.review_on_lichess != settings.review_on_lichess
        {
            for (&site, page) in &self.pages {
                if let Err(error) = settings.apply(site, page, cx) {
                    eprintln!("Could not apply settings: {error:#}");
                    self.error = Some("Could not apply page settings.".into());
                }
            }
        }
        cx.notify();
    }

    fn settings_closed(&mut self, cx: &mut Context<Self>) {
        if let Some(slider) = self.settings_slider.take() {
            self.shortcut_editor = shortcuts::Editor::default();
            self.cancel_volume_preview(&slider, cx);
            self.show_current_page(cx);
            cx.notify();
        }
    }

    pub fn close_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.settings_slider.is_some() {
            window.close_dialog(cx);
            self.settings_closed(cx);
        }
    }

    pub fn toggle_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.settings_slider.is_some() {
            self.close_settings(window, cx);
            return;
        }
        let view = self.pages.get(&self.active).map(|page| page.view.clone());
        if let Some(view) = &view {
            view.update(cx, |view, _| view.hide());
        }
        let desktop = cx.entity();
        let slider = self.volume_slider(cx);
        self.settings_slider = Some(slider.clone());
        cx.notify();
        window.open_dialog(cx, move |dialog, _, cx| {
            let current = desktop.read(cx).settings;
            let toggle = |label: &'static str,
                          detail: &'static str,
                          checked,
                          set: fn(&mut Settings, bool)| {
                let desktop = desktop.clone();
                setting_row(label, detail, cx).child(
                    Switch::new(label)
                        .cursor_pointer()
                        .checked(checked)
                        .accessibility_label(label)
                        .color(rgb(palette().accent_fill))
                        .on_change(move |value, window, cx| {
                            desktop.update(cx, |this, cx| {
                                let mut next = this.settings;
                                set(&mut next, *value);
                                this.apply_settings(next, window, cx);
                            });
                        }),
                )
            };
            let acceleration_detail =
                if desktop.read(cx).startup_acceleration == current.hardware_acceleration {
                    "Use the GPU for site graphics. Requires a restart."
                } else {
                    "Restart Chess Desktop to apply this change."
                };
            let divider = || div().h_px().bg(cx.theme().border);
            let general = v_flex()
                .child(volume::row(&desktop, &slider, current.sound_muted, cx))
                .child(divider())
                .child(toggle(
                    "Always on top",
                    "Keep the window above other apps.",
                    current.always_on_top,
                    |s, v| s.always_on_top = v,
                ))
                .child(divider())
                .child(toggle(
                    "Shortcut messages",
                    "Show a brief message for shortcuts like mute and full screen.",
                    current.shortcut_messages,
                    |s, v| s.shortcut_messages = v,
                ))
                .when(!cfg!(target_os = "macos"), |rows| {
                    rows.child(divider()).child(toggle(
                        "Desktop notifications",
                        "Allow Chess.com and Lichess to send notifications.",
                        current.notifications_enabled,
                        |s, v| s.notifications_enabled = v,
                    ))
                })
                .when(crate::updates::can_install(), |rows| {
                    rows.child(divider()).child(toggle(
                        "Automatic updates",
                        "Download and install new versions in the background.",
                        current.automatic_updates,
                        |s, v| s.automatic_updates = v,
                    ))
                });
            let performance = v_flex()
                .child(toggle(
                    "Keep both sites loaded",
                    "Switch between sites instantly. Turn off to save memory.",
                    current.keep_sites_loaded,
                    |s, v| s.keep_sites_loaded = v,
                ))
                .when(!cfg!(target_os = "macos"), |rows| {
                    rows.child(divider()).child(toggle(
                        "Hardware acceleration",
                        acceleration_detail,
                        current.hardware_acceleration,
                        |s, v| s.hardware_acceleration = v,
                    ))
                });
            let gameplay = v_flex()
                .child(toggle(
                    "Hide opponent",
                    "Hide your opponent’s name, avatar and rating.",
                    current.hide_opponent,
                    |s, v| s.hide_opponent = v,
                ))
                .child(divider())
                .child(toggle(
                    "Hide ratings",
                    "Hide both players’ ratings.",
                    current.hide_ratings,
                    |s, v| s.hide_ratings = v,
                ))
                .child(divider())
                .child(toggle(
                    "Hide chat",
                    "Hide game chat on both sites.",
                    current.hide_chat,
                    |s, v| s.hide_chat = v,
                ))
                .child(divider())
                .child(toggle(
                    "Number drawn arrows",
                    "Show the order of right-click arrows on the board.",
                    current.numbered_arrows,
                    |s, v| s.numbered_arrows = v,
                ));
            let integrations = v_flex()
                .child(toggle(
                    "Review on Lichess",
                    "Show a public import option on finished Chess.com games.",
                    current.review_on_lichess,
                    |s, v| s.review_on_lichess = v,
                ))
                .child(divider())
                .child(toggle(
                    "Discord Rich Presence",
                    "Share your activity and active site on Discord.",
                    current.discord_rpc_enabled,
                    |s, v| s.discord_rpc_enabled = v,
                ));
            let privacy = v_flex().child(toggle(
                "Send anonymous crash reports",
                "Share technical errors only. No account, game or page data.",
                current.anonymous_error_reporting,
                |s, v| s.anonymous_error_reporting = v,
            ));
            let editing_shortcuts = desktop.read(cx).shortcut_editor.open;
            let show_shortcuts = |open: bool| {
                let desktop = desktop.clone();
                move |_: &_, _: &mut Window, cx: &mut App| {
                    desktop.update(cx, |this, cx| {
                        this.shortcut_editor = shortcuts::Editor::default();
                        this.shortcut_editor.open = open;
                        cx.notify();
                    });
                }
            };
            let actions = if editing_shortcuts {
                let reset = desktop.clone();
                h_flex()
                    .gap_1()
                    .when(desktop.read(cx).shortcuts_customized(), |actions| {
                        actions.child(
                            Button::new("reset-shortcuts")
                                .ghost()
                                .small()
                                .cursor_pointer()
                                .label("Reset all")
                                .tooltip("Reset all shortcuts to their defaults")
                                .on_click(move |_, _, cx| {
                                    reset.update(cx, |this, cx| this.reset_shortcuts(cx));
                                }),
                        )
                    })
                    .child(
                        icon_button("Back to settings", IconName::ArrowLeft)
                            .cursor_pointer()
                            .on_click(show_shortcuts(false)),
                    )
            } else {
                let github = icon_button(
                    "View on GitHub",
                    Icon::default().data(include_bytes!("github.svg")),
                )
                .cursor_pointer()
                .on_click(|_, _, cx| cx.open_url(crate::links::REPOSITORY_URL));
                h_flex()
                    .child(crate::updates::button(&desktop, cx))
                    .child(github)
                    .when_some(
                        SettingsIcons
                            .load(&assets::IconName::Keyboard.path())
                            .ok()
                            .flatten(),
                        |actions, data| {
                            actions.child(
                                icon_button("Keyboard shortcuts", Icon::default().data(&data))
                                    .cursor_pointer()
                                    .on_click(show_shortcuts(true)),
                            )
                        },
                    )
            };
            let column = || v_flex().flex_1().gap_4();
            let body = h_flex().flex_shrink_0().items_start().gap_4();
            let body = if editing_shortcuts {
                body.children(shortcuts::editor(&desktop, cx).map(|rows| card(rows).flex_1()))
            } else {
                let right = column()
                    .child(section("Gameplay", gameplay, cx))
                    .child(section("Integrations", integrations, cx));
                #[cfg(debug_assertions)]
                let right = {
                    let simulate = {
                        let desktop = desktop.clone();
                        setting_row("Simulate update", "Pretend a new version was released.", cx)
                            .child(
                                Switch::new("simulate-update")
                                    .cursor_pointer()
                                    .checked(desktop.read(cx).simulating_update())
                                    .accessibility_label("Simulate update")
                                    .color(rgb(palette().accent_fill))
                                    .on_change(move |value, _, cx| {
                                        desktop.update(cx, |this, cx| {
                                            this.simulate_update(*value, cx)
                                        });
                                    }),
                            )
                    };
                    let action = |id: &'static str| {
                        Button::new(id)
                            .custom(
                                gpui_kit::component::button::ButtonCustomVariant::new(cx)
                                    .hover(rgb(palette().control_hover).into())
                                    .active(rgb(palette().control_active).into()),
                            )
                            .w_full()
                            .cursor_pointer()
                    };
                    let preview = {
                        let desktop = desktop.clone();
                        action("show-whats-new")
                            .icon(IconName::Info)
                            .label("Show what's new")
                            .tooltip("Show the notes of the latest release.")
                            .on_click(move |_, window, cx| {
                                desktop.update(cx, |this, cx| {
                                    this.close_settings(window, cx);
                                    this.preview_whats_new(window, cx);
                                });
                            })
                    };
                    let desktop = desktop.clone();
                    let replay = action("replay-introduction")
                        .icon(IconName::RotateCw)
                        .label("Replay introduction")
                        .tooltip("Return to this page afterward without saving any changes.")
                        .on_click(move |_, window, cx| {
                            desktop.update(cx, |this, cx| {
                                this.replay_tour(window, cx);
                                this.close_settings(window, cx);
                            });
                        });
                    right.child(section(
                        "Developer",
                        v_flex()
                            .child(simulate)
                            .child(divider())
                            .child(h_flex().py_1().child(preview))
                            .child(divider())
                            .child(h_flex().py_1().child(replay)),
                        cx,
                    ))
                };
                body.child(
                    column()
                        .child(section("General", general, cx))
                        .child(section("Performance", performance, cx))
                        .child(section("Privacy", privacy, cx)),
                )
                .child(right)
            };
            let desktop = desktop.clone();
            dialog
                .close_button(false)
                .title(
                    h_flex()
                        .w_full()
                        .justify_between()
                        .child(
                            h_flex()
                                .items_baseline()
                                .gap_2()
                                .child(if editing_shortcuts {
                                    "Keyboard shortcuts"
                                } else {
                                    "Settings"
                                })
                                .when(!editing_shortcuts, |heading| {
                                    heading.child(
                                        div()
                                            .text_xs()
                                            .font_weight(FontWeight::NORMAL)
                                            .text_color(cx.theme().muted_foreground)
                                            .child(concat!("v", env!("CARGO_PKG_VERSION"))),
                                    )
                                }),
                        )
                        .child(actions.gap_1().child(DialogClose::new().trigger(|button| {
                            button
                                .cursor_pointer()
                                .size_6()
                                .flex()
                                .items_center()
                                .justify_center()
                                .rounded_md()
                                .hover(|style| style.bg(rgb(palette().control)))
                                .child(Icon::new(IconName::Close).small())
                        }))),
                )
                .center_on_page()
                .width(px(860.))
                .on_close(move |_, _, cx| desktop.update(cx, Self::settings_closed))
                .child(body)
        });
    }

    pub fn show_current_page(&self, cx: &mut App) {
        if self.tour.is_none()
            && let Some(page) = self.pages.get(&self.active)
            && page.failed_url.is_none()
        {
            page.view.update(cx, |view, _| view.show());
        }
    }
}

fn section(title: &'static str, rows: Div, cx: &App) -> impl IntoElement {
    v_flex()
        .gap_1()
        .child(
            div()
                .pl_1()
                .text_xs()
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(cx.theme().muted_foreground)
                .child(title),
        )
        .child(card(rows))
}

fn card(rows: Div) -> Div {
    rows.rounded_lg().bg(rgb(palette().surface)).px_3().py_1()
}

fn setting_row(
    label: &'static str,
    detail: &'static str,
    cx: &App,
) -> impl ParentElement + IntoElement {
    h_flex().py_2().justify_between().child(
        v_flex()
            .gap(px(2.))
            .text_sm()
            .line_height(px(18.))
            .child(label)
            .child(
                div()
                    .text_xs()
                    .line_height(px(16.))
                    .text_color(cx.theme().muted_foreground)
                    .child(detail),
            ),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn onboarding_runs_once_and_preserves_existing_preferences() {
        let mut settings = Settings::parse(br#"{"hideChat":true,"volume":40}"#);
        assert!(!settings.onboarding_completed);
        settings.onboarding_completed = true;
        let saved = serde_json::to_value(settings).unwrap();
        assert_eq!(saved["onboardingCompleted"], true);
        assert_eq!(saved["hideChat"], true);
        assert_eq!(saved["volume"], 40);
        assert_eq!(
            Settings::parse(&serde_json::to_vec(&saved).unwrap()),
            settings
        );
    }

    #[test]
    fn existing_profiles_default_to_acceleration_notifications_both_sites_and_messages_unpinned() {
        let mut settings = Settings::parse(br#"{"hideChat":true}"#);
        assert!(settings.hardware_acceleration);
        assert!(!settings.always_on_top);
        assert!(settings.notifications_enabled);
        assert!(settings.keep_sites_loaded);
        assert!(settings.shortcut_messages);
        settings.always_on_top = true;
        settings.notifications_enabled = false;
        settings.hardware_acceleration = false;
        settings.keep_sites_loaded = false;
        settings.shortcut_messages = false;
        assert_eq!(
            Settings::parse(&serde_json::to_vec(&settings).unwrap()),
            settings
        );
    }

    #[test]
    fn automatic_updates_default_on_and_can_be_turned_off() {
        let mut settings = Settings::parse(br#"{"hideChat":true}"#);
        assert!(settings.automatic_updates);
        settings.automatic_updates = false;
        let saved = serde_json::to_value(settings).unwrap();
        assert_eq!(saved["automaticUpdates"], false);
        assert!(!Settings::parse(saved.to_string().as_bytes()).automatic_updates);
    }

    #[test]
    fn volume_defaults_to_full_and_mute_preserves_the_saved_level() {
        let existing = Settings::parse(br#"{"hideChat":true}"#);
        assert_eq!(serde_json::to_value(existing).unwrap()["volume"], 100);
        assert!(!existing.sound_muted);
        for invalid in ["-1", "101", "25.5", "null"] {
            let json = format!(r#"{{"hideChat":true,"volume":{invalid}}}"#);
            assert_eq!(Settings::parse(json.as_bytes()), existing);
        }
        for percent in [0, 25, 100] {
            let json = serde_json::json!({"volume": percent, "soundMuted": true});
            let settings = Settings::parse(json.to_string().as_bytes());
            assert!(settings.sound_muted);
            assert_eq!(serde_json::to_value(settings).unwrap()["volume"], percent);
            assert_eq!(
                Settings::parse(&serde_json::to_vec(&settings).unwrap()),
                settings
            );
        }
    }

    #[test]
    fn discord_is_opt_in_for_new_and_existing_profiles() {
        assert!(!Settings::default().discord_rpc_enabled);
        let mut settings = Settings::parse(br#"{"zoom":125,"hideChat":true}"#);
        assert!(!settings.discord_rpc_enabled);
        assert_eq!(settings.zoom.get(Site::ChessCom), 125);
        assert_eq!(settings.zoom.get(Site::Lichess), 125);
        settings.discord_rpc_enabled = true;
        let saved = serde_json::to_vec(&settings).unwrap();
        assert_eq!(Settings::parse(&saved), settings);
        assert_eq!(
            serde_json::to_value(settings).unwrap()["discordRpcEnabled"],
            true
        );
    }

    #[test]
    fn restores_preferences_and_defaults_missing_or_invalid_values() {
        let existing = Settings::parse(br#"{"hideChat":true}"#);
        assert!(existing.review_on_lichess);
        assert!(!existing.hide_opponent);
        let prefs = Settings {
            hide_opponent: true,
            review_on_lichess: false,
            ..existing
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
