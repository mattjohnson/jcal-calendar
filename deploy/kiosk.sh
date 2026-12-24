#!/usr/bin/env bash
# Opens the calendar full-screen in Chromium once the server is up. Started by deploy/labwc/autostart, or the desktop's own autostart.
URL="${JCAL_URL:-http://localhost:8080}"
until curl -sf "$URL/api/status" >/dev/null; do sleep 2; done

BROWSER="$(command -v chromium || command -v chromium-browser)"
PROFILE="$HOME/.config/chromium"
# After a power cut Chromium shows a "restore pages?" bubble; mark the last exit as clean.
if [ -f "$PROFILE/Default/Preferences" ]; then
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' "$PROFILE/Default/Preferences"
fi
# Chromium keeps running an extension's cached background worker even after its file changes, so the app drawer
# (deploy/drawer) would never get updates. Clearing the cache costs nothing: sites rebuild their offline caches.
rm -rf "$PROFILE/Default/Service Worker"
# Netflix, Disney+ and the like need Widevine, Google's DRM module. Debian's Chromium never downloads it, and Raspberry
# Pi's does but can't use it until its second start, so fetch it before the first. If that fails, the next start retries.
# shortcut: pinned, and only Raspberry Pi's Chromium updates it; if Netflix rejects it on Debian, bump WV and delete the folder.
WV=4.10.3112.0 CDM="$PROFILE/WidevineCdm"
if [ "$(uname -m)" = aarch64 ] && [ ! -f "$CDM/latest-component-updated-widevine-cdm" ]; then
  CRX=$(mktemp)
  curl -sSfL --connect-timeout 5 --max-time 120 -o "$CRX" "https://dl.google.com/release2/chrome_component/acahc54oqallc53nnj2msku6d3da_$WV/oimompecagnajdejgnnjijobebaeigek_${WV}_linux_arm64_hb2er34y3mmnehk3ubgy64yql4.crx3" &&
    echo "7d50bcc57848437183ecf0f9f2673d20f918167bf832832af1a8d8d5cb21ed43  $CRX" | sha256sum -c --quiet &&
    mkdir -p "$CDM" && python3 -m zipfile -e "$CRX" "$CDM/$WV" &&
    printf '{"Path":"%s"}' "$CDM/$WV" > "$CDM/latest-component-updated-widevine-cdm"
  rm -f "$CRX"
fi

# --autoplay-policy: a kitchen timer still rings after the page has reloaded and nobody has touched it since.
exec "$BROWSER" --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --disable-session-crashed-bubble --disable-features=Translate,TouchpadOverscrollHistoryNavigation \
  --overscroll-history-navigation=0 --disable-pinch --password-store=basic \
  --autoplay-policy=no-user-gesture-required \
  --check-for-update-interval=31536000 "$URL"
