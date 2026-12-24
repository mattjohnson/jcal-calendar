// The touch keyboard on other sites (a Netflix sign-in, a YouTube search). The calendar and arcade have their own
// (public/js/keyboard.js). A system keyboard such as squeekboard is no use here: labwc draws it behind a full-screen kiosk.
// Runs in every frame, because sign-in boxes are often frames: the frame with the text box asks the top one to show the
// keys (through worker.js), and each key comes back to it.
(() => {
  const TYPES = ['text', 'search', 'email', 'password', 'tel', 'url', 'number'];
  const editable = (e) => e instanceof HTMLElement && !e.readOnly && !e.disabled
    && (e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && TYPES.includes(e.type)));
  const focused = () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e; };
  const ask = (msg) => chrome.runtime.sendMessage({ keys: msg }).catch(() => {});

  // --- the frame with the text box ---
  let mine = false; // the keyboard is up for a box in this frame
  const show = (ev) => {
    const box = ev.composedPath()[0];
    if (!editable(box)) return;
    mine = true;
    box.scrollIntoView({ block: 'center' });
    // shortcut: only the top frame knows where its box is on screen; a frame at the very bottom of a page could sit under the keys.
    ask({ show: true, bottom: window === top ? box.getBoundingClientRect().bottom : 0 });
  };
  document.addEventListener('focusin', show, true);
  document.addEventListener('click', show, true); // tapping a box that already has the focus, after Done
  document.addEventListener('focusout', () => setTimeout(() => {
    if (mine && !editable(focused())) { mine = false; ask({ show: false }); }
  }, 100), true);

  function type(key) {
    const box = focused();
    if (!editable(box)) return;
    if (key === 'done') box.blur();
    else if (key === 'back') press('Backspace', 8);
    else if (key === 'enter') press('Enter', 13);
    else for (const c of key) press(c, /[a-z0-9 ]/i.test(c) ? c.toUpperCase().charCodeAt(0) : 0); // '.com' is four keys
  }
  // As a real key does: keydown, the text unless the site handled the key itself (Disney+'s PIN boxes do), then keyup.
  function press(key, keyCode) {
    const box = focused();
    const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key.length > 1 ? key : '';
    const event = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true };
    if (box.dispatchEvent(new KeyboardEvent('keydown', event))) {
      // execCommand types as a person would: the site's own code sees it, and maxlength holds.
      if (key === 'Backspace') document.execCommand('delete');
      else if (key !== 'Enter') document.execCommand('insertText', false, key);
      else if (box.tagName === 'INPUT') box.form?.requestSubmit();
      else document.execCommand('insertLineBreak');
    }
    box.dispatchEvent(new KeyboardEvent('keyup', event));
  }

  // --- the top frame, which draws the keys ---
  const LAYOUTS = { abc: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'], sym: ['1234567890', '!#$%^&*()=', '-+/:;"\'?~', '[]{}<>|'] };
  const CSS = `
    .kb { position: fixed; left: 0; right: 0; bottom: 0; padding: 14px 12px 18px; display: grid; gap: 8px; pointer-events: auto;
      background: rgba(22, 27, 37, .97); touch-action: none; user-select: none; }
    .kb.up { bottom: auto; top: 0; }
    .row { display: flex; gap: 8px; justify-content: center; }
    button { flex: 0 1 104px; height: 62px; border: 0; border-radius: 12px; background: rgba(255, 255, 255, .12); color: #fff;
      font: 500 26px system-ui, sans-serif; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    button:active, button.on { background: #7aa7ff; color: #10141c; }
    .wide { flex-basis: 160px; font-size: 20px; }
    .space { flex-basis: 520px; }`;
  let host, kb, layout = 'abc', shift = false, frame;

  function key(name, label = name, cls = '') {
    const b = document.createElement('button');
    Object.assign(b, { textContent: label, className: cls });
    b.dataset.k = name;
    return b;
  }
  function render() {
    const rows = LAYOUTS[layout].map((r) => [...r].map((c) => key(shift ? c.toUpperCase() : c)));
    rows[0].push(key('back', '⌫', 'wide'));
    rows[3].unshift(key('shift', 'Shift', shift ? 'wide on' : 'wide'));
    rows[3].push(key('enter', 'Enter', 'wide'));
    rows.push([key('layout', layout === 'abc' ? '#+=' : 'ABC', 'wide'), key('@'), key('_'), key(' ', 'space', 'space'), key('.'), key('.com', '.com', 'wide'), key('done', 'Done', 'wide')]);
    kb.replaceChildren(...rows.map((r) => { const row = document.createElement('div'); row.className = 'row'; row.append(...r); return row; }));
  }
  function build() {
    host = document.createElement('div');
    host.dataset.jcalKeyboard = '';
    host.setAttribute('popover', 'manual'); // the top layer, as in drawer.js
    host.style.cssText = 'position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none;'
      + 'margin: 0; padding: 0; border: 0; background: transparent; overflow: visible; pointer-events: none;';
    kb = document.createElement('div');
    kb.className = 'kb';
    const style = document.createElement('style');
    style.textContent = CSS;
    host.attachShadow({ mode: 'open' }).append(style, kb);
    // Not letting the press through keeps the focus in the text box, and stops sites closing it as a tap outside.
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) host.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); });
    kb.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted) return; // a page mustn't press the keys itself, to type into another site's frame
      const k = e.target.closest('button')?.dataset.k;
      if (!k || k === 'done') return; // Done acts on click: hiding mid-tap would send the click to what's underneath
      if (k === 'shift') shift = !shift;
      else if (k === 'layout') { layout = layout === 'abc' ? 'sym' : 'abc'; shift = false; }
      else { ask({ type: k, frame }); if (!shift) return; shift = false; }
      render();
    });
    kb.addEventListener('click', (e) => { if (e.target.closest('[data-k=done]')) ask({ type: 'done', frame }); });
  }
  function draw({ show, bottom, from }) {
    if (!show) { if (from === frame && host?.matches(':popover-open')) host.hidePopover(); return; }
    if (!host) build();
    if (frame !== from || !host.matches(':popover-open')) { layout = 'abc'; shift = false; render(); }
    frame = from;
    if (!host.isConnected) document.documentElement.append(host);
    if (!host.matches(':popover-open')) host.showPopover();
    kb.classList.remove('up');
    kb.classList.toggle('up', bottom > innerHeight - kb.offsetHeight); // the box would be under the keys
  }

  chrome.runtime.onMessage.addListener(({ keys }) => {
    if (!keys) return;
    if ('type' in keys) type(keys.type);
    else if (window === top) draw(keys);
  });
})();
