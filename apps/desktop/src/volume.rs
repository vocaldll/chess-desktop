mod preview;

pub use preview::Preview;

use gpui_kit::{
    App, AssetSource, Context, Div, Entity, assets,
    component::{
        ActiveTheme, Sizable,
        button::{Button, ButtonVariants},
        h_flex,
        slider::{Slider, SliderEvent, SliderState, SliderValue},
    },
    div,
    prelude::*,
    px, rgb, svg,
};
use serde::{Deserialize, Serialize};

use crate::{Desktop, Settings, palette::palette};

assets::icon_assets!(VolumeIcons, [VolumeX, Volume1, Volume2]);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "serde_json::Value")]
pub struct Volume(u8);

impl Default for Volume {
    fn default() -> Self {
        Self(100)
    }
}

impl From<serde_json::Value> for Volume {
    fn from(value: serde_json::Value) -> Self {
        match value.as_u64() {
            Some(percent @ 0..=100) => Self(percent as u8),
            _ => Self::default(),
        }
    }
}

impl Volume {
    fn from_slider(value: SliderValue) -> Self {
        Self(value.end().round().clamp(0., 100.) as u8)
    }

    fn effective(self, muted: bool) -> u8 {
        if muted { 0 } else { self.0 }
    }

    fn mute_button(self, muted: bool) -> Button {
        let label = if muted { "Unmute" } else { "Mute" };
        let icon = match self.effective(muted) {
            0 => assets::IconName::VolumeX,
            1..50 => assets::IconName::Volume1,
            _ => assets::IconName::Volume2,
        };
        Button::new(label)
            .ghost()
            .small()
            .cursor_pointer()
            .tooltip(label)
            .accessibility_label(label)
            .when_some(
                VolumeIcons.load(&icon.path()).ok().flatten(),
                |button, data| {
                    button.child(
                        svg()
                            .data(&data)
                            .size(px(16.))
                            .text_color(rgb(palette().foreground)),
                    )
                },
            )
    }

    pub fn apply(self, muted: bool, view: &wry::WebView) -> anyhow::Result<()> {
        let percent = self.effective(muted);
        view.evaluate_script(&format!("window.__chessDesktopVolume?.({percent})"))?;

        // Also silence embedded players outside the main document's audio graph.
        #[cfg(windows)]
        {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
            use windows::core::Interface;
            use wry::WebViewExtWindows;

            // The controller and webview are accessed on the UI thread.
            unsafe {
                view.webview()
                    .cast::<ICoreWebView2_8>()?
                    .SetIsMuted(percent == 0)?
            };
        }
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            view.webview().set_is_muted(percent == 0);
        }
        Ok(())
    }
}

impl Settings {
    fn toggle_mute(mut self) -> Self {
        self.sound_muted = !self.sound_muted;
        self
    }

    fn with_volume(mut self, volume: Volume) -> Self {
        self.volume = volume;
        if volume.0 > 0 {
            self.sound_muted = false;
        }
        self
    }
}

impl Desktop {
    pub fn volume_settings(&self) -> Settings {
        #[cfg(debug_assertions)]
        if let Some(settings) = self.tour.as_ref().and_then(|tour| tour.replay) {
            return settings;
        }
        self.settings
    }

    fn commit_volume(&mut self, settings: Settings, cx: &mut Context<Self>) {
        #[cfg(debug_assertions)]
        if let Some(replay) = self.tour.as_mut().and_then(|tour| tour.replay.as_mut()) {
            *replay = settings;
            cx.notify();
            return;
        }
        self.save_settings(settings);
        self.apply_volume(settings.volume, cx);
    }

    pub fn toggle_mute(&mut self, cx: &mut Context<Self>) {
        let settings = self.volume_settings().toggle_mute();
        self.commit_volume(settings, cx);
        self.preview_volume(settings.volume, false);
    }

    fn preview_volume(&mut self, volume: Volume, dragging: bool) {
        self.volume_preview.play(
            self.tour.as_ref().map_or(self.active, |tour| tour.site),
            volume.effective(self.volume_settings().sound_muted),
            dragging,
        );
    }

    fn apply_volume(&mut self, volume: Volume, cx: &mut Context<Self>) {
        for page in self.pages.values() {
            if let Err(error) = volume.apply(self.settings.sound_muted, page.view.read(cx).raw()) {
                eprintln!("Could not apply volume: {error:#}");
                self.error = Some("Could not change page volume.".into());
            }
        }
        cx.notify();
    }

    pub fn volume_slider(&self, cx: &mut Context<Self>) -> Entity<SliderState> {
        let level = f32::from(self.settings.volume.0);
        let slider = cx.new(|_| SliderState::new().default_value(level));
        cx.subscribe(&slider, |this, _, event, cx| match *event {
            SliderEvent::Change(value) => {
                let volume = Volume::from_slider(value);
                if this.tour.is_some() {
                    cx.notify();
                } else {
                    this.apply_volume(volume, cx);
                }
                this.preview_volume(volume, true);
            }
            SliderEvent::Release(value) => {
                let volume = Volume::from_slider(value);
                let current = this.volume_settings();
                let settings = current.with_volume(volume);
                if settings != current {
                    this.commit_volume(settings, cx);
                }
                this.preview_volume(volume, false);
            }
        })
        .detach();
        slider
    }

    pub fn cancel_volume_preview(&mut self, slider: &Entity<SliderState>, cx: &mut Context<Self>) {
        if Volume::from_slider(slider.read(cx).value()) != self.settings.volume {
            self.apply_volume(self.settings.volume, cx);
        }
    }
}

pub fn row(desktop: &Entity<Desktop>, slider: &Entity<SliderState>, muted: bool, cx: &App) -> Div {
    let desktop = desktop.clone();
    let volume = Volume::from_slider(slider.read(cx).value());
    h_flex()
        .py_2()
        .gap_3()
        .text_sm()
        .child("Volume")
        .child(volume.mute_button(muted).on_click(move |_, _, cx| {
            desktop.update(cx, |this, cx| this.toggle_mute(cx));
        }))
        .child(
            div()
                .flex_1()
                .cursor_pointer()
                .when(volume.effective(muted) == 0, |track| track.opacity(0.45))
                .child(
                    Slider::new(slider)
                        .accessibility_label("Volume level")
                        .bg(rgb(palette().slider_fill))
                        .text_color(rgb(palette().slider_thumb)),
                ),
        )
        .child(
            div()
                .w(px(38.))
                .text_right()
                .text_color(cx.theme().muted_foreground)
                .child(format!("{}%", volume.0)),
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn committing_a_positive_level_unmutes_but_zero_keeps_mute_independent() {
        let muted = Settings::default().toggle_mute();
        let zero = muted.with_volume(Volume(0));
        assert!(zero.sound_muted);
        let audible = zero.with_volume(Volume(25));
        assert!(!audible.sound_muted);
        assert_eq!(audible.volume, Volume(25));
        assert_eq!(audible.toggle_mute().volume, Volume(25));
        assert!(!audible.with_volume(Volume(0)).sound_muted);
    }
}
