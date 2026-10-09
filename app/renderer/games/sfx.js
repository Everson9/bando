// Game sounds made on the fly with WebAudio (no files): short, soft, and quiet next to the call's
// voices. volume() returns 0..1 (0 when the user is deafened).
let ctx = null, idle = 0;
const ac = () => (ctx ||= new AudioContext());
// The audio device sleeps again 3 s after the last sound (an open context keeps it awake).
const rest = () => { clearTimeout(idle); idle = setTimeout(() => ctx?.state === 'running' && ctx.suspend(), 3000); };

function tone(freq, dur, { type = 'sine', gain = 0.2, slide = 0, at = 0 } = {}, vol) {
  const c = ac(), t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { gain = 0.2, freq = 1200, q = 1, at = 0 } = {}, vol) {
  const c = ac(), t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.value = gain * vol;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

const SOUNDS = {
  stroke: (v, s) => { noise(0.06, { gain: 0.5 * s, freq: 2600, q: 2 }, v); tone(520, 0.08, { type: 'triangle', gain: 0.15 * s, slide: 0.6 }, v); },
  rim: (v, s) => { tone(1250, 0.07, { type: 'triangle', gain: 0.16 * s, slide: 0.8 }, v); noise(0.04, { gain: 0.2 * s, freq: 3200, q: 4 }, v); },
  wall: (v, s) => { noise(0.08, { gain: 0.35 * s, freq: 500, q: 1.5 }, v); tone(180, 0.09, { type: 'triangle', gain: 0.12 * s, slide: 0.7 }, v); },
  post: (v, s) => tone(420, 0.25, { type: 'sine', gain: 0.18 * s, slide: 1.6 }, v),
  spin: (v, s) => { noise(0.1, { gain: 0.3 * s, freq: 900, q: 3 }, v); tone(260, 0.12, { type: 'square', gain: 0.05 * s, slide: 0.8 }, v); },
  ball: (v, s) => { tone(1500, 0.05, { type: 'sine', gain: 0.2 * s, slide: 0.7 }, v); noise(0.03, { gain: 0.25 * s, freq: 4200, q: 3 }, v); },
  portal: (v) => { tone(220, 0.35, { type: 'sine', gain: 0.14, slide: 4 }, v); tone(330, 0.3, { type: 'triangle', gain: 0.06, slide: 3, at: 0.05 }, v); },
  lava: (v) => { noise(0.45, { gain: 0.4, freq: 700, q: 0.7 }, v); tone(160, 0.4, { type: 'sawtooth', gain: 0.05, slide: 0.4 }, v); },
  boost: (v) => { tone(300, 0.22, { type: 'square', gain: 0.05, slide: 2.6 }, v); noise(0.18, { gain: 0.2, freq: 2400, q: 1 }, v); },
  // The demon swats the ball: a low growl and a thwack.
  demon: (v) => { tone(90, 0.45, { type: 'sawtooth', gain: 0.09, slide: 0.6 }, v); tone(70, 0.4, { type: 'square', gain: 0.05, slide: 0.8, at: 0.03 }, v); noise(0.09, { gain: 0.45, freq: 900, q: 1.2 }, v); },
  cup: (v) => { tone(300, 0.12, { type: 'sine', gain: 0.2, slide: 0.5 }, v); [660, 830, 990].forEach((f, i) => tone(f, 0.25, { type: 'triangle', gain: 0.12, at: 0.12 + i * 0.09 }, v)); },
  ace: (v) => [660, 830, 990, 1320].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.14, at: i * 0.09 }, v)),
  myTurn: (v) => { tone(740, 0.16, { type: 'triangle', gain: 0.13 }, v); tone(988, 0.22, { type: 'triangle', gain: 0.13, at: 0.12 }, v); },
  turn: (v) => tone(600, 0.14, { type: 'triangle', gain: 0.08 }, v),
  pass: (v) => { tone(440, 0.14, { type: 'triangle', gain: 0.1 }, v); tone(330, 0.2, { type: 'triangle', gain: 0.1, at: 0.11 }, v); },
  move: (v) => noise(0.05, { gain: 0.4, freq: 1800, q: 1.2 }, v),
  // A table opened in the call: a little fanfare so everyone notices.
  open: (v) => [523, 784, 659, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.12, at: i * 0.08 }, v)),
  start: (v) => { tone(392, 0.12, { type: 'square', gain: 0.05 }, v); tone(784, 0.3, { type: 'triangle', gain: 0.13, at: 0.12 }, v); },
  win: (v) => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.13, at: i * 0.12 }, v)),
};
// A sound never repeats faster than this (owner, 09/10: at the end of a game one kept repeating):
// hits may come quickly, notices and fanfares can't loop.
const IMPACT = new Set(['wall', 'post', 'spin', 'rim', 'stroke', 'move', 'ball']);
const lastAt = {};
// strength 0..1 scales the impact sounds by how hard the ball hit.
export function sfx(name, volume, strength = 1) {
  const v = volume();
  if (!v || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (lastAt[name] ?? -1e9) < (IMPACT.has(name) ? 80 : 1500)) return;
  lastAt[name] = now;
  try { if (ac().state === 'suspended') ac().resume(); SOUNDS[name](v, Math.max(0.25, Math.min(1, strength))); rest(); } catch {}
}
