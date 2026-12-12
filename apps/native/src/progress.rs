use std::time::{Duration, Instant};

use gpui_kit::{Context, Task, Window, div, prelude::*, px, relative, rgb};

const SHOW_DELAY: Duration = Duration::from_millis(180);
const STEP: Duration = Duration::from_millis(220);
const START_WIDTH: f32 = 0.12;
const CEILING: f32 = 0.90;
const FADE_START: Duration = Duration::from_millis(260);
const FADE_DURATION: Duration = Duration::from_millis(200);

#[derive(Default)]
pub struct ProgressBar {
    phase: Phase,
    wake: Option<Task<()>>,
}

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Loading {
        show_at: Instant,
    },
    Finishing {
        since: Instant,
        from: f32,
    },
}

impl Phase {
    fn start(&mut self, now: Instant) {
        // Redirects and content loading can both signal the same navigation.
        let show_at = match *self {
            Self::Loading { .. } => return,
            Self::Finishing { since, .. } if now - since < FADE_START => now,
            _ => now + SHOW_DELAY,
        };
        *self = Self::Loading { show_at };
    }

    fn finish(&mut self, now: Instant) {
        if matches!(self, Self::Loading { .. }) {
            *self = match self.frame(now, false) {
                Some((from, _)) => Self::Finishing { since: now, from },
                None => Self::Idle,
            };
        }
    }

    fn frame(&self, now: Instant, reduced_motion: bool) -> Option<(f32, f32)> {
        match *self {
            Self::Idle => None,
            Self::Loading { show_at } => {
                let elapsed = now.checked_duration_since(show_at)?;
                let steps = elapsed.div_duration_f32(STEP);
                let steps = if reduced_motion { steps.floor() } else { steps };
                // Each step closes 14% of the remaining gap.
                let width = CEILING - (CEILING - START_WIDTH) * 0.86_f32.powf(steps);
                Some((width, (elapsed.as_secs_f32() / 0.12).min(1.0)))
            }
            Self::Finishing { since, from } => {
                let elapsed = now - since;
                let remaining = if reduced_motion {
                    0.0
                } else {
                    1.0 - (elapsed.as_secs_f32() / 0.24).min(1.0)
                };
                let fade = elapsed
                    .saturating_sub(FADE_START)
                    .div_duration_f32(FADE_DURATION);
                (fade < 1.0).then_some((1.0 - (1.0 - from) * remaining.powi(3), 1.0 - fade))
            }
        }
    }
}

impl ProgressBar {
    pub fn start(&mut self, cx: &mut Context<Self>) {
        self.phase.start(Instant::now());
        cx.notify();
    }

    pub fn finish(&mut self, cx: &mut Context<Self>) {
        self.wake = None;
        self.phase.finish(Instant::now());
        cx.notify();
    }

    fn wake_at(&mut self, at: Instant, cx: &mut Context<Self>) {
        if self.wake.is_none() {
            self.wake = Some(cx.spawn(async move |bar, cx| {
                cx.background_executor()
                    .timer(at.saturating_duration_since(Instant::now()))
                    .await;
                let _ = bar.update(cx, |bar, cx| {
                    bar.wake = None;
                    cx.notify();
                });
            }));
        }
    }
}

impl Render for ProgressBar {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let now = Instant::now();
        let reduced_motion = cx.reduce_motion();
        let (width, opacity) = self.phase.frame(now, reduced_motion).unwrap_or_default();
        match self.phase {
            Phase::Loading { show_at } if now < show_at => self.wake_at(show_at, cx),
            Phase::Loading { .. } if CEILING - width < 0.0001 => {}
            Phase::Loading { show_at } if reduced_motion && opacity == 1.0 => {
                let step = (now - show_at).div_duration_f32(STEP) as u32;
                self.wake_at(show_at + STEP * (step + 1), cx);
            }
            Phase::Idle => {}
            Phase::Finishing { .. } if opacity == 0.0 => {}
            _ => window.request_animation_frame(),
        }
        div()
            .absolute()
            .bottom_0()
            .left_0()
            .h(px(2.))
            .bg(rgb(0xe6e6e6))
            .w(relative(width))
            .opacity(opacity)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fast_navigation_never_shows_a_bar() {
        let mut bar = Phase::default();
        let now = Instant::now();
        bar.start(now);
        bar.finish(now + Duration::from_millis(100));
        assert!(bar.frame(now + SHOW_DELAY, false).is_none());
    }

    #[test]
    fn reduced_motion_advances_in_steps_and_fills_immediately() {
        let mut bar = Phase::default();
        let start = Instant::now();
        bar.start(start);
        let shown = start + SHOW_DELAY;
        assert!(bar.frame(start, true).is_none());
        let initial = bar.frame(shown, true).unwrap().0;
        assert_eq!(bar.frame(shown + STEP / 2, true).unwrap().0, initial);
        let end = shown + STEP;
        assert!(bar.frame(end, true).unwrap().0 > initial);
        bar.finish(end);
        assert_eq!(bar.frame(end, true), Some((1.0, 1.0)));
    }

    #[test]
    fn redirects_keep_progress_and_completion_fills_then_fades() {
        let mut bar = Phase::default();
        let start = Instant::now();
        bar.start(start);
        bar.start(start + Duration::from_millis(150));
        let shown = start + SHOW_DELAY;
        let end = shown + Duration::from_secs(2);
        let (width, opacity) = bar.frame(end, false).unwrap();
        assert!(width > bar.frame(shown, false).unwrap().0 && width < 0.9);
        assert_eq!(opacity, 1.0);
        bar.finish(end);
        assert_eq!(bar.frame(end + FADE_START, false), Some((1.0, 1.0)));
        assert_eq!(
            bar.frame(end + FADE_START + FADE_DURATION / 2, false),
            Some((1.0, 0.5))
        );
        assert!(bar.frame(end + FADE_START + FADE_DURATION, false).is_none());
    }
}
