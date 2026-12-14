use std::{
    collections::BTreeMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use anyhow::{Result, bail, ensure};
use gpui_kit::{Bounds, Modifiers, WindowBounds, point, px, size};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};

use crate::{
    Settings, Site,
    session::Session,
    settings::data_dir,
    shortcuts::{Binding, Command, Overrides},
};

mod cleanup;

pub fn cleanup(native: &Path) {
    if let Some(legacy) = profile()
        && let Err(error) = cleanup::finish(&legacy, native, dirs::cache_dir().as_deref())
    {
        eprintln!("Could not finish Electron cleanup: {error}");
    }
}

const MARKER: &str = "electron-migration";

fn profile() -> Option<PathBuf> {
    dirs::config_dir().map(|dir| dir.join("Chess Desktop"))
}

pub fn upgraded_from_electron() -> bool {
    data_dir().is_ok_and(|dir| dir.join(MARKER).is_file())
        || profile().is_some_and(|dir| dir.join("state.json").is_file())
}

pub fn startup_settings(native: &Path) -> Settings {
    if !cfg!(debug_assertions)
        && let Some(legacy) = profile()
    {
        return load_with_migration(&legacy, native);
    }
    Settings::load(native)
}

fn load_with_migration(legacy: &Path, native: &Path) -> Settings {
    if let Err(error) = migrate(legacy, native) {
        eprintln!("Could not migrate Electron preferences: {error}");
        // An unreadable profile may contain a crash reporting opt-out.
        return read_json(&native.join("settings.json")).unwrap_or_else(|_| {
            let mut settings = Settings::default();
            settings.anonymous_error_reporting = false;
            settings
        });
    }
    Settings::load(native)
}

#[derive(Deserialize)]
struct State {
    settings: Preferences,
    window: Window,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    active_site: Site,
    #[serde(default)]
    shortcut_overrides: BTreeMap<String, Slots>,
    #[serde(flatten)]
    native: Settings,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Window {
    width: u32,
    height: u32,
    x: Option<i32>,
    y: Option<i32>,
    is_maximized: bool,
}

impl State {
    fn session(&self) -> Session {
        let w = &self.window;
        let mut session = Session::default();
        session.active = self.settings.active_site;
        let bounds = Bounds::new(
            point(
                px(w.x.unwrap_or_default() as f32),
                px(w.y.unwrap_or_default() as f32),
            ),
            size(px(w.width as f32), px(w.height as f32)),
        );
        session.remember_window(if w.is_maximized {
            WindowBounds::Maximized(bounds)
        } else {
            WindowBounds::Windowed(bounds)
        });
        session
    }
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Slots {
    Single(Option<Chord>),
    Indexed(BTreeMap<String, Option<Chord>>),
}

#[derive(Deserialize)]
struct Chord {
    key: String,
    control: bool,
    alt: bool,
    shift: bool,
}

impl Chord {
    fn binding(self) -> Result<Binding> {
        let key = match self.key.as_str() {
            "ArrowLeft" => "left",
            "ArrowRight" => "right",
            "ArrowUp" => "up",
            "ArrowDown" => "down",
            " " => "space",
            key => key,
        };
        ensure!(
            !key.is_empty() && key.chars().count() <= 32,
            "Invalid shortcut key"
        );
        Ok(Binding::new(
            key,
            Modifiers {
                control: self.control,
                alt: self.alt,
                shift: self.shift,
                ..Default::default()
            },
        ))
    }
}

fn shortcuts(overrides: BTreeMap<String, Slots>) -> Result<Overrides> {
    use Command::*;
    let mut result = Overrides::new();
    for (name, slots) in overrides {
        let command = match name.as_str() {
            "focus-address" => Address,
            "find" => Find,
            "reload" => Reload,
            "back" => Back,
            "forward" => Forward,
            "switch-chesscom" => ChessCom,
            "switch-lichess" => Lichess,
            "toggle-always-on-top" => AlwaysOnTop,
            "toggle-mute" => Mute,
            "zoom-in" => ZoomIn,
            "zoom-out" => ZoomOut,
            "zoom-reset" => ZoomReset,
            "fullscreen" => Fullscreen,
            _ => bail!("Unknown Electron shortcut"),
        };
        match slots {
            Slots::Single(chord) => {
                result.insert(command, chord.map(Chord::binding).transpose()?);
                // Before slot overrides, customizing Reload replaced both shortcuts.
                if command == Reload {
                    result.insert(ReloadAlt, None);
                }
            }
            Slots::Indexed(slots) => {
                for (slot, chord) in slots {
                    let target = match slot.as_str() {
                        "0" => command,
                        "1" if command == Reload => ReloadAlt,
                        _ => bail!("Invalid Electron shortcut slot"),
                    };
                    result.insert(target, chord.map(Chord::binding).transpose()?);
                }
            }
        }
    }
    Ok(result)
}

fn write_new(dir: &Path, name: &str, bytes: &[u8]) -> Result<()> {
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist_noclobber(dir.join(name))?;
    Ok(())
}

fn check_path(path: &Path) -> Result<()> {
    let metadata = fs::symlink_metadata(path)?;
    ensure!(!metadata.is_symlink(), "Unexpected symbolic link");
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        ensure!(
            metadata.file_attributes() & 0x400 == 0,
            "Unexpected reparse point"
        );
    }
    Ok(())
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    check_path(path)?;
    Ok(serde_json::from_slice(&fs::read(path)?)?)
}

fn import_file<T: Serialize + DeserializeOwned>(dir: &Path, name: &str, value: &T) -> Result<()> {
    let path = dir.join(name);
    if !path.try_exists()? {
        let bytes = serde_json::to_vec_pretty(value)?;
        serde_json::from_slice::<T>(&bytes)?;
        write_new(dir, name, &bytes)?;
        ensure!(fs::read(&path)? == bytes, "Could not verify {name}");
    } else {
        read_json::<T>(&path)?;
    }
    Ok(())
}

fn migrate(legacy: &Path, native: &Path) -> Result<()> {
    let path = legacy.join("state.json");
    if native.join(MARKER).try_exists()? || !path.try_exists()? {
        return Ok(());
    }
    check_path(legacy)?;
    check_path(&path)?;
    let bytes = fs::read(path)?;
    let state: State = serde_json::from_slice(&bytes)?;
    let session = state.session();
    let overrides = shortcuts(state.settings.shortcut_overrides)?;
    import_file(native, "settings.json", &state.settings.native)?;
    import_file(native, "shortcuts.json", &overrides)?;
    import_file(native, "session.json", &session)?;
    write_new(native, MARKER, &Sha256::digest(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn fixture() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let root = tempfile::tempdir().unwrap();
        let legacy = root.path().join("Chess Desktop");
        let native = root.path().join("chess-desktop");
        fs::create_dir(&legacy).unwrap();
        fs::create_dir(&native).unwrap();
        let state = json!({
            "settings": {
                "activeSite":"lichess", "onboardingCompleted":true,
                "anonymousErrorReporting":false, "discordRpcEnabled":true,
                "volume":37, "soundMuted":true, "hardwareAcceleration":false,
                "hideChat":true, "hideOpponent":true, "hideRatings":true,
                "numberedArrows":true, "alwaysOnTop":true,
                "notificationsEnabled":false, "reviewOnLichess":false,
                "zoom":{"chesscom":125,"lichess":90}, "theme":"dark",
                "shortcutOverrides":{
                    "reload":{"0":null,"1":{"key":"F6","control":false,"alt":false,"shift":false}},
                    "back":{"key":"ArrowLeft","control":true,"alt":false,"shift":true}
                }
            },
            "window":{"x":-1100,"y":35,"width":1200,"height":800,"isMaximized":true}
        });
        fs::write(legacy.join("state.json"), state.to_string()).unwrap();
        (root, legacy, native)
    }

    #[test]
    fn imports_preferences_shortcuts_and_window() {
        let (_root, legacy, native) = fixture();
        let settings = load_with_migration(&legacy, &native);
        assert!(!settings.anonymous_error_reporting);
        assert!(settings.onboarding_completed);
        let state: Value = read_json(&legacy.join("state.json")).unwrap();
        let prefs: Value = read_json(&native.join("settings.json")).unwrap();
        for (name, value) in state["settings"].as_object().unwrap() {
            if !matches!(name.as_str(), "theme" | "activeSite" | "shortcutOverrides") {
                assert_eq!(&prefs[name], value, "{name}");
            }
        }
        assert_eq!(prefs["automaticUpdates"], true);
        let keys: Value = read_json(&native.join("shortcuts.json")).unwrap();
        assert_eq!(
            keys,
            json!({"reload":null,"reload-alt":"f6","back":"ctrl-shift-left"})
        );
        let session: Value = read_json(&native.join("session.json")).unwrap();
        assert_eq!(session["active"], "lichess");
        assert_eq!(session["window"]["maximized"], true);
        assert_eq!(session["window"]["bounds"]["origin"]["x"], -1100.0);
        assert_eq!(session["window"]["bounds"]["size"]["width"], 1200.0);
    }

    #[test]
    fn resumes_partial_import_without_replacing_native_preferences() {
        let (_root, legacy, native) = fixture();
        let blocked = native.join("shortcuts.json");
        fs::create_dir(&blocked).unwrap();
        assert!(migrate(&legacy, &native).is_err());
        assert!(!native.join(MARKER).exists());
        assert!(legacy.join("state.json").exists());
        fs::remove_dir(&blocked).unwrap();
        let prefs = native.join("settings.json");
        fs::write(&prefs, r#"{"volume":21}"#).unwrap();
        migrate(&legacy, &native).unwrap();
        assert_eq!(read_json::<Value>(&prefs).unwrap(), json!({"volume":21}));
        fs::remove_file(&blocked).unwrap();
        migrate(&legacy, &native).unwrap();
        assert!(!blocked.exists());
    }

    #[test]
    fn removes_only_known_data_after_verified_import() {
        let (root, legacy, native) = fixture();
        let cache = root.path().join("cache");
        let state = fs::read(legacy.join("state.json")).unwrap();
        let removed = [
            legacy.join("Partitions/chess/Network/Cookies"),
            legacy.join("Partitions/lichess/IndexedDB/data"),
            legacy.join("logs/main.log"),
            legacy.join("Crashpad/reports/report"),
            legacy.join("GPUCache/data"),
            legacy.join("Preferences"),
            cache.join("Chess Desktop/Partitions/chess/Code Cache/data"),
            cache.join("@chess-desktopdesktop-updater/pending/installer.exe"),
        ];
        let kept = [
            legacy.join("export.pgn"),
            legacy.join("Partitions/other/Network/Cookies"),
            root.path().join("Chess Desktop Dev/state.json"),
            root.path().join("Downloads/Chess-Desktop.AppImage"),
            native.join("lichess.org/Network/Cookies"),
        ];
        for path in removed.iter().chain(&kept) {
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, "data").unwrap();
        }
        cleanup::finish(&legacy, &native, Some(&cache)).unwrap();
        assert!(removed.iter().all(|path| path.exists()));
        migrate(&legacy, &native).unwrap();
        cleanup::finish(&legacy, &native, Some(&cache)).unwrap();
        for path in removed {
            assert!(!path.exists(), "{}", path.display());
        }
        for path in kept {
            assert_eq!(fs::read(path).unwrap(), b"data");
        }
        assert!(!legacy.join("state.json").exists());
        assert!(native.join(MARKER).is_file());
        fs::write(legacy.join("state.json"), state).unwrap();
        cleanup::finish(&legacy, &native, Some(&cache)).unwrap();
        assert!(legacy.join("state.json").exists());
    }

    #[test]
    fn cleanup_requires_idle_unchanged_source_and_readable_destination() {
        let (_root, legacy, native) = fixture();
        let cookie = legacy.join("Cookies");
        fs::write(&cookie, "data").unwrap();
        migrate(&legacy, &native).unwrap();
        let lock = legacy.join("SingletonLock");
        fs::write(&lock, "busy").unwrap();
        assert!(cleanup::finish(&legacy, &native, None).is_err());
        assert!(cookie.exists());
        fs::remove_file(lock).unwrap();
        for path in [legacy.join("state.json"), native.join("session.json")] {
            let original = fs::read(&path).unwrap();
            fs::write(&path, "invalid").unwrap();
            assert!(cleanup::finish(&legacy, &native, None).is_err());
            assert!(cookie.exists());
            fs::write(path, original).unwrap();
        }
        cleanup::finish(&legacy, &native, None).unwrap();
        assert!(!legacy.exists());
    }

    #[test]
    fn cleanup_does_not_follow_linked_partitions() {
        let (root, legacy, native) = fixture();
        let other = root.path().join("other");
        fs::create_dir_all(other.join("chess")).unwrap();
        let file = other.join("chess/Cookies");
        fs::write(&file, "keep").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&other, legacy.join("Partitions")).unwrap();
        #[cfg(windows)]
        assert!(
            std::process::Command::new("cmd.exe")
                .current_dir(&legacy)
                .args(["/d", "/c", "mklink", "/J", "Partitions", r"..\other"])
                .output()
                .unwrap()
                .status
                .success()
        );
        migrate(&legacy, &native).unwrap();
        assert!(cleanup::finish(&legacy, &native, None).is_err());
        assert_eq!(fs::read(file).unwrap(), b"keep");
        assert!(legacy.join("state.json").exists());
    }

    #[test]
    fn rejects_damaged_state_and_unrecognized_shortcuts() {
        let (_root, legacy, native) = fixture();
        let path = legacy.join("state.json");
        let mut state: Value = read_json(&path).unwrap();
        state["settings"]["shortcutOverrides"] = json!({"unknown":null});
        for invalid in [state.to_string(), "{".to_owned()] {
            fs::write(&path, &invalid).unwrap();
            assert!(!load_with_migration(&legacy, &native).anonymous_error_reporting);
            assert_eq!(fs::read_to_string(&path).unwrap(), invalid);
            assert!(!native.join(MARKER).exists());
        }
    }
}
