// PC sound WITHOUT Bando's own playback where Chromium won't do it (Windows 10 2004+, and as a
// fallback on Windows 11): WASAPI process loopback (AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
// PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE) on Bando's main process, through the
// 'loopback-capture' addon (MIT, N-API 9, prebuilt win32-x64). Excluding the main process TREE also
// excludes the renderers and Chromium's audio service, which is where the call voices are played
// (measured on Windows 10 19045: the INCLUDE-tree capture of process.pid hears a renderer's tone at
// its full level, the EXCLUDE-tree capture leaves it at about -92 dBFS).
//
// The addon delivers 16-bit 48 kHz stereo PCM chunks (~10 ms, silent chunks skipped) on the main
// thread. Each capture gets its own MessageChannelMain: chunks go to the renderer's port, which
// app/renderer/live-audio.js hands to an AudioWorklet (app/renderer/native-audio-worklet.js) that
// turns them into the live's audio track. The capture stops when the renderer sends 'stop', closes
// or drops the port, or its page goes away.
const os = require('os');
const { MessageChannelMain } = require('electron');

const MIN_BUILD = 19041; // Windows 10 2004: process loopback activation exists from here

let addon; // undefined: not tried yet; null: failed to load
let loadError = null;
function load() {
  if (addon !== undefined) return addon;
  try {
    // The .node file directly (package "exports" allows it), not through 'bindings': no
    // stack-trace path guessing inside app.asar. electron-builder unpacks it (package.json asarUnpack).
    addon = require('loopback-capture/prebuilds/win32-x64/loopback_capture_addon.node');
  } catch (e) {
    addon = null;
    loadError = e;
    console.warn('native audio: addon unavailable:', e.message);
  }
  return addon;
}

function nativeAudioSupported(platform = process.platform, release = os.release(), arch = process.arch) {
  if (platform !== 'win32' || arch !== 'x64') return false;
  if (!(+String(release).split('.')[2] >= MIN_BUILD)) return false;
  return !!load();
}

const active = new Set();

// Starts capturing the PC sound minus `pid`'s process tree. Returns { port, stop, restart }; port is
// the renderer's end. Throws if Windows refuses the capture (the renderer then tries the next mode).
// `lib` replaces the addon (tests).
//
// Restart: when the Windows audio service restarts or the default output device changes, the capture
// dies without a word (no error, and it sends nothing during silence anyway). The renderer asks for
// a restart on 'devicechange' by sending 'restart' on the port; main does it on its own after
// sleep/wake (watchPowerResume). Same port, same excluded process tree: the old capture is stopped,
// a new one started, and the port gets { restarted: true } (the worklet drops its buffer) or
// { restartFailed: message } (the renderer falls back to the full mix).
function startNativeAudio({ pid = process.pid, include = false, owner = null, lib = load() } = {}) {
  if (!lib) throw new Error('native audio addon unavailable' + (loadError ? `: ${loadError.message}` : ''));
  const { port1, port2 } = new MessageChannelMain();
  let stopped = false;
  let cap = null, gen = 0;
  let restarting = false, again = false;
  const entry = { stop: null, restart: null, chunks: 0, bytes: 0, restarts: 0 };
  // The addon only stops a capture that already started: stop() while it is still 'Starting' fails
  // with E_NOT_VALID_STATE AND drops the addon's handle (LoopbackCaptureWrap::Stop resets it before
  // checking), so that capture runs until Bando quits with nothing able to stop it. Each capture is
  // stopped only once it proved it runs (first chunk) or after READY_MS (a silent PC sends no chunks;
  // after sleep/wake the start step can take well over the old fixed 300 ms).
  // 5 s, not the 1.5 s first tried: after sleep/wake the start step was seen to take longer (Codex r8),
  // and a stop inside it can't be undone. A live that just ended keeps a silent capture at most 5 s.
  const READY_MS = 5000;
  const settleOf = (c) => (!c || c.ready ? 0 : Math.max(0, c.at + READY_MS - Date.now()));
  // Restarts only space themselves out (300 ms after the last start): the old capture's stop waits on
  // its own readiness in halt().
  const settle = () => Math.max(0, (cap?.at || 0) + 300 - Date.now());
  const halt = (c) => {
    if (!c) return;
    const wait = settleOf(c);
    if (wait) { setTimeout(() => halt(c), wait); return; }
    try { c.stop(); } catch (e) { console.warn('native audio: stop failed:', e.message); }
  };
  const begin = () => {
    const c = new lib.LoopbackCapture();
    const g = ++gen;
    // false = PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE (whole PC minus Bando); true =
    // INCLUDE_TARGET_PROCESS_TREE (only the game's process and its children, plan qualidade-1-3).
    // Throws when activation fails.
    c.at = Date.now(); c.ready = false;
    c.start(pid, !!include, (buf) => {
      c.ready = true;
      if (stopped || g !== gen) return;
      entry.chunks++; entry.bytes += buf.length;
      // A view over a bigger (pooled) ArrayBuffer would clone all of it: send exactly the chunk.
      port1.postMessage(buf.byteOffset === 0 && buf.buffer.byteLength === buf.length ? buf : Uint8Array.prototype.slice.call(buf));
    });
    cap = c;
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    gen++;
    active.delete(entry);
    try { port1.close(); } catch {}
    if (owner && !owner.isDestroyed()) { owner.off('destroyed', stop); owner.off('render-process-gone', stop); }
    const c = cap; cap = null;
    halt(c);
  };
  // One restart at a time; a request during one runs once more after it. Resolves true/false.
  const restart = () => new Promise((resolve) => {
    if (stopped) { resolve(false); return; }
    if (restarting) { again = true; resolve(true); return; }
    restarting = true;
    const run = () => {
      if (stopped) { restarting = false; resolve(false); return; }
      const old = cap; cap = null; gen++;
      halt(old);
      let ok = true;
      try { begin(); entry.restarts++; try { port1.postMessage({ restarted: true }); } catch {} } catch (e) {
        ok = false;
        console.warn('native audio: restart failed:', e.message);
        try { port1.postMessage({ restartFailed: String(e?.message || e) }); } catch {}
      }
      if (ok && again && !stopped) { again = false; setTimeout(run, settle()); return; }
      again = false; restarting = false;
      resolve(ok);
    };
    setTimeout(run, settle());
  });
  entry.stop = stop;
  entry.restart = restart;
  try { begin(); } catch (e) { try { port1.close(); port2.close(); } catch {} throw e; }
  port1.on('message', (e) => { if (e.data === 'stop') stop(); else if (e.data === 'restart') restart(); });
  port1.on('close', stop);
  port1.start();
  if (owner) { owner.once('destroyed', stop); owner.once('render-process-gone', stop); }
  active.add(entry);
  return { port: port2, stop, restart, stats: entry };
}

function stopAllNativeAudio() { [...active].forEach((e) => e.stop()); }
function activeNativeAudio() { return active.size; }
function restartAllNativeAudio() { return Promise.all([...active].map((e) => e.restart())); }

// Sleep/wake drops the audio endpoints under a running capture: restart every active one on resume
// (an event, no timer). Call after app ready (powerMonitor needs it).
function watchPowerResume(powerMonitor) {
  const on = () => { if (active.size) restartAllNativeAudio(); };
  powerMonitor.on('resume', on);
  return () => powerMonitor.off('resume', on);
}

// ipcMain wiring shared by app/main.js and the tests. The renderer sends 'audio:native:start'
// with a request id; the answer comes back on 'audio:native:port' as { id, ok, error } plus the
// port in event.ports when ok.
// The process that owns a shared window ("window:<HWND>:0", desktopCapturer), for the live's "Só do jogo"
// sound (plan qualidade-1-3). PowerShell, no window, once per live: the process whose main window it is,
// else user32 GetWindowThreadProcessId. null when not found, not a window source, or one of Bando's own.
const { execFile } = require('child_process');
function ownPids() {
  try { return new Set(require('electron').app.getAppMetrics().map((m) => m.pid).concat(process.pid)); } catch { return new Set([process.pid]); }
}
function gamePid(pid) {
  return Number.isInteger(pid) && pid > 4 && !ownPids().has(pid) ? pid : null;
}
// raw: the owning process even when it's Bando's own (tests).
function pidOfWindow(sourceId, platform = process.platform, { raw = false } = {}) {
  const m = /^window:(\d+):/.exec(String(sourceId || ''));
  if (!m || platform !== 'win32') return Promise.resolve(null);
  const hwnd = m[1];
  const ps = `$h=[IntPtr]${hwnd}; $p=(Get-Process | Where-Object { $_.MainWindowHandle -eq $h } | Select-Object -First 1 -ExpandProperty Id);`
    + ` if (-not $p) { Add-Type -Namespace U -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);'; $x=[uint32]0; [void][U.W]::GetWindowThreadProcessId($h, [ref]$x); $p=$x }; $p`;
  return new Promise((resolve) => {
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 8000 }, (err, out) => {
      const pid = err ? null : parseInt(String(out).trim(), 10);
      resolve(raw ? (Number.isInteger(pid) ? pid : null) : gamePid(pid));
    });
  });
}

function registerNativeAudioIpc(ipcMain) {
  ipcMain.handle('audio:native:supported', () => nativeAudioSupported());
  ipcMain.handle('audio:pidOf', (_, sourceId) => pidOfWindow(sourceId));
  ipcMain.on('audio:native:start', (e, id, opts) => {
    const reply = (msg, ports = []) => (e.senderFrame || e.sender).postMessage('audio:native:port', { id, ...msg }, ports);
    try {
      if (!nativeAudioSupported()) throw new Error('not supported on this system');
      // "Só do jogo": only that process tree (never one of Bando's own: that would send the call back).
      const game = gamePid(opts?.pid);
      const { port, stop } = startNativeAudio({ owner: e.sender, ...(game ? { pid: game, include: true } : {}) });
      try { reply({ ok: true }, [port]); } catch (err) { stop(); throw err; }
    } catch (err) {
      try { reply({ ok: false, error: String(err?.message || err) }); } catch {}
    }
  });
}

module.exports = { pidOfWindow, gamePid, nativeAudioSupported, startNativeAudio, stopAllNativeAudio, activeNativeAudio, restartAllNativeAudio, watchPowerResume, registerNativeAudioIpc, MIN_BUILD };
