use std::{
    cell::{Cell, RefCell},
    rc::Rc,
};

use gpui_kit::{
    Context, Focusable, Keystroke, Modifiers, NavigationDirection, Window, component::WindowExt,
};
use serde::{Deserialize, Serialize};

use crate::{Desktop, PageEvent, Site, zoom::Zoom};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Command {
    Address,
    Find,
    Reload,
    ReloadAlt,
    Back,
    Forward,
    ChessCom,
    Lichess,
    AlwaysOnTop,
    Mute,
    ZoomIn,
    ZoomOut,
    ZoomReset,
    Fullscreen,
    ExitFullscreen,
}

use Command::*;

const DEFAULTS: &[(Command, &str)] = &[
    (Address, "ctrl-l"),
    (Find, "ctrl-f"),
    (Reload, "ctrl-r"),
    (ReloadAlt, "f5"),
    (Back, "alt-left"),
    (Forward, "alt-right"),
    (ChessCom, "ctrl-1"),
    (Lichess, "ctrl-2"),
    (AlwaysOnTop, "ctrl-alt-p"),
    (Mute, "ctrl-m"),
    (ZoomIn, "ctrl-+"),
    (ZoomOut, "ctrl--"),
    (ZoomReset, "ctrl-0"),
    (Fullscreen, "f11"),
];

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
struct Binding {
    key: String,
    modifiers: Modifiers,
}

impl Binding {
    fn new(key: &str, mut modifiers: Modifiers) -> Self {
        modifiers.function = false;
        let key = if modifiers.control && !modifiers.alt && matches!(key, "=" | "+" | "-" | "_") {
            modifiers.shift = false;
            if matches!(key, "=" | "+") { "+" } else { "-" }
        } else {
            key
        };
        Self {
            key: key.to_ascii_lowercase(),
            modifiers,
        }
    }

    fn from_key(key: &Keystroke) -> Self {
        Self::new(&key.key, key.modifiers)
    }
}

type Bindings = Vec<(Command, Option<Binding>)>;

fn defaults() -> Bindings {
    DEFAULTS
        .iter()
        .map(|&(command, key)| {
            (
                command,
                Some(Binding::from_key(&Keystroke::parse(key).unwrap())),
            )
        })
        .collect()
}

pub struct Shortcuts {
    keys: RefCell<Bindings>,
    pub fullscreen: Cell<bool>,
}

impl Default for Shortcuts {
    fn default() -> Self {
        Self {
            keys: RefCell::new(defaults()),
            fullscreen: Cell::new(false),
        }
    }
}

impl Shortcuts {
    fn command(&self, key: &Binding) -> Option<Command> {
        if key.key == "escape" && !key.modifiers.modified() {
            return self.fullscreen.get().then_some(ExitFullscreen);
        }
        self.keys
            .borrow()
            .iter()
            .find_map(|(command, binding)| (binding.as_ref() == Some(key)).then_some(*command))
    }

    fn dispatch(
        &self,
        key: Binding,
        repeat: bool,
        sender: &async_channel::Sender<PageEvent>,
    ) -> bool {
        if let Some(command) = self.command(&key) {
            // Let WebView2 manage its own Find bar for its native shortcut.
            #[cfg(windows)]
            if command == Find && key.key == "f" && key.modifiers == Modifiers::control() {
                return false;
            }
            if !repeat {
                let _ = sender.try_send(PageEvent::Shortcut(command));
            }
            return true;
        }
        // Removing a binding must also suppress the webview's fallback action.
        matches!((key.key.as_str(), key.modifiers),
            ("f" | "r" | "+" | "-" | "0", mods) if mods == Modifiers::control())
            || matches!(key.key.as_str(), "f5" | "f11") && !key.modifiers.modified()
            || matches!(key.key.as_str(), "left" | "right") && key.modifiers == Modifiers::alt()
    }
}

pub fn bind_window(window: &Window, cx: &mut Context<Desktop>) {
    let handle = window.window_handle();
    let desktop = cx.weak_entity();
    cx.intercept_keystrokes(move |event, window, cx| {
        if window.window_handle() != handle || window.has_active_dialog(cx) {
            return;
        }
        let key = Binding::from_key(&event.keystroke);
        let _ = desktop.update(cx, |this, cx| {
            if let Some(command) = this.shortcuts.command(&key) {
                cx.stop_propagation();
                window.prevent_default();
                this.run_shortcut(command, window, cx);
            }
        });
    })
    .detach();
}

impl Desktop {
    pub fn run_shortcut(&mut self, command: Command, window: &mut Window, cx: &mut Context<Self>) {
        if window.has_active_dialog(cx) {
            return;
        }
        match command {
            Address => {
                if let Some(page) = self.pages.get(&self.active) {
                    let _ = page.view.read(cx).raw().focus_parent();
                }
                self.address.focus_handle(cx).focus(window, cx);
                self.address
                    .update(cx, |input, cx| input.select_all(window, cx));
                cx.notify();
            }
            Find => {
                if let Some(page) = self.pages.get(&self.active) {
                    let view = page.view.read(cx);
                    let _ = view.focus();
                    if let Err(error) = find(view.raw()) {
                        eprintln!("Could not open Find: {error}");
                    }
                }
            }
            Reload | ReloadAlt => {
                if let Some(page) = self.pages.get(&self.active) {
                    let _ = page.view.read(cx).raw().reload();
                }
            }
            Back => self.navigate_history(NavigationDirection::Back, cx),
            Forward => self.navigate_history(NavigationDirection::Forward, cx),
            ChessCom | Lichess => {
                let site = if command == ChessCom {
                    Site::ChessCom
                } else {
                    Site::Lichess
                };
                Self::run_in_task(window, cx, move |this, window, cx| {
                    window.blur(cx);
                    this.select(site, window, cx);
                    if let Some(page) = this.pages.get(&this.active) {
                        let _ = page.view.read(cx).focus();
                    }
                });
            }
            AlwaysOnTop => {
                let mut next = self.settings;
                next.always_on_top = !next.always_on_top;
                self.apply_settings(next, window, cx);
            }
            Mute => self.toggle_mute(cx),
            ZoomIn => self.change_zoom(Zoom::In, cx),
            ZoomOut => self.change_zoom(Zoom::Out, cx),
            ZoomReset => self.change_zoom(Zoom::Reset, cx),
            Fullscreen | ExitFullscreen => {
                if command == Fullscreen || window.is_fullscreen() {
                    window.blur(cx);
                    window.toggle_fullscreen();
                    cx.notify();
                }
            }
        }
    }
}

#[cfg(windows)]
fn find(view: &wry::WebView) -> anyhow::Result<()> {
    use webview2_com::{
        FindStartCompletedHandler,
        Microsoft::Web::WebView2::Win32::{ICoreWebView2_28, ICoreWebView2Environment15},
    };
    use windows::core::Interface;
    use wry::WebViewExtWindows;

    let done = FindStartCompletedHandler::create(Box::new(|result| result));
    // An empty search opens WebView2's own Find bar.
    unsafe {
        let options = view
            .environment()
            .cast::<ICoreWebView2Environment15>()?
            .CreateFindOptions()?;
        view.webview()
            .cast::<ICoreWebView2_28>()?
            .Find()?
            .Start(&options, &done)?;
    }
    Ok(())
}

#[cfg(not(windows))]
fn find(view: &wry::WebView) -> anyhow::Result<()> {
    view.evaluate_script(include_str!("find.js"))?;
    Ok(())
}

#[cfg(windows)]
pub fn bind_webview(
    view: &wry::WebView,
    sender: async_channel::Sender<PageEvent>,
    shortcuts: Rc<Shortcuts>,
) -> anyhow::Result<()> {
    use webview2_com::{
        AcceleratorKeyPressedEventHandler,
        Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
            COREWEBVIEW2_PHYSICAL_KEY_STATUS,
        },
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use wry::WebViewExtWindows;

    let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let pressed = |key: VIRTUAL_KEY| unsafe { GetKeyState(i32::from(key.0)) < 0 };
        if pressed(VK_LWIN) || pressed(VK_RWIN) {
            return Ok(());
        }
        let mut kind = Default::default();
        let mut key = 0;
        let mut status = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
        // WebView2 owns these arguments for the duration of this UI-thread callback.
        unsafe {
            args.KeyEventKind(&mut kind)?;
            if !matches!(
                kind,
                COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN | COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN
            ) {
                return Ok(());
            }
            args.VirtualKey(&mut key)?;
            args.PhysicalKeyStatus(&mut status)?;
        }
        let mut mods = Modifiers {
            control: pressed(VK_CONTROL),
            alt: pressed(VK_MENU),
            shift: pressed(VK_SHIFT),
            ..Default::default()
        };
        let name = match VIRTUAL_KEY(key as u16) {
            VK_LEFT => "left".into(),
            VK_RIGHT => "right".into(),
            VK_UP => "up".into(),
            VK_DOWN => "down".into(),
            VK_SPACE => "space".into(),
            VK_TAB => "tab".into(),
            VK_RETURN => "enter".into(),
            VK_ESCAPE => "escape".into(),
            VK_HOME => "home".into(),
            VK_END => "end".into(),
            VK_INSERT => "insert".into(),
            VK_PRIOR => "pageup".into(),
            VK_NEXT => "pagedown".into(),
            k if (VK_F1.0..=VK_F12.0).contains(&k.0) => format!("f{}", k.0 - VK_F1.0 + 1),
            _ => {
                let mut state = [0; 256];
                state[VK_SHIFT.0 as usize] = if mods.shift { 0x80 } else { 0 };
                let mut text = [0; 4];
                // Translate in the active layout without Ctrl or changing dead-key state.
                let len = unsafe { ToUnicode(key, status.ScanCode, Some(&state), &mut text, 4) };
                if len != 1 {
                    return Ok(());
                }
                let Some(ch) = char::from_u32(u32::from(text[0])) else {
                    return Ok(());
                };
                if !ch.is_alphabetic() {
                    mods.shift = false;
                }
                ch.to_string()
            }
        };
        if shortcuts.dispatch(
            Binding::new(&name, mods),
            status.WasKeyDown.as_bool(),
            &sender,
        ) {
            unsafe { args.SetHandled(true)? };
        }
        Ok(())
    }));
    let mut token = 0;
    unsafe {
        view.controller()
            .add_AcceleratorKeyPressed(&handler, &mut token)?
    };
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn bind_webview(
    view: &wry::WebView,
    sender: async_channel::Sender<PageEvent>,
    shortcuts: Rc<Shortcuts>,
) -> anyhow::Result<()> {
    use gtk::{gdk::ModifierType, glib::Propagation, prelude::WidgetExt};
    use wry::WebViewExtUnix;
    view.webview().connect_key_press_event(move |_, event| {
        let state = event.state();
        let mods = Modifiers {
            control: state.contains(ModifierType::CONTROL_MASK),
            alt: state.contains(ModifierType::MOD1_MASK),
            shift: state.contains(ModifierType::SHIFT_MASK),
            platform: state.intersects(ModifierType::SUPER_MASK | ModifierType::META_MASK),
            ..Default::default()
        };
        let key = event.keyval();
        let name = match key.to_unicode() {
            Some(ch) if !ch.is_control() && ch != ' ' => ch.to_string(),
            _ => key.name().map(|name| name.to_string()).unwrap_or_default(),
        };
        if !mods.platform && shortcuts.dispatch(Binding::new(&name, mods), false, &sender) {
            return Propagation::Stop;
        }
        Propagation::Proceed
    });
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn bind_webview(
    view: &wry::WebView,
    sender: async_channel::Sender<PageEvent>,
    shortcuts: Rc<Shortcuts>,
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
        let flags = key.modifierFlags();
        if !flags.contains(Flags::Command)
            && let Some(ch) = key
                .charactersIgnoringModifiers()
                .and_then(|s| s.to_string().parse::<char>().ok())
            && let Some(focus) = page.window().and_then(|window| window.firstResponder())
            && focus
                .downcast_ref::<NSView>()
                .is_some_and(|view| view.isDescendantOf(&page))
        {
            let mods = Modifiers {
                control: flags.contains(Flags::Control),
                alt: flags.contains(Flags::Option),
                shift: flags.contains(Flags::Shift),
                ..Default::default()
            };
            let name = match ch as u32 {
                27 => "escape".into(),
                32 => "space".into(),
                13 => "enter".into(),
                9 => "tab".into(),
                0xf700 => "up".into(),
                0xf701 => "down".into(),
                0xf702 => "left".into(),
                0xf703 => "right".into(),
                n @ 0xf704..=0xf70f => format!("f{}", n - 0xf703),
                _ => ch.to_string(),
            };
            if shortcuts.dispatch(Binding::new(&name, mods), key.isARepeat(), &sender) {
                return std::ptr::null_mut();
            }
        }
        event.as_ptr()
    });
    let monitor = unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::KeyDown, &block)
    }
    .ok_or_else(|| anyhow::anyhow!("Could not register keyboard shortcuts"))?;
    cx.on_release(move |_, _| unsafe { NSEvent::removeMonitor(&monitor) })
        .detach();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn electron_defaults_and_layout_aliases() {
        let shortcuts = Shortcuts::default();
        let find = |s| shortcuts.command(&Binding::from_key(&Keystroke::parse(s).unwrap()));
        for &(command, key) in DEFAULTS {
            assert_eq!(find(key), Some(command));
        }
        assert_eq!(find("ctrl-shift-+"), Some(ZoomIn));
        assert_eq!(find("ctrl-="), Some(ZoomIn));
        assert_eq!(find("ctrl-shift-_"), Some(ZoomOut));
        assert_eq!(find("ctrl-shift-0"), None);
        assert_eq!(find("escape"), None);
        shortcuts.fullscreen.set(true);
        assert_eq!(find("escape"), Some(ExitFullscreen));
    }
}
