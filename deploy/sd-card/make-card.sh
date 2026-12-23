#!/usr/bin/env bash
# Makes a jcal SD card on a Mac: Raspberry Pi OS that installs jcal by itself on first boot, with this repo's
# Google connection (.env, data/), and your Wi-Fi. Run it from Terminal.app
# (an editor's terminal may not be allowed to write to disks):
#   deploy/sd-card/make-card.sh               asks a few questions, then erases the SD card and writes it
#   deploy/sd-card/make-card.sh --image-only  stops at a prepared .img (for deploy/sd-card/rehearse.sh)
# shortcut: Mac only (diskutil); port it if a card ever has to be made on Linux.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
# shortcut: pinned to the image this kit was tested with; to move to a newer one, change both lines and rehearse.
OS_URL=https://downloads.raspberrypi.com/raspios_arm64/images/raspios_arm64-2026-12-18/2026-12-18-raspios-trixie-arm64.img.xz
OS_SHA256=84011b74fbd93cafc8b50b96ff1b7ccf802700b18f29e1acd24e511911c21dbb # of the unpacked .img
TIMEZONE=America/New_York WIFI_COUNTRY=US
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/jcal"
OS_IMG="$CACHE/$(basename "$OS_URL" .xz)"
q() { node -p 'JSON.stringify(process.argv[1])' "$1"; } # a JSON string is also a valid YAML double-quoted string

# 1. Questions
U=$(id -un) KEY="$HOME/.ssh/id_ed25519.pub"
[ -f "$KEY" ] || { echo "No SSH key at $KEY. Make one with: ssh-keygen -t ed25519"; exit 1; }
read -rp "Name for the Pi on the network [jcal]: " HOST; HOST=${HOST:-jcal}
[[ $HOST =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]] || { echo "Use lowercase letters, digits and dashes."; exit 1; }
read -rp "Wi-Fi name (Enter for Ethernet only): " SSID
if [ -n "$SSID" ]; then
  read -rsp "Wi-Fi password: " PSK; echo
  [ ${#PSK} -ge 8 ] && [ ${#PSK} -le 63 ] || { echo "Wi-Fi passwords are 8 to 63 characters."; exit 1; }
fi

# 2. Raspberry Pi OS, downloaded once and checked
if [ ! -f "$OS_IMG" ]; then
  mkdir -p "$CACHE"
  echo "Downloading Raspberry Pi OS (1.2 GB)…"
  curl -fL --retry 5 --progress-bar "$OS_URL" | xz -d > "$OS_IMG.part"
  [ "$(shasum -a 256 "$OS_IMG.part" | cut -d' ' -f1)" = "$OS_SHA256" ] || { rm -f "$OS_IMG.part"; echo "The download doesn't match its checksum."; exit 1; }
  mv "$OS_IMG.part" "$OS_IMG"
fi

# 3. The card's contents: that image, plus a first-boot payload on its boot partition. Everything with secrets
#    in it (the payload, the prepared image) is deleted on the way out.
IMG="$CACHE/$HOST-card.img" WORK=$(mktemp -d) DEV=""
cleanup() { [ -z "$DEV" ] || diskutil quiet eject "$DEV" || true; rm -rf "$WORK"; [ "${KEEP:-}" = 1 ] || rm -f "$IMG"; }
trap cleanup EXIT
cp -c "$OS_IMG" "$IMG" 2>/dev/null || cp "$OS_IMG" "$IMG"
DEV=$(diskutil image attach --noMount "$IMG" | awk 'NR == 1 { print $1 }')
B="$WORK/boot"; mkdir "$B"; diskutil quiet mount -mountPoint "$B" "${DEV}s1"; touch "$B/.metadata_never_index"
P="$B/jcal"; mkdir -p "$P/data"

git -C "$REPO" fetch -q origin main # the card gets GitHub's main, not unfinished work
git init -q --bare "$WORK/git" && git -C "$REPO" push -q "$WORK/git" origin/main:refs/heads/main
git -C "$WORK/git" bundle create -q "$P/jcal.bundle" main
# git pull on the Pi uses the repo this card was made from
sed -e "s/__USER__/$U/g" -e "s|__ORIGIN__|$(git -C "$REPO" remote get-url origin)|" "$REPO/deploy/sd-card/setup.sh" > "$P/setup.sh"
# The Pi keeps the defaults for where the server listens (127.0.0.1:8080, which the kiosk and Google sign-in expect).
[ ! -f "$REPO/.env" ] || { grep -v -E '^(PORT|HOST|PUBLIC_URL)=' "$REPO/.env" || true; } > "$P/env"
for f in "$REPO"/data/*.json; do [ ! -f "$f" ] || cp "$f" "$P/data/"; done
[ -f "$REPO/.env" ] || echo "Note: no .env in $REPO, so the card won't be connected to Google. Run this from the checkout that has it."

cat > "$B/user-data" <<EOF
#cloud-config
hostname: $HOST
manage_etc_hosts: true
manage_resolv_conf: false
timezone: $TIMEZONE
locale: en_US.UTF-8
keyboard:
  model: pc105
  layout: us
user:
  name: $U
  shell: /bin/bash
  lock_passwd: true
  ssh_authorized_keys:
    - $(q "$(head -1 "$KEY")")
  sudo: "ALL=(ALL) NOPASSWD:ALL"
ssh_pwauth: false
write_files:
  - path: /etc/systemd/system/jcal-setup.service
    content: |
      [Unit]
      Description=jcal first-boot install
      Wants=network-online.target
      After=network-online.target
      ConditionPathExists=/boot/firmware/jcal/setup.sh
      StartLimitIntervalSec=0
      [Service]
      Type=oneshot
      ExecStart=/bin/bash /boot/firmware/jcal/setup.sh
      Restart=on-failure
      RestartSec=20
      [Install]
      WantedBy=multi-user.target
runcmd:
  - [ systemctl, enable, --now, ssh ]
  - [ systemctl, daemon-reload ]
  - [ systemctl, enable, --now, --no-block, jcal-setup.service ]
EOF
if [ -n "$SSID" ]; then
  cat > "$B/network-config" <<EOF
network:
  version: 2
  ethernets:
    eth0:
      dhcp4: true
      dhcp6: true
      optional: true
  wifis:
    wlan0:
      dhcp4: true
      regulatory-domain: "$WIFI_COUNTRY"
      access-points:
        $(q "$SSID"):
          password: $(q "$PSK")
      optional: true
EOF
fi
# Draw at full size with no monitor attached (the kitchen touchscreen is 1920x1080, so this stays after it's plugged in)
sed -i '' '1s/$/ video=HDMI-A-1:1920x1080@60D/' "$B/cmdline.txt"
find "$B" -name '._*' -delete # macOS's extended-attribute files
diskutil quiet eject "$DEV"; DEV=""

if [ "${1:-}" = --image-only ]; then
  KEEP=1; echo "Prepared $IMG. It holds your Google and Wi-Fi secrets: delete it when you're done."; exit 0
fi

# 4. Write the card
DISKS=($(diskutil list external physical | awk '/^\/dev\/disk/ { print $1 }'))
[ ${#DISKS[@]} -eq 1 ] || { echo "Plug in exactly one SD card (found ${#DISKS[@]} external disks). Nothing was written."; exit 1; }
D=${DISKS[0]#/dev/}
info() { diskutil info -plist "$D" | plutil -extract "$1" raw -; }
[ "$(info RemovableMedia)" = true ] && [ "$(info Internal)" = false ] || { echo "$D isn't a removable card. Nothing was written."; exit 1; }
echo "This erases $D: $(info MediaName), $(( $(info Size) / 1000000000 )) GB."
read -rp "Type yes to erase it: " OK; [ "$OK" = yes ] || { echo "Nothing was written."; exit 1; }
diskutil quiet unmountDisk force "$D"
sudo dd if="$IMG" of="/dev/r$D" bs=4m status=progress
sync
diskutil quiet unmountDisk force "$D" || true

echo "Reading the card back…"
# The system partition must match byte for byte (macOS mounts the boot partition and may write to it, so not that one)
read -r START SIZE < <(node -e 'const fs = require("fs"), b = Buffer.alloc(512); fs.readSync(fs.openSync(process.argv[1]), b, 0, 512, 0);
  console.log(b.readUInt32LE(462 + 8), b.readUInt32LE(462 + 12))' "$IMG")
BS=512 SKIP=$START COUNT=$SIZE
(( START % 2048 || SIZE % 2048 )) || BS=1m SKIP=$((START / 2048)) COUNT=$((SIZE / 2048)) # whole MiB: much faster
CARD=$(sudo dd if="/dev/r$D" bs=$BS skip=$SKIP count=$COUNT 2>/dev/null | shasum -a 256)
[ "$CARD" = "$(dd if="$IMG" bs=$BS skip=$SKIP count=$COUNT 2>/dev/null | shasum -a 256)" ] ||
  { echo "The card doesn't match what was written. Try again, or use another card."; exit 1; }
diskutil eject "$D" >/dev/null
echo "Done. Put the card in the Pi and power it on; it installs itself and restarts into the calendar."
echo "Then: ssh $U@$HOST.local (key only, no password)."
