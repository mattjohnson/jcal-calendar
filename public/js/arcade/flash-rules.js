// Flash card questions: { ask, answer, choices } as text; `clock` is [hour, minute] when the question is a picture.
const between = (a, b, r) => a + Math.floor(r() * (b - a + 1));
const time = (h, m) => `${h}:${String(m).padStart(2, '0')}`;

const KINDS = {
  add: (r) => { const a = between(1, 20, r), b = between(1, 20, r); return [`${a} + ${b}`, a + b]; },
  subtract: (r) => { const b = between(1, 12, r), n = between(0, 12, r); return [`${b + n} − ${b}`, n]; },
  times: (r) => { const a = between(2, 12, r), b = between(2, 12, r); return [`${a} × ${b}`, a * b]; },
  divide: (r) => { const b = between(2, 12, r), n = between(1, 12, r); return [`${b * n} ÷ ${b}`, n]; },
};
export function question(mode, random = Math.random) {
  const kind = mode === 'mix' ? [...Object.keys(KINDS), 'clock'][between(0, 4, random)] : mode;
  const options = new Set();
  let ask, answer, clock;
  if (kind === 'clock') {
    const hour = () => between(1, 12, random), minute = () => between(0, 11, random) * 5;
    clock = [hour(), minute()];
    ask = 'What time is it?';
    answer = time(...clock);
    options.add(answer);
    while (options.size < 4) options.add(random() < 0.5 ? time(clock[0], minute()) : time(hour(), clock[1]));
  } else {
    let n;
    [ask, n] = KINDS[kind](random);
    answer = String(n);
    options.add(answer);
    while (options.size < 4) { const near = n + between(-6, 6, random); if (near >= 0) options.add(String(near)); }
  }
  return { ask, answer, clock, choices: [...options].sort(() => random() - 0.5) };
}
