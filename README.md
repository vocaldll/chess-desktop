<div align="center">

<img src="apps/web/static/android-chrome-192x192.png" width="90" alt="" />

# Chess Desktop

**Play on Chess.com and Lichess in one desktop app.**

Free and open source for Windows and Linux. Written in Rust with [GPUI](https://www.gpui.rs/).

<br />

[![Download for Windows](https://img.shields.io/badge/Windows-x64_%2B_ARM64_%C2%B7_Installer-0078d4?style=for-the-badge&labelColor=151515&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbD0iI2ZmZmZmZiIgZD0iTTAgMy40NSA5Ljc1IDIuMXY5LjQ1SDB6bTEwLjk1LTEuNUwyNCAwdjExLjU1SDEwLjk1ek0wIDEyLjZoOS43NXY5LjQ1TDAgMjAuN3ptMTAuOTUgMEgyNFYyNGwtMTMuMDUtMS44eiIvPjwvc3ZnPg==)](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-Setup.exe)
[![Download Linux x64](https://img.shields.io/badge/Linux-x64_%C2%B7_AppImage-FCC624?style=for-the-badge&labelColor=151515&logo=linux&logoColor=white)](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-x86_64.AppImage)
[![Download Linux ARM64](https://img.shields.io/badge/Linux-ARM64_%C2%B7_AppImage-FCC624?style=for-the-badge&labelColor=151515&logo=linux&logoColor=white)](https://github.com/vocaldll/chess-desktop/releases/latest/download/Chess-Desktop-arm64.AppImage)

[All releases](https://github.com/vocaldll/chess-desktop/releases) · [Website](https://chessdesktop.app)

<br />

<img src="docs/showcase.png" alt="Two Chess Desktop windows, one on Chess.com and one on Lichess" />

</div>

## What it does

- **Switch between Chess.com and Lichess** from the title bar and stay signed in to both.
- **Review on Lichess** with one click from a finished Chess.com game or your game history. This imports the game publicly, including player names and ratings, and requests computer analysis when available.
- **Hide distractions** by turning off chat, hiding both players’ ratings, or hiding your opponent’s name and avatar.
- **Number your arrows** in the order you draw them on the board.
- **Customize keyboard shortcuts** and use your mouse’s back and forward buttons to navigate.
- **Adjust the volume** for Chess Desktop independently of your other apps.
- **Keep the window on top** while you play. Chess Desktop also keeps your computer awake during games.
- **Get desktop notifications** from either site.
- **Share your activity on Discord** with optional Rich Presence.
- **Download updates automatically** or check for new versions manually in Settings.

## Installing

**Windows** · Run the installer for x64 or ARM64. Setup installs Microsoft Edge WebView2 if needed. Windows SmartScreen may show a warning because the installer is unsigned.

**Linux** · Download the AppImage for x64 or ARM64, allow it to run as a program in the file’s properties, then double-click it. The AppImage includes WebKitGTK 4.1 and requires X11 or XWayland.

> [!NOTE]
> **Upgrading from 0.x?** Version 1.0 imports compatible preferences, custom shortcuts and window placement. Existing native settings take priority. After verifying the import, the app removes the old Electron settings, browsing data and caches. You’ll need to sign in again.

## Questions or problems

Found a bug or want something added? [Open an issue](https://github.com/vocaldll/chess-desktop/issues) or write to [contact@chessdesktop.app](mailto:contact@chessdesktop.app).

You can turn off anonymous crash reporting during setup or in **Settings → Privacy**. See the [privacy details](PRIVACY.md) for what Chess Desktop shares with Sentry, Lichess, and Discord.

---

<sub>Not affiliated with Chess.com or Lichess. All trademarks belong to their owners. Released under the [MIT License](LICENSE).</sub>
