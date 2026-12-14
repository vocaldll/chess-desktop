use crate::{PageEvent, links::web_url};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Entry {
    Back,
    Forward,
    Reload,
    Cut,
    Copy,
    Paste,
    SelectAll,
    Separator,
    OpenLink,
    CopyLink,
    OpenPage,
    CopyPage,
}

fn entries(editable: bool, selection: bool, link: Option<&str>, page: Option<&str>) -> Vec<Entry> {
    use Entry::*;
    let mut entries = if editable {
        vec![Cut, Copy, Paste, Separator, SelectAll]
    } else if selection {
        vec![Copy]
    } else if link.is_none() {
        vec![Back, Forward, Reload]
    } else {
        Vec::new()
    };
    if let Some(link) = link {
        if !entries.is_empty() {
            entries.push(Separator);
        }
        if web_url(link).is_some() {
            entries.push(OpenLink);
        }
        entries.push(CopyLink);
    } else if !editable && !selection && page.and_then(web_url).is_some() {
        entries.extend([Separator, OpenPage, CopyPage]);
    }
    entries
}

#[cfg(target_os = "windows")]
pub fn bind(view: &wry::WebView, sender: async_channel::Sender<PageEvent>) -> anyhow::Result<()> {
    use std::collections::HashMap;

    use webview2_com::{
        ContextMenuRequestedEventHandler, CustomItemSelectedEventHandler,
        Microsoft::Web::WebView2::Win32::*, take_pwstr,
    };
    use windows::core::{BOOL, Interface, PCWSTR, PWSTR, w};
    use wry::WebViewExtWindows;

    let webview = view.webview();
    // WebView2 objects are created and used on the UI thread that owns the view.
    let environment = unsafe {
        webview
            .cast::<ICoreWebView2_2>()?
            .Environment()?
            .cast::<ICoreWebView2Environment9>()?
    };
    let handler = ContextMenuRequestedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        unsafe {
            let target = args.ContextMenuTarget()?;
            let (mut editable, mut selection, mut has_link) =
                (BOOL::default(), BOOL::default(), BOOL::default());
            target.IsEditable(&mut editable)?;
            target.HasSelection(&mut selection)?;
            target.HasLinkUri(&mut has_link)?;
            let link = if has_link.as_bool() {
                let mut uri = PWSTR::null();
                target.LinkUri(&mut uri)?;
                Some(take_pwstr(uri))
            } else {
                None
            };
            let mut page = PWSTR::null();
            target.PageUri(&mut page)?;
            let page = take_pwstr(page);
            let custom = |label: PCWSTR, event: fn(String) -> PageEvent, url: String| {
                let item = environment.CreateContextMenuItem(
                    label,
                    None,
                    COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND,
                )?;
                let sender = sender.clone();
                let selected = CustomItemSelectedEventHandler::create(Box::new(move |_, _| {
                    let _ = sender.try_send(event(url.clone()));
                    Ok(())
                }));
                let mut token = 0;
                item.add_CustomItemSelected(&selected, &mut token)?;
                windows::core::Result::Ok(Some(item))
            };

            let items = args.MenuItems()?;
            let mut count = 0;
            items.Count(&mut count)?;
            let mut defaults = HashMap::new();
            for index in 0..count {
                let item = items.GetValueAtIndex(index)?;
                let mut name = PWSTR::null();
                item.Name(&mut name)?;
                defaults.insert(take_pwstr(name), item);
            }
            for index in (0..count).rev() {
                items.RemoveValueAtIndex(index)?;
            }

            let mut menu = Vec::new();
            let entries = entries(
                editable.as_bool(),
                selection.as_bool(),
                link.as_deref(),
                Some(&page),
            );
            for entry in entries {
                let item = match entry {
                    Entry::Separator => Some(environment.CreateContextMenuItem(
                        w!(""),
                        None,
                        COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SEPARATOR,
                    )?),
                    Entry::OpenLink => custom(
                        w!("Open in browser"),
                        PageEvent::OpenInBrowser,
                        link.clone().unwrap_or_default(),
                    )?,
                    Entry::OpenPage => custom(
                        w!("Open page in browser"),
                        PageEvent::OpenInBrowser,
                        page.clone(),
                    )?,
                    Entry::CopyPage => {
                        custom(w!("Copy page link"), PageEvent::CopyText, page.clone())?
                    }
                    Entry::Back => defaults.remove("back"),
                    Entry::Forward => defaults.remove("forward"),
                    Entry::Reload => defaults.remove("reload"),
                    Entry::Cut => defaults.remove("cut"),
                    Entry::Copy => defaults.remove("copy"),
                    Entry::Paste => defaults.remove("paste"),
                    Entry::SelectAll => defaults.remove("selectAll"),
                    Entry::CopyLink => defaults.remove("copyLinkLocation"),
                };
                if let Some(item) = item {
                    menu.push((entry == Entry::Separator, item));
                }
            }
            while menu.first().is_some_and(|(separator, _)| *separator) {
                menu.remove(0);
            }
            while menu.last().is_some_and(|(separator, _)| *separator) {
                menu.pop();
            }
            for (index, (_, item)) in menu.iter().enumerate() {
                items.InsertValueAtIndex(index as u32, item)?;
            }
            if menu.is_empty() {
                args.SetHandled(true)?;
            }
        }
        Ok(())
    }));
    let mut token = 0;
    unsafe {
        webview
            .cast::<ICoreWebView2_11>()?
            .add_ContextMenuRequested(&handler, &mut token)?
    };
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn bind(view: &wry::WebView, sender: async_channel::Sender<PageEvent>) {
    use webkit2gtk::{
        ContextMenuAction, ContextMenuExt, ContextMenuItem, HitTestResultExt, WebViewExt,
        gio::SimpleAction,
    };
    use wry::WebViewExtUnix;

    view.webview()
        .connect_context_menu(move |webview, menu, _, hit| {
            let link = hit
                .context_is_link()
                .then(|| hit.link_uri())
                .flatten()
                .map(|uri| uri.to_string());
            let page = webview.uri().map(|uri| uri.to_string());
            menu.remove_all();
            let custom = |name: &str, label: &str, event: fn(String) -> PageEvent, url: String| {
                let action = SimpleAction::new(name, None);
                let sender = sender.clone();
                action.connect_activate(move |_, _| {
                    let _ = sender.try_send(event(url.clone()));
                });
                ContextMenuItem::from_gaction(&action, label, None)
            };
            let entries = entries(
                hit.context_is_editable(),
                hit.context_is_selection(),
                link.as_deref(),
                page.as_deref(),
            );
            for entry in entries {
                let item = match entry {
                    Entry::Separator => ContextMenuItem::new_separator(),
                    Entry::OpenLink => custom(
                        "open-link-in-browser",
                        "Open in browser",
                        PageEvent::OpenInBrowser,
                        link.clone().unwrap_or_default(),
                    ),
                    Entry::OpenPage => custom(
                        "open-page-in-browser",
                        "Open page in browser",
                        PageEvent::OpenInBrowser,
                        page.clone().unwrap_or_default(),
                    ),
                    Entry::CopyPage => custom(
                        "copy-page-link",
                        "Copy page link",
                        PageEvent::CopyText,
                        page.clone().unwrap_or_default(),
                    ),
                    Entry::Back => ContextMenuItem::from_stock_action(ContextMenuAction::GoBack),
                    Entry::Forward => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::GoForward)
                    }
                    Entry::Reload => ContextMenuItem::from_stock_action(ContextMenuAction::Reload),
                    Entry::Cut => ContextMenuItem::from_stock_action(ContextMenuAction::Cut),
                    Entry::Copy => ContextMenuItem::from_stock_action(ContextMenuAction::Copy),
                    Entry::Paste => ContextMenuItem::from_stock_action(ContextMenuAction::Paste),
                    Entry::SelectAll => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::SelectAll)
                    }
                    Entry::CopyLink => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::CopyLinkToClipboard)
                    }
                };
                menu.append(&item);
            }
            menu.n_items() == 0
        });
}

#[cfg(test)]
mod tests {
    use super::{Entry::*, entries};

    #[test]
    fn menus_match_what_was_clicked() {
        let page = Some("https://www.chess.com/game/live/1");
        assert_eq!(
            entries(false, false, None, page),
            [Back, Forward, Reload, Separator, OpenPage, CopyPage]
        );
        assert_eq!(
            entries(false, false, None, Some("about:blank")),
            [Back, Forward, Reload]
        );
        assert_eq!(entries(false, true, None, page), [Copy]);
        assert_eq!(
            entries(true, true, None, page),
            [Cut, Copy, Paste, Separator, SelectAll]
        );
        assert_eq!(
            entries(false, true, Some("https://lichess.org/@/someone"), page),
            [Copy, Separator, OpenLink, CopyLink]
        );
        assert_eq!(
            entries(false, false, Some("javascript:void(0)"), page),
            [CopyLink]
        );
    }
}
