use gpui_kit::{ActivityGuard, App};

#[cfg(windows)]
pub fn inhibit(_: &App) -> ActivityGuard {
    use windows::Win32::System::Power::{
        ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED, SetThreadExecutionState,
    };

    // Both calls run on the GPUI thread that owns the desktop.
    let previous = unsafe {
        SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED)
    };
    if previous.0 == 0 {
        eprintln!("Windows could not keep the display awake");
        return ActivityGuard::noop();
    }
    ActivityGuard::new(move || unsafe {
        SetThreadExecutionState(previous | ES_CONTINUOUS);
    })
}

#[cfg(target_os = "linux")]
pub fn inhibit(cx: &App) -> ActivityGuard {
    use ashpd::desktop::inhibit::{InhibitFlags, InhibitOptions, InhibitProxy};

    let (release, released) = async_channel::bounded::<()>(1);
    cx.background_executor()
        .spawn(async move {
            let hold = async {
                let proxy = InhibitProxy::new().await?;
                let request = proxy
                    .inhibit(
                        None,
                        InhibitFlags::Idle | InhibitFlags::Suspend,
                        InhibitOptions::default().set_reason("Chess game in progress"),
                    )
                    .await?;
                request.response()?;
                let _ = released.recv().await;
                request.close().await
            };
            if let Err(error) = hold.await {
                eprintln!("Could not keep the display awake: {error}");
            }
        })
        .detach();
    ActivityGuard::new(move || drop(release))
}

#[cfg(target_os = "macos")]
pub fn inhibit(_: &App) -> ActivityGuard {
    match std::process::Command::new("/usr/bin/caffeinate")
        .args(["-di", "-w", &std::process::id().to_string()])
        .spawn()
    {
        Ok(mut child) => ActivityGuard::new(move || {
            let _ = child.kill();
            let _ = child.wait();
        }),
        Err(error) => {
            eprintln!("Could not keep the display awake: {error}");
            ActivityGuard::noop()
        }
    }
}
