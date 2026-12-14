# Privacy

Chess Desktop loads Chess.com and Lichess in separate browser sessions. Each site's privacy policy applies when you use it.

## Review on Lichess

Choosing **Review on Lichess** or the **Lichess** button in Chess.com game history sends that game to Lichess for public import. The game record includes the moves, both players’ names and ratings, and the result. Hiding names or ratings on screen does not remove them from the game record.

Chess Desktop requests computer analysis when available. You can hide both buttons in **Settings → Integrations → Review on Lichess**.

## Discord Rich Presence

Discord Rich Presence is off by default. If you enable it in **Settings → Integrations**, Chess Desktop sends the active site's name, your activity (such as playing a game or solving puzzles), and a start time to the Discord desktop app. Discord can show this information on your profile according to your activity sharing settings.

Chess Desktop does not send Discord your chess username, opponent, moves, or game link.

## Anonymous crash reports

Anonymous crash reporting is enabled by default. You can turn it off during the introduction or later under **Settings → Privacy**.

When enabled, Chess Desktop sends a report to Sentry when the app crashes. Reports may include the following information.

- The Chess Desktop, Rust and operating-system versions, and the device architecture
- The crash message and stack trace. Chess Desktop removes your home folder path and replaces web addresses in error messages with their origin, such as `https://www.chess.com`.

Crash reports exclude chess account identities, games, full page addresses, the computer name, interaction history, screenshots, logs, network requests, crash dumps, usage analytics, and session replays. Chess Desktop does not report errors inside the Chess.com and Lichess pages.

When reporting is disabled, no crash reports are sent.

The project DSN is public by design.

For questions, write to [contact@chessdesktop.app](mailto:contact@chessdesktop.app).
