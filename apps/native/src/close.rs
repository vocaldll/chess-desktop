use gpui_kit::{Context, Window, component::WindowExt};

use crate::{Desktop, activity};

impl Desktop {
    pub fn request_close(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.closing {
            return;
        }
        self.closing = true;
        // A game can still be running in the hidden site, even with Discord disabled.
        let pages: Vec<_> = self
            .pages
            .iter()
            .map(|(&site, page)| (site, page.view.clone()))
            .collect();
        cx.spawn_in(window, async move |desktop, cx| {
            for (site, view) in pages {
                if activity::ongoing(site, &view, cx).await {
                    let _ =
                        desktop.update_in(cx, |this, window, cx| this.confirm_close(window, cx));
                    return;
                }
            }
            let _ = cx.update(|window, _| window.remove_window());
        })
        .detach();
    }

    fn confirm_close(&self, window: &mut Window, cx: &mut Context<Self>) {
        let view = self
            .pages
            .get(&self.active)
            .filter(|page| page.view.read(cx).visible())
            .map(|page| page.view.clone());
        if let Some(view) = &view {
            view.update(cx, |view, _| view.hide());
        }
        let desktop = cx.entity();
        window.open_alert_dialog(cx, move |alert, _, _| {
            let desktop = desktop.clone();
            let view = view.clone();
            alert
                .confirm()
                .centered()
                .title("Close Chess Desktop?")
                .description(
                    "A game is still in progress. Closing the app could cost you the game.",
                )
                .cancel_text("Keep playing")
                .ok_text("Close app")
                .on_ok(|_, window, _| {
                    window.remove_window();
                    true
                })
                .on_close(move |_, _, cx| {
                    desktop.update(cx, |this, _| this.closing = false);
                    if let Some(view) = &view {
                        view.update(cx, |view, _| view.show());
                    }
                })
        });
    }
}
