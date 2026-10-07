// Voice/video engine: full-mesh WebRTC with "perfect negotiation".
// Screen share is tuned for 720p60 by default (see SCREEN_PRESETS): H.264 first (GPU encoder on most PCs), high start bitrate,
// framerate-preserving degradation. Mesh means the sharer encodes once per viewer, which is fine
// for a group of friends (up to ~6 people).

import { RnnoiseWorkletNode, NoiseGateWorkletNode } from './vendor/noise/index.js';
import { SfuClient } from './sfu.js';

const DEFAULT_ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

// bitrate = ceiling, floor = what congestion control may never go below while live.
// 2026-10-06: 1080p60 at 12 Mbps with a 7 Mbps floor ran at ~10 fps with 3-4 friends in the call
// (12 Mbps per direct viewer saturates home uploads, and a high floor makes the encoder drop
// frames instead of bitrate). Now 720p by default, a low floor so it can back off and keep the
// frame rate, and from the 2nd viewer on the live goes through the SFU (one upload in total).
export const SCREEN_PRESETS = {
  '720p60': { label: '720p · 60fps', hint: 'Jogo, vídeo — padrão', width: 1280, height: 720, fps: 60, bitrate: 4_500_000, floor: 1_500_000, content: 'motion' },
  '720p30': { label: '720p · 30fps', hint: 'Internet fraca', width: 1280, height: 720, fps: 30, bitrate: 2_500_000, floor: 800_000, content: 'motion' },
  '1080p30': { label: '1080p · 30fps', hint: 'Texto, código, slides', width: 1920, height: 1080, fps: 30, bitrate: 6_000_000, floor: 2_500_000, content: 'detail' },
};
export const DEFAULT_PRESET = '720p60'; // fallback key for a locked live (and unknown keys)

// Automatic quality ('auto'): the live walks this ladder on its own, from what the encoder reports
// (qualityLimitationReason durations). 540p30 is a hidden bottom rung for 'auto' only: the picker
// lists its own keys, never Object.entries(SCREEN_PRESETS).
SCREEN_PRESETS['540p30'] = { label: '540p · 30fps', hint: '', width: 960, height: 540, fps: 30, bitrate: 1_600_000, floor: 500_000, content: 'motion', hidden: true };
export const LIVE_LADDER = ['720p60', '720p30', '540p30'];
// Seconds. Down: 6 of the last 8 s limited (>= 0.5 s each). Up: 30 clean s, at most once per 60 s;
// dropping again within 20 s of a step up holds that rung for 5 min (anti-yoyo). Starting values,
// tune with test/live-bench.js. watchWarmupS: after the first viewer joins, the bandwidth estimate
// ramps up from below the start bitrate and reads as a 'bandwidth' limitation; only cpu counts then.
const AUTO = { window: 8, badNeeded: 6, badLimitedS: 0.5, cleanForUp: 30, upEveryS: 60, cooldownS: 10, warmupS: 5, watchWarmupS: 15, yoyoS: 20, yoyoHoldS: 300, floor: 500_000, gpuDeadTicks: 5 };

const CAMERA = { width: 1280, height: 720, fps: 30, bitrate: 1_800_000 };

// Bitrate hints per m-section. Live sections get start = ceiling and a hard floor
// (x-google-min-bitrate) so a motion spike can't drop it to ~1 Mbps; everything else stays modest.
// Applied to local AND remote descriptions.
export function mungeSdp(sdp, isScreenSection = () => false, preset = null) {
  const parts = sdp.split('\r\nm=');
  return parts.map((sec, i) => {
    if (i === 0) return sec;
    const lines = ('m=' + sec).split('\r\n');
    const kind = lines[0].slice(2).split(' ')[0];
    const mid = (lines.find((l) => l.startsWith('a=mid:')) || '').slice(6);
    const msid = (lines.find((l) => l.startsWith('a=msid:')) || '').slice(7).split(' ')[0];
    const screen = kind === 'video' && preset && isScreenSection(mid, msid);
    const pts = new Set();
    for (const l of lines) {
      const m = /^a=rtpmap:(\d+) (H264|VP8|VP9|AV1|opus)\//i.exec(l);
      if (m) pts.add(m[1]);
    }
    // VP8 has no a=fmtp line by default: add an empty one so the bitrate hints below apply to it.
    for (const pt of pts) {
      if (lines.some((l) => l.startsWith(`a=fmtp:${pt} `))) continue;
      const at = lines.findIndex((l) => l.startsWith(`a=rtpmap:${pt} `));
      if (at >= 0 && kind === 'video') lines.splice(at + 1, 0, `a=fmtp:${pt} x-google-placeholder=1`);
    }
    const out = lines.map((l) => {
      const f = /^a=fmtp:(\d+) (.*)$/.exec(l);
      if (!f || !pts.has(f[1])) return l;
      l = l.replace(/ x-google-placeholder=1$/, ' ').replace(/^(a=fmtp:\d+ ) $/, '$1');
      const clean = l.replace(/;x-google-(start|min|max)-bitrate=\d+/g, '');
      const join = (extra) => (/^a=fmtp:\d+ $/.test(clean) ? clean + extra.replace(/^;/, '') : clean + extra);
      if (kind === 'audio') return clean.includes('maxaveragebitrate') ? clean : `${clean};maxaveragebitrate=128000;stereo=1;sprop-stereo=1;useinbandfec=1;usedtx=0`;
      if (screen) {
        const k = (x) => Math.round(x / 1000);
        return join(`;x-google-start-bitrate=${k(preset.bitrate)};x-google-min-bitrate=${k(preset.floor)};x-google-max-bitrate=${k(preset.bitrate * 1.15)}`);
      }
      return join(';x-google-start-bitrate=1500;x-google-min-bitrate=300;x-google-max-bitrate=14000');
    });
    return out.join('\r\n').slice(2);
  }).join('\r\nm=');
}

// Live codec. Measured 2026-10-06 on the owner's PC (1080p, high motion, software encode because
// Chromium won't put screen capture on the GPU): OpenH264 21 ms/frame (~47 fps max), VP8 10.7 ms
// (~90 fps), VP9 20 ms. So the live goes VP8; the camera keeps H.264 (GPU via Media Foundation).
function preferCodec(transceiver, mime) {
  try {
    const caps = RTCRtpReceiver.getCapabilities('video')?.codecs || [];
    const want = caps.filter((c) => c.mimeType.toLowerCase() === mime.toLowerCase());
    if (!want.length) return preferH264(transceiver);
    transceiver.setCodecPreferences([...want, ...caps.filter((c) => c.mimeType.toLowerCase() !== mime.toLowerCase())]);
  } catch {}
}

function preferH264(transceiver) {
  try {
    const caps = RTCRtpReceiver.getCapabilities('video')?.codecs || [];
    const rank = (c) => {
      const t = c.mimeType.toLowerCase();
      // Constrained-baseline H.264 with packetization-mode=1 is what GPU encoders (NVENC/AMF/QSV via
      // Media Foundation) take in Chromium; High profile often falls back to software OpenH264.
      if (t === 'video/h264') {
        const f = c.sdpFmtpLine || '';
        return (/profile-level-id=42e0/.test(f) ? 0 : /profile-level-id=4d/.test(f) ? 0.5 : 1) + (/packetization-mode=1/.test(f) ? 0 : 0.2);
      }
      if (t === 'video/vp9') return 2;
      if (t === 'video/vp8') return 3;
      if (t === 'video/av1') return 4;
      return 5;
    };
    transceiver.setCodecPreferences([...caps].sort((a, b) => rank(a) - rank(b)));
  } catch {}
}

// Experimental (off by default, settings.gpuLive = true): re-emit screen frames through a
// generated track hoping Chromium uses the GPU encoder. Measured 2026-10-06: works (no more black
// tile) but Chromium still picks OpenH264 for it, even with camera-like params — no gain, so off.
function asGpuEncodableTrack(track) {
  try {
    if (typeof MediaStreamTrackProcessor !== 'function' || typeof MediaStreamTrackGenerator !== 'function') return track;
    const proc = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 });
    const gen = new MediaStreamTrackGenerator({ kind: 'video' });
    proc.readable.pipeTo(gen.writable).catch(() => {});
    gen.contentHint = '';
    gen.source = track;
    return gen;
  } catch {
    return track;
  }
}

// Measured 2026-10-06 on the owner's PC with a heavy game running: Chromium refuses the GPU encoder
// for screen-capture tracks (OpenH264/VP8 on the CPU: ~38 fps at 1080p), but a canvas-sourced track
// gets MediaFoundationVideoEncodeAccelerator: ~53 fps at 1080p. So the live is redrawn into a
// canvas each frame (cheap GPU copy) and that canvas is what we send.
async function gpuH264Available(preset) {
  try {
    const r = await navigator.mediaCapabilities.encodingInfo({
      type: 'webrtc',
      video: { contentType: 'video/H264; profile-level-id=42e01f; packetization-mode=1', width: preset.width, height: preset.height, framerate: preset.fps, bitrate: preset.bitrate },
    });
    return !!(r.supported && r.powerEfficient);
  } catch { return false; }
}

// Live encoded by the processor (no GPU H.264): at most 720p30, 2.5 Mbps.
function softCap(pr) {
  return { ...pr, fps: Math.min(pr.fps, 30), width: Math.min(pr.width, 1280), height: Math.min(pr.height, 720), bitrate: Math.min(pr.bitrate, 2_500_000), floor: Math.min(pr.floor, 800_000) };
}

function makeCanvasPipe(source, getPreset, watched = () => true) {
  if (typeof MediaStreamTrackProcessor === 'function') {
    try { return makeFramePipe(source, getPreset, watched); } catch (e) { console.warn('frame pipe', e); }
  }
  return makeVideoPipe(source, getPreset);
}

// Preferred: read the capture's frames directly (MediaStreamTrackProcessor) and draw each one as
// it arrives. No hidden <video>, no compositor: a game covering the window can't throttle it, and
// a static screen sends nothing new except a 2 fps refresh so a viewer who just joined gets a
// keyframe right away.
// The output keeps ONE size for the whole live (the preset's, even numbers). It used to follow
// each captured frame, so a shared WINDOW being resized (or an odd size like 1037x611) changed the
// encoded resolution mid-live, and the hardware encoder sometimes never came back: black live for
// friends. Now the window is fitted inside, with black bars, and lower quality is the encoder's
// job (scaleResolutionDownBy), not a new canvas size.
function liveCanvasSize(pr) {
  return { w: Math.max(2, Math.round(pr.width / 2) * 2), h: Math.max(2, Math.round(pr.height / 2) * 2) };
}
function makeFramePipe(source, getPreset, watched = () => true) {
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d', { alpha: false });
  let stopped = false, lost = false, last = 0, lastSrc = 0, reader = null, srcW = 0, srcH = 0, noticed = false;
  c.addEventListener('contextlost', (e) => { e.preventDefault(); lost = true; });
  let size = liveCanvasSize(getPreset());
  c.width = size.w; c.height = size.h;
  const track = c.captureStream(0).getVideoTracks()[0];
  const clear = () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height); };
  // Until the source sends its first frame (a window that starts minimized or protected), friends
  // get a "waiting" card instead of nothing at all.
  const slate = () => {
    clear();
    ctx.fillStyle = '#A3AAB6'; ctx.font = `700 ${Math.round(c.height * 0.045)}px "Barlow Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Esperando a imagem… (janela minimizada?)', c.width / 2, c.height / 2);
    track.requestFrame();
  };
  clear();
  // A restored context is blank and a static window may never send another frame: paint a
  // slate instead of silent black. The next real frame redraws over it (srcW was reset).
  c.addEventListener('contextrestored', () => {
    lost = false; ctx = c.getContext('2d', { alpha: false }); srcW = srcH = 0;
    clear();
    const bh = Math.round(c.height * 0.09);
    ctx.fillStyle = '#EEF0F3'; ctx.font = `700 ${Math.round(bh * 0.45)}px "Barlow Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Imagem reiniciando · volta quando a janela mudar', c.width / 2, c.height / 2);
    noticed = false; try { track.requestFrame(); } catch {} last = performance.now();
  });
  const draw = (f) => {
    const sw = f.displayWidth, sh = f.displayHeight;
    if (sw !== srcW || sh !== srcH) { srcW = sw; srcH = sh; clear(); } // new shape: wipe old bars
    const k = Math.min(c.width / sw, c.height / sh);
    const w = Math.round(sw * k), h = Math.round(sh * k);
    ctx.drawImage(f, Math.floor((c.width - w) / 2), Math.floor((c.height - h) / 2), w, h);
  };
  const pump = async (vt) => {
    const r = (reader = new MediaStreamTrackProcessor({ track: vt, maxBufferSize: 1 }).readable.getReader());
    while (!stopped && reader === r) {
      let res;
      try { res = await r.read(); } catch { break; }
      if (res.done) break;
      const f = res.value;
      // Only the current reader counts as "the source is alive": an old one must not hide the slate.
      if (reader === r) { lastSrc = performance.now(); noticed = false; }
      try {
        if (!lost && reader === r && (watched() || performance.now() - last >= 200)) {
          draw(f);
          track.requestFrame();
          last = performance.now();
        }
      } catch {} finally { f.close(); }
    }
  };
  const start = (stream) => { const vt = stream.getVideoTracks()[0]; if (vt) pump(vt); };
  start(source);
  let slated = 0;
  const refresh = setInterval(() => {
    if (!stopped && !lost && !lastSrc && performance.now() - slated > 1000) { slated = performance.now(); slate(); }
    if (stopped || lost || !last) return;
    // A minimized window delivers no frames: keep the last image but say why it froze.
    if (lastSrc && performance.now() - lastSrc > 2500 && !noticed) {
      noticed = true;
      const bh = Math.round(c.height * 0.09);
      ctx.fillStyle = 'rgba(14,15,18,0.82)'; ctx.fillRect(0, c.height - bh, c.width, bh);
      ctx.fillStyle = '#EEF0F3'; ctx.font = `700 ${Math.round(bh * 0.45)}px "Barlow Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Janela minimizada ou parada · a imagem volta quando ela voltar', c.width / 2, c.height - bh / 2);
      track.requestFrame(); last = performance.now();
    }
    if (performance.now() - last > 500) { track.requestFrame(); last = performance.now(); }
  }, 250);
  return {
    track,
    // No cancel() here: cancelling can end the old capture track, whose 'ended' handler stops the
    // live. The old loop sees reader !== r and exits; switchScreen stops the old track itself.
    // Wipe the old source right away (one black frame) so a new window that sends nothing
    // can't keep re-broadcasting the previous screen; the stale-banner timer restarts too.
    // lastSrc/slated reset: until the new source's first frame, viewers see the waiting slate, not black.
    setSource(s) { reader = null; srcW = srcH = 0; if (!lost) { clear(); track.requestFrame(); } lastSrc = 0; slated = 0; noticed = false; start(s); },
    get drawn() { return last > 0; }, // the capture delivered at least one frame
    get height() { return c.height; },
    // Manual quality change (a different preset size): the one deliberate size change of a live.
    // Keep the last picture (stretched for one frame) instead of black: a static source may
    // never repaint it.
    resize(pr) {
      const n = liveCanvasSize(pr);
      if (n.w === c.width && n.h === c.height) return;
      let snap = null;
      try { snap = document.createElement('canvas'); snap.width = c.width; snap.height = c.height; snap.getContext('2d').drawImage(c, 0, 0); } catch { snap = null; }
      c.width = n.w; c.height = n.h; // resizing resets the 2D context state
      srcW = srcH = 0; clear();
      if (snap && !lost) { try { ctx.drawImage(snap, 0, 0, c.width, c.height); } catch {} }
      try { track.requestFrame(); last = performance.now(); } catch {}
    },
    stop() { stopped = true; clearInterval(refresh); reader?.cancel().catch(() => {}); track.stop(); },
  };
}

export { makeFramePipe, makeVideoPipe }; // for test/live-bench.js

function makeVideoPipe(source, getPreset) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.srcObject = source;
  v.play().catch(() => {});
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d', { alpha: false });
  let stopped = false, last = 0, lost = false;
  // Under heavy GPU load (games) the canvas can lose its context: skip frames until it's back,
  // keeping the last image instead of sending black.
  c.addEventListener('contextlost', (e) => { e.preventDefault(); lost = true; });
  c.addEventListener('contextrestored', () => { lost = false; ctx = c.getContext('2d', { alpha: false }); });
  const fit = () => {
    const pr = getPreset();
    const sw = v.videoWidth || pr.width, sh = v.videoHeight || pr.height;
    const k = Math.min(1, pr.width / sw, pr.height / sh);
    const w = Math.max(2, Math.round((sw * k) / 2) * 2), h = Math.max(2, Math.round((sh * k) / 2) * 2);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  };
  // Manual frame push (captureStream(0) + requestFrame): one outgoing frame per captured frame.
  // A fixed-rate captureStream(60) samples the canvas on its own clock, so against a 60 fps game it
  // beats — duplicated and skipped frames, which viewers see as judder even at "60 fps".
  const track = c.captureStream(0).getVideoTracks()[0];
  const push = typeof track.requestFrame === 'function' ? () => track.requestFrame() : () => {};
  const draw = () => {
    if (stopped || lost || v.readyState < 2 || !v.videoWidth) return;
    fit();
    try { ctx.drawImage(v, 0, 0, c.width, c.height); last = performance.now(); push(); } catch {}
  };
  const onFrame = () => { if (stopped) return; draw(); v.requestVideoFrameCallback(onFrame); };
  v.requestVideoFrameCallback(onFrame);
  // Window minimized → no compositor frames → requestVideoFrameCallback stops. Keep drawing on a timer.
  const watchdog = setInterval(() => { if (performance.now() - last > 1000 / getPreset().fps * 1.5) draw(); }, 1000 / 60);
  return {
    track,
    setSource(s) { v.srcObject = s; v.play().catch(() => {}); },
    get drawn() { return last > 0; },
    stop() { stopped = true; clearInterval(watchdog); track.stop(); v.srcObject = null; },
  };
}

function applyScreenParams(params, pr, canvasH = 0) {
  const enc = params.encodings[0];
  enc.maxBitrate = Math.round(pr.bitrate * 1.15);
  enc.maxFramerate = pr.fps;
  // Canvas height fixed for the live (makeFramePipe): smaller presets are an encoder downscale.
  enc.scaleResolutionDownBy = canvasH && pr.height && canvasH > pr.height ? canvasH / pr.height : 1;
  enc.priority = enc.networkPriority = 'high';
  params.degradationPreference = pr.keep === 'resolution' || (!pr.keep && pr.content === 'detail') ? 'maintain-resolution' : 'maintain-framerate';
}
async function tuneScreenSender(sender, pr) {
  try { const p = sender.getParameters(); if (p.encodings?.length) { applyScreenParams(p, pr); await sender.setParameters(p); } } catch {}
}
async function tuneAudioSender(sender, bitrate) {
  try { const p = sender.getParameters(); if (p.encodings?.length) { p.encodings[0].maxBitrate = bitrate; await sender.setParameters(p); } } catch {}
}

export class VoiceEngine extends EventTarget {
  constructor(socket) {
    super();
    this.socket = socket;
    this.roomId = null;
    this.peers = new Map(); // socketId -> peer
    this.mic = null;
    this.callGen = 0; // bumped on join/leave: a slow mic/camera/screen request from an old call is dropped
    this.micReq = 0; // newest setInput request wins
    this.cam = null;
    this.screen = null;
    this.screenPreset = SCREEN_PRESETS[DEFAULT_PRESET];
    this.muted = false;
    this.deafened = false;
    this.settings = { inputId: '', outputId: '', noise: 'ai', gate: true, gateDb: -50, volumes: {}, streamVolumes: {} };
    this.screenIds = new Set(); // remote stream ids that are screen shares (told by the app from voice state)
    this.unwatched = new Set(); // remote screen stream ids we chose not to receive
    // Hybrid live: first viewers get it P2P; later ones pull it from Cloudflare's SFU, where the
    // sharer uploads one copy. sfuApi is set by the app (proxy through our server).
    this.sfu = null;
    this.sfuApi = null;
    this.sfuAvailable = false;
    this.sfuScreen = null; // what we publish: { session, video, audio, mids }
    this.sfuStreams = new Map(); // streamId -> { stream, mids, el, userId } pulled from the SFU
    // Every live we watch (streamId -> via). Sent as a comma-joined 'watch' so each sharer counts us.
    this.watchSet = new Map();
    this.ctx = null;
    this.meters = new Map(); // key -> { analyser, buf }
    this.speaking = new Set();
    this.meterTimer = null;

    this.#watchDevices();
    socket.on('voice:peer-joined', ({ socketId, userId }) => {
      if (!this.roomId) return;
      if (userId) this.bindUser(socketId, userId);
      if (this.#adopt(socketId, userId)) return;
      // The newcomer offers to everyone already in the room: answer that instead of offering at the
      // same time (a collision could leave a link that never connects). If no offer comes (it
      // has no mic, or it kept an old link we dropped), we offer.
      this.gone?.delete(socketId);
      const room = this.roomId;
      setTimeout(() => { if (this.roomId === room && !this.peers.has(socketId) && !this.gone?.has(socketId)) this.#peer(socketId); }, 1500);
    });
    socket.on('voice:peer-left', ({ socketId, reason }) => { (this.gone ||= new Set()).add(socketId); this.#peerLeft(socketId, reason); });
    socket.on('rtc:signal', ({ from, data }) => this.#onSignal(from, data));
  }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  // Like Discord: follow the system default device. Plug a headset in mid-call and the mic and
  // output move to it; unplug the chosen one and we fall back to the default.
  #watchDevices() {
    navigator.mediaDevices?.addEventListener('devicechange', () => this.#devicesSoon());
  }

  // Debounced device re-check. Also run when our mic track ends: Windows can end it before (or
  // without) a devicechange.
  #devicesSoon() {
    clearTimeout(this.devTimer);
    this.devTimer = setTimeout(() => this.#onDevicesChanged().catch(() => {}), 700);
  }

  async #onDevicesChanged() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const has = (kind, id) => devices.some((d) => d.kind === kind && d.deviceId === id);
    const s = this.settings;
    // Output
    if (s.outputId && !has('audiooutput', s.outputId)) s.outputId = '';
    this.setOutput(s.outputId);
    // Input (only matters while in a call; the next join picks the right one anyway)
    if (!this.roomId) return;
    // No mic (joined listen-only) or ours died (USB unplugged, virtual device gone): pick one up as
    // soon as an input exists, or the user stays unheard until they rejoin.
    const dead = this.mic && this.mic.rawTrack?.readyState === 'ended';
    if (!this.mic || dead) {
      if (!devices.some((d) => d.kind === 'audioinput')) return;
      await this.setInput(s.inputId && has('audioinput', s.inputId) ? s.inputId : '');
      if (this.mic) this.#emit('device', { kind: 'mic', label: this.micLabel });
      return;
    }
    if (s.inputId && !has('audioinput', s.inputId)) {
      s.inputId = '';
      await this.reloadMic();
      return this.#emit('device', { kind: 'mic', fallback: true, label: this.micLabel });
    }
    if (!s.inputId) {
      const def = devices.find((d) => d.kind === 'audioinput' && d.deviceId === 'default');
      const defName = (def?.label || '').replace(/^(Padrão|Default|Comunicação|Communications)\s*-\s*/i, '');
      if (defName && this.micLabel && !this.micLabel.includes(defName) && !defName.includes(this.micLabel)) {
        await this.reloadMic();
        this.#emit('device', { kind: 'mic', label: this.micLabel });
      }
    }
  }

  get localKey() { return 'me'; }

  // Mic chain: browser echo cancel + AGC -> RNNoise (AI denoise, same family as Discord's Krisp)
  // -> noise gate (only transmit while talking). Returns the processed stream; .release() frees it.
  async #getMic() {
    const s = this.settings;
    if (s.noise === true) s.noise = 'ai';
    if (s.noise === false) s.noise = 'off';
    const constraints = (deviceId) => ({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: s.noise === 'browser',
        autoGainControl: true,
        channelCount: 1,
        sampleRate: 48000,
      },
    });
    let raw;
    try {
      raw = await navigator.mediaDevices.getUserMedia(constraints(s.inputId));
    } catch (e) {
      if (!s.inputId) throw e;
      // Chosen mic was unplugged: use the system default instead of failing.
      raw = await navigator.mediaDevices.getUserMedia(constraints(''));
      this.#emit('device', { kind: 'mic', fallback: true, label: raw.getAudioTracks()[0]?.label });
    }
    this.micLabel = raw.getAudioTracks()[0]?.label || '';
    const release = () => raw.getTracks().forEach((t) => t.stop());
    // The device track behind the chain: its health tells #onDevicesChanged the mic died
    // (a processed chain's own output track never ends by itself). Our own stop() doesn't fire 'ended'.
    const rawTrack = raw.getAudioTracks()[0];
    rawTrack?.addEventListener('ended', () => this.#devicesSoon());
    if (s.noise !== 'ai' && !s.gate) return Object.assign(raw, { release, rawTrack });
    try {
      const ctx = await this.#procContext();
      const src = ctx.createMediaStreamSource(raw);
      const nodes = [src];
      if (s.noise === 'ai') nodes.push(new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary: this.rnnoiseWasm }));
      if (s.gate) {
        this.gateNode = new NoiseGateWorkletNode(ctx, { openThreshold: s.gateDb, closeThreshold: s.gateDb - 6, holdMs: 220, maxChannels: 1 });
        nodes.push(this.gateNode);
      }
      // The worklets only fill channel 0. Copy it to both sides, otherwise friends hear us only
      // in the left ear (Opus is negotiated stereo for screen-share audio).
      const split = ctx.createChannelSplitter(2);
      const merge = ctx.createChannelMerger(2);
      const dest = ctx.createMediaStreamDestination();
      for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
      nodes[nodes.length - 1].connect(split);
      split.connect(merge, 0, 0);
      split.connect(merge, 0, 1);
      merge.connect(dest);
      nodes.push(split, merge, dest);
      const out = dest.stream;
      out.rawTrack = rawTrack;
      out.release = () => {
        release();
        nodes.forEach((n) => { try { n.disconnect(); n.destroy?.(); } catch {} });
        out.getTracks().forEach((t) => t.stop());
      };
      return out;
    } catch (e) {
      console.warn('noise suppression unavailable', e);
      if (s.noise !== 'ai') return Object.assign(raw, { release, rawTrack });
      // RNNoise didn't load (wasm/worklet): fall back to the browser's own suppression instead of
      // sending the raw mic. Same device that just worked.
      const dev = raw.getAudioTracks()[0]?.getSettings?.().deviceId || s.inputId;
      release();
      const c = constraints(dev);
      let alt;
      try { alt = await navigator.mediaDevices.getUserMedia({ audio: { ...c.audio, noiseSuppression: true } }); }
      catch { alt = await navigator.mediaDevices.getUserMedia(c); }
      const altTrack = alt.getAudioTracks()[0];
      altTrack?.addEventListener('ended', () => this.#devicesSoon());
      return Object.assign(alt, { release: () => alt.getTracks().forEach((t) => t.stop()), rawTrack: altTrack });
    }
  }

  async #procContext() {
    if (!this.procCtx || this.procCtx.state === 'closed') {
      this.procCtx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
      this.procReady = (async () => {
        const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
        this.rnnoiseWasm = await window.bando.readAsset(simd ? 'rnnoise_simd.wasm' : 'rnnoise.wasm');
        await this.procCtx.audioWorklet.addModule(new URL('./vendor/noise/rnnoiseWorklet.js', import.meta.url));
        await this.procCtx.audioWorklet.addModule(new URL('./vendor/noise/noiseGateWorklet.js', import.meta.url));
      })();
    }
    await this.procReady;
    if (this.procCtx.state === 'suspended') await this.procCtx.resume();
    return this.procCtx;
  }

  // Exposed for the settings mic test, so it hears exactly what friends hear.
  testMic() { return this.#getMic(); }

  // TURN relay credentials from our server (app sets engine.iceProvider). Cached for 12h.
  async #loadIce() {
    if (this.iceServers && Date.now() - this.iceAt < 12 * 3600 * 1000) return;
    try {
      const r = await this.iceProvider?.();
      if (r?.iceServers?.length) { this.iceServers = r.iceServers; this.iceAt = Date.now(); this.relay = !!r.relay; }
      this.sfuAvailable = !!r?.sfu;
    } catch {}
  }

  // Two fast clicks on rooms must not run two joins at once (two mics, the older answer applied
  // to the newer room): they queue.
  join(roomId) {
    const run = (this.joinChain || Promise.resolve()).then(() => this.#join(roomId));
    this.joinChain = run.catch(() => {});
    return run;
  }
  async #join(roomId) {
    if (this.roomId === roomId) return;
    if (this.roomId) await this.leave();
    const gen = ++this.callGen;
    if (this.screen) this.stopScreen(true); // an orphan live must never ride into a new call
    await this.#loadIce();
    try {
      this.mic = await this.#getMic();
    } catch (e) {
      this.mic = null;
      this.#emit('error', 'Sem acesso ao microfone — entrou só ouvindo.');
    }
    if (this.mic) this.mic.getAudioTracks().forEach((t) => (t.enabled = this.#micOpen()));
    this.roomId = roomId;
    const res = await new Promise((r) => this.socket.emit('voice:join', { roomId, state: { muted: this.muted || !this.mic, deafened: this.deafened } }, r));
    // Left/kicked while the ACK was in flight: leave() already cleaned up (and told the server).
    if (gen !== this.callGen || this.roomId !== roomId) return;
    if (!res?.ok) {
      this.#stopLocal();
      this.roomId = null;
      throw new Error(res?.error || 'Falha ao entrar');
    }
    if (!this.mic) this.muted = true;
    for (const p of res.peers) this.#peer(p.socketId);
    if (this.mic) this.#meter('me', this.mic);
    this.#startMeters();
    this.#emit('change');
  }

  async leave() {
    if (!this.roomId) return;
    this.callGen++;
    clearTimeout(this.pttTimer); this.pttDown = false;
    this.socket.emit('voice:leave', {}, () => {});
    for (const id of [...this.peers.keys()]) this.#dropPeer(id);
    for (const id of [...this.sfuStreams.keys()]) this.unwatchSfu(id);
    this.sfuScreen = null;
    this.sfu?.destroy();
    this.sfu = null;
    this.watchSet.clear();
    this.#stopLocal();
    this.roomId = null;
    this.speaking.clear();
    // Out of the call, the audio engines would keep a real-time thread waking every ~10 ms for the
    // rest of the session. Suspended, not closed: the next call resumes them (worklets stay loaded).
    for (const c of [this.ctx, this.procCtx, this.playCtx]) if (c && c.state === 'running') c.suspend().catch(() => {});
    this.#emit('change');
  }

  #stopLocal() {
    // Leaving while live never goes through stopScreen: end the live's side effects here too, or the
    // auto tick keeps running and the next call's camera stays lightened.
    if (this.screen) {
      clearInterval(this.liveTimer); this.liveTimer = null;
      this.camLight = false;
      this.pipe?.stop(); this.pipe = null;
      window.bando.boost?.(false);
    }
    this.mic?.release ? this.mic.release() : this.mic?.getTracks().forEach((t) => t.stop());
    for (const s of [this.cam, this.screen, this.screen?.source]) s?.getTracks().forEach((t) => t.stop());
    this.mic = this.cam = this.screen = null;
    for (const key of [...this.meters.keys()]) this.#unmeter(key);
    clearInterval(this.meterTimer);
    this.meterTimer = null;
  }

  #pushState() {
    this.socket.emit('voice:state', {
      muted: this.muted,
      deafened: this.deafened,
      video: this.cam?.id || null,
      screen: this.screen?.id || null,
      watch: [...this.watchSet.keys()].join(',') || null,
      via: [...this.watchSet.values()][0] || null, // one value is enough while the SFU is off (all p2p)
      sfu: this.sfuScreen ? { session: this.sfuScreen.session, video: this.sfuScreen.video, audio: this.sfuScreen.audio } : null,
    });
  }

  // Old single-value view (tests read it): the joined list and the first via.
  get watchState() {
    return { watch: [...this.watchSet.keys()].join(',') || null, via: [...this.watchSet.values()][0] || null };
  }

  // via set: we watch this live; via null: we stopped watching it (the others stay).
  setWatchState(id, via) {
    if (!id) return;
    if (via) this.watchSet.set(id, via); else this.watchSet.delete(id);
    this.#pushState();
  }

  // ---------- SFU (hybrid live) ----------
  #getSfu() {
    if (!this.sfu) {
      this.sfu = new SfuClient(this.sfuApi);
      this.sfu.onClosed = () => this.#emit('error', 'A conexão com o servidor de live caiu');
    }
    return this.sfu;
  }

  // Sharer: nobody watches through the SFU any more — stop that extra encode + upload.
  unpublishScreenFromSfu() {
    if (!this.sfuScreen) return;
    this.sfu?.close(this.sfuScreen.mids);
    this.sfuScreen = null;
    this.#pushState();
  }

  // How many friends watch our live. With nobody watching, the live pipe draws ~5 fps instead of
  // 60 (the capture keeps being read so it doesn't stall). Drop to 0 is delayed 1 s.
  setScreenAudience(n) {
    clearTimeout(this.audienceTimer);
    if (n > 0) this.#setAudience(n);
    else this.audienceTimer = setTimeout(() => this.#setAudience(0), 1000);
  }
  #setAudience(n) {
    const before = this.#liveLoad(this.screenAudience || 0);
    this.screenAudience = n;
    // Every direct viewer is one more encode + full upload: lighter per viewer as the audience grows.
    if (this.screen && before !== this.#liveLoad(n)) for (const p of this.peers.values()) this.#tune(p);
  }
  #liveLoad(n) { return n >= 4 ? 2 : n >= 3 ? 1 : 0; }
  #loadedPreset() {
    const pr = this.screenPreset, load = this.#liveLoad(this.screenAudience || 0);
    if (load === 2) return { ...pr, bitrate: Math.min(pr.bitrate, 2_200_000), fps: Math.min(pr.fps, 30) };
    if (load === 1) return { ...pr, bitrate: Math.min(pr.bitrate, 3_000_000) };
    return pr;
  }

  // Sharer: publish our live once to the SFU (asked by a viewer through rtc:signal).
  async publishScreenToSfu() {
    if (!this.screen || this.sfuScreen || this.sfuPublishing || !this.sfuAvailable) return;
    this.sfuPublishing = true;
    const stream = this.screen;
    try {
      const v = stream.getVideoTracks()[0];
      const a = stream.getAudioTracks()[0];
      const id = stream.id.replace(/[^\w]/g, '').slice(0, 40);
      const items = [{ track: v, name: `scr-${id}-v`, stream, prepare: (tr) => this.#preferLive(tr), tune: (s) => tuneScreenSender(s, this.screenPreset) }];
      if (a) items.push({ track: a, name: `scr-${id}-a`, stream, tune: (s) => tuneAudioSender(s, 160_000) });
      // No SDP munging here: extra fmtp params (x-google-*) made Cloudflare fail to match the codec,
      // so it forwarded packets with our payload type and viewers got 0 frames (black/frozen live).
      // Bitrate is capped by tuneScreenSender (setParameters) instead.
      const r = await this.#getSfu().push(items);
      if (this.screen !== stream) return this.sfu.close(r.mids); // stopped meanwhile
      this.sfuScreen = { session: r.sessionId, video: items[0].name, audio: a ? items[1].name : null, mids: r.mids };
      this.#pushState();
    } catch (e) {
      console.warn('sfu publish', e);
      this.#emit('error', 'Servidor de live indisponível agora');
    } finally {
      this.sfuPublishing = false;
    }
  }

  requestSfu(sharerSocketId) {
    this.socket.emit('rtc:signal', { to: sharerSocketId, data: { sfuNeed: true } });
  }

  // Viewer: pull a friend's live from the SFU.
  async watchSfu(streamId, userId, info) {
    if (this.sfuStreams.has(streamId)) return;
    const entry = { pending: true, userId, mids: [] };
    this.sfuStreams.set(streamId, entry);
    try {
      const got = await this.#getSfu().pull(info.session, [info.video, info.audio].filter(Boolean));
      if (this.sfuStreams.get(streamId) !== entry) return this.sfu.close(got.map((g) => g.mid));
      entry.mids = got.map((g) => g.mid);
      entry.stream = new MediaStream(got.map((g) => g.track));
      // A track arriving is not proof of video: SFU viewers once got packets and 0 decoded frames
      // forever. Wait (up to 8 s) for a decoded frame, else fail so the app falls back to P2P.
      const vt = got.find((g) => g.track.kind === 'video')?.track;
      if (vt) {
        const deadline = Date.now() + 8000;
        let ok = false;
        while (!ok && Date.now() < deadline && this.sfuStreams.get(streamId) === entry) {
          await new Promise((r) => setTimeout(r, 500));
          try {
            const st = await this.sfu?.pc?.getStats(vt);
            st?.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video' && (s.framesDecoded || 0) > 0) ok = true; });
          } catch {}
        }
        if (this.sfuStreams.get(streamId) !== entry) return; // unwatched meanwhile: unwatchSfu closed the mids
        if (!ok) { this.sfu?.close(entry.mids); throw new Error('SFU sem frames'); }
      }
      const at =got.find((g) => g.track.kind === 'audio')?.track;
      if (at) {
        const el = new Audio();
        el.autoplay = true;
        el.srcObject = new MediaStream([at]);
        if (this.settings.outputId) el.setSinkId?.(this.settings.outputId).catch(() => {});
        el.play().catch(() => {});
        entry.el = el;
        this.#level(el, el.srcObject, this.settings.streamVolumes?.[userId] ?? 1);
      }
      entry.pending = false;
      this.#emit('change');
    } catch (e) {
      this.sfuStreams.delete(streamId);
      throw e;
    }
  }

  unwatchSfu(streamId) {
    const e = this.sfuStreams.get(streamId);
    if (!e) return;
    this.sfuStreams.delete(streamId);
    if (e.el) { this.#level(e.el, null, 0); e.el.srcObject = null; }
    this.sfu?.close(e.mids);
    this.#emit('change');
  }

  setMuted(v) {
    this.muted = !!v;
    if (!this.muted && this.deafened) this.setDeafened(false);
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = this.#micOpen()));
    this.#pushState();
    this.#emit('change');
  }

  // Mic goes out only when not muted/deafened and, in push-to-talk mode, while the key is held.
  // pttReady (set by the app): a push-to-talk key exists and the listener works. Without it, push-to-talk
  // mode would leave the mic shut forever, so it behaves like voice mode instead.
  #micOpen() { return !this.muted && !this.deafened && (this.settings.inputMode !== 'ptt' || !this.pttReady || !!this.pttDown); }
  setPttReady(v) { this.pttReady = !!v; this.#applyMic(); }
  #applyMic() { this.mic?.getAudioTracks().forEach((t) => (t.enabled = this.#micOpen())); }

  // Push-to-talk key held / released. Release keeps the mic open 200 ms so the last word isn't cut.
  setPtt(down) {
    clearTimeout(this.pttTimer);
    if (down) { this.pttDown = true; this.#applyMic(); this.#emit('ptt'); return; }
    this.pttTimer = setTimeout(() => { this.pttDown = false; this.#applyMic(); this.#emit('ptt'); }, 200);
  }

  setInputMode(mode) {
    this.settings.inputMode = mode === 'ptt' ? 'ptt' : 'voice';
    this.pttDown = false;
    this.#applyMic();
  }

  setDeafened(v) {
    this.deafened = !!v;
    for (const p of this.peers.values()) this.#applyVolume(p);
    for (const e of this.sfuStreams.values()) if (e.el) this.#level(e.el, e.el.srcObject, this.settings.streamVolumes?.[e.userId] ?? 1);
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = this.#micOpen()));
    this.#pushState();
    this.#emit('change');
  }

  setUserVolume(userId, vol) {
    this.settings.volumes[userId] = vol;
    for (const p of this.peers.values()) if (p.userId === userId) this.#applyVolume(p);
  }

  // Volume of a friend's screen-share audio, separate from their mic.
  setStreamVolume(userId, vol) {
    (this.settings.streamVolumes ||= {})[userId] = vol;
    for (const p of this.peers.values()) if (p.userId === userId) this.#applyVolume(p);
    for (const e of this.sfuStreams.values()) if (e.el && e.userId === userId) this.#level(e.el, e.el.srcObject, vol);
  }

  markScreen(streamId) {
    if (!streamId || this.screenIds.has(streamId)) return;
    this.screenIds.add(streamId);
    for (const p of this.peers.values()) this.#applyVolume(p);
  }

  // Stop/start receiving a friend's live. Inactive transceivers make the sender stop encoding
  // for us, so not watching saves bandwidth and CPU on both sides.
  setWatching(streamId, on) {
    on ? this.unwatched.delete(streamId) : this.unwatched.add(streamId);
    for (const p of this.peers.values()) {
      for (const tr of p.recvByStream.get(streamId) || []) {
        const want = on ? 'recvonly' : 'inactive';
        if (tr.direction !== want && tr.currentDirection !== 'stopped') tr.direction = want;
      }
    }
  }

  // The live ended (voice state says so): drop what an unwatched live left behind. onremovetrack
  // skips unwatched streams (so "Assistir" can bring them back), so nobody else frees them.
  // A stream that still has tracks is never touched.
  forgetStream(streamId) {
    if (!streamId) return;
    this.unwatched.delete(streamId);
    for (const p of this.peers.values()) {
      const s = p.streams.get(streamId);
      if (!s || s.getTracks().length || p.meterStream === streamId) continue;
      const el = p.audioEls.get(streamId);
      if (el) { this.#level(el, null, 0); el.srcObject = null; p.audioEls.delete(streamId); }
      p.streams.delete(streamId);
      p.recvByStream.delete(streamId);
    }
    this.#emit('change');
  }

  // Rebuild the mic chain (device or noise settings changed) without leaving the call.
  async reloadMic() { return this.setInput(this.settings.inputId); }

  async setInput(deviceId) {
    this.settings.inputId = deviceId;
    if (!this.roomId) return; // no mic yet (joined listen-only) is fine: this picks one up
    const gen = this.callGen, req = ++this.micReq;
    let fresh;
    try { fresh = await this.#getMic(); } catch { return; } // no usable device: stay as we are
    const drop = () => (fresh.release ? fresh.release() : fresh.getTracks().forEach((t) => t.stop()));
    // Left the call, or a newer device pick took over while this one was opening.
    if (gen !== this.callGen || req !== this.micReq || !this.roomId) return drop();
    // Swap this.mic first, so leave() and newer requests always see (and release) the latest one.
    const old = this.mic;
    this.mic = fresh;
    this.#meter('me', this.mic);
    const track = fresh.getAudioTracks()[0];
    // First mic of a listen-only call goes out muted, even if it lands while #join still waits for
    // the server (before it sets muted): the user unmutes on purpose.
    if (!old) this.muted = true;
    track.enabled = this.#micOpen();
    if (!old) {
      // First mic of this call: add it to every link (renegotiates, like turning the camera on).
      // Still muted (joined listen-only), so the user unmutes on purpose.
      for (const p of this.peers.values()) this.#addStream(p, fresh, 'mic');
      this.#emit('change');
      return;
    }
    const senders = [];
    for (const p of this.peers.values()) {
      const s = p.pc.getSenders().find((x) => x.track?.kind === 'audio' && p.senderStreams.get(x) === 'mic');
      if (s) senders.push(s);
    }
    // All at once and each failure swallowed: one closing peer must not leave the others on the
    // old mic, nor skip releasing it. replaceTrack is ordered per pc, so a newer pick still wins.
    try {
      if (req === this.micReq && gen === this.callGen) await Promise.all(senders.map((s) => s.replaceTrack(track).catch(() => {})));
    } finally {
      old.release ? old.release() : old.getTracks().forEach((t) => t.stop());
    }
  }

  setOutput(deviceId) {
    this.settings.outputId = deviceId;
    for (const p of this.peers.values()) for (const el of p.audioEls.values()) el.setSinkId?.(deviceId || '').catch(() => {});
    for (const e of this.sfuStreams.values()) e.el?.setSinkId?.(deviceId || '').catch(() => {});
    this.playCtx?.setSinkId?.(deviceId || '').catch(() => {});
  }

  // Friend volume 0–200%. Up to 100% the <audio> element does it; above, an <audio> can't amplify,
  // so the stream goes through a GainNode and the element stays muted (Chromium only pulls remote
  // WebRTC audio while an element is playing it, so the element is kept, just silent).
  #level(el, stream, vol) {
    const v = Math.max(0, Math.min(2, +vol || 0));
    const unboost = () => { if (el.boost) { try { el.boost.src.disconnect(); el.boost.gain.disconnect(); } catch {} el.boost = null; } };
    if (v <= 1 || !stream) {
      unboost();
      el.volume = Math.min(1, v);
      el.muted = this.deafened;
      return;
    }
    try {
      if (!this.playCtx || this.playCtx.state === 'closed') {
        this.playCtx = new AudioContext({ latencyHint: 'interactive' });
        if (this.settings.outputId) this.playCtx.setSinkId?.(this.settings.outputId).catch(() => {});
      }
      if (this.playCtx.state === 'suspended') this.playCtx.resume().catch(() => {});
      if (el.boost?.stream !== stream) {
        unboost();
        const src = this.playCtx.createMediaStreamSource(stream);
        const gain = this.playCtx.createGain();
        src.connect(gain).connect(this.playCtx.destination);
        el.boost = { src, gain, stream };
      }
      el.boost.gain.gain.value = this.deafened ? 0 : v;
      el.volume = 1;
      el.muted = true;
    } catch {
      unboost();
      el.volume = 1;
      el.muted = this.deafened;
    }
  }

  static makePreset(presetKey, mbps, priority) {
    let preset = SCREEN_PRESETS[presetKey] || SCREEN_PRESETS[DEFAULT_PRESET];
    if (priority === 'res') preset = { ...preset, keep: 'resolution' };
    if (priority === 'fps') preset = { ...preset, keep: 'framerate' };
    if (mbps > 0) preset = { ...preset, bitrate: Math.round(mbps * 1e6), floor: Math.round(mbps * 0.35e6) };
    return { ...preset, key: SCREEN_PRESETS[presetKey] ? presetKey : DEFAULT_PRESET, mbps, priority };
  }

  // Preset for the current rung of the automatic quality. Low floor so congestion control can
  // always back off bitrate instead of dropping frames; the ladder handles resolution.
  #autoPreset() {
    const rung = LIVE_LADDER[this.liveRung] || DEFAULT_PRESET;
    const pr = { ...SCREEN_PRESETS[rung], floor: AUTO.floor, keep: this.liveKeep === 'res' ? 'resolution' : 'framerate', key: 'auto', rung };
    return this.screenCodec === 'VP8' ? softCap(pr) : pr;
  }

  // SDP min/max bitrate is fixed at negotiation and a rung change doesn't renegotiate: in auto mode
  // negotiate the widest window (top ceiling, bottom floor). The per-rung ceiling comes from
  // applyScreenParams (maxBitrate) on every step.
  #sdpPreset() {
    if (!this.liveAuto) return this.screenPreset;
    return { ...this.screenPreset, bitrate: this.screenCodec === 'VP8' ? 2_500_000 : SCREEN_PRESETS['720p60'].bitrate, floor: AUTO.floor };
  }

  #preferLive(tr) { return this.screenCodec === 'H264' ? preferH264(tr) : preferCodec(tr, 'video/VP8'); }

  // Change quality while live: new capture constraints + encoder caps, no renegotiation.
  // presetKey 'auto' = automatic quality (see #autoLiveStep); anything else locks it.
  async retuneScreen(presetKey, mbps, priority) {
    if (!this.screen) return;
    let preset;
    if (presetKey === 'auto') {
      if (!this.liveAuto) { this.liveRung = this.liveTop ?? 0; this.#resetAuto(); }
      this.liveAuto = true;
      this.liveKeep = priority;
      preset = this.#autoPreset();
    } else {
      this.liveAuto = false;
      preset = VoiceEngine.makePreset(presetKey, mbps, priority);
      if (this.screenCodec === 'VP8') preset = softCap(preset);
      this.pipe?.resize?.(preset); // a chosen quality may be a different size; auto steps never resize
    }
    await this.#applyScreenPreset(preset);
  }

  // New capture constraints + encoder caps on every link, no renegotiation.
  async #applyScreenPreset(preset) {
    if (!this.screen) return;
    this.screenPreset = preset;
    const vt = this.screen.getVideoTracks()[0];
    const cap = this.screen.source?.getVideoTracks()[0] || vt;
    try { await cap.applyConstraints({ width: { max: preset.width }, height: { max: preset.height }, frameRate: { ideal: preset.fps, max: preset.fps } }); } catch {}
    for (const p of this.peers.values()) this.#tune(p);
    if (this.sfu?.pc) for (const s of this.sfu.pc.getSenders()) if (s.track === vt) tuneScreenSender(s, preset);
    this.#emit('change');
  }

  // Swap what we're showing (other screen/window) without ending the live: the new capture's
  // track replaces the old one in every sender and inside the same MediaStream, so viewers keep
  // watching (same stream id, no renegotiation).
  // Fast picks run one at a time and only the newest one runs: an older capture finishing late
  // must not overwrite the newer source (or stop its tracks). A skipped one resolves undefined.
  switchScreen(sourceId, withAudio) {
    const op = (this.switchGen = (this.switchGen || 0) + 1);
    const run = () => (this.switchGen === op ? this.#doSwitchScreen(sourceId, withAudio, op) : undefined);
    const p = (this.switchQ || Promise.resolve()).then(run, run);
    this.switchQ = p.catch(() => {});
    return p;
  }

  async #doSwitchScreen(sourceId, withAudio, op) {
    if (!this.screen) return;
    const live = this.screen; // taken before awaiting: the live may end (or be replaced) meanwhile
    const preset = this.screenPreset;
    await window.bando.selectScreen({ id: sourceId, audio: !!withAudio });
    const fresh = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: preset.width, max: preset.width }, height: { ideal: preset.height, max: preset.height }, frameRate: { ideal: preset.fps, max: preset.fps } },
      audio: withAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } : false,
    });
    if (this.screen !== live || this.switchGen !== op) { fresh.getTracks().forEach((t) => t.stop()); return; }
    const nv = fresh.getVideoTracks()[0];
    nv.contentHint = preset.content;
    if (this.pipe) {
      nv.addEventListener('ended', () => { if (this.screen === live && live.source === fresh) this.stopScreen(); });
      this.pipe.setSource(new MediaStream([nv]));
    } else {
      nv.addEventListener('ended', () => { if (this.screen === live && live.getVideoTracks()[0] === nv) this.stopScreen(); });
    }
    const oldV = this.pipe ? null : live.getVideoTracks()[0];
    const oldA = live.getAudioTracks()[0];
    const na = fresh.getAudioTracks()[0] || null;
    // Asked for audio but the new capture brought none: keep the old track. Windows loopback is
    // the whole PC's sound, not the window's, so it is still right. (stopScreen stops live's tracks.)
    const keepA = !!withAudio && !!oldA && !na;
    const senders = [...[...this.peers.values()].flatMap((p) => p.pc.getSenders()), ...(this.sfu?.pc?.getSenders() || [])];
    for (const s of senders) {
      if (oldV && s.track === oldV) await s.replaceTrack(nv).catch(() => {});
      else if (oldA && !keepA && s.track === oldA) await s.replaceTrack(na).catch(() => {});
    }
    if (oldV) { live.removeTrack(oldV); live.addTrack(nv); oldV.stop(); }
    if (oldA && !keepA) { live.removeTrack(oldA); oldA.stop(); if (na) live.addTrack(na); }
    live.source?.getTracks().forEach((t) => t !== nv && t !== na && !(keepA && t === oldA) && t.stop());
    live.source = fresh;
    this.screenSourceId = sourceId;
    this.#emit('change');
    return { audioDropped: !!na && !oldA }; // adding PC audio mid-live needs a restart
  }

  // presetKey 'auto' captures at the top rung's size (1280x720@60) so stepping up never needs a new
  // capture, then starts on the top rung this PC can do.
  async startScreen(presetKey, sourceId, withAudio, mbps, priority) {
    // Leaving the call (or a newer start) while the capture/GPU check is pending must not bring
    // a live back to life outside the call: drop the fresh capture instead.
    const room = this.roomId, gen = this.callGen, op = (this.screenGen = (this.screenGen || 0) + 1);
    if (!room) throw new Error('Fora da call');
    const stale = (s) => {
      if (this.roomId === room && this.callGen === gen && this.screenGen === op) return false;
      s?.getTracks().forEach((t) => t.stop());
      return true;
    };
    const auto = presetKey === 'auto';
    const preset = VoiceEngine.makePreset(auto ? LIVE_LADDER[0] : presetKey, auto ? 0 : mbps, auto ? undefined : priority);
    this.screenSourceId = sourceId;
    this.screenPreset = preset;
    const capture = async (audio) => {
      await window.bando.selectScreen({ id: sourceId, audio });
      return navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: preset.fps, max: preset.fps },
        },
        audio: audio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } : false,
      });
    };
    let stream;
    try {
      stream = await capture(!!withAudio);
    } catch (e) {
      if (!withAudio) throw e;
      // PC-audio capture failed on this machine: go live without it rather than not at all.
      stream = await capture(false);
      this.#emit('error', 'Som do PC não funcionou neste computador: live sem o som do PC.');
    }
    if (stale(stream)) throw new Error('Saiu da call');
    const vt = stream.getVideoTracks()[0];
    vt.contentHint = preset.content;
    try { await vt.applyConstraints({ frameRate: { ideal: preset.fps, max: preset.fps }, width: { max: preset.width }, height: { max: preset.height } }); } catch {}
    // GPU path when the PC has a hardware H.264 encoder (settings.liveGpu === false forces VP8/CPU).
    // Checked before touching the current live, so a stale start changes nothing.
    const gpu = this.settings.liveGpu !== false && (await gpuH264Available(preset));
    if (stale(stream)) throw new Error('Saiu da call');
    vt.addEventListener('ended', () => this.stopScreen());
    if (this.screen) this.stopScreen(true);
    this.liveAuto = auto;
    this.liveKeep = auto ? priority : undefined;
    this.screenCodec = gpu ? 'H264' : 'VP8';
    // No hardware encoder: the processor encodes the live while the game also needs it. 720p60
    // there gave friends 1-2 fps; hold it to 720p30 and a lighter bitrate. In auto mode that is
    // rung 1 (rungs 0 and 1 are identical after softCap).
    this.liveTop = gpu ? 0 : 1;
    if (auto) { this.liveRung = this.liveTop; this.screenPreset = this.#autoPreset(); }
    else if (!gpu) this.screenPreset = softCap(this.screenPreset);
    if (auto || !gpu) {
      try { await vt.applyConstraints({ frameRate: { ideal: this.screenPreset.fps, max: this.screenPreset.fps }, width: { max: this.screenPreset.width }, height: { max: this.screenPreset.height } }); } catch {}
      if (stale(stream)) throw new Error('Saiu da call');
    }
    this.screenAudience = 0;
    this.pipe = gpu ? makeCanvasPipe(new MediaStream([vt]), () => this.screenPreset, () => this.screenAudience > 0) : null;
    if (this.pipe) this.pipe.track.contentHint = preset.content;
    const out = this.pipe ? new MediaStream([this.pipe.track, ...stream.getAudioTracks()]) : stream;
    out.source = stream; // original capture, stopped together
    this.screen = out;
    for (const p of this.peers.values()) this.#addStream(p, out, 'screen');
    window.bando.boost?.(true);
    this.#pushState();
    this.#emit('change');
    this.#resetAuto();
    clearInterval(this.liveTimer);
    this.liveTimer = setInterval(() => this.#autoLiveTick(), 1000);
  }

  stopScreen(silent) {
    if (!this.screen) return;
    const stream = this.screen;
    this.screen = null;
    clearInterval(this.liveTimer); this.liveTimer = null;
    // Camera lightening only lasts for the live that needed it.
    if (this.camLight) { this.camLight = false; for (const p of this.peers.values()) this.#tune(p); }
    this.pipe?.stop(); this.pipe = null;
    stream.getTracks().forEach((t) => t.stop());
    stream.source?.getTracks().forEach((t) => t.stop());
    window.bando.boost?.(false);
    for (const p of this.peers.values()) this.#removeStream(p, 'screen');
    if (this.sfuScreen) { this.sfu?.close(this.sfuScreen.mids); this.sfuScreen = null; }
    if (!silent) { this.#pushState(); this.#emit('change'); }
  }

  // ---------- automatic live quality ----------
  #resetAuto() {
    const now = performance.now() / 1000;
    this.auto = { bad: [], clean: 0, pauseUntil: now + AUTO.warmupS, warmUntil: now + AUTO.warmupS, lastUpAt: 0, lastUpInto: -1, holdUntil: 0, gpuDead: 0, idle: true, sig: '' };
    this.downAt = null;
    this.lastSample = null;
  }

  // One encoder sample per second, as deltas from each live sender's previous counters (a Map per
  // sender). Limitation is the worst link's, encoded frames the busiest link's: with several direct
  // viewers the struggling link must drive the decision, not the healthiest one. null until at least
  // one sender has a baseline.
  async #liveSample() {
    const senders = this.#screenSenders();
    const prev = this.lastSample || new Map(), next = new Map();
    let any = false, cpuS = 0, netS = 0, encodedD = 0;
    for (const sender of senders) {
      const stats = await sender.getStats().catch(() => null);
      stats?.forEach((r) => {
        if (r.type !== 'outbound-rtp' || r.kind === 'audio') return;
        const lim = r.qualityLimitationDurations || {};
        const cur = { id: r.id, enc: r.framesEncoded || 0, cpu: lim.cpu || 0, net: lim.bandwidth || 0 };
        next.set(sender, cur);
        const p = prev.get(sender);
        if (!p || p.id !== cur.id) return; // new or renegotiated link: baseline only
        any = true;
        cpuS = Math.max(cpuS, cur.cpu - p.cpu);
        netS = Math.max(netS, cur.net - p.net);
        encodedD = Math.max(encodedD, cur.enc - p.enc);
      });
    }
    this.lastSample = next;
    return any ? { cpuS, netS, encodedD } : null;
  }

  // Every sender carrying the live's video: direct viewers plus the SFU upload.
  #screenSenders() {
    const senders = [];
    for (const p of this.peers.values()) {
      const sender = [...p.senderStreams].find(([s, k]) => k === 'screen' && s.track?.kind === 'video')?.[0];
      if (sender) senders.push(sender);
    }
    const vt = this.screen?.getVideoTracks()[0];
    for (const s of this.sfu?.pc?.getSenders() || []) if (vt && s.track === vt) senders.push(s);
    return senders;
  }

  async #autoLiveTick() {
    if (!this.screen || !this.auto || this.liveTicking) return;
    this.liveTicking = true;
    try { await this.#autoLiveStep(); } catch (e) { console.warn('live auto', e); } finally { this.liveTicking = false; }
  }

  // Reports the live's state every tick (locked or auto) and, in auto, steps the ladder:
  // down after 6 of 8 limited seconds, up after 30 clean ones.
  async #autoLiveStep() {
    const a = this.auto, now = performance.now() / 1000;
    const report = (state) => {
      const sig = `${state}|${this.liveRung}|${this.liveAuto}`;
      if (a.sig === sig) return;
      a.sig = sig;
      this.#emit('livequality', { state, rung: LIVE_LADDER[this.liveRung], auto: !!this.liveAuto });
    };
    // Nobody watching: the pipe draws ~5 fps, so the stats mean nothing.
    if (!this.screenAudience) {
      report('idle');
      a.bad = []; a.clean = 0; a.idle = true; this.lastSample = null;
      return;
    }
    if (a.idle) { a.idle = false; a.warmUntil = now + AUTO.watchWarmupS; a.pauseUntil = Math.max(a.pauseUntil, a.warmUntil); }
    const s = await this.#liveSample();
    if (!s || !this.screen || this.auto !== a) return;
    // GPU dead-man: the canvas pipe stalled (no frames encoded with a viewer watching).
    // Only once the capture has delivered a frame: a source that sends nothing from the start (a
    // minimized window) would look the same on the CPU path, and turning the GPU off wouldn't help.
    if (this.pipe?.drawn && now >= a.warmUntil && s.encodedD === 0) a.gpuDead++; else a.gpuDead = 0;
    if (a.gpuDead === AUTO.gpuDeadTicks) { this.#emit('livegpufail'); return; }
    // fps isn't used: a static screen legitimately sends few frames. Encoder drops under load show
    // up as a 'cpu' limitation.
    const netS = now < a.warmUntil ? 0 : s.netS; // bandwidth estimate still ramping
    const isBad = s.cpuS + netS >= AUTO.badLimitedS;
    a.bad.push({ isBad, reason: s.cpuS >= netS ? 'cpu' : 'net' });
    if (a.bad.length > AUTO.window) a.bad.shift();
    a.clean = isBad ? 0 : a.clean + 1;
    const bads = a.bad.filter((x) => x.isBad);
    const reason = bads.filter((x) => x.reason === 'cpu').length >= bads.length / 2 ? 'cpu' : 'net';
    const trouble = bads.length >= AUTO.badNeeded;
    report(trouble ? reason : this.downAt && now - this.downAt.at < 60 ? this.downAt.reason : 'ok');
    if (!this.liveAuto || now < a.pauseUntil) return; // locked: report only
    if (trouble) {
      if (reason === 'cpu' && this.cam && !this.camLight) {
        // Lighter camera first: it's a second encode the live competes with. Rung unchanged.
        this.camLight = true;
        for (const p of this.peers.values()) this.#tune(p);
      } else if (this.liveRung < LIVE_LADDER.length - 1) {
        if (this.liveRung === a.lastUpInto && now - a.lastUpAt < AUTO.yoyoS) a.holdUntil = now + AUTO.yoyoHoldS;
        this.liveRung++;
        this.downAt = { at: now, reason };
        await this.#applyScreenPreset(this.#autoPreset());
      }
      a.pauseUntil = now + AUTO.cooldownS; a.bad = []; a.clean = 0;
      return;
    }
    if (a.clean >= AUTO.cleanForUp && this.liveRung > this.liveTop && now - a.lastUpAt >= AUTO.upEveryS && now >= a.holdUntil) {
      a.lastUpAt = now;
      a.lastUpInto = --this.liveRung;
      await this.#applyScreenPreset(this.#autoPreset());
      a.pauseUntil = now + AUTO.cooldownS; a.clean = 0;
    }
  }

  // Open a camera. Phone-as-webcam apps (Iriun, DroidCam, Camo) and OBS Virtual Camera show up as
  // normal devices; some only accept their own resolution, so retry without size hints.
  static async openCamera(deviceId) {
    const base = deviceId ? { deviceId: { exact: deviceId } } : {};
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { ...base, width: { ideal: CAMERA.width }, height: { ideal: CAMERA.height }, frameRate: { ideal: CAMERA.fps } } });
    } catch (e) {
      if (e.name === 'NotAllowedError') throw e;
      return navigator.mediaDevices.getUserMedia({ video: Object.keys(base).length ? base : true });
    }
  }

  async startCamera(deviceId = this.settings.camId) {
    const gen = this.callGen;
    const cam = await VoiceEngine.openCamera(deviceId);
    // Left (or changed) the call while the camera opened, or a double click already turned it on.
    if (gen !== this.callGen || !this.roomId || this.cam) { cam.getTracks().forEach((t) => t.stop()); return; }
    this.cam = cam;
    // Unplugged / driver restart / permission revoked: turn the camera off for real instead of
    // advertising camera-on with a dead black sender. The guard ignores an old camera's late 'ended'.
    cam.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.cam === cam) this.stopCamera(); });
    for (const p of this.peers.values()) this.#addStream(p, this.cam, 'cam');
    this.#pushState();
    this.#emit('change');
  }

  stopCamera() {
    if (!this.cam) return;
    this.cam.getTracks().forEach((t) => t.stop());
    this.cam = null;
    for (const p of this.peers.values()) this.#removeStream(p, 'cam');
    this.#pushState();
    this.#emit('change');
  }

  // Remote stream lookup for the UI (participant.video / participant.screen hold stream ids).
  remoteStream(socketId, streamId) {
    return this.sfuStreams.get(streamId)?.stream || this.peers.get(socketId)?.streams.get(streamId) || null;
  }

  // ---------- surviving a server reconnect ----------
  // The server (signaling) can restart (deploys) or a socket can blip, but voice/video flow
  // directly between PCs. So we keep every RTCPeerConnection alive and, when the same friend shows
  // up again with a new socket id, we re-key the existing connection instead of rebuilding it.
  #adopt(newSid, userId) {
    if (!userId || this.peers.has(newSid)) return false;
    const p = [...this.peers.values()].find((x) => x.userId === userId && x.socketId !== newSid && x.pc.connectionState !== 'closed');
    if (!p) return false;
    const old = p.socketId;
    clearTimeout(p.orphan); p.orphan = null;
    this.peers.delete(old);
    if (this.meters.has(old)) { this.meters.set(newSid, this.meters.get(old)); this.meters.delete(old); }
    this.speaking.delete(old);
    p.socketId = newSid;
    p.polite = this.socket.id > newSid;
    this.peers.set(newSid, p);
    this.#emit('change');
    return true;
  }

  #peerLeft(socketId, reason) {
    const p = this.peers.get(socketId);
    if (!p) return;
    const alive = ['connected', 'connecting'].includes(p.pc.connectionState);
    if (reason === 'leave' || !alive) return this.#dropPeer(socketId);
    // Their socket dropped but the media link is up: give them 20 s to come back.
    clearTimeout(p.orphan);
    p.orphan = setTimeout(() => this.#dropPeer(p.socketId), 20000);
  }

  // Called by the app after the WebSocket reconnects while we're still in a call.
  // Resolves false when nothing was resumed (left meanwhile, or a transport failure that retries).
  async resume() {
    if (!this.roomId) return false;
    const gen = this.callGen, room = this.roomId;
    for (const p of this.peers.values()) { clearTimeout(p.orphan); p.orphan = setTimeout(() => this.#dropPeer(p.socketId), 20000); }
    const res = await new Promise((r) => this.socket.emit('voice:join', { roomId: room, state: { muted: this.muted || !this.mic, deafened: this.deafened } }, r));
    if (gen !== this.callGen || this.roomId !== room) return false; // left or switched call meanwhile: don't touch the new state
    if (!res?.ok) {
      // Transport failure (socket dropped / no answer), not a server rejection: keep the call and the
      // peers (their 20 s orphan timers stay armed); the next 'connect' runs resume() again.
      // These strings come from net.js; if they change, this falls back to leaving (safe).
      if (res?.error === 'sem conexão' || res?.error === 'sem resposta') {
        // Open socket that never answered: force a reconnect so resume is retried.
        if (res.error === 'sem resposta' && this.socket.connected) { const ws = this.socket.ws; try { ws.close(); } catch {} }
        return false;
      }
      await this.leave(); throw new Error(res?.error || 'Caiu da call');
    }
    for (const x of res.peers) {
      if (x.userId) this.bindUser(x.socketId, x.userId);
      if (!this.#adopt(x.socketId, x.userId)) this.#peer(x.socketId);
      // Still in the room under the same socket (only we reconnected): keep them.
      const p = this.peers.get(x.socketId);
      if (p) { clearTimeout(p.orphan); p.orphan = null; }
    }
    // Our own socket id changed: the polite/impolite roles depend on it and must match what the
    // friends compute (they re-key us with the new id), or a renegotiation can deadlock.
    for (const p of this.peers.values()) p.polite = this.socket.id > p.socketId;
    this.#pushState(); // camera / live / watching / sfu info
    this.#emit('change');
    return true;
  }

  // ---------- peers ----------
  #peer(socketId) {
    if (this.peers.has(socketId)) return this.peers.get(socketId);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers || DEFAULT_ICE, bundlePolicy: 'max-bundle' });
    const p = {
      pc, socketId, userId: this.sidUser?.get(socketId) || null,
      polite: this.socket.id > socketId,
      makingOffer: false, ignoreOffer: false, earlyCands: [],
      streams: new Map(), audioEls: new Map(), senderStreams: new Map(), recvByStream: new Map(),
    };
    this.peers.set(socketId, p);
    this.#retuneCams();
    const send = (data) => this.socket.emit('rtc:signal', { to: p.socketId, data }); // p.socketId: changes on re-key

    pc.onicecandidate = ({ candidate }) => candidate && send({ candidate });
    pc.onnegotiationneeded = async () => {
      try {
        p.makingOffer = true;
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription({ type: offer.type, sdp: this.#munge(p, offer.sdp) });
        send({ description: pc.localDescription });
        // An offer the friend never answers (lost, or dropped in a collision) would leave this link
        // waiting forever, and whatever it added (our mic!) never reaches them: take it back and
        // offer again.
        clearTimeout(p.offerTimer);
        p.offerTimer = setTimeout(async () => {
          if (pc.signalingState !== 'have-local-offer' || pc.connectionState === 'closed') return;
          try { await pc.setLocalDescription({ type: 'rollback' }); } catch {}
          if (!p.makingOffer && pc.signalingState === 'stable') pc.onnegotiationneeded?.();
        }, 6000);
      } catch (e) {
        console.warn('negotiation', e?.name, e?.message);
      } finally {
        p.makingOffer = false;
      }
    };
    pc.ontrack = ({ track, streams, transceiver }) => {
      const stream = streams[0] || new MediaStream([track]);
      p.streams.set(stream.id, stream);
      if (!p.recvByStream.has(stream.id)) p.recvByStream.set(stream.id, new Set());
      p.recvByStream.get(stream.id).add(transceiver);
      if (this.unwatched.has(stream.id)) transceiver.direction = 'inactive';
      if (track.kind === 'audio' && !p.audioEls.has(stream.id)) {
        const el = new Audio();
        el.autoplay = true;
        el.srcObject = stream;
        el.muted = this.deafened;
        if (this.settings.outputId) el.setSinkId?.(this.settings.outputId).catch(() => {});
        p.audioEls.set(stream.id, el);
        el.play().catch(() => {});
        if (!p.meterStream && !this.screenIds.has(stream.id)) { p.meterStream = stream.id; this.#meter(socketId, stream); }
        this.#applyVolume(p);
      }
      // An ended live leaves an empty stream: drop it and its audio chain, or every live a friend
      // does piles up another <audio> + boost nodes until they disconnect. screenIds/unwatched are
      // the app's (from voice state). The mic's metered stream is left alone.
      stream.onremovetrack = () => {
        // Not for a live we only stopped watching (its tracks also go away): "Assistir" needs them back.
        if (!stream.getTracks().length && p.streams.get(stream.id) === stream && p.meterStream !== stream.id && !this.unwatched.has(stream.id)) {
          const el = p.audioEls.get(stream.id);
          if (el) { this.#level(el, null, 0); el.srcObject = null; p.audioEls.delete(stream.id); }
          p.streams.delete(stream.id);
          p.recvByStream.delete(stream.id);
        }
        this.#emit('change');
      };
      this.#emit('change');
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
      watchIce();
      this.#emit('change');
    };
    // A link that never gets going (stuck "new"/"connecting") or drops for a while. Seen in tests:
    // after an offer collision Chromium can leave one side gathering forever with no address at
    // all, and an ICE restart doesn't revive it. So one side (the impolite one, so both don't) throws
    // the link away and starts a fresh one; the friend's side rebuilds too when the new offer
    // doesn't fit its old link (see #onSignal). The polite side just retries ICE.
    let iceTries = 0;
    const watchIce = () => {
      clearTimeout(p.iceTimer);
      if (pc.connectionState === 'connected' || pc.connectionState === 'closed') { if (pc.connectionState === 'connected') iceTries = 0; return; }
      p.iceTimer = setTimeout(() => {
        if (this.peers.get(p.socketId) !== p || pc.connectionState === 'connected') return;
        if (!p.polite && (p.rebuilds || 0) < 3) return this.#rebuild(p.socketId);
        if (pc.signalingState === 'stable' && pc.remoteDescription && iceTries < 4) { iceTries++; pc.restartIce(); }
        watchIce();
      }, 12000);
    };
    watchIce();

    if (this.mic) this.#addStream(p, this.mic, 'mic');
    if (this.cam) this.#addStream(p, this.cam, 'cam');
    if (this.screen) this.#addStream(p, this.screen, 'screen');
    return p;
  }

  #applyVolume(p) {
    const mic = (p.userId && this.settings.volumes[p.userId]) ?? 1;
    const live = (p.userId && this.settings.streamVolumes?.[p.userId]) ?? 1;
    for (const [streamId, el] of p.audioEls) this.#level(el, el.srcObject, this.screenIds.has(streamId) ? live : mic);
  }

  // Remember who is behind each socket even before the peer exists: voice:update can arrive
  // before voice:peer-joined, and a peer without userId ignores the per-friend volume.
  bindUser(socketId, userId) {
    (this.sidUser ||= new Map()).set(socketId, userId);
    const p = this.peers.get(socketId);
    if (p && p.userId !== userId) { p.userId = userId; this.#applyVolume(p); }
  }

  #addStream(p, stream, kind) {
    for (const track of stream.getTracks()) {
      // Dedicated send-only transceiver per track: never shared with what we receive, so a
      // friend toggling "watch" on our live can't collide with our own mic/cam.
      // Reuse one of our idle send transceivers (from a stopped cam/live) so m-lines don't pile up.
      let tr = [...(p.ownIdle || [])].find((t) => t.receiver.track.kind === track.kind);
      if (tr) {
        p.ownIdle.delete(tr);
        tr.sender.replaceTrack(track);
        tr.sender.setStreams(stream);
        tr.direction = 'sendonly';
      } else {
        tr = p.pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
      }
      p.senderStreams.set(tr.sender, kind);
      if (track.kind === 'video') kind === 'screen' ? this.#preferLive(tr) : preferH264(tr);
    }
    this.#tune(p);
  }

  #removeStream(p, kind) {
    for (const [sender, k] of p.senderStreams) {
      if (k !== kind) continue;
      const tr = p.pc.getTransceivers().find((t) => t.sender === sender);
      try { p.pc.removeTrack(sender); } catch {}
      if (tr) (p.ownIdle ||= new Set()).add(tr);
      p.senderStreams.delete(sender);
    }
  }

  // Which m-sections carry a live (ours or a friend's): by msid (stream id) or by mid of our own
  // screen senders / the transceivers receiving a friend's screen.
  #munge(p, sdp) {
    const mids = new Set();
    for (const [sender, kind] of p.senderStreams) {
      if (kind !== 'screen') continue;
      const tr = p.pc.getTransceivers().find((t) => t.sender === sender);
      if (tr?.mid) mids.add(tr.mid);
    }
    for (const [id, set] of p.recvByStream) if (this.screenIds.has(id)) for (const tr of set) if (tr.mid) mids.add(tr.mid);
    const ids = new Set([this.screen?.id, ...this.screenIds].filter(Boolean));
    const preset = this.screen ? this.#sdpPreset() : SCREEN_PRESETS[DEFAULT_PRESET];
    return mungeSdp(sdp, (mid, msid) => mids.has(mid) || ids.has(msid), preset);
  }

  // Bitrate / framerate caps per sender. Must run after negotiation creates encodings.
  async #tune(p) {
    for (const [sender, kind] of p.senderStreams) {
      if (!sender.track) continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings?.length) continue;
        const enc = params.encodings[0];
        if (kind === 'screen' && sender.track.kind === 'video') {
          applyScreenParams(params, this.#loadedPreset(), this.pipe?.height);
        } else if (kind === 'cam') {
          // The camera goes out once per friend (mesh): lighter as the call grows, so it doesn't
          // eat the upload and the encoder the live and the voice need.
          const n = this.peers.size;
          enc.maxBitrate = n <= 1 ? CAMERA.bitrate : n === 2 ? 1_200_000 : 700_000;
          enc.scaleResolutionDownBy = n >= 4 ? 2 : n >= 3 ? 1.5 : 1; // 720p -> 480p -> 360p
          enc.maxFramerate = n >= 3 ? 15 : CAMERA.fps; // one encode per friend: halve them in bigger calls
          params.degradationPreference = 'balanced';
          // PC at its limit during an auto live: the camera gives way first (see #autoLiveStep).
          if (this.camLight) { enc.maxBitrate = Math.min(enc.maxBitrate, 700_000); enc.scaleResolutionDownBy = Math.max(enc.scaleResolutionDownBy || 1, 2); enc.maxFramerate = 15; }
        } else if (sender.track.kind === 'audio') {
          enc.maxBitrate = kind === 'screen' ? 160_000 : 96_000;
          enc.priority = enc.networkPriority = 'high';
        }
        await sender.setParameters(params);
      } catch {}
    }
  }

  async #onSignal(from, { description, candidate, sfuNeed }) {
    if (!this.roomId) return;
    if (!this.peers.has(from)) this.#adopt(from, this.sidUser?.get(from));
    if (sfuNeed) return this.publishScreenToSfu();
    const p = this.#peer(from);
    const pc = p.pc;
    try {
      if (description) {
        // "Perfect negotiation": an offer that lands while their answer to OUR offer is still being
        // applied is not a collision (we're about to be stable). Treating it as one made the
        // impolite side drop it for good, and that friend's audio never arrived.
        const readyForOffer = !p.makingOffer && (pc.signalingState === 'stable' || p.answerPending);
        const collision = description.type === 'offer' && !readyForOffer;
        p.ignoreOffer = !p.polite && collision;
        if (p.ignoreOffer) return;
        p.answerPending = description.type === 'answer';
        try {
          await pc.setRemoteDescription({ type: description.type, sdp: this.#munge(p, description.sdp) });
        } finally { p.answerPending = false; }
        if (description.type === 'answer') clearTimeout(p.offerTimer);
        // Network addresses that arrived before this description can be used now.
        for (const c of p.earlyCands.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        if (description.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription({ type: answer.type, sdp: this.#munge(p, answer.sdp) });
          this.socket.emit('rtc:signal', { to: from, data: { description: pc.localDescription } });
        }
        this.#tune(p);
      } else if (candidate) {
        // Too early (their description isn't applied yet, e.g. mid-collision): keep it for later
        // instead of losing it. With every address of one side lost the link never even starts.
        if (!pc.remoteDescription || p.answerPending) { if (p.earlyCands.length < 100) p.earlyCands.push(candidate); return; }
        try { await pc.addIceCandidate(candidate); } catch (e) { if (!p.ignoreOffer) throw e; }
      }
    } catch (e) {
      console.warn('signal', e?.name, e?.message);
      // The friend rebuilt their side (new connection) but ours is the old one: the offer can't
      // apply ("order of m-lines…"). Start over with a fresh connection and take their offer.
      if (description?.type === 'offer' && e?.name === 'InvalidAccessError' && !p.rebuilt) {
        this.#dropPeer(from);
        const fresh = this.#peer(from);
        fresh.rebuilt = true;
        try {
          await fresh.pc.setRemoteDescription({ type: 'offer', sdp: this.#munge(fresh, description.sdp) });
          const answer = await fresh.pc.createAnswer();
          await fresh.pc.setLocalDescription({ type: answer.type, sdp: this.#munge(fresh, answer.sdp) });
          this.socket.emit('rtc:signal', { to: from, data: { description: fresh.pc.localDescription } });
          this.#tune(fresh);
        } catch (e2) { console.warn('signal rebuild', e2?.name, e2?.message); }
      }
    }
  }

  // Call size changed: camera quality follows (see #tune).
  #retuneCams() {
    if (!this.cam) return;
    clearTimeout(this.camTune);
    this.camTune = setTimeout(() => { for (const p of this.peers.values()) this.#tune(p); }, 500);
  }

  #rebuild(socketId) {
    const old = this.peers.get(socketId);
    if (!old) return;
    const n = (old.rebuilds || 0) + 1;
    console.warn('rebuild link', socketId, old.pc.connectionState, old.pc.iceGatheringState);
    this.#dropPeer(socketId);
    this.#peer(socketId).rebuilds = n;
  }

  #dropPeer(socketId) {
    const p = this.peers.get(socketId);
    if (!p) return;
    clearTimeout(p.orphan); clearTimeout(p.offerTimer); clearTimeout(p.iceTimer);
    for (const el of p.audioEls.values()) { this.#level(el, null, 0); el.srcObject = null; }
    p.pc.close();
    this.peers.delete(socketId);
    this.#retuneCams();
    this.#unmeter(socketId);
    this.speaking.delete(socketId);
    this.#emit('change');
  }

  // ---------- speaking detection ----------
  #meter(key, stream) {
    this.#unmeter(key);
    try {
      this.ctx ||= new AudioContext();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this.meters.set(key, { src, analyser, buf: new Uint8Array(analyser.fftSize), hold: 0 });
    } catch {}
  }
  // A meter's nodes stay alive in the context until disconnected; dropping the map entry alone
  // left them piling up over a long session.
  #unmeter(key) {
    const m = this.meters.get(key);
    if (!m) return;
    try { m.src?.disconnect(); } catch {}
    this.meters.delete(key);
  }

  #startMeters() {
    if (this.meterTimer) return;
    this.meterTimer = setInterval(() => {
      let changed = false;
      for (const [key, m] of this.meters) {
        m.analyser.getByteTimeDomainData(m.buf);
        let sum = 0;
        for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / m.buf.length);
        const silenced = key === 'me' ? !this.#micOpen() : false;
        if (rms > 0.035 && !silenced) m.hold = 4; else if (m.hold > 0) m.hold--;
        const now = m.hold > 0;
        if (now !== this.speaking.has(key)) { now ? this.speaking.add(key) : this.speaking.delete(key); changed = true; }
      }
      if (changed) this.#emit('speaking');
    }, 90);
  }

  // ---------- live stats (shown on screen-share tiles) ----------
  // Frames decoded so far for a live watched directly (decode watchdog in app.js). Kept apart from
  // inboundStats on purpose: that one owns memo.lastIn, and an extra read would skew the readout.
  // null = nothing to judge yet (no track, or ICE not connected: the ICE watchdog owns that).
  async p2pDecodeProgress(socketId, streamId) {
    const p = this.peers.get(socketId);
    const track = p?.streams.get(streamId)?.getVideoTracks()[0];
    if (!track || p.pc.connectionState !== 'connected') return null;
    let frames = 0, bytes = 0;
    (await p.pc.getStats(track).catch(() => null))?.forEach((s) => {
      if (s.type === 'inbound-rtp' && s.kind === 'video') { frames = Math.max(frames, s.framesDecoded || 0); bytes = Math.max(bytes, s.bytesReceived || 0); }
    });
    return { frames, bytes };
  }

  async inboundStats(socketId, streamId) {
    // Watched directly (the friend's link) or through the SFU (our SFU link): read whichever has it.
    const p = this.peers.get(socketId);
    const sfu = this.sfuStreams.get(streamId);
    const direct = p?.streams.get(streamId)?.getVideoTracks()[0];
    const viaSfu = sfu?.stream?.getVideoTracks()[0];
    const track = direct || viaSfu;
    const pc = direct ? p.pc : this.sfu?.pc;
    if (!track || !pc) return null;
    const memo = direct ? p : (this.sfuStatsMemo ||= {});
    const stats = await pc.getStats(track);
    let out = null;
    const codecs = {};
    stats.forEach((s) => { if (s.type === 'codec') codecs[s.id] = s.mimeType; });
    // Through the SFU the report can hold more than one video entry and may leave size/fps out:
    // take the busiest entry, and derive fps from frames decoded and size from the track.
    let best = null;
    stats.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video' && (!best || (s.bytesReceived || 0) > (best.bytesReceived || 0))) best = s; });
    if (best) {
      const s = best;
      const prev = memo.lastIn?.[s.id];
      const secs = prev ? (s.timestamp - prev.ts) / 1000 : 0;
      const kbps = prev ? ((s.bytesReceived - prev.bytes) * 8) / (s.timestamp - prev.ts) : 0;
      const fps = s.framesPerSecond || (prev && secs > 0 ? ((s.framesDecoded || 0) - prev.frames) / secs : 0);
      (memo.lastIn ||= {})[s.id] = { bytes: s.bytesReceived, frames: s.framesDecoded || 0, ts: s.timestamp };
      const set = track.getSettings?.() || {};
      out = {
        width: s.frameWidth || set.width, height: s.frameHeight || set.height, fps: Math.round(fps || 0),
        mbps: Math.round(kbps / 100) / 10, codec: (codecs[s.codecId] || '').replace('video/', ''),
        decoder: s.decoderImplementation || '', sfu: !direct,
      };
    }
    return out;
  }

  async outboundStats() {
    if (!this.screen) return null;
    // Every link sending the live (direct viewers + the SFU upload): show the one actually encoding,
    // not an idle one (a direct link nobody watches on reads 0 fps).
    const senders = this.#screenSenders();
    let best = null;
    for (const sender of senders) {
      const stats = await sender.getStats().catch(() => null);
      stats?.forEach((s) => {
        if (s.type !== 'outbound-rtp') return;
        const cur = { width: s.frameWidth, height: s.frameHeight, fps: Math.round(s.framesPerSecond || 0), encoder: s.encoderImplementation || '', limited: s.qualityLimitationReason, id: s.id, framesEncoded: s.framesEncoded, limDur: s.qualityLimitationDurations || {} };
        if (!best || cur.fps > best.fps) best = cur;
      });
    }
    const settings = this.screen.getVideoTracks()[0]?.getSettings() || {};
    return best || { width: settings.width, height: settings.height, fps: Math.round(settings.frameRate || 0), encoder: '', limited: 'none' };
  }
}
