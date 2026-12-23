#!/bin/bash
# First boot of a card made by make-card.sh, run as root from the boot partition by jcal-setup.service.
# It retries every 20 s until it finishes (no network yet, a power cut), then reboots into the calendar and
# deletes the payload, which holds the Google secrets, from the boot partition. Log: journalctl -u jcal-setup
set -euxo pipefail
U=__USER__; APP=/home/$U/jcal; SRC=/boot/firmware/jcal
as() { runuser -u $U -- env HOME=/home/$U USER=$U LOGNAME=$U DEBIAN_FRONTEND=noninteractive "$@"; }

curl -fsS --max-time 20 -o /dev/null https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key # not online (or clock not set) yet: fail and retry
dpkg --configure -a # in case the power was cut mid-install

[ -f $APP/package.json ] || { rm -rf $APP; as git clone -q -b main $SRC/jcal.bundle $APP; }
as git -C $APP remote set-url origin __ORIGIN__
[ ! -f $SRC/env ] || install -o $U -g $U -m 600 $SRC/env $APP/.env
install -o $U -g $U -m 700 -d $APP/data
for f in $SRC/data/*; do [ ! -f "$f" ] || install -o $U -g $U -m 600 "$f" $APP/data/; done

(cd $APP && as ./deploy/install.sh)
systemctl restart jcal
for _ in $(seq 30); do curl -sf http://localhost:8080/api/status >/dev/null && break; sleep 2; done
curl -sf http://localhost:8080/api/status >/dev/null

# VNC, to see the screen from afar. Its login needs an account password and $U has none (SSH keys only), so it
# listens on the Pi alone with no password: reach it through SSH, ssh -L 5900:localhost:5900 $U@<pi>.
# It costs CPU while a viewer is connected; sudo systemctl stop wayvnc before measuring.
sed -i -e 's/^address=.*/address=127.0.0.1/' -e 's/^enable_auth=.*/enable_auth=false/' /etc/wayvnc/config
systemctl enable wayvnc.service

systemctl disable jcal-setup.service
rm -rf $SRC
sync
systemctl reboot
