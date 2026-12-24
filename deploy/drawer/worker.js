// Chromium caches this file in the profile and ignores edits to it; kiosk.sh clears that cache on every start.
// Chromium's settings page can't show the arrow (no extension can draw on chrome:// pages), so it opens in a pop-up
// window over the kiosk, with its own close button, rather than in the kiosk's tab where there'd be no way back.
const openSettings = async (tab) => {
  const [popup] = await chrome.windows.getAll({ windowTypes: ['popup'] });
  if (popup) return chrome.windows.update(popup.id, { focused: true });
  const kiosk = await chrome.windows.get(tab.windowId);
  const width = Math.round(kiosk.width * 0.7), height = Math.round(kiosk.height * 0.85);
  chrome.windows.create({ url: 'chrome://settings', type: 'popup', focused: true, width, height,
    left: kiosk.left + Math.round((kiosk.width - width) / 2), top: kiosk.top + Math.round((kiosk.height - height) / 2) });
};

// Switching apps reuses the tab it was tapped in and closes any others, so only one site holds memory.
chrome.runtime.onMessage.addListener(({ open, settings, erase, volume, keys, lock }, sender, reply) => {
  if (!sender.tab) return;
  // keyboard.js: a text box asks the page's top frame for the keys, and each key goes back to the box's frame.
  if (keys) {
    const toBox = 'type' in keys;
    return void chrome.tabs.sendMessage(sender.tab.id, { keys: { ...keys, from: sender.frameId } }, { frameId: toBox ? keys.frame : 0 }).catch(() => {});
  }
  if (volume) {
    // Asked from here because a page like Netflix can't reach the calendar's server. {} only reads it.
    fetch('http://localhost:8080/api/volume', 'level' in volume ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(volume) } : {})
      .then((r) => (r.ok ? r.json() : { available: false })).catch(() => ({ available: false })).then(reply);
    return true; // the answer comes later
  }
  if (lock) {
    fetch('http://localhost:8080/api/arcade/lock').then((r) => r.json()).catch(() => ({ locked: false })).then(reply);
    return true;
  }
  if (erase) {
    return void chrome.browsingData.remove({}, { cookies: true, cache: true, history: true, downloads: true, formData: true,
      passwords: true, localStorage: true, indexedDB: true, cacheStorage: true, serviceWorkers: true });
  }
  if (settings) return void openSettings(sender.tab);
  if (!open) return;
  chrome.tabs.update(sender.tab.id, { url: open });
  chrome.tabs.query({}).then((tabs) => {
    const others = tabs.filter((t) => t.id !== sender.tab.id).map((t) => t.id);
    if (others.length) chrome.tabs.remove(others);
  });
});

// The kiosk's calendar starts loading before Chromium has loaded this extension, so it would have no arrow
// until something reloads it. Reload whatever is open once the extension is up.
const reloadAll = () => chrome.tabs.query({}).then((tabs) => tabs.forEach((t) => chrome.tabs.reload(t.id)));
chrome.runtime.onStartup.addListener(reloadAll);
chrome.runtime.onInstalled.addListener(reloadAll);
