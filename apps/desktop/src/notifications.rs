use std::{cell::Cell, rc::Rc};

use crate::Site;

fn trusted(site: Site, address: &str) -> bool {
    site.allowed_url(address).is_some_and(|url| {
        url.port().is_none()
            && url.origin().ascii_serialization() == site.home().trim_end_matches('/')
    })
}

#[cfg(windows)]
pub fn bind(view: &wry::WebView, site: Site, enabled: Rc<Cell<bool>>) -> anyhow::Result<()> {
    use webview2_com::{
        Microsoft::Web::WebView2::Win32::ICoreWebView2_24, NotificationReceivedEventHandler,
        take_pwstr,
    };
    use windows::core::Interface;
    use wry::WebViewExtWindows;

    // Permission updates are asynchronous. Also enforce the switch at delivery time.
    let received = NotificationReceivedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut origin = Default::default();
        unsafe {
            args.SenderOrigin(&mut origin)?;
            let origin = take_pwstr(origin);
            if !enabled.get() || !trusted(site, &origin) {
                args.SetHandled(true)?;
                args.Notification()?.ReportClosed()?;
            }
        }
        Ok(())
    }));
    let mut token = 0;
    unsafe {
        view.webview()
            .cast::<ICoreWebView2_24>()?
            .add_NotificationReceived(&received, &mut token)?;
    }
    Ok(())
}

#[cfg(windows)]
pub fn set_permission(view: &wry::WebView, site: Site, enabled: bool) -> anyhow::Result<()> {
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, SetPermissionStateCompletedHandler};
    use windows::core::{HSTRING, Interface};
    use wry::WebViewExtWindows;

    let state = if enabled {
        COREWEBVIEW2_PERMISSION_STATE_ALLOW
    } else {
        COREWEBVIEW2_PERMISSION_STATE_DENY
    };
    let origin = HSTRING::from(site.home().trim_end_matches('/'));
    let done = SetPermissionStateCompletedHandler::create(Box::new(|result| {
        if let Err(error) = result {
            eprintln!("Could not update notification permission: {error}");
        }
        Ok(())
    }));
    // This profile belongs only to the selected site. All other origins and
    // permission types still go through Wry's deny handler.
    unsafe {
        view.webview()
            .cast::<ICoreWebView2_13>()?
            .Profile()?
            .cast::<ICoreWebView2Profile4>()?
            .SetPermissionState(
                COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
                &origin,
                state,
                &done,
            )?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn bind(view: &wry::WebView, site: Site, enabled: Rc<Cell<bool>>, cx: &gpui_kit::App) {
    use ashpd::desktop::notification::{Notification, NotificationProxy};
    use gtk::glib::ObjectExt;
    use webkit2gtk::{
        NotificationExt, NotificationPermissionRequest, PermissionRequestExt, WebViewExt,
    };
    use wry::WebViewExtUnix;

    let permission = enabled.clone();
    view.webview()
        .connect_permission_request(move |webview, request| {
            if !request.is::<NotificationPermissionRequest>() {
                return false;
            }
            if permission.get() && webview.uri().is_some_and(|url| trusted(site, &url)) {
                request.allow();
            } else {
                request.deny();
            }
            true
        });
    let executor = cx.background_executor().clone();
    view.webview()
        .connect_show_notification(move |webview, item| {
            if !enabled.get() || !webview.uri().is_some_and(|url| trusted(site, &url)) {
                item.close();
                return true;
            }
            let title = format!("{} · {}", site.name(), item.title().unwrap_or_default());
            let notification = Notification::new(&title).body(item.body().as_deref());
            executor
                .spawn(async move {
                    let id = uuid::Uuid::new_v4().to_string();
                    let show = async {
                        NotificationProxy::new()
                            .await?
                            .add_notification(&id, notification)
                            .await
                    };
                    if let Err(error) = show.await {
                        eprintln!("Could not show notification: {error}");
                    }
                })
                .detach();
            true
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_the_canonical_origin_of_each_site_is_trusted() {
        for site in [Site::ChessCom, Site::Lichess] {
            assert!(trusted(site, site.home()));
            assert!(trusted(site, &format!("{}play", site.home())));
        }
        for uri in [
            "https://lichess.org/",
            "http://www.chess.com/",
            "https://ads.chess.com/",
            "https://www.chess.com:8443/",
            "https://www.chess.com.example.org/",
        ] {
            assert!(!trusted(Site::ChessCom, uri));
        }
    }
}
