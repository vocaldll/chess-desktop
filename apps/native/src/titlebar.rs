use gpui_kit::{
    App, Context, Render, Window,
    component::{
        ActiveTheme, IconName, Sizable, TitleBar,
        button::{Button, ButtonVariants},
        h_flex,
        input::{Input, InputEvent, InputState},
    },
    div,
    prelude::*,
    px, rgb, svg,
};

use crate::{Desktop, Site};

pub fn icon_button(label: &'static str, icon: IconName) -> Button {
    Button::new(label)
        .ghost()
        .small()
        .icon(icon)
        .tooltip(label)
        .accessibility_label(label)
}

impl Desktop {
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
                        this.error = Some(format!("Enter a {} address.", this.active.name()));
                        cx.notify();
                        return;
                    };
                    if let Some(page) = this.pages.get(&this.active) {
                        let view = page.view.read(cx);
                        if view.raw().load_url(&url).is_ok() {
                            let _ = view.focus();
                            this.error = None;
                        } else {
                            this.error = Some("Could not load this address.".into());
                        }
                        cx.notify();
                    }
                }
                InputEvent::Blur => this.sync_address(window, cx),
                _ => {}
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

    fn title_bar(&self, cx: &mut Context<Self>) -> TitleBar {
        let mut navigation = h_flex().gap_1();
        if let Some(page) = self.pages.get(&self.active) {
            let site = self.active;
            let action =
                |label, icon, run: fn(&mut gpui_webview::WebView, Site) -> anyhow::Result<()>| {
                    let view = page.view.clone();
                    icon_button(label, icon).on_click(move |_, _, cx| {
                        if let Err(error) = view.update(cx, |view, _| run(view, site)) {
                            eprintln!("{label} failed: {error:#}");
                        }
                    })
                };
            navigation = navigation
                .child(action("Back", IconName::ArrowLeft, |view, _| view.back()))
                .child(action("Forward", IconName::ArrowRight, |view, _| {
                    view.forward()
                }))
                .child(action("Reload", IconName::RotateCw, |view, _| {
                    Ok(view.raw().reload()?)
                }))
                .child(action("Home", IconName::Globe, |view, site| {
                    Ok(view.raw().load_url(site.home())?)
                }));
        }

        let mut switcher = h_flex().gap_1();
        for site in [Site::ChessCom, Site::Lichess] {
            let mark: &[u8] = match site {
                Site::ChessCom => include_bytes!("chesscom.svg"),
                Site::Lichess => include_bytes!("lichess.svg"),
            };
            let color = match site {
                Site::ChessCom => rgb(0x81b64c).into(),
                Site::Lichess => cx.theme().foreground,
            };
            switcher = switcher.child(
                Button::new(site.name())
                    .ghost()
                    .small()
                    .compact()
                    .tooltip(site.name())
                    .accessibility_label(site.name())
                    .child(
                        svg()
                            .data(mark)
                            .size(px(16.))
                            .text_color(color)
                            .when(self.active != site, |mark| mark.opacity(0.38)),
                    )
                    .on_click(
                        cx.listener(move |this, _, window, cx| this.select(site, window, cx)),
                    ),
            );
        }
        let address = h_flex()
            .w(px(520.))
            .max_w(gpui_kit::relative(0.52))
            .rounded_lg()
            .bg(cx.theme().background)
            .px_1()
            .child(switcher)
            .child(div().mx_1().w_px().h_4().bg(cx.theme().border))
            .child(
                div()
                    .min_w_0()
                    .flex_1()
                    .child(Input::new(&self.address).small().appearance(false)),
            );
        let actions = h_flex().pr_2().child(
            icon_button(
                if self.hide_chat {
                    "Show chat"
                } else {
                    "Hide chat"
                },
                IconName::EyeOff,
            )
            .on_click(cx.listener(|this, _, _, cx| {
                this.hide_chat = !this.hide_chat;
                for page in this.pages.values() {
                    page.set_chat_hidden(this.hide_chat, cx);
                }
                cx.notify();
            })),
        );
        TitleBar::new()
            .h(px(40.))
            .child(navigation)
            .child(address)
            .child(actions)
    }
}

impl Render for Desktop {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .flex()
            .flex_col()
            .size_full()
            .bg(cx.theme().background)
            .text_color(cx.theme().foreground)
            .text_sm()
            .child(self.title_bar(cx))
            .children(self.error.clone())
            .when_some(self.pages.get(&self.active), |root, page| {
                root.child(div().flex_1().min_h_0().child(page.view.clone()))
            })
    }
}
