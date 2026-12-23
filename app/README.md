# jcal (Flutter)

The kitchen calendar as a native Flutter app, no server: it reads and writes the same files as the web
version (`$JCAL_HOME/.env`, `data/accounts.json`, `data/settings.json`, `data/photo-cache/`).
Design notes and the feature checklist are in [`docs/flutter-port.html`](../docs/flutter-port.html).

Pinned to Flutter 3.47.x, the newest release flutterpi_tool supports.

```sh
flutter test                                   # logic + every screen rendered offscreen (fails on overflow)
flutter test test/screens_test.dart --dart-define=SHOTS=/tmp/shots   # ...and save a PNG of each screen
flutter run -d macos --dart-define=JCAL_HOME=$HOME/jcal-dev           # empty folder = sample events
```

On a Linux desktop (Debian/Ubuntu), build in place; the app uses `~/jcal`:

```sh
sudo apt install git clang cmake ninja-build pkg-config libgtk-3-dev liblzma-dev build-essential
flutter build linux --release && build/linux/x64/release/bundle/jcal
```

`JCAL_HOME` comes from `--dart-define`, else the environment, else `~/jcal`.
