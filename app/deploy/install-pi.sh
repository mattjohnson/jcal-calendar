#!/usr/bin/env bash
# Switches a Pi set up by deploy/install.sh (the web version) to the Flutter app. Same .env and data/.
# Run as your normal user from the repo:  ./app/deploy/install-pi.sh   (about 15 minutes the first time)
set -euo pipefail
DIR="$(cd "$(dirname "$0")/../.." && pwd)"
FLUTTER_PI=edda7f9a216a2fd60586ef350aac84ebaa847bb0 # flutter-pi master on 2026-12-20; it has no releases
BUNDLE=build/flutter-pi/pi4-64
[ "$(id -u)" -ne 0 ] || { echo "Run this as your normal user (it uses sudo where needed)."; exit 1; }

# 1. flutter-pi: runs a Flutter app straight on the screen through DRM/KMS, no desktop. Built from source, because
#    the copy flutterpi_tool bundles is older and lacks --pixel-ratio (without it the UI scales with the screen's size).
# Fallback fonts for what Outfit lacks, like emoji in event titles (the engine scans the system font folders).
sudo apt-get install -y --no-install-recommends git cmake build-essential pkg-config fonts-dejavu-core fonts-noto-color-emoji \
  libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev libdrm-dev libgbm-dev libsystemd-dev libinput-dev libudev-dev \
  libxkbcommon-dev curl unzip xz-utils
src=$(mktemp -d)
git clone --quiet --recursive https://github.com/ardera/flutter-pi "$src"
git -C "$src" checkout --quiet "$FLUTTER_PI"
git -C "$src" submodule update --quiet --init --recursive
cmake -S "$src" -B "$src/build" -DCMAKE_BUILD_TYPE=Release >/dev/null
make -C "$src/build" -j"$(nproc)" >/dev/null
sudo make -C "$src/build" install >/dev/null
rm -rf "$src"

# 2. The app (downloads the pinned Flutter SDK into ~/.cache/jcal the first time)
"$DIR/app/deploy/build.sh"

# 3. Start it on boot instead of the desktop + browser (flutter-pi needs the screen to itself)
sed -e "s|__USER__|$USER|" -e "s|__DIR__|$DIR|g" -e "s|__BUNDLE__|$BUNDLE|" "$DIR/app/deploy/jcal-flutter.service" |
  sudo tee /etc/systemd/system/jcal-flutter.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl disable jcal 2>/dev/null || true # the web server isn't needed
sudo systemctl enable jcal-flutter
sudo systemctl set-default multi-user.target

echo "Done. Start it with: sudo reboot"
echo "Back to the web version: sudo systemctl disable jcal-flutter && sudo systemctl set-default graphical.target && ./deploy/install.sh && sudo reboot"
