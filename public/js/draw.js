// Draw: the paper, and the family's saved pictures. A picture can join the family photos (the photo widget and the
// photo frame) or be the calendar's background.
import { $, api, toast } from './util.js';
import { startTimers } from './timer.js';
import { easel } from './easel.js';

const sheet = $('#sheet'), paper = easel($('main')), DRAFT = 'draw-draft';
const urlOf = (id) => `/api/drawings/${id}`;
let id = null; // the saved picture on the paper, if it is one
let list = [], touched = Date.now();

const report = (m) => api('/api/log', { method: 'POST', body: { message: `Draw: ${m}` } }).catch(() => {});
addEventListener('error', (e) => report(`${e.message} (${e.filename}:${e.lineno})`));
addEventListener('unhandledrejection', (e) => report(e.reason?.stack || e.reason));

// It's a calendar first, as in the Arcade. The picture is kept for next time.
addEventListener('pointerdown', () => { touched = Date.now(); }, true);
setInterval(() => { if (Date.now() - touched > 10 * 60_000) location.href = '/'; }, 15_000);

const put = (html) => { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); };
async function save() {
  const kept = await api('/api/drawings', { method: 'POST', body: { id, image: paper.jpeg() } });
  id = kept.id;
  paper.dirty = false;
  return kept;
}
function fresh() { paper.wipe(); id = null; sheet.close(); }
let next; // what to do once an unsaved picture has been kept or thrown away
function unsaved(then) {
  if (!paper.dirty) return then();
  next = then;
  put(`<div class="ask"><h2>Save this picture first?</h2><div class="acts"><button data-do="keep" class="go">💾 Save it</button><button data-do="toss">Don’t save</button><button data-do="close">Go back</button></div></div>`);
}
async function gallery() {
  list = await api('/api/drawings');
  put(`<div class="gallery"><div class="top"><h2>My pictures</h2><button data-do="close">Close</button></div>
    ${list.length ? `<div class="wall">${list.map((d) => `<button data-open="${d.id}" aria-label="Picture from ${new Date(d.at).toLocaleDateString()}"><img src="${urlOf(d.id)}?v=${d.at}" alt="" loading="lazy">${d.shown ? '<i>📅</i>' : ''}</button>`).join('')}</div>` : '<p>Nothing saved yet. Draw something and tap Save!</p>'}</div>`);
}
const look = (d, title = '') => put(`<div class="one" data-id="${d.id}">${title && `<h2>${title}</h2>`}<img src="${urlOf(d.id)}?v=${d.at}" alt="The picture"><div class="acts">
    <button data-do="shown" class="${d.shown ? 'on' : ''}" aria-pressed="${d.shown}">${d.shown ? '✅ In the family photos' : '🖼️ Add to family photos'}</button><button data-do="background">📅 Calendar background</button>
    <button data-do="edit">✏️ Keep drawing</button><button data-do="delete">🗑️ Delete</button><button data-do="close">Done</button></div></div>`);

async function act(what, b) {
  const shown = $('.one', sheet)?.dataset.id;
  if (what === 'calendar') location.href = '/';
  if (what === 'new') unsaved(fresh);
  if (what === 'gallery') await gallery();
  if (what === 'save') { const kept = await save(); list = [kept]; look(kept, 'Saved!'); }
  if (what === 'keep') { await save(); await next(); }
  if (what === 'toss') { paper.dirty = false; await next(); }
  if (what === 'close') sheet.close();
  if (what === 'shown') {
    const d = await api('/api/drawings', { method: 'PATCH', body: { id: shown, shown: !b.classList.contains('on') } });
    look(d);
    toast(d.shown ? 'It will come up with the family photos and the photo frame' : 'Taken out of the family photos');
  }
  if (what === 'background') {
    const s = await api('/api/settings');
    Object.assign(s.appearance, { background: 'custom', customUrl: urlOf(shown) });
    await api('/api/settings', { method: 'PUT', body: s });
    toast('It’s the calendar’s background now. To change it back: Settings → Look');
  }
  if (what === 'edit') {
    if (shown === id) return sheet.close(); // it's the one on the paper, with whatever was added since
    unsaved(async () => { await paper.load(`${urlOf(shown)}?v=${Date.now()}`); id = shown; sheet.close(); });
  }
  if (what === 'delete') put(`<div class="one" data-id="${shown}"><h2>Delete this picture for good?</h2><img src="${urlOf(shown)}" alt=""><div class="acts"><button data-do="gone" class="bad">Yes, delete</button><button data-do="gallery">Keep it</button></div></div>`);
  if (what === 'gone') {
    await api(`/api/drawings?id=${shown}`, { method: 'DELETE' });
    if (shown === id) id = null;
    await gallery();
  }
}
let busy = false; // a double tap on Save would save two pictures
document.body.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do], [data-open]');
  if (!b || busy) return;
  busy = true;
  try { if (b.dataset.open) look(list.find((d) => d.id === b.dataset.open)); else await act(b.dataset.do, b); } catch (err) { toast(err.message); } finally { busy = false; }
});

startTimers(() => {}); // the kitchen timer rings here too
const draft = JSON.parse(localStorage.getItem(DRAFT) ?? 'null');
if (draft) await paper.load(draft.image).then(() => { id = draft.id; paper.dirty = true; }, (e) => report(e));
// Leaving by any door (the drawer, idle, the daily reload) keeps an unsaved picture on the paper for next time.
addEventListener('pagehide', () => {
  if (!paper.dirty) return localStorage.removeItem(DRAFT);
  try { localStorage.setItem(DRAFT, JSON.stringify({ id, image: paper.jpeg() })); } catch (e) { report(e); }
});
