use std::sync::Arc;

use gpui_kit::{
    Context, Div, Entity, FontWeight, Image, ImageFormat, MouseButton, Role, Window,
    base::{Checkbox, CheckboxIndicator, CheckboxState},
    component::{
        Icon, IconName,
        button::{Button, ButtonVariants},
        h_flex,
        slider::SliderState,
        v_flex,
    },
    div, img,
    prelude::*,
    px, rgb,
};

use crate::{Desktop, Site, palette::palette, shortcuts::Command, volume};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Step {
    Welcome,
    Switch,
    Address,
    Settings,
}

pub struct Tour {
    step: Step,
    pub site: Site,
    keyboard_selection: bool,
    preview_site: Site,
    #[cfg(debug_assertions)]
    pub replay: Option<crate::Settings>,
    logo: Arc<Image>,
    slider: Entity<SliderState>,
}

impl Tour {
    pub fn new(site: Site, slider: Entity<SliderState>) -> Self {
        Self {
            step: Step::Welcome,
            site,
            keyboard_selection: false,
            preview_site: site,
            #[cfg(debug_assertions)]
            replay: None,
            logo: Arc::new(Image::from_bytes(
                ImageFormat::Ico,
                include_bytes!("../resources/icon.ico").to_vec(),
            )),
            slider,
        }
    }
}

impl Desktop {
    fn set_crash_reports(&mut self, enabled: bool, cx: &mut Context<Self>) {
        let mut settings = self.volume_settings();
        settings.anonymous_error_reporting = enabled;
        #[cfg(debug_assertions)]
        if let Some(replay) = self.tour.as_mut().and_then(|tour| tour.replay.as_mut()) {
            *replay = settings;
            cx.notify();
            return;
        }
        self.save_settings(settings);
        crate::crash_reports::set_enabled(enabled);
        cx.notify();
    }

    #[cfg(debug_assertions)]
    pub fn replay_tour(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let mut tour = Tour::new(self.active, self.volume_slider(cx));
        tour.replay = Some(self.settings);
        self.tour = Some(tour);
        window.blur(cx);
        cx.notify();
    }

    fn finish_tour(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        Self::run_in_task(window, cx, |this, window, cx| {
            let Some(tour) = this.tour.take() else { return };
            #[cfg(debug_assertions)]
            if tour.replay.is_some() {
                this.show_current_page(cx);
                cx.notify();
                return;
            }
            this.active = tour.site;
            this.settings.onboarding_completed = true;
            this.save_settings(this.settings);
            let save_error = this.error.take();
            this.select(this.active, window, cx);
            this.error = this.error.take().or(save_error);
            if let Some(notes) = this.whats_new.take() {
                this.offer_whats_new(notes, window, cx);
            }
        });
    }

    fn advance_tour(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(tour) = &mut self.tour else { return };
        window.blur(cx);
        tour.step = match tour.step {
            Step::Welcome => {
                tour.keyboard_selection = false;
                tour.preview_site = tour.site;
                Step::Switch
            }
            Step::Switch => Step::Address,
            Step::Address => Step::Settings,
            Step::Settings => return self.finish_tour(window, cx),
        };
        cx.notify();
    }

    fn back_in_tour(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(tour) = &mut self.tour else { return };
        window.blur(cx);
        tour.step = match tour.step {
            Step::Welcome => return,
            Step::Switch => Step::Welcome,
            Step::Address => Step::Switch,
            Step::Settings => Step::Address,
        };
        cx.notify();
    }

    pub fn tour_key(
        &mut self,
        key: Option<&str>,
        command: Option<Command>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        let Some(tour) = &mut self.tour else {
            return false;
        };
        match (key, command) {
            (Some("escape"), _) => self.finish_tour(window, cx),
            (Some("enter"), _) if window.focused(cx).is_some() => return false,
            (Some("left" | "right"), _) if tour.step == Step::Welcome => {
                window.blur(cx);
                tour.keyboard_selection = true;
                tour.site = if key == Some("left") {
                    Site::ChessCom
                } else {
                    Site::Lichess
                };
                cx.notify();
            }
            (Some("enter" | "right"), _) => self.advance_tour(window, cx),
            (Some("left"), _) => self.back_in_tour(window, cx),
            (_, Some(Command::ChessCom | Command::Lichess))
                if matches!(tour.step, Step::Switch | Step::Address) =>
            {
                tour.preview_site = if command == Some(Command::ChessCom) {
                    Site::ChessCom
                } else {
                    Site::Lichess
                };
                cx.notify();
            }
            (_, Some(Command::Mute)) if tour.step == Step::Settings => self.toggle_mute(cx),
            _ => return false,
        }
        true
    }

    pub fn render_tour(&self, tour: &Tour, cx: &mut Context<Self>) -> Div {
        let (title, description) = match tour.step {
            Step::Welcome => (
                "Where do you play?",
                "Pick a site to open first.\nNext time, Chess Desktop opens the one you used last.",
            ),
            Step::Switch => (
                "Switch sites anytime",
                "Use the pawn and knight in the address bar to switch sites.\nTry it here without changing your starting site.",
            ),
            Step::Address => (
                "Jump straight to a page",
                "Type a path in the address bar and press Enter to open it.\nClick Home or type / to return to the homepage.",
            ),
            Step::Settings => (
                "Make it yours",
                "Set your volume here or open Settings with the gear.\nUse the keyboard icon in Settings to change shortcuts.",
            ),
        };
        let preview = match tour.step {
            Step::Welcome => self.site_picker(tour.keyboard_selection.then_some(tour.site), cx),
            Step::Switch | Step::Address => self.address_preview(tour, cx),
            Step::Settings => {
                let row = volume::row(
                    &cx.entity(),
                    &tour.slider,
                    self.volume_settings().sound_muted,
                    cx,
                );
                v_flex()
                    .w_full()
                    .items_center()
                    .gap_4()
                    .child(panel().px_4().py_1().child(row.flex_1()))
                    .child(self.shortcut_hint("Toggle sound", Command::Mute))
            }
        };
        v_flex()
            .tab_group()
            .flex_1()
            .items_center()
            .justify_center()
            .pb_10()
            .child(
                v_flex()
                    .w(px(464.))
                    .items_center()
                    .gap_6()
                    .child(crest(tour))
                    .child(
                        v_flex()
                            .w_full()
                            .items_center()
                            .gap_2()
                            .child(
                                div()
                                    .text_size(px(30.))
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .child(title),
                            )
                            .child(
                                div()
                                    .h(px(46.))
                                    .text_center()
                                    .line_height(px(22.))
                                    .text_size(px(15.))
                                    .text_color(rgb(palette().muted))
                                    .child(description),
                            ),
                    )
                    .child(h_flex().h(px(124.)).w_full().child(preview))
                    .child(self.tour_footer(tour, cx).w_full()),
            )
    }

    fn site_picker(&self, selected: Option<Site>, cx: &mut Context<Self>) -> Div {
        let mut cards = h_flex().size_full().gap_3();
        for site in [Site::ChessCom, Site::Lichess] {
            cards = cards.child(
                v_flex()
                    .id(site.name())
                    .role(Role::Button)
                    .aria_label(site.name())
                    .tab_index(0)
                    .focus_visible(|style| style.border_color(rgb(palette().focus_ring)))
                    .flex_1()
                    .h_full()
                    .items_center()
                    .justify_center()
                    .gap_3()
                    .rounded_xl()
                    .bg(rgb(palette().surface))
                    .border_1()
                    .border_color(rgb(palette().border))
                    .when(selected == Some(site), |card| {
                        card.border_color(rgb(palette().border_focus))
                    })
                    .cursor_pointer()
                    .hover(|style| {
                        style
                            .bg(rgb(palette().surface_hover))
                            .border_color(rgb(palette().border_hover))
                    })
                    .text_size(px(17.))
                    .font_weight(FontWeight::SEMIBOLD)
                    .child(site.mark(px(40.), cx))
                    .child(site.name())
                    .on_click(cx.listener(move |this, _, window, cx| {
                        if let Some(tour) = &mut this.tour {
                            tour.site = site;
                            this.advance_tour(window, cx);
                        }
                    })),
            );
        }

        cards
    }

    fn address_preview(&self, tour: &Tour, cx: &mut Context<Self>) -> Div {
        let mut bar = panel().gap_2().p_2();
        for site in [Site::ChessCom, Site::Lichess] {
            bar = bar.child(
                h_flex()
                    .id(site.name())
                    .role(Role::Button)
                    .aria_label(site.name())
                    .tab_index(0)
                    .focus_visible(|style| style.bg(rgb(palette().focus)))
                    .on_mouse_down(MouseButton::Left, |_, window, _| window.prevent_default())
                    .size(px(34.))
                    .justify_center()
                    .rounded_md()
                    .cursor_pointer()
                    .when(tour.preview_site == site, |b| {
                        b.bg(rgb(palette().control_hover))
                    })
                    .hover(|style| style.bg(rgb(palette().control)))
                    .child(
                        site.mark(px(22.), cx)
                            .when(tour.preview_site != site, |icon| icon.opacity(0.5)),
                    )
                    .on_click(cx.listener(move |this, _, _, cx| {
                        if let Some(tour) = &mut this.tour {
                            tour.preview_site = site;
                            cx.notify();
                        }
                    })),
            );
        }
        let path = match tour.preview_site {
            Site::ChessCom => "/puzzles",
            Site::Lichess => "/training",
        };
        bar = bar
            .child(div().mx_2().w_px().h_5().bg(rgb(palette().border_strong)))
            .child(
                h_flex()
                    .child(
                        div()
                            .text_color(rgb(palette().muted))
                            .child(tour.preview_site.domain()),
                    )
                    .when(tour.step == Step::Address, |address| address.child(path)),
            );
        let hints = if tour.step == Step::Switch {
            h_flex()
                .gap_6()
                .child(self.shortcut_hint("Chess.com", Command::ChessCom))
                .child(self.shortcut_hint("Lichess", Command::Lichess))
        } else {
            self.shortcut_hint("Focus address bar", Command::Address)
        };

        v_flex()
            .w_full()
            .items_center()
            .gap_4()
            .child(bar)
            .child(hints)
    }

    fn tour_footer(&self, tour: &Tour, cx: &mut Context<Self>) -> Div {
        let last = tour.step == Step::Settings;
        let skip = Button::new("skip-tour")
            .ghost()
            .cursor_pointer()
            .label("Skip tour")
            .on_click(cx.listener(|this, _, window, cx| this.finish_tour(window, cx)));
        if tour.step == Step::Welcome {
            let desktop = cx.entity();
            let checked = self.volume_settings().anonymous_error_reporting;
            let label = "Send anonymous crash reports";
            let crash_reports = Checkbox::new("crash-reports")
                .checked(checked)
                .accessibility_label(label)
                .on_change(move |state, _, _, cx| {
                    desktop.update(cx, |this, cx| {
                        this.set_crash_reports(state == CheckboxState::Checked, cx)
                    });
                })
                .flex()
                .items_center()
                .gap_2()
                .cursor_pointer()
                .text_color(rgb(palette().faint))
                .hover(|style| style.text_color(rgb(palette().muted)))
                .focus_visible(|style| style.text_color(rgb(palette().foreground)))
                .child(
                    CheckboxIndicator::new()
                        .checked(checked)
                        .flex()
                        .items_center()
                        .justify_center()
                        .size(px(14.))
                        .rounded(px(3.))
                        .border_1()
                        .border_color(rgb(palette().faint))
                        .when(checked, |indicator| {
                            indicator.child(Icon::new(IconName::Check).size(px(10.)))
                        }),
                )
                .child(label);
            v_flex()
                .items_center()
                .gap_4()
                .child(crash_reports)
                .child(skip)
        } else {
            h_flex()
                .justify_between()
                .child(
                    Button::new("back")
                        .ghost()
                        .cursor_pointer()
                        .icon(IconName::ArrowLeft)
                        .label("Back")
                        .on_click(cx.listener(|this, _, window, cx| this.back_in_tour(window, cx))),
                )
                .child(
                    h_flex().gap_2().when(!last, |row| row.child(skip)).child(
                        Button::new("next")
                            .primary()
                            .cursor_pointer()
                            .px_5()
                            .label(match tour.step {
                                #[cfg(debug_assertions)]
                                Step::Settings if tour.replay.is_some() => "Finish replay".into(),
                                Step::Settings => format!("Open {}", tour.site.name()),
                                _ => "Next".into(),
                            })
                            .on_click(
                                cx.listener(|this, _, window, cx| this.advance_tour(window, cx)),
                            ),
                    ),
                )
        }
    }

    fn shortcut_hint(&self, label: &'static str, command: Command) -> Div {
        h_flex()
            .gap_2()
            .text_color(rgb(palette().muted))
            .text_sm()
            .when_some(self.shortcuts.label(command), |row, key| {
                row.child(label).child(
                    div()
                        .px_2()
                        .py_0p5()
                        .rounded_md()
                        .border_1()
                        .border_color(rgb(palette().border_strong))
                        .bg(rgb(palette().field))
                        .text_color(rgb(palette().foreground))
                        .text_xs()
                        .child(key),
                )
            })
    }
}

fn panel() -> Div {
    h_flex()
        .w_full()
        .bg(rgb(palette().surface))
        .rounded_xl()
        .border_1()
        .border_color(rgb(palette().border))
}

fn crest(tour: &Tour) -> Div {
    let symbol = h_flex().size(px(64.)).justify_center();
    let icon = match tour.step {
        Step::Welcome => return symbol.child(img(tour.logo.clone()).size_full()),
        Step::Switch => IconName::ArrowRight,
        Step::Address => IconName::Globe,
        Step::Settings => IconName::Settings,
    };
    v_flex()
        .items_center()
        .child(symbol.child(Icon::new(icon).size(px(28.))))
        .child(
            h_flex()
                .gap_1()
                .children([Step::Switch, Step::Address, Step::Settings].map(|step| {
                    let shade = if tour.step == step {
                        palette().foreground
                    } else {
                        palette().border_strong
                    };
                    div().h(px(3.)).w(px(22.)).rounded_full().bg(rgb(shade))
                })),
        )
}
