// On-screen keyboard for touch-only kiosks. Shows when a text field gains focus.
import { topHost } from './util.js';

const LAYOUTS = {
  abc: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  num: ['1234567890', "-/:;()$&@'", '.,?!"#%+'],
};

export function setupKeyboard(isEnabled) {
  const kb = document.getElementById('keyboard');
  let target = null, mode = 'abc', shift = true;

  const render = () => {
    const rows = LAYOUTS[mode].map((r) => [...r].map((k) => (shift && mode === 'abc' ? k.toUpperCase() : k)));
    kb.innerHTML = [
      `<div class="kr">${rows[0].map((k) => `<button data-k="${k}">${k}</button>`).join('')}<button class="wide" data-k="back" aria-label="Backspace">⌫</button></div>`,
      `<div class="kr">${rows[1].map((k) => `<button data-k="${k}">${k}</button>`).join('')}</div>`,
      `<div class="kr"><button class="wide${shift ? ' on' : ''}" data-k="shift" aria-label="Shift">⇧</button>${rows[2].map((k) => `<button data-k="${k}">${k}</button>`).join('')}<button class="wide" data-k="mode">${mode === 'abc' ? '123' : 'ABC'}</button></div>`,
      `<div class="kr"><button class="space" data-k=" ">space</button><button class="wide" data-k="done">Done</button></div>`,
    ].join('');
  };

  const insert = (text) => {
    const { selectionStart: s, selectionEnd: e } = target;
    if (target.maxLength >= 0 && target.value.length - ((e ?? 0) - (s ?? 0)) + text.length > target.maxLength) return; // setRangeText ignores maxlength
    target.setRangeText(text, s ?? target.value.length, e ?? target.value.length, 'end');
    target.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const hide = () => {
    kb.hidden = true;
    document.querySelectorAll('dialog.kb-open').forEach((d) => d.classList.remove('kb-open'));
  };

  // pointerdown + preventDefault keeps focus (and the caret) in the field.
  kb.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('button');
    ev.preventDefault();
    if (!b || !target) return;
    const k = b.dataset.k;
    if (k === 'back') {
      const { selectionStart: s, selectionEnd: e } = target;
      if (s === e && s > 0) target.setRangeText('', s - 1, e, 'end');
      else target.setRangeText('', s, e, 'end');
      target.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (k === 'shift') { shift = !shift; render(); }
    else if (k === 'mode') { mode = mode === 'abc' ? 'num' : 'abc'; render(); }
    else if (k === 'done') return; // handled on click, below
    else {
      insert(k);
      if (shift && mode === 'abc') { shift = false; render(); }
    }
  });

  // Hide on click, not pointerdown: hiding mid-tap would send the click to whatever is under the keyboard.
  kb.addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-k="done"]') || !target) return;
    target.blur();
    hide();
    target.dispatchEvent(new Event('change', { bubbles: true }));
  });

  document.addEventListener('focusin', (ev) => {
    const el = ev.target;
    if (!isEnabled() || !el.matches('input[type=text], input[type=search], input[type=url], input:not([type]), textarea')) return;
    target = el;
    mode = 'abc';
    shift = el.value.length === 0 && el.dataset.kb !== 'lower';
    render();
    const host = topHost();
    host.append(kb);
    if (host.tagName === 'DIALOG') host.classList.add('kb-open');
    kb.hidden = false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!document.activeElement?.matches?.('input, textarea')) hide();
  }, 50));
}
