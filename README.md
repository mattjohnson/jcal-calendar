# jcal — family wall calendar for Raspberry Pi

A touch-first kitchen calendar that runs in Chromium on a Raspberry Pi with a touchscreen. It shows
one or more Google Calendars, a Google Drive photo folder, the weather, and seasonal, holiday-aware
backgrounds, behind frosted-glass panels you can adjust.

A native version with no server and no browser, written in Flutter, is in [`app/`](app/README.md).
It's experimental and has fewer features ([what's missing](docs/flutter-port.html)). Install one or
the other on a Pi, not both. The web version is everything outside `app/`.

[![A tour of jcal: the calendar, photos, Draw and the Arcade](docs/demo.webp)](https://mattjohnson.github.io/jcal-calendar/demo.mp4)

**[▶ Watch the demo](https://mattjohnson.github.io/jcal-calendar/demo.mp4)** (80 seconds, with music)

![Week view](docs/screenshots/week.jpg)

| Month | Event details | Add an event |
|---|---|---|
| ![](docs/screenshots/month.jpg) | ![](docs/screenshots/event.jpg) | ![](docs/screenshots/add-event.jpg) |

| Photo frame / screensaver | Layout settings | Portrait monitor |
|---|---|---|
| ![](docs/screenshots/photo-frame.jpg) | ![](docs/screenshots/settings.jpg) | ![](docs/screenshots/portrait.jpg) |

## Features

- **Google Calendar:** connect one or more Google accounts. Every calendar the account sees (your own,
  a shared "Family" calendar everyone adds to, Sports, Health…) can be shown or hidden: tap
  **Calendars** at the top of the screen to turn them on or off and pick colors. The calendars that are
  showing appear as small chips on one line. The choice is saved on the Pi.
- **Week, month and agenda views.** The week rolls forward from today by default, so the screen never
  shows mostly past days. Swipe left or right to change weeks.
- **Manage events by touch:** tap an event for details (location, notes, attendees, repeat), then
  **edit** or **delete** it. Adding and editing use the same big-button form: a mini calendar, separate
  hour and minute arrows with an AM/PM toggle, duration chips, notes, and a built-in on-screen keyboard.
  Editing leaves an event's existing Google notes untouched unless you change them. With an optional Google
  Maps key, the location field suggests addresses as you type. Editing one day of a repeating event
  changes only that day.
- **What's new:** when someone else adds an event to a family calendar from their
  phone, a bell next to Settings shows how many are new, like a badge on an iPhone. Tap it to see what was
  added, by whom and when, then **Clear**. The Pi checks every 15 minutes ([how](docs/notifications.html)).
- **Family photos:** paste a shared Google Drive folder link. New photos appear within about 15
  minutes. iPhone HEIC photos work, and photos are cached on the Pi, so outages don't blank the slideshow.
  Pictures in a subfolder named `collages` show only full screen (photo frame), not in the small photo widget.
- **Weather** for Columbus, OH out of the box (change the town in Settings → Weather). Tap it for the next 12 hours, 7 days, wind and sunrise.
- **Kitchen timer:** tap 5, 10 or 20 minutes, or **Timer** for any other time. Several can run at once. When one
  is done, a chime and a big **Stop** button come up, in the Arcade too (but not in other apps, like Netflix).
- **Scores:** Ohio State football and men's basketball, the Browns, the Cavaliers and the Guardians: the game on now or the last result, with
  its date, and the next game when there's room (up to three teams, or the full-width widget: in Settings → Layout, move
  it away from the timer). A team that hasn't played in 7 days is left off. Tap for every team's next game. The teams are listed in `server/scores.js`.
- **Draw:** its own app in the app drawer. Markers, pencil, crayon, sketch, finger paint, watercolor and spray paint, with undo. Save
  pictures to the gallery, then add one to the family photos (the photo widget and the photo frame) or make it the calendar's background.
- **Arcade:** 39 touch games for one to four players, with high scores. Players make their own face (skin, hair, eyes, clothes) or pick an emoji. With a PIN set, 🔒 locks it and the video apps, and unlocking can come with a time limit.
- **Backgrounds:** seasonal and holiday photos (Christmas, Easter, Thanksgiving, Halloween, and the
  four seasons), drawn from Wikimedia Commons *featured pictures*
  with automatic credit. You can also use family photos, plain colors (the season's, or two you pick on a color wheel), or your own image URL.
- **Look and layout:** frosted-glass panels with adjustable tint and frost, background dimming, an optional slow background zoom, text size, and a 12/24-hour clock.
  Layouts: widgets left, widgets right, calendar only, or a full-screen photo frame. Reorder or toggle
  the widgets (clock, weather, photos, up next, timer, scores) and adjust the column width. Tap the photo for a full-screen slideshow.
- **Kitchen-friendly:** the screen dims at night (a tap wakes it), switches to an optional photo-frame
  screensaver when idle, goes back to this week 10 minutes after someone browses away, keeps showing saved
  events when the Wi-Fi drops, shows when it last updated, and reloads itself daily.
- **Bluetooth:** pair a keyboard, mouse, speaker or game controller in Settings → Bluetooth. Paired devices reconnect by themselves.
- **Small footprint:** zero npm dependencies and no build step. It's Node 22+ and plain browser
  JavaScript.

## Try it on any computer (2 minutes)

```bash
git clone https://github.com/mattjohnson/jcal-calendar.git jcal && cd jcal
npm start            # no npm install needed — there are no dependencies
```

Then open http://localhost:8080 in a browser. You need [Node.js](https://nodejs.org/) 22.9 or newer (`node -v` shows yours).

Until Google is connected, the app shows sample events (demo mode), so you can try every screen.
Use `PORT=9000 npm start` if 8080 is taken.

## Google setup (one time, ~15 minutes)

The app talks to Google with your own OAuth client, so no third party ever sees your family's data.

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. "Family Calendar").
2. **APIs & Services → Library:** enable the **Google Calendar API** and the **Google Drive API**.
3. **Google Auth Platform → Branding / Audience** (formerly "OAuth consent screen"):
   - User type **External**. Fill in the app name and your email.
   - **Audience → Publish app** (set it to *In production*). ⚠️ If you leave it in *Testing*, Google
     expires the sign-in after **7 days** and the calendar stops updating. You do **not** need Google's
     verification for personal use. You'll see an "unverified app" warning when signing in. Click
     *Advanced → Go to Family Calendar*: it's your own app.
4. **Clients → Create client:** type **Web application**. Under *Authorized redirect URIs*, add
   `http://localhost:8080/auth/google/callback`.
5. Copy the client ID and secret into `.env` (copy it from `.env.example`):
   ```
   GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```
6. Restart the app. On the Pi's touchscreen, open **Settings → Calendars → Connect a Google account**
   and sign in with the wall account (below). Or connect it from another computer, with no Google
   sign-in on the Pi at all (see *Connecting Google from another computer*).

**Use a separate Google account for the wall** (a new Gmail address made just for this), not your own:

- The kitchen browser stays signed in to whatever account you connect. From Google's sign-in page, a
  visitor can tap through to that account's Gmail.
- The app can read everything in the connected account's Drive. With a wall account, that's just the
  photo folder.
- If the screen is in someone else's home, you know the password, so you can reconnect it remotely.

Share your calendars (**Make changes to events**) and the photo folder with the wall account. Then, signed in as the wall account, open each sharing email and click **Add this calendar**.

On each account that shares a calendar, set **Google Calendar → Settings → Event settings → Add invitations to my calendar** to
**Only if the sender is known**. Otherwise anyone can put a scam "event" on the kitchen wall just by
sending an invitation.

The app asks for these permissions: read your calendar list, read and write events (so events can be
added and deleted from the wall), and read Drive files (for the photo folder).

### The shared family calendar

In Google Calendar (on a computer), click **Other calendars → + → Create new calendar** and name it
"Family". Under *Share with specific people*, add each family member and the
wall account with **Make changes to events**. It then appears in the app's calendar list automatically. Do the same for any other
calendar (school, sports, a holidays calendar).

### The shared photo folder

Create a folder in Google Drive, share it with the family (**Editor**, so everyone can add photos) and
with the account connected on the Pi. Then paste the folder link into **Settings → Photos**.

### Connecting Google from another computer

Nobody has to type a Google password on the kitchen screen. Google's "enter a code on your phone"
sign-in (the one TVs use) doesn't allow Calendar or Drive access, so use one of these instead:

- **Through the tunnel** (after *SSH from your laptop* is set up):
  1. Run `ssh -L 8080:localhost:8080 <you>@<pi-name>`, then open http://localhost:8080 on your laptop.
  2. Go to **Settings → Connect a Google account** and sign in.

  The Pi gets the connection; the Google sign-in cookie stays in your laptop's browser.
- **Copy a connection from your laptop:**
  1. Run jcal on your laptop with the same `.env` client ID and secret, and connect the account there.
  2. Copy it to the Pi: `scp data/accounts.json <you>@<pi-name>:jcal/data/`. This replaces any
     accounts already on the Pi.

  The connection belongs to your Google Cloud app, not to a computer, so it works on the Pi as is, and
  your laptop's copy keeps working too.

Either way, the kitchen screen picks up the new account within a minute.

### Address suggestions (optional)

The location field can suggest addresses as you type, near the weather location. It uses Google's
Places API (New). Each lookup counts against Google's free allowance of 10,000 a month; a family uses a
few hundred.

1. In the same Cloud project, **APIs & Services → Library:** enable **Places API (New)**.
2. **APIs & Services → Credentials → Create credentials → API key.** Edit the key and, under
   *API restrictions*, allow only **Places API (New)**.
3. Add it to `.env` as `GOOGLE_MAPS_API_KEY=…` and restart. The key stays on the Pi; the browser never sees it.
4. Under **APIs & Services → Places API (New) → Quotas**, cap *Autocomplete requests per day* at about 300,
   so a stuck screen can't run up a bill.

Without a key, the location field is plain text.

## Raspberry Pi install

Hardware: a Raspberry Pi 4 or 5 (2 GB+), Raspberry Pi OS **desktop** (Bookworm or newer, 64-bit), and
any HDMI or DSI touchscreen.

An example build:

| Part | Notes |
|---|---|
| Raspberry Pi 5 | A Pi 4 works too |
| 27-inch Acer touchscreen monitor | 1920×1080, with HDMI for the picture and USB for touch |
| microSD card | 16 GB or more |
| Raspberry Pi 5 power supply | USB-C, 27 W (5 V, 5 A) |
| Micro HDMI to HDMI cable, short | The picture: the Pi 4 and 5 have *micro* HDMI ports |
| USB-A to USB-B cable, short | Touch: from the Pi to the monitor's USB-B port |

Short cables are easier to hide behind the monitor.

### Make an SD card (Mac)

One command writes a card that installs everything by itself on first boot, already connected to Google:

```bash
deploy/sd-card/make-card.sh
```

- **Run it from Terminal.app**, in the jcal checkout whose `.env` and `data/` hold the Google connection you want on
  the Pi. An editor's built-in terminal may not be allowed to write to disks.
- **It asks for** a name for the Pi (`jcal` by default) and the Wi-Fi name and password.
- **Then put the card in the Pi and power it on.** It installs jcal and VNC (about 5 minutes on a
  Pi 4), then restarts into the calendar. Log in with `ssh <your Mac user name>@<pi name>.local`: it accepts
  only this Mac's SSH key, and there is no password. Watch the install with `journalctl -u jcal-setup -f`.
- **Reflashing a Pi:** afterwards, clear the old SSH identity with `ssh-keygen -R <pi name>.local`.
- **Try it first, without a card:** `deploy/sd-card/make-card.sh --image-only` stops at a prepared image, and
  `deploy/sd-card/rehearse.sh <that image>` boots it in Docker, installs and checks the calendar comes up.

The card also sets the time zone to Eastern and turns on VNC for the Pi alone (`ssh -L 5900:localhost:5900 …`, then a VNC viewer on `localhost:5900`). The
Google secrets are deleted from the card's boot partition after the install. The Wi-Fi password stays there, as
with Raspberry Pi Imager.

### Install by hand

```bash
# on the Pi
git clone https://github.com/mattjohnson/jcal-calendar.git ~/jcal
cd ~/jcal
./deploy/install.sh        # installs Node 22, Chromium, a systemd service, kiosk autostart, the app drawer, no screen blanking
nano .env                  # add GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
sudo reboot
```

After the reboot, the Pi opens the calendar full-screen, without the desktop. Either HDMI port works. Then connect Google
from Settings.

- **Logs:** `journalctl -u jcal -f` (live), or `journalctl -u jcal --since "2 hours ago"` after someone reports a
  problem. Every change (add, edit, delete, with the event's title) and every error is there, including errors in
  the screen's own code.
- **Get the desktop back:** `sudo sed -i 's/^autologin-session=.*/autologin-session=rpd-labwc/' /etc/lightdm/lightdm.conf && sudo reboot`.
  It opens with the calendar on top; `Alt+F4` closes that. To return to kiosk mode, run `./deploy/install.sh` and reboot.
- **Restart the screen:** `Alt+F4` on a keyboard. The calendar reopens by itself.

- **OS updates are automatic:** Raspberry Pi OS, Chromium and Node update themselves every
  day. The Pi reboots at 4:00 when an update needs it, and every Sunday at 4:00.

### SSH from your laptop

```bash
# on the Pi
sudo raspi-config nonint do_ssh 0    # turn on SSH
# from your laptop, on the same network: copy your key over, then turn off password logins
ssh-copy-id <you>@<pi-name>
ssh <you>@<pi-name> 'echo "PasswordAuthentication no" | sudo tee /etc/ssh/sshd_config.d/00-jcal.conf && sudo systemctl reload ssh'
ssh <you>@<pi-name> 'sudo sshd -T | grep -i passwordauthentication'   # must say "no"
```

The file name starts with `00-` because SSH uses the first value it reads, and some images ship a
`50-cloud-init.conf` that turns passwords back on.

- **Use the calendar from your laptop** (Settings, reconnecting Google):
  `ssh -L 8080:localhost:8080 <you>@<pi-name>`, then open http://localhost:8080. It has to be port 8080
  on your laptop too, because that's where Google sends you back after signing in.
- **If the Wi-Fi changes** (a new router or password), the Pi can't get online, so you can't reach it
  either. Whoever is at the screen can fix it in **Settings → Wi-Fi**: pick the network and type its
  password. (It
  needs step 7 of `deploy/install.sh`; on a Pi installed earlier, run the script again.)
  Plug in an Ethernet cable, or save a backup network ahead of time, such as a phone's hotspot:
  `sudo nmcli connection add type wifi con-name backup ssid "<hotspot name>" wifi-sec.key-mgmt wpa-psk wifi-sec.psk "<password>"`.
  When the hotspot is on, the Pi joins it, and you can fix the Wi-Fi remotely with `nmcli`.

### Time zone

The display shows times in the Pi's time zone. Set it when flashing the SD card (Raspberry
Pi Imager → OS customisation, for example *America/New_York*), or afterwards with
`sudo timedatectl set-timezone America/New_York`.

## Configuration

`.env` (all optional except the Google pair):

| Variable | Default | Meaning |
|---|---|---|
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | — | Your OAuth client from Google setup |
| `GOOGLE_MAPS_API_KEY` | — | Optional. Address suggestions in the add form (see *Address suggestions*) |
| `PORT` | `8080` | Port to listen on |
| `HOST` | `127.0.0.1` | Interface to bind. See *Security* before changing it |
| `PUBLIC_URL` | `http://localhost:$PORT` | Base of the OAuth redirect URI; must match Google Console |

Everything else (calendars, colors, layout, look, weather location, night mode) is set on the touchscreen
and saved in `data/settings.json`.

## Security

- `data/` holds the Google refresh tokens (`accounts.json`, mode 600), your settings, the last events shown
  (for when the internet is out) and the photo cache.
  It is git-ignored. Treat it like a password.
- By default the server only listens on `127.0.0.1`, so only the Pi itself can reach it. Setting
  `HOST=0.0.0.0` lets anyone on your home network view and change the calendar. The API has no login.
  (You'd also set `PUBLIC_URL` to the address you'll use; requests for any other host name are refused.)
- Write requests must be JSON and same-origin, which blocks cross-site request forgery from other pages.
  Requests addressed to any other host name are refused, which blocks DNS-rebinding attacks.
- Saved settings keep only values of the expected type, so nothing can sneak HTML into them.
- The server runs with `NoNewPrivileges` (it can't use `sudo`), can write only to `data/`, and creates owner-only files.
- **PIN** (Settings → Calendars): once one is set, connecting or disconnecting a Google account,
  joining a Wi-Fi network, adding or removing a Bluetooth device, or Start over asks for it. The Arcade's 🔒 button uses the same PIN: it locks the Arcade and the drawer's video sites
  (YouTube, YouTube Kids, Netflix, Disney+; not Apple Music) until the PIN is entered, and whoever
  enters it picks 15, 30, 45 or 60 minutes, or no limit. It keeps kids out, nothing more. It's stored hashed in
  `data/pin.json`; if it's forgotten, delete that file over SSH. Whoever sets a PIN should be able to
  fix the Wi-Fi: with it forgotten and the Pi offline, SSH needs an Ethernet cable.
- **Start over** (Settings → Display) makes the screen like new: it erases all of `data/` (accounts,
  settings, to-do list, stickers, saved events, arcade scores, drawings, photo cache, PIN) and, through the app drawer's extension, Chromium's
  cookies, cache, history and saved sign-ins. The Wi-Fi, Bluetooth devices and `.env` stay. To clear only the browser, use the
  drawer's Browser settings → Privacy and security. It doesn't revoke the app's access to a Google account;
  that's at myaccount.google.com/connections, and it signs out every jcal using that account.
- Settings → Wi-Fi runs `nmcli` with the network name and password as separate arguments, never through
  a shell, and the password is never logged. Install step 7 adds a polkit rule that lets the service's
  user, and no one else, change NetworkManager settings.
- Settings → Bluetooth runs `bluetoothctl`, also without a shell, and only accepts a well-formed device address. The Pi
  never makes itself discoverable, and its Bluetooth radio stays off until someone first opens that tab.
- Event text from shared calendars is always HTML-escaped (there is a test for this), and a Content-Security-Policy lets pages run
  only the app's own scripts.
- To report a vulnerability, and how the code itself is protected: [SECURITY.md](SECURITY.md).

## Development

```bash
npm run dev     # restarts the server on changes; just reload the browser for frontend changes
npm test        # node:test — dates, seasons, settings, Google client, HTTP API, view escaping
```

```
server/            Node HTTP server (no framework)
  index.js         routes, static files, OAuth endpoints, offline event cache
  google.js        OAuth token refresh, Calendar + Drive REST calls, photo cache
  season.js        holiday/season theme picker (Easter & Thanksgiving math)
  backgrounds.js   Wikimedia Commons featured-picture search
  settings.js      defaults + merge
  drawings.js      the Draw app's saved pictures
  scores.js        Ohio State football and men's basketball, Browns, Cavaliers and Guardians scores from ESPN's public feed
  store.js         atomic JSON files in data/
  volume.js        speaker volume (wpctl), for the app drawer
public/            the kiosk UI (ES modules, no build)
  js/app.js        state, refresh timers, night mode, photo frame, gestures
  js/views.js      week / month / agenda rendering
  js/dialogs.js    event details, day sheet, add-event form
  js/settings-ui.js  settings drawer
  js/widgets.js    clock, weather (Open-Meteo), photos, up next, scores
  js/timer.js      kitchen timers: the widget, and the alarm on the calendar and in the Arcade
  js/keyboard.js   on-screen keyboard
  arcade.html      the Arcade (its own page, opened from the app drawer): 39 games, five of them for learning
  js/arcade/       arcade.js (lobby, results, leaderboards), lock.js (the PIN lock), fx.js (sound, particles, canvas), games.js (the list), one file
                   per game; looks.js holds the faces players can make (people.js draws them), and cast.js can list a family of your own; the *-rules.js files hold the rules and computer players, with no page code, for the tests
  draw.html        Draw (also its own page): js/draw.js is the gallery, js/easel.js the paper and brushes, which the Arcade's Doodle Duel shares
deploy/            systemd service, Chromium kiosk launcher, installer; sd-card/ makes a ready-to-boot SD card;
                   drawer/ is the Chromium extension with the app drawer, its volume control and the keyboard on other sites
docs/              notifications.html (how the bell works), flutter-port.html (the native version), screenshots
test/
```

## Troubleshooting

- **Clear arcade scores:** Arcade → High scores → Clear, for one game or all of them. To take off just one name, edit `data/arcade.json` on the Pi.
- **"Google isn't set up yet"** means `.env` is missing the client ID or secret, or the service wasn't restarted.
- **`redirect_uri_mismatch`:** the redirect URI in Google Console must exactly match the one shown in
  Settings → Calendars (including the port).
- **Calendar stopped updating after a week:** the OAuth app is still in *Testing*. Publish it (step 3
  of Google setup), then reconnect the account.
- **A calendar is missing:** make sure it's shared with the connected account, then turn it on in Settings → Calendars.
- **Animation stutters or the Pi runs hot:** in Settings → Look, turn off *Slowly zoom the background*,
  then lower *Frost* if it's still slow.
- **"Can't reach Google right now"** means the Pi is offline. The last saved events stay on screen,
  even after a restart.

## Contributing

Forks are welcome. Pull requests are closed: this repository is a published copy of a private one, where the
work happens. For bugs and ideas, open an issue.

## License

[MIT](LICENSE) for jcal's own code. The font, emoji names, Wikipedia excerpts, maps, photos in the screenshots and streaming
logos have their own terms: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
