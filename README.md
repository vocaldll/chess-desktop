<div align="center">

<img src="apps/web/static/android-chrome-192x192.png" width="72" alt="" />

# Chess Desktop

A free, open-source app for Chess.com and Lichess on Windows and Linux.

[Windows installer](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-Setup.exe) · [Linux x64](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-x86_64.AppImage) · [Linux ARM64](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-arm64.AppImage)

[Website](https://chessdesktop.app) · [All releases](https://github.com/vocaldll/chess-desktop/releases)

<img src="docs/showcase.png" alt="Chess.com and the Lichess analysis board open in Chess Desktop" />

</div>

## Playing and reviewing games

- Stay signed in to both sites and switch between them from the title bar.
- Hide chat, ratings or your opponent’s identity. Number the arrows you draw to keep track of a line.
- Adjust the volume, pin the window above other apps and customize keyboard shortcuts.
- Get desktop notifications and optionally share your activity through Discord Rich Presence.
- Choose **Review on Lichess** after a Chess.com game. The app asks before importing the game publicly, including player names and ratings. It requests computer analysis when available.

## Installation

**Windows** · Run the installer for x64 or ARM64. Setup installs Microsoft Edge WebView2 if needed. Windows SmartScreen may warn you because the installer is unsigned.

**Linux** · Download the AppImage for your processor. It uses WebKitGTK 4.1 and X11 or XWayland. Make the file executable in its properties or run the following in your download folder, substituting `arm64` for `x86_64` on ARM.

```sh
chmod +x Chess-Desktop-x86_64.AppImage
./Chess-Desktop-x86_64.AppImage
```

**Upgrading from 0.x** · Version 1.0 uses Rust and GPUI. Sign in again and set your preferences in the new app. If you normally use Google, Apple or Facebook for Chess.com, add a password in your Chess.com account settings first.

## Help and privacy

[Report an issue](https://github.com/vocaldll/chess-desktop/issues) or email [contact@chessdesktop.app](mailto:contact@chessdesktop.app).

You can turn off anonymous crash reporting during setup or under **Settings → Privacy**. See the [privacy details](PRIVACY.md) for what a report contains.

---

<sub>Independent of Chess.com and Lichess. All trademarks belong to their owners. Released under the [MIT License](LICENSE).</sub>
