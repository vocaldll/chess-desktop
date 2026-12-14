use std::time::{Duration, Instant};

use gpui_kit::{Context, Transformation, Window, div, percentage, prelude::*, rgb, svg};

const REVOLUTION: Duration = Duration::from_millis(800);
const MIN_VISIBLE: Duration = Duration::from_millis(400);

#[derive(Default)]
pub enum LoadIndicator {
    #[default]
    Idle,
    Loading(Instant),
    Finishing(Instant),
}

impl LoadIndicator {
    pub fn is_loading(&self) -> bool {
        matches!(self, Self::Loading(_))
    }

    pub fn start(&mut self, now: Instant) {
        // Navigation, redirects and content loading can all signal the same load.
        if !self.is_loading() {
            *self = Self::Loading(now);
        }
    }

    pub fn finish(&mut self) {
        if let Self::Loading(start) = *self {
            *self = Self::Finishing(start);
        }
    }

    fn rotation(&self, now: Instant, reduce_motion: bool) -> Option<f32> {
        if reduce_motion {
            return self.is_loading().then_some(0.);
        }
        let start = match *self {
            Self::Loading(start) => start,
            Self::Finishing(start) if now - start < MIN_VISIBLE => start,
            _ => return None,
        };
        Some((now - start).div_duration_f32(REVOLUTION).fract())
    }
}

impl Render for LoadIndicator {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let reduce_motion = cx.reduce_motion();
        let rotation = self.rotation(Instant::now(), reduce_motion);
        div()
            .absolute()
            .inset_0()
            .when_some(rotation, |ring, turn| {
                if !reduce_motion {
                    window.request_animation_frame();
                }
                ring.child(
                    svg()
                        .data(include_bytes!("loading.svg"))
                        .size_full()
                        .text_color(rgb(crate::palette::palette().foreground))
                        .with_transformation(Transformation::rotate(percentage(turn))),
                )
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fast_loads_restore_reload_immediately_but_keep_the_ring_visible() {
        let mut indicator = LoadIndicator::default();
        let start = Instant::now();
        indicator.start(start);
        assert!(indicator.is_loading());
        indicator.finish();
        assert!(!indicator.is_loading());
        assert_eq!(
            indicator.rotation(start + REVOLUTION / 4, false),
            Some(0.25)
        );
        assert_eq!(indicator.rotation(start + MIN_VISIBLE, false), None);
    }

    #[test]
    fn reduced_motion_keeps_the_ring_still_only_while_loading() {
        let mut indicator = LoadIndicator::default();
        let start = Instant::now();
        indicator.start(start);
        assert_eq!(indicator.rotation(start, true), Some(0.));
        let end = start + REVOLUTION / 4;
        assert_eq!(indicator.rotation(end, true), Some(0.));
        indicator.finish();
        assert_eq!(indicator.rotation(end, true), None);
    }

    #[test]
    fn redirects_preserve_rotation_and_slow_loads_finish_without_delay() {
        let mut indicator = LoadIndicator::default();
        let start = Instant::now();
        indicator.start(start);
        indicator.start(start + REVOLUTION / 2);
        let end = start + REVOLUTION + REVOLUTION / 4;
        assert_eq!(indicator.rotation(end, false), Some(0.25));
        indicator.finish();
        assert_eq!(indicator.rotation(end, false), None);
    }
}
