// The new mic gate in real Chromium (Electron): speech + keyboard clicks (from tools/voice-bench,
// run `python keyboard.py current_rec` there first) rendered offline through the app's two chains:
//   today:  RNNoise (vendor) -> loudness gate (-50/-56, hold 220 ms)
//   new:    RNNoise (noise/rnnoiseVadWorklet.js) -> voice gate (noise/vadGateWorklet.js)
// Reports the clicks left in the speaker's pauses (vs the speech) and the speech level kept.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/vadgate-electron.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const W = path.join(root, 'tools', 'voice-bench', 'work');
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

app.whenReady().then(async () => {
  const clips = ['c0', 'c1', 'c2'].filter((c) => fs.existsSync(path.join(W, 'kb', 'mix', c + '_kb.wav')));
  if (!clips.length) { console.log('SKIP: rode tools/voice-bench/keyboard.py antes (gera work/kb/mix)'); app.exit(0); return; }
  const page = path.join(root, 'app', 'renderer', '_vadgate-test.html');
  fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><script type="module">
    import { RnnoiseWorkletNode, NoiseGateWorkletNode } from './vendor/noise/index.js';
    window.run = async (mixB64, cleanB64, wasmB64) => {
      const b = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
      const wasm = b(wasmB64);
      const dec = new OfflineAudioContext(1, 48000, 48000);
      const mix = await dec.decodeAudioData(b(mixB64)), clean = await dec.decodeAudioData(b(cleanB64));
      const render = async (fresh) => {
        const c = new OfflineAudioContext(1, mix.length, 48000);
        await c.audioWorklet.addModule(fresh ? './noise/rnnoiseVadWorklet.js' : './vendor/noise/rnnoiseWorklet.js');
        await c.audioWorklet.addModule(fresh ? './noise/vadGateWorklet.js' : './vendor/noise/noiseGateWorklet.js');
        const src = c.createBufferSource(); src.buffer = mix;
        const rnn = new RnnoiseWorkletNode(c, { maxChannels: 1, wasmBinary: wasm });
        const gate = fresh
          ? new AudioWorkletNode(c, 'bando-vad-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { openDb: -50, floorDb: -30, holdMs: 300 } })
          : new NoiseGateWorkletNode(c, { openThreshold: -50, closeThreshold: -56, holdMs: 220, maxChannels: 1 });
        src.connect(rnn).connect(gate).connect(c.destination); src.start();
        // RNNoise loads its WASM asynchronously: hold the render at the first block until it's up.
        c.suspend(128 / 48000).then(() => new Promise((r) => setTimeout(r, 1500))).then(() => c.resume());
        return (await c.startRendering()).getChannelData(0);
      };
      // Pauses: 20 ms frames where the clean speech is under -45 dBFS (and away from speech by 200 ms).
      const cd = clean.getChannelData(0), F = 960, act = [];
      for (let i = 0; i + F <= cd.length; i += F) { let e = 0; for (let k = 0; k < F; k++) e += cd[i + k] ** 2; act.push(10 * Math.log10(e / F + 1e-20) > -45); }
      const near = act.map((_, i) => act.slice(Math.max(0, i - 10), i + 11).some(Boolean));
      const measure = (y, lagFrames) => {
        let ps = 0, pn = 0, ss = 0, sn = 0, cs = 0;
        for (let f = 0; f < act.length; f++) {
          const j = (f + lagFrames) * F; if (j + F > y.length) break;
          let e = 0, ce = 0; for (let k = 0; k < F; k++) { e += y[j + k] ** 2; ce += cd[f * F + k] ** 2; }
          if (act[f]) { ss += e; sn++; cs += ce; } else if (!near[f]) { ps += e; pn++; }
        }
        return { leak: 10 * Math.log10((ps / Math.max(1, pn)) / (ss / sn) + 1e-20), keep: 10 * Math.log10(ss / cs + 1e-20) };
      };
      const lag = 1; // RNNoise's ~10-20 ms of delay, in 20 ms frames
      return { today: measure(await render(false), lag), fresh: measure(await render(true), lag) };
    };
    window.ready = true;
  </script>`);
  const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false } });
  try {
    await w.loadFile(page);
    for (let i = 0; i < 50 && !(await w.webContents.executeJavaScript('!!window.ready')); i++) await new Promise((r) => setTimeout(r, 100));
    const wasm = fs.readFileSync(path.join(root, 'app', 'renderer', 'vendor', 'noise', 'rnnoise.wasm')).toString('base64');
    const all = [];
    for (const c of clips) {
      const mix = fs.readFileSync(path.join(W, 'kb', 'mix', c + '_kb.wav')).toString('base64');
      const clean = fs.readFileSync(path.join(W, 'clean', c + '.wav')).toString('base64');
      const r = await w.webContents.executeJavaScript(`window.run(${JSON.stringify(mix)}, ${JSON.stringify(clean)}, ${JSON.stringify(wasm)})`);
      all.push(r);
      console.log(`${c}: teclado nas pausas hoje ${r.today.leak.toFixed(1)} dB, novo ${r.fresh.leak.toFixed(1)} dB | fala hoje ${r.today.keep.toFixed(1)} dB, novo ${r.fresh.keep.toFixed(1)} dB`);
    }
    const avg = (k, m) => all.reduce((a, r) => a + r[k][m], 0) / all.length;
    ok(avg('fresh', 'leak') < avg('today', 'leak') - 3, 'no Chromium de verdade: o corte por voz deixa passar bem menos teclado (>3 dB)', `${avg('today', 'leak').toFixed(1)} -> ${avg('fresh', 'leak').toFixed(1)} dB`);
    ok(Math.abs(avg('fresh', 'keep') - avg('today', 'keep')) < 1, 'e a fala sai no mesmo volume (±1 dB)', `${avg('today', 'keep').toFixed(1)} vs ${avg('fresh', 'keep').toFixed(1)} dB`);
  } finally { fs.rmSync(page, { force: true }); }
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  app.exit(fails ? 1 : 0);
});
