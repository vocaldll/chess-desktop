use std::{
    cell::RefCell,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    rc::Rc,
    time::Duration,
};

use anyhow::{Context as _, Result, bail, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use gpui_kit::{
    AnyElement, App, AssetSource, Context, Entity, FontWeight, SharedString, assets,
    component::{
        Icon, IconName, Sizable,
        button::{Button, ButtonCustomVariant, ButtonVariants},
        h_flex,
        spinner::Spinner,
        tooltip::Tooltip,
    },
    div,
    prelude::*,
    px, rgb, transparent_black,
};
use semver::Version;
use sha2::{Digest, Sha512};

use crate::{Desktop, links::REPOSITORY_URL, palette::palette};

assets::icon_assets!(UpdateIcons, [Download, RefreshCw]);

const CHECK_DELAY: Duration = Duration::from_secs(10);
const CHECK_INTERVAL: Duration = Duration::from_secs(60 * 60);
const MAX_DOWNLOAD: u64 = 512 * 1024 * 1024;

pub enum Status {
    Idle,
    Checking,
    Current,
    Downloading(Version),
    Ready(Version),
    /// Waiting for the user to start the download because automatic updates are off.
    Found(Release),
    Available(Version),
    Failed,
}

/// A verified Windows installer to run once the app exits.
pub type Pending = Rc<RefCell<Option<PathBuf>>>;

#[derive(Debug, PartialEq)]
pub struct Release {
    version: Version,
    file: String,
    sha512: String,
}

fn feed() -> &'static str {
    if cfg!(target_os = "windows") {
        "latest.yml"
    } else if cfg!(target_arch = "aarch64") {
        "latest-linux-arm64.yml"
    } else {
        "latest-linux.yml"
    }
}

pub fn appimage() -> Option<PathBuf> {
    std::env::var_os("APPIMAGE").map(PathBuf::from)
}

pub fn can_install() -> bool {
    cfg!(target_os = "windows") || (cfg!(target_os = "linux") && appimage().is_some())
}

fn installs_automatically() -> bool {
    !cfg!(debug_assertions) && can_install()
}

fn parse_feed(text: &str) -> Result<Release> {
    let field = |key: &str| {
        text.lines()
            .find_map(|line| line.strip_prefix(key)?.strip_prefix(':'))
            .map(|value| value.trim().trim_matches(['\'', '"']).to_owned())
            .with_context(|| format!("The update feed has no {key}"))
    };
    let file = field("path")?;
    ensure!(
        !file.is_empty() && !file.starts_with('.') && !file.contains(['/', '\\']),
        "The update feed names an unexpected file"
    );
    Ok(Release {
        version: Version::parse(&field("version")?)?,
        file,
        sha512: field("sha512")?,
    })
}

fn is_newer(current: &str, release: &Version) -> Result<bool> {
    let installed = Version::parse(current)?;
    Ok(release.pre.is_empty() && release.cmp_precedence(&installed).is_gt())
}

pub fn client(timeout: Duration) -> Result<reqwest::blocking::Client> {
    Ok(reqwest::blocking::Client::builder()
        .user_agent(concat!("chess-desktop/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(timeout)
        .https_only(true)
        .build()?)
}

fn latest() -> Result<Option<Release>> {
    let url = format!("{REPOSITORY_URL}/releases/latest/download/{}", feed());
    let response = client(Duration::from_secs(15))?
        .get(url)
        .send()?
        .error_for_status()?;
    let mut text = String::new();
    response.take(64 * 1024).read_to_string(&mut text)?;
    let release = parse_feed(&text)?;
    Ok(is_newer(env!("CARGO_PKG_VERSION"), &release.version)?.then_some(release))
}

/// Downloads and verifies the release. On Windows this returns the installer.
/// On Linux the running AppImage is replaced, which takes effect on the next launch.
fn download(release: &Release) -> Result<PathBuf> {
    let (partial, target) = match appimage() {
        Some(appimage) if cfg!(target_os = "linux") => {
            let name = appimage.file_name().context("The AppImage has no name")?;
            let mut partial = name.to_owned();
            partial.push(".update");
            let dir = appimage.parent().context("The AppImage has no folder")?;
            (
                dir.join(format!(".{}", partial.to_string_lossy())),
                appimage,
            )
        }
        _ => {
            let dir = std::env::temp_dir().join("chess-desktop-update");
            fs::create_dir_all(&dir)?;
            (
                dir.join(format!("{}.partial", release.file)),
                dir.join(&release.file),
            )
        }
    };
    let url = format!(
        "{REPOSITORY_URL}/releases/download/v{}/{}",
        release.version, release.file
    );
    let mut response = client(Duration::from_secs(15 * 60))?
        .get(url)
        .send()?
        .error_for_status()?;
    let result = (|| {
        let mut file = fs::File::create(&partial)?;
        let mut hasher = Sha512::new();
        let mut buffer = vec![0; 64 * 1024];
        let mut total = 0;
        loop {
            let read = response.read(&mut buffer)?;
            if read == 0 {
                break;
            }
            total += read as u64;
            ensure!(total <= MAX_DOWNLOAD, "The update is unexpectedly large");
            hasher.update(&buffer[..read]);
            file.write_all(&buffer[..read])?;
        }
        file.sync_all()?;
        if STANDARD.encode(hasher.finalize()) != release.sha512 {
            bail!("The update does not match its checksum");
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&partial, fs::Permissions::from_mode(0o755))?;
        }
        fs::rename(&partial, &target)?;
        Ok(target)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&partial);
    }
    result
}

pub fn install(installer: &Path, restart: bool) -> Result<()> {
    let mut command = std::process::Command::new(installer);
    command.args(["/S", "--updated"]);
    if restart {
        command.arg("--force-run");
    }
    command.spawn()?;
    Ok(())
}

impl Desktop {
    pub fn start_update_checks(&self, cx: &mut Context<Self>) {
        if !installs_automatically() {
            return;
        }
        cx.spawn(async move |desktop, cx| {
            cx.background_executor().timer(CHECK_DELAY).await;
            while desktop
                .update(cx, |this, cx| this.check_for_updates(false, cx))
                .is_ok()
            {
                cx.background_executor().timer(CHECK_INTERVAL).await;
            }
        })
        .detach();
    }

    fn check_for_updates(&mut self, manual: bool, cx: &mut Context<Self>) {
        match self.update_status {
            Status::Checking | Status::Downloading(_) | Status::Ready(_) | Status::Found(_) => {
                return;
            }
            Status::Available(_) if manual => {
                cx.open_url(&format!("{REPOSITORY_URL}/releases/latest"));
                return;
            }
            _ => {}
        }
        if manual {
            self.update_status = Status::Checking;
            cx.notify();
        }
        let check = cx.background_spawn(async { latest() });
        cx.spawn(async move |desktop, cx| {
            let result = check.await;
            let _ = desktop.update(cx, |this, cx| {
                let status = match result {
                    Ok(Some(release)) if installs_automatically() => {
                        return this.offer_update(release, cx);
                    }
                    Ok(Some(release)) => Status::Available(release.version),
                    Ok(None) if manual => Status::Current,
                    Err(error) => {
                        eprintln!("Could not check for updates: {error:#}");
                        if !manual {
                            return;
                        }
                        Status::Failed
                    }
                    Ok(None) => return,
                };
                this.update_status = status;
                cx.notify();
            });
        })
        .detach();
    }

    fn offer_update(&mut self, release: Release, cx: &mut Context<Self>) {
        if self.settings.automatic_updates {
            self.download_update(release, cx);
        } else {
            self.update_status = Status::Found(release);
            cx.notify();
        }
    }

    pub fn start_update_download(&mut self, cx: &mut Context<Self>) {
        if let Status::Found(_) = self.update_status
            && let Status::Found(release) = std::mem::replace(&mut self.update_status, Status::Idle)
        {
            self.download_update(release, cx);
        }
    }

    fn download_update(&mut self, release: Release, cx: &mut Context<Self>) {
        let version = release.version.clone();
        self.update_status = Status::Downloading(version.clone());
        cx.notify();
        let pending = self.pending_update.clone();
        #[cfg(debug_assertions)]
        let simulating = self.simulating_update;
        self.update_download = Some(cx.spawn(async move |desktop, cx| {
            #[cfg(debug_assertions)]
            if simulating {
                cx.background_executor().timer(Duration::from_secs(3)).await;
                let _ = desktop.update(cx, |this, cx| {
                    this.update_status = Status::Ready(version);
                    cx.notify();
                });
                return;
            }
            let status = match cx.background_spawn(async move { download(&release) }).await {
                Ok(path) => {
                    if cfg!(target_os = "windows") {
                        pending.replace(Some(path));
                    }
                    Status::Ready(version)
                }
                Err(error) => {
                    eprintln!("Could not download the update: {error:#}");
                    Status::Failed
                }
            };
            let _ = desktop.update(cx, |this, cx| {
                this.update_status = status;
                cx.notify();
            });
        }));
    }

    #[cfg(debug_assertions)]
    pub fn simulating_update(&self) -> bool {
        self.simulating_update
    }

    #[cfg(debug_assertions)]
    pub fn simulate_update(&mut self, enabled: bool, cx: &mut Context<Self>) {
        self.simulating_update = enabled;
        self.update_download = None;
        self.update_status = Status::Idle;
        if enabled {
            let mut version =
                Version::parse(env!("CARGO_PKG_VERSION")).expect("Cargo versions are semver");
            version.minor += 1;
            version.patch = 0;
            let release = Release {
                version,
                file: String::new(),
                sha512: String::new(),
            };
            self.offer_update(release, cx);
        }
        cx.notify();
    }

    pub fn update_pill(&self, cx: &mut Context<Self>) -> Option<AnyElement> {
        match &self.update_status {
            Status::Downloading(version) => Some(busy_pill(
                "updating",
                "Updating…",
                format!("Downloading version {version}"),
            )),
            Status::Found(release) => Some(
                pill_button(
                    "download-update",
                    asset_icon(assets::IconName::Download),
                    "Download update",
                    true,
                    cx,
                )
                .tooltip(format!("Download version {}", release.version))
                .on_click(cx.listener(|this, _, window, cx| {
                    this.close_settings(window, cx);
                    this.start_update_download(cx);
                }))
                .into_any_element(),
            ),
            Status::Ready(version) => Some(
                pill_button(
                    "restart-to-update",
                    Icon::new(IconName::RotateCw),
                    "Restart to update",
                    true,
                    cx,
                )
                .tooltip(format!("Restart to update to version {version}"))
                .on_click(cx.listener(|this, _, window, cx| {
                    this.close_settings(window, cx);
                    this.request_exit(true, window, cx);
                }))
                .into_any_element(),
            ),
            _ => None,
        }
    }
}

fn asset_icon(name: assets::IconName) -> Icon {
    UpdateIcons
        .load(&name.path())
        .ok()
        .flatten()
        .map_or_else(Icon::default, |data| Icon::default().data(&data))
}

fn busy_pill(id: &'static str, label: &'static str, tooltip: String) -> AnyElement {
    h_flex()
        .id(id)
        .h(px(24.))
        .px(px(10.))
        .gap(px(6.))
        .rounded(px(12.))
        .text_size(px(12.))
        .font_weight(FontWeight::NORMAL)
        .min_w_0()
        .text_color(rgb(palette().muted))
        .child(div().flex_none().child(Spinner::new().with_size(px(12.))))
        .child(div().min_w_0().truncate().child(label))
        .tooltip(move |window, cx| Tooltip::new(tooltip.clone()).build(window, cx))
        .into_any_element()
}

fn pill_button(
    id: &'static str,
    icon: Icon,
    label: impl Into<SharedString>,
    accent: bool,
    cx: &App,
) -> Button {
    Button::new(id)
        .custom(
            ButtonCustomVariant::new(cx)
                .color(transparent_black())
                .foreground(
                    rgb(if accent {
                        palette().accent
                    } else {
                        palette().icon
                    })
                    .into(),
                )
                .hover(rgb(palette().control_hover).into())
                .active(rgb(palette().control_active).into()),
        )
        .small()
        .rounded(px(12.))
        .px(px(10.))
        .min_w_0()
        .cursor_pointer()
        .child(
            h_flex()
                .min_w_0()
                .gap(px(6.))
                .text_size(px(12.))
                .font_weight(FontWeight::NORMAL)
                .child(icon.with_size(px(12.)).flex_none())
                .child(div().min_w_0().truncate().child(label.into())),
        )
}

pub fn button(desktop: &Entity<Desktop>, cx: &App) -> AnyElement {
    let id = "check-for-updates";
    let (icon, label, tooltip, accent): (_, SharedString, SharedString, _) =
        match &desktop.read(cx).update_status {
            Status::Checking => {
                return busy_pill(id, "Checking…", "Checking for updates".into());
            }
            Status::Downloading(version) => {
                return busy_pill(id, "Downloading…", format!("Downloading version {version}"));
            }
            Status::Idle => (
                asset_icon(assets::IconName::RefreshCw),
                "Check for updates".into(),
                "Check GitHub for a new release".into(),
                false,
            ),
            Status::Current => (
                Icon::new(IconName::CircleCheck),
                "Up to date".into(),
                "Check again".into(),
                false,
            ),
            Status::Ready(version) => (
                Icon::new(IconName::RotateCw),
                "Restart to update".into(),
                format!("Restart to update to version {version}").into(),
                true,
            ),
            Status::Found(release) => (
                asset_icon(assets::IconName::Download),
                format!("Download v{}", release.version).into(),
                format!("Download and install version {}", release.version).into(),
                true,
            ),
            Status::Available(version) => (
                Icon::new(IconName::ExternalLink),
                format!("View v{version}").into(),
                "Open the latest release on GitHub".into(),
                true,
            ),
            Status::Failed => (
                Icon::new(IconName::CircleAlert),
                "Try again".into(),
                "Couldn’t update".into(),
                false,
            ),
        };
    let desktop = desktop.clone();
    pill_button(id, icon, label, accent, cx)
        .tooltip(tooltip)
        .on_click(move |_, window, cx| {
            desktop.update(cx, |this, cx| match this.update_status {
                Status::Ready(_) => this.request_exit(true, window, cx),
                Status::Found(_) => this.start_update_download(cx),
                _ => this.check_for_updates(true, cx),
            })
        })
        .into_any_element()
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: &str = "version: 1.2.0
files:
  - url: Chess-Desktop-Setup.exe
    sha512: c2hhNTEy
    size: 12
path: Chess-Desktop-Setup.exe
sha512: c2hhNTEy
releaseDate: '2026-12-14T00:00:00.000Z'
";

    #[test]
    fn reads_the_electron_builder_feed() {
        assert_eq!(
            parse_feed(FEED).unwrap(),
            Release {
                version: Version::new(1, 2, 0),
                file: "Chess-Desktop-Setup.exe".into(),
                sha512: "c2hhNTEy".into(),
            }
        );
        for file in ["../evil.exe", "dir/setup.exe", ".hidden"] {
            assert!(
                parse_feed(
                    &FEED.replace("path: Chess-Desktop-Setup.exe", &format!("path: {file}"))
                )
                .is_err(),
                "{file}"
            );
        }
        assert!(parse_feed("version: 1.2.0").is_err());
    }

    #[test]
    fn only_newer_stable_releases_are_offered() {
        for version in ["0.8.4", "1.0.0", "1.0.0+build.2", "2.0.0-beta.1"] {
            assert!(
                !is_newer("1.0.0", &Version::parse(version).unwrap()).unwrap(),
                "{version}"
            );
        }
        assert!(is_newer("1.9.0", &Version::new(1, 10, 0)).unwrap());
    }
}
