use async_channel::Sender;
use gpui_kit::{Context, Window};
use serde::{Deserialize, Serialize};

use crate::{Desktop, PageEvent, Site};

pub const DEFAULT: u16 = 100;
const STEPS: [u16; 11] = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zoom {
    In,
    Out,
    Reset,
}

impl Zoom {
    fn shortcut(key: char, shift: bool) -> Option<Self> {
        match key {
            '+' | '=' => Some(Self::In),
            '-' | '_' => Some(Self::Out),
            '0' if !shift => Some(Self::Reset),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "SavedZoom")]
pub struct SiteZoom {
    chesscom: u16,
    lichess: u16,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum SavedZoom {
    Shared(u16),
    PerSite {
        #[serde(default)]
        chesscom: u16,
        #[serde(default)]
        lichess: u16,
    },
}

impl From<SavedZoom> for SiteZoom {
    fn from(saved: SavedZoom) -> Self {
        let (chesscom, lichess) = match saved {
            SavedZoom::Shared(value) => (value, value),
            SavedZoom::PerSite { chesscom, lichess } => (chesscom, lichess),
        };
        let valid = |n| if STEPS.contains(&n) { n } else { DEFAULT };
        Self {
            chesscom: valid(chesscom),
            lichess: valid(lichess),
        }
    }
}

impl Default for SiteZoom {
    fn default() -> Self {
        Self {
            chesscom: DEFAULT,
            lichess: DEFAULT,
        }
    }
}

impl SiteZoom {
    pub fn get(self, site: Site) -> u16 {
        match site {
            Site::ChessCom => self.chesscom,
            Site::Lichess => self.lichess,
        }
    }

    pub fn change(&mut self, site: Site, command: Zoom) -> bool {
        let value = match site {
            Site::ChessCom => &mut self.chesscom,
            Site::Lichess => &mut self.lichess,
        };
        let index = STEPS.binary_search(value).unwrap();
        let next = match command {
            Zoom::In => STEPS[(index + 1).min(STEPS.len() - 1)],
            Zoom::Out => STEPS[index.saturating_sub(1)],
            Zoom::Reset => DEFAULT,
        };
        std::mem::replace(value, next) != next
    }
}

pub fn bind_window(window: &Window, cx: &mut Context<Desktop>) {
    let handle = window.window_handle();
    let desktop = cx.weak_entity();
    cx.intercept_keystrokes(move |event, window, cx| {
        let key = &event.keystroke;
        let mods = key.modifiers;
        if window.window_handle() != handle || !mods.control || mods.alt || mods.platform {
            return;
        }
        if let Ok(ch) = key.key.parse::<char>()
            && let Some(command) = Zoom::shortcut(ch, mods.shift)
        {
            cx.stop_propagation();
            window.prevent_default();
            let _ = desktop.update(cx, |desktop, cx| desktop.change_zoom(command, cx));
        }
    })
    .detach();
}

#[cfg(windows)]
pub fn bind_webview(view: &wry::WebView, sender: Sender<PageEvent>) -> anyhow::Result<()> {
    use webview2_com::{
        AcceleratorKeyPressedEventHandler,
        Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_PHYSICAL_KEY_STATUS,
        },
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use wry::WebViewExtWindows;

    let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let pressed = |key: VIRTUAL_KEY| unsafe { GetKeyState(i32::from(key.0)) < 0 };
        if !pressed(VK_CONTROL) || pressed(VK_MENU) || pressed(VK_LWIN) || pressed(VK_RWIN) {
            return Ok(());
        }
        let mut kind = Default::default();
        let mut key = 0;
        let mut status = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
        // WebView2 owns these arguments for the duration of this UI-thread callback.
        unsafe {
            args.KeyEventKind(&mut kind)?;
            if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN {
                return Ok(());
            }
            args.VirtualKey(&mut key)?;
            args.PhysicalKeyStatus(&mut status)?;
        }
        let shift = pressed(VK_SHIFT);
        let mut state = [0; 256];
        state[VK_SHIFT.0 as usize] = if shift { 0x80 } else { 0 };
        let mut text = [0; 4];
        // Translate in the active layout without Ctrl or changing dead-key state.
        let len = unsafe { ToUnicode(key, status.ScanCode, Some(&state), &mut text, 4) };
        if len == 1
            && let Some(ch) = char::from_u32(u32::from(text[0]))
            && let Some(command) = Zoom::shortcut(ch, shift)
        {
            unsafe { args.SetHandled(true)? };
            if !status.WasKeyDown.as_bool() {
                let _ = sender.try_send(PageEvent::Zoom(command));
            }
        }
        Ok(())
    }));
    let mut token = 0;
    // The controller retains the handler until the webview closes.
    unsafe {
        view.controller()
            .add_AcceleratorKeyPressed(&handler, &mut token)?
    };
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn bind_webview(view: &wry::WebView, sender: Sender<PageEvent>) -> anyhow::Result<()> {
    use gtk::{gdk::ModifierType, glib::Propagation, prelude::WidgetExt};
    use wry::WebViewExtUnix;
    view.webview().connect_key_press_event(move |_, event| {
        let mods = event.state();
        if mods.contains(ModifierType::CONTROL_MASK)
            && !mods.intersects(
                ModifierType::MOD1_MASK | ModifierType::SUPER_MASK | ModifierType::META_MASK,
            )
            && let Some(key) = event.keyval().to_unicode()
            && let Some(command) = Zoom::shortcut(key, mods.contains(ModifierType::SHIFT_MASK))
        {
            let _ = sender.try_send(PageEvent::Zoom(command));
            return Propagation::Stop;
        }
        Propagation::Proceed
    });
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn bind_webview(
    view: &wry::WebView,
    sender: Sender<PageEvent>,
    cx: &mut Context<Desktop>,
) -> anyhow::Result<()> {
    use block2::RcBlock;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventModifierFlags as Flags, NSView};
    use std::ptr::NonNull;
    use wry::WebViewExtMacOS;

    let page = view.webview();
    let block = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
        // AppKit runs local monitors on the main thread and keeps the event alive.
        let key = unsafe { event.as_ref() };
        let mods = key.modifierFlags();
        if mods.contains(Flags::Control)
            && !mods.intersects(Flags::Option | Flags::Command)
            && let Some(ch) = key
                .charactersIgnoringModifiers()
                .and_then(|s| s.to_string().parse::<char>().ok())
            && let Some(command) = Zoom::shortcut(ch, mods.contains(Flags::Shift))
            && let Some(focus) = page.window().and_then(|window| window.firstResponder())
            && focus
                .downcast_ref::<NSView>()
                .is_some_and(|view| view.isDescendantOf(&page))
        {
            if !key.isARepeat() {
                let _ = sender.try_send(PageEvent::Zoom(command));
            }
            return std::ptr::null_mut();
        }
        event.as_ptr()
    });
    // The local monitor is valid until removed on the same thread.
    let monitor = unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::KeyDown, &block)
    }
    .ok_or_else(|| anyhow::anyhow!("Could not register zoom shortcuts"))?;
    cx.on_release(move |_, _| unsafe { NSEvent::removeMonitor(&monitor) })
        .detach();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use Site::{ChessCom, Lichess};
    use Zoom::{In, Out, Reset};

    #[test]
    fn matches_the_electron_zoom_keys() {
        assert_eq!(Zoom::shortcut('+', true), Some(In));
        assert_eq!(Zoom::shortcut('=', false), Some(In));
        assert_eq!(Zoom::shortcut('-', false), Some(Out));
        assert_eq!(Zoom::shortcut('_', true), Some(Out));
        assert_eq!(Zoom::shortcut('0', false), Some(Reset));
        assert_eq!(Zoom::shortcut('0', true), None);
        assert_eq!(Zoom::shortcut('1', false), None);
    }

    #[test]
    fn zoom_migrates_once_then_sites_change_and_reset_independently() {
        let mut zoom: SiteZoom = serde_json::from_str("125").unwrap();
        assert_eq!(zoom.get(ChessCom), 125);
        assert_eq!(zoom.get(Lichess), 125);
        assert!(zoom.change(ChessCom, Out));
        assert_eq!(zoom.get(ChessCom), 110);
        assert!(zoom.change(Lichess, Reset));
        assert!(!zoom.change(Lichess, Reset));
        assert_eq!(
            serde_json::to_value(zoom).unwrap(),
            serde_json::json!({"chesscom":110, "lichess":100})
        );
    }

    #[test]
    fn invalid_zoom_falls_back_per_site_and_steps_stop_at_the_limits() {
        let mut zoom: SiteZoom = serde_json::from_str(r#"{"chesscom":49,"lichess":175}"#).unwrap();
        assert_eq!(zoom.get(ChessCom), DEFAULT);
        assert!(zoom.change(Lichess, In));
        assert_eq!(zoom.get(Lichess), 200);
        assert!(!zoom.change(Lichess, In));
        for expected in [90, 80, 75, 67, 50] {
            assert!(zoom.change(ChessCom, Out));
            assert_eq!(zoom.get(ChessCom), expected);
        }
        assert!(!zoom.change(ChessCom, Out));
    }
}
