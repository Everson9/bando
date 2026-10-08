// Measures the 'ai' mic denoisers inside Electron, on the audio thread they really run on: the real
// #getMic chain (engine.testMic) on a fake mic fed by a synthetic voice + fan file, N seconds per mode.
// Per 128-sample process() block of the DeepFilterNet3 worklet: max / p99 / mean ms, frames (10 ms)
// mean/max, render underruns (AudioContext.renderCapacity / playbackStats when Chromium has them, and
// a wall-clock lateness probe), renderer CPU % of one core, output vs input level in the fan-only parts.
// No server, no network. One window, quiet (2nd monitor, no focus), muted.
// Modes: off (gate only), rnnoise (old denoiser), ai (DeepFilterNet3, the product default).
// Env: GATE=0 (no gate, to compare levels), CHECKS=0 (skip the fallback checks), WORKER_BENCH=0.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/dfn3-measure.js [seconds=60] [modes=off,rnnoise,ai]
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const os = require('os');

const seconds = +process.argv.find((a) => /^\d+$/.test(a)) || 60;
const modes = (process.argv.find((a) => /^(off|rnnoise|ai)(,(off|rnnoise|ai))*$/.test(a)) || process.env.MODES || 'off,rnnoise,ai').split(',');
const SR = 48000;

// 10 s, 48 kHz mono 16-bit: a constant "fan" (low-passed noise + 120 Hz hum, about -38 dBFS) with a
// voiced sound (harmonic stack, gliding pitch, syllable-rate envelope, about -22 dBFS) in 1.5 s
// bursts every 2.5 s. The fake capture device loops the file.
// SPEECH_WAV=<48 kHz mono 16-bit wav> uses that recording as the voice instead (e.g. Windows TTS);
// the synthetic buzz is NOT speech and DeepFilterNet3 rightly cuts part of it, so judge levels on
// real speech only. Timing does not depend on the content.
function readWav(f) {
  const b = fs.readFileSync(f); let o = 12;
  while (o < b.length - 8 && b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
  const len = Math.min(b.readUInt32LE(o + 4), b.length - o - 8);
  return new Int16Array(b.buffer.slice(b.byteOffset + o + 8, b.byteOffset + o + 8 + (len & ~1)));
}
function makeWav(file) {
  const speech = process.env.SPEECH_WAV ? readWav(process.env.SPEECH_WAV) : null;
  let sGain = 0;
  if (speech) { let e = 0, k = 0; for (const x of speech) if (Math.abs(x) > 300) { e += x * x; k++; } sGain = 0.08 / (Math.sqrt(e / k) / 32768); } // active speech ~ -22 dBFS
  const n = speech ? speech.length + SR : SR * 10, pcm = new Int16Array(n);
  let lp = 0, seed = 12345, ph = 0;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    lp += 0.08 * (rnd() - lp);
    const fan = 0.035 * lp + 0.004 * Math.sin(2 * Math.PI * 120 * t);
    const cyc = t % 2.5, on = cyc < 1.5;
    let v = 0;
    if (speech) v = i < speech.length ? speech[i] / 32768 * sGain : 0;
    else if (on) {
      const f0 = 140 + 40 * Math.sin(2 * Math.PI * 0.7 * t);
      ph += 2 * Math.PI * f0 / SR;
      const env = Math.sin(Math.PI * cyc / 1.5) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t) ** 2);
      for (let h = 1; h <= 25; h++) { const fh = f0 * h; const formant = Math.exp(-(((fh - 700) / 300) ** 2)) + 0.6 * Math.exp(-(((fh - 1200) / 400) ** 2)) + 0.15; v += Math.sin(ph * h) * formant / h ** 0.6; }
      v *= 0.035 * env;
    }
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round((fan + v) * 32767)));
  }
  const hdr = Buffer.alloc(44);
  hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + n * 2, 4); hdr.write('WAVE', 8); hdr.write('fmt ', 12);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22); hdr.writeUInt32LE(SR, 24);
  hdr.writeUInt32LE(SR * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(n * 2, 40);
  fs.writeFileSync(file, Buffer.concat([hdr, Buffer.from(pcm.buffer)]));
}
const WAV = path.join(os.tmpdir(), 'bando-dfn3-measure.wav');
makeWav(WAV);

app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
if (process.env.BEEP !== '1') app.commandLine.appendSwitch('use-file-for-fake-audio-capture', WAV); // BEEP=1: Chromium's own fake beep
app.commandLine.appendSwitch('mute-audio');
require('../app/switches').apply(app);

// Same allowlist as the app (app/main.js), checked so the product can read what the chain asks for.
const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
const allow = new Set((mainSrc.match(/const ASSETS = new Set\(\[([^\]]*)\]\)/)?.[1] || '').match(/'[^']+'/g)?.map((s) => s.slice(1, -1)) || []);
ipcMain.handle('asset:read', async (_, name) => {
  // deepFilterWorklet.js: test only, the page's Worker benchmark loads the worklet source as text.
  if (!allow.has(name) && name !== 'deepFilterWorklet.js') throw new Error('asset not allowed: ' + name);
  const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
app.whenReady().then(async () => {
  for (const a of ['df_bg.wasm', 'DeepFilterNet3_onnx.tar.gz']) if (!allow.has(a)) { fails++; console.log('FAIL app/main.js asset allowlist lacks ' + a); }
  const ses = session.fromPartition('dfn3-measure-' + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x: 40, y: 40, width: 520, height: 320, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } })));
  w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning' || process.env.VERBOSE) console.log('[page]', e.message.slice(0, 300)); });
  await w.loadFile(path.join(__dirname, 'dfn3-measure.html'));
  const pid = w.webContents.getOSProcessId();
  console.log('probe', JSON.stringify(await w.webContents.executeJavaScript('window.probe()')));
  // Fallbacks: the worklet failing, never getting ready, or being too slow must leave RNNoise in the
  // chain with the voice still coming out.
  if (process.env.CHECKS !== '0') {
    for (const fault of [null, 'error', 'hang', 'slow']) {
      await w.webContents.executeJavaScript(`window.start('ai', false, ${JSON.stringify(fault)})`);
      await w.webContents.executeJavaScript('window.mark()');
      await wait(fault === 'slow' ? 9000 : 3000);
      const r = await w.webContents.executeJavaScript('window.stop()');
      const want = fault ? 'rnnoise' : 'dfn';
      const okK = r.kindNow === want && (fault !== 'slow' || (r.kind === 'dfn' && r.dfnSlow));
      const okV = r.levels.voiceOut > -60;
      if (!okK || !okV) fails++;
      console.log(`${okK && okV ? 'PASS' : 'FAIL'} fault=${fault || 'none'}: denoiser ${r.kind}${r.kind !== r.kindNow ? ' -> ' + r.kindNow : ''} (want ${want}), voice out ${r.levels.voiceOut} dBFS${r.dfnError ? ', error: ' + r.dfnError : ''}, getMic ${r.getMicMs} ms`);
    }
  }
  for (const mode of modes) {
    if (mode === 'off' && process.env.GATE === '0') continue; // raw mic, no chain to measure
    await w.webContents.executeJavaScript(`window.start(${JSON.stringify(mode)}, ${process.env.GATE !== "0"})`);
    await wait(3000); // warm-up: not counted (JIT / lazy wasm compile of the first frames show separately)
    const warm = await w.webContents.executeJavaScript('window.mark()');
    // CPU: cumulative CPU seconds of the renderer (the AudioWorklet thread lives there) and of the
    // audio service over the run, as % of ONE core.
    const cum = () => { const m = app.getAppMetrics(); return { r: m.find((x) => x.pid === pid)?.cpu.cumulativeCPUUsage || 0,
      a: m.filter((x) => /audio/i.test(x.serviceName || x.name || '')).reduce((p, x) => p + (x.cpu.cumulativeCPUUsage || 0), 0), t: Date.now() }; };
    const c0 = cum();
    await wait(seconds * 1000);
    const c1 = cum();
    const res = await w.webContents.executeJavaScript('window.stop()');
    const pct = (k) => +((c1[k] - c0[k]) / ((c1.t - c0.t) / 1000) * 100).toFixed(1);
    res.rendererCpuPctOfCore = pct('r'); res.audioServiceCpuPctOfCore = pct('a'); res.warmup = warm;
    console.log('RESULT', mode, JSON.stringify(res));
  }
  if (process.env.WORKER_BENCH !== '0') console.log('WORKERBENCH', JSON.stringify(await w.webContents.executeJavaScript(`window.workerBench(${seconds})`)));
  w.destroy();
  try { fs.unlinkSync(WAV); } catch {}
  console.log(fails ? 'FAILED ' + fails : 'ALL OK');
  app.exit(fails ? 1 : 0);
});
