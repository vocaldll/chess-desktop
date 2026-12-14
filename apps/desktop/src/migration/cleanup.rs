use std::{fs, io::ErrorKind, path::Path};

use anyhow::{Result, ensure};
use sha2::{Digest, Sha256};

use super::{MARKER, Overrides, Session, Settings, State, check_path, read_json};

const CACHES: &[&str] = &[
    "Cache",
    "Code Cache",
    "GPUCache",
    "DawnCache",
    "DawnGraphiteCache",
    "DawnWebGPUCache",
    "GrShaderCache",
    "ShaderCache",
    "GraphiteDawnCache",
];

const STORAGE: &[&str] = &[
    "blob_storage",
    "Crashpad",
    "Crash Reports",
    "databases",
    "File System",
    "IndexedDB",
    "Local Storage",
    "logs",
    "Network",
    "sentry",
    "Service Worker",
    "Session Storage",
    "Shared Dictionary",
    "shared_proto_db",
    "VideoDecodeStats",
    "WebrtcVideoStats",
    "WebStorage",
];

const FILES: &[&str] = &[
    "Cookies",
    "Cookies-journal",
    "DIPS",
    "DIPS-wal",
    "Last Version",
    "Local State",
    "Network Persistent State",
    "Preferences",
    "QuotaManager",
    "QuotaManager-journal",
    "Reporting and NEL",
    "Reporting and NEL-journal",
    "Secure Preferences",
    "SharedStorage",
    "SharedStorage-wal",
    "TransportSecurity",
    "Trust Tokens",
    "Trust Tokens-journal",
    "Visited Links",
];

fn remove_empty(dir: &Path) -> Result<()> {
    match fs::remove_dir(dir) {
        Err(err) if err.kind() == ErrorKind::DirectoryNotEmpty => Ok(()),
        result => Ok(result?),
    }
}

fn remove_tree(dir: &Path, native: &Path) -> Result<()> {
    check_path(dir)?;
    ensure!(
        !native.starts_with(dir.canonicalize()?),
        "Overlapping data directories"
    );
    fs::remove_dir_all(dir)?;
    Ok(())
}

fn clear_profile(dir: &Path, native: &Path, cache_only: bool) -> Result<()> {
    if !dir.try_exists()? {
        return Ok(());
    }
    check_path(dir)?;
    for item in fs::read_dir(dir)? {
        let item = item?;
        let name = item.file_name();
        let Some(name) = name.to_str() else { continue };
        let path = item.path();
        if item.file_type()?.is_dir()
            && (CACHES.contains(&name) || (!cache_only && STORAGE.contains(&name)))
        {
            remove_tree(&path, native)?;
        } else if !cache_only && FILES.contains(&name) && item.file_type()?.is_file() {
            fs::remove_file(path)?;
        }
    }
    Ok(())
}

fn clear_partitions(dir: &Path, native: &Path, cache_only: bool) -> Result<()> {
    let partitions = dir.join("Partitions");
    if partitions.try_exists()? {
        check_path(&partitions)?;
        for site in ["chess", "lichess"] {
            let path = partitions.join(site);
            if path.try_exists()? {
                clear_profile(&path, native, cache_only)?;
                remove_empty(&path)?;
            }
        }
        remove_empty(&partitions)?;
    }
    Ok(())
}

fn verify_source(legacy: &Path, digest: &[u8]) -> Result<()> {
    check_path(legacy)?;
    for lock in ["SingletonLock", "lockfile", "state.json.tmp"] {
        match fs::symlink_metadata(legacy.join(lock)) {
            Err(err) if err.kind() == ErrorKind::NotFound => {}
            Err(err) => return Err(err.into()),
            Ok(_) => anyhow::bail!("Electron profile may still be in use"),
        }
    }
    let path = legacy.join("state.json");
    check_path(&path)?;
    let bytes = fs::read(path)?;
    ensure!(
        &Sha256::digest(&bytes)[..] == digest,
        "Electron preferences changed"
    );
    serde_json::from_slice::<State>(&bytes)?;
    Ok(())
}

pub(super) fn finish(legacy: &Path, native: &Path, cache: Option<&Path>) -> Result<()> {
    let marker = native.join(MARKER);
    if !marker.try_exists()? || !legacy.join("state.json").try_exists()? {
        return Ok(());
    }
    check_path(&marker)?;
    let digest = fs::read(&marker)?;
    if digest.is_empty() {
        return Ok(());
    }
    verify_source(legacy, &digest)?;
    read_json::<Settings>(&native.join("settings.json"))?;
    read_json::<Overrides>(&native.join("shortcuts.json"))?;
    read_json::<Session>(&native.join("session.json"))?;

    let native = native.canonicalize()?;
    clear_profile(legacy, &native, false)?;
    clear_partitions(legacy, &native, false)?;
    if let Some(cache) = cache {
        let profile = cache.join("Chess Desktop");
        if profile.try_exists()? && profile.canonicalize()? != legacy.canonicalize()? {
            clear_profile(&profile, &native, true)?;
            clear_partitions(&profile, &native, true)?;
            remove_empty(&profile)?;
        }
        // electron-builder stripped the slash from the scoped package name.
        let updater = cache.join("@chess-desktopdesktop-updater");
        if updater.try_exists()? {
            remove_tree(&updater, &native)?;
        }
    }
    // Keep the source until all removable data is gone so a locked cache can be retried.
    verify_source(legacy, &digest)?;
    fs::remove_file(legacy.join("state.json"))?;
    fs::write(marker, [])?;
    remove_empty(legacy)
}
