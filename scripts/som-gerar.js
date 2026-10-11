// Synthesizes the fighting game's sound effects and music loops from code (no samples, no external service).
// Usage: node scripts/som-gerar.js [sfx|musica]     (no argument = both)
// Output: assets/jogo-luta/som/{sfx,musica}/<nome>.wav, then .ogg via ffmpeg when it is on PATH.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SR = 44100;
const OUT = path.join(__dirname, '..', 'assets/jogo-luta/som');
const TAU = Math.PI * 2;

// ---------- primitives ----------
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function osc(type, phase) {
  const p = phase - Math.floor(phase);
  switch (type) {
    case 'sine': return Math.sin(TAU * p);
    case 'square': return p < 0.5 ? 1 : -1;
    case 'pulse25': return p < 0.25 ? 1 : -1;
    case 'saw': return 2 * p - 1;
    case 'tri': return 1 - 4 * Math.abs(p - 0.5);
    default: return rnd();
  }
}

// Render a voice: freq(t) and amp(t) are functions of time in seconds.
function voice(out, start, dur, type, freq, amp, opts = {}) {
  let phase = 0, lp = 0, hp = 0, prev = 0;
  const s0 = Math.floor(start * SR), n = Math.floor(dur * SR);
  for (let i = 0; i < n && s0 + i < out.length; i++) {
    const t = i / SR;
    phase += freq(t) / SR;
    let x = osc(type, phase);
    if (opts.detune) x = 0.5 * x + 0.5 * osc(type, phase * (1 + opts.detune));
    if (opts.lp) { const c = typeof opts.lp === 'function' ? opts.lp(t) : opts.lp; const a = clamp(TAU * c / SR, 0, 1); lp += a * (x - lp); x = lp; }
    if (opts.hp) { const a = clamp(TAU * opts.hp / SR, 0, 1); hp += a * (x - hp); x = x - hp; }
    if (opts.drive) x = Math.tanh(x * opts.drive);
    if (opts.crush) { x = Math.round(x * opts.crush) / opts.crush; }
    prev = x;
    out[s0 + i] += x * amp(t);
  }
}

const env = (a, d, s, r, dur) => (t) => t < a ? t / a : t < a + d ? 1 - (1 - s) * (t - a) / d : t < dur - r ? s : Math.max(0, s * (dur - t) / r);
const expo = (k) => (t) => Math.exp(-t * k);
const sweep = (f0, f1, k) => (t) => f1 + (f0 - f1) * Math.exp(-t * k);
const lin = (f0, f1, dur) => (t) => f0 + (f1 - f0) * Math.min(1, t / dur);

function reverb(x, mix = 0.25, size = 1) {
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.floor(d * size));
  const out = new Float32Array(x.length);
  for (const d of combs) {
    const line = new Float32Array(d); let idx = 0, f = 0;
    for (let i = 0; i < x.length; i++) {
      const y = line[idx]; f = y * 0.8 + f * 0.2; line[idx] = x[i] + f * 0.82; idx = (idx + 1) % d; out[i] += y / combs.length;
    }
  }
  for (const d of [225, 556]) {
    const line = new Float32Array(d); let idx = 0;
    for (let i = 0; i < out.length; i++) { const b = line[idx]; const y = -out[i] + b; line[idx] = out[i] + b * 0.5; idx = (idx + 1) % d; out[i] = y; }
  }
  for (let i = 0; i < x.length; i++) x[i] = x[i] * (1 - mix) + out[i] * mix * 2;
  return x;
}

function finish(x, peak = 0.89) {
  let m = 0; for (const v of x) m = Math.max(m, Math.abs(v));
  const g = m > 0 ? peak / m : 1;
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g * 1.1) / Math.tanh(1.1);
  const fade = Math.min(x.length, Math.floor(0.004 * SR));
  for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade;
  return x;
}

function writeWav(file, x) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(clamp(x[i], -1, 1) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}

// ---------- sound effects ----------
const thump = (o, at, f0, f1, dur, vol = 1) => voice(o, at, dur, 'sine', sweep(f0, f1, 30), (t) => vol * Math.exp(-t * 9 / dur));
const noiseHit = (o, at, dur, lp, vol = 1, hp) => voice(o, at, dur, 'noise', () => 0, (t) => vol * Math.exp(-t * 7 / dur), { lp, hp });

const SFX = {
  'soco-leve': () => { const o = buf(0.25); noiseHit(o, 0, 0.12, 3500, 0.8, 300); thump(o, 0, 220, 90, 0.18, 0.9); return o; },
  'soco-forte': () => { const o = buf(0.5); noiseHit(o, 0, 0.25, 2500, 1, 120); thump(o, 0, 160, 45, 0.45, 1.2); voice(o, 0, 0.3, 'square', sweep(120, 40, 20), expo(14), { lp: 900, drive: 3 }); return reverb(o, 0.12, 0.6); },
  'chute-leve': () => { const o = buf(0.3); noiseHit(o, 0, 0.15, 2800, 0.8, 250); thump(o, 0, 180, 70, 0.22, 1); return o; },
  'chute-forte': () => { const o = buf(0.6); noiseHit(o, 0, 0.3, 2000, 1, 100); thump(o, 0, 140, 38, 0.55, 1.3); voice(o, 0.01, 0.35, 'saw', sweep(100, 35, 15), expo(10), { lp: 700, drive: 4 }); return reverb(o, 0.15, 0.7); },
  'bloqueio': () => { const o = buf(0.3); noiseHit(o, 0, 0.08, 8000, 0.7, 2500); [1200, 1873, 2650].forEach((f) => voice(o, 0, 0.25, 'sine', () => f, expo(22), {})); thump(o, 0, 300, 150, 0.08, 0.5); return o; },
  'whoosh-leve': () => { const o = buf(0.25); voice(o, 0, 0.22, 'noise', () => 0, env(0.08, 0.05, 0.5, 0.09, 0.22), { lp: lin(800, 4000, 0.22), hp: 400 }); return o; },
  'whoosh-forte': () => { const o = buf(0.4); voice(o, 0, 0.38, 'noise', () => 0, env(0.15, 0.05, 0.6, 0.18, 0.38), { lp: lin(400, 3000, 0.38), hp: 150 }); return o; },
  'pulo': () => { const o = buf(0.25); voice(o, 0, 0.2, 'noise', () => 0, expo(16), { lp: 2500, hp: 600 }); voice(o, 0, 0.12, 'sine', lin(250, 500, 0.12), expo(20)); return o; },
  'aterrissar': () => { const o = buf(0.35); thump(o, 0, 120, 50, 0.3, 1); noiseHit(o, 0, 0.25, 1200, 0.6, 80); return o; },
  'queda-chao': () => { const o = buf(0.9); thump(o, 0, 110, 35, 0.6, 1.3); noiseHit(o, 0, 0.5, 900, 0.8, 60); thump(o, 0.22, 90, 40, 0.3, 0.6); noiseHit(o, 0.22, 0.3, 700, 0.4); return reverb(o, 0.2, 0.8); },
  'ko': () => { const o = buf(2.2); thump(o, 0, 90, 28, 1.4, 1.5); noiseHit(o, 0, 1.0, 1500, 1, 40); voice(o, 0, 1.6, 'saw', lin(400, 60, 1.6), expo(2), { lp: 1200, detune: 0.01 }); return reverb(o, 0.35, 1.2); },
  'super-ativacao': () => { const o = buf(1.4); voice(o, 0, 1.2, 'saw', (t) => 110 * Math.pow(2, t * 2.5), env(0.05, 0.3, 0.7, 0.4, 1.2), { lp: (t) => 600 + t * 4000, detune: 0.012 }); [0, 4, 7, 12].forEach((n, i) => voice(o, 0.6 + i * 0.07, 0.7, 'tri', () => midi(84 + n), expo(5))); return reverb(o, 0.3, 1); },
  'projetil': () => { const o = buf(0.5); voice(o, 0, 0.4, 'square', sweep(1800, 300, 8), expo(6), { lp: 3000 }); voice(o, 0, 0.4, 'noise', () => 0, expo(9), { lp: 2000, hp: 800 }); return o; },
  'explosao': () => { const o = buf(1.6); voice(o, 0, 1.4, 'noise', () => 0, expo(3), { lp: lin(3000, 300, 1.4) }); thump(o, 0, 80, 25, 1.0, 1.5); return reverb(o, 0.3, 1.1); },
  'carregar-energia': () => { const o = buf(1.2); voice(o, 0, 1.2, 'saw', (t) => 80 + t * 300 + 20 * Math.sin(TAU * 12 * t), env(0.2, 0, 1, 0.1, 1.2), { lp: (t) => 300 + t * 2500, detune: 0.02 }); return o; },
  'teleporte': () => { const o = buf(0.5); voice(o, 0, 0.45, 'sine', (t) => 300 + 2400 * Math.sin(Math.PI * t / 0.45) + 60 * Math.sin(TAU * 30 * t), env(0.02, 0.1, 0.6, 0.15, 0.45)); voice(o, 0, 0.45, 'noise', () => 0, expo(8), { lp: 6000, hp: 3000 }); return reverb(o, 0.25, 0.6); },
  'menu-mover': () => { const o = buf(0.08); voice(o, 0, 0.07, 'pulse25', () => 880, expo(40), { lp: 5000 }); return o; },
  'menu-confirmar': () => { const o = buf(0.3); voice(o, 0, 0.1, 'square', () => midi(76), expo(25), { lp: 5000 }); voice(o, 0.08, 0.2, 'square', () => midi(83), expo(14), { lp: 5000 }); return o; },
  'menu-voltar': () => { const o = buf(0.25); voice(o, 0, 0.1, 'square', () => midi(76), expo(25), { lp: 4000 }); voice(o, 0.07, 0.15, 'square', () => midi(69), expo(16), { lp: 4000 }); return o; },
  'menu-erro': () => { const o = buf(0.3); voice(o, 0, 0.25, 'saw', () => 110, env(0.005, 0.05, 0.6, 0.1, 0.25), { lp: 1500, drive: 2 }); return o; },
  'selecionar-lutador': () => { const o = buf(0.9); [60, 64, 67, 72].forEach((n) => voice(o, 0, 0.8, 'saw', () => midi(n), env(0.005, 0.2, 0.4, 0.5, 0.8), { lp: (t) => 4000 * Math.exp(-t * 3) + 400, detune: 0.008 })); thump(o, 0, 150, 50, 0.3, 0.8); return reverb(o, 0.3, 0.9); },
  'relogio-tick': () => { const o = buf(0.05); voice(o, 0, 0.04, 'noise', () => 0, expo(120), { hp: 3000 }); voice(o, 0, 0.03, 'sine', () => 2000, expo(150)); return o; },
  'tempo-acabando': () => { const o = buf(0.25); voice(o, 0, 0.2, 'square', () => 1320, env(0.002, 0.02, 0.8, 0.05, 0.2), { lp: 6000 }); return o; },
  'round-comeca': () => { const o = buf(3); [[110, 1], [176.4, 0.6], [271, 0.4], [393, 0.3], [524, 0.2]].forEach(([f, a]) => voice(o, 0, 3, 'sine', () => f, (t) => a * Math.exp(-t * 1.2) * (1 + 0.1 * Math.sin(TAU * 5 * t)))); noiseHit(o, 0, 0.2, 2000, 0.5); return reverb(o, 0.3, 1.3); },
  'vitoria-jingle': () => { const o = buf(3.2); const notes = [[72, 0, 0.18], [72, 0.2, 0.18], [72, 0.4, 0.18], [76, 0.6, 0.5], [74, 1.15, 0.18], [76, 1.35, 0.18], [79, 1.55, 1.4]];
    notes.forEach(([n, at, d]) => { voice(o, at, d + 0.3, 'square', () => midi(n), env(0.01, 0.1, 0.6, 0.3, d + 0.3), { lp: 4500 }); voice(o, at, d + 0.3, 'tri', () => midi(n - 12), env(0.01, 0.1, 0.7, 0.3, d + 0.3)); });
    [48, 55, 52, 55].forEach((n, i) => voice(o, i * 0.6, 0.6, 'tri', () => midi(n), env(0.01, 0.1, 0.7, 0.2, 0.6))); voice(o, 1.55, 1.5, 'saw', () => midi(55), env(0.05, 0.3, 0.5, 0.8, 1.5), { lp: 1500, detune: 0.01 }); return reverb(o, 0.25, 1); },
  'derrota': () => { const o = buf(2.2); [[67, 0], [66, 0.35], [65, 0.7], [64, 1.05]].forEach(([n, at]) => voice(o, at, at === 1.05 ? 1.1 : 0.4, 'tri', (t) => midi(n) * (1 + 0.01 * Math.sin(TAU * 6 * t)), env(0.01, 0.1, 0.7, 0.2, at === 1.05 ? 1.1 : 0.4))); return reverb(o, 0.3, 1); },
  'torcida': () => { const o = buf(4); for (let k = 0; k < 6; k++) { const f = 300 + k * 250; voice(o, 0, 4, 'noise', () => 0, (t) => 0.4 * (0.7 + 0.3 * Math.sin(TAU * (0.3 + k * 0.17) * t + k)), { lp: f + 300, hp: f }); } return reverb(o, 0.4, 1.4); },
  'combo-ding': () => { const o = buf(0.6); [88, 95].forEach((n, i) => voice(o, i * 0.06, 0.5, 'sine', () => midi(n), expo(7))); return reverb(o, 0.2, 0.5); },
};

// ---------- music (tiny sequencer) ----------
// A pattern string has one token per step; '.' = rest, '-' = hold, otherwise a note like C3, F#4, Bb2.
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function parse(tok) {
  const m = tok.match(/^([A-G])([#b]?)(-?\d)$/); if (!m) return null;
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
function seq(out, pattern, bpm, stepsPerBeat, play, offset = 0) {
  const toks = pattern.trim().split(/\s+/); const step = 60 / bpm / stepsPerBeat;
  for (let i = 0; i < toks.length; i++) {
    const n = parse(toks[i]); if (n === null) continue;
    let len = 1; while (toks[i + len] === '-') len++;
    play(out, offset + i * step, len * step, n);
  }
  return toks.length * step;
}
const drum = {
  kick: (o, at) => thump(o, at, 150, 45, 0.3, 1.1),
  snare: (o, at) => { noiseHit(o, at, 0.18, 6000, 0.6, 1200); voice(o, at, 0.1, 'tri', sweep(330, 180, 30), expo(30)); },
  hat: (o, at) => noiseHit(o, at, 0.04, 12000, 0.25, 7000),
  open: (o, at) => noiseHit(o, at, 0.2, 12000, 0.2, 6000),
  zabumba: (o, at) => thump(o, at, 110, 60, 0.28, 0.9),
  bacalhau: (o, at) => noiseHit(o, at, 0.05, 5000, 0.3, 2500),
  triangulo: (o, at, open) => [4200, 6100, 8400].forEach((f) => voice(o, at, open ? 0.35 : 0.06, 'sine', () => f, expo(open ? 9 : 60))),
};
function drums(o, pat, bpm, spb, bars, offset = 0) {
  const step = 60 / bpm / spb;
  for (let b = 0; b < bars; b++) {
    for (const [name, p] of Object.entries(pat)) {
      const toks = p.replace(/\s+/g, '').split('');
      toks.forEach((c, i) => { if (c === 'x') drum[name](o, offset + (b * toks.length + i) * step); if (c === 'o') drum[name](o, offset + (b * toks.length + i) * step, true); });
    }
  }
}
const inst = {
  bass: (o, at, d, n) => voice(o, at, d, 'saw', () => midi(n), env(0.005, 0.08, 0.7, 0.05, d), { lp: 700, drive: 1.5 }),
  lead: (o, at, d, n) => voice(o, at, d, 'square', (t) => midi(n) * (1 + 0.006 * Math.sin(TAU * 5.5 * Math.max(0, t - 0.15))), env(0.01, 0.1, 0.6, 0.06, d), { lp: 3500 }),
  pluck: (o, at, d, n) => voice(o, at, Math.min(d, 0.4), 'pulse25', () => midi(n), expo(9), { lp: 3000 }),
  pad: (o, at, d, n) => voice(o, at, d, 'saw', () => midi(n), env(0.3, 0.2, 0.6, 0.3, d), { lp: 1400, detune: 0.01 }),
  sanfona: (o, at, d, n) => voice(o, at, d, 'saw', (t) => midi(n) * (1 + 0.004 * Math.sin(TAU * 6 * t)), env(0.03, 0.1, 0.75, 0.05, d), { lp: 2200, detune: 0.006 }),
  arp: (o, at, d, n) => voice(o, at, Math.min(d, 0.25), 'tri', () => midi(n), expo(12)),
};
function chordPad(o, chords, bpm, beatsPer, offset = 0) {
  const len = 60 / bpm * beatsPer;
  chords.forEach((c, i) => c.forEach((n) => inst.pad(o, offset + i * len, len, n)));
}
const rep = (s, k) => Array(k).fill(s).join(' ');

const MUSIC = {
  // synthwave menu, 100 bpm, Am - F - C - G
  'menu': () => { const bpm = 100, bars = 16, o = buf(60 / bpm * 4 * bars + 2);
    const ch = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    for (let k = 0; k < 4; k++) chordPad(o, ch, bpm, 4, k * 60 / bpm * 16);
    seq(o, rep('A1 - A2 A1 . A1 A2 . F1 - F2 F1 . F1 F2 . C2 - C3 C2 . C2 C3 . G1 - G2 G1 . G1 G2 .', 4), bpm, 2, inst.bass);
    seq(o, rep('A4 C5 E5 C5 A4 C5 E5 C5 F4 A4 C5 A4 F4 A4 C5 A4 C4 E4 G4 E4 C4 E4 G4 E4 G4 B4 D5 B4 G4 B4 D5 B4', 4), bpm, 2, inst.arp);
    seq(o, '. . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . E5 - - - D5 - C5 - D5 - - - - - . . C5 - - - B4 - A4 - B4 - - - G4 - - - E5 - - - D5 - C5 - D5 - - - E5 - G5 - A5 - - - - - - - G5 - - - - - - - . . . . . . . .', bpm, 2, inst.lead);
    drums(o, { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' }, bpm, 4, bars);
    return reverb(o, 0.2, 1); },
  // character select, 128 bpm, driving Em
  'selecao': () => { const bpm = 128, bars = 16, o = buf(60 / bpm * 4 * bars + 2);
    seq(o, rep('E1 E2 E1 E2 E1 E2 E1 E2 C1 C2 C1 C2 D1 D2 D1 D2', 8), bpm, 2, inst.bass);
    chordPad(o, rep('x', 4).split(' ').flatMap(() => [[52, 55, 59], [48, 52, 55], [50, 54, 57], [52, 55, 59]]), bpm, 4);
    seq(o, rep('B4 . E5 . G5 . E5 . B4 . E5 . F#5 . D5 .', 8), bpm, 2, inst.pluck);
    drums(o, { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bpm, 4, bars);
    return reverb(o, 0.15, 0.8); },
  // battle 1, 150 bpm rock-synth in Dm
  'luta-1': () => { const bpm = 150, bars = 32, o = buf(60 / bpm * 4 * bars + 2);
    const riff = 'D2 D2 . D2 F2 . D2 G2 D2 D2 . D2 A2 . G2 F2 Bb1 Bb1 . Bb1 C2 . Bb1 C2 C2 C2 . C2 E2 . C2 A1';
    seq(o, rep(riff, 8), bpm, 4, (o2, at, d, n) => { inst.bass(o2, at, d, n); voice(o2, at, d, 'square', () => midi(n + 12), env(0.005, 0.05, 0.5, 0.03, d), { lp: 1800, drive: 2 }); });
    const mel = 'A4 - - - G4 - F4 - E4 - D4 - E4 - F4 - G4 - - - F4 - E4 - C4 - - - E4 - - - A4 - - - C5 - D5 - E5 - D5 - C5 - A4 - G4 - - - A4 - Bb4 - C5 - - - E5 - - - D5 - - - - - - - - - - - . . . .';
    seq(o, '. '.repeat(128) + mel + ' ' + mel, bpm, 2, inst.lead);
    drums(o, { kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bpm, 4, bars);
    return reverb(o, 0.12, 0.7); },
  // battle 2, forró/baião groove (fits the Brazilian cast), 140 bpm in G mixolydian
  'luta-2': () => { const bpm = 140, bars = 32, o = buf(60 / bpm * 4 * bars + 2);
    drums(o, { zabumba: 'x..x..x.x..x..x.', bacalhau: '..x...x...x...x.', triangulo: 'xxoxxxoxxxoxxxox' }, bpm, 4, bars);
    seq(o, rep('G1 - . D2 - . G1 . G1 - . D2 - . F1 . C2 - . G2 - . C2 . D2 - . A1 - . D2 .', 8), bpm, 4, inst.bass);
    const a = 'G4 B4 D5 - E5 D5 B4 - G4 B4 D5 E5 F5 - E5 D5 C5 - E5 - G5 F5 E5 - D5 C5 B4 A4 B4 - - - G4 B4 D5 - E5 D5 B4 - G4 B4 D5 E5 F5 - E5 D5 C5 D5 E5 C5 A4 - B4 C5 A4 F#4 G4 - - - . . . .';
    seq(o, '. '.repeat(32) + a + ' ' + a + ' ' + a, bpm, 2, inst.sanfona);
    chordPad(o, rep('x', 8).split(' ').flatMap(() => [[55, 59, 62], [53, 57, 60], [48, 52, 55], [50, 54, 57]]), bpm, 4);
    return reverb(o, 0.12, 0.7); },
  // victory loop, 120 bpm in C
  'vitoria': () => { const bpm = 120, bars = 8, o = buf(60 / bpm * 4 * bars + 2);
    chordPad(o, [[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55], [45, 48, 52], [53, 57, 60], [55, 59, 62], [48, 52, 55]], bpm, 4);
    seq(o, 'C5 - E5 - G5 - - - A5 - G5 - F5 - - - D5 - E5 - F5 - G5 - E5 - - - C5 - - - C5 - E5 - G5 - - - A5 - C6 - A5 - - - G5 - F5 - D5 - B4 - C5 - - - - - - -', bpm, 2, inst.lead);
    seq(o, rep('C2 . G2 . C2 . G2 .', 1) + ' ' + rep('F1 . C2 . F1 . C2 .', 1) + ' ' + rep('G1 . D2 . G1 . D2 .', 1) + ' ' + rep('C2 . G2 . C2 . G2 .', 1) + ' ' + 'A1 . E2 . A1 . E2 . F1 . C2 . F1 . C2 . G1 . D2 . G1 . D2 . C2 . G2 . C2 - - -', bpm, 2, inst.bass);
    drums(o, { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bpm, 4, bars);
    return reverb(o, 0.2, 1); },
};

// ---------- run ----------
function toOgg(wav) {
  const ogg = wav.replace(/\.wav$/, '.ogg');
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '5', ogg]);
  return r.status === 0;
}
const what = process.argv[2];
let n = 0;
for (const [group, table] of [['sfx', SFX], ['musica', MUSIC]]) {
  if (what && what !== group) continue;
  for (const [name, fn] of Object.entries(table)) {
    seed = 1234567 + name.length * 7919;
    const file = path.join(OUT, group, name + '.wav');
    writeWav(file, finish(fn(), group === 'musica' ? 0.8 : 0.89));
    const ogg = toOgg(file);
    console.log(`${group}/${name} ${ogg ? '(+ogg)' : ''}`);
    n++;
  }
}
console.log(`${n} sons em ${path.relative(process.cwd(), OUT)}`);
