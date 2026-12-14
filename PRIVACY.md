# Privacy

Chess Desktop loads Chess.com and Lichess in isolated embedded browser sessions. Their own
privacy policies apply when you use those services.

## Anonymous crash reports

Anonymous crash reporting is enabled by default and can be changed during the introduction or
later under **Settings → Privacy**.

When enabled, Chess Desktop sends a report to Sentry when the app crashes. Reports may include:

- The Chess Desktop, Rust and operating-system versions, and the device architecture
- The crash message and stack trace, with web addresses and your home folder path redacted

Chess Desktop does not include chess account identities, games, page addresses, the computer
name, interaction history, screenshots, logs, network requests, crash dumps, usage analytics, or
session replays. Errors inside the Chess.com and Lichess pages are not reported.

When reporting is disabled, no crash reports are sent.

The project DSN is public by design.

For questions, write to [contact@chessdesktop.app](mailto:contact@chessdesktop.app).
