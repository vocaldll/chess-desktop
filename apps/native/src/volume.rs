use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "serde_json::Value")]
pub struct Volume(u8);

impl Default for Volume {
    fn default() -> Self {
        Self(100)
    }
}

impl From<serde_json::Value> for Volume {
    fn from(value: serde_json::Value) -> Self {
        match value.as_u64() {
            Some(percent @ 0..=100) => Self(percent as u8),
            _ => Self::default(),
        }
    }
}

impl Volume {
    pub fn apply(self, muted: bool, view: &wry::WebView) -> anyhow::Result<()> {
        let percent = if muted { 0 } else { self.0 };
        view.evaluate_script(&format!("window.__chessDesktopVolume?.({percent})"))?;

        // Also silence embedded players outside the main document's audio graph.
        #[cfg(windows)]
        {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
            use windows::core::Interface;
            use wry::WebViewExtWindows;

            // The controller and webview are accessed on the UI thread.
            unsafe {
                view.webview()
                    .cast::<ICoreWebView2_8>()?
                    .SetIsMuted(percent == 0)?
            };
        }
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            view.webview().set_is_muted(percent == 0);
        }
        Ok(())
    }
}
