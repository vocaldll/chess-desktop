use gpui_kit::{Background, component::Theme, linear_color_stop, linear_gradient, rgb};

/// The app's colors as `0xRRGGBB`, shared by the window and the scripts it injects into pages.
pub struct Palette {
    pub backdrop_top: u32,
    pub backdrop_bottom: u32,
    /// Dialogs.
    pub panel: u32,
    /// Cards and toasts.
    pub surface: u32,
    pub surface_hover: u32,
    /// Inputs and key badges.
    pub field: u32,
    pub control: u32,
    pub control_hover: u32,
    pub control_active: u32,
    pub border: u32,
    pub border_strong: u32,
    pub border_focus: u32,
    pub border_hover: u32,
    pub focus: u32,
    pub focus_ring: u32,
    pub foreground: u32,
    pub icon: u32,
    pub muted: u32,
    pub faint: u32,
    pub accent: u32,
    pub accent_fill: u32,
    pub slider_fill: u32,
    pub slider_thumb: u32,
    pub warning: u32,
    pub warning_foreground: u32,
    pub error_foreground: u32,
    pub alert_background: u32,
    pub alert_foreground: u32,
    pub danger: u32,
    pub danger_active: u32,
    pub danger_foreground: u32,
}

const DARK: Palette = Palette {
    backdrop_top: 0x141619,
    backdrop_bottom: 0x060607,
    panel: 0x111215,
    surface: 0x1a1b1f,
    surface_hover: 0x23252a,
    field: 0x222429,
    control: 0x25272c,
    control_hover: 0x2e3036,
    control_active: 0x202226,
    border: 0x2c2e33,
    border_strong: 0x34363c,
    border_focus: 0x5e6168,
    border_hover: 0xababab,
    focus: 0x4c4f57,
    focus_ring: 0xffffff,
    foreground: 0xe6e6e6,
    icon: 0xbababa,
    muted: 0xaaaaaa,
    faint: 0x6e7178,
    accent: 0xa6d57f,
    accent_fill: 0x639f40,
    slider_fill: 0xc0c0c0,
    slider_thumb: 0xf0f0f0,
    warning: 0xa96448,
    warning_foreground: 0xffb392,
    error_foreground: 0xde967b,
    alert_background: 0x231a16,
    alert_foreground: 0xffc6ac,
    danger: 0xc42b1c,
    danger_active: 0xa8261a,
    danger_foreground: 0xffffff,
};

pub fn palette() -> &'static Palette {
    &DARK
}

impl Palette {
    pub fn backdrop(&self) -> Background {
        linear_gradient(
            160.,
            linear_color_stop(rgb(self.backdrop_top), 0.),
            linear_color_stop(rgb(self.backdrop_bottom), 1.),
        )
    }

    pub fn apply(&self, theme: &mut Theme) {
        theme.background = rgb(self.panel).into();
        theme.title_bar = rgb(0).into();
        // Dialogs hide the page, so dimming would only darken the backdrop.
        theme.overlay = gpui_kit::transparent_black();
        // The dark theme draws the close button's hover as a red glyph on pink.
        theme.danger = rgb(self.danger).into();
        theme.danger_active = rgb(self.danger_active).into();
        theme.danger_foreground = rgb(self.danger_foreground).into();
        theme.button_secondary = rgb(self.control).into();
        theme.button_secondary_hover = rgb(self.control_hover).into();
        theme.button_secondary_active = rgb(self.control_active).into();
        theme.secondary_hover = rgb(self.control_hover).into();
        theme.secondary_active = rgb(self.control_active).into();
    }

    /// CSS custom properties for the styles of injected scripts.
    pub fn css_variables(&self) -> String {
        [
            ("surface", self.surface),
            ("field", self.field),
            ("control", self.control),
            ("control-hover", self.control_hover),
            ("control-active", self.control_active),
            ("border", self.border),
            ("border-strong", self.border_strong),
            ("foreground", self.foreground),
            ("muted", self.muted),
            ("error-foreground", self.error_foreground),
        ]
        .map(|(name, color)| format!("--{name}: #{color:06x};"))
        .join(" ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn css_variables_are_hex_colors() {
        let css = palette().css_variables();
        assert!(css.contains("--surface: #1a1b1f;"), "{css}");
        assert!(css.contains("--foreground: #e6e6e6;"), "{css}");
    }
}
