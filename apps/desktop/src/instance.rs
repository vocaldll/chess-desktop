use std::{
    fs::{DirBuilder, File, TryLockError},
    path::Path,
    time::SystemTime,
};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};

pub struct Instance {
    _lock: File,
    _watcher: Option<RecommendedWatcher>,
    pub activations: async_channel::Receiver<()>,
}

impl Instance {
    pub fn acquire(dir: &Path) -> anyhow::Result<Option<Self>> {
        let mut directory = DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            directory.mode(0o700);
        }
        directory.recursive(true).create(dir)?;
        let path = dir.join("instance.lock");
        let lock = File::options()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&path)?;
        match lock.try_lock() {
            Ok(()) => {}
            Err(TryLockError::WouldBlock) => {
                // Changing the timestamp wakes the owner without polling or opening a socket.
                lock.set_modified(SystemTime::now())?;
                return Ok(None);
            }
            Err(TryLockError::Error(error)) => return Err(error.into()),
        }
        let (sender, activations) = async_channel::bounded(1);
        let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
            if event.is_ok_and(|event| event.kind.is_modify()) {
                let _ = sender.try_send(());
            }
        })
        .and_then(|mut watcher| {
            watcher.watch(&path, RecursiveMode::NonRecursive)?;
            Ok(watcher)
        });
        if let Err(error) = &watcher {
            eprintln!("Could not watch for additional launches: {error}");
        }
        Ok(Some(Self {
            _lock: lock,
            _watcher: watcher.ok(),
            activations,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn another_launch_cannot_use_the_profile_until_the_owner_exits() {
        let dir = std::env::temp_dir().join(format!("chess-desktop-{}", uuid::Uuid::new_v4()));
        let owner = Instance::acquire(&dir).unwrap().unwrap();
        assert!(Instance::acquire(&dir).unwrap().is_none());
        drop(owner);
        assert!(Instance::acquire(&dir).unwrap().is_some());
        std::fs::remove_file(dir.join("instance.lock")).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
