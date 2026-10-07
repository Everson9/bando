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

// Starts capturing the PC sound minus `pid`'s process tree. Returns { port, stop }; port is the
// renderer's end. Throws if Windows refuses the capture (the renderer then tries the next mode).
function startNativeAudio({ pid = process.pid, owner = null } = {}) {
  const lib = load();
  if (!lib) throw new Error('native audio addon unavailable' + (loadError ? `: ${loadError.message}` : ''));
  const cap = new lib.LoopbackCapture();
  const { port1, port2 } = new MessageChannelMain();
  let stopped = false;
  const startedAt = Date.now();
  const entry = { stop: null, chunks: 0, bytes: 0 };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    active.delete(entry);
    try { port1.close(); } catch {}
    if (owner && !owner.isDestroyed()) { owner.off('destroyed', stop); owner.off('render-process-gone', stop); }
    // The addon only stops a capture that already started (stop() between start() and the MF
    // work item that starts the client would be ignored and leave it running): give it a moment.
    const wait = Math.max(0, startedAt + 300 - Date.now());
    const halt = () => { try { cap.stop(); } catch (e) { console.warn('native audio: stop failed:', e.message); } };
    if (wait) setTimeout(halt, wait); else halt();
  };
  entry.stop = stop;
  // false = PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE. Throws when activation fails.
  cap.start(pid, false, (buf) => {
    if (stopped) return;
    entry.chunks++; entry.bytes += buf.length;
    // A view over a bigger (pooled) ArrayBuffer would clone all of it: send exactly the chunk.
    port1.postMessage(buf.byteOffset === 0 && buf.buffer.byteLength === buf.length ? buf : Uint8Array.prototype.slice.call(buf));
  });
  port1.on('message', (e) => { if (e.data === 'stop') stop(); });
  port1.on('close', stop);
  port1.start();
  if (owner) { owner.once('destroyed', stop); owner.once('render-process-gone', stop); }
  active.add(entry);
  return { port: port2, stop, stats: entry };
}

function stopAllNativeAudio() { [...active].forEach((e) => e.stop()); }
function activeNativeAudio() { return active.size; }

// ipcMain wiring shared by app/main.js and the tests. The renderer sends 'audio:native:start'
// with a request id; the answer comes back on 'audio:native:port' as { id, ok, error } plus the
// port in event.ports when ok.
function registerNativeAudioIpc(ipcMain) {
  ipcMain.handle('audio:native:supported', () => nativeAudioSupported());
  ipcMain.on('audio:native:start', (e, id) => {
    const reply = (msg, ports = []) => (e.senderFrame || e.sender).postMessage('audio:native:port', { id, ...msg }, ports);
    try {
      if (!nativeAudioSupported()) throw new Error('not supported on this system');
      const { port, stop } = startNativeAudio({ owner: e.sender });
      try { reply({ ok: true }, [port]); } catch (err) { stop(); throw err; }
    } catch (err) {
      try { reply({ ok: false, error: String(err?.message || err) }); } catch {}
    }
  });
}

module.exports = { nativeAudioSupported, startNativeAudio, stopAllNativeAudio, activeNativeAudio, registerNativeAudioIpc, MIN_BUILD };
