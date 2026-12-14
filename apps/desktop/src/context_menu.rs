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
    CopyImage,
    SaveImage,
    OpenPage,
    CopyPage,
    Inspect,
}

#[derive(Default)]
struct Target<'a> {
    editable: bool,
    selection: bool,
    image: bool,
    link: Option<&'a str>,
    page: Option<&'a str>,
}

fn entries(target: &Target, inspect: bool) -> Vec<Entry> {
    use Entry::*;
    let mut groups = Vec::new();
    if target.editable {
        groups.extend([vec![Cut, Copy, Paste], vec![SelectAll]]);
    } else if target.selection {
        groups.push(vec![Copy]);
    }
    if let Some(link) = target.link {
        groups.push(if web_url(link).is_some() {
            vec![OpenLink, CopyLink]
        } else {
            vec![CopyLink]
        });
    }
    if target.image {
        groups.push(vec![CopyImage, SaveImage]);
    }
    if groups.is_empty() {
        groups.push(vec![Back, Forward, Reload]);
        if target.page.and_then(web_url).is_some() {
            groups.push(vec![OpenPage, CopyPage]);
        }
    }
    if inspect {
        groups.push(vec![Inspect]);
    }
    groups.join(&Separator)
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
            let mut kind = COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND::default();
            target.Kind(&mut kind)?;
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
                &Target {
                    editable: editable.as_bool(),
                    selection: selection.as_bool(),
                    image: kind == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE,
                    link: link.as_deref(),
                    page: Some(&page),
                },
                cfg!(debug_assertions),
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
                    Entry::CopyImage => defaults.remove("copyImage"),
                    Entry::SaveImage => defaults.remove("saveImageAs"),
                    Entry::Inspect => defaults.remove("inspectElement"),
                };
                let separator = entry == Entry::Separator;
                // A missing default item could leave two separators next to each other.
                if let Some(item) = item
                    && !(separator && menu.last().is_some_and(|(previous, _)| *previous))
                {
                    menu.push((separator, item));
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
                &Target {
                    editable: hit.context_is_editable(),
                    selection: hit.context_is_selection(),
                    image: hit.context_is_image(),
                    link: link.as_deref(),
                    page: page.as_deref(),
                },
                cfg!(debug_assertions),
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
                    Entry::CopyImage => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::CopyImageToClipboard)
                    }
                    Entry::SaveImage => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::DownloadImageToDisk)
                    }
                    Entry::Inspect => {
                        ContextMenuItem::from_stock_action(ContextMenuAction::InspectElement)
                    }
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
    use super::{Entry::*, Target, entries};

    #[test]
    fn menus_match_what_was_clicked() {
        let page = Some("https://www.chess.com/game/live/1");
        let link = Some("https://lichess.org/@/someone");
        let menu = |target: Target| entries(&Target { page, ..target }, false);
        assert_eq!(
            menu(Target::default()),
            [Back, Forward, Reload, Separator, OpenPage, CopyPage]
        );
        assert_eq!(
            entries(
                &Target {
                    page: Some("about:blank"),
                    ..Target::default()
                },
                false
            ),
            [Back, Forward, Reload]
        );
        assert_eq!(
            menu(Target {
                selection: true,
                ..Target::default()
            }),
            [Copy]
        );
        assert_eq!(
            menu(Target {
                editable: true,
                selection: true,
                ..Target::default()
            }),
            [Cut, Copy, Paste, Separator, SelectAll]
        );
        assert_eq!(
            menu(Target {
                selection: true,
                link,
                ..Target::default()
            }),
            [Copy, Separator, OpenLink, CopyLink]
        );
        assert_eq!(
            menu(Target {
                link: Some("javascript:void(0)"),
                ..Target::default()
            }),
            [CopyLink]
        );
        assert_eq!(
            menu(Target {
                image: true,
                link,
                ..Target::default()
            }),
            [OpenLink, CopyLink, Separator, CopyImage, SaveImage]
        );
        assert_eq!(
            entries(
                &Target {
                    selection: true,
                    ..Target::default()
                },
                true
            ),
            [Copy, Separator, Inspect]
        );
    }
}
