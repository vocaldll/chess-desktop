use serde::{Deserialize, Serialize};

use crate::Site;

pub const DEFAULT: u16 = 100;
const STEPS: [u16; 11] = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zoom {
    In,
    Out,
    Reset,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "SavedZoom")]
pub struct SiteZoom {
    chesscom: u16,
    lichess: u16,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum SavedZoom {
    Shared(u16),
    PerSite {
        #[serde(default)]
        chesscom: u16,
        #[serde(default)]
        lichess: u16,
    },
}

impl From<SavedZoom> for SiteZoom {
    fn from(saved: SavedZoom) -> Self {
        let (chesscom, lichess) = match saved {
            SavedZoom::Shared(value) => (value, value),
            SavedZoom::PerSite { chesscom, lichess } => (chesscom, lichess),
        };
        let valid = |n| if STEPS.contains(&n) { n } else { DEFAULT };
        Self {
            chesscom: valid(chesscom),
            lichess: valid(lichess),
        }
    }
}

impl Default for SiteZoom {
    fn default() -> Self {
        Self {
            chesscom: DEFAULT,
            lichess: DEFAULT,
        }
    }
}

impl SiteZoom {
    pub fn get(self, site: Site) -> u16 {
        match site {
            Site::ChessCom => self.chesscom,
            Site::Lichess => self.lichess,
        }
    }

    pub fn change(&mut self, site: Site, command: Zoom) -> bool {
        let value = match site {
            Site::ChessCom => &mut self.chesscom,
            Site::Lichess => &mut self.lichess,
        };
        let index = STEPS.binary_search(value).unwrap();
        let next = match command {
            Zoom::In => STEPS[(index + 1).min(STEPS.len() - 1)],
            Zoom::Out => STEPS[index.saturating_sub(1)],
            Zoom::Reset => DEFAULT,
        };
        std::mem::replace(value, next) != next
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Site::{ChessCom, Lichess};
    use Zoom::{In, Out, Reset};

    #[test]
    fn zoom_migrates_once_then_sites_change_and_reset_independently() {
        let mut zoom: SiteZoom = serde_json::from_str("125").unwrap();
        assert_eq!(zoom.get(ChessCom), 125);
        assert_eq!(zoom.get(Lichess), 125);
        assert!(zoom.change(ChessCom, Out));
        assert_eq!(zoom.get(ChessCom), 110);
        assert!(zoom.change(Lichess, Reset));
        assert!(!zoom.change(Lichess, Reset));
        assert_eq!(
            serde_json::to_value(zoom).unwrap(),
            serde_json::json!({"chesscom":110, "lichess":100})
        );
    }

    #[test]
    fn invalid_zoom_falls_back_per_site_and_steps_stop_at_the_limits() {
        let mut zoom: SiteZoom = serde_json::from_str(r#"{"chesscom":49,"lichess":175}"#).unwrap();
        assert_eq!(zoom.get(ChessCom), DEFAULT);
        assert!(zoom.change(Lichess, In));
        assert_eq!(zoom.get(Lichess), 200);
        assert!(!zoom.change(Lichess, In));
        for expected in [90, 80, 75, 67, 50] {
            assert!(zoom.change(ChessCom, Out));
            assert_eq!(zoom.get(ChessCom), expected);
        }
        assert!(!zoom.change(ChessCom, Out));
    }
}
