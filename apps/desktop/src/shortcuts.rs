use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    fs,
    rc::Rc,
};

use anyhow::Result;
use gpui_kit::{
    App, Context, Div, Entity, Focusable, Keystroke, Modifiers, NavigationDirection, SharedString,
    Window,
    component::{
        ActiveTheme, Sizable, WindowExt,
        button::{Button, ButtonVariants},
        h_flex, v_flex,
    },
    div,
    prelude::*,
    px, rgb,
};
use serde::{Deserialize, Serialize};

use crate::{Desktop, PageEvent, Site, palette::palette, settings::data_dir, zoom::Zoom};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Hash, Serialize, Deserialize)]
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

const ROWS: &[(&str, &[Command])] = &[
    ("Focus the address bar", &[Address]),
    ("Find on the page", &[Find]),
    ("Reload the page", &[Reload, ReloadAlt]),
    ("Go back", &[Back]),
    ("Go forward", &[Forward]),
    ("Switch to Chess.com", &[ChessCom]),
    ("Switch to Lichess", &[Lichess]),
    ("Toggle always on top", &[AlwaysOnTop]),
    ("Toggle sound", &[Mute]),
    ("Zoom in", &[ZoomIn]),
    ("Zoom out", &[ZoomOut]),
    ("Reset zoom", &[ZoomReset]),
    ("Toggle full screen", &[Fullscreen]),
];

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Binding {
    key: String,
    modifiers: Modifiers,
}

impl Binding {
    pub(crate) fn new(key: &str, mut modifiers: Modifiers) -> Self {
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

    fn parse(text: &str) -> Option<Self> {
        let mut modifiers = Modifiers::default();
        let mut rest = text;
        while let Some((prefix, tail)) = rest.split_once('-').filter(|(_, tail)| !tail.is_empty()) {
            match prefix {
                "ctrl" => modifiers.control = true,
                "alt" => modifiers.alt = true,
                "shift" => modifiers.shift = true,
                "platform" => modifiers.platform = true,
                _ => return None,
            }
            rest = tail;
        }
        (!rest.is_empty()).then(|| Self::new(rest, modifiers))
    }

    fn is_plain(&self) -> bool {
        !self.modifiers.modified()
    }

    fn is_function_key(&self) -> bool {
        matches!(
            self.key
                .strip_prefix('f')
                .and_then(|n| n.parse::<u8>().ok()),
            Some(1..=12)
        )
    }

    fn label(&self) -> String {
        let key = match self.key.as_str() {
            "left" => "←".into(),
            "right" => "→".into(),
            "up" => "↑".into(),
            "down" => "↓".into(),
            "escape" => "Esc".into(),
            "+" => "Plus".into(),
            "-" => "Minus".into(),
            "pageup" => "Page Up".into(),
            "pagedown" => "Page Down".into(),
            key => {
                let mut chars = key.chars();
                chars
                    .next()
                    .map(|first| first.to_uppercase().chain(chars).collect())
                    .unwrap_or_default()
            }
        };
        let mods = self.modifiers;
        [
            (mods.control, "Ctrl"),
            (mods.alt, "Alt"),
            (mods.shift, "Shift"),
        ]
        .into_iter()
        .filter_map(|(held, name)| held.then_some(name.to_string()))
        .chain([key])
        .collect::<Vec<_>>()
        .join("+")
    }
}

impl TryFrom<String> for Binding {
    type Error = String;

    fn try_from(text: String) -> Result<Self, String> {
        Self::parse(&text).ok_or(text)
    }
}

impl From<Binding> for String {
    fn from(binding: Binding) -> Self {
        let mods = binding.modifiers;
        [
            (mods.control, "ctrl-"),
            (mods.alt, "alt-"),
            (mods.shift, "shift-"),
            (mods.platform, "platform-"),
        ]
        .into_iter()
        .filter_map(|(held, prefix)| held.then_some(prefix))
        .chain([binding.key.as_str()])
        .collect()
    }
}

fn default_binding(command: Command) -> Option<Binding> {
    DEFAULTS
        .iter()
        .find(|(candidate, _)| *candidate == command)
        .and_then(|(_, key)| Binding::parse(key))
}

pub(crate) type Overrides = BTreeMap<Command, Option<Binding>>;

#[derive(Default)]
pub struct Shortcuts {
    overrides: RefCell<Overrides>,
    pub fullscreen: Cell<bool>,
}

impl Shortcuts {
    fn parse(bytes: &[u8]) -> Self {
        Self {
            overrides: RefCell::new(serde_json::from_slice(bytes).unwrap_or_default()),
            fullscreen: Cell::new(false),
        }
    }

    pub fn load() -> Self {
        data_dir()
            .ok()
            .and_then(|dir| fs::read(dir.join("shortcuts.json")).ok())
            .map(|bytes| Self::parse(&bytes))
            .unwrap_or_default()
    }

    fn save(&self) -> Result<()> {
        let dir = data_dir()?;
        let temp = dir.join("shortcuts.json.tmp");
        fs::write(&temp, serde_json::to_vec_pretty(&*self.overrides.borrow())?)?;
        fs::rename(temp, dir.join("shortcuts.json"))?;
        Ok(())
    }

    fn binding(&self, command: Command) -> Option<Binding> {
        match self.overrides.borrow().get(&command) {
            Some(binding) => binding.clone(),
            None => default_binding(command),
        }
    }

    pub fn label(&self, command: Command) -> Option<String> {
        self.binding(command).map(|binding| binding.label())
    }

    fn is_customized(&self) -> bool {
        !self.overrides.borrow().is_empty()
    }

    fn owner(&self, key: &Binding) -> Option<Command> {
        DEFAULTS
            .iter()
            .map(|&(command, _)| command)
            .find(|&command| self.binding(command).as_ref() == Some(key))
    }

    fn command(&self, key: &Binding) -> Option<Command> {
        if key.key == "escape" && key.is_plain() {
            return self.fullscreen.get().then_some(ExitFullscreen);
        }
        self.owner(key)
    }

    fn assign(&self, command: Command, binding: Option<Binding>) {
        let mut overrides = self.overrides.borrow_mut();
        if binding == default_binding(command) {
            overrides.remove(&command);
        } else {
            overrides.insert(command, binding);
        }
    }

    fn validate(&self, command: Command, key: Binding) -> Result<Option<Binding>, &'static str> {
        match key.key.as_str() {
            "backspace" | "delete" if key.is_plain() => Ok(None),
            _ if key.modifiers.platform => Err("System key unsupported"),
            _ if key.is_plain() && !key.is_function_key() => Err("Modifier required"),
            _ if self.owner(&key).is_some_and(|owner| owner != command) => Err("Not available"),
            _ => Ok(Some(key)),
        }
    }

    fn reset(&self) -> Result<()> {
        self.overrides.borrow_mut().clear();
        self.save()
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
            || matches!(key.key.as_str(), "f5" | "f11") && key.is_plain()
            || matches!(key.key.as_str(), "left" | "right") && key.modifiers == Modifiers::alt()
    }
}

#[derive(Default)]
pub struct Editor {
    pub open: bool,
    recording: Option<Command>,
    error: Option<&'static str>,
}

pub fn bind_window(window: &Window, cx: &mut Context<Desktop>) {
    let handle = window.window_handle();
    let desktop = cx.weak_entity();
    cx.intercept_keystrokes(move |event, window, cx| {
        if window.window_handle() != handle {
            return;
        }
        let key = Binding::from_key(&event.keystroke);
        let modifier_only = event.keystroke.is_modifier_key();
        let _ = desktop.update(cx, |this, cx| {
            if this.tour.is_some() && !window.has_active_dialog(cx) {
                let command = this.shortcuts.command(&key);
                let plain = key.is_plain().then_some(key.key.as_str());
                if this.tour_key(plain, command, window, cx) {
                    cx.stop_propagation();
                    window.prevent_default();
                }
            } else if this.shortcut_editor.recording.is_some() {
                cx.stop_propagation();
                window.prevent_default();
                if !modifier_only {
                    this.record_shortcut(key, cx);
                }
            } else if !window.has_active_dialog(cx)
                && let Some(command) = this.shortcuts.command(&key)
            {
                cx.stop_propagation();
                window.prevent_default();
                this.run_shortcut(command, window, cx);
            }
        });
    })
    .detach();
}

impl Desktop {
    fn record_shortcut(&mut self, key: Binding, cx: &mut Context<Self>) {
        let Some(command) = self.shortcut_editor.recording else {
            return;
        };
        if key.key == "escape" && key.is_plain() {
            self.shortcut_editor.recording = None;
            self.shortcut_editor.error = None;
            cx.notify();
            return;
        }
        match self.shortcuts.validate(command, key) {
            Ok(binding) => {
                self.shortcut_editor.recording = None;
                self.shortcut_editor.error = None;
                self.shortcuts.assign(command, binding);
                if let Err(error) = self.shortcuts.save() {
                    eprintln!("Could not save shortcuts: {error:#}");
                    self.error = Some("Could not save keyboard shortcuts.".into());
                }
            }
            Err(message) => self.shortcut_editor.error = Some(message),
        }
        cx.notify();
    }

    pub fn reset_shortcuts(&mut self, cx: &mut Context<Self>) {
        self.shortcut_editor.recording = None;
        self.shortcut_editor.error = None;
        if let Err(error) = self.shortcuts.reset() {
            eprintln!("Could not save shortcuts: {error:#}");
            self.error = Some("Could not save keyboard shortcuts.".into());
        }
        cx.notify();
    }

    pub fn shortcuts_customized(&self) -> bool {
        self.shortcuts.is_customized()
    }
}

pub fn editor(desktop: &Entity<Desktop>, cx: &App) -> [Div; 2] {
    let this = desktop.read(cx);
    let editor = &this.shortcut_editor;
    let muted = cx.theme().muted_foreground;
    let key_button = |command: Command| {
        let recording = editor.recording == Some(command);
        let label: SharedString = match (recording, editor.error) {
            (true, Some(error)) => error.into(),
            (true, None) => "Press keys…".into(),
            (false, _) => this
                .shortcuts
                .binding(command)
                .map_or("None".into(), |binding| binding.label().into()),
        };
        let desktop = desktop.clone();
        Button::new(SharedString::from(format!("shortcut-{command:?}")))
            .small()
            .ghost()
            .cursor_pointer()
            .bg(rgb(if recording {
                palette().control_hover
            } else {
                palette().field
            }))
            .when(recording, |button| {
                button
                    .border_1()
                    .border_color(rgb(palette().border_focus))
                    .when(editor.error.is_some(), |button| {
                        button.text_color(rgb(palette().error_foreground))
                    })
            })
            .label(label)
            .on_click(move |_, _, cx| {
                desktop.update(cx, |this, cx| {
                    this.shortcut_editor.recording = Some(command);
                    this.shortcut_editor.error = None;
                    cx.notify();
                });
            })
    };
    let row = |label: &'static str, recording: bool, keys: Div| {
        h_flex()
            .py_2()
            .gap_3()
            .justify_between()
            .child(
                v_flex()
                    .gap(px(2.))
                    .text_sm()
                    .line_height(px(18.))
                    .child(label)
                    .when(recording, |info| {
                        info.child(
                            div()
                                .text_xs()
                                .line_height(px(16.))
                                .text_color(muted)
                                .child("Esc to cancel, Delete to remove"),
                        )
                    }),
            )
            .child(keys)
    };
    let mut rows = Vec::new();
    for &(label, commands) in ROWS {
        let mut keys = h_flex().gap_1p5().items_center();
        for (index, &command) in commands.iter().enumerate() {
            if index > 0 {
                keys = keys.child(div().text_xs().text_color(muted).child("or"));
            }
            keys = keys.child(key_button(command));
        }
        let recording = editor
            .recording
            .is_some_and(|command| commands.contains(&command));
        rows.push(row(label, recording, keys));
    }
    rows.push(row(
        "Exit full screen",
        false,
        h_flex().child(
            div()
                .px_2()
                .h_6()
                .flex()
                .items_center()
                .rounded_md()
                .text_sm()
                .text_color(muted)
                .child("Esc"),
        ),
    ));
    let divider = || div().h_px().bg(cx.theme().border);
    let second = rows.split_off(rows.len().div_ceil(2));
    [rows, second].map(|rows| {
        let mut column = v_flex();
        for (index, row) in rows.into_iter().enumerate() {
            if index > 0 {
                column = column.child(divider());
            }
            column = column.child(row);
        }
        column
    })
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
                    let previous = this.active;
                    window.blur(cx);
                    this.select(site, window, cx);
                    if let Some(page) = this.pages.get(&this.active) {
                        let _ = page.view.read(cx).focus();
                    }
                    if this.active != previous {
                        this.notify_site_switch(previous, cx);
                    }
                });
            }
            AlwaysOnTop => {
                let mut next = self.settings;
                next.always_on_top = !next.always_on_top;
                self.apply_settings(next, window, cx);
                if self.settings.always_on_top == next.always_on_top {
                    self.notify_always_on_top(cx);
                }
            }
            Mute => {
                self.toggle_mute(cx);
                self.notify_mute(cx);
            }
            ZoomIn => self.change_zoom(Zoom::In, cx),
            ZoomOut => self.change_zoom(Zoom::Out, cx),
            ZoomReset => self.change_zoom(Zoom::Reset, cx),
            Fullscreen | ExitFullscreen => {
                let entering = !window.is_fullscreen();
                if command == Fullscreen || !entering {
                    window.blur(cx);
                    window.toggle_fullscreen();
                    if entering {
                        self.notify_fullscreen(cx);
                    } else {
                        self.exit_page_fullscreen(cx);
                        self.clear_fullscreen_notice(cx);
                    }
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
    let colors = serde_json::to_string(&palette().css_variables())?;
    view.evaluate_script(&format!("({})({colors})", include_str!("find.js")))?;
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
            VK_BACK => "backspace".into(),
            VK_DELETE => "delete".into(),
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

    fn key(text: &str) -> Binding {
        Binding::parse(text).unwrap()
    }

    #[test]
    fn custom_bindings_replace_defaults_and_survive_a_reload() {
        let shortcuts = Shortcuts::default();
        shortcuts.assign(Reload, Some(key("ctrl-shift-r")));
        shortcuts.assign(ReloadAlt, None);
        shortcuts.assign(Mute, Some(key("ctrl-m")));
        let saved = serde_json::to_value(&*shortcuts.overrides.borrow()).unwrap();
        assert_eq!(
            saved,
            serde_json::json!({"reload": "ctrl-shift-r", "reload-alt": null})
        );

        let restored = Shortcuts::parse(saved.to_string().as_bytes());
        assert_eq!(restored.command(&key("ctrl-shift-r")), Some(Reload));
        assert_eq!(restored.command(&key("ctrl-r")), None);
        assert_eq!(restored.command(&key("f5")), None);
        assert_eq!(restored.command(&key("ctrl-m")), Some(Mute));

        restored.assign(Reload, Some(key("ctrl-r")));
        restored.assign(ReloadAlt, Some(key("f5")));
        assert!(!restored.is_customized());
        assert!(!Shortcuts::parse(b"{\"reload\": 3}").is_customized());
    }

    #[test]
    fn recording_follows_the_electron_rules() {
        let shortcuts = Shortcuts::default();
        assert_eq!(shortcuts.validate(Mute, key("m")), Err("Modifier required"));
        assert_eq!(shortcuts.validate(Mute, key("f6")), Ok(Some(key("f6"))));
        assert_eq!(
            shortcuts.validate(Mute, key("shift-m")),
            Ok(Some(key("shift-m")))
        );
        assert_eq!(
            shortcuts.validate(Mute, key("ctrl-1")),
            Err("Not available")
        );
        assert_eq!(
            shortcuts.validate(ChessCom, key("ctrl-1")),
            Ok(Some(key("ctrl-1")))
        );
        assert_eq!(
            shortcuts.validate(Mute, key("platform-m")),
            Err("System key unsupported")
        );
        assert_eq!(shortcuts.validate(Mute, key("delete")), Ok(None));
        assert_eq!(shortcuts.validate(Mute, key("backspace")), Ok(None));
    }

    #[test]
    fn labels_and_saved_text_match_the_keys() {
        for (text, label) in [
            ("ctrl-alt-p", "Ctrl+Alt+P"),
            ("alt-left", "Alt+←"),
            ("ctrl--", "Ctrl+Minus"),
            ("ctrl-+", "Ctrl+Plus"),
            ("f5", "F5"),
            ("ctrl-shift-pageup", "Ctrl+Shift+Page Up"),
        ] {
            let binding = key(text);
            assert_eq!(binding.label(), label);
            assert_eq!(String::from(binding), text);
        }
        assert_eq!(Binding::parse("hyper-x"), None);
        assert_eq!(Binding::parse(""), None);
    }
}
