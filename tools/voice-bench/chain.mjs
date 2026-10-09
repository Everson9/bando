// Offline AudioWorklet runner.
//   node chain.mjs <src_dir_with_.f32> <out_dir> <stage,stage,...>
// Feeds 128-sample render quanta at 48 kHz exactly like the AudioWorklet thread does
// (the denoisers buffer them into their own 10 ms / 16 ms frames internally) and times
// every process() call per stage. State is reset per file.
//
// Stages:
//   rnnoise       Bando's vendored RNNoise worklet (app/renderer/vendor/noise, sapphi 0.4.1)
//   rnnoise_vad   same, but the VAD probability returned by rnnoise_process_frame is kept
//   hardgate      Bando's vendored noise gate (-50 open / -56 close dBFS, hold 220 ms)
//   softgate_vad  ramped gate keyed by RNNoise VAD (5 ms attack, 200 ms release, -25 dB floor)
//   softgate_rms  same ramps, keyed by block RMS with hysteresis
//   hpf           biquad high-pass 90 Hz Q 0.7 (== WebAudio BiquadFilterNode 'highpass')
//   gtcrn         GTCRN worklet from @sapphi-red/web-noise-suppressor 0.4.1 (48 kHz mode)
//   speex         Speex preprocessor worklet from the same package
//   dfn3 | dfn3_lim<N>  DeepFilterNet3 worklet from deepfilternet3-noise-filter (WASM), atten limit N dB
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const VENDOR = path.join(REPO, 'app/renderer/vendor/noise');
const PKG = path.join(HERE, 'node_modules/@sapphi-red/web-noise-suppressor/dist');
const DL = path.join(HERE, 'work/dl');
const SR = 48000, B = 128;

const ab = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

function loadWorklet(code, opts) {
  let Cls;
  const ctx = {
    console, WebAssembly, Float32Array, Float64Array, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array,
    BigInt64Array, BigUint64Array, ArrayBuffer, SharedArrayBuffer, DataView, Math, Error, TypeError, RangeError, Object, Array,
    Promise, URL, setTimeout, clearTimeout, TextDecoder, TextEncoder, performance, Number, String, Symbol, Map, Set, WeakMap,
    JSON, Reflect, BigInt, Atomics, queueMicrotask,
    sampleRate: SR, currentFrame: 0, currentTime: 0,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {}, addEventListener() {}, start() {}, onmessage: null }; } },
    registerProcessor: (n, c) => { Cls = c; },
  };
  ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(code.replace(/^export .*$/mg, '').split('import.meta.url').join('"file:///x/"'), ctx);
  return { proc: new Cls({ processorOptions: opts, numberOfInputs: 1, numberOfOutputs: 1 }), ctx };
}
async function ready(p, key = 'processor') {
  for (let i = 0; i < 500 && !p[key]; i++) await new Promise((r) => setTimeout(r, 10));
  if (!p[key]) throw new Error('worklet init failed');
}
const shared = { vad: 0, gN: 0, gOpen: 0 };
const dfnCache = {};

function rnnoiseCode(withVad) {
  let code = fs.readFileSync(path.join(VENDOR, 'rnnoiseWorklet.js'), 'utf8');
  if (withVad) {
    const n = code.split('t.processFrame(e)').length - 1;
    if (n !== 1) throw new Error('VAD patch point not found exactly once (' + n + ')');
    code = code.replace('t.processFrame(e)', '(globalThis.__vad=t.processFrame(e))');
  }
  return code;
}

async function makeStage(s) {
  if (s === 'rnnoise' || s === 'rnnoise_vad') {
    const wasm = ab(path.join(VENDOR, simd ? 'rnnoise_simd.wasm' : 'rnnoise.wasm'));
    const { proc, ctx } = loadWorklet(rnnoiseCode(s === 'rnnoise_vad'), { maxChannels: 1, wasmBinary: wasm });
    await ready(proc);
    return { name: s, run: (i, o) => { proc.process([[i]], [[o]], {}); if (ctx.__vad !== undefined) shared.vad = ctx.__vad; } };
  }
  // The app's own gate (app/renderer/noise/vadGateWorklet.js) exactly as shipped: appvadgate[_<floorDb>[_<openDb>]].
  if (s === 'appvadgate' || s.startsWith('appvadgate_')) {
    const [, floorDb, openDb] = s.split('_').map(Number);
    const code = fs.readFileSync(path.join(HERE, '..', '..', 'app', 'renderer', 'noise', 'vadGateWorklet.js'), 'utf8');
    const opts = {}; if (Number.isFinite(floorDb)) opts.floorDb = floorDb; if (Number.isFinite(openDb)) opts.openDb = openDb;
    const { proc, ctx } = loadWorklet(code, opts);
    return { name: s, run: (i, o) => { ctx.__bandoVad = shared.vad; proc.process([[i]], [[o]], {}); shared.gN++; if (proc.open) shared.gOpen++; } };
  }
  if (s === 'hardgate') {
    const { proc } = loadWorklet(fs.readFileSync(path.join(VENDOR, 'noiseGateWorklet.js'), 'utf8'),
      { openThreshold: -50, closeThreshold: -56, holdMs: 220, maxChannels: 1 });
    return { name: s, run: (i, o) => proc.process([[i]], [[o]], {}) };
  }
  if (s === 'gtcrn' || s === 'speex') {
    const { proc } = loadWorklet(fs.readFileSync(path.join(PKG, s, 'workletProcessor.js'), 'utf8'),
      { maxChannels: 1, wasmBinary: ab(path.join(PKG, s + '.wasm')) });
    await ready(proc);
    return { name: s, run: (i, o) => proc.process([[i]], [[o]], {}) };
  }
  if (s.startsWith('dfn3')) {
    const lim = s === 'dfn3' ? 100 : Number(s.slice(8));
    const dist = fs.readFileSync(path.join(HERE, 'node_modules/deepfilternet3-noise-filter/dist/index.js'), 'utf8');
    const i0 = dist.indexOf('var workletCode = ') + 18; let j = i0 + 1;
    while (!(dist.charCodeAt(j) === 34 && dist.charCodeAt(j - 1) !== 92)) j++;
    const code = JSON.parse(dist.slice(i0, j + 1));
    const { proc } = loadWorklet(code, {
      // compile the 16 MB wasm once per process, not once per file
      wasmModule: (dfnCache.mod ||= await WebAssembly.compile(fs.readFileSync(path.join(DL, 'df_bg.wasm')))),
      modelBytes: (dfnCache.model ||= ab(path.join(DL, 'DeepFilterNet3_onnx.tar.gz'))).slice(0), suppressionLevel: lim,
    });
    if (!proc.isInitialized) throw new Error('dfn3 init failed (worklet would silently pass audio through)');
    return { name: s, run: (i, o) => proc.process([[i]], [[o]], {}) };
  }
  if (s === 'hpf') {
    const f0 = 90, Q = 0.7, w = 2 * Math.PI * f0 / SR, al = Math.sin(w) / (2 * Q), c = Math.cos(w);
    const b0 = (1 + c) / 2, b1 = -(1 + c), b2 = (1 + c) / 2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return { name: s, run: (i, o) => { for (let k = 0; k < i.length; k++) { const x = i[k]; const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; o[k] = y; } } };
  }
  // softgate_vad / softgate_rms use the defaults below; tuned variants are spelled
  //   sgv_<open>_<close>_<holdMs>_<floorDb>   (VAD-keyed, thresholds are probabilities)
  //   sgr_<openDb>_<closeDb>_<holdMs>_<floorDb> (RMS-keyed, thresholds in dBFS)
  if (s === 'softgate_vad' || s === 'softgate_rms' || s.startsWith('sgv_') || s.startsWith('sgr_')) {
    let kind, pOpen, pClose, holdMs, floorDb;
    if (s.startsWith('sg')) { const p = s.split('_'); kind = p[0] === 'sgv' ? 'vad' : 'rms'; [pOpen, pClose, holdMs, floorDb] = p.slice(1).map(Number); }
    else { kind = s.slice(9); holdMs = 200; floorDb = -25; [pOpen, pClose] = kind === 'vad' ? [0.6, 0.35] : [-50, -56]; }
    const floor = 10 ** (floorDb / 20), aAtt = Math.exp(-1 / (0.005 * SR)), aRel = Math.exp(-1 / (0.2 * SR));
    const holdBlocks = Math.round(holdMs / 1000 * SR / B); let open = false, hold = 0, g = floor;
    return { name: s, run: (i, o) => {
      let act;
      if (kind === 'vad') act = open ? shared.vad > pClose : shared.vad > pOpen;
      else { let e = 0; for (const x of i) e += x * x; const db = 10 * Math.log10(e / i.length + 1e-12); act = open ? db > pClose : db > pOpen; }
      if (act) { open = true; hold = holdBlocks; } else if (hold > 0) hold--; else open = false;
      shared.gN++; if (open) shared.gOpen++;
      const tgt = open ? 1 : floor;
      for (let k = 0; k < i.length; k++) { const a = tgt > g ? aAtt : aRel; g = tgt + (g - tgt) * a; o[k] = i[k] * g; }
    } };
  }
  // Our own mic AGCs (not in the app any more), gate at the default -50 dB:
  //   bagc                the 0.2.33 AGC (agc_0233.js: background cut, max +36; never shipped, the app
  //                       went back to the browser AGC + RNNoise on 08/10)
  //   bagc_n<N>_c<C>      same, NEAR_DB=N and BG_CUT_DB=C (n200 = background cut off)
  //   agc0232             the AGC shipped in 0.2.32 (agc_0232.js: no background cut, max +24 dB)
  if (s === 'bagc' || s.startsWith('bagc_') || s === 'agc0232') {
    let code = fs.readFileSync(s === 'agc0232' ? path.join(HERE, 'agc_0232.js') : path.join(HERE, 'agc_0233.js'), 'utf8');
    const m = /^bagc_n(\d+)_c(\d+)$/.exec(s);
    if (m) {
      if (!/NEAR_DB = \d+/.test(code) || !/BG_CUT_DB = \d+/.test(code)) throw new Error('bagc patch points not found');
      code = code.replace(/NEAR_DB = \d+/, `NEAR_DB = ${m[1]}`).replace(/BG_CUT_DB = \d+/, `BG_CUT_DB = ${m[2]}`);
    }
    const { proc } = loadWorklet(code, { gateDb: -50 });
    return { name: s, run: (i, o) => proc.process([[i]], [[o]], {}) };
  }
  throw new Error('unknown stage ' + s);
}

const [, , srcDir, outDir, chainArg] = process.argv;
fs.mkdirSync(outDir, { recursive: true });
const names = fs.readdirSync(srcDir).filter((f) => f.endsWith('.f32')).sort();
const stageNames = chainArg.split(',');
const times = stageNames.map(() => []);
let vadSeen = false; const gate = {};
for (const f of names) {
  shared.vad = 0; shared.gN = 0; shared.gOpen = 0;
  const stages = [];
  for (const s of stageNames) stages.push(await makeStage(s));
  const buf = fs.readFileSync(path.join(srcDir, f));
  const x = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const nb = Math.floor(x.length / B); const y = new Float32Array(nb * B);
  let a = new Float32Array(B), b = new Float32Array(B);
  for (let k = 0; k < nb; k++) {
    a.set(x.subarray(k * B, k * B + B));
    for (let j = 0; j < stages.length; j++) {
      b.fill(0);
      const t = performance.now(); stages[j].run(a, b); const d = performance.now() - t;
      if (k >= 200) times[j].push(d);   // skip warm-up (JIT, first frames)
      [a, b] = [b, a];
    }
    if (shared.vad > 0) vadSeen = true;
    y.set(a, k * B);
  }
  fs.writeFileSync(path.join(outDir, f), Buffer.from(y.buffer));
  if (shared.gN) gate[f.slice(0, -4)] = shared.gOpen / shared.gN;
}
if (stageNames.includes('rnnoise_vad') && !vadSeen) throw new Error('VAD never > 0: patch did not take effect');
const per = stageNames.map((name, j) => {
  const t = times[j].slice().sort((p, q) => p - q); const sum = t.reduce((p, q) => p + q, 0);
  return { stage: name, ms_per_10ms: +(sum / t.length * (480 / B)).toFixed(4),
    p99_block_ms: +t[Math.floor(t.length * 0.99)].toFixed(4), worst_block_ms: +t[t.length - 1].toFixed(4), block_budget_ms: +(1000 * B / SR).toFixed(3) };
});
fs.writeFileSync(path.join(outDir, '_timing.json'), JSON.stringify(per));
if (Object.keys(gate).length) fs.writeFileSync(path.join(outDir, '_gate.json'), JSON.stringify(gate));
console.log(path.basename(outDir), JSON.stringify(per));
