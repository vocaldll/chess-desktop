use gpui_kit::{Context, Window, component::WindowExt};

use crate::{Desktop, activity, titlebar::CenterOnPage};

impl Desktop {
    pub fn request_close(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.request_exit(false, window, cx);
    }

    pub fn request_exit(&mut self, restart: bool, window: &mut Window, cx: &mut Context<Self>) {
        if self.closing {
            return;
        }
        self.closing = true;
        // Controls can disappear during a move. Keep a confirmed game protected.
        if self.is_playing() {
            self.confirm_close(restart, window, cx);
            return;
        }
        // A game may have started on either site since the last poll.
        let pages: Vec<_> = self
            .pages
            .iter()
            .map(|(&site, page)| (site, page.view.clone()))
            .collect();
        cx.spawn_in(window, async move |desktop, cx| {
            for (site, view) in pages {
                if activity::ongoing(site, &view, cx).await {
                    let _ = desktop.update_in(cx, |this, window, cx| {
                        this.confirm_close(restart, window, cx)
                    });
                    return;
                }
            }
            let _ = desktop.update_in(cx, |this, window, cx| {
                this.finish_close(restart, window, cx)
            });
        })
        .detach();
    }

    fn finish_close(&mut self, restart: bool, window: &mut Window, cx: &Context<Self>) {
        self.session.remember_window(window.window_bounds());
        for (&site, page) in &self.pages {
            if let Ok(url) = page.view.read(cx).raw().url() {
                self.session.remember(site, &url);
            }
        }
        self.session.save();
        self.restart.set(restart);
        window.remove_window();
    }

    fn confirm_close(&self, restart: bool, window: &mut Window, cx: &mut Context<Self>) {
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
            let closing = desktop.clone();
            let view = view.clone();
            alert
                .confirm()
                .center_on_page()
                .title(if restart {
                    "Restart Chess Desktop?"
                } else {
                    "Close Chess Desktop?"
                })
                .description(
                    "A game is still in progress. Closing the app could cost you the game.",
                )
                .cancel_text("Keep playing")
                .ok_text(if restart { "Restart now" } else { "Close app" })
                .on_ok(move |_, window, cx| {
                    closing.update(cx, |this, cx| this.finish_close(restart, window, cx));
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
