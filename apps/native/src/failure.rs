use gpui_kit::{
    Context, Window,
    component::{
        ActiveTheme, Sizable, WindowExt,
        button::{Button, ButtonVariants},
        v_flex,
    },
    div,
    prelude::*,
};

use crate::{Desktop, Page, PageEvent, Site};

#[cfg(windows)]
pub fn bind(
    view: &wry::WebView,
    site: Site,
    sender: async_channel::Sender<PageEvent>,
) -> anyhow::Result<()> {
    use std::{cell::RefCell, rc::Rc};
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED,
        NavigationCompletedEventHandler, NavigationStartingEventHandler, take_pwstr,
    };
    use wry::WebViewExtWindows;

    // Wry reports a finished load even on network failures. Pair the failing
    // main-frame navigation with its URL, ignoring canceled and superseded loads.
    let pending = Rc::new(RefCell::new(None));
    let current = pending.clone();
    let start = NavigationStartingEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut uri = Default::default();
        let mut id = 0;
        unsafe {
            args.NavigationId(&mut id)?;
            args.Uri(&mut uri)?;
        }
        let url = take_pwstr(uri);
        if site.allows(&url) && crate::sign_in::provider(site, &url).is_none() {
            *current.borrow_mut() = Some((id, url));
        }
        Ok(())
    }));
    let finish = NavigationCompletedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut id = 0;
        let mut success = Default::default();
        let mut status = Default::default();
        unsafe {
            args.NavigationId(&mut id)?;
            args.IsSuccess(&mut success)?;
            args.WebErrorStatus(&mut status)?;
        }
        if let Some((_, url)) = pending.borrow_mut().take_if(|(active, _)| *active == id)
            && !success.as_bool()
            && status != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED
        {
            let _ = sender.try_send(PageEvent::Failed(url));
        }
        Ok(())
    }));
    let mut token = 0;
    // The WebView2 instance owns both handlers on the UI thread.
    unsafe {
        view.webview().add_NavigationStarting(&start, &mut token)?;
        view.webview()
            .add_NavigationCompleted(&finish, &mut token)?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn bind(
    view: &wry::WebView,
    site: Site,
    sender: async_channel::Sender<PageEvent>,
) -> anyhow::Result<()> {
    use webkit2gtk::{NetworkError, WebViewExt};
    use wry::WebViewExtUnix;
    view.webview().connect_load_failed(move |_, _, url, error| {
        if site.allows(url) && !error.matches(NetworkError::Cancelled) {
            let _ = sender.try_send(PageEvent::Failed(url.into()));
            return true;
        }
        false
    });
    Ok(())
}

impl Page {
    pub fn set_failure(
        &mut self,
        failed: Option<String>,
        active: bool,
        window: &mut Window,
        cx: &mut Context<Desktop>,
    ) {
        if self.failed_url == failed {
            return;
        }
        self.failed_url = failed;
        let visible = active && self.failed_url.is_none() && !window.has_active_dialog(cx);
        let _ = self.view.read(cx).set_visible(visible);
        cx.notify();
    }

    pub fn failure_screen(
        &self,
        site: Site,
        url: &str,
        cx: &mut Context<Desktop>,
    ) -> impl IntoElement {
        let view = self.view.clone();
        let url = url.to_owned();
        v_flex()
            .flex_1()
            .items_center()
            .justify_center()
            .gap_3()
            .child(
                div()
                    .text_lg()
                    .child(format!("Couldn’t load {}", site.name())),
            )
            .child(
                div()
                    .text_color(cx.theme().muted_foreground)
                    .child("Check your connection and try again."),
            )
            .child(
                Button::new("retry-page")
                    .primary()
                    .small()
                    .cursor_pointer()
                    .label("Try again")
                    .on_click(move |_, _, cx| {
                        let _ = view.read(cx).raw().load_url(&url);
                    }),
            )
    }
}
