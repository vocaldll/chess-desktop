# Chess Desktop native prototype

This is a standalone Rust application. The Electron app and release workflow are unchanged.

## Run

From the repository root, run `pnpm dev` or `pnpm dev:native` with Cargo on your PATH. Saving a file under `apps/native/src` or changing the Cargo manifest or lockfile triggers an incremental debug build. A successful build restarts the app. A failed build leaves the last working window open. Press Ctrl+C to stop the watcher.

Reloading restarts the process and loses the current page and any in-memory game state. Saved preferences and browser profiles survive. Avoid using the watcher during a live game.

Use stable Rust from this directory. Windows needs the MSVC C++ build tools, Windows SDK and Microsoft Edge WebView2 Runtime. Linux needs GTK 3, WebKitGTK 4.1 and ALSA development packages, GPUI's graphics and font dependencies, and an X11 or XWayland session. Only Windows x64 has been smoke-tested.

```sh
cargo run --release --locked
```

On first launch, choose Chess.com or Lichess and take a short tour. Try the site switcher without changing your choice. Volume and mute changes save immediately. Use Back and Next or the arrow keys to navigate. Skip tour or Escape opens the selected site and dismisses the tour for future launches.

In debug builds, open Settings and choose **Developer → Replay introduction** to try the tour again. Finishing or skipping returns to your current page. The site, volume and mute choices you try during replay are temporary.

Launching the app again brings the existing window forward. Click the pawn or knight to switch sites. The app remembers the selected site in `session.json` and opens its homepage on the next launch. On close, it also saves window size, position and maximized state. If the previous monitor is unavailable, the window reopens on the primary display.

Enter a URL for the active site or a path such as `/play`. Click Home next to Reload or enter `/` to open the active site's homepage. Press Escape to cancel an edit. The gear opens Settings. Changes save immediately. Escape, the close button and a click outside the dialog return to the page.

The Settings header shows the installed version. The GitHub icon opens the repository in your browser. **Check for updates** compares the installed version with the latest stable GitHub release. If a newer version is available, click its version to open the release page and download it manually.

On Chess.com, the Google, Facebook and Apple login buttons explain how to add a Chess.com password while keeping your existing sign-in method. The dialog links to [account settings](https://www.chess.com/settings/account) and the [official guide](https://support.chess.com/en/articles/15905869-i-signed-up-with-google-facebook-or-apple-how-do-i-log-in) in your default browser. Return to the app and use your Chess.com username and password, even if you chose Hide My Email with Apple.

At the top of Settings, drag the volume slider to adjust sound for both sites. Release to save the level. Click the speaker to mute or unmute without losing the saved level. Choosing a level above zero also unmutes. Adjusting the slider or unmuting previews the active site's default move sound. The tour uses the site you chose on the welcome screen. Both previews work offline and are independent of any custom sound theme on the site.

Always on top pins the window immediately and restores that choice on startup. On Windows and Linux, Hardware acceleration controls graphics acceleration in the two site webviews. It starts enabled. Restart the app after changing it. The GPUI interface keeps its own renderer.

Hide opponent masks the other player on the board and in game messages. If the app cannot identify your seat, it masks both players on the board. Hide ratings and Hide chat work independently. These are visual filters that depend on the sites’ markup. They do not change game records or prevent other players from seeing your details.

Number drawn arrows labels your right-click arrows on both sites in the order you drew them. Removing an arrow renumbers the rest. It is off by default.

Review on Lichess is enabled by default. Choose Review on Lichess beside Chess.com’s Game Review or Lichess in game history. Confirming imports the finished game publicly, including player names and ratings even when hidden, and requests computer analysis when available. Finish any active game on Lichess first because the import replaces the current Lichess page.

Use `Ctrl++` or `Ctrl+=` to zoom in and `Ctrl+-` to zoom out. At any zoom level other than 100%, the address bar shows a percentage. Click it or press `Ctrl+0` to reset. Chess.com and Lichess remember their zoom levels separately, starting from your previous shared zoom.

On Windows, when a page enters full screen, such as a video or a site's full screen button, the whole window goes full screen and returns when the page exits. `Esc` or `F11` also exits the page's full screen. If the window was already in full screen, it stays there.

Discord Rich Presence is off by default. Enable it in Settings to share the active site, activity and elapsed session time through the local Discord desktop client. The status includes the site logo and a link to Chess Desktop. Page URLs, game IDs and player names stay out of the status. Turning it off or quitting the app clears the activity.

## Implementation

[GPUI Kit](https://gpui-kit.com/docs/webview/) renders the black title bar, address input, window controls and modal. Its experimental webview component manages [Wry](https://docs.rs/wry/) child views, including resizing, focus and GTK event processing. Wry uses WebView2 on Windows and WebKitGTK on Linux. On Windows the child can cover GPUI overlays, so opening settings hides the child without navigating away. The page can continue running while hidden, including game clocks.

Each site has its own persistent browser profile under `chess-desktop` in the user's local data directory. On Windows this is `%LOCALAPPDATA%\chess-desktop`. The app does not import Electron cookies or settings. Each site loads on first use and stays resident until exit. The app allows HTTPS navigation to the selected domain and its subdomains. Popups, external navigation and permission requests are blocked, so third-party login flows may fail. Downloads, such as PGN exports, save to the Downloads folder without a prompt. A message names the saved file, or says the download failed, even when shortcut messages are off.

The app checks each loaded site's URL every three seconds and inspects board controls on game pages. It keeps the display awake while you play, including when you switch sites. On close, it checks both loaded sites and asks for confirmation if it detects an ongoing game. These protections work independently of Discord. Detection can be inaccurate when site markup changes. Use a disposable session for testing.

## Windows installer

`installer/installer.nsi` builds one NSIS installer for x64 and ARM64. It installs only the binary that matches the machine, per user, into `%LOCALAPPDATA%\Programs\chess-desktop` by default. It adds Start menu and desktop shortcuts and an entry in Installed apps. If the Microsoft Edge WebView2 Runtime is missing, it runs Microsoft's bootstrapper, which downloads the runtime.

The installer also removes the Electron version. It finds Electron's install through its registry entries and runs Electron's uninstaller silently, keeping Electron's app data. Existing desktop shortcuts and taskbar pins are pointed at the new executable. An all-users Electron install asks for administrator rights to remove.

Silent installs accept the flags electron-updater passes: `/S` installs without pages, `--updated` keeps the user's shortcut choices, and `--force-run` starts the app afterwards. The uninstaller asks whether to delete application data. Silently, it keeps the data unless `--delete-app-data` is passed.

To build, install NSIS 3, the `aarch64-pc-windows-msvc` Rust target and the Visual Studio component MSVC ARM64 build tools. Then run `pnpm package:native` from the repository root. The script builds release binaries for both targets, downloads the WebView2 bootstrapper once and checks its Microsoft signature. It writes `target/installer/Chess-Desktop-Setup.exe`. It uses `MAKENSIS` if set, then the default NSIS install folder, then `makensis` from your PATH.

The build embeds `resources/icon.ico` and the product name in the executable, so the window, taskbar, shortcuts and Task Manager show the Chess Desktop icon and name.

## Check a change

```sh
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

With the workspace JavaScript dependencies installed, run `node --test tests/*.test.mjs` from this directory to check the injected scripts against local page fixtures.

For a manual check, drag the window by empty title bar space. Use the mouse to click the address field, navigate to another page, exercise back and forward, switch sites twice and confirm the original page is intact. Click the gear, change zoom and visibility, dismiss the modal and restart to check persistence. On Windows, sending click messages directly to the window skips the native hit test and can mask broken controls. Test resizing, keyboard focus, sign-in and game chat on each platform.

At the minimum window width, enter an address from the other site. Check that the inline hint leaves the page in place and clears as you type. Click inside the website and confirm that the original URL returns and the caret disappears. Repeat with Escape.

For a memory comparison, use release builds, the same window size and matching signed-out pages. Allow both profiles to warm up. Sum private working set across each process tree, including webview processes. Measure a single site and both sites separately. The prototype retains inactive pages more aggressively than Electron, so a single homepage measurement cannot predict gameplay memory use.
