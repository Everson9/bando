// Live with PC sound must not carry Bando's own playback (friends' voices, radio) back to the call.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/live-audio-echo.js
//
// Three tones play while a sharer window goes live with PC sound through the product's code
// (app/capture.js handler + app/renderer/live-audio.js fallback chain, app/switches.js flags):
//   880 Hz  in the sharer's own document (where Bando plays the call voices),
//   660 Hz  in ANOTHER Bando window (other windows / frames of the app),
//   1000 Hz from a process OUTSIDE Bando's tree (the game; started through WMI so its parent isn't us).
// The captured audio is analysed: in the no-echo mode 880 and 660 must be absent and 1000 present.
// A forced plain 'loopback' run is the control: Bando's tones must be heard there, otherwise this PC
// can't produce/capture system audio and the test says SKIP (not PASS).
// ECHO_ADD_BACK=1 re-enables Chromium's RestrictOwnAudioAddChromiumBack (app/switches.js turns it
// off) to show why: then the other window's 660 Hz comes back into the live.
const { app, BrowserWindow, ipcMain, desktopCapturer, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { quiet, pickScreen } = require('./_quiet');
const { ownAudioExcludable, makeDisplayMediaHandler } = require('../app/capture');

require('../app/switches').apply(app); // same Chromium flags as the product
const ADD_BACK = !!process.env.ECHO_ADD_BACK;
if (ADD_BACK) { // last --disable-features wins: the product list minus the add-back switch
  const list = app.commandLine.getSwitchValue('disable-features').split(',').filter((f) => f && f !== 'RestrictOwnAudioAddChromiumBack');
  app.commandLine.appendSwitch('disable-features', list.join(','));
}
app.setPath('userData', path.join(os.tmpdir(), 'bando-test-echo'));

const SELF_HZ = 880, OTHER_HZ = 660, EXT_HZ = 1000;
const results = [];
const check = (ok, label) => { results.push({ ok, label }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };

// 16-bit mono WAV of a quiet sine, long enough for the whole run.
function writeTone(file, hz, secs) {
  const sr = 44100, n = sr * secs, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / sr) * 0.12 * 32767), 44 + i * 2);
  fs.writeFileSync(file, buf);
}

// The external player: on Windows through WMI (parent = WmiPrvSE, not this process tree) with a
// hidden window. Returns its PID (killed by PID at the end) or null.
function startExternalTone(wav) {
  if (process.platform === 'darwin') {
    const p = spawn('afplay', [wav], { detached: true, stdio: 'ignore' });
    p.unref();
    return p.pid;
  }
  const inner = `(New-Object Media.SoundPlayer '${wav.replace(/'/g, "''")}').PlaySync()`;
  const cmd = `powershell.exe -NoProfile -NonInteractive -Command "${inner}"`;
  const ps = `$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}; ` +
    `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='${cmd.replace(/'/g, "''")}'; ProcessStartupInformation=$si}; $r.ProcessId`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    const pid = parseInt(String(out).replace(/\r/g, '').trim(), 10);
    return pid > 0 ? pid : null;
  } catch (e) { console.log('external tone failed to start:', e.message.split('\n')[0]); return null; }
}
const killPid = (pid) => { if (pid) try { process.kill(pid); } catch {} };

let pending = null;
const audioModesSeen = [];
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });

const TONE = `window.play = async (hz) => {
  const ctx = new AudioContext(); await ctx.resume();
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = hz; g.gain.value = 0.12; o.connect(g); g.connect(ctx.destination); o.start();
  (window.players ||= []).push(ctx); return ctx.state;
};`;

const SHARER = `<!doctype html><meta charset="utf-8"><body>sharer<script>
const { ipcRenderer } = require('electron');
${TONE}
window.capture = async (sourceId, excludable, forceMode) => {
  const { captureScreen } = await import(${JSON.stringify(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'live-audio.js')).href)});
  const r = await captureScreen({ sourceId, audio: true, excludable, forceMode, select: (sel) => ipcRenderer.invoke('screen:select', sel),
    video: { width: { max: 640 }, height: { max: 360 }, frameRate: { max: 5 } } });
  window.cur = r.stream;
  const at = r.stream.getAudioTracks()[0];
  return { audioMode: r.audioMode, fellBack: r.fellBack, tried: r.tried, settings: at ? at.getSettings() : null, state: at?.readyState || null };
};
// Peak of each tone above the spectrum's median, in dB, over ms milliseconds.
window.measure = async (ms, freqs) => {
  const at = window.cur?.getAudioTracks()[0];
  if (!at) return null;
  const ctx = new AudioContext();
  await ctx.resume();
  const src = ctx.createMediaStreamSource(new MediaStream([at]));
  const an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0;
  const mute = ctx.createGain(); mute.gain.value = 0;
  src.connect(an); an.connect(mute); mute.connect(ctx.destination);
  const data = new Float32Array(an.frequencyBinCount), hz = ctx.sampleRate / an.fftSize;
  const best = Object.fromEntries(freqs.map((f) => [f, { snr: -Infinity, db: -Infinity }]));
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    await new Promise((r) => setTimeout(r, 100));
    an.getFloatFrequencyData(data);
    const sorted = Array.from(data).filter(Number.isFinite).sort((a, b) => a - b);
    const floor = sorted.length ? sorted[sorted.length >> 1] : -200;
    for (const f of freqs) {
      const b = Math.round(f / hz); let db = -Infinity;
      for (let i = b - 2; i <= b + 2; i++) if (data[i] > db) db = data[i];
      if (db - floor > best[f].snr) best[f] = { snr: Math.round(db - floor), db: Math.round(db) };
    }
  }
  ctx.close();
  return best;
};
window.stop = () => { window.cur?.getTracks().forEach((t) => t.stop()); window.cur = null; };
</script>`;

const PLAYER = `<!doctype html><meta charset="utf-8"><body>bando playback<script>${TONE}</script>`;

// Heard = clearly above the spectrum AND at a real level: an excluded tone can leave a residue far
// above a digital-silence floor (snr 70 dB) that is still ~-120 dBFS, i.e. nothing.
const heard = (m, hz) => !!m && m[hz].snr >= 25 && m[hz].db > -95;
const fmt = (m) => [SELF_HZ, OTHER_HZ, EXT_HZ].map((f) => `${f} Hz ${m?.[f] ? `${m[f].db} dBFS (snr ${m[f].snr})` : '-'}`).join(' | ');

app.whenReady().then(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-echo-'));
  const page = (name, html) => { const f = path.join(tmp, name + '.html'); fs.writeFileSync(f, html); return f; };
  const wav = path.join(tmp, 'ext.wav');
  writeTone(wav, EXT_HZ, 60);
  let extPid = null;
  const wins = [];
  try {
    // MAC_AUDIO=1: probe macOS (Bando doesn't capture PC sound there yet): the handler is told it's
    // Windows so it grants 'loopback', everything else is the same.
    const macProbe = process.platform === 'darwin' && !!process.env.MAC_AUDIO;
    if (process.platform !== 'win32' && !macProbe) { console.log('SKIP: system audio capture is Windows-only in Bando'); return; }
    const excludable = ownAudioExcludable();
    console.log(`OS ${process.platform} ${os.release()} | electron ${process.versions.electron} | chrome ${process.versions.chrome} | excludable=${excludable} | addBack=${ADD_BACK}`);
    session.defaultSession.setDisplayMediaRequestHandler(makeDisplayMediaHandler({
      desktopCapturer, takePending: () => { const s = pending; pending = null; return s; },
      onAudio: (m) => audioModesSeen.push(m), platform: macProbe ? 'win32' : process.platform,
    }));

    const mk = async (name, html) => {
      const w = new BrowserWindow(quiet({ width: 320, height: 200, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false } }));
      wins.push(w);
      await w.loadFile(page(name, html));
      return w;
    };
    const player = await mk('player', PLAYER);
    const sharer = await mk('sharer', SHARER);
    const src = pickScreen(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }));
    if (!src) { console.log('SKIP: no screen to capture here'); return; }
    await sharer.webContents.executeJavaScript(`play(${SELF_HZ})`);
    await player.webContents.executeJavaScript(`play(${OTHER_HZ})`);
    extPid = startExternalTone(wav);
    console.log('external player pid:', extPid);
    await new Promise((r) => setTimeout(r, 1500));

    const run = async (label, forceMode, tryExclude = excludable) => {
      const r = await sharer.webContents.executeJavaScript(`capture(${JSON.stringify(src.id)}, ${tryExclude}, ${JSON.stringify(forceMode || null)})`);
      await new Promise((res) => setTimeout(res, 700));
      const m = await sharer.webContents.executeJavaScript(`measure(3000, [${SELF_HZ}, ${OTHER_HZ}, ${EXT_HZ}])`);
      await sharer.webContents.executeJavaScript('stop()');
      console.log(`${label}: mode=${r.audioMode} fellBack=${r.fellBack} track=${r.state} deviceId=${r.settings?.deviceId} restrictOwnAudio=${r.settings?.restrictOwnAudio} tried=${JSON.stringify(r.tried)}`);
      console.log(`${label}: ${fmt(m)}`);
      return { r, m };
    };

    const ctl = await run('control (forced loopback)', 'loopback');
    check(ctl.r.audioMode === 'loopback', 'forced loopback mode goes live with PC sound');
    if (!heard(ctl.m, SELF_HZ) || !heard(ctl.m, OTHER_HZ)) {
      console.log('SKIP: Bando\'s own tones are not heard even in plain loopback: this PC has no working audio output to capture.');
      return;
    }
    check(true, 'control: Bando playback IS in the plain loopback capture (the test can detect the echo)');
    const extOk = heard(ctl.m, EXT_HZ);
    if (!extOk) console.log('NOTE: external (game) tone not heard in plain loopback: the external control is unavailable here.');

    // The no-echo attempt, forced even where the gate says no: on Windows 10 Chromium drops the
    // constraint, and the fallback must notice it from the track (not trust the request).
    const ex = await run('no-echo attempt', null, true);
    if (ex.r.audioMode === 'exclude') {
      check(ex.r.settings?.deviceId === 'loopbackWithoutChrome', `no-echo capture uses loopbackWithoutChrome (got ${ex.r.settings?.deviceId})`);
      check(!heard(ex.m, SELF_HZ), `no-echo: sound of the sharing window (${SELF_HZ} Hz, call voices) is NOT in the live (${ex.m?.[SELF_HZ]?.db} dBFS)`);
      if (ADD_BACK) {
        console.log(`NOTE: with Chromium's add-back on, another Bando window's sound is ${heard(ex.m, OTHER_HZ) ? 'BACK in' : 'still out of'} the live (${ex.m?.[OTHER_HZ]?.db} dBFS)`);
      } else {
        check(!heard(ex.m, OTHER_HZ), `no-echo: sound of another Bando window (${OTHER_HZ} Hz) is NOT in the live (${ex.m?.[OTHER_HZ]?.db} dBFS)`);
      }
      if (extOk) check(heard(ex.m, EXT_HZ), `no-echo: the game sound (${EXT_HZ} Hz) still IS in the live (${ex.m?.[EXT_HZ]?.db} dBFS)`);
      check(ex.r.fellBack === false, 'no fallback flagged');
      if (!macProbe) check(excludable, 'the gate (app/capture.js) agrees: this Windows can exclude');
    } else {
      console.log(`NOTE: the no-echo mode did not work here (${os.release()}); fell back to ${ex.r.audioMode}`);
      check(ex.r.fellBack === true && ex.r.audioMode === 'loopback', 'fallback to the full mix is flagged (the echo warning shows)');
      check(heard(ex.m, SELF_HZ), 'the fallback capture really is the full mix (Bando playback heard), so the warning is true');
      if (!macProbe) check(!excludable, `the gate (app/capture.js) agrees: this Windows can't exclude (excludable=${excludable})`);
    }
    // The product path with the real gate.
    const pr = await run('product');
    check(pr.r.audioMode === (excludable ? 'exclude' : 'loopback') && pr.r.fellBack === false, `product path picks ${excludable ? 'exclude' : 'loopback'} without a fallback`);
    if (excludable) check(!heard(pr.m, SELF_HZ) && (ADD_BACK || !heard(pr.m, OTHER_HZ)), 'product path: no Bando playback in the live');
    check(audioModesSeen.includes('loopback'), 'main received the forced mode from the renderer');
  } catch (e) {
    check(false, 'exception: ' + (e.stack || e));
  } finally {
    killPid(extPid);
    wins.forEach((w) => { try { w.destroy(); } catch {} });
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    const bad = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - bad}/${results.length} ok`);
    app.exit(bad ? 1 : 0);
  }
});
