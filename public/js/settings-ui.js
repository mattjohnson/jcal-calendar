// Settings drawer. Every change applies live and is saved to the Pi.
import { $, esc, safeColor, api, toast, PALETTE, ICONS, backdropTap, hexToHsv, hsvToHex } from './util.js';
import { searchPlaces } from './widgets.js';

const TABS = [['calendars', 'Calendars'], ['photos', 'Photos'], ['look', 'Look'], ['layout', 'Layout'], ['weather', 'Weather'], ['display', 'Display'], ['wifi', 'Wi-Fi'], ['bluetooth', 'Bluetooth']];
const BT_KINDS = { 'input-keyboard': 'Keyboard', 'input-mouse': 'Mouse', 'input-gaming': 'Game controller', 'input-tablet': 'Tablet', 'audio-card': 'Speaker', 'audio-headset': 'Headset', 'audio-headphones': 'Headphones', phone: 'Phone', computer: 'Computer', 'video-display': 'TV or display' };
const WIDGET_NAMES = { clock: 'Clock & date', weather: 'Weather', photos: 'Family photos', history: 'This day in history', upnext: 'Up next', list: 'To-do & grocery list', timer: 'Kitchen timer', scores: 'Sports scores' };
const PRESETS = [
  ['widgets-left', 'Widgets left', '<i class="w"></i><i class="c"></i>'],
  ['widgets-right', 'Widgets right', '<i class="c"></i><i class="w"></i>'],
  ['calendar-only', 'Calendar only', '<i class="c"></i>'],
  ['photo-frame', 'Photo frame', '<i class="p"></i>'],
];

const sw = (on, attrs) => `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" ${attrs}></button>`;
const slider = (label, key, min, max, step, val, fmt) =>
  `<div class="set-row" style="flex-wrap:wrap"><div class="lbl">${label} <small data-out="${key}">${fmt(val)}</small></div><input type="range" data-range="${key}" min="${min}" max="${max}" step="${step}" value="${val}"></div>`;
const pct = (v) => `${Math.round(v * 100)}%`;

export function openSettings(ctx, tab = 'calendars') {
  const dlg = $('#settings-dialog');
  let current = TABS.some(([k]) => k === tab) ? tab : 'calendars'; // it can come from the address (?settings=…)
  let pad = null, digits = ''; // the number pad, while it's up: { title, done(digits) }
  let shade = 'gradientFrom'; // which of the two background colors the wheel is changing
  let erasing = false; // "Erase everything?" is up
  let net, joining = null, busy = null; // Wi-Fi: undefined until asked, null while looking; the network whose password is being typed; the one being joined
  let bt, pairing = null, code = ''; // Bluetooth, likewise: the devices; the name of the one being connected; the code to type on it

  async function render() {
    const s = ctx.settings();
    const prev = $('.drawer-body', dlg);
    const scroll = prev?.dataset.tab === current ? prev.scrollTop : 0; // redrawing after a tap keeps your place
    const body = pad ? pinPad() : await panes[current](s);
    const shown = $('#toast', dlg); // a message showing in the drawer stays up through the redraw
    dlg.innerHTML = `
      <div class="drawer-head"><h2>Settings</h2><button class="icon-btn" data-close aria-label="Close">${ICONS.close}</button></div>
      <div class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === current ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="drawer-body" data-tab="${current}">${body}</div>`;
    if (shown) dlg.append(shown);
    $('.drawer-body', dlg).scrollTop = scroll;
    wireWheel();
  }

  const pinPad = () => `<p class="lbl" style="text-align:center"><b>${esc(pad.title)}</b></p>
    <p class="pin-dots" aria-label="${digits.length} digits typed">${'●'.repeat(digits.length) || '&nbsp;'}</p>
    <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-pin-key="${n}">${n}</button>`).join('')}
      <button data-pin-key="back" aria-label="Delete a digit">⌫</button><button data-pin-key="0">0</button><button class="primary" data-pin-key="ok">OK</button></div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="pill-btn" data-pin-key="cancel">Cancel</button></div>`;

  // Runs fn now if there's no PIN or it was entered recently; otherwise asks for it first.
  async function withPin(fn) {
    const p = await api('/api/pin');
    if (!p.set || p.unlocked) return fn();
    pad = { title: 'Enter the PIN', done: async (pin) => { await api('/api/pin/unlock', { method: 'POST', body: { pin } }); await fn(); } };
  }
  const choosePin = () => {
    pad = { title: 'Choose a PIN (4 to 8 digits)', done: async (first) => {
      if (!/^\d{4,8}$/.test(first)) throw new Error('Use 4 to 8 digits');
      pad = { title: 'Type it again', done: async (again) => {
        if (again !== first) throw new Error('Those didn’t match. Try again.');
        await api('/api/pin', { method: 'PUT', body: { pin: first } });
        toast('PIN set');
      } };
    } };
  };

  const gradientPicker = (a) => {
    const own = a.gradientFrom && a.gradientTo, [, , v] = own ? hexToHsv(safeColor(a[shade])) : [];
    return `<div class="field"><p class="help">No picture, just one color fading into another.${own ? '' : ` Now using the colors for <b>${esc(ctx.theme()?.label || 'the season')}</b>.`}</p>
      <div class="row"><button class="chipbtn${own ? '' : ' on'}" data-gradient="season">Match the season</button><button class="chipbtn${own ? ' on' : ''}" data-gradient="own">Pick my own</button></div>
      ${own ? `<div class="duo">${[['gradientFrom', 'Top left'], ['gradientTo', 'Bottom right']].map(([k, l]) => `<button class="${k === shade ? 'on' : ''}" data-shade="${k}" style="--c:${safeColor(a[k])}">${l}</button>`).join('')}</div>
        <div class="wheel" aria-label="Color wheel"><i></i></div>
        <div class="set-row" style="flex-wrap:wrap"><div class="lbl">Brightness</div><input id="shade-v" type="range" min="0.1" max="1" step="0.02" value="${v}" aria-label="Brightness"></div>` : ''}</div>`;
  };
  // Changes the picked color without redrawing the drawer, which would drop the finger mid-drag.
  function wireWheel() {
    const wheel = $('.wheel', dlg), bright = $('#shade-v', dlg);
    if (!wheel) return;
    let [h, s] = hexToHsv(safeColor(ctx.settings().appearance[shade]));
    const paint = () => {
      const c = hsvToHex(h, s, +bright.value), a = (h * Math.PI) / 180, dot = $('i', wheel);
      dot.style.cssText = `--c:${c};left:${50 + 50 * s * Math.sin(a)}%;top:${50 - 50 * s * Math.cos(a)}%`;
      $(`[data-shade=${shade}]`, dlg).style.setProperty('--c', c);
      return c;
    };
    paint();
    wheel.onpointerdown = wheel.onpointermove = (e) => {
      if (!e.buttons) return;
      wheel.setPointerCapture(e.pointerId);
      const r = wheel.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2;
      h = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
      s = Math.min(1, Math.hypot(x, y) / (r.width / 2));
      set(`appearance.${shade}`, paint());
    };
    bright.oninput = () => set(`appearance.${shade}`, paint());
  }

  const panes = {
    async calendars() {
      const st = ctx.status();
      if (!st.configured) {
        return `<div class="help"><p><b>Google isn’t set up yet.</b> The calendar is showing sample events.</p>
          <ol><li>Create an OAuth client (type “Web application”) in Google Cloud Console — see the README.</li>
          <li>Add this redirect URI: <span class="code">${esc(st.redirectUri)}</span></li>
          <li>Put the client ID and secret in <span class="code">.env</span> and restart.</li></ol></div>`;
      }
      const cals = ctx.calendars();
      const byAcct = st.accounts.map((a) => `
        <div class="set-row"><div class="lbl"><b>${esc(a)}</b></div><button class="pill-btn" data-disconnect="${esc(a)}">Disconnect</button></div>
        ${cals.filter((c) => c.account === a).map((c) => `
          <div class="set-row" style="flex-wrap:wrap"><div class="lbl" style="display:flex;align-items:center;gap:12px"><span style="width:14px;height:14px;border-radius:50%;background:${safeColor(c.color)}"></span>${esc(c.name)}${c.canEdit ? '' : ' <small style="display:inline">(view only)</small>'}</div>
            ${sw(c.enabled, `data-cal-toggle="${esc(c.key)}"`)}
            ${c.enabled ? `<div class="swatches" style="width:100%">${PALETTE.map((p) => `<button style="--c:${p}" class="${p === c.color ? 'on' : ''}" data-cal-color="${esc(c.key)}" data-color="${p}" aria-label="Color ${p}"></button>`).join('')}</div>` : ''}
          </div>`).join('')}`).join('');
      const pinSet = (await api('/api/pin')).set;
      return `${byAcct || '<p class="help">No accounts connected yet. The calendar is showing sample events.</p>'}
        <div style="margin-top:22px"><button class="pill-btn primary" data-connect>Connect a Google account</button></div>
        <p class="help">Tip: create a shared “Family” calendar in Google Calendar, share it with everyone, and it shows up here automatically.
        Calendars shared with this account appear in the list above.</p>
        <div class="set-row" style="margin-top:22px"><div class="lbl">PIN for account, Wi-Fi and Bluetooth changes, and the Arcade’s 🔒 (games and videos)<small>${pinSet ? 'Connecting or disconnecting an account, joining a Wi-Fi network, adding or removing a Bluetooth device, or starting over asks for the PIN.' : 'Keeps little hands from connecting or disconnecting accounts, changing the Wi-Fi or Bluetooth, or erasing everything.'}</small></div>
          ${pinSet ? '<button class="pill-btn" data-pin-change>Change</button><button class="pill-btn" data-pin-remove>Remove</button>' : '<button class="pill-btn" data-pin-change>Set a PIN</button>'}</div>`;
    },

    async photos(s) {
      let status = '';
      if (s.photos.folder) {
        status = ctx.photoCount() == null ? 'Checking folder…' : `${ctx.photoCount()} photos found`;
      }
      return `<div class="field"><label for="ph-folder">Google Drive folder link</label>
        <input id="ph-folder" class="input" type="text" data-kb="lower" placeholder="https://drive.google.com/drive/folders/…" value="${esc(s.photos.folder)}"></div>
        <div class="row"><button class="pill-btn primary" data-save-folder>Use this folder</button><span class="muted">${esc(status)}</span></div>
        ${slider('Change photo every', 'photos.interval', 5, 120, 5, s.photos.interval, (v) => `${v} seconds`)}
        <p class="help">Make a folder in Google Drive, share it with the family (and with the account connected here), then paste its link.
        New photos appear within about 15 minutes. iPhone HEIC photos work too.</p>`;
    },

    async look(s) {
      const a = s.appearance;
      const bgs = [['seasonal', 'Seasonal & holidays'], ['photos', 'Family photos'], ['gradient', 'Plain colors'], ['custom', 'My own image']];
      return `<div class="field"><label>Background</label><div class="row">${bgs.map(([k, l]) => `<button class="chipbtn${a.background === k ? ' on' : ''}" data-set="appearance.background" data-val="${k}">${l}</button>`).join('')}</div></div>
        ${a.background === 'seasonal' ? `<p class="help">Now showing: <b>${esc(ctx.theme()?.label || '…')}</b>. Photos are Wikimedia Commons featured pictures, chosen for the season and upcoming holidays.</p>` : ''}
        ${a.background === 'gradient' ? gradientPicker(a) : ''}
        ${a.background === 'custom' ? `<div class="field"><label for="bg-url">Image link</label><input id="bg-url" class="input" type="text" data-kb="lower" value="${esc(a.customUrl)}" placeholder="https://…"></div>` : ''}
        ${slider('Panel tint — lower lets more of the picture through', 'appearance.panelOpacity', 0, 0.9, 0.05, a.panelOpacity, pct)}
        ${slider('Frost — how blurred the picture is behind panels', 'appearance.blur', 0, 40, 2, a.blur, (v) => `${v}px`)}
        ${slider('Background dimming', 'appearance.dim', 0, 0.8, 0.05, a.dim, pct)}
        <div class="set-row"><div class="lbl">Slowly zoom the background<small>Turn off if the Pi stutters or runs hot.</small></div>${sw(a.bgZoom, 'data-toggle="appearance.bgZoom"')}</div>
        ${slider('Text size', 'appearance.fontScale', 0.8, 1.5, 0.05, a.fontScale, pct)}
        <div class="set-row"><div class="lbl">Bold headings<small>The month, clock, temperature and day numbers, easier to read from across the room.</small></div>${sw(a.boldHeadings, 'data-toggle="appearance.boldHeadings"')}</div>
        <div class="set-row"><div class="lbl">24-hour clock</div>${sw(a.clock24, 'data-toggle="appearance.clock24"')}</div>`;
    },

    async layout(s) {
      const l = s.layout;
      return `<div class="field"><label>Arrangement</label><div class="presets">${PRESETS.map(([k, name, mini]) =>
        `<button class="preset${l.preset === k ? ' on' : ''}" data-set="layout.preset" data-val="${k}"><div class="mini">${mini}</div>${name}</button>`).join('')}</div></div>
        ${slider('Widget column width', 'layout.split', 0.2, 0.45, 0.01, l.split, pct)}
        <div class="field" style="margin-top:20px"><label>Widgets (top to bottom)</label>
        ${l.widgets.map((w, i) => `<div class="set-row"><div class="lbl">${WIDGET_NAMES[w.id] || esc(w.id)}</div>
          <button class="icon-btn" data-move="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ICONS.up}</button>
          <button class="icon-btn" data-move="${i}" data-dir="1" ${i === l.widgets.length - 1 ? 'disabled' : ''} aria-label="Move down">${ICONS.down}</button>
          ${sw(w.on, `data-widget="${i}"`)}</div>`).join('')}</div>
        <div class="field"><label>Clock &amp; weather</label><div class="row">${[['side', 'Side by side'], ['stacked', 'Stacked']].map(([v, n]) => `<button class="chipbtn${l.clockWeather === v ? ' on' : ''}" data-set="layout.clockWeather" data-val="${v}">${n}</button>`).join('')}</div>
          <p class="help">Side by side suits a widget column of 30% or wider. The weather shows in short; tap it for the hourly and 5-day forecast.</p></div>
        <div class="field"><label>Up next &amp; to-do</label><div class="row">${[['side', 'Side by side'], ['stacked', 'Stacked']].map(([v, n]) => `<button class="chipbtn${l.upnextList === v ? ' on' : ''}" data-set="layout.upnextList" data-val="${v}">${n}</button>`).join('')}</div></div>
        <div class="field"><label>Default view</label><div class="row">${['week', 'month', 'agenda'].map((v) => `<button class="chipbtn${s.calendar.view === v ? ' on' : ''}" data-set="calendar.view" data-val="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div>
        <div class="field"><label>Week starts on</label><div class="row">${[[-1, 'Today (rolling)'], [0, 'Sunday'], [1, 'Monday']].map(([v, n]) => `<button class="chipbtn${s.calendar.weekStartsOn === v ? ' on' : ''}" data-set="calendar.weekStartsOn" data-val="${v}" data-num>${n}</button>`).join('')}</div></div>`;
    },

    async weather(s) {
      const w = s.weather;
      return `<div class="field"><label for="wx-q">Find your town</label><div class="row" style="flex-wrap:nowrap"><input id="wx-q" class="input" type="text" placeholder="City or ZIP" value=""><button class="pill-btn primary" data-wx-search>Search</button></div></div>
        <div class="results" id="wx-results"></div>
        <p class="help">${w.name ? `Showing weather for <b>${esc(w.name)}</b>.` : 'No location set.'} Forecasts from Open-Meteo.</p>
        <div class="field"><label>Units</label><div class="row">${[['fahrenheit', '°F'], ['celsius', '°C']].map(([k, l]) => `<button class="chipbtn${w.units === k ? ' on' : ''}" data-set="weather.units" data-val="${k}">${l}</button>`).join('')}</div></div>`;
    },

    async display(s) {
      const d = s.display;
      const times = (key, val) => `<div class="stepper"><button data-time="${key}" data-step="-30">−</button><output>${esc(val)}</output><button data-time="${key}" data-step="30">+</button></div>`;
      return `<div class="set-row"><div class="lbl">Night mode starts<small>Screen dims overnight; tap to wake it briefly.</small></div>${times('display.nightStart', d.nightStart)}</div>
        <div class="set-row"><div class="lbl">Night mode ends</div>${times('display.nightEnd', d.nightEnd)}</div>
        ${slider('Night dimming', 'display.nightDim', 0, 0.95, 0.05, d.nightDim, pct)}
        <div class="field" style="margin-top:20px"><label>Photo frame when idle</label><div class="row">${[[0, 'Off'], [5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 hr']].map(([v, l]) => `<button class="chipbtn${d.screensaverMinutes === v ? ' on' : ''}" data-set="display.screensaverMinutes" data-val="${v}" data-num>${l}</button>`).join('')}</div></div>
        <div class="set-row"><div class="lbl">On-screen keyboard<small>Turn off if a keyboard is plugged in or paired.</small></div>${sw(d.keyboard, 'data-toggle="display.keyboard"')}</div>
        <div class="set-row"><div class="lbl">Reload the display</div><button class="pill-btn" data-reload>Reload</button></div>
        ${erasing
          ? `<div class="set-row" style="flex-wrap:wrap"><div class="lbl" style="flex-basis:100%"><b>Erase everything?</b><small>This can’t be undone. Google accounts, settings, the to-do list, stickers, the PIN and sign-ins to apps like Netflix are removed from this screen. The Wi-Fi and Bluetooth devices stay, and nothing in Google Calendar or Google Drive is deleted.</small></div>
            <button class="pill-btn" data-erase-cancel>Cancel</button><button class="pill-btn danger" data-erase-go>Erase everything</button></div>`
          : '<div class="set-row"><div class="lbl">Start over<small>Erases everything on this screen, like new out of the box.</small></div><button class="pill-btn" data-erase>Start over…</button></div>'}`;
    },

    async wifi() {
      // A failed join waits to get the old Wi-Fi back, so this stays up instead of a toast that would vanish
      if (busy) return `<p class="help">Joining <b>${esc(busy)}</b>… This can take up to a minute and a half. If it doesn’t work, the calendar goes back to the Wi-Fi it was on.</p>`;
      if (net === undefined) { // looking can take several seconds, so the tab shows right away and fills in
        net = null;
        api('/api/wifi').then((w) => { net = w; }, (e) => { net = { error: e.message }; })
          .then(() => { if (current === 'wifi' && dlg.open && !pad) render(); });
      }
      if (!net) return '<p class="help">Looking for networks…</p>';
      const again = '<div class="row" style="margin-top:22px"><button class="pill-btn" data-wifi-scan>Look again</button></div>';
      if (net.error) return `<p class="help">${esc(net.error)}</p>${again}`;
      let remote = '';
      if (!net.available) return `<p class="help">Wi-Fi can only be changed on the calendar itself.</p>${remote}`;
      const rows = net.networks.map((n) => `
        <div class="set-row" style="flex-wrap:wrap"><div class="lbl"><b>${esc(n.ssid)}</b><small>${n.signal >= 60 ? 'Strong' : n.signal >= 35 ? 'OK' : 'Weak'} signal${n.secure ? '' : ' · no password'}</small></div>
          ${n.active ? '<span class="muted">Connected</span>' : `<button class="pill-btn" data-wifi-join="${esc(n.ssid)}" data-secure="${n.secure}">Join</button>`}
          ${joining === n.ssid ? `<div class="row" style="width:100%;flex-wrap:nowrap"><input id="wifi-pw" class="input" type="text" data-kb="lower" autocomplete="off" placeholder="Password (blank if it joined before)"><button class="pill-btn primary" data-wifi-go>Join</button></div>` : ''}
        </div>`).join('');
      return `${rows || '<p class="help">No networks found.</p>'}${again}${remote}`;
    },

    async bluetooth() {
      if (pairing) {
        return `<p class="help">Connecting <b>${esc(pairing)}</b>… This can take a minute.</p>
          ${code ? `<p class="lbl" style="text-align:center">Type this on the keyboard, then press Enter. On a phone, check that it shows the same code.</p><p class="pin-dots" role="status">${esc(code)}</p>` : ''}`;
      }
      if (bt === undefined) {
        bt = null;
        api('/api/bluetooth').then((b) => { bt = b; }, (e) => { bt = { error: e.message }; })
          .then(() => { if (current === 'bluetooth' && dlg.open && !pad) render(); });
      }
      if (!bt) return '<p class="help">Looking for devices… Put yours in pairing mode now, usually by holding its Bluetooth button until a light blinks.</p>';
      const again = '<div class="row" style="margin-top:22px"><button class="pill-btn" data-bt-scan>Look again</button></div>';
      if (bt.error) return `<p class="help">${esc(bt.error)}</p>${again}`;
      if (!bt.available) return '<p class="help">Bluetooth can only be changed on the calendar itself.</p>';
      const rows = bt.devices.map((v) => `
        <div class="set-row"><div class="lbl"><b>${esc(v.name)}</b><small>${[BT_KINDS[v.icon], v.connected ? 'Connected' : v.paired && 'Not connected'].filter(Boolean).join(' · ')}</small></div>
          ${v.connected ? '' : `<button class="pill-btn" data-bt-add="${esc(v.mac)}">${v.paired ? 'Connect' : 'Pair'}</button>`}
          ${v.paired ? `<button class="pill-btn" data-bt-remove="${esc(v.mac)}">Remove</button>` : ''}</div>`).join('');
      return `${rows || '<p class="help">No devices found.</p>'}${again}
        <p class="help">Not listed? Put the device in pairing mode, usually by holding its Bluetooth button until a light blinks, then tap Look again.
        Paired devices reconnect by themselves. With a keyboard paired, you can turn off the on-screen one in Display.</p>`;
    },
  };

  const get = (s, path) => path.split('.').reduce((o, k) => o[k], s);
  // Units and the week start change what to fetch, so those reload now rather than at the next refresh.
  const REFETCH = { 'weather.units': { weather: true }, 'calendar.weekStartsOn': { calendars: true } };
  const set = (path, val) => ctx.update((s) => {
    const keys = path.split('.'), last = keys.pop();
    keys.reduce((o, k) => o[k], s)[last] = val;
  }, REFETCH[path]);

  dlg.oninput = (ev) => {
    const r = ev.target.dataset.range;
    if (!r) return;
    const v = parseFloat(ev.target.value);
    set(r, v);
    const out = $(`[data-out="${r}"]`, dlg);
    if (out) out.textContent = r === 'appearance.blur' ? `${v}px` : r === 'photos.interval' ? `${v} seconds` : pct(v);
  };
  dlg.onchange = (ev) => {
    if (ev.target.id === 'bg-url') set('appearance.customUrl', ev.target.value.trim());
    if (ev.target.id === 'wx-q') $('[data-wx-search]', dlg).click(); // Enter or the keyboard's Done searches
  };

  const onBackdrop = backdropTap(dlg);
  dlg.onclick = async (ev) => {
    if (onBackdrop(ev) || ev.target.closest('[data-close]')) return dlg.close();
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    try {
      if (d.tab) { current = d.tab; [pad, digits, joining, erasing] = [null, '', null, false]; if (d.tab === 'wifi') net = undefined; if (d.tab === 'bluetooth') bt = undefined; }
      else if (d.pinKey === 'ok') {
        const p = pad, typed = digits;
        digits = '';
        await p.done(typed); // a wrong entry throws, and the pad stays up to try again
        if (pad === p) pad = null;
      }
      else if (d.pinKey === 'cancel') [pad, digits] = [null, ''];
      else if (d.pinKey === 'back') digits = digits.slice(0, -1);
      else if (d.pinKey) digits = (digits + d.pinKey).slice(0, 8);
      else if ('pinChange' in d) await withPin(choosePin);
      else if ('pinRemove' in d) await withPin(async () => { await api('/api/pin', { method: 'PUT', body: { pin: '' } }); toast('PIN removed'); });
      else if ('connect' in d) await withPin(() => { location.href = '/auth/google'; });
      else if ('wifiScan' in d) net = undefined;
      else if (d.wifiJoin && d.secure === 'true') joining = d.wifiJoin;
      else if (d.wifiJoin || 'wifiGo' in d) {
        const ssid = d.wifiJoin || joining, password = d.wifiJoin ? '' : $('#wifi-pw', dlg).value; // read now: the pad replaces the box
        await withPin(async () => {
          [pad, busy] = [null, ssid]; // the "Joining…" note, not the pad, through the long wait
          await render();
          try {
            net = await api('/api/wifi', { method: 'POST', body: { ssid, password } });
            joining = null; // on failure the password box comes back, to try again
            toast(`Connected to ${ssid}`);
          } finally {
            busy = null;
          }
        });
      }
      else if ('btScan' in d) bt = undefined;
      else if (d.btAdd) await withPin(async () => {
        const { name } = bt.devices.find((v) => v.mac === d.btAdd);
        [pad, pairing, code] = [null, name, ''];
        await render();
        const poll = setInterval(async () => {
          const c = (await api('/api/bluetooth/code').catch(() => ({}))).code;
          if (!pairing || !c || c === code) return;
          code = c;
          if (current === 'bluetooth') render();
        }, 1000);
        try {
          bt = await api('/api/bluetooth', { method: 'POST', body: { mac: d.btAdd } });
          toast(`Connected to ${name}`);
        } finally {
          clearInterval(poll);
          pairing = null;
        }
      });
      else if (d.btRemove) await withPin(async () => { bt = await api(`/api/bluetooth?mac=${encodeURIComponent(d.btRemove)}`, { method: 'DELETE' }); });
      else if (d.gradient) ctx.update(({ appearance: a }) => {
        if (d.gradient === 'season') Object.assign(a, { gradientFrom: '', gradientTo: '' });
        else if (!a.gradientFrom) Object.assign(a, { gradientFrom: '#2f5fa8', gradientTo: '#8a3f7d' }); // bright enough that the wheel visibly does something
      });
      else if (d.shade) shade = d.shade;
      else if (d.set) set(d.set, 'num' in d ? Number(d.val) : d.val);
      else if (d.toggle) set(d.toggle, !get(ctx.settings(), d.toggle));
      else if (d.widget) ctx.update((s) => { s.layout.widgets[+d.widget].on = !s.layout.widgets[+d.widget].on; });
      else if (d.move) ctx.update((s) => {
        const w = s.layout.widgets, i = +d.move, j = i + +d.dir;
        [w[i], w[j]] = [w[j], w[i]];
      });
      else if (d.time) {
        const [h, m] = get(ctx.settings(), d.time).split(':').map(Number);
        const t = (h * 60 + m + +d.step + 1440) % 1440;
        set(d.time, `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
      }
      else if (d.calToggle) {
        const c = ctx.calendars().find((x) => x.key === d.calToggle);
        await ctx.update((s) => { s.calendar.calendars[c.key] = { ...s.calendar.calendars[c.key], enabled: !c.enabled }; }, { calendars: true });
      }
      else if (d.calColor) await ctx.update((s) => { s.calendar.calendars[d.calColor] = { ...s.calendar.calendars[d.calColor], color: d.color }; }, { calendars: true });
      else if (d.disconnect) await withPin(async () => { await api(`/api/accounts?email=${encodeURIComponent(d.disconnect)}`, { method: 'DELETE' }); await ctx.reloadAll(); toast('Account disconnected'); });
      else if ('saveFolder' in d) { await ctx.update((s) => { s.photos.folder = $('#ph-folder', dlg).value.trim(); }, { photos: true }); toast(`Found ${ctx.photoCount()} photos`); }
      else if ('wxSearch' in d) {
        const results = await searchPlaces($('#wx-q', dlg).value);
        $('#wx-results', dlg).innerHTML = results.map((r, i) => `<button data-place="${i}">${esc([r.name, r.admin1, r.country].filter(Boolean).join(', '))}</button>`).join('') || '<p class="muted">No matches.</p>';
        $('#wx-results', dlg).onclick = (e2) => {
          const r = results[e2.target.closest('[data-place]')?.dataset.place];
          if (r) ctx.update((s) => Object.assign(s.weather, { name: r.name, lat: r.latitude, lon: r.longitude }), { weather: true }).then(render);
        };
        return;
      }
      else if ('erase' in d) { erasing = true; await render(); return $('[data-erase-go]', dlg).scrollIntoView(); }
      else if ('eraseCancel' in d) erasing = false;
      else if ('eraseGo' in d) await withPin(async () => {
        await api('/api/data', { method: 'DELETE' });
        dispatchEvent(new Event('jcal-erase')); // the app drawer (deploy/drawer) clears the browser's own sign-ins and history
        location.replace('/');
      });
      else if ('reload' in d) return location.reload();
      else return;
      await render();
    } catch (e) {
      toast(e.message);
      render(); // shows what's true now, e.g. the pad again after a wrong PIN
    }
  };

  render().then(() => dlg.open || dlg.showModal());
}
