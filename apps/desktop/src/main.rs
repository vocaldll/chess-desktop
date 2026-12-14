#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod activity;
mod awake;
mod close;
#[cfg(not(target_os = "macos"))]
mod context_menu;
mod crash_reports;
mod discord;
mod failure;
mod instance;
mod links;
mod loading;
mod migration;
#[cfg(not(target_os = "macos"))]
mod notice;
mod notifications;
mod onboarding;
mod palette;
mod review;
mod session;
mod settings;
mod shortcuts;
mod sign_in;
mod site;
mod titlebar;
mod updates;
mod volume;
mod whats_new;
mod window_level;
mod zoom;

use std::{
    cell::Cell,
    collections::HashMap,
    path::PathBuf,
    process::ExitCode,
    rc::Rc,
    time::{Duration, Instant},
};

use activity::Detector;
use anyhow::Result;
use discord::{Discord, Presence};
use gpui_kit::{
    App, Entity, Focusable, NavigationDirection, Task, Window,
    component::{Theme, ThemeMode, input::InputState, slider::SliderState},
    prelude::*,
};
use gpui_webview::WebView;
use loading::LoadIndicator;
use settings::Settings;
use site::Site;
use wry::{NewWindowResponse, PageLoadEvent, PermissionResponse, WebContext, WebViewBuilder};

struct Page {
    view: Entity<WebView>,
    monitor: Option<Task<()>>,
    status: Option<activity::Status>,
    indicator: Entity<LoadIndicator>,
    failed_url: Option<String>,
    notifications: Rc<Cell<bool>>,
    // Dropping the page stops its queued events from reaching a replacement page.
    _events: Task<()>,
    context: WebContext,
}

enum PageEvent {
    Started,
    #[cfg(not(target_os = "macos"))]
    Failed(String),
    Link(String),
    #[cfg(not(target_os = "macos"))]
    OpenInBrowser(String),
    #[cfg(not(target_os = "macos"))]
    CopyText(String),
    SignInHelp(sign_in::Provider),
    Shortcut(shortcuts::Command),
    ReviewRequested(String),
    ImportResult(String),
    Review {
        game: String,
        pgn: String,
    },
    Finished {
        url: String,
    },
    Downloaded {
        path: Option<PathBuf>,
        success: bool,
    },
    #[cfg(target_os = "windows")]
    Focused,
    #[cfg(target_os = "windows")]
    Fullscreen(bool),
    #[cfg(not(target_os = "macos"))]
    History,
}

impl Page {
    fn stop(&self, cx: &mut App) -> Result<()> {
        let view = self.view.read(cx).raw();
        #[cfg(target_os = "windows")]
        {
            use wry::WebViewExtWindows;
            // The button callback runs on the WebView2 controller's UI thread.
            unsafe { view.webview().Stop()? };
        }
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            view.webview().stop_loading();
        }
        #[cfg(target_os = "macos")]
        {
            use wry::WebViewExtMacOS;
            // The WKWebView is accessed on the main thread.
            unsafe { view.webview().stopLoading() };
        }
        self.indicator
            .update(cx, |indicator, _| *indicator = LoadIndicator::Idle);
        Ok(())
    }

    fn can_go(&self, direction: NavigationDirection, cx: &App) -> bool {
        let view = self.view.read(cx).raw();
        let back = direction == NavigationDirection::Back;
        #[cfg(target_os = "windows")]
        {
            use wry::WebViewExtWindows;
            let mut allowed = Default::default();
            // WebView2 is queried on its UI thread.
            let result = unsafe {
                if back {
                    view.webview().CanGoBack(&mut allowed)
                } else {
                    view.webview().CanGoForward(&mut allowed)
                }
            };
            result.is_ok() && allowed.as_bool()
        }
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            let view = view.webview();
            if back {
                view.can_go_back()
            } else {
                view.can_go_forward()
            }
        }
        #[cfg(target_os = "macos")]
        {
            use wry::WebViewExtMacOS;
            let view = view.webview();
            // The WKWebView is accessed on the main thread.
            unsafe {
                if back {
                    view.canGoBack()
                } else {
                    view.canGoForward()
                }
            }
        }
    }

    fn open(
        site: Site,
        start_url: &str,
        accelerated: bool,
        notifications_enabled: bool,
        shortcuts: Rc<shortcuts::Shortcuts>,
        window: &mut Window,
        cx: &mut Context<Desktop>,
    ) -> Result<Self> {
        let profile = settings::data_dir()?.join(site.domain());
        let mut directory = std::fs::DirBuilder::new();
        #[cfg(target_os = "linux")]
        {
            use std::os::unix::fs::DirBuilderExt;
            directory.mode(0o700);
        }
        directory.recursive(true).create(&profile)?;
        let mut context = WebContext::new(Some(profile));
        let (sender, events) = async_channel::unbounded();
        let ipc_sender = sender.clone();
        let key_sender = sender.clone();
        #[cfg(target_os = "windows")]
        let focus_sender = sender.clone();
        #[cfg(target_os = "windows")]
        let fullscreen_sender = sender.clone();
        #[cfg(not(target_os = "macos"))]
        let history_sender = sender.clone();
        let navigation_sender = sender.clone();
        let popup_sender = sender.clone();
        let download_sender = sender.clone();
        #[cfg(not(target_os = "macos"))]
        let menu_sender = sender.clone();
        #[cfg(not(target_os = "macos"))]
        let failure_sender = sender.clone();
        // Only the document-start click listener gets this prefix. Page IPC also carries PGNs.
        let link_prefix = format!("link:{}:", uuid::Uuid::new_v4());
        let links = format!(
            "({})('{}','{}')",
            include_str!("links.js"),
            site.domain(),
            link_prefix
        );
        let builder = WebViewBuilder::new_with_web_context(&mut context)
            .with_visible(false)
            .with_focused(start_url != review::IMPORT_URL)
            .with_initialization_script(&links)
            .with_initialization_script(include_str!("volume.js"))
            .with_navigation_handler(move |url| {
                if let Some(provider) = sign_in::provider(site, &url) {
                    let _ = navigation_sender.try_send(PageEvent::SignInHelp(provider));
                    return false;
                }
                let allowed = site.allows(&url);
                // WebView2 reports content loading only after the server responds.
                #[cfg(target_os = "windows")]
                if allowed {
                    let _ = navigation_sender.try_send(PageEvent::Started);
                }
                allowed
            })
            .with_on_page_load_handler(move |event, url| {
                let allowed = site.allows(&url);
                let event = match event {
                    PageLoadEvent::Started if allowed => PageEvent::Started,
                    PageLoadEvent::Started => return,
                    PageLoadEvent::Finished => PageEvent::Finished { url },
                };
                let _ = sender.try_send(event);
            })
            .with_new_window_req_handler(move |url, _| {
                if let Some(provider) = sign_in::provider(site, &url) {
                    let _ = popup_sender.try_send(PageEvent::SignInHelp(provider));
                }
                NewWindowResponse::Deny
            })
            .with_permission_handler(|kind| {
                if cfg!(target_os = "linux") && matches!(kind, wry::PermissionKind::Notifications) {
                    return PermissionResponse::Default;
                }
                PermissionResponse::Deny
            })
            .with_download_completed_handler(move |_, path, success| {
                let _ = download_sender.try_send(PageEvent::Downloaded { path, success });
            })
            .with_devtools(cfg!(debug_assertions))
            .with_background_color((0, 0, 0, 255));
        let builder = builder.with_ipc_handler(move |request| {
            let origin = request.uri().to_string();
            if !site.allows(&origin) {
                return;
            }
            if let Some(address) = request.body().strip_prefix(&link_prefix) {
                if let Some(path) = address.strip_prefix("review:") {
                    if site == Site::ChessCom && path.starts_with("/game/") {
                        let url = format!("https://www.chess.com{path}");
                        let _ = ipc_sender.try_send(PageEvent::ReviewRequested(url));
                    }
                } else {
                    let _ = ipc_sender.try_send(PageEvent::Link(address.to_owned()));
                }
            } else if site == Site::Lichess && origin == review::IMPORT_URL {
                let _ = ipc_sender.try_send(PageEvent::ImportResult(request.into_body()));
            } else if site == Site::ChessCom
                && let Some(game) = review::game_id(&origin)
            {
                let pgn = request.into_body();
                let pgn = if pgn.len() <= review::MAX_PGN {
                    pgn
                } else {
                    String::new()
                };
                let _ = ipc_sender.try_send(PageEvent::Review { game, pgn });
            }
        });
        #[cfg(windows)]
        let builder = if accelerated {
            builder
        } else {
            use wry::WebViewBuilderExtWindows;
            builder.with_additional_browser_args("--disable-gpu")
        };
        let view = WebView::build(builder, window, cx)?;
        #[cfg(target_os = "linux")]
        if let Err(error) = make_page_backgrounds_opaque(window) {
            eprintln!("Could not make the page background opaque: {error:#}");
        }
        let notifications = Rc::new(Cell::new(notifications_enabled));
        #[cfg(windows)]
        if let Err(error) = notifications::bind(view.raw(), site, notifications.clone())
            .and_then(|_| notifications::set_permission(view.raw(), site, notifications_enabled))
        {
            eprintln!("Could not configure notifications: {error}");
        }
        #[cfg(target_os = "linux")]
        notifications::bind(view.raw(), site, notifications.clone(), cx);
        #[cfg(not(target_os = "macos"))]
        failure::bind(view.raw(), site, failure_sender)?;
        #[cfg(target_os = "linux")]
        if !accelerated {
            use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};
            use wry::WebViewExtUnix;
            if let Some(settings) = view.raw().webview().settings() {
                settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
            }
        }
        #[cfg(target_os = "windows")]
        context_menu::bind(view.raw(), menu_sender)?;
        #[cfg(target_os = "linux")]
        context_menu::bind(view.raw(), menu_sender);
        #[cfg(target_os = "macos")]
        shortcuts::bind_webview(view.raw(), key_sender, shortcuts, cx)?;
        #[cfg(not(target_os = "macos"))]
        shortcuts::bind_webview(view.raw(), key_sender, shortcuts)?;
        #[cfg(target_os = "windows")]
        {
            use webview2_com::{
                ContainsFullScreenElementChangedEventHandler, FocusChangedEventHandler,
                HistoryChangedEventHandler,
            };
            use wry::WebViewExtWindows;

            // WebView2 gets clicks in its own child window, outside GPUI's focus handling.
            let handler = FocusChangedEventHandler::create(Box::new(move |_, _| {
                let _ = focus_sender.try_send(PageEvent::Focused);
                Ok(())
            }));
            let mut token = 0;
            // The controller owns the handler until the view closes. Both are on the UI thread.
            unsafe { view.raw().controller().add_GotFocus(&handler, &mut token)? };
            let handler = HistoryChangedEventHandler::create(Box::new(move |_, _| {
                let _ = history_sender.try_send(PageEvent::History);
                Ok(())
            }));
            // The WebView2 instance owns the handler on the UI thread.
            unsafe {
                view.raw()
                    .webview()
                    .add_HistoryChanged(&handler, &mut token)?
            };
            let handler = ContainsFullScreenElementChangedEventHandler::create(Box::new(
                move |webview, _| {
                    let mut contains = false.into();
                    if let Some(webview) = webview {
                        // WebView2 passes its own instance to this UI-thread callback.
                        unsafe { webview.ContainsFullScreenElement(&mut contains)? };
                    }
                    let _ = fullscreen_sender.try_send(PageEvent::Fullscreen(contains.as_bool()));
                    Ok(())
                },
            ));
            unsafe {
                view.raw()
                    .webview()
                    .add_ContainsFullScreenElementChanged(&handler, &mut token)?
            };
        }
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            // History changes without a page load also change the URI.
            view.raw().webview().connect_uri_notify(move |_| {
                let _ = history_sender.try_send(PageEvent::History);
            });
        }
        view.raw().load_url(start_url)?;
        let events = cx.spawn_in(window, async move |desktop, cx| {
            while let Ok(event) = events.recv().await {
                let _ = desktop.update_in(cx, |desktop, window, cx| match event {
                    PageEvent::Link(_)
                    | PageEvent::Shortcut(_)
                    | PageEvent::SignInHelp(_)
                    | PageEvent::ReviewRequested(_)
                    | PageEvent::Review { .. }
                        if desktop.tour.is_some() => {}
                    PageEvent::Link(url) => desktop.open_link(site, url, window, cx),
                    #[cfg(not(target_os = "macos"))]
                    PageEvent::OpenInBrowser(url) => desktop.open_in_browser(&url, cx),
                    #[cfg(not(target_os = "macos"))]
                    PageEvent::CopyText(text) => {
                        cx.write_to_clipboard(gpui_kit::ClipboardItem::new_string(text))
                    }
                    PageEvent::Shortcut(command) => {
                        if desktop.active == site {
                            desktop.run_shortcut(command, window, cx);
                        }
                    }
                    PageEvent::Started => {
                        desktop.pages.get_mut(&site).unwrap().set_failure(
                            None,
                            desktop.active == site && desktop.tour.is_none(),
                            window,
                            cx,
                        );
                        desktop.pages[&site].indicator.update(cx, |indicator, _| {
                            indicator.start(Instant::now());
                        });
                        cx.notify();
                    }
                    #[cfg(not(target_os = "macos"))]
                    PageEvent::Failed(url) => {
                        if site == Site::Lichess && desktop.import.is_some() {
                            desktop.fail_import("Could not load the Lichess review.", cx);
                            return;
                        }
                        let page = desktop.pages.get_mut(&site).unwrap();
                        page.indicator.update(cx, |indicator, _| indicator.finish());
                        page.set_failure(
                            Some(url),
                            desktop.active == site && desktop.tour.is_none(),
                            window,
                            cx,
                        );
                    }
                    PageEvent::SignInHelp(provider) => desktop.sign_in_help(provider, window, cx),
                    PageEvent::Downloaded { path, success } => {
                        desktop.notify_download(path.as_deref(), success, cx);
                    }
                    PageEvent::ImportResult(url) => desktop.import_result(&url, cx),
                    PageEvent::ReviewRequested(url) => {
                        if let Err(error) = desktop.start_review(&url, window, cx) {
                            eprintln!("Could not open the game: {error}");
                            desktop.review_error("Could not open the Chess.com game.", cx);
                        }
                    }
                    PageEvent::Review { game, pgn } => desktop.review_game(&game, pgn, window, cx),
                    PageEvent::Finished { url } => {
                        desktop.pages[&site]
                            .indicator
                            .update(cx, |indicator, _| indicator.finish());
                        cx.notify();
                        desktop.monitor(site, cx);
                        if !site.allows(&url) {
                            return;
                        }
                        let _ = desktop.pages[&site]
                            .view
                            .read(cx)
                            .raw()
                            .evaluate_script(include_str!("consent.js"));
                        if desktop.active == site
                            && !desktop.address.focus_handle(cx).is_focused(window)
                        {
                            desktop.sync_address(window, cx);
                        }
                        if let Err(error) = desktop.settings.apply(site, &desktop.pages[&site], cx)
                        {
                            eprintln!("Could not apply settings: {error:#}");
                        }
                        desktop.restore_notice(site, cx);
                        if site == Site::Lichess {
                            desktop.import_loaded(&url, window, cx);
                        }
                    }
                    #[cfg(not(target_os = "macos"))]
                    PageEvent::History => {
                        if desktop.active == site {
                            cx.notify();
                        }
                    }
                    #[cfg(target_os = "windows")]
                    PageEvent::Fullscreen(entering) => {
                        desktop.page_fullscreen_changed(site, entering, window, cx);
                    }
                    #[cfg(target_os = "windows")]
                    PageEvent::Focused => {
                        if desktop.active == site
                            && desktop.address.focus_handle(cx).is_focused(window)
                        {
                            window.blur(cx);
                        }
                    }
                });
            }
        });
        Ok(Self {
            view: cx.new(|_| view),
            monitor: None,
            status: None,
            indicator: cx.new(|_| LoadIndicator::default()),
            failed_url: None,
            notifications,
            _events: events,
            context,
        })
    }
}

struct Desktop {
    address: Entity<InputState>,
    address_hint: Option<String>,
    active: Site,
    tour: Option<onboarding::Tour>,
    volume_preview: volume::Preview,
    settings_slider: Option<Entity<SliderState>>,
    pages: HashMap<Site, Page>,
    unloaded: HashMap<Site, String>,
    shortcuts: Rc<shortcuts::Shortcuts>,
    shortcut_editor: shortcuts::Editor,
    update_status: updates::Status,
    pending_update: updates::Pending,
    update_download: Option<Task<()>>,
    #[cfg(debug_assertions)]
    simulating_update: bool,
    whats_new: Option<whats_new::Notes>,
    notice: Option<notice::Shown>,
    // The window entered full screen because a page asked, so it leaves with the page.
    page_fullscreen: bool,
    closing: bool,
    restart: Rc<Cell<bool>>,
    settings: Settings,
    session: session::Session,
    startup_acceleration: bool,
    import: Option<review::Import>,
    discord: Discord,
    awake: Option<gpui_kit::ActivityGuard>,
    error: Option<String>,
}

impl Desktop {
    #[cfg(target_os = "windows")]
    fn page_fullscreen_changed(
        &mut self,
        site: Site,
        entering: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if entering {
            if site == self.active && !window.is_fullscreen() {
                window.toggle_fullscreen();
                self.page_fullscreen = true;
                self.notify_fullscreen(cx);
            }
        } else if std::mem::take(&mut self.page_fullscreen) && window.is_fullscreen() {
            window.toggle_fullscreen();
            self.clear_fullscreen_notice(cx);
        }
        cx.notify();
    }

    fn exit_page_fullscreen(&mut self, cx: &mut Context<Self>) {
        self.page_fullscreen = false;
        for page in self.pages.values() {
            let _ = page
                .view
                .read(cx)
                .raw()
                .evaluate_script("document.fullscreenElement && document.exitFullscreen()");
        }
    }

    fn is_playing(&self) -> bool {
        self.pages
            .values()
            .any(|page| page.status.is_some_and(|status| status.playing))
    }

    fn monitor(&mut self, site: Site, cx: &mut Context<Self>) {
        let page = self.pages.get_mut(&site).unwrap();
        let view = page.view.clone();
        page.monitor = Some(cx.spawn(async move |desktop, cx| {
            let mut detector = Detector::default();
            #[cfg(target_os = "macos")]
            let mut last_url = None;
            loop {
                // In-page navigation can change the URL without a page load event.
                let url = view.read_with(cx, |view, _| view.raw().url().ok());
                // WKWebView reports no history changes, so refresh Back and Forward here.
                #[cfg(target_os = "macos")]
                if url != last_url {
                    last_url = url.clone();
                    let _ = desktop.update(cx, |_, cx| cx.notify());
                }
                let status = detector.detect(site, &view, url.as_deref(), cx).await;
                let _ = desktop.update(cx, |desktop, cx| {
                    let page = desktop.pages.get_mut(&site).unwrap();
                    if page.status == status {
                        return;
                    }
                    page.status = status;
                    let playing = desktop.is_playing();
                    if playing != desktop.awake.is_some() {
                        desktop.awake = playing.then(|| awake::inhibit(cx));
                    }
                    desktop.update_presence();
                });
                cx.background_executor().timer(Duration::from_secs(3)).await;
            }
        }));
    }

    fn update_presence(&mut self) {
        let presence = self
            .pages
            .get(&self.active)
            .filter(|_| self.settings.discord_rpc_enabled)
            .and_then(|page| page.status)
            .map(|status| Presence(self.active, status.activity));
        if let Err(error) = self.discord.update(presence) {
            eprintln!("Could not update Discord activity: {error}");
        }
    }

    // Opening a site builds a webview, which pumps Windows messages. GPUI holds queued
    // tasks back during that pump only while a task is running, so input handlers that
    // may open a site run through one. Otherwise a queued task panics on the borrowed app.
    pub fn run_in_task(
        window: &mut Window,
        cx: &mut Context<Self>,
        run: impl FnOnce(&mut Self, &mut Window, &mut Context<Self>) + 'static,
    ) {
        cx.spawn_in(window, async move |this, cx| this.update_in(cx, run))
            .detach();
    }

    fn select(&mut self, site: Site, window: &mut Window, cx: &mut Context<Self>) {
        if self.import.is_some() && site == Site::Lichess {
            self.review_progress(cx);
            return;
        }
        self.address_hint = None;
        if let Err(error) = self.show(site, window, cx) {
            eprintln!("Failed to open {}: {error:#}", site.name());
            self.error = Some(format!(
                "Could not open {}. Select it to retry.",
                site.name()
            ));
        } else {
            if self.session.active != site {
                self.session.active = site;
                self.session.save();
            }
            self.error = None;
            self.sync_address(window, cx);
            self.update_presence();
        }
        cx.notify();
    }

    fn prepare_page(
        &mut self,
        site: Site,
        url: Option<&str>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<()> {
        if let std::collections::hash_map::Entry::Vacant(entry) = self.pages.entry(site) {
            entry.insert(Page::open(
                site,
                url.or_else(|| self.unloaded.get(&site).map(String::as_str))
                    .unwrap_or(site.home()),
                self.startup_acceleration,
                self.settings.notifications_enabled,
                self.shortcuts.clone(),
                window,
                cx,
            )?);
            self.unloaded.remove(&site);
        } else if let Some(url) = url {
            self.pages[&site].view.read(cx).raw().load_url(url)?;
        }
        Ok(())
    }

    fn show(&mut self, site: Site, window: &mut Window, cx: &mut Context<Self>) -> Result<()> {
        self.prepare_page(site, None, window, cx)?;
        if self.active != site {
            if let Some(previous) = self.pages.get(&self.active) {
                previous.view.read(cx).set_visible(false)?;
            }
            self.active = site;
            self.unload_background_site(cx);
        }
        let page = &self.pages[&site];
        page.view.read(cx).set_visible(page.failed_url.is_none())?;
        Ok(())
    }

    /// Closes the site in the background unless it is in a game, so it reopens
    /// where it was when the user returns.
    pub fn unload_background_site(&mut self, cx: &mut Context<Self>) {
        if self.settings.keep_sites_loaded || self.import.is_some() {
            return;
        }
        let Some((&site, page)) = self.pages.iter().find(|(site, _)| **site != self.active) else {
            return;
        };
        if page.status.is_some_and(|status| status.playing) {
            return;
        }
        let address = page
            .failed_url
            .clone()
            .or_else(|| page.view.read(cx).raw().url().ok())
            .filter(|address| site.allows(address));
        self.pages.remove(&site);
        if let Some(address) = address {
            self.unloaded.insert(site, address);
        }
    }
}

// Wry creates its page windows with background pixel 0, which is transparent in GPUI's
// 32-bit visual, so the desktop shows through a reshown page until WebKit repaints it.
#[cfg(target_os = "linux")]
fn make_page_backgrounds_opaque(window: &Window) -> Result<()> {
    use wry::raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use x11rb::protocol::xproto::{ChangeWindowAttributesAux, ConnectionExt};

    let RawWindowHandle::Xcb(handle) = HasWindowHandle::window_handle(window)?.as_raw() else {
        anyhow::bail!("Expected an X11 window");
    };
    let (connection, _) = x11rb::connect(None)?;
    let opaque_black = ChangeWindowAttributesAux::new().background_pixel(0xff00_0000);
    for page in connection
        .query_tree(handle.window.get())?
        .reply()?
        .children
    {
        if connection.get_geometry(page)?.reply()?.depth == 32 {
            connection
                .change_window_attributes(page, &opaque_black)?
                .check()?;
        }
    }
    Ok(())
}

fn main() -> Result<ExitCode> {
    // WebView2 child windows require GPUI's non-DirectComposition renderer.
    #[cfg(target_os = "windows")]
    unsafe {
        std::env::set_var("GPUI_DISABLE_DIRECT_COMPOSITION", "true");
    }

    let data_dir = settings::data_dir()?;
    let Some(instance) = instance::Instance::acquire(&data_dir)? else {
        return Ok(ExitCode::SUCCESS);
    };
    let activations = instance.activations.clone();
    let settings = migration::startup_settings(&data_dir);
    let _crash_reports = crash_reports::init(settings.anonymous_error_reporting);

    #[cfg(target_os = "linux")]
    let app = {
        // Wry creates GTK objects for the persistent context before WebView::build.
        gtk::gdk::set_allowed_backends("x11");
        gtk::init()?;
        gpui_kit::platform::linux(gpui_kit::WindowingModes::X11)
    };
    #[cfg(not(target_os = "linux"))]
    let app = gpui_kit::application();

    let restart = Rc::new(Cell::new(false));
    let restart_requested = restart.clone();
    let pending_update = updates::Pending::default();
    let installer = pending_update.clone();
    app.with_assets(gpui_kit::assets::Assets).run(move |cx| {
        gpui_kit::init(cx);
        let session = session::Session::load();
        Theme::change(ThemeMode::Dark, None, cx);
        Theme::update(cx, |theme| palette::palette().apply(theme));
        cx.on_window_closed(|cx, _| cx.quit()).detach();
        let options = session.window_options(cx);
        let open = gpui_kit::open_window(options, cx, move |window, cx| {
            window.set_window_title("Chess Desktop");
            #[cfg(windows)]
            if let Err(error) = titlebar::receive_side_buttons_over_drag_areas(window) {
                eprintln!("Could not route side buttons over the title bar: {error:#}");
            }
            cx.new(|cx| {
                shortcuts::bind_window(window, cx);
                let desktop = cx.weak_entity();
                window.on_window_should_close(cx, move |window, cx| {
                    desktop
                        .update(cx, |this, cx| this.request_close(window, cx))
                        .is_err()
                });
                let mut desktop = Desktop {
                    address: Desktop::address_bar(window, cx),
                    address_hint: None,
                    active: session.active,
                    tour: None,
                    volume_preview: volume::Preview::default(),
                    settings_slider: None,
                    pages: HashMap::new(),
                    unloaded: HashMap::new(),
                    closing: false,
                    shortcuts: Rc::new(shortcuts::Shortcuts::load()),
                    shortcut_editor: shortcuts::Editor::default(),
                    update_status: updates::Status::Idle,
                    pending_update: pending_update.clone(),
                    update_download: None,
                    #[cfg(debug_assertions)]
                    simulating_update: false,
                    whats_new: None,
                    notice: None,
                    page_fullscreen: false,
                    restart: restart_requested,
                    settings,
                    session,
                    startup_acceleration: settings.hardware_acceleration,
                    import: None,
                    discord: Discord::default(),
                    awake: None,
                    error: None,
                };
                if settings.onboarding_completed {
                    desktop.select(desktop.active, window, cx);
                } else {
                    desktop.tour = Some(onboarding::Tour::new(
                        desktop.active,
                        desktop.volume_slider(cx),
                    ));
                }
                if settings.always_on_top
                    && let Err(error) = window_level::set_always_on_top(window, true)
                {
                    eprintln!("Could not restore always on top: {error:#}");
                    desktop.error = Some("Could not restore Always on top.".into());
                }
                desktop.start_update_checks(cx);
                desktop.start_whats_new(window, cx);
                desktop
            })
        });
        cx.spawn(async move |cx| match open.await {
            Ok((window, _)) => {
                if !cfg!(debug_assertions) {
                    cx.background_spawn(async move { migration::cleanup(&data_dir) })
                        .detach();
                }
                while activations.recv().await.is_ok() {
                    let _ = window.update(cx, |_, window, _| window.activate_window());
                }
            }
            Err(error) => {
                eprintln!("Failed to open Chess Desktop: {error:#}");
                cx.update(|cx| cx.quit());
            }
        })
        .detach();
    });
    if let Some(installer) = installer.take() {
        drop(instance);
        updates::install(&installer, restart.get())?;
    } else if restart.get() {
        // The watcher owns the temporary executable and removes it on exit.
        if std::env::var_os("CHESS_DESKTOP_WATCH").is_some() {
            return Ok(ExitCode::from(75));
        }
        drop(instance);
        // An AppImage runs from a mount that disappears when it exits.
        let executable = updates::appimage().map_or_else(std::env::current_exe, Ok)?;
        std::process::Command::new(executable).spawn()?;
    }
    Ok(ExitCode::SUCCESS)
}
