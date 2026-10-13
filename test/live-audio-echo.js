// PLAYS AUDIBLE TONES through Windows: run only when the owner says he is away (13/10).
// Live with PC sound must not carry Bando's own playback (friends' voices, radio) back to the call.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/live-audio-echo.js
//
// Three tones play while a sharer window goes live with PC sound through the product's code
// (app/capture.js handler + app/renderer/live-audio.js fallback chain + app/native-audio.js main
// capture, app/preload.js in the sharer window, app/switches.js flags):
//   880 Hz  in the sharer's own document (where Bando plays the call voices),
//   660 Hz  in ANOTHER Bando window (other windows / frames of the app),
//   1000 Hz from a process OUTSIDE Bando's tree (the game; started through WMI so its parent isn't us).
// The captured audio is analysed: in a no-echo mode 880 and 660 must be absent and 1000 present.
// A forced plain 'loopback' run is the control: Bando's tones must be heard there, otherwise this PC
// can't produce/capture system audio and the test says SKIP (not PASS).
// No-echo modes: Chromium's 'exclude' (Windows 11) and our 'native' process-loopback capture
// (Windows 10 2004+, and the fallback when Chromium's fails). Both are checked where they exist,
// plus the fallbacks: Chromium's mode failing -> native, native failing -> full mix (flagged).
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
const nativeAudio = require('../app/native-audio');

require('../app/switches').apply(app); // same Chromium flags as the product
const ADD_BACK = !!process.env.ECHO_ADD_BACK;
if (ADD_BACK) { // last --disable-features wins: the product list minus the add-back switch
  const list = app.commandLine.getSwitchValue('disable-features').split(',').filter((f) => f && f !== 'RestrictOwnAudioAddChromiumBack');
  app.commandLine.appendSwitch('disable-features', list.join(','));
}
app.setPath('userData', path.join(os.tmpdir(), 'bando-test-echo'));

// Off-note frequencies (13/10): with the quiet tones, music playing on the PC at 660 Hz (an E) read as a leak.
const SELF_HZ = 1117, OTHER_HZ = 1489, EXT_HZ = 2003;
// Nobody plays these: the mirror images of 880/660 around the game's 1000 Hz. A glitch in the
// captured game sound (an underrun on a slow machine) spreads it symmetrically around 1000 Hz, so a
// Bando tone only counts as leaked when it stands above its mirror, i.e. above that skirt.
const MIRROR = { [SELF_HZ]: 2 * EXT_HZ - SELF_HZ, [OTHER_HZ]: 2 * EXT_HZ - OTHER_HZ };
const FREQS = [SELF_HZ, OTHER_HZ, EXT_HZ, MIRROR[SELF_HZ], MIRROR[OTHER_HZ]];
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
    const pid = parseInt(String(out).split('\r').join('').trim(), 10);
    return pid > 0 ? pid : null;
  } catch (e) { console.log('external tone failed to start:', e.message.split('\n')[0]); return null; }
}
const killPid = (pid) => { if (pid) try { process.kill(pid); } catch {} };

let pending = null;
const audioModesSeen = [];
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });
nativeAudio.registerNativeAudioIpc(ipcMain); // same IPC as the product (app/main.js)

const TONE = `window.play = async (hz) => {
  const ctx = new AudioContext(); await ctx.resume();
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = hz; g.gain.value = 0.12; // AUDIBLE: run only when the owner is away (13/10, it hurt his ears; quiet tones read his PC's own audio as leaks) o.connect(g); g.connect(ctx.destination); o.start();
  (window.players ||= []).push(ctx); return ctx.state;
};`;

// The sharer runs with the product's preload (contextIsolation + sandbox): window.bando.selectScreen
// and window.bando.nativeAudio are the app's own.
const SHARER = `<!doctype html><meta charset="utf-8"><body>sharer<script>
${TONE}
const liveAudio = import(${JSON.stringify(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'live-audio.js')).href)});
// how: { excludable, native: 'preload' | 'fail' | null, forceMode, chromiumFails }
window.capture = async (sourceId, how) => {
  const { captureScreen, preloadNativeOpener } = await liveAudio;
  const native = how.native === 'preload' ? preloadNativeOpener() : how.native === 'fail' ? () => Promise.reject(new Error('simulated native failure')) : null;
  // Chromium's no-echo capture failing (as it may on Windows 11): getDisplayMedia rejects it.
  const gdm = how.chromiumFails ? (c) => (c.audio && c.audio.restrictOwnAudio ? Promise.reject(new Error('simulated Chromium failure')) : navigator.mediaDevices.getDisplayMedia(c)) : undefined;
  const r = await captureScreen({ sourceId, audio: true, excludable: how.excludable, native, forceMode: how.forceMode || undefined, gdm,
    select: (sel) => window.bando.selectScreen(sel),
    video: { width: { max: 640 }, height: { max: 360 }, frameRate: { max: 5 } } });
  window.cur = r.stream;
  const at = r.stream.getAudioTracks()[0];
  return { audioMode: r.audioMode, fellBack: r.fellBack, tried: r.tried, settings: at ? at.getSettings() : null, state: at?.readyState || null, native: !!at?.nativeLoopback };
};
// A device change during the native live, through the product's watcher (live-audio.js): the
// event is synthetic (Windows can't be made to restart its audio service from a test), the restart
// it triggers is the real one in main. Resolves with the outcome once the restart answered.
window.deviceChange = async () => {
  const { watchNativeDevices } = await liveAudio;
  const at = window.cur?.getAudioTracks()[0];
  if (!at?.nativeRestart) return { error: 'no native track' };
  return new Promise((resolve) => {
    let calls = 0;
    const done = (r) => { unwatch(); resolve({ ...r, calls, sameTrack: window.cur?.getAudioTracks()[0] === at, state: at.readyState }); };
    const unwatch = watchNativeDevices({ mediaDevices: navigator.mediaDevices, isNative: () => true, debounceMs: 300,
      restart: () => { calls++; return at.nativeRestart().then(() => done({ ok: true }), (e) => { done({ ok: false, error: String(e.message) }); throw e; }); },
      onFail: () => {} });
    for (let i = 0; i < 3; i++) navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    setTimeout(() => done({ ok: false, error: 'timeout' }), 8000);
  });
};
window.nativeStats = () => window.cur?.getAudioTracks()[0]?.nativeStats?.() || null;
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
  await new Promise((r) => setTimeout(r, 300)); // the analyser's window starts as zeros: let it fill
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
const leaked = (m, hz) => heard(m, hz) && !(m[MIRROR[hz]] && m[hz].db <= m[MIRROR[hz]].db + 12);
const fmt = (m) => FREQS.map((f) => `${f} Hz ${m?.[f] ? `${m[f].db} dBFS (snr ${m[f].snr})` : '-'}`).join(' | ');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-echo-'));
  const page = (name, html) => { const f = path.join(tmp, name + '.html'); fs.writeFileSync(f, html); return f; };
  const wav = path.join(tmp, 'ext.wav');
  writeTone(wav, EXT_HZ, 120);
  let extPid = null;
  const wins = [];
  try {
    // MAC_AUDIO=1: probe macOS (Bando doesn't capture PC sound there yet): the handler is told it's
    // Windows so it grants 'loopback', everything else is the same.
    const macProbe = process.platform === 'darwin' && !!process.env.MAC_AUDIO;
    if (process.platform !== 'win32' && !macProbe) { console.log('SKIP: system audio capture is Windows-only in Bando'); return; }
    const excludable = ownAudioExcludable();
    const nativeOk = nativeAudio.nativeAudioSupported();
    console.log(`OS ${process.platform} ${os.release()} | electron ${process.versions.electron} | chrome ${process.versions.chrome} | excludable=${excludable} | native=${nativeOk} | addBack=${ADD_BACK}`);
    session.defaultSession.setDisplayMediaRequestHandler(makeDisplayMediaHandler({
      desktopCapturer, takePending: () => { const s = pending; pending = null; return s; },
      onAudio: (m) => audioModesSeen.push(m), platform: macProbe ? 'win32' : process.platform,
    }));

    const mk = async (name, html, prefs) => {
      const w = new BrowserWindow(quiet({ width: 320, height: 200, webPreferences: { backgroundThrottling: false, ...prefs } }));
      wins.push(w);
      await w.loadFile(page(name, html));
      return w;
    };
    const player = await mk('player', PLAYER, { nodeIntegration: false, contextIsolation: true, sandbox: true });
    const sharer = await mk('sharer', SHARER, { preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true });
    const src = pickScreen(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }));
    if (!src) { console.log('SKIP: no screen to capture here'); return; }
    await sharer.webContents.executeJavaScript(`play(${SELF_HZ})`);
    await player.webContents.executeJavaScript(`play(${OTHER_HZ})`);
    extPid = startExternalTone(wav);
    console.log('external player pid:', extPid);
    await sleep(1500);

    // CPU while measuring: this (main) process and the sharer's renderer, in % of one core.
    const sharerPid = sharer.webContents.getOSProcessId();
    const cpuOf = () => { const m = app.getAppMetrics(); return { main: m.find((x) => x.pid === process.pid)?.cpu.cumulativeCPUUsage, rend: m.find((x) => x.pid === sharerPid)?.cpu.cumulativeCPUUsage }; };
    const run = async (label, how) => {
      const r = await sharer.webContents.executeJavaScript(`capture(${JSON.stringify(src.id)}, ${JSON.stringify(how)})`);
      await sleep(700);
      const dc = how.deviceChange ? await sharer.webContents.executeJavaScript('deviceChange()') : null;
      if (dc) { console.log(`${label}: devicechange -> ${JSON.stringify(dc)}`); await sleep(500); }
      const c0 = cpuOf(), t0 = Date.now();
      const m = await sharer.webContents.executeJavaScript(`measure(3000, ${JSON.stringify(FREQS)})`);
      const c1 = cpuOf(), secs = (Date.now() - t0) / 1000;
      const cpu = { main: c0.main != null ? +(((c1.main - c0.main) / secs) * 100).toFixed(1) : null, rend: c0.rend != null ? +(((c1.rend - c0.rend) / secs) * 100).toFixed(1) : null };
      const stats = r.native ? await sharer.webContents.executeJavaScript('nativeStats()') : null;
      const capturesLive = nativeAudio.activeNativeAudio();
      await sharer.webContents.executeJavaScript('stop()');
      await sleep(400);
      console.log(`${label}: mode=${r.audioMode} fellBack=${r.fellBack} track=${r.state} deviceId=${r.settings?.deviceId} restrictOwnAudio=${r.settings?.restrictOwnAudio} tried=${JSON.stringify(r.tried)}`);
      console.log(`${label}: ${fmt(m)} | cpu main ${cpu.main}% sharer ${cpu.rend}%${stats ? ` | worklet ${JSON.stringify(stats)}` : ''}`);
      return { r, m, cpu, stats, dc, capturesLive, capturesAfter: nativeAudio.activeNativeAudio() };
    };

    const ctl = await run('control (forced loopback)', { forceMode: 'loopback' });
    check(ctl.r.audioMode === 'loopback', 'forced loopback mode goes live with PC sound');
    if (!heard(ctl.m, SELF_HZ) || !heard(ctl.m, OTHER_HZ)) {
      console.log('SKIP: Bando\'s own tones are not heard even in plain loopback: this PC has no working audio output to capture.');
      return;
    }
    check(true, 'control: Bando playback IS in the plain loopback capture (the test can detect the echo)');
    const extOk = heard(ctl.m, EXT_HZ);
    if (!extOk) console.log('NOTE: external (game) tone not heard in plain loopback: the external control is unavailable here.');

    // A no-echo capture: Bando's tones out, the game's in.
    const noEcho = (label, x) => {
      check(!leaked(x.m, SELF_HZ), `${label}: sound of the sharing window (${SELF_HZ} Hz, call voices) is NOT in the live (${x.m?.[SELF_HZ]?.db} dBFS, mirror ${x.m?.[MIRROR[SELF_HZ]]?.db})`);
      if (ADD_BACK && label.startsWith('no-echo')) {
        console.log(`NOTE: with Chromium's add-back on, another Bando window's sound is ${heard(x.m, OTHER_HZ) ? 'BACK in' : 'still out of'} the live (${x.m?.[OTHER_HZ]?.db} dBFS)`);
      } else {
        check(!leaked(x.m, OTHER_HZ), `${label}: sound of another Bando window (${OTHER_HZ} Hz) is NOT in the live (${x.m?.[OTHER_HZ]?.db} dBFS, mirror ${x.m?.[MIRROR[OTHER_HZ]]?.db})`);
      }
      if (extOk) check(heard(x.m, EXT_HZ), `${label}: the game sound (${EXT_HZ} Hz) still IS in the live (${x.m?.[EXT_HZ]?.db} dBFS)`);
    };

    // Chromium's no-echo attempt, forced even where the gate says no: on Windows 10 Chromium drops
    // the constraint, and the fallback must notice it from the track (not trust the request).
    const ex = await run('no-echo attempt (Chromium)', { excludable: true });
    if (ex.r.audioMode === 'exclude') {
      check(ex.r.settings?.deviceId === 'loopbackWithoutChrome', `no-echo capture uses loopbackWithoutChrome (got ${ex.r.settings?.deviceId})`);
      noEcho('no-echo (Chromium)', ex);
      check(ex.r.fellBack === false, 'no fallback flagged');
      if (!macProbe) check(excludable, 'the gate (app/capture.js) agrees: this Windows can exclude');
    } else {
      console.log(`NOTE: Chromium's no-echo mode did not work here (${os.release()}); fell back to ${ex.r.audioMode}`);
      check(ex.r.fellBack === true && ex.r.audioMode === 'loopback', 'fallback to the full mix is flagged (the echo warning shows)');
      check(heard(ex.m, SELF_HZ), 'the fallback capture really is the full mix (Bando playback heard), so the warning is true');
      if (!macProbe) check(!excludable, `the gate (app/capture.js) agrees: this Windows can't exclude (excludable=${excludable})`);
    }

    if (nativeOk) {
      // Our own process-loopback capture (main process), through the product's preload.
      const nat = await run('native', { forceMode: 'native', native: 'preload' });
      check(nat.r.audioMode === 'native' && nat.r.native && nat.r.state === 'live', `native capture goes live (mode=${nat.r.audioMode}, track ${nat.r.state})`);
      noEcho('native', nat);
      check(!!nat.stats && nat.stats.chunks > 50, `native: PCM chunks reach the worklet (${nat.stats?.chunks})`);
      check(nat.capturesLive === 1 && nat.capturesAfter === 0, `native: one capture in main while live, none after the track stops (${nat.capturesLive} -> ${nat.capturesAfter})`);
      // Audio devices change mid-live (Windows audio service restart, default output change): the
      // capture is restarted under the same track and the live keeps the game, still without Bando.
      const dcr = await run('native + devicechange', { forceMode: 'native', native: 'preload', deviceChange: true });
      check(!!dcr.dc?.ok && dcr.dc.calls === 1 && dcr.dc.sameTrack && dcr.dc.state === 'live', `devicechange: one restart, same live track (${JSON.stringify(dcr.dc)})`);
      check(!!dcr.stats && dcr.stats.restarts === 1 && dcr.stats.chunks > 50, `devicechange: the worklet reset once and chunks flow after the restart (${dcr.stats?.restarts} restarts, ${dcr.stats?.chunks} chunks)`);
      noEcho('native after restart', dcr);
      check(dcr.capturesLive === 1 && dcr.capturesAfter === 0, `devicechange: still one capture in main, none after the live (${dcr.capturesLive} -> ${dcr.capturesAfter})`);
      // Chromium's mode failing (or turned into the full mix) -> native, no echo warning.
      const fb = await run('Chromium fails -> native', { excludable: true, native: 'preload', chromiumFails: excludable });
      check(fb.r.audioMode === 'native' && fb.r.fellBack === false, `Chromium's no-echo failing falls to the native capture, not flagged as echo (mode=${fb.r.audioMode})`);
      noEcho('Chromium fails -> native', fb);
      check(fb.capturesAfter === 0, 'no native capture left after the live stops');
    } else if (!macProbe) {
      console.log(`NOTE: native process loopback unsupported here (build ${os.release()}, needs ${nativeAudio.MIN_BUILD}+)`);
    }
    // The native capture failing -> full mix, flagged.
    const nf = await run('native fails -> full mix', { native: 'fail' });
    check(nf.r.audioMode === 'loopback' && nf.r.fellBack === true, `native failing falls to the full mix and is flagged (mode=${nf.r.audioMode} fellBack=${nf.r.fellBack})`);

    // The product path with the real gates: Chromium's mode where it exists, else native, else full mix.
    const want = excludable ? 'exclude' : nativeOk ? 'native' : 'loopback';
    const pr = await run('product', { excludable, native: nativeOk ? 'preload' : null });
    check(pr.r.audioMode === want && pr.r.fellBack === false, `product path picks ${want} without a fallback (got ${pr.r.audioMode})`);
    if (want !== 'loopback') check(!leaked(pr.m, SELF_HZ) && (ADD_BACK || !leaked(pr.m, OTHER_HZ)), 'product path: no Bando playback in the live');
    check(audioModesSeen.includes('loopback'), 'main received the forced mode from the renderer');
    check(nativeAudio.activeNativeAudio() === 0, 'no native capture left running at the end');
  } catch (e) {
    check(false, 'exception: ' + (e.stack || e));
  } finally {
    killPid(extPid);
    nativeAudio.stopAllNativeAudio();
    wins.forEach((w) => { try { w.destroy(); } catch {} });
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    const bad = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - bad}/${results.length} ok`);
    app.exit(bad ? 1 : 0);
  }
});
