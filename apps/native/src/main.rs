#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod site;

use std::collections::HashMap;

use anyhow::{Context as _, Result};
use gpui_kit::{
    App, Bounds, Div, Entity, Stateful, Window, WindowBounds, WindowOptions, div, prelude::*, px,
    rgb, size,
};
use gpui_webview::WebView;
use site::Site;
use wry::{NewWindowResponse, PageLoadEvent, PermissionResponse, WebContext, WebViewBuilder};

struct Page {
    view: Entity<WebView>,
    _context: WebContext,
}

impl Page {
    fn open(site: Site, window: &mut Window, cx: &mut Context<Desktop>) -> Result<Self> {
        let profile = dirs::data_local_dir()
            .context("Missing local data directory")?
            .join("chess-desktop-native")
            .join(site.domain());
        let mut directory = std::fs::DirBuilder::new();
        #[cfg(target_os = "linux")]
        {
            use std::os::unix::fs::DirBuilderExt;
            directory.mode(0o700);
        }
        directory.recursive(true).create(&profile)?;
        let mut context = WebContext::new(Some(profile));
        let (loaded, events) = async_channel::bounded(1);
        let builder = WebViewBuilder::new_with_web_context(&mut context)
            .with_navigation_handler(move |url| site.allows(&url))
            .with_on_page_load_handler(move |event, url| {
                if matches!(event, PageLoadEvent::Finished) && site.allows(&url) {
                    let _ = loaded.try_send(());
                }
            })
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_permission_handler(|_| PermissionResponse::Deny)
            .with_download_started_handler(|_, _| false)
            .with_devtools(false)
            .with_background_color((14, 14, 14, 255))
            .with_url(site.home());
        let view = WebView::build(builder, window, cx)?;
        cx.spawn(async move |desktop, cx| {
            while events.recv().await.is_ok() {
                let _ = desktop.update(cx, |desktop, cx| {
                    if desktop.hide_chat {
                        desktop.pages[&site].set_chat_hidden(true, cx);
                    }
                });
            }
        })
        .detach();
        Ok(Self {
            view: cx.new(|_| view),
            _context: context,
        })
    }

    fn set_chat_hidden(&self, hidden: bool, cx: &App) {
        let script = if hidden {
            include_str!("hide-chat.js")
        } else {
            "document.getElementById('chess-desktop-hide-chat')?.remove()"
        };
        if let Err(error) = self.view.read(cx).raw().evaluate_script(script) {
            eprintln!("Failed to update chat visibility: {error}");
        }
    }
}

struct Desktop {
    active: Site,
    pages: HashMap<Site, Page>,
    hide_chat: bool,
    error: Option<String>,
}

impl Desktop {
    fn select(&mut self, site: Site, window: &mut Window, cx: &mut Context<Self>) {
        if let Err(error) = self.show(site, window, cx) {
            eprintln!("Failed to open {}: {error:#}", site.name());
            self.error = Some(format!(
                "Could not open {}. Select it to retry.",
                site.name()
            ));
        } else {
            self.error = None;
        }
        cx.notify();
    }

    fn show(&mut self, site: Site, window: &mut Window, cx: &mut Context<Self>) -> Result<()> {
        if let std::collections::hash_map::Entry::Vacant(entry) = self.pages.entry(site) {
            entry.insert(Page::open(site, window, cx)?);
        }
        if self.active != site {
            if let Some(previous) = self.pages.get(&self.active) {
                previous.view.read(cx).set_visible(false)?;
            }
            self.active = site;
        }
        self.pages[&site].view.read(cx).set_visible(true)?;
        Ok(())
    }
}

fn button(label: &'static str) -> Stateful<Div> {
    div()
        .id(label)
        .cursor_pointer()
        .rounded_md()
        .px_3()
        .py_1()
        .hover(|button| button.bg(rgb(0x404040)))
        .child(label)
}

impl Render for Desktop {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let mut toolbar = div()
            .flex()
            .items_center()
            .gap_1()
            .px_3()
            .h(px(48.))
            .flex_none();
        for site in [Site::ChessCom, Site::Lichess] {
            toolbar = toolbar.child(
                button(site.name())
                    .when(site == self.active, |button| button.bg(rgb(0x343434)))
                    .on_click(
                        cx.listener(move |this, _, window, cx| this.select(site, window, cx)),
                    ),
            );
        }
        if let Some(page) = self.pages.get(&self.active) {
            toolbar = toolbar.child(div().mx_2().w_px().h_5().bg(rgb(0x404040)));
            let site = self.active;
            let navigation = |label, action: fn(&mut WebView, Site) -> Result<()>| {
                let view = page.view.clone();
                button(label).on_click(move |_, _, cx| {
                    if let Err(error) = view.update(cx, |view, _| action(view, site)) {
                        eprintln!("{label} failed: {error:#}");
                    }
                })
            };
            toolbar = toolbar
                .child(navigation("Back", |view, _| view.back()))
                .child(navigation("Forward", |view, _| view.forward()))
                .child(navigation("Reload", |view, _| Ok(view.raw().reload()?)))
                .child(navigation("Home", |view, site| {
                    Ok(view.raw().load_url(site.home())?)
                }))
                .child(div().flex_1())
                .child(
                    button(if self.hide_chat {
                        "Show chat"
                    } else {
                        "Hide chat"
                    })
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.hide_chat = !this.hide_chat;
                        for page in this.pages.values() {
                            page.set_chat_hidden(this.hide_chat, cx);
                        }
                        cx.notify();
                    })),
                );
        }
        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(rgb(0x0e0e0e))
            .text_color(rgb(0xf0f0f0))
            .text_sm()
            .child(toolbar)
            .children(self.error.clone())
            .when_some(self.pages.get(&self.active), |root, page| {
                root.child(div().flex_1().min_h_0().child(page.view.clone()))
            })
    }
}

fn main() -> Result<()> {
    // WebView2 child windows require GPUI's non-DirectComposition renderer.
    #[cfg(target_os = "windows")]
    unsafe {
        std::env::set_var("GPUI_DISABLE_DIRECT_COMPOSITION", "true");
    }

    #[cfg(target_os = "linux")]
    let app = {
        // Wry creates GTK objects for the persistent context before WebView::build.
        gtk::gdk::set_allowed_backends("x11");
        gtk::init()?;
        gpui_kit::platform::linux(gpui_kit::WindowingModes::X11)
    };
    #[cfg(not(target_os = "linux"))]
    let app = gpui_kit::application();

    app.run(|cx| {
        gpui_kit::init(cx);
        cx.on_window_closed(|cx, _| cx.quit()).detach();
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                None,
                size(px(1280.), px(820.)),
                cx,
            ))),
            window_min_size: Some(size(px(800.), px(600.))),
            ..Default::default()
        };
        let open = gpui_kit::open_window(options, cx, |window, cx| {
            window.set_window_title("Chess Desktop");
            cx.new(|cx| {
                let mut desktop = Desktop {
                    active: Site::ChessCom,
                    pages: HashMap::new(),
                    hide_chat: false,
                    error: None,
                };
                desktop.select(Site::ChessCom, window, cx);
                desktop
            })
        });
        cx.spawn(async move |cx| {
            if let Err(error) = open.await {
                eprintln!("Failed to open Chess Desktop: {error:#}");
                cx.update(|cx| cx.quit());
            }
        })
        .detach();
    });
    Ok(())
}
