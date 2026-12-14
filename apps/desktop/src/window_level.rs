use anyhow::Result;
use gpui_kit::Window;
use wry::raw_window_handle::{HasWindowHandle, RawWindowHandle};

#[cfg(windows)]
pub fn set_always_on_top(window: &Window, enabled: bool) -> Result<()> {
    use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};

    let RawWindowHandle::Win32(handle) = HasWindowHandle::window_handle(window)?.as_raw() else {
        anyhow::bail!("Expected a Win32 window");
    };
    let level = if enabled {
        HWND_TOPMOST
    } else {
        HWND_NOTOPMOST
    };
    // GPUI owns the live HWND and calls this on its UI thread.
    unsafe {
        SetWindowPos(
            HWND(handle.hwnd.get() as *mut _),
            Some(level),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        )?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn set_always_on_top(window: &Window, enabled: bool) -> Result<()> {
    use x11rb::protocol::xproto::{ClientMessageEvent, ConnectionExt, EventMask};

    let RawWindowHandle::Xcb(handle) = HasWindowHandle::window_handle(window)?.as_raw() else {
        anyhow::bail!("Expected an X11 window");
    };
    let id = handle.window.get();
    let (connection, _) = x11rb::connect(None)?;
    let root = connection.query_tree(id)?.reply()?.root;
    let state = connection
        .intern_atom(false, b"_NET_WM_STATE")?
        .reply()?
        .atom;
    let above = connection
        .intern_atom(false, b"_NET_WM_STATE_ABOVE")?
        .reply()?
        .atom;
    let event = ClientMessageEvent::new(32, id, state, [u32::from(enabled), above, 0, 1, 0]);
    connection
        .send_event(
            false,
            root,
            EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY,
            event,
        )?
        .check()?;
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn set_always_on_top(window: &Window, enabled: bool) -> Result<()> {
    use objc2_app_kit::{NSFloatingWindowLevel, NSNormalWindowLevel, NSView};
    let RawWindowHandle::AppKit(handle) = HasWindowHandle::window_handle(window)?.as_raw() else {
        anyhow::bail!("Expected an AppKit window");
    };
    // GPUI keeps the content view alive for this main-thread call.
    let view = unsafe { handle.ns_view.cast::<NSView>().as_ref() };
    let window = view
        .window()
        .ok_or_else(|| anyhow::anyhow!("Missing AppKit window"))?;
    window.setLevel(if enabled {
        NSFloatingWindowLevel
    } else {
        NSNormalWindowLevel
    });
    Ok(())
}
