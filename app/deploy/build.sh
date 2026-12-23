#!/usr/bin/env bash
# Builds the Raspberry Pi 4 release bundle (app/build/flutter-pi/...). Run on the Pi or any arm64/x64 Linux.
# First run downloads the pinned Flutter SDK (~2 GB) and flutterpi_tool; later runs reuse them.
set -euo pipefail
FLUTTER_VERSION=3.47.9 FLUTTER_COMMIT=c197ca5199e9ee5661e865596c9c07294dfab51c # the newest flutterpi_tool (0.13.0) supports Flutter 3.47.x only
TOOL_VERSION=0.13.0
SDK="$HOME/.cache/jcal/flutter-$FLUTTER_VERSION"
cd "$(dirname "$0")/.."

if [ ! -x "$SDK/bin/flutter" ]; then
  git clone --quiet --depth 1 -b "$FLUTTER_VERSION" https://github.com/flutter/flutter "$SDK"
  # A tag can be moved to other code
  [ "$(git -C "$SDK" rev-parse HEAD)" = "$FLUTTER_COMMIT" ] || { rm -rf "$SDK"; echo "Flutter $FLUTTER_VERSION isn't the commit it was."; exit 1; }
  "$SDK/bin/flutter" --disable-analytics >/dev/null
  "$SDK/bin/flutter" config --no-enable-web --no-enable-android --no-enable-ios >/dev/null
fi
export PATH="$SDK/bin:$HOME/.pub-cache/bin:$PATH" # flutterpi_tool's launcher runs on this SDK's dart
flutter pub global list | grep -qx "flutterpi_tool $TOOL_VERSION" || flutter pub global activate flutterpi_tool "$TOOL_VERSION" >/dev/null

if [ "${1:-}" = "--test" ]; then flutter test; fi
flutterpi_tool build --arch=arm64 --cpu=pi4 --release
