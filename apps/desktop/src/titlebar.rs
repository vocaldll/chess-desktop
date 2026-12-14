use gpui_kit::{
    App, AssetSource, Context, DispatchPhase, Focusable, MouseButton, MouseDownEvent,
    NavigationDirection, Pixels, Render, Window, WindowControlArea, assets, canvas,
    component::{
        ActiveTheme, Disableable, Icon, IconName, Sizable, TITLE_BAR_HEIGHT, TitleBar, WindowExt,
        button::{Button, ButtonVariants},
        dialog::{AlertDialog, Dialog},
        h_flex,
        input::{Input, InputEvent, InputState},
    },
    deferred, div,
    prelude::*,
    px, rgb, svg, transparent_black,
};

use crate::{
    Desktop, Page, Site,
    palette::palette,
    zoom::{self, Zoom},
};

assets::icon_assets!(TitleBarIcons, [House, ZoomIn, ZoomOut]);

const HEIGHT: Pixels = px(40.);

pub trait CenterOnPage: Styled + Sized {
    fn center_on_page(self) -> Self;
}

// GPUI centers dialogs in the whole window. Shifting them by half the title bar
// centers them in the page area below it without changing their layout.
impl CenterOnPage for Dialog {
    fn center_on_page(self) -> Self {
        self.centered().relative().top(HEIGHT / 2.)
    }
}

impl CenterOnPage for AlertDialog {
    fn center_on_page(self) -> Self {
        self.centered().relative().top(HEIGHT / 2.)
    }
}

// Windows reports presses over drag areas as non-client input, and GPUI ignores
// side buttons there. Resend them as client input.
#[cfg(windows)]
pub fn receive_side_buttons_over_drag_areas(window: &Window) -> anyhow::Result<()> {
    use windows::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
        Graphics::Gdi::ScreenToClient,
        UI::{
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{WM_NCXBUTTONDOWN, WM_NCXBUTTONUP, WM_XBUTTONDOWN, WM_XBUTTONUP},
        },
    };
    use wry::raw_window_handle::{HasWindowHandle, RawWindowHandle};

    unsafe extern "system" fn subclass(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _: usize,
        _: usize,
    ) -> LRESULT {
        let client_message = match message {
            WM_NCXBUTTONDOWN => WM_XBUTTONDOWN,
            WM_NCXBUTTONUP => WM_XBUTTONUP,
            _ => return unsafe { DefSubclassProc(hwnd, message, wparam, lparam) },
        };
        let mut point = POINT {
            x: (lparam.0 & 0xffff) as i16 as i32,
            y: ((lparam.0 >> 16) & 0xffff) as i16 as i32,
        };
        let _ = unsafe { ScreenToClient(hwnd, &mut point) };
        let lparam = LPARAM(((point.y as u16 as isize) << 16) | point.x as u16 as isize);
        // Both messages name the button in the high word. The low word holds a
        // hit-test code here but key flags in the client message.
        let wparam = WPARAM(wparam.0 & 0xffff_0000);
        unsafe { DefSubclassProc(hwnd, client_message, wparam, lparam) }
    }

    let RawWindowHandle::Win32(handle) = HasWindowHandle::window_handle(window)?.as_raw() else {
        anyhow::bail!("Expected a Win32 window");
    };
    // GPUI owns the live HWND and calls this on its UI thread.
    unsafe { SetWindowSubclass(HWND(handle.hwnd.get() as *mut _), Some(subclass), 1, 0) }.ok()?;
    Ok(())
}

pub fn icon_button(label: &'static str, icon: impl Into<Icon>) -> Button {
    Button::new(label)
        .ghost()
        .small()
        .icon(icon)
        .tooltip(label)
        .accessibility_label(label)
}

impl Page {
    fn navigation_button(
        &self,
        label: &'static str,
        icon: impl Into<Icon>,
        run: impl Fn(&mut gpui_webview::WebView) -> anyhow::Result<()> + 'static,
    ) -> Button {
        let view = self.view.clone();
        icon_button(label, icon)
            .cursor_pointer()
            .on_click(move |_, _, cx| {
                if let Err(error) = view.update(cx, |view, _| run(view)) {
                    eprintln!("{label} failed: {error:#}");
                }
            })
    }

    fn history_button(&self, direction: NavigationDirection, cx: &App) -> Button {
        let button = match direction {
            NavigationDirection::Back => {
                self.navigation_button("Back", IconName::ArrowLeft, |view| view.back())
            }
            NavigationDirection::Forward => {
                self.navigation_button("Forward", IconName::ArrowRight, |view| view.forward())
            }
        };
        let enabled = self.can_go(direction, cx);
        button
            .disabled(!enabled)
            .when(!enabled, |button| button.cursor_default())
    }
}

impl Desktop {
    pub fn navigate_history(&self, direction: NavigationDirection, cx: &mut App) {
        if let Some(page) = self.pages.get(&self.active) {
            let _ = page.view.update(cx, |view, _| match direction {
                NavigationDirection::Back => view.back(),
                NavigationDirection::Forward => view.forward(),
            });
        }
    }

    pub fn address_bar(
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> gpui_kit::Entity<InputState> {
        let address = cx.new(|cx| InputState::new(window, cx));
        cx.subscribe_in(
            &address,
            window,
            |this, input, event: &InputEvent, window, cx| match event {
                InputEvent::PressEnter { .. } => {
                    let Some(url) = this.active.address(&input.read(cx).value()) else {
                        this.address_hint = Some(format!("Use a {} URL", this.active.domain()));
                        cx.notify();
                        return;
                    };
                    if let Some(page) = this.pages.get(&this.active) {
                        let view = page.view.read(cx);
                        if view.raw().load_url(&url).is_ok() {
                            let _ = view.focus();
                            window.blur(cx);
                            this.address_hint = None;
                        } else {
                            this.address_hint = Some("Couldn’t open this page".into());
                        }
                        cx.notify();
                    }
                }
                InputEvent::Blur => {
                    this.address_hint = None;
                    this.sync_address(window, cx);
                    cx.notify();
                }
                InputEvent::Focus => {
                    input.update(cx, |input, cx| input.select_all(window, cx));
                    cx.notify();
                }
                InputEvent::Change => {
                    if this.address_hint.take().is_some() {
                        cx.notify();
                    }
                }
            },
        )
        .detach();
        address
    }

    pub fn sync_address(&self, window: &mut Window, cx: &mut App) {
        let address = self
            .pages
            .get(&self.active)
            .and_then(|page| page.view.read(cx).raw().url().ok())
            .filter(|url| self.active.allows(url))
            .unwrap_or_else(|| self.active.home().into());
        self.address
            .update(cx, |input, cx| input.set_value(address, window, cx));
    }

    fn navigation_group(&self, cx: &Context<Self>) -> gpui_kit::Div {
        // Keep the title bar's native drag hitbox behind the interactive groups.
        h_flex()
            .occlude()
            .when(self.settings_slider.is_some(), |group| {
                group.capture_any_mouse_down(cx.listener(
                    |this, event: &MouseDownEvent, window, cx| {
                        if event.button == MouseButton::Left {
                            this.close_settings(window, cx);
                        }
                    },
                ))
            })
    }

    fn navigation(&self, cx: &Context<Self>) -> impl IntoElement {
        let mut navigation = self.navigation_group(cx).gap_1();
        if let Some(page) = self.pages.get(&self.active) {
            let home = self.active.home();
            let reload = if page.indicator.read(cx).is_loading() {
                let site = self.active;
                icon_button("Stop loading", IconName::Close)
                    .cursor_pointer()
                    .on_click(cx.listener(move |this, _, _, cx| {
                        if let Err(error) = this.pages[&site].stop(cx) {
                            eprintln!("Stop loading failed: {error:#}");
                        }
                        cx.notify();
                    }))
            } else {
                page.navigation_button("Reload", IconName::RotateCw, |view| {
                    Ok(view.raw().reload()?)
                })
            };
            navigation = navigation
                .child(page.history_button(NavigationDirection::Back, cx))
                .child(page.history_button(NavigationDirection::Forward, cx))
                .child(reload)
                .when_some(
                    TitleBarIcons
                        .load(&assets::IconName::House.path())
                        .ok()
                        .flatten(),
                    |row, data| {
                        row.child(page.navigation_button(
                            "Home",
                            Icon::default().data(&data),
                            move |view| Ok(view.raw().load_url(home)?),
                        ))
                    },
                );
        }

        navigation
    }

    fn zoom_button(percent: u16, cx: &Context<Self>) -> Button {
        let icon = if percent > zoom::DEFAULT {
            assets::IconName::ZoomIn
        } else {
            assets::IconName::ZoomOut
        };
        let label = format!("Zoom is {percent}%, click to reset");
        Button::new("reset-zoom")
            .ghost()
            .xsmall()
            .rounded(px(10.))
            .px(px(7.))
            .bg(rgb(palette().control_hover))
            .text_color(rgb(palette().icon))
            .cursor_pointer()
            .tooltip(label.clone())
            .accessibility_label(label)
            .child(
                h_flex()
                    .gap(px(3.))
                    .text_size(px(11.))
                    .when_some(
                        TitleBarIcons.load(&icon.path()).ok().flatten(),
                        |row, data| {
                            row.child(
                                svg()
                                    .data(&data)
                                    .size(px(12.))
                                    .text_color(rgb(palette().icon)),
                            )
                        },
                    )
                    .child(format!("{percent}%")),
            )
            .on_click(cx.listener(|this, _, _, cx| this.change_zoom(Zoom::Reset, cx)))
    }

    fn address_field(&self, window: &Window, cx: &mut Context<Self>) -> impl IntoElement {
        let mut switcher = h_flex().gap_1();
        for site in [Site::ChessCom, Site::Lichess] {
            let active = self.active == site;
            let icon = h_flex()
                .relative()
                .size(px(24.))
                .justify_center()
                .child(
                    site.mark(px(16.), cx)
                        .when(!active, |mark| mark.opacity(0.38)),
                )
                .when_some(self.pages.get(&site).filter(|_| active), |icon, page| {
                    icon.child(page.indicator.clone())
                });
            switcher = switcher.child(
                Button::new(site.name())
                    .cursor_pointer()
                    .ghost()
                    .small()
                    .px(px(2.))
                    .tooltip(site.name())
                    .accessibility_label(site.name())
                    .child(icon)
                    .on_click(cx.listener(move |_, _, window, cx| {
                        Self::run_in_task(window, cx, move |this, window, cx| {
                            this.select(site, window, cx)
                        })
                    })),
            );
        }
        let focused = self.address.focus_handle(cx).is_focused(window);
        let zoom = self.settings.zoom.get(self.active);
        self.navigation_group(cx)
            .w(px(520.))
            .max_w(gpui_kit::relative(0.52))
            .h(px(30.))
            .rounded_lg()
            .bg(rgb(palette().field))
            .border_1()
            .border_color(rgb(if self.address_hint.is_some() {
                palette().warning
            } else if focused {
                palette().border_focus
            } else {
                palette().border
            }))
            .px_1()
            .child(switcher)
            .child(div().mx_1().w_px().h_4().bg(cx.theme().border))
            .child(
                div()
                    .min_w_0()
                    .flex_1()
                    .when(focused, |field| {
                        field
                            .on_mouse_down_out(|_, window, cx| window.blur(cx))
                            .capture_key_down(|event, window, cx| {
                                if event.keystroke.key == "escape" {
                                    window.blur(cx);
                                    cx.stop_propagation();
                                }
                            })
                    })
                    .child(Input::new(&self.address).small().appearance(false)),
            )
            .when_some(self.address_hint.clone(), |bar, hint| {
                bar.child(
                    h_flex()
                        .flex_none()
                        .gap_1()
                        .pr_2()
                        .text_xs()
                        .text_color(rgb(palette().warning_foreground))
                        .child(Icon::new(IconName::CircleAlert).with_size(px(14.)))
                        .child(hint),
                )
            })
            .when(zoom != zoom::DEFAULT, |bar| {
                bar.child(Self::zoom_button(zoom, cx))
            })
    }

    fn title_bar(&self, window: &Window, cx: &mut Context<Self>) -> TitleBar {
        let bar = TitleBar::new()
            .on_close_window(cx.listener(|this, _, window, cx| this.request_close(window, cx)))
            .h(HEIGHT)
            .pl_0()
            .bg(transparent_black());
        if self.tour.is_some() {
            return bar;
        }
        // Both sides grow equally from their resting widths, so the update pill fills spare
        // space and truncates instead of moving the address field.
        let actions = h_flex()
            .flex_grow(1.)
            .flex_shrink_0()
            .flex_basis(px(32.))
            .min_w_0()
            .justify_end()
            .pr_2()
            .child(
                h_flex()
                    .occlude()
                    .min_w_0()
                    .gap_2()
                    .children(self.update_pill(cx))
                    .child(
                        icon_button("Settings", IconName::Settings)
                            .flex_none()
                            .cursor_pointer()
                            .on_click(
                                cx.listener(|this, _, window, cx| this.toggle_settings(window, cx)),
                            ),
                    ),
            );
        let content = h_flex()
            .size_full()
            .pl_3()
            .cursor_default()
            .child(
                h_flex()
                    .flex_grow(1.)
                    .flex_shrink_0()
                    .flex_basis(px(124.))
                    .child(self.navigation(cx)),
            )
            .child(self.address_field(window, cx))
            .child(actions);
        // GPUI renders the window controls outside the draggable content.
        bar.cursor_pointer().child(content)
    }
}

impl Site {
    pub fn mark(self, size: Pixels, cx: &App) -> gpui_kit::Svg {
        let (data, color): (&[u8], _) = match self {
            Site::ChessCom => (include_bytes!("chesscom.svg"), rgb(0x81b64c).into()),
            Site::Lichess => (include_bytes!("lichess.svg"), cx.theme().foreground),
        };
        svg().data(data).size(size).text_color(color)
    }
}

// The dialog's drag area blocks hit testing on the title bar's built-in controls.
fn raised_window_controls(window: &Window, cx: &Context<Desktop>) -> impl IntoElement {
    let desktop = cx.entity();
    let theme = cx.theme();
    let control = |id: &'static str, icon: IconName, area: WindowControlArea| {
        let close = area == WindowControlArea::Close;
        let (hover_bg, active_bg, hover_fg) = if close {
            (theme.danger, theme.danger_active, theme.danger_foreground)
        } else {
            (
                theme.secondary_hover,
                theme.secondary_active,
                theme.secondary_foreground,
            )
        };
        let desktop = desktop.clone();
        div()
            .id(id)
            .occlude()
            .cursor_pointer()
            .flex()
            .w(TITLE_BAR_HEIGHT)
            .h_full()
            .items_center()
            .justify_center()
            .text_color(theme.foreground)
            .hover(|style| style.bg(hover_bg).text_color(hover_fg))
            .active(|style| style.bg(active_bg).text_color(hover_fg))
            .when(cfg!(windows), |control| control.window_control_area(area))
            .when(cfg!(target_os = "linux"), |control| {
                control.on_click(move |_, window, cx| {
                    cx.stop_propagation();
                    match area {
                        WindowControlArea::Min => window.minimize_window(),
                        WindowControlArea::Max => window.zoom_window(),
                        _ => desktop.update(cx, |this, cx| this.request_close(window, cx)),
                    }
                })
            })
            .child(Icon::new(icon).small())
    };
    deferred(
        h_flex()
            .absolute()
            .top_0()
            .right_0()
            .h(HEIGHT)
            // Match the built-in controls' inset above the title bar's bottom border.
            .pb_px()
            .child(control(
                "raised-minimize",
                IconName::WindowMinimize,
                WindowControlArea::Min,
            ))
            .child(control(
                "raised-maximize",
                if window.is_maximized() {
                    IconName::WindowRestore
                } else {
                    IconName::WindowMaximize
                },
                WindowControlArea::Max,
            ))
            .child(control(
                "raised-close",
                IconName::WindowClose,
                WindowControlArea::Close,
            )),
    )
    .with_priority(100)
}

impl Render for Desktop {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let fullscreen = window.is_fullscreen();
        self.shortcuts.fullscreen.set(fullscreen);
        let desktop = cx.weak_entity();
        // The child webview handles its own side buttons. GPUI receives the rest,
        // but title bar controls occlude element listeners, so listen on the window.
        let side_buttons = canvas(
            |_, _, _| {},
            move |_, _, window, _| {
                window.on_mouse_event(move |event: &MouseDownEvent, phase, window, cx| {
                    if phase == DispatchPhase::Capture
                        && let MouseButton::Navigate(direction) = event.button
                        && !window.has_active_dialog(cx)
                    {
                        let _ = desktop.update(cx, |this, cx| this.navigate_history(direction, cx));
                    }
                });
            },
        );
        let title_bar_shown = !fullscreen || self.address.focus_handle(cx).is_focused(window);
        let raise_bar = self.settings_slider.is_some() && !self.closing;
        let raise_controls =
            !raise_bar && !fullscreen && !cfg!(target_os = "macos") && window.has_active_dialog(cx);
        let root = div()
            .flex()
            .flex_col()
            .size_full()
            .bg(palette().backdrop())
            .text_color(cx.theme().foreground)
            .text_sm()
            .when(title_bar_shown, |root| {
                let bar = self.title_bar(window, cx).when(raise_controls, |bar| {
                    bar.window_controls(false).pr(TITLE_BAR_HEIGHT * 3.)
                });
                if raise_bar {
                    // The dialog backdrop below closes settings on any press past its own
                    // 34px title bar allowance, which misses our taller bar and the Linux frame inset.
                    let bar = div().flex().flex_col().flex_shrink_0().occlude().child(bar);
                    root.child(deferred(bar).with_priority(100))
                } else {
                    root.child(bar)
                }
            })
            .when(raise_controls, |root| {
                root.child(raised_window_controls(window, cx))
            })
            .when_some(self.error.clone(), |root, message| {
                root.child(
                    h_flex()
                        .px_3()
                        .py_1()
                        .gap_2()
                        .bg(rgb(palette().alert_background))
                        .text_color(rgb(palette().alert_foreground))
                        .text_sm()
                        .child(Icon::new(IconName::CircleAlert).small())
                        .child(div().flex_1().child(message))
                        .child(
                            icon_button("Dismiss", IconName::Close).on_click(cx.listener(
                                |this, _, _, cx| {
                                    this.error = None;
                                    cx.notify();
                                },
                            )),
                        ),
                )
            });
        if let Some(tour) = &self.tour {
            return root.child(self.render_tour(tour, cx));
        }
        root.child(side_buttons)
            .when_some(self.pages.get(&self.active), |root, page| {
                if let Some(url) = &page.failed_url {
                    return root.child(page.failure_screen(self.active, url, cx));
                }
                root.child(div().flex_1().min_h_0().child(page.view.clone()))
            })
    }
}
