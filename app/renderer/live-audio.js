// Screen capture with the PC sound, trying the modes without Bando's own playback first.
// Used by rtc.js (startScreen / switchScreen) and by test/live-audio-echo.js.
//
// Modes, in order:
//   'exclude'  : PC sound minus Bando through Chromium (restrictOwnAudio -> WASAPI process
//                loopback). Chromium allows it on Windows 11 only. No call echo.
//   'native'   : PC sound minus Bando through our own process-loopback capture in the main process
//                (app/native-audio.js, Windows 10 2004+; also the fallback when Chromium's mode
//                fails on 11). The video comes from getDisplayMedia, the audio track from an
//                AudioWorklet fed with the PCM chunks (native-audio-worklet.js). No call echo.
//   'loopback' : the whole PC mix (friends hear the call echoed back, delayed).
//   'none'     : no PC sound, video only (as before when audio capture failed).
// A mode "fails" when getDisplayMedia throws, brings no audio track, or the audio track is not
// 'live' / ends within `settleMs` (process loopback that the OS refuses dies right after start),
// or (native) when the main process can't start the capture.
// 'exclude' that Chromium silently turned into the full mix counts as 'loopback': kept as the
// fallback when there's no native mode to try, dropped for the native mode otherwise.

export const SCREEN_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 };
const NO_ECHO = new Set(['exclude', 'native', 'game']);

function audioFor(mode) {
  if (mode === 'none' || mode === 'native' || mode === 'game') return false;
  // suppressLocalAudioPlayback stays off: it would mute the shared app for the sharer.
  return mode === 'exclude' ? { ...SCREEN_AUDIO, restrictOwnAudio: true } : { ...SCREEN_AUDIO };
}

// Resolves true if the track is still live after ms (false as soon as it ends).
function staysLive(track, ms) {
  if (!track || track.readyState !== 'live') return Promise.resolve(false);
  return new Promise((resolve) => {
    const t = setTimeout(() => { track.removeEventListener('ended', end); resolve(track.readyState === 'live'); }, ms);
    const end = () => { clearTimeout(t); resolve(false); };
    track.addEventListener('ended', end, { once: true });
  });
}

// The app's way to the main process capture (preload: window.bando.nativeAudio.request() asks for
// it; the MessagePort comes back as a window message tagged with the request id, app/preload.js):
// a function that resolves that port and rejects when the capture can't start. Null without the API.
// A port that arrives after the timeout is closed, which stops that capture in the main process.
// opts.pid: "Só do jogo" (plan qualidade-1-3): only that process tree is captured.
export function preloadNativeOpener(timeoutMs = 5000, opts = undefined) {
  const api = typeof window !== 'undefined' && window.bando?.nativeAudio;
  if (!api?.request) return null;
  return () => new Promise((resolve, reject) => {
    let id = null, late = false;
    const timer = setTimeout(() => { late = true; reject(new Error('native capture: no answer')); }, timeoutMs);
    const on = (e) => {
      const r = e.data?.bandoNativeAudio;
      if (!r || r.id !== id) return;
      window.removeEventListener('message', on);
      clearTimeout(timer);
      const port = r.ok ? e.ports?.[0] : null;
      if (late) { try { port?.close(); } catch {} return; }
      if (port) resolve(port); else reject(new Error(r.error || 'native capture failed'));
    };
    window.addEventListener('message', on);
    id = api.request(opts);
  });
}

// Audio track playing the PCM chunks that arrive on the MessagePort `open()` resolves to.
// Stopping the track (track.stop(), as every live teardown does) stops the capture in the main
// process and closes the AudioContext. track.nativeStats() asks the worklet for its counters.
// track.nativeRestart() restarts the main capture under the same track (peers keep it): resolves
// when the new capture runs, rejects when it can't start (or main doesn't answer in 5 s). Any
// failed restart, including the ones main does on its own after sleep/wake, also fires
// 'nativefailed' on the track: the live then falls back to the full mix (rtc.js).
export async function nativeAudioTrack(open) {
  const port = await open();
  let ctx = null;
  try {
    ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(new URL('./native-audio-worklet.js', import.meta.url));
    const node = new AudioWorkletNode(ctx, 'bando-pcm-ring', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    const dest = ctx.createMediaStreamDestination();
    dest.channelCount = 2;
    node.connect(dest);
    node.port.postMessage({ port }, [port]);
    if (ctx.state !== 'running') await ctx.resume();
    const track = dest.stream.getAudioTracks()[0];
    if (!track) throw new Error('no audio track from the worklet');
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      try { node.port.postMessage({ stop: true }); } catch {}
      try { node.disconnect(); } catch {}
      ctx.close().catch(() => {});
    };
    const stopTrack = track.stop.bind(track);
    track.stop = () => { stopTrack(); cleanup(); };
    track.addEventListener('ended', cleanup, { once: true });
    track.nativeLoopback = true;
    const waiters = new Set();
    node.port.addEventListener('message', (e) => {
      const d = e.data || {};
      if (!d.restarted && !d.restartFailed) return;
      for (const w of [...waiters]) w(d);
      if (d.restartFailed && !done) track.dispatchEvent(Object.assign(new Event('nativefailed'), { error: d.restartFailed }));
    });
    node.port.start();
    track.nativeRestart = () => new Promise((resolve, reject) => {
      if (done) { reject(new Error('native capture stopped')); return; }
      const w = (d) => { clearTimeout(t); waiters.delete(w); if (d.restarted) resolve(); else reject(new Error(d.restartFailed || 'native restart failed')); };
      const t = setTimeout(() => w({ restartFailed: 'native restart: no answer' }), 5000);
      waiters.add(w);
      node.port.postMessage({ restart: true });
    });
    track.nativeStats = () => new Promise((resolve) => {
      if (done) { resolve(null); return; }
      const on = (e) => { if (e.data?.stats) { clearTimeout(t); node.port.removeEventListener('message', on); resolve(e.data.stats); } };
      const t = setTimeout(() => { node.port.removeEventListener('message', on); resolve(null); }, 500);
      node.port.addEventListener('message', on);
      node.port.postMessage({ stats: true });
    });
    return track;
  } catch (e) {
    try { port.postMessage('stop'); port.close(); } catch {}
    ctx?.close().catch(() => {});
    throw e;
  }
}

// While a live's PC sound is the native capture: restart it when the audio devices change (the
// Windows audio service restarting or the default output changing kills it silently). Debounced:
// one restart per burst of 'devicechange' events. Event driven, no timer runs between events.
// No silence heuristic on purpose: the capture sends nothing while the PC is quiet, so "no chunk
// for a while" can't tell a dead capture from a quiet game.
// opts: { mediaDevices, isNative: () => bool, restart: () => Promise, onFail: (err) => void, debounceMs? }
// Returns the function that stops watching.
export function watchNativeDevices({ mediaDevices, isNative, restart, onFail, debounceMs = 1000 }) {
  if (!mediaDevices?.addEventListener) return () => {};
  let timer = null, busy = false, again = false, off = false;
  const run = async () => {
    timer = null;
    if (off || !isNative()) return;
    if (busy) { again = true; return; }
    busy = true;
    try { await restart(); } catch (e) { if (!off && isNative()) onFail(e); again = false; }
    busy = false;
    if (again && !off) { again = false; run(); }
  };
  const on = () => {
    if (off || !isNative()) return;
    clearTimeout(timer);
    timer = setTimeout(run, debounceMs);
  };
  mediaDevices.addEventListener('devicechange', on);
  return () => { off = true; clearTimeout(timer); timer = null; mediaDevices.removeEventListener('devicechange', on); };
}

// opts: { sourceId, video (constraints), audio (bool), excludable (bool), native?: () => Promise<MessagePort>,
//         forceMode?, settleMs?, select: (sel) => Promise, gdm?: (constraints) => Promise<MediaStream> }
// Returns { stream, audioMode, fellBack, tried: [{ mode, error? }] }.
// fellBack: a no-echo mode was available but none worked, so this live carries the echo (or no sound).
export async function captureScreen(opts) {
  const { sourceId, video, audio, excludable, native, game, forceMode, settleMs = 1000, select } = opts;
  const gdm = opts.gdm || ((c) => navigator.mediaDevices.getDisplayMedia(c));
  const noEchoPossible = !!excludable || !!native;
  const modes = !audio ? ['none']
    : forceMode ? [forceMode]
    : [game && 'game', excludable && 'exclude', native && 'native', 'loopback'].filter(Boolean);
  const tried = [];
  let lastErr = null;
  for (const mode of modes) {
    let stream = null;
    try {
      if (mode === 'native' && !native) throw new Error('native capture unavailable');
      if (mode === 'game' && !game) throw new Error('game capture unavailable');
      await select({ id: sourceId, audio: !!audioFor(mode), audioMode: mode });
      stream = await gdm({ video, audio: audioFor(mode) });
      if (mode === 'none') { tried.push({ mode }); return { stream, audioMode: 'none', fellBack: false, tried }; }
      if (mode === 'native' || mode === 'game') {
        stream.getAudioTracks().forEach((t) => { stream.removeTrack(t); t.stop(); });
        stream.addTrack(await nativeAudioTrack(mode === 'game' ? game : native));
        tried.push({ mode });
        return { stream, audioMode: mode, fellBack: false, tried };
      }
      const at = stream.getAudioTracks()[0];
      let got = mode;
      // Chromium drops restrictOwnAudio where it can't honour it and hands the full mix instead:
      // the track then says deviceId 'loopback' / restrictOwnAudio false.
      if (at && mode === 'exclude') {
        const s = at.getSettings?.() || {};
        if (!(s.restrictOwnAudio === true || s.deviceId === 'loopbackWithoutChrome')) got = 'loopback';
      }
      // That full mix is a working loopback capture: kept as is (no second capture) when it is the
      // next mode anyway, dropped when the native no-echo mode comes first.
      if (got !== mode && modes.includes('native')) {
        tried.push({ mode, error: 'exclusion not honoured' });
        stream.getTracks().forEach((t) => t.stop());
        continue;
      }
      const ok = got === 'exclude' ? await staysLive(at, settleMs) : !!at && at.readyState === 'live';
      if (ok) {
        tried.push(got === mode ? { mode } : { mode, error: 'exclusion not honoured' });
        return { stream, audioMode: got, fellBack: noEchoPossible && !forceMode && !NO_ECHO.has(got), tried };
      }
      tried.push({ mode, error: at ? 'audio track ended' : 'no audio track' });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      lastErr = e;
      stream?.getTracks().forEach((t) => t.stop());
      tried.push({ mode, error: String(e?.message || e?.name || e) });
    }
  }
  if (!audio) throw lastErr;
  // PC sound failed in every mode: go live without it rather than not at all.
  await select({ id: sourceId, audio: false, audioMode: 'none' });
  const stream = await gdm({ video, audio: false });
  tried.push({ mode: 'none' });
  return { stream, audioMode: 'none', fellBack: noEchoPossible && !forceMode, tried };
}
