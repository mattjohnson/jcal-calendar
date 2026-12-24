#!/usr/bin/env bash
# One-time setup on a Raspberry Pi (Raspberry Pi OS Bookworm or newer, desktop edition).
# Run as the normal desktop user (not root):  ./deploy/install.sh
set -euo pipefail
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"

if [ "$(id -u)" -eq 0 ]; then echo "Run this as your normal user, not root (it uses sudo where needed)."; exit 1; fi

# 1. Node.js 22+
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "Installing Node.js 22 from NodeSource…"
  # Its signed package feed; the signing key must be the one checked here, so a tampered download stops instead of running
  KEY=$(mktemp)
  curl -fsSL -o "$KEY" https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key
  echo "b42e0321dabdc24e892115da705cf061167eac12a317f23d329862d0aa0a271d  $KEY" | sha256sum -c --quiet
  sudo install -m 644 "$KEY" /usr/share/keyrings/nodesource.asc; rm -f "$KEY"
  sudo tee /etc/apt/sources.list.d/nodesource.sources >/dev/null <<'EOF'
Types: deb
URIs: https://deb.nodesource.com/node_22.x
Suites: nodistro
Components: main
Signed-By: /usr/share/keyrings/nodesource.asc
EOF
  printf 'Package: nodejs\nPin: origin deb.nodesource.com\nPin-Priority: 600\n' | sudo tee /etc/apt/preferences.d/nodejs >/dev/null
  sudo apt-get update
  sudo apt-get install -y nodejs
fi

# Current Raspberry Pi OS desktop images don't include a browser
command -v chromium >/dev/null || command -v chromium-browser >/dev/null || { sudo apt-get update; sudo apt-get install -y chromium; }

# 2. Config file
[ -f "$APP_DIR/.env" ] || { install -m 600 "$APP_DIR/.env.example" "$APP_DIR/.env"; echo "Created .env — add your Google client ID/secret to it."; }

# 3. Server as a service (starts on boot, restarts on crash)
mkdir -p -m 700 "$APP_DIR/data"
sed -e "s|__USER__|$USER|" -e "s|__DIR__|$APP_DIR|g" -e "s|__NODE__|$(command -v node)|" \
  "$APP_DIR/deploy/jcal.service" | sudo tee /etc/systemd/system/jcal.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now jcal
sudo systemctl restart jcal # on a re-run, pick up a changed service file

# First boot turns this on, but NetworkManager runs the network here, so it only times out and delays every boot by 2 minutes
if systemctl is-enabled -q NetworkManager; then sudo systemctl disable systemd-networkd-wait-online.service 2>/dev/null || true; fi

# 4. Kiosk browser on login (labwc is the default compositor on current Raspberry Pi OS; wayfire on older Bookworm),
#    with color emoji for the holiday stickers and emoji in event titles
sudo apt-get install -y --no-install-recommends fonts-noto-color-emoji
chmod +x "$APP_DIR/deploy/"*.sh
mkdir -p "$HOME/.config/labwc"
grep -qs "deploy/kiosk.sh" "$HOME/.config/labwc/autostart" || echo "$APP_DIR/deploy/kiosk.sh &" >> "$HOME/.config/labwc/autostart"
if [ -f "$HOME/.config/wayfire.ini" ] && ! grep -q "deploy/kiosk.sh" "$HOME/.config/wayfire.ini"; then
  printf '\n[autostart]\njcal = %s/deploy/kiosk.sh\n' "$APP_DIR" >> "$HOME/.config/wayfire.ini"
fi
# Log in to a session with only the kiosk (deploy/labwc) instead of the whole desktop. The lines above still serve the desktop.
if grep -qs '^autologin-session=.*labwc' /etc/lightdm/lightdm.conf; then
  printf '[Desktop Entry]\nType=Application\nName=jcal\nExec=labwc -C %s/deploy/labwc\n' "$APP_DIR" | sudo tee /usr/share/wayland-sessions/jcal.desktop >/dev/null
  sudo sed -i 's/^autologin-session=.*/autologin-session=jcal/' /etc/lightdm/lightdm.conf
fi
# Cards made before 2026-12-24 forced a picture on the first HDMI port, so a monitor on the second was only a side screen
sudo sed -i 's/ video=HDMI-A-1:1920x1080@60D//' /boot/firmware/cmdline.txt 2>/dev/null || true
# The app drawer: Raspberry Pi's Chromium loads every extension linked here.
sudo mkdir -p /usr/share/chromium/extensions
sudo ln -sfn "$APP_DIR/deploy/drawer" /usr/share/chromium/extensions/jcal-drawer

# Settings → Bluetooth, and sound through Bluetooth speakers (already there on Raspberry Pi OS desktop)
sudo apt-get install -y --no-install-recommends bluez rfkill libspa-0.2-bluetooth
# Sound goes to the monitor: HDMI and the headphone jack tie at 1000, and the jack can win. Bluetooth speakers (1010) still beat both.
mkdir -p "$HOME/.config/wireplumber/wireplumber.conf.d"
cat > "$HOME/.config/wireplumber/wireplumber.conf.d/50-jcal-hdmi.conf" <<'EOF'
monitor.alsa.rules = [
  { matches = [ { node.name = "~alsa_output.*hdmi.*" } ], actions = { update-props = { priority.session = 1005, priority.driver = 1005 } } }
]
EOF

# 5. Keep the screen on (the app does its own night dimming)
if command -v raspi-config >/dev/null; then sudo raspi-config nonint do_blanking 1 || true; fi
# Nothing here uses NFS, but Raspberry Pi OS leaves rpcbind listening on every interface (port 111)
sudo systemctl disable --now rpcbind.service rpcbind.socket 2>/dev/null || true

# 6. OS updates: everything apt knows about (Raspberry Pi OS, Chromium, Node…) installs itself daily.
#    The Pi reboots at 4:00 when an update needs it, and every Sunday so Chromium runs its updated version.
sudo apt-get install -y --no-install-recommends unattended-upgrades cron
sudo tee /etc/apt/apt.conf.d/52jcal >/dev/null <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Origins-Pattern { "origin=*"; };
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF
echo '0 4 * * 0 root /sbin/reboot' | sudo tee /etc/cron.d/jcal-weekly-reboot >/dev/null

# 7. Let Settings → Wi-Fi join networks. The server is a service, outside the desktop session NetworkManager trusts.
if [ -d /etc/polkit-1/rules.d ]; then
  sudo tee /etc/polkit-1/rules.d/50-jcal-wifi.rules >/dev/null <<EOF
polkit.addRule(function (action, subject) {
  if (action.id.indexOf("org.freedesktop.NetworkManager.") === 0 && subject.user === "$USER") return polkit.Result.YES;
});
EOF
fi

echo
echo "Time zone: $(timedatectl show -p Timezone --value 2>/dev/null). To change it, for example: sudo timedatectl set-timezone America/New_York"
echo "Done. Next: edit $APP_DIR/.env with your Google credentials, run 'sudo systemctl restart jcal', then reboot."
