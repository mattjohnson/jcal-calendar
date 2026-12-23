#!/usr/bin/env bash
# Rehearses a card's first boot on this computer before you write it: boots a copy of an image from
# make-card.sh --image-only with systemd-nspawn in Docker, lets it install and restart, then checks the calendar
# answers. Needs Docker on an arm64 machine (Apple silicon), a few minutes and a few GB of free disk.
#   deploy/sd-card/rehearse.sh ~/.cache/jcal/jcal-card.img
# It can't check what needs the Pi itself: Wi-Fi, the screen and touch.
set -euo pipefail
[ -f "${1:-}" ] || { echo "Usage: $0 <image from make-card.sh --image-only>"; exit 1; }
W=$(mktemp -d)
trap 'docker rm -f jcal-rehearse >/dev/null 2>&1; rm -rf "$W"' EXIT
cp -c "$1" "$W/pi.img" 2>/dev/null || cp "$1" "$W/pi.img"

cat > "$W/boot.sh" <<'EOF'
set -eu
apt-get -qq update >/dev/null && apt-get -qq install -y systemd-container fdisk e2fsprogs parted curl >/dev/null 2>&1
I=/w/pi.img
start() { sfdisk -d $I | sed -nE "s|^$I$1 *: start= *([0-9]+).*|\1|p"; }
if [ "$PASS" = first ]; then # the Pi grows its system partition on first boot; do it here instead
  truncate -s +5G $I; parted -s $I resizepart 2 100% 2>/dev/null
  L=$(losetup -f --show -o $(( $(start 2) * 512 )) $I); e2fsck -fy $L >/dev/null 2>&1 || true; resize2fs $L >/dev/null 2>&1; losetup -d $L
fi
mkdir -p /r; mount -o loop,offset=$(( $(start 2) * 512 )) $I /r
mount -o loop,offset=$(( $(start 1) * 512 )),sizelimit=$((512 * 1024 * 1024)) $I /r/boot/firmware
[ "$PASS" = second ] || echo > /r/etc/fstab # the partitions are already mounted here
run() { systemd-nspawn -D /r -b --register=no --keep-unit --resolv-conf=replace-host --timezone=off --console=pipe \
  --bind=/dev/net/tun --capability=all --machine=pi >/w/$PASS.log 2>&1; }
if [ "$PASS" = first ]; then
  timeout 1200 bash -c "$(declare -f run); PASS=$PASS run" || [ $? = 133 ] # 133: it asked to reboot, i.e. setup finished
  [ ! -e /r/boot/firmware/jcal ] || { echo "First boot didn't finish: the payload is still on the boot partition"; exit 1; }
  echo "First boot: installed, cleaned up the boot partition and asked to restart"
else
  run & for _ in $(seq 60); do curl -sf localhost:8080/api/status && break; sleep 3; done
  echo; [ -n "$(curl -sf localhost:8080/api/status)" ] || { echo "Second boot: the calendar didn't answer"; exit 1; }
  echo "Second boot: the calendar answers"
  UNITS='jcal wayvnc'
  for u in $UNITS; do [ -L /r/etc/systemd/system/multi-user.target.wants/$u.service ] && echo "  $u: enabled" || echo "  $u: NOT enabled"; done
  echo "  cloud-init errors: $(tr -d '\n ' < /r/var/lib/cloud/data/result.json | grep -o '"errors":\[[^]]*\]')"
fi
EOF
for pass in first second; do
  docker run --rm --name jcal-rehearse --privileged --cgroupns=private -e PASS=$pass -v "$W:/w" debian:trixie bash /w/boot.sh
done
