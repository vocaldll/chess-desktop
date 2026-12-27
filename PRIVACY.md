# Privacy

Chess Desktop loads Chess.com and Lichess in isolated embedded browser sessions. Their own
privacy policies apply when you use those services.

Chess Desktop sends both sites the [Global Privacy Control](https://globalprivacycontrol.org) signal, which asks them not to sell or share your personal data.

## Accounts

You can add several accounts for each site. Each one has its own cookies, sign-in, and site data, and only one account per site is open at a time. The labels you give them are saved on your device and never sent anywhere. Removing an account, or clearing a site's data in **Settings → Privacy**, deletes that site data from the app, and any files left behind are deleted the next time the app starts.

This keeps accounts apart inside the app, but Chess.com and Lichess can still see that they use the same internet connection and device. Your settings, including Discord Rich Presence, apply to every account.

## Updates

Chess Desktop contacts GitHub shortly after it starts and about once an hour while it is open to check for new versions. It also downloads updates from GitHub, and loads the release notes for **What's New** after an update. As with any download, GitHub can see your IP address. Your chess accounts and games are never included.

## Review on Lichess

Choosing **Review on Lichess** or the **Lichess** button in Chess.com game history sends that game to Lichess for public import. The game record includes the moves, both players’ names and ratings, and the result. Hiding names or ratings on screen does not remove them from the game record.

The import is sent without your Lichess account, so the game page does not name you as the person who imported it. The game is also not listed among your imported games, and you cannot delete it from Lichess. If the same game was imported before, Lichess opens that import, which may name the account that made it.

If you are signed in to Lichess, Chess Desktop then requests computer analysis with your account. Lichess can see which account asked, but does not show it on the game page. While you have a game open, Lichess may show your username to others viewing the same game.

You can hide both buttons in **Settings → Sites → Review on Lichess**. Disabling either site in **Settings → Sites** also turns off this integration until you enable both sites again.

## Discord Rich Presence

Discord Rich Presence is off by default. If you enable it in **Settings → Integrations**, Chess Desktop sends the active site's name, your activity (such as playing a game or solving puzzles), the mode and time control of your current game, and a start time to the Discord desktop app. You can turn off the game mode and the timer separately, or turn off **Activity** to share only the site and the timer. Discord can show this information on your profile according to your activity sharing settings.

Your rating in games and puzzles, your opponent's username, and your opponent's rating are each off by default and are sent only if you turn them on. While **Hide opponent** or **Hide ratings** is on, the details it hides are not sent to Discord either.

Chess Desktop does not send Discord your chess username, moves, or game link.

## Anonymous crash reports

Anonymous crash reporting is enabled by default and can be changed during the introduction or
later under **Settings → Privacy**.

When enabled, Chess Desktop sends technical error reports to Sentry. Reports may include:

- The Chess Desktop, Electron, Chromium, Node, and operating-system versions
- The process type, application architecture and memory use, and a JavaScript stack trace
- Technical exception messages with web and local file locations redacted

Chess Desktop does not include chess account identities, games, page addresses, interaction
history, screenshots, console logs, network requests, native crash minidumps, usage analytics, or
session replays. Sentry is not initialized in the Chess.com or Lichess guest pages.

When reporting is disabled, JavaScript error reports are not sent.

The project DSN is public by design. Credentials used to upload source maps are kept out of the
application and are only provided to the release build through repository secrets.

For questions, write to [contact@chessdesktop.app](mailto:contact@chessdesktop.app).
