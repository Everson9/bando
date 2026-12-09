// Voice/video engine: full-mesh WebRTC with "perfect negotiation".
// Screen share is tuned for 720p60 by default (see SCREEN_PRESETS): H.264 first (GPU encoder on most PCs), high start bitrate,
// framerate-preserving degradation. Mesh means the sharer encodes once per viewer, which is fine
// for a group of friends (up to ~6 people).

import { RnnoiseWorkletNode, NoiseGateWorkletNode } from './vendor/noise/index.js';
import { SfuClient } from './sfu.js';
import { captureScreen, preloadNativeOpener, watchNativeDevices } from './live-audio.js';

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

// Voice on a direct link: RED (each packet also carries the previous Opus frame) first, so a short
// Wi-Fi burst doesn't turn into the robotic sound. Opus FEC alone only covers one isolated loss;
// call reports of 09/10 had 29% of a friend's voice concealed with 3% real loss. About doubles the
// voice upload (~64 -> ~128 kbps per friend). Anything else (the live's PC sound) gets plain Opus
// first, also when it reuses a transceiver that carried the mic. Plan: .specs/planos/voz-rede-ruim.md.
export function audioCodecOrder(codecs, red) {
  const t = (c) => c.mimeType.toLowerCase();
  if (red && !codecs.some((c) => t(c) === 'audio/red')) return null; // no RED here: leave it as is
  const rank = (c) => (t(c) === 'audio/red' ? (red ? 0 : 2) : t(c) === 'audio/opus' ? 1 : 3);
  return [...codecs].sort((a, b) => rank(a) - rank(b));
}
function preferAudio(transceiver, red) {
  try {
    const order = audioCodecOrder(RTCRtpReceiver.getCapabilities('audio')?.codecs || [], red);
    if (order) transceiver.setCodecPreferences(order);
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
async function tuneScreenSender(sender, pr, srcH = 0) {
  try { const p = sender.getParameters(); if (p.encodings?.length) { applyScreenParams(p, pr, srcH); await sender.setParameters(p); } } catch {}
}
async function tuneAudioSender(sender, bitrate, high = false) {
  try {
    const p = sender.getParameters();
    if (!p.encodings?.length) return;
    p.encodings[0].maxBitrate = bitrate;
    if (high) p.encodings[0].priority = p.encodings[0].networkPriority = 'high';
    await sender.setParameters(p);
  } catch {}
}
// Camera through the SFU: encoded once for everyone, so fixed modest params (480p from a 720p source).
async function tuneSfuCam(sender) {
  try {
    const p = sender.getParameters();
    if (!p.encodings?.length) return;
    Object.assign(p.encodings[0], { maxBitrate: 900_000, scaleResolutionDownBy: 1.5, maxFramerate: 30 });
    p.degradationPreference = 'balanced';
    await sender.setParameters(p);
  } catch {}
}

// Usage brake (server, web/src/usage.js brakeOf): at 80-95% of the free 1 TB the server says
// 'capped'. Every live is held to 720p30 (softCap; the auto ladder starts at rung 1) and the SFU leg
// also gets a lighter bitrate, since that copy is what Cloudflare bills (one per viewer).
const SFU_CAPPED = { bitrate: 1_500_000, floor: 500_000 };
function sfuLivePreset(pr, brake) {
  const c = softCap(pr);
  return brake === 'capped' ? { ...c, bitrate: Math.min(c.bitrate, SFU_CAPPED.bitrate), floor: Math.min(c.floor, SFU_CAPPED.floor) } : c;
}

// Quietest sound that counts as "leaking" (hiss, keyboard, a video) on a speaking meter: ~-56 dBFS.
const LEAK_MIN = 0.0015;
// ---------- call report (numbers only; app.js decides when and sends it) ----------
const ms1 = (s) => (typeof s === 'number' ? Math.round(s * 1000) : undefined); // seconds -> ms
const round1 = (x) => Math.round(x * 10) / 10;
// Mean level (dBFS) of a received voice over the 1 s between two stats reads; silence pulls it down,
// so read it while the friend talks. -100 = nothing.
const audioDb = (p, s) => {
  const e = (s.totalAudioEnergy || 0) - (p?.totalAudioEnergy || 0), d = (s.totalSamplesDuration || 0) - (p?.totalSamplesDuration || 0);
  // No energy at all = not measured (voices played through Web Audio report none), not "silent".
  return p && d > 0 && e > 0 ? Math.max(-100, round1(10 * Math.log10(e / d))) : undefined;
};
const clean = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null || o[k] === '') delete o[k]; return o; };
// One connection's getStats, read twice 1 s apart (a, b) for bitrates. ICE: candidate TYPES and RTT
// only, never an address or port. label: trackId -> { uid, what } for the streams we know.
export function statsSummary(c, a, b, label = new Map()) {
  const out = { via: c.via, uid: c.uid || undefined, state: c.pc?.connectionState, ice: c.pc?.iceConnectionState };
  if (!b) return clean(out);
  const A = new Map();
  a?.forEach((s) => A.set(s.id, s));
  const all = [];
  b.forEach((s) => all.push(s));
  const byId = new Map(all.map((s) => [s.id, s]));
  const codec = (id) => { const m = byId.get(id)?.mimeType || ''; return m.split('/')[1] || undefined; };
  let pair = null;
  for (const s of all) if (s.type === 'transport' && s.selectedCandidatePairId) pair = byId.get(s.selectedCandidatePairId) || pair;
  if (!pair) pair = all.find((s) => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') || null;
  if (pair) {
    const lt = byId.get(pair.localCandidateId)?.candidateType, rt = byId.get(pair.remoteCandidateId)?.candidateType;
    out.pair = clean({ local: lt, remote: rt, rtt: ms1(pair.currentRoundTripTime), relay: lt === 'relay' || rt === 'relay' });
  }
  const kbps = (s, key) => { const p = A.get(s.id); return p && s.timestamp > p.timestamp && s[key] >= p[key] ? Math.round(((s[key] - p[key]) * 8) / (s.timestamp - p.timestamp)) : undefined; };
  const size = (s) => (s.frameHeight ? `${s.frameWidth}x${s.frameHeight}` : undefined);
  out.in = []; out.out = [];
  for (const s of all) {
    if (s.type === 'inbound-rtp' && out.in.length < 8) {
      const l = label.get(s.trackIdentifier) || {};
      const lost = Math.max(0, s.packetsLost || 0), got = s.packetsReceived || 0;
      out.in.push(clean({
        kind: s.kind, what: l.what, uid: l.uid, codec: codec(s.codecId), kbps: kbps(s, 'bytesReceived'),
        packets: got, lost, lossPct: got + lost ? round1((lost * 100) / (got + lost)) : 0, jitter: ms1(s.jitter),
        fps: s.framesPerSecond, decoded: s.framesDecoded, dropped: s.framesDropped, freezes: s.freezeCount, size: size(s),
        level: s.kind === 'audio' ? audioDb(A.get(s.id), s) : undefined,
        concealPct: s.kind === 'audio' && s.totalSamplesReceived ? round1(((s.concealedSamples || 0) * 100) / s.totalSamplesReceived) : undefined,
        // 13/10: the concealed share without silence, and how deep the jitter buffer runs on average vs.
        // its target (ms). packetsDiscarded is left out: with RED every redundant copy counts there
        // (71% on a perfect test call).
        ...(s.kind === 'audio' ? {
          speechConcealPct: s.totalSamplesReceived ? round1((Math.max(0, (s.concealedSamples || 0) - (s.silentConcealedSamples || 0)) * 100) / s.totalSamplesReceived) : undefined,
          bufMs: s.jitterBufferEmittedCount ? Math.round((s.jitterBufferDelay * 1000) / s.jitterBufferEmittedCount) : undefined,
          bufTargetMs: s.jitterBufferEmittedCount && typeof s.jitterBufferTargetDelay === 'number' ? Math.round((s.jitterBufferTargetDelay * 1000) / s.jitterBufferEmittedCount) : undefined,
          // Average hole the decoder filled (ms) and how many (plan qualidade-1-3: decides double RED,
          // which only covers ~40 ms holes).
          gaps: typeof s.concealmentEvents === 'number' ? s.concealmentEvents : undefined,
          // Events aren't split by silence, so neither are the samples here (Codex: speech-only samples
          // over all events read ~4 ms for real 40 ms holes).
          gapMs: s.concealmentEvents ? Math.round((s.concealedSamples || 0) / s.concealmentEvents / 48) : undefined,
        } : {}),
        // Watched live/camera: total time frozen (ms) besides how many freezes.
        freezeMs: s.kind === 'video' && typeof s.totalFreezesDuration === 'number' ? Math.round(s.totalFreezesDuration * 1000) : undefined,
      }));
    }
    if (s.type === 'outbound-rtp' && out.out.length < 8) {
      const src = byId.get(s.mediaSourceId);
      const l = (src && label.get(src.trackIdentifier)) || {};
      const rem = all.find((r) => r.type === 'remote-inbound-rtp' && r.localId === s.id);
      out.out.push(clean({
        kind: s.kind, what: l.what, codec: codec(s.codecId), kbps: kbps(s, 'bytesSent'), fps: s.framesPerSecond,
        encoded: s.framesEncoded, size: size(s), limit: s.qualityLimitationReason, encoder: s.encoderImplementation,
        lost: rem?.packetsLost, lossPct: typeof rem?.fractionLost === 'number' ? round1(rem.fractionLost * 100) : undefined,
        rtt: ms1(rem?.roundTripTime), jitter: ms1(rem?.jitter),
      }));
    }
  }
  return clean(out);
}

// ---------- calls with 3+ people go through the SFU ----------
// What each client tells the room, carried in the voice-state field 'sfu' that the server already
// stores and relays as three strings (session, video, audio), each cut at 100 chars by the server: no
// server change needed. Old clients (0.2.24) only read p.sfu for the retired hybrid live, which they
// never use.
//   session: my Cloudflare session ('' while I publish nothing)
//   video:   'v1;<flags>;<cam8>;<scr8>'. Flags: c = I can do SFU calls now, f = my SFU just failed,
//            m = my mic is published, n = I have no mic (listen-only: nothing to wait for),
//            a = my live has audio, s = I am in SFU mode right now (friends only drop/retire my direct
//            link while I say so), o = my hear list didn't fit (see encodeHear). cam8/scr8 name my
//            camera/live tracks. A reader that doesn't know a flag ignores it.
//            d = I take voice straight to each friend in an SFU call of up to VOZ_MAX (plan voz-direta.md).
//   voz:     the friends (uid8, comma-joined) whose voice I need through the SFU: our direct voice
//            link failed (reserve). They publish their mic for me while I list them.
//   audio:   the friends I already hear THROUGH the SFU (make-before-break handshake), encodeHear.
// A client without SFU access (/api/turn sfu:false, every friend today) sends sfu:null as before.
export const uid8 = (id) => String(id || '').slice(0, 8);
const id8 = (id) => String(id || '').replace(/\W/g, '').slice(0, 8);
// Short fixed-width token of a userId (FNV-1a, 5 base-36 chars) for the long form of the hear list.
export function hearTok(id) {
  let h = 0x811c9dc5;
  for (const ch of String(id || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0').slice(-5);
}
const HEAR_MAX = 100; // the server cuts each string at 100 chars
const HEAR_TOKS = Math.floor((HEAR_MAX - 1) / 5); // '~' + 19 tokens
// Hear list on the wire. Short form (what the first version sent, still read by it): 'uid8,uid8,...'
// while it fits in 100 chars (11 friends). Longer: '~' + 5-char tokens, no separator, so 19 friends
// fit; the ones in `first` (friends I still have a direct link to, who wait for this to retire it)
// go first. Never a partial id: whoever doesn't fit is left out and `over` says so.
export function encodeHear(uids, first = []) {
  const list = [...new Set((uids || []).filter(Boolean))];
  const short = list.map(uid8).join(',');
  if (short.length <= HEAR_MAX) return { str: short, over: false };
  const pri = new Set(first);
  const order = [...list.filter((u) => pri.has(u)), ...list.filter((u) => !pri.has(u))];
  return { str: '~' + order.slice(0, HEAR_TOKS).map(hearTok).join(''), over: order.length > HEAR_TOKS };
}
export function decodeHear(str) {
  if (typeof str !== 'string' || !str) return [];
  if (str[0] === '~') { const out = []; for (let i = 1; i + 5 <= str.length; i += 5) out.push(str.slice(i, i + 5)); return out; }
  return str.split(',').filter(Boolean);
}
// Does this friend's rtc say it hears `uid` through the SFU? (either form of the list)
export const hearsUid = (rtc, uid) => !!uid && !!rtc?.hear?.length && (rtc.hear.includes(uid8(uid)) || rtc.hear.includes(hearTok(uid)));
export function parseRtc(x) {
  if (!x || typeof x.video !== 'string' || !x.video.startsWith('v1;')) return null;
  const [, flags = '', cam = '', scr = ''] = x.video.split(';');
  const s = typeof x.session === 'string' && x.session ? x.session : null;
  return {
    v: 1, cap: flags.includes('c'), fail: flags.includes('f'), s,
    sfu: flags.includes('s'), over: flags.includes('o'), d: flags.includes('d'),
    vozSfu: typeof x.voz === 'string' && x.voz ? x.voz.split(',').filter(Boolean) : [],
    mic: s && flags.includes('m') ? 'mic' : null,
    nomic: flags.includes('n'),
    cam: s && cam ? 'cam-' + cam : null,
    scr: s && scr ? `scr-${scr}-v` : null,
    scra: s && scr && flags.includes('a') ? `scr-${scr}-a` : null,
    hear: decodeHear(x.audio),
  };
}
// room: participants (deduped, me included) with .rtc. 'norc' = someone sent no rtc at all (an old
// client, or a state not pushed yet after a reconnect); 'nocap' = someone said no.
export function targetMode(room) {
  if (room.length < 3) return { mode: 'p2p', why: room.length < 2 ? 'alone' : 'small' };
  if (room.some((p) => p.rtc && !p.rtc.cap)) return { mode: 'p2p', why: 'nocap' };
  if (room.some((p) => !p.rtc)) return { mode: 'p2p', why: 'norc' };
  return { mode: 'sfu', why: 'ok' };
}
// Opus fmtp for the mic pushed to the SFU (merged into Cloudflare's answer, see #doEnsureMine).
// 96 kbps = what the SFU mic already aimed at before the munge (measured); FEC kept explicit.
export const SFU_MIC_OPUS = { maxaveragebitrate: 64000, useinbandfec: 1, usedtx: 0 }; // 64k: see #tune (voice)
// Timers (ms). Starting values, tune from test/sfu-3mais.js logs. Tests may override engine.sfuCfg.
// Voice straight between friends inside an SFU call (plan voz-direta.md): up to VOZ_MAX people each pair
// gets an audio-only link of its own with RED (the SFU takes no RED: robotic voice on a burst of loss);
// above it the voice goes through the SFU as before. Camera, screen and lives stay on the SFU.
export const VOZ_MAX = 8;
// A new direct voice link has this long to carry sound (one that was carrying it, 4 s of silence) before
// that pair's voice comes from the SFU instead; a new try after VOZ_REPETE.
export const VOZ_CFG = { prazo: 15000, parou: 4000, repete: 120000 };
export const SFU_CFG = {
  toSfu: 1500, toP2p: 10000, norc: 3000, deadline: 12000, silence: 6000, offerWait: 3000,
  retireSelf: 15000, retireSelfFail: 5000, flapN: 4, flapWin: 120000, flapHold: 300000,
  backoffS: [30, 120, 300, 900], healthyReset: 600000,
};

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
    this.sfuStreams = new Map(); // streamId -> { stream, mids, el, userId } lives pulled from the SFU
    // SFU call mode (3+ people). mode 'p2p' | 'sfu'; room = last participants (with .rtc).
    this.mode = 'p2p';
    this.sfuPhase = null; // 'switch' while links are being moved, 'stable' after
    this.room = [];
    this.sfuMine = null; // what I publish: { mic, cam, scr, scra }, each { name, mid, sender, track }
    this.sfuPeers = new Map(); // userId -> { userId, sid, session, mic, cam, active: 'sfu'|'voz'|null, since }
    this.vozes = new Map(); // userId -> the audio-only link with that friend in an SFU call (#vozAbrir)
    this.vozFalhou = new Map(); // userId -> until when that pair's voice comes through the SFU (reserve)
    this.vozDiretaOk = true; // the server's VOZ_DIRETA key (/api/turn); servers without it: on
    this.vozStats = { reservas: 0, restarts: 0 };
    this.vozCfg = { ...VOZ_CFG };
    this.sfuCfg = { ...SFU_CFG };
    this.sfuFault = null; // test hook: 'push' | 'silence'
    this.sfuBrake = 'on'; // usage brake from the server: 'on' | 'capped' | 'off' (see sfuLivePreset)
    this.usagePending = 0; // bytes received from Cloudflare not yet counted by the server
    // Every live we watch (streamId -> via). Sent as a comma-joined 'watch' so each sharer counts us.
    this.watchSet = new Map();
    this.ctx = null;
    this.meters = new Map(); // key -> { analyser, buf }
    this.speaking = new Set();
    // Keys whose audio carries sound that isn't speech (hiss, keyboard, a video) for a while: under the
    // speaking ring's threshold, so nobody could tell whose mic it came from. Drawn as a thin grey ring.
    this.leaking = new Set();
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
      // In an SFU call a capable newcomer gets no direct link: we pull its tracks instead.
      setTimeout(() => { if (this.roomId === room && !this.peers.has(socketId) && !this.gone?.has(socketId) && !this.#sfuSkips(socketId)) this.#peer(socketId); }, 1500);
    });
    socket.on('voice:peer-left', ({ socketId, reason }) => {
      (this.gone ||= new Set()).add(socketId);
      this.#peerLeft(socketId, reason);
      if (reason === 'leave') for (const e of [...this.sfuPeers.values()]) if (e.sid === socketId) { this.#dropSfuPeer(e.userId); this.#decideMode(); }
    });
    socket.on('rtc:signal', ({ from, data }) => (data?.voz ? this.#onVozSignal(from, data.voz) : this.#onSignal(from, data)));
    // The server's usage brake changed (a new reading, the month turning): see setBrake.
    socket.on('sfu:brake', ({ level } = {}) => this.setBrake(level));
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
      // A mic that ends right after opening (macOS permission pending/denied, a device that keeps
      // failing) would reopen every 700 ms forever, each one a system prompt on Mac (09/12: ~200
      // prompts). At most 3 reopens per 30 s; the next join or a mic pick in Settings starts over.
      const now = Date.now();
      this.micRetries = now - (this.micRetryAt || 0) < 30000 ? (this.micRetries || 0) + 1 : 1;
      this.micRetryAt = now;
      if (this.micRetries > 3) {
        clearTimeout(this.micRetryTimer);
        this.micRetryTimer = setTimeout(() => { this.micRetryAt = 0; this.#devicesSoon(); }, 30000);
        return;
      }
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

  // Mic chain (back to the 0.2.25 engine, 08/10): the browser's echo cancel + high-pass + AGC, then
  // RNNoise (noise 'ai', "Supressão de ruído" in the settings; the browser's own suppression only
  // as a fallback when RNNoise fails to load), then the noise gate. The browser AGC stays on in every mode: besides levelling the voice
  // it raises the Windows input volume itself. 0.2.26-0.2.32 turned it off on the AI path and ran
  // DeepFilterNet3 + our own AGC instead: real mics ended up at -48..-60 dBFS of raw speech, soft
  // words fell under the gate, and the heavy denoiser choked on gaming PCs (call reports, 08/10).
  // Returns the processed stream; .release() frees it.
  async #getMic() {
    const s = this.settings;
    // 'rnnoise' was 0.2.27-0.2.32's name for 'ai'; 'browser' ("Leve") was removed 09/10.
    if (s.noise === true || s.noise === 'rnnoise' || s.noise === 'browser') s.noise = 'ai';
    if (s.noise === false) s.noise = 'off';
    // macOS: ask the system once; denied = no getUserMedia at all (each one would prompt again).
    // No answer (a test main without the handler, an old main): go on to getUserMedia as before.
    if (window.bando?.micAccess && !(await window.bando.micAccess().catch(() => true))) {
      throw Object.assign(new Error('mic access denied'), { denied: true });
    }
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
    this.denoiserKind = s.noise === 'ai' ? 'rnnoise' : s.noise;
    if (s.noise !== 'ai' && !s.gate) return Object.assign(raw, { release, rawTrack });
    try {
      const ctx = await this.#procContext();
      const src = ctx.createMediaStreamSource(raw);
      const nodes = [src];
      if (s.noise === 'ai') {
        if (this.rnnoiseBroken) throw new Error('rnnoise failed earlier in this session');
        if (this.micLeve) throw new Error('PC too busy for rnnoise in this call (modoLeve)');
        const rn = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary: this.rnnoiseWasm });
        // A worklet that dies after the chain is built passes silence: friends stop hearing me with
        // the mic "on". Rebuild once with the browser's suppression (the catch below) for the session.
        const broken = () => {
          if (this.rnnoiseBroken) return;
          this.rnnoiseBroken = true;
          console.warn('rnnoise died, browser noise suppression from now on');
          if (this.roomId) this.reloadMic().catch(() => {});
        };
        rn.onprocessorerror = broken;
        rn.port.addEventListener('message', (e) => { if (e.data === 'fail') broken(); });
        rn.port.start();
        nodes.push(rn);
      }
      if (s.gate) {
        // With RNNoise on: the gate opens on a voice (RNNoise's own detector) above the user's
        // sensitivity, with soft ramps. Keyboard clicks in the pauses: -24.0 -> -28.8 dB under the
        // speech on tools/voice-bench/keyboard.py (09/10); fan/AC background score 3.41 -> 3.67.
        // Without RNNoise ("Leve") there is no voice detector: the loudness gate, as before.
        this.gateNode = s.noise === 'ai' && this.vadGate
          ? new AudioWorkletNode(ctx, 'bando-vad-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { openDb: s.gateDb, floorDb: -30, holdMs: 300 } })
          : new NoiseGateWorkletNode(ctx, { openThreshold: s.gateDb, closeThreshold: s.gateDb - 6, holdMs: 220, maxChannels: 1 });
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
      this.denoiserKind = 'browser';
      return Object.assign(alt, { release: () => alt.getTracks().forEach((t) => t.stop()), rawTrack: altTrack });
    }
  }

  async #procContext() {
    if (!this.procCtx || this.procCtx.state === 'closed') {
      this.procCtx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
      this.procReady = (async () => {
        const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
        this.rnnoiseWasm = await window.bando.readAsset(simd ? 'rnnoise_simd.wasm' : 'rnnoise.wasm');
        // RNNoise with its voice probability exposed (noise/rnnoiseVadWorklet.js, generated by
        // scripts/patch-rnnoise.js) + the voice gate. If either fails to load, the plain worklet and the
        // loudness gate are used, as before 0.2.42.
        this.vadGate = false;
        let rnnoise = false;
        try {
          await this.procCtx.audioWorklet.addModule(new URL('./noise/rnnoiseVadWorklet.js', import.meta.url));
          rnnoise = true; // same processor name as the vendored one: never register both
          await this.procCtx.audioWorklet.addModule(new URL('./noise/vadGateWorklet.js', import.meta.url));
          this.vadGate = true;
        } catch (e) {
          console.warn('voice gate unavailable, loudness gate instead:', e?.message || e);
          if (!rnnoise) await this.procCtx.audioWorklet.addModule(new URL('./vendor/noise/rnnoiseWorklet.js', import.meta.url));
        }
        await this.procCtx.audioWorklet.addModule(new URL('./vendor/noise/noiseGateWorklet.js', import.meta.url));
      })();
    }
    await this.procReady;
    if (this.procCtx.state === 'suspended') await this.procCtx.resume();
    return this.procCtx;
  }

  // Exposed for the settings mic test, so it hears exactly what friends hear.
  testMic() { return this.#getMic(); }

  // "Gravar e ouvir": a few seconds of my processed mic sent through a local WebRTC loop with the
  // same Opus munge and the same 64 kbps cap as a call, recorded on the receiving end. What friends
  // hear, minus the internet. Resolves a Blob (audio/webm) to play back.
  async loopbackRecord(stream, seconds = 5) {
    const a = new RTCPeerConnection(), b = new RTCPeerConnection();
    a.onicecandidate = (e) => { if (e.candidate) b.addIceCandidate(e.candidate).catch(() => {}); };
    b.onicecandidate = (e) => { if (e.candidate) a.addIceCandidate(e.candidate).catch(() => {}); };
    const el = new Audio();
    try {
      const tr = a.addTransceiver(stream.getAudioTracks()[0], { direction: 'sendonly', streams: [stream] });
      const got = new Promise((res) => { b.ontrack = (e) => res(e.streams[0] || new MediaStream([e.track])); });
      const offer = await a.createOffer();
      await a.setLocalDescription({ type: 'offer', sdp: mungeSdp(offer.sdp) });
      await b.setRemoteDescription(a.localDescription);
      const answer = await b.createAnswer();
      await b.setLocalDescription({ type: 'answer', sdp: mungeSdp(answer.sdp) });
      await a.setRemoteDescription(b.localDescription);
      await tuneAudioSender(tr.sender, 64_000, true);
      const remote = await Promise.race([got, new Promise((_, no) => setTimeout(() => no(new Error('loop timeout')), 5000))]);
      // Chromium only pulls a remote audio track through its decoder while it is played somewhere.
      el.muted = true; el.srcObject = remote; el.play().catch(() => {});
      const rec = new MediaRecorder(remote, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256_000 });
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const done = new Promise((res) => { rec.onstop = res; });
      rec.start();
      await new Promise((r) => setTimeout(r, seconds * 1000));
      rec.stop();
      await done;
      return new Blob(parts, { type: 'audio/webm' });
    } finally {
      el.srcObject = null;
      a.close(); b.close();
    }
  }

  // TURN relay credentials from our server (app sets engine.iceProvider), cached for 12h; joins
  // never wait on a refresh. SFU access is re-asked in the background on a join: after 2 min for a
  // client that has it (the server can take it away: usage brake, tester list; a refused SFU call,
  // 503 'sfu off', falls back quietly meanwhile), after 30 min for one told 'no' (the owner can turn
  // the SFU on for everyone; it shows from the next join on, without restarting the app).
  // The cache follows the server's credential lifetime (iceTtl, seconds; servers before 0.2.26 send
  // none = 24 h): at most 12 h, and 15 min before the credentials run out (the usage brake hands out
  // 2 h ones from 95%).
  #iceCacheMs() { return Math.min(12 * 3600_000, Math.max(10 * 60_000, (this.iceTtlMs || 86400_000) - 15 * 60_000)); }
  #iceFresh(now = Date.now()) { return !!this.iceServers && now - this.iceAt < this.#iceCacheMs(); }
  // Fresh servers from /api/turn, every time an answer brings them (the background SFU re-ask too):
  // after the brake's TURN cut (relay:false, STUN only) nothing keeps the old relay credentials.
  // Open direct links get them as well, so an ICE restart or a rebuild uses them.
  #adoptIce(r, now = Date.now()) {
    if (!r?.iceServers?.length) return;
    this.iceServers = r.iceServers; this.iceAt = now; this.relay = !!r.relay;
    this.iceTtlMs = +r.iceTtl > 0 ? +r.iceTtl * 1000 : 86400_000;
    for (const p of this.peers.values()) {
      try { if (p.pc.connectionState !== 'closed') p.pc.setConfiguration({ ...p.pc.getConfiguration(), iceServers: this.iceServers }); } catch {}
    }
  }
  async #loadIce() {
    const now = Date.now();
    if (this.#iceFresh(now)) {
      if (now - (this.sfuAt || 0) >= (this.sfuAvailable ? 120000 : 1800000) && !this.sfuAsking) {
        this.sfuAsking = true;
        Promise.resolve(this.iceProvider?.())
          .then((r) => { if (r && typeof r === 'object') { this.#adoptIce(r); this.sfuAvailable = !!r.sfu; this.sfuAt = Date.now(); this.#brakeFromTurn(r); } })
          .catch(() => {})
          .finally(() => { this.sfuAsking = false; });
      }
      return;
    }
    try {
      const r = await this.iceProvider?.();
      this.#adoptIce(r, now);
      if (r && typeof r === 'object') { this.sfuAvailable = !!r.sfu; this.sfuAt = now; this.#brakeFromTurn(r); }
    } catch {}
  }
  // ICE servers for another connection of this app (the fight's data channel, plan luta-p2p.md): the voice's
  // own list, with the same cache and renewal, so a fight costs no extra /api/turn.
  iceServersAtuais() {
    this.#keepIce();
    return this.iceServers || DEFAULT_ICE;
  }
  // In a call (every minute, with the usage count): servers about to expire are renewed in the
  // background, so a long call never sits on dead credentials (or on relay ones after the cut).
  #keepIce() {
    if (!this.roomId || this.#iceFresh() || this.iceAsking || !this.iceProvider) return;
    this.iceAsking = true;
    Promise.resolve(this.iceProvider())
      .then((r) => { if (r && typeof r === 'object') { this.#adoptIce(r); this.#brakeFromTurn(r); } })
      .catch(() => {})
      .finally(() => { this.iceAsking = false; });
  }
  // /api/turn's sfuCap ('on' | 'capped' | 'off'; servers before 0.2.26 send none = 'on'). 'off' is only
  // noted: a call in progress is moved by 'sfu:brake' (or a 503), not by this read. 'capped' applies
  // to P2P lives too (a link through the TURN relay is billed in the same 1 TB).
  #brakeFromTurn(r) {
    if (r && 'vozDireta' in r) this.vozDiretaOk = r.vozDireta !== false;
    const lvl = ['on', 'capped', 'off'].includes(r.sfuCap) ? r.sfuCap : r.sfu ? 'on' : null;
    if (lvl === 'off') this.sfuBrake = 'off';
    else if (lvl) this.setBrake(lvl);
  }

  // Usage brake level from the server. 'off': no SFU for anyone, the call quietly goes P2P (same as a
  // 503 'sfu off'). 'capped': lives held to 720p30 and the SFU leg lighter, re-tuned in place.
  // Back to 'on'/'capped' after 'off' (month turned): SFU access is asked again right away.
  setBrake(level) {
    if (!['on', 'capped', 'off'].includes(level)) return;
    const was = this.sfuBrake;
    this.sfuBrake = level;
    if (level === 'off') {
      if (this.roomId) this.#sfuOff('brake'); else this.sfuAvailable = false;
      return;
    }
    if (was === 'off' && !this.sfuAvailable && this.iceProvider && !this.sfuAsking) {
      this.sfuAsking = true;
      Promise.resolve(this.iceProvider())
        .then((r) => { if (r && typeof r === 'object') { this.sfuAvailable = !!r.sfu; this.sfuAt = Date.now(); if (r.sfu && r.sfuCap === 'capped') this.sfuBrake = 'capped'; if (this.roomId && this.sfuAvailable) { this.#pushState(); this.#decideMode(); } } })
        .catch(() => {})
        .finally(() => { this.sfuAsking = false; });
    }
    if (was !== level && this.screen) this.#brakeRetune();
  }
  // Live re-tuned for a new brake level: auto steps to (or may climb back from) rung 1, a locked
  // quality is held to 720p30 while capped (its chosen preset comes back when the brake lifts).
  #brakeRetune() {
    if (this.liveAuto) {
      if (this.liveRung < this.#liveTopNow()) this.liveRung = this.#liveTopNow();
      this.#applyScreenPreset(this.#autoPreset()).catch(() => {});
    } else {
      const base = this.screenChosen || this.screenPreset;
      const pr = this.#brakeCap(base);
      this.pipe?.resize?.(pr); // a locked quality changes size here (same as retuneScreen)
      this.#applyScreenPreset(pr).catch(() => {});
    }
  }
  #brakeCap(pr) { return this.sfuBrake === 'capped' ? softCap(pr) : pr; }
  // Highest rung the auto ladder may use now: this PC's top, never above 720p30 while capped.
  #liveTopNow() { return Math.max(this.liveTop ?? 0, this.sfuBrake === 'capped' ? 1 : 0); }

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
      if (e?.denied && !this.micSettingsShown) { this.micSettingsShown = true; window.bando?.micSettings?.()?.catch?.(() => {}); }
    }
    this.micRetries = 0;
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
    // Servers from 0.2.26 tell the brake level on join: 'off' = no SFU for this call (before deciding).
    if (res.sfuBrake === 'off') { this.sfuBrake = 'off'; this.sfuAvailable = false; }
    else if (res.sfuBrake === 'capped' || res.sfuBrake === 'on') this.setBrake(res.sfuBrake);
    this.room = res.peers.map((p) => ({ socketId: p.socketId, userId: p.userId, rtc: parseRtc(p.sfu) }));
    for (const p of res.peers) if (p.userId) this.bindUser(p.socketId, p.userId);
    // The one who makes it 3 goes straight to the SFU (joining has no audio to lose): no direct
    // links to capable friends. Anyone not capable still gets one (old client path).
    if (this.mode !== 'sfu' && targetMode(this.#roomNow()).mode === 'sfu') this.#enterSfu(true);
    for (const p of this.room) if (this.mode !== 'sfu' || !p.rtc?.cap) this.#peer(p.socketId);
    // The join state carries no 'sfu': tell the room right away whether I can do SFU calls.
    if (this.sfuAvailable) this.#pushState();
    if (this.mic) this.#meter('me', this.mic);
    this.#meterRaw();
    this.micDead = null;
    this.#startMeters();
    clearInterval(this.usageTimer);
    this.usageTimer = setInterval(() => { this.#keepIce(); this.#reportUsage().catch(() => {}); }, 60000);
    this.#emit('change');
  }

  async leave() {
    this.micLeve = false; // next call tries RNNoise again
    this.vozSaiPrev = null;
    if (!this.roomId) return;
    // Last count of what Cloudflare sent us in this call, while the links still exist (bounded wait).
    clearInterval(this.usageTimer); this.usageTimer = null;
    await Promise.race([this.#reportUsage().catch(() => {}), new Promise((r) => setTimeout(r, 250))]);
    if (!this.roomId) return;
    this.callGen++;
    clearTimeout(this.pttTimer); this.pttDown = false;
    this.socket.emit('voice:leave', {}, () => {});
    for (const id of [...this.peers.keys()]) this.#dropPeer(id);
    for (const uid of [...this.vozes.keys()]) this.#vozFechar(uid);
    this.vozFalhou.clear();
    for (const id of [...this.sfuStreams.keys()]) this.unwatchSfu(id);
    this.#resetSfu();
    this.sfu?.destroy();
    this.sfu = null;
    this.sfuPub?.destroy();
    this.sfuPub = null;
    this.watchSet.clear();
    this.#stopLocal();
    this.roomId = null;
    this.speaking.clear();
    this.leaking.clear();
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
    this.#unmeterRaw();
    clearInterval(this.meterTimer);
    this.meterTimer = null;
  }

  #pushState() {
    const sfu = this.#rtcWire();
    this.lastWire = JSON.stringify(sfu);
    this.socket.emit('voice:state', {
      muted: this.muted,
      deafened: this.deafened,
      video: this.cam?.id || null,
      screen: this.screen?.id || null,
      watch: [...this.watchSet.keys()].join(',') || null,
      via: [...this.watchSet.values()][0] || null,
      sfu,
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

  // ---------- SFU ----------
  // Two Cloudflare sessions per client: this.sfu only PULLS (friends' mics/cameras/lives) and
  // this.sfuPub only PUSHES (mine; its session is the one advertised). One pc doing both broke: after
  // pulling a video (Cloudflare's payload types), our own offer for a new pushed video failed with
  // "Duplicate payload type" (measured 2026-10-07, test/sfu-3mais.js).
  #getSfu() {
    if (!this.sfu) {
      const c = (this.sfu = new SfuClient(this.sfuApi, this.iceServers));
      c.onClosed = (why) => {
        if (this.sfu !== c) return;
        // Every friend's voice on its direct link and no live pulled from it: that pc carried nothing I
        // hear, so its drop is no reason to take the whole call to P2P (15/10 18:45: WDANAMI's pull pc
        // went 'disconnected' with the three direct voices up, and five people fell to the mesh). Drop it
        // like below; the next pull opens a fresh session.
        // Also no voice on its way through it (a reserve's SFU copy pulling), and at most 2 of these a minute,
        // so a pc that keeps dying still ends in the old fallback.
        const now = Date.now();
        this.pullReopens = (this.pullReopens || []).filter((t) => now - t < 60000);
        const quiet = this.mode === 'sfu' && !this.sfuStreams.size && this.pullReopens.length < 2
          && [...this.sfuPeers.values()].every((e) => !e.mic && !e.pulling.has('mic') && e.active !== 'sfu');
        if (this.mode === 'sfu' && !quiet) return this.#sfuFail('pc ' + why);
        if (quiet) this.pullReopens.push(now);
        if (quiet) console.warn('sfu pull pc', why, '- voices are direct, reopening it alone');
        // Back in P2P, kept only for make-before-break: nothing comes through it any more. Give every
        // friend back to the direct link and drop it, so a quick return to the SFU starts clean.
        for (const e of this.sfuPeers.values()) { if (e.active === 'sfu') this.#setActive(e, null); this.#dropPulls(e); e.session = null; }
        for (const id of [...this.sfuStreams.keys()]) this.unwatchSfu(id);
        c.destroy();
        this.sfu = null;
        this.#emit('change');
      };
    }
    return this.sfu;
  }
  #getPub() {
    if (!this.sfuPub) {
      const c = (this.sfuPub = new SfuClient(this.sfuApi, this.iceServers));
      c.onClosed = (why) => {
        if (this.sfuPub !== c) return;
        if (this.mode === 'sfu') return this.#sfuFail('pc pub ' + why);
        // Same outside SFU mode: stop advertising a dead session (friends would pull nothing).
        c.destroy();
        this.sfuPub = null;
        this.sfuMine = null;
        this.#pushState();
      };
    }
    return this.sfuPub;
  }

  // Sharer: nobody watches any more (15 s, decided by the app) — stop that encode + upload.
  unpublishScreenFromSfu() {
    if (!this.sfuMine?.scr && !this.sfuMine?.scra) return;
    this.#closeMine('scr'); this.#closeMine('scra');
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

  // Sharer in an SFU call, while someone watches: VP8 (software) from the raw capture track, never
  // the GPU canvas pipe (hardware H.264 decodes 0 frames through Cloudflare, step 1 of sfu-3mais).
  async publishScreenToSfu() {
    if (!this.screen || this.mode !== 'sfu' || this.sfuMine?.scr || this.sfuPublishing || !this.sfuAvailable) return;
    this.sfuPublishing = true;
    const stream = this.screen, gen = this.callGen;
    try {
      const v = stream.source?.getVideoTracks()[0] || stream.getVideoTracks()[0];
      const a = stream.getAudioTracks()[0];
      const i = id8(stream.id);
      const srcH = () => v.getSettings?.().height || 0;
      // No SDP munging on the SFU leg: extra fmtp params (x-google-*) made Cloudflare fail to match
      // the codec (viewers got 0 frames). Bitrate is capped by setParameters instead. No
      // setCodecPreferences either: Chromium's default order already puts VP8 first, and on a pc
      // that already pulled a video (Cloudflare's payload types) it made setLocalDescription fail
      // with "Duplicate payload type" (measured 2026-10-07, test/sfu-3mais.js).
      const items = [{ track: v, name: `scr-${i}-v`, stream, tune: (s) => tuneScreenSender(s, sfuLivePreset(this.screenPreset, this.sfuBrake), srcH()) }];
      if (a) items.push({ track: a, name: `scr-${i}-a`, stream, tune: (s) => tuneAudioSender(s, 160_000) });
      const pub = this.#getPub(); // the close below must hit THIS client, never a newer one
      const r = await pub.push(items);
      // With direct voice the mic may not be on the SFU, so this push can open the pc from scratch
      // and returns before ICE/DTLS finish: announcing now made viewers pull too early and miss the
      // 8 s frame deadline twice (first 'pull live' fallback, 13/10). Wait (up to 5 s) for it.
      for (let t = 0; t < 25 && pub.pc && pub.pc.connectionState !== 'connected' && pub.pc.connectionState !== 'failed'; t++) await new Promise((res) => setTimeout(res, 200));
      if (this.screen !== stream || gen !== this.callGen || this.sfuPub !== pub || this.mode !== 'sfu') return pub.close(r.mids); // stopped meanwhile
      const m = (this.sfuMine ||= {});
      // A source switch while the push was in flight found no SFU sender to move: move it now.
      const nv = stream.source?.getVideoTracks()[0] || stream.getVideoTracks()[0] || null;
      const na = stream.getAudioTracks()[0] || null;
      if (nv !== v) r.senders[0].replaceTrack(nv).catch(() => {});
      if (a && na !== a) r.senders[1].replaceTrack(na).catch(() => {});
      m.scr = { name: items[0].name, mid: r.mids[0], sender: r.senders[0], track: nv, id8: i };
      m.scra = a ? { name: items[1].name, mid: r.mids[1], sender: r.senders[1], track: na } : null;
      this.livePushFails = 0;
      this.#pushState();
    } catch (e) {
      console.warn('sfu publish', e?.name, e?.message);
      // Viewers wait for this live through the SFU and there is no direct path inside an SFU call:
      // one retry, then it counts as an SFU failure (the call goes back to P2P, where it plays).
      if (e?.sfuOff) this.#sfuOff('push live');
      else if (this.screen === stream && gen === this.callGen && this.mode === 'sfu') {
        if ((this.livePushFails = (this.livePushFails || 0) + 1) >= 2) { this.livePushFails = 0; this.#sfuFail('push live', e); }
        else setTimeout(() => { if (this.screen === stream && gen === this.callGen) this.publishScreenToSfu(); }, 2000);
      }
    } finally {
      this.sfuPublishing = false;
    }
  }

  // Viewer: pull a friend's live from the SFU.
  async watchSfu(streamId, userId, info) {
    const old = this.sfuStreams.get(streamId);
    // A leftover copy from the sharer's previous SFU session (republished meanwhile) is dead: pull again.
    if (old && old.session && info?.session && old.session !== info.session) this.unwatchSfu(streamId);
    // A pull still in flight: wait for ITS outcome. Returning at once let the app retire the direct
    // copy before the SFU copy had a frame (live black after a quick SFU -> P2P -> SFU).
    else if (old) return old.promise;
    const entry = { pending: true, userId, mids: [], session: info?.session };
    this.sfuStreams.set(streamId, entry);
    entry.promise = this.#pullSfuLive(streamId, entry, info);
    return entry.promise;
  }

  async #pullSfuLive(streamId, entry, info) {
    try {
      const got = await this.#getSfu().pull(info.session, [info.video, info.audio].filter(Boolean));
      if (this.sfuStreams.get(streamId) !== entry) return this.sfu?.close(got.map((g) => g.mid));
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
        this.#level(el, el.srcObject, this.#sfuLiveVol(entry));
      }
      entry.pending = false;
      // Its copy decodes: a direct link held for this live (#liveHold) may now be retired.
      if (this.mode === 'sfu' && this.sfuAvailable) this.#pushState();
      this.#emit('change');
    } catch (e) {
      if (this.sfuStreams.get(streamId) === entry) this.sfuStreams.delete(streamId); // never a newer pull's entry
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
    for (const e of this.sfuPeers.values()) this.#applySfuVolume(e);
    for (const v of this.vozes.values()) this.#applyVozVolume(v);
    for (const e of this.sfuStreams.values()) if (e.el) this.#level(e.el, e.el.srcObject, this.#sfuLiveVol(e));
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = this.#micOpen()));
    this.#pushState();
    this.#emit('change');
  }

  setUserVolume(userId, vol) {
    this.settings.volumes[userId] = vol;
    for (const p of this.peers.values()) if (p.userId === userId) this.#applyVolume(p);
    const e = this.sfuPeers.get(userId);
    if (e) this.#applySfuVolume(e);
    const v = this.vozes.get(userId);
    if (v) this.#applyVozVolume(v);
  }

  // Volume of a friend's screen-share audio, separate from their mic.
  setStreamVolume(userId, vol) {
    (this.settings.streamVolumes ||= {})[userId] = vol;
    for (const p of this.peers.values()) if (p.userId === userId) this.#applyVolume(p);
    for (const e of this.sfuStreams.values()) if (e.el && e.userId === userId) this.#level(e.el, e.el.srcObject, this.#sfuLiveVol(e));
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
      // The sender reuses this slot for its next camera/live: left 'inactive', that one never arrives.
      for (const tr of p.recvByStream.get(streamId) || []) if (tr.direction === 'inactive' && tr.currentDirection !== 'stopped') tr.direction = 'recvonly';
      p.recvByStream.delete(streamId);
    }
    this.#emit('change');
  }

  // Rebuild the mic chain (device or noise settings changed) without leaving the call.
  async reloadMic() { return this.setInput(this.settings.inputId); }

  // How much of my voice left this PC per second of clock since the previous call (1.0 = whole), read on
  // one connection that sends the mic (the same one each time; null while there's none or it changed).
  // 13/10: WDOBLIZ's laptop, behind a game, made 0.65 s per second: the RNNoise chain starving.
  async vozSaindo() {
    const track = this.mic?.getAudioTracks?.()[0];
    if (!track) { this.vozSaiPrev = null; return null; }
    const pcs = [...this.peers.values()].map((p) => p.pc).concat([...this.vozes.values()].map((v) => v.pc), [this.sfuPub?.pc]).filter(Boolean);
    for (const pc of pcs) {
      const snd = pc.getSenders?.().find((x) => x.track === track);
      if (!snd) continue;
      let dur = null, id = null;
      (await snd.getStats().catch(() => null))?.forEach((r) => { if (r.type === 'media-source' && r.kind === 'audio' && typeof r.totalSamplesDuration === 'number') { dur = r.totalSamplesDuration; id = r.id; } });
      if (dur == null) continue;
      const now = performance.now(), prev = this.vozSaiPrev;
      this.vozSaiPrev = { pc, id, dur, t: now };
      return prev && prev.pc === pc && prev.id === id && dur >= prev.dur && now - prev.t > 1000 ? (dur - prev.dur) / ((now - prev.t) / 1000) : null;
    }
    this.vozSaiPrev = null;
    return null;
  }
  // The PC can't keep up with RNNoise: for the rest of this call the mic uses the browser's own noise
  // suppression (native, outside the page's audio thread). Less clean, but whole. false = nothing to do.
  async modoLeve() {
    if (this.micLeve || this.denoiserKind !== 'rnnoise' || !this.roomId) return false;
    this.micLeve = true;
    this.vozSaiPrev = null;
    await this.reloadMic().catch(() => {});
    return true;
  }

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
    this.#meterRaw();
    const track = fresh.getAudioTracks()[0];
    // First mic of a listen-only call goes out muted, even if it lands while #join still waits for
    // the server (before it sets muted): the user unmutes on purpose.
    if (!old) this.muted = true;
    track.enabled = this.#micOpen();
    if (!old) {
      // First mic of this call: add it to every link (renegotiates, like turning the camera on).
      // Still muted (joined listen-only), so the user unmutes on purpose.
      for (const p of this.peers.values()) this.#addStream(p, fresh, 'mic');
      for (const v of this.vozes.values()) this.#vozMic(v);
      if (this.mode === 'sfu' && this.#micNoSfu()) this.#ensureMine().catch((e) => this.#sfuFail('push', e));
      this.#emit('change');
      return;
    }
    const senders = [];
    for (const p of this.peers.values()) {
      const s = p.pc.getSenders().find((x) => x.track?.kind === 'audio' && p.senderStreams.get(x) === 'mic');
      if (s) senders.push(s);
    }
    // The SFU mic sender too (same track object as the direct links). The 'silence' test fault
    // keeps it empty on purpose.
    const sm = this.sfuMine?.mic;
    if (sm) { sm.track = track; if (this.sfuFault !== 'silence') senders.push(sm.sender); }
    for (const v of this.vozes.values()) if (v.tr?.sender) senders.push(v.tr.sender);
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
    for (const e of this.sfuPeers.values()) e.mic?.el?.setSinkId?.(deviceId || '').catch(() => {});
    for (const v of this.vozes.values()) v.el?.setSinkId?.(deviceId || '').catch(() => {});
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
    const rung = LIVE_LADDER[Math.max(this.liveRung ?? 0, this.#liveTopNow())] || DEFAULT_PRESET;
    const pr = { ...SCREEN_PRESETS[rung], floor: AUTO.floor, keep: this.liveKeep === 'res' ? 'resolution' : 'framerate', key: 'auto', rung };
    return this.screenCodec === 'VP8' || this.sfuBrake === 'capped' ? softCap(pr) : pr;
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
      if (!this.liveAuto) { this.liveRung = this.#liveTopNow(); this.#resetAuto(); }
      this.screenChosen = null;
      this.liveAuto = true;
      this.liveKeep = priority;
      preset = this.#autoPreset();
    } else {
      this.liveAuto = false;
      preset = VoiceEngine.makePreset(presetKey, mbps, priority);
      if (this.screenCodec === 'VP8') preset = softCap(preset);
      this.screenChosen = preset; // what comes back when the usage brake lifts
      preset = this.#brakeCap(preset);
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
    const ss = this.sfuMine?.scr;
    if (ss) tuneScreenSender(ss.sender, sfuLivePreset(preset, this.sfuBrake), ss.track.getSettings?.().height || 0);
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
    // The PC-sound mode the live already has (or the best one when sound is added now): a fallback
    // isn't retried on every switch. The native capture (whole PC minus Bando, not tied to the
    // source) keeps running across the switch: the new capture is video only and keepA below
    // keeps the live's audio track.
    const hasA = !!withAudio && live.getAudioTracks().length > 0;
    const keepNative = hasA && this.screenAudioMode === 'native';
    // "Só do jogo" follows the new window's process; a screen or a window without one gets the whole PC
    // (Codex: keeping the first game's capture played game A over game B's picture).
    const wasGame = hasA && this.screenAudioMode === 'game';
    let game = null;
    if (wasGame && String(sourceId).startsWith('window:')) {
      const pid = await window.bando.nativeAudio?.pidOf?.(sourceId).catch(() => null);
      if (pid) game = preloadNativeOpener(5000, { pid });
    }
    const { stream: fresh, audioMode: freshMode } = await captureScreen({
      // A game capture that fails falls to the whole PC (native, then loopback), never the echo-prone 'exclude' order.
      sourceId, audio: !!withAudio && !keepNative, excludable: game ? false : await this.#audioExcludable(), native: await this.#nativeAudio(), game,
      forceMode: wasGame ? (game ? undefined : 'native') : hasA && !keepNative && this.screenAudioMode !== 'none' ? this.screenAudioMode : undefined,
      select: (sel) => window.bando.selectScreen(sel),
      video: { width: { ideal: preset.width, max: preset.width }, height: { ideal: preset.height, max: preset.height }, frameRate: { ideal: preset.fps, max: preset.fps } },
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
    const senders = [...[...this.peers.values()].flatMap((p) => p.pc.getSenders()), ...(this.sfuPub?.pc?.getSenders() || [])];
    for (const s of senders) {
      if (oldV && s.track === oldV) await s.replaceTrack(nv).catch(() => {});
      else if (oldA && !keepA && s.track === oldA) await s.replaceTrack(na).catch(() => {});
    }
    // The SFU leg sends the raw capture even on the GPU path (oldV is null there): move it to the
    // new capture before the old one is stopped below.
    const ss = this.sfuMine?.scr;
    if (ss && ss.track !== nv) { await ss.sender.replaceTrack(nv).catch(() => {}); ss.track = nv; }
    const sa = this.sfuMine?.scra;
    if (sa && oldA && !keepA && sa.track === oldA) { sa.track = na; }
    if (oldV) { live.removeTrack(oldV); live.addTrack(nv); oldV.stop(); }
    if (oldA && !keepA) { live.removeTrack(oldA); oldA.stop(); if (na) live.addTrack(na); }
    live.source?.getTracks().forEach((t) => t !== nv && t !== na && !(keepA && t === oldA) && t.stop());
    live.source = fresh;
    this.screenSourceId = sourceId;
    if (wasGame && na) {
      this.screenAudioMode = freshMode;
      this.screenAudioScope = freshMode === 'game' ? 'game' : 'pc';
      if (freshMode !== 'game') this.#emit('livegamefallback');
    }
    this.#emit('change');
    return { audioDropped: !!na && !oldA }; // adding PC audio mid-live needs a restart
  }

  // presetKey 'auto' captures at the top rung's size (1280x720@60) so stepping up never needs a new
  // capture, then starts on the top rung this PC can do.
  async startScreen(presetKey, sourceId, withAudio, mbps, priority, audioScope = 'pc') {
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
    // PC sound without Bando's own playback first (Chromium's on Windows 11, our native capture on
    // Windows 10 2004+), then the full mix, then no sound (app/renderer/live-audio.js). Only a real
    // fallback warns about the echo.
    // "Só do jogo" (plan qualidade-1-3): a shared window's own process tree, when its process is found.
    let game = null;
    const wantGame = !!withAudio && audioScope === 'game' && String(sourceId).startsWith('window:') && !!(await this.#nativeAudio());
    if (wantGame) {
      const pid = await window.bando.nativeAudio?.pidOf?.(sourceId).catch(() => null);
      if (pid) game = preloadNativeOpener(5000, { pid });
    }
    const cap = await captureScreen({
      sourceId, audio: !!withAudio, excludable: await this.#audioExcludable(), native: await this.#nativeAudio(), game,
      select: (sel) => window.bando.selectScreen(sel),
      video: {
        width: { ideal: preset.width, max: preset.width },
        height: { ideal: preset.height, max: preset.height },
        frameRate: { ideal: preset.fps, max: preset.fps },
      },
    });
    const stream = cap.stream;
    if (stale(stream)) throw new Error('Saiu da call');
    this.screenAudioMode = cap.audioMode;
    this.screenAudioScope = cap.audioMode === 'game' ? 'game' : 'pc';
    if (wantGame && cap.audioMode !== 'game') this.#emit('livegamefallback');
    if (cap.tried.some((t) => t.error)) console.warn('live audio:', JSON.stringify(cap.tried));
    // PC-audio capture failed on this machine: live without it rather than not at all.
    if (withAudio && cap.audioMode === 'none') this.#emit('error', 'Som do PC não funcionou neste computador: live sem o som do PC.');
    else if (cap.fellBack) this.#emit('liveaudioecho');
    else if (cap.audioMode === 'exclude' || cap.audioMode === 'native' || cap.audioMode === 'game') this.#emit('liveaudiook');
    const vt = stream.getVideoTracks()[0];
    vt.contentHint = preset.content;
    try { await vt.applyConstraints({ frameRate: { ideal: preset.fps, max: preset.fps }, width: { max: preset.width }, height: { max: preset.height } }); } catch {}
    // GPU path when the PC has a hardware H.264 encoder (settings.liveGpu === false forces VP8/CPU).
    // Checked before touching the current live, so a stale start changes nothing.
    // In an SFU call the live goes VP8 from the start: GPU H.264 doesn't decode through Cloudflare.
    const gpu = this.settings.liveGpu !== false && this.mode !== 'sfu' && (await gpuH264Available(preset));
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
    this.screenChosen = null;
    if (auto) { this.liveRung = this.#liveTopNow(); this.screenPreset = this.#autoPreset(); }
    else {
      if (!gpu) this.screenPreset = softCap(this.screenPreset);
      this.screenChosen = this.screenPreset;
      this.screenPreset = this.#brakeCap(this.screenPreset);
    }
    if (auto || !gpu || this.sfuBrake === 'capped') {
      try { await vt.applyConstraints({ frameRate: { ideal: this.screenPreset.fps, max: this.screenPreset.fps }, width: { max: this.screenPreset.width }, height: { max: this.screenPreset.height } }); } catch {}
      if (stale(stream)) throw new Error('Saiu da call');
    }
    this.screenAudience = 0;
    // Drawn only while a direct link can carry it: in an SFU call the live goes up as VP8 from the raw
    // capture (publishScreenToSfu) and the pipe idles at its keyframe refresh.
    this.pipe = gpu ? makeCanvasPipe(new MediaStream([vt]), () => this.screenPreset, () => this.screenAudience > 0 && this.peers.size > 0) : null;
    this.screenSfuStart = this.mode === 'sfu' && this.settings.liveGpu !== false;
    if (this.pipe) this.pipe.track.contentHint = preset.content;
    const out = this.pipe ? new MediaStream([this.pipe.track, ...stream.getAudioTracks()]) : stream;
    out.source = stream; // original capture, stopped together
    this.screen = out;
    this.#watchNative();
    for (const p of this.peers.values()) this.#addStream(p, out, 'screen');
    window.bando.boost?.(true);
    this.#pushState();
    this.#emit('change');
    this.#resetAuto();
    clearInterval(this.liveTimer);
    this.liveTimer = setInterval(() => this.#autoLiveTick(), 1000);
  }

  // Whether this PC can capture the PC sound without Bando's own playback (asked once).
  #audioExcludable() {
    this.excludableP ||= Promise.resolve(window.bando.audioExcludable?.()).then((v) => !!v, () => false);
    return this.excludableP;
  }

  // The native no-echo capture (main process, app/native-audio.js) when this PC has it: the opener
  // for captureScreen, or null (asked once).
  #nativeAudio() {
    this.nativeP ||= Promise.resolve(window.bando.nativeAudio?.supported?.()).then((v) => (v ? preloadNativeOpener() : null), () => null);
    return this.nativeP;
  }

  // Native PC sound (Windows 10): the capture dies silently when the Windows audio service restarts
  // or the default output changes. On 'devicechange' it is restarted under the same track
  // (live-audio.js watchNativeDevices; main restarts it itself after sleep/wake); a restart that
  // fails moves the live to the full mix through the switch path, with the echo warning.
  #watchNative() {
    this.nativeUnwatch?.(); this.nativeUnwatch = null;
    const live = this.screen;
    const track = live?.getAudioTracks()[0];
    const nativeLike = () => this.screenAudioMode === 'native' || this.screenAudioMode === 'game';
    if (!live || !nativeLike() || !track?.nativeRestart) return;
    const isNative = () => this.screen === live && nativeLike() && live.getAudioTracks()[0] === track && track.readyState === 'live';
    const fail = (err) => { if (isNative()) this.#nativeFallback(live, err); };
    const onFailed = (e) => fail(e.error);
    track.addEventListener('nativefailed', onFailed);
    const unwatch = watchNativeDevices({ mediaDevices: navigator.mediaDevices, isNative, restart: () => track.nativeRestart(), onFail: fail });
    this.nativeUnwatch = () => { unwatch(); track.removeEventListener('nativefailed', onFailed); };
  }

  async #nativeFallback(live, err) {
    console.warn('live audio: native capture restart failed, full mix for the rest of the live:', String(err?.message || err));
    this.nativeUnwatch?.(); this.nativeUnwatch = null;
    this.screenAudioMode = 'loopback'; // the switch below captures it (forceMode) and replaces the audio track
    try { await this.switchScreen(this.screenSourceId, true); } catch (e) { console.warn('live audio: full-mix fallback failed:', e); }
    if (this.screen !== live) return;
    const a = live.getAudioTracks()[0];
    if (a && !a.nativeLoopback && a.readyState === 'live') this.#emit('liveaudioecho');
    else this.#emit('error', 'O som do PC parou na live e não deu pra religar.');
  }

  stopScreen(silent) {
    if (!this.screen) return;
    const stream = this.screen;
    this.screen = null;
    this.nativeUnwatch?.(); this.nativeUnwatch = null;
    clearInterval(this.liveTimer); this.liveTimer = null;
    // Camera lightening only lasts for the live that needed it.
    if (this.camLight) { this.camLight = false; for (const p of this.peers.values()) this.#tune(p); }
    this.pipe?.stop(); this.pipe = null;
    stream.getTracks().forEach((t) => t.stop());
    stream.source?.getTracks().forEach((t) => t.stop());
    window.bando.boost?.(false);
    for (const p of this.peers.values()) this.#removeStream(p, 'screen');
    this.#closeMine('scr'); this.#closeMine('scra');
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
    if (this.sfuMine?.scr) senders.push(this.sfuMine.scr.sender);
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
    if (a.clean >= AUTO.cleanForUp && this.liveRung > this.#liveTopNow() && now - a.lastUpAt >= AUTO.upEveryS && now >= a.holdUntil) {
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
    if (this.mode === 'sfu') this.#ensureMine().catch((e) => this.#sfuFail('push', e));
    this.#pushState();
    this.#emit('change');
  }

  stopCamera() {
    if (!this.cam) return;
    this.cam.getTracks().forEach((t) => t.stop());
    this.cam = null;
    for (const p of this.peers.values()) this.#removeStream(p, 'cam');
    this.#closeMine('cam');
    this.#pushState();
    this.#emit('change');
  }

  // Remote stream lookup for the UI (participant.video / participant.screen hold stream ids).
  // A friend heard through the SFU shows the SFU camera (named after the same stream id).
  remoteStream(socketId, streamId) {
    const sl = this.sfuStreams.get(streamId);
    if (sl?.stream && !sl.pending) return sl.stream; // still checking for a decoded frame: keep the direct one
    const e = this.sfuPeers.get(this.sidUser?.get(socketId));
    const direct = this.peers.get(socketId)?.streams.get(streamId) || null;
    // The direct voice link ('voz') carries audio only: its friend's camera still comes from the SFU
    // (14/10: icon on, no video for the others in every 3-8 call). Before the switch, the direct copy wins.
    if (e?.cam && e.cam.name === 'cam-' + id8(streamId) && (e.active === 'sfu' || e.active === 'voz' || !direct)) return e.cam.stream;
    return direct;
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
      // In an SFU call, friends heard through the SFU need no direct link: their state (resent
      // right after their own reconnect) re-keys the SFU entry by userId.
      const viaSfu = this.mode === 'sfu' && (parseRtc(x.sfu)?.cap || this.sfuPeers.has(x.userId));
      if (!this.#adopt(x.socketId, x.userId) && !viaSfu) this.#peer(x.socketId);
      // Still in the room under the same socket (only we reconnected): keep them.
      const p = this.peers.get(x.socketId);
      if (p) { clearTimeout(p.orphan); p.orphan = null; }
    }
    // Our own socket id changed: the polite/impolite roles depend on it and must match what the
    // friends compute (they re-key us with the new id), or a renegotiation can deadlock.
    for (const p of this.peers.values()) p.polite = this.socket.id > p.socketId;
    // A server restart drops every socket at once and the room comes back one by one, each state
    // without its SFU info at first. The Cloudflare media never stopped: don't leave the SFU over it.
    if (this.mode === 'sfu') this.resumeHoldUntil = Date.now() + 20000;
    this.syncRoom([...res.peers, { socketId: this.socket.id, userId: this.myUserId }]);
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
        // The speaking meter follows whichever path is active for this friend (SFU or this link).
        if (!p.meterStream && !this.screenIds.has(stream.id)) { p.meterStream = stream.id; if (!this.#sfuOn(p.userId)) this.#meter(p.socketId, stream); }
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
      if (p.retiring) return; // closed on purpose (the SFU carries this friend now): never revive it
      if (pc.connectionState === 'failed') { pc.restartIce(); this.#emit('linkfail', { userId: p.userId, state: 'failed' }); }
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
        if (p.retiring || this.peers.get(p.socketId) !== p || pc.connectionState === 'connected') return;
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
    // Standby: this friend's voice already plays through the SFU; the link's element stays playing, silent.
    const mic = this.#sfuOn(p.userId) ? 0 : (p.userId && this.settings.volumes[p.userId]) ?? 1;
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
      else preferAudio(tr, kind === 'mic');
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
          // Voice: 64 kbps is transparent for speech; 96 put a third more on uplinks that already
          // choke on Wi-Fi (the live's PC sound keeps 160).
          enc.maxBitrate = kind === 'screen' ? 160_000 : 64_000;
          enc.priority = enc.networkPriority = 'high';
        }
        await sender.setParameters(params);
      } catch {}
    }
  }

  async #onSignal(from, { description, candidate }) {
    if (!this.roomId) return;
    if (!this.peers.has(from)) this.#adopt(from, this.sidUser?.get(from));
    // SFU call: a friend that is itself in SFU mode ('s') had its direct link dropped on purpose (or
    // never made). Its late offers/candidates must not bring it back. A friend NOT in SFU mode (it went
    // back to P2P, e.g. while my reconnect hold keeps me here) needs that link: always accepted, as
    // are non-capable peers. A friend that leaves SFU mode pushes that state before signalling.
    if (this.mode === 'sfu' && !this.peers.has(from) && this.#rtcOfSid(from)?.sfu) return;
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
    this.#emit('linkfail', { userId: old.userId, state: old.pc.connectionState, rebuild: n });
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
    // A friend heard through the SFU keeps its meter under the same socket id: closing the direct
    // link (retire after the switch) must not take that meter down with it.
    if (!this.#sfuOn(p.userId)) { this.#unmeter(socketId); this.speaking.delete(socketId); }
    this.#emit('change');
  }

  // ---------- direct voice inside an SFU call (plan .specs/planos/voz-direta.md) ----------
  // One RTCPeerConnection per friend with only the mic, both ways, RED preferred. The lower socket id
  // offers (no glare: the other side only answers), and later renegotiates only to restart ICE. Which
  // path plays a friend (this link, the SFU copy or the old combined link) is sfuPeers[uid].active:
  // only that one is heard and metered, and it changes once the new one is carrying sound.

  // My mic goes to the SFU only when someone there needs it: the key off here, a call over VOZ_MAX, a
  // friend without direct voice (an older app) or a pair in reserve, either way round.
  #micNoSfu() {
    const room = this.#roomNow();
    if (!this.#vozLigada() || room.length > VOZ_MAX) return true;
    return room.some((x) => x.socketId !== this.socket.id && x.rtc?.cap && (!x.rtc.d || this.#reserva(x)));
  }
  // The server's key; settings.vozDireta overrides it on this app only: false = the SFU voice path (its
  // test), true = direct voice even with the key off (test/voz-direta.js before turning it on for all).
  #vozLigada() { return !(this.vozFreio > Date.now()) && (this.settings.vozDireta === true || (this.vozDiretaOk && this.settings.vozDireta !== false)); }
  // Upload brake (owner, 14/10: a weak upload choked sending its voice to every friend, audio RTT 2-4 s).
  // Every 5 s: my direct voice links' average round trip over the last 5 s (receiver reports) and loss.
  // Most of them (2+) slow (> 600 ms) or losing > 10% for 3 reads in a row: my voice goes up once, to
  // the SFU, for 10 minutes, doubling each time it trips again in the same call ('d' leaves my state, so
  // friends pull it from there and the direct pairs close by the usual path). Once nobody needs my SFU
  // copy any more (10 s), it is closed: otherwise the upload after the brake carries one stream more.
  // Test hook: the brake on (ms) or off (0) without a slow link.
  vozFrear(ms) { this.vozFreio = ms ? Date.now() + ms : 0; this.#pushState(); }
  async #vozFreioCheck(now) {
    if (now - (this.freioLido || 0) < 5000) return;
    this.freioLido = now;
    if (this.freioGen !== this.callGen) { this.freioGen = this.callGen; this.vozFreio = 0; this.freioN = 0; this.freioRuim = 0; this.micSobra = 0; }
    if (this.vozFreio && this.vozFreio <= now) { this.vozFreio = 0; this.#pushState(); }   // time over: direct again
    if (!this.vozFreio && this.mode === 'sfu' && this.sfuMine?.mic && !this.#micNoSfu()) {
      this.micSobra ||= now;
      if (now - this.micSobra > 10000) { this.micSobra = 0; this.#closeMine('mic'); this.#pushState(); }
    } else this.micSobra = 0;
    if (this.vozFreio > now || this.mode !== 'sfu' || this.vozes.size < 2) { this.freioRuim = 0; return; }
    let ruins = 0, n = 0;
    for (const v of [...this.vozes.values()]) {
      const st = await v.pc.getStats().catch(() => null);
      if (!st) continue;
      st.forEach((r) => {
        if (r.type !== 'remote-inbound-rtp' || r.kind !== 'audio' || typeof r.totalRoundTripTime !== 'number') return;
        const a = v.rr, m = r.roundTripTimeMeasurements || 0;
        v.rr = { tot: r.totalRoundTripTime, m };
        if (!a || m <= a.m) return;   // first read, or no new report since (a stale link says nothing)
        n++;
        if ((r.totalRoundTripTime - a.tot) / (m - a.m) > 0.6 || (r.fractionLost || 0) > 0.1) ruins++;
      });
    }
    this.freioRuim = n >= 2 && ruins * 2 > n ? (this.freioRuim || 0) + 1 : 0;
    if (this.freioRuim < 3) return;
    this.freioRuim = 0;
    this.freioN = (this.freioN || 0) + 1;
    const ms = 600000 * 2 ** Math.min(this.freioN - 1, 3);
    this.vozFreio = now + ms;
    this.vozStats.freios = (this.vozStats.freios || 0) + 1;
    console.warn('voz freio: upload lento, voz pelo SFU por', ms / 60000, 'min', ruins, '/', n);
    this.#pushState();
  }
  // Test hook: kills the direct voice link with this friend without telling anyone (a dead route).
  vozDerrubar(uid) { const v = this.vozes.get(uid); try { v?.pc.close(); } catch {} return !!v; }
  #reserva(x) {
    return (this.vozFalhou.get(x.userId) || 0) > Date.now() || (x.rtc?.vozSfu || []).includes(uid8(this.myUserId));
  }
  // This friend's voice should come straight to me now.
  #vozQuer(x) {
    return this.mode === 'sfu' && this.#vozLigada() && !!x.rtc?.cap && !!x.rtc.d && !!x.rtc.sfu && this.#roomNow().length <= VOZ_MAX && !this.#reserva(x);
  }
  #vozAbrir(x, oferecer) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers || DEFAULT_ICE });
    const v = { pc, userId: x.userId, sid: x.socketId, since: Date.now(), oferece: oferecer, el: null, stream: null, track: null, flow: null, tr: null, cands: [], early: [], restarts: 0, tocou: false };
    this.vozes.set(x.userId, v);
    v.send = (data) => this.socket.emit('rtc:signal', { to: v.sid, data: { voz: data } });
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.vozes.get(v.userId) !== v) return;
      v.cands.push(candidate.toJSON ? candidate.toJSON() : candidate);
      // a burst of addresses goes as one message: each one is a request on the server's daily quota
      if (!v.candT) v.candT = setTimeout(() => { v.candT = null; if (v.cands.length && this.vozes.get(v.userId) === v) v.send({ cands: v.cands.splice(0) }); }, 100);
    };
    pc.ontrack = ({ track, streams }) => {
      if (track.kind !== 'audio' || this.vozes.get(v.userId) !== v) return;
      const stream = streams[0] || new MediaStream([track]);
      v.stream = stream; v.track = track;
      if (!v.el) {
        const el = new Audio();
        el.autoplay = true;
        if (this.settings.outputId) el.setSinkId?.(this.settings.outputId).catch(() => {});
        v.el = el;
      }
      v.el.srcObject = stream;
      v.el.play().catch(() => {});
      this.#applyVozVolume(v);
      const e = this.sfuPeers.get(v.userId);
      if (e?.active === 'voz') this.#meter(e.sid, stream);
      this.#emit('change');
    };
    pc.onconnectionstatechange = () => {
      if (this.vozes.get(v.userId) !== v) return;
      if (pc.connectionState === 'failed' && v.oferece && v.restarts < 2) { v.restarts++; this.vozStats.restarts++; pc.restartIce(); }
    };
    if (oferecer) {
      v.tr = pc.addTransceiver('audio', { direction: 'sendrecv' });
      preferAudio(v.tr, true);
      this.#vozMic(v);
      pc.onnegotiationneeded = async () => {
        try {
          const offer = await pc.createOffer();
          if (pc.signalingState !== 'stable' || this.vozes.get(v.userId) !== v) return;
          await pc.setLocalDescription(offer);
          v.send({ description: pc.localDescription });
          // never answered (lost, or the friend wasn't ready for it yet): take it back and offer again
          clearTimeout(v.offerT);
          v.offerT = setTimeout(async () => {
            if (this.vozes.get(v.userId) !== v || pc.signalingState !== 'have-local-offer') return;
            try { await pc.setLocalDescription({ type: 'rollback' }); } catch {}
            pc.onnegotiationneeded?.();
          }, 6000);
        } catch (e) { console.warn('voz offer', e?.name, e?.message); }
      };
    }
    this.#emit('change');
    return v;
  }
  #vozMic(v) {
    const t = this.mic?.getAudioTracks()[0];
    if (!v.tr || !t) return;
    v.tr.sender.replaceTrack(t).catch(() => {});
    try { v.tr.sender.setStreams(this.mic); } catch {}
    this.#vozTune(v);
  }
  // Voice at 64 kbps, high priority: the same as the mic on any direct link (#tune).
  async #vozTune(v) {
    const sender = v.tr?.sender;
    if (!sender) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) return;
      params.encodings[0].maxBitrate = 64_000;
      params.encodings[0].priority = params.encodings[0].networkPriority = 'high';
      await sender.setParameters(params);
    } catch {}
  }
  #applyVozVolume(v) {
    if (!v.el) return;
    const e = this.sfuPeers.get(v.userId);
    this.#level(v.el, v.stream, e?.active === 'voz' ? (this.settings.volumes[v.userId] ?? 1) : 0);
  }
  async #onVozSignal(from, data) {
    if (!this.roomId || !data || typeof data !== 'object') return;
    const uid = this.sidUser?.get(from);
    if (!uid) return;
    let v = this.vozes.get(uid);
    if (v) v.sid = from;
    const d = data.description;
    try {
      if (d?.type === 'offer' && typeof d.sdp === 'string') {
        // Both offering can only happen after a socket id changed (the roles follow the ids): the lower
        // one keeps offering, the other answers.
        if (v?.oferece) { if (this.socket.id < from) return; this.#vozFechar(uid); v = null; }
        if (!v) {
          const x = this.#roomNow().find((p) => p.userId === uid);
          if (!x || !this.#vozQuer(x)) return;   // not in an SFU call with them yet: their offer comes again
          v = this.#vozAbrir(x, false);
        }
        await v.pc.setRemoteDescription(d);
        if (!v.tr) {
          v.tr = v.pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio') || null;
          if (v.tr) { v.tr.direction = 'sendrecv'; preferAudio(v.tr, true); this.#vozMic(v); }
        }
        for (const c of v.early.splice(0)) await v.pc.addIceCandidate(c).catch(() => {});
        await v.pc.setLocalDescription(await v.pc.createAnswer());
        if (this.vozes.get(uid) === v) v.send({ description: v.pc.localDescription });
        this.#vozTune(v);
      } else if (d?.type === 'answer' && typeof d.sdp === 'string') {
        if (!v?.oferece || v.pc.signalingState !== 'have-local-offer') return;
        await v.pc.setRemoteDescription(d);
        clearTimeout(v.offerT);
        for (const c of v.early.splice(0)) await v.pc.addIceCandidate(c).catch(() => {});
        this.#vozTune(v);
      }
      if (v && Array.isArray(data.cands)) {
        for (const c of data.cands.slice(0, 50)) {
          if (!v.pc.remoteDescription) { if (v.early.length < 100) v.early.push(c); }
          else await v.pc.addIceCandidate(c).catch(() => {});
        }
      }
    } catch (e) { console.warn('voz signal', e?.name, e?.message); }
  }
  // That pair's direct voice failed: the SFU carries it for VOZ_CFG.repete (my 'voz' list asks the friend
  // to publish their mic; they see it and stop expecting mine straight too).
  #vozReserva(x, now) {
    this.vozFalhou.set(x.userId, now + this.vozCfg.repete);
    this.vozStats.reservas++;
    const e = this.sfuPeers.get(x.userId);
    if (e) e.reservaEm = now;
    if (e?.active !== 'voz') this.#vozFechar(x.userId);   // the one playing closes once the SFU copy takes over
    console.warn('voz reserva', uid8(x.userId));
    this.#pushState();
  }
  #vozFechar(uid) {
    const v = this.vozes.get(uid);
    if (!v) return;
    this.vozes.delete(uid);
    clearTimeout(v.candT); clearTimeout(v.offerT);
    if (v.el) { this.#level(v.el, null, 0); v.el.srcObject = null; }
    try { v.pc.close(); } catch {}
    const e = this.sfuPeers.get(uid);
    if (e?.active === 'voz') this.#setActive(e, null);
    this.#emit('change');
  }

  // ---------- SFU call mode (3+ people) ----------
  // Rule (owner, 2026-10-07): 2 people stay P2P; 3+ where EVERYONE can do it go through the SFU
  // (one upload each instead of N-1). Any failure falls back to P2P. Every client runs the same
  // rule on the same shared state; links are moved per friend, make-before-break.

  // "I can do SFU calls right now". LS bando.voice.sfu = false is the owner's escape hatch.
  get sfuCap() {
    const now = Date.now();
    return !!this.sfuAvailable && !!this.sfuApi && this.settings.sfu !== false && now >= (this.sfuBackoffUntil || 0) && now >= (this.sfuFlapUntil || 0);
  }
  get myUserId() { return this.sidUser?.get(this.socket.id) || this.userId || null; }

  #rtcWire() {
    if (!this.sfuAvailable) return null; // friends without SFU access send exactly what 0.2.24 sends
    const m = this.sfuMine;
    const pub = !!(m && (m.mic || m.cam || m.scr));
    // Hear: friends whose voice plays through the SFU, minus a sharer whose live I watch on the direct
    // link while its SFU copy isn't decoding yet (listing them would let them close that link).
    // (the direct voice link counts too: either way the old combined link isn't needed any more)
    const heard = [...this.sfuPeers.values()].filter((e) => (e.active === 'sfu' || e.active === 'voz') && !this.#liveHold(e)).map((e) => e.userId);
    const hear = encodeHear(heard, heard.filter((u) => this.#peerOf(u)));
    const flags = (this.sfuCap ? 'c' : '') + (this.sfuFailed ? 'f' : '') + (m?.mic ? 'm' : '') + (this.mic ? '' : 'n') + (m?.scra ? 'a' : '')
      + (this.mode === 'sfu' ? 's' : '') + (hear.over ? 'o' : '') + (this.#vozLigada() ? 'd' : '');
    const out = { session: (pub && this.sfuPub?.sessionId) || '', video: `v1;${flags};${m?.cam?.id8 || ''};${m?.scr?.id8 || ''}`, audio: hear.str };
    const now = Date.now(), reserva = [...this.vozFalhou].filter(([, ate]) => ate > now).map(([u]) => uid8(u));
    if (reserva.length) out.voz = reserva.join(',');
    return out;
  }
  // The rtc a friend advertises, by socket id (or the same user under an older socket).
  #rtcOfSid(sid) {
    const uid = this.sidUser?.get(sid);
    return (this.room || []).find((p) => p.socketId === sid || (uid && p.userId === uid))?.rtc || null;
  }
  // I watch a live this friend sends me on the direct link, and its SFU copy hasn't decoded a frame
  // yet: that link must stay (closing it now would blank the live).
  #liveHold(e) {
    const p = this.#peerOf(e.userId);
    if (!p || p.pc.connectionState === 'closed') return false;
    for (const id of this.watchSet.keys()) {
      if (!p.streams.has(id) && !p.recvByStream.has(id)) continue;
      const s = this.sfuStreams.get(id);
      if (!s?.stream || s.pending) return true;
    }
    return false;
  }

  // The room as everyone sees it, with MY entry built from my live state (the server's echo lags).
  #roomNow() {
    const me = this.socket.id, myU = this.myUserId;
    const others = (this.room || []).filter((p) => p.socketId !== me && (!myU || p.userId !== myU));
    return [...others, { socketId: me, userId: myU, rtc: parseRtc(this.#rtcWire()) }];
  }
  #capableSid(sid) {
    const uid = this.sidUser?.get(sid);
    return (this.room || []).some((p) => (p.socketId === sid || (uid && p.userId === uid)) && p.rtc?.cap);
  }
  #sfuSkips(sid) {
    if (!this.#capableSid(sid)) return false;
    return this.mode === 'sfu' || targetMode(this.#roomNow()).mode === 'sfu';
  }
  // Another path (the SFU, or the direct voice link of an SFU call) plays this friend's voice: the old
  // combined link's audio stays silent and doesn't feed the meter.
  #sfuOn(uid) { const a = !!uid && this.sfuPeers.get(uid)?.active; return a === 'sfu' || a === 'voz'; }
  #peerOf(uid) { for (const p of this.peers.values()) if (uid && p.userId === uid) return p; return null; }

  // Called by the app on every voice:update of my room (participants deduped, raw voice state).
  syncRoom(list) {
    if (!this.roomId) return;
    this.room = (list || []).map((p) => ({ socketId: p.socketId, userId: p.userId, rtc: p.rtc !== undefined ? p.rtc : parseRtc(p.sfu) }));
    this.#decideMode();
    if (this.mode === 'sfu' || this.sfuPeers.size) this.#reconcileSfu();
  }

  // Hysteresis: p2p -> sfu after 1.5 s stable; sfu -> p2p at once when someone can't (or I'm
  // alone), after 3 s when someone's state lacks rtc (a reconnect resends it), after 10 s at 2.
  #decideMode() {
    clearTimeout(this.modeTimer);
    if (!this.roomId) return;
    const room = this.#roomNow(), now = Date.now(), c = this.sfuCfg;
    // In an SFU call a friend whose socket dropped still counts (with their last SFU info) until
    // their 20 s orphan grace ends or they really leave: the Cloudflare media is likely still up.
    if (this.mode === 'sfu') for (const e of this.sfuPeers.values()) if (e.lastRtc?.cap && !room.some((p) => p.userId === e.userId)) room.push({ socketId: e.sid, userId: e.userId, rtc: e.lastRtc });
    const t = targetMode(room);
    const later = (at) => { this.modeTimer = setTimeout(() => this.#decideMode(), Math.max(20, at - now + 20)); };
    if (this.mode !== 'sfu') {
      this.toP2pAt = 0;
      if (t.mode !== 'sfu') { this.toSfuAt = 0; return; }
      if (!this.toSfuAt) this.toSfuAt = now + c.toSfu;
      if (now < this.toSfuAt) return later(this.toSfuAt);
      this.toSfuAt = 0;
      return this.#enterSfu();
    }
    this.toSfuAt = 0;
    if (t.mode === 'sfu') { this.toP2pAt = 0; return; }
    let wait = t.why === 'nocap' || t.why === 'alone' ? 0 : t.why === 'norc' ? c.norc : c.toP2p;
    // Right after a reconnect only a real "can't" (cap false) moves the call; the rest waits it out.
    if (t.why !== 'nocap' && now < (this.resumeHoldUntil || 0)) wait = Math.max(wait, this.resumeHoldUntil - now);
    if (!this.toP2pAt || now + wait < this.toP2pAt) this.toP2pAt = now + wait;
    if (now < this.toP2pAt) return later(this.toP2pAt);
    this.toP2pAt = 0;
    this.#leaveSfu({ fail: room.some((p) => p.rtc?.fail) });
  }

  // Flap limit: 4 normal switches in 120 s turn SFU off locally for 5 min (no toast). Returns true
  // when that just happened. Fallbacks don't count: they have their own backoff.
  #noteSwitch() {
    const now = Date.now(), c = this.sfuCfg;
    this.modeLog = (this.modeLog || []).filter((t) => now - t < c.flapWin);
    this.modeLog.push(now);
    if (this.modeLog.length < c.flapN) return false;
    this.modeLog = [];
    this.sfuFlapUntil = now + c.flapHold;
    this.#capLater(c.flapHold);
    this.#pushState();
    return true;
  }
  #capLater(ms) {
    clearTimeout(this.capTimer);
    this.capTimer = setTimeout(() => { if (this.roomId) { this.#pushState(); this.#decideMode(); } }, ms + 50);
  }

  #enterSfu(joining = false) {
    if (!joining && this.#noteSwitch()) return;
    this.mode = 'sfu'; this.sfuPhase = 'switch'; this.sfuSince = Date.now();
    // Back in SFU before a leftover SFU live copy was dropped: it carries the live again, so it
    // can't stay ducked (silent) from the P2P spell.
    for (const s of this.sfuStreams.values()) if (s.ducked) { s.ducked = false; if (s.el) this.#level(s.el, s.el.srcObject, this.#sfuLiveVol(s)); }
    this.#emit('mode', { mode: 'sfu', why: 'ok' });
    this.#pushState(); // 's': friends may now drop/retire my direct link
    this.#ensureMine().catch((e) => this.#sfuFail('push', e));
    this.#startHealth();
    this.#reconcileSfu();
    this.#emit('change');
  }

  // fail: someone's SFU failed (the app shows a notice). self: it was MINE (no handshake, my SFU
  // isn't trusted any more: dial everyone now and take P2P as soon as it flows). quiet: the server
  // took my SFU access away ('sfu off'): no notice, no backoff, not a flap.
  #leaveSfu({ fail = false, self = false, quiet = false } = {}) {
    if (this.mode !== 'sfu') return;
    if (!fail && !quiet) this.#noteSwitch();
    this.mode = 'p2p'; this.sfuPhase = 'switch'; this.p2pSince = Date.now(); this.sfuSelfFail = self;
    // Known limit: a live started inside the SFU call stays software VP8 until it is restarted
    // (swapping to the GPU pipe mid-live changes the stream id every viewer is keyed on).
    if (this.screen && !this.pipe && this.screenSfuStart) console.warn('sfu live stays VP8 in P2P until restarted');
    this.#emit('mode', { mode: 'p2p', fail, self });
    // No 's' any more, told BEFORE any offer goes out (the server keeps one socket's messages in
    // order): friends still in SFU mode then accept my direct link instead of dropping it.
    this.#pushState();
    const me = this.socket.id;
    // Lower socket id dials at once; the other waits for its offer (and dials after 3 s, #healthP2p).
    for (const x of this.#roomNow()) {
      if (x.socketId === me || this.peers.has(x.socketId)) continue;
      this.gone?.delete(x.socketId);
      if (self || me < x.socketId) this.#peer(x.socketId);
    }
    this.#startHealth();
    this.#emit('change');
  }

  // A failure on MY side: back off (30 s, 2, 5, 15 min), say I can't, go P2P at once.
  #sfuFail(reason, err) {
    if (err?.sfuOff) return this.#sfuOff(reason);
    if (this.mode !== 'sfu' || !this.roomId) return;
    console.warn('sfu fail', reason, err?.message || '');
    const c = this.sfuCfg, n = this.sfuFails || 0;
    const ms = c.backoffS[Math.min(n, c.backoffS.length - 1)] * 1000;
    this.sfuFails = n + 1;
    this.sfuBackoffUntil = Date.now() + ms;
    this.sfuFailed = true;
    this.sfuFailReason = reason;
    this.sfuFailErr = String(err?.message || '').slice(0, 120) || undefined; // the report says why
    clearTimeout(this.sfuFailTimer);
    this.sfuFailTimer = setTimeout(() => { this.sfuFailed = false; if (this.roomId) { this.#pushState(); this.#decideMode(); } }, ms + 50);
    this.#leaveSfu({ fail: true, self: true });
    this.#pushState();
    this.#emit('sfufail', { reason });
  }

  // The server answered 'sfu off' (503): my SFU access is gone. Quietly P2P, no toast, no backoff;
  // from now on I send sfu:null (like any friend without access) until a join reads /api/turn again.
  #sfuOff(reason) {
    if (!this.roomId) return;
    console.warn('sfu off', reason);
    const was = this.sfuAvailable;
    this.sfuAvailable = false;
    // The usage brake ('brake') leaves a WORKING SFU: make-before-break (the SFU keeps the audio
    // until the direct links flow), and since every client gets 'sfu:brake' at once, the normal
    // "lower socket id dials" rule avoids everyone dialing everyone. A 503 means my SFU access is
    // gone mid-call: dial everyone now, as before.
    if (this.mode === 'sfu') this.#leaveSfu({ self: reason !== 'brake', quiet: true });
    else if (was) this.#pushState();
  }

  // The app gave up on a live inside an SFU call (pull failed twice): same as any SFU failure.
  sfuLiveFailed(err) { this.#sfuFail('pull live', err); }

  // Push what I have that isn't up yet (mic, camera) in one call. Queued: never two at once.
  #ensureMine() {
    const run = () => this.#doEnsureMine();
    const p = (this.mineQ || Promise.resolve()).then(run, run);
    this.mineQ = p.catch(() => {});
    return p;
  }
  async #doEnsureMine() {
    if (this.mode !== 'sfu' || !this.roomId) return;
    const gen = this.callGen;
    if (this.sfuFault === 'push') { this.sfuFault = null; throw new Error('falha simulada no push'); }
    const m = (this.sfuMine ||= {});
    const items = [];
    const mt = this.mic?.getAudioTracks()[0];
    // Mic Opus at 64 kbps with in-band FEC: Cloudflare's answer says nothing about bitrate, so Chromium
    // sent 32 kbps mono, and one link carries the voice to everyone. Only this m-section is touched
    // (sfu.js mungeOpusFmtp); the live's PC sound keeps its own bitrate (tuneAudioSender, 'scr-*-a').
    if (mt && !m.mic && this.#micNoSfu()) items.push({ key: 'mic', track: mt, name: 'mic', stream: this.mic, opus: SFU_MIC_OPUS, tune: (s) => tuneAudioSender(s, SFU_MIC_OPUS.maxaveragebitrate, true) });
    const cam = this.cam, ct = cam?.getVideoTracks()[0];
    // Camera: VP8 (Chromium's default first codec; no preference set, see publishScreenToSfu).
    // Hardware H.264 decodes 0 frames through Cloudflare (step 1).
    if (ct && !m.cam) items.push({ key: 'cam', track: ct, name: 'cam-' + id8(cam.id), id8: id8(cam.id), src: cam, stream: cam, tune: tuneSfuCam });
    if (!items.length) return;
    const pub = this.#getPub(); // the close below must hit THIS client, never a newer one
    const r = await pub.push(items);
    if (gen !== this.callGen || this.sfuMine !== m || this.sfuPub !== pub) return pub.close(r.mids);
    items.forEach((it, i) => { m[it.key] = { name: it.name, mid: r.mids[i], sender: r.senders[i], track: it.track, id8: it.id8, src: it.src }; });
    // The mic changed while the push was in flight (setInput found no SFU sender to move and
    // released the old track): send the current one.
    const cur = this.mic?.getAudioTracks()[0] || null;
    if (m.mic && m.mic.track !== cur) { m.mic.track = cur; if (this.sfuFault !== 'silence') m.mic.sender.replaceTrack(cur).catch(() => {}); }
    // Camera turned off (or swapped) meanwhile; a new one queued its own #ensureMine after this.
    if (m.cam && m.cam.src !== this.cam) this.#closeMine('cam');
    if (m.mic && this.sfuFault === 'silence') m.mic.sender.replaceTrack(null).catch(() => {});
    this.#pushState();
  }
  #closeMine(key) {
    const x = this.sfuMine?.[key];
    if (!x) return;
    this.sfuMine[key] = null;
    this.sfuPub?.close([x.mid]);
  }

  // Pull bookkeeping, per friend: pull the names their state advertises, drop what vanished.
  #reconcileSfu() {
    if (!this.roomId) return;
    const now = Date.now(), seen = new Set();
    for (const x of this.#roomNow()) {
      if (x.socketId === this.socket.id || !x.userId) continue;
      seen.add(x.userId);
      let e = this.sfuPeers.get(x.userId);
      const want = this.mode === 'sfu' && !!x.rtc?.cap;
      if (!e) {
        if (!want) continue;
        e = { userId: x.userId, sid: x.socketId, session: null, mic: null, cam: null, active: null, since: now, pullFails: 0, pulling: new Set() };
        this.sfuPeers.set(x.userId, e);
      }
      clearTimeout(e.orphan); e.orphan = null;
      if (x.rtc) e.lastRtc = x.rtc;
      const v = this.vozes.get(x.userId);
      if (v) v.sid = x.socketId;
      if (e.sid !== x.socketId) {
        // Same friend, new socket (server reconnect): re-key the meter, keep the pulls.
        if (this.meters.has(e.sid) && e.active === 'sfu') { this.meters.set(x.socketId, this.meters.get(e.sid)); this.meters.delete(e.sid); }
        this.speaking.delete(e.sid);
        e.sid = x.socketId;
      }
      if (!want || !x.rtc) continue; // going back to P2P: #healthP2p closes it once the direct link carries the voice
      const r = x.rtc;
      if (r.s !== e.session) { this.#dropPulls(e); e.session = r.s; e.pullFails = 0; }
      if (e.mic && e.mic.name !== r.mic) this.#dropPull(e, 'mic');
      if (e.cam && e.cam.name !== r.cam) { this.#dropPull(e, 'cam'); this.#emit('change'); }
      if (!e.session || e.retryAt > now) continue;
      const names = [];
      // Their voice comes straight to me (voz-direta.md): no SFU copy, unless that link failed (reserve).
      if (r.mic && !e.mic && !e.pulling.has(r.mic) && !this.#vozQuer(x)) names.push(['mic', r.mic]);
      if (r.cam && !e.cam && !e.pulling.has(r.cam) && !(e.camRetryAt > now)) names.push(['cam', r.cam]);
      if (names.length) this.#pull(e, names);
    }
    for (const [uid, e] of this.sfuPeers) if (!seen.has(uid) && !e.orphan) e.orphan = setTimeout(() => { this.#dropSfuPeer(uid); this.#decideMode(); }, 20000);
  }

  async #pull(e, names) {
    const c = this.#getSfu(), session = e.session, gen = this.callGen;
    names.forEach(([, n]) => e.pulling.add(n));
    try {
      const got = await c.pull(session, names.map(([, n]) => n));
      if (gen !== this.callGen || this.sfuPeers.get(e.userId) !== e || e.session !== session || this.sfu !== c) return c.close(got.map((g) => g.mid));
      got.forEach((g, i) => {
        const kind = names.find(([, n]) => n === g.name)?.[0] || names[i]?.[0];
        if (!kind || e[kind]) return c.close([g.mid]);
        const stream = new MediaStream([g.track]);
        const t = { name: names.find(([k]) => k === kind)[1], mid: g.mid, track: g.track, stream, pk: null, grew: false, growAt: Date.now() };
        e[kind] = t;
        if (kind === 'mic') {
          e.pullFails = 0;
          const el = new Audio();
          el.autoplay = true;
          el.srcObject = stream;
          if (this.settings.outputId) el.setSinkId?.(this.settings.outputId).catch(() => {});
          el.play().catch(() => {});
          t.el = el;
          this.#applySfuVolume(e);
          if (e.active === 'sfu') this.#meter(e.sid, stream);
        }
      });
      this.#emit('change');
    } catch (err) {
      if (gen !== this.callGen || this.sfuPeers.get(e.userId) !== e || this.sfu !== c) return;   // that pc is gone: not this session's failure
      console.warn('sfu pull', err?.message);
      // A name their state no longer advertises (closed meanwhile) is not a failure.
      const x = this.#roomNow().find((p) => p.userId === e.userId);
      const still = names.filter(([k, n]) => x?.rtc?.s === session && x.rtc[k] === n);
      if (err?.sfuOff) return this.#sfuOff('pull');
      if (!still.length) return;
      if (still.some(([k]) => k === 'mic')) {
        if (++e.pullFails >= 2 && this.mode === 'sfu') return this.#sfuFail('pull', err);
        e.retryAt = Date.now() + 2000;
      } else e.camRetryAt = Date.now() + 5000; // a camera that won't come never kills the call's voice
    } finally {
      names.forEach(([, n]) => e.pulling.delete(n));
    }
  }

  #dropPull(e, kind) {
    const t = e[kind];
    if (!t) return;
    e[kind] = null;
    if (t.el) { this.#level(t.el, null, 0); t.el.srcObject = null; }
    if (kind === 'mic' && e.active === 'sfu') { this.#unmeter(e.sid); this.speaking.delete(e.sid); }
    this.sfu?.close([t.mid]);
  }
  #dropPulls(e) { this.#dropPull(e, 'mic'); this.#dropPull(e, 'cam'); }
  #dropSfuPeer(uid) {
    const e = this.sfuPeers.get(uid);
    if (!e) return;
    clearTimeout(e.orphan);
    if (e.active) this.#setActive(e, null);
    this.#vozFechar(uid);
    this.#dropPulls(e);
    this.sfuPeers.delete(uid);
    this.#pushState();
    this.#emit('change');
  }

  #applySfuVolume(e) {
    if (!e.mic?.el) return;
    this.#level(e.mic.el, e.mic.stream, e.active === 'sfu' ? (this.settings.volumes[e.userId] ?? 1) : 0);
  }

  // Which path plays this friend's voice (and feeds the meter / camera tile): 'sfu' or null (P2P).
  #setActive(e, via) {
    if (e.active === via) return;
    e.active = via;
    e.activeAt = Date.now();
    const p = this.#peerOf(e.userId);
    const v = this.vozes.get(e.userId);
    if (via === 'sfu') {
      if (e.mic) this.#meter(e.sid, e.mic.stream); else this.#unmeter(e.sid);
    } else if (via === 'voz') {
      if (v?.stream) this.#meter(e.sid, v.stream); else this.#unmeter(e.sid);
    } else {
      const s = p?.meterStream && p.streams.get(p.meterStream);
      if (s) this.#meter(p.socketId, s); else { this.#unmeter(e.sid); this.speaking.delete(e.sid); }
    }
    this.#applySfuVolume(e);
    if (v) this.#applyVozVolume(v);
    if (p) this.#applyVolume(p);
    this.#pushState(); // my 'hear' list changed
    this.#emit('change');
  }

  #startHealth() { if (!this.healthTimer) this.healthTimer = setInterval(() => this.#healthTick(), 1000); }
  #stopHealth() { clearInterval(this.healthTimer); this.healthTimer = null; }
  async #healthTick() {
    if (this.healthBusy || !this.roomId) return;
    this.healthBusy = true;
    try { await this.#health(); } catch (e) { console.warn('sfu health', e); } finally { this.healthBusy = false; }
  }
  // Audio flows = inbound packetsReceived grew since the last tick (a muted friend still sends
  // Opus silence: DTX is off).
  async #flow(src, pc, track, now) {
    if (!pc || !track) return;
    let n = null;
    (await pc.getStats(track).catch(() => null))?.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') n = Math.max(n ?? 0, s.packetsReceived || 0); });
    if (n == null) return;
    if (src.pk != null && n > src.pk) { src.grew = true; src.growAt = now; }
    src.pk = n;
  }
  #flowing(src, now) { return !!src?.grew && now - src.growAt < 1600; }

  async #health() {
    const now = Date.now();
    if (this.sfuFault === 'silence' && this.sfuMine?.mic?.sender?.track) await this.sfuMine.mic.sender.replaceTrack(null).catch(() => {});
    this.#reconcileSfu();
    for (const e of [...this.sfuPeers.values()]) {
      if (e.mic) await this.#flow(e.mic, this.sfu?.pc, e.mic.track, now);
      const v = this.vozes.get(e.userId);
      if (v?.track) {
        if (v.flow?.track !== v.track) v.flow = { track: v.track, pk: null, grew: false, growAt: now };
        await this.#flow(v.flow, v.pc, v.track, now);
        if (v.flow.grew) v.tocou = true;
      }
      const p = this.#peerOf(e.userId);
      const pt = p?.meterStream && p.streams.get(p.meterStream)?.getAudioTracks()[0];
      if (p && pt) {
        if (p.flow?.track !== pt) p.flow = { track: pt, pk: null, grew: false, growAt: now };
        await this.#flow(p.flow, p.pc, pt, now);
      }
    }
    if (!this.roomId) return;
    // my mic goes up to the SFU the moment someone there needs it (a friend in reserve, an old app)
    if (this.mode === 'sfu' && this.mic && !this.sfuMine?.mic && !this.mineQueued && this.#micNoSfu()) {
      this.mineQueued = true;
      this.#ensureMine().catch((e) => this.#sfuFail('push', e)).finally(() => { this.mineQueued = false; });
    }
    if (this.mode !== 'sfu') await this.#duckSfuLives(now);
    const room = this.#roomNow().filter((x) => x.socketId !== this.socket.id);
    this.mode === 'sfu' ? this.#healthSfu(room, now) : this.#healthP2p(room, now);
    // The hear list also changes without an event (a live hold ending): resend when it did.
    if (this.roomId && this.sfuAvailable && JSON.stringify(this.#rtcWire()) !== this.lastWire) this.#pushState();
    // last: it awaits getStats, and the room above must not go stale under the health step
    if (this.roomId) await this.#vozFreioCheck(Date.now());
  }

  // Back to P2P while watching a live: the SFU copy keeps its picture until the direct one decodes
  // (app decode watchdog), but its SOUND goes silent as soon as the direct live's audio arrives, or
  // both would play. Checked every 250 ms while such a copy exists (the 1 s tick is too slow).
  async #duckSfuLives(now) {
    let left = false;
    for (const [id, s] of this.sfuStreams) {
      if (!s.el || s.ducked) continue;
      const p = [...this.peers.values()].find((x) => x.audioEls.has(id) && x.pc.connectionState !== 'closed');
      const t = p?.streams.get(id)?.getAudioTracks()[0];
      left = true;
      if (!t) continue;
      if (s.dflow?.track !== t) s.dflow = { track: t, pk: null, grew: false, growAt: now };
      await this.#flow(s.dflow, p.pc, t, now);
      if (this.#flowing(s.dflow, now)) { s.ducked = true; this.#level(s.el, s.el.srcObject, 0); }
    }
    clearTimeout(this.duckTimer);
    if (left && this.mode !== 'sfu' && this.roomId) this.duckTimer = setTimeout(() => this.#duckSfuLives(Date.now()).catch(() => {}), 250);
  }
  #sfuLiveVol(s) { return s.ducked ? 0 : this.settings.streamVolumes?.[s.userId] ?? 1; }

  #healthSfu(room, now) {
    const c = this.sfuCfg, myId = this.myUserId;
    let links = 0;
    // The pull pc fell out of 'connected' without failing (a transport change leaves it 'new' and
    // silent; 'failed'/'disconnected' have their own path): nothing reaches me, so it is a failure.
    const pst = this.sfu?.pc?.connectionState;
    if (pst && pst !== 'connected' && [...this.sfuPeers.values()].some((e) => e.mic)) {
      this.sfuPcBad ||= now;
      if (now - this.sfuPcBad > c.silence + 2000) { this.sfuPcBad = 0; return this.#sfuFail('pc ' + pst); }
    } else this.sfuPcBad = 0;
    for (const x of room) {
      const e = this.sfuPeers.get(x.userId);
      if (!e || !x.rtc?.cap) continue;
      const p = this.#peerOf(x.userId);
      // Ready = their voice reaches me through the SFU. A friend that hasn't published yet is not
      // ready; one without a mic (listen-only) has nothing to wait for.
      // Voice straight to this friend (plan voz-direta.md): the lower socket id opens the link; one that
      // never carried sound in vozCfg.prazo (or went quiet for vozCfg.parou) gives way to the SFU copy.
      const quer = this.#vozQuer(x);
      let v = this.vozes.get(x.userId);
      if (quer && !v && this.socket.id < x.socketId) v = this.#vozAbrir(x, true);
      // A link still carrying sound (the upload brake) stays 4 s after I moved to their SFU copy: they may
      // still be playing mine from it until my SFU copy reaches them (make before break both ways).
      if (v && !quer && e.active !== 'voz' && !(this.#flowing(v.flow, now) && now - (e.activeAt || 0) < 4000)) { this.#vozFechar(x.userId); v = null; }
      // the side that answers: an offer that never comes is a failed link too (never the whole call's)
      if (quer && !v) { e.vozDesde ||= now; if (now - e.vozDesde > this.vozCfg.prazo) { e.vozDesde = 0; this.#vozReserva(x, now); } }
      else e.vozDesde = 0;
      const vozOk = !!v && this.#flowing(v.flow, now);
      if (v && quer && !vozOk && !x.rtc.nomic && now - Math.max(v.since, v.flow?.growAt || 0) > (v.tocou ? this.vozCfg.parou : this.vozCfg.prazo)) this.#vozReserva(x, now);
      if (vozOk && e.active === 'voz' && e.mic && quer) this.#dropPull(e, 'mic'); // the SFU copy isn't needed now
      const sfuOk = !!x.rtc.mic && this.#flowing(e.mic, now);
      const ready = vozOk || (x.rtc.mic ? sfuOk : x.rtc.nomic);
      if (window.__sfuDebug) console.warn('sfu tick', uid8(x.userId), e.active, x.rtc.mic, e.mic ? `${e.mic.pk}/${now - e.mic.growAt}` : '-', x.rtc.hear.join('+'), x.rtc.sfu ? 's' : '', this.#peerOf(x.userId) ? 'link' : '');
      const p2pFlow = !!p && this.#flowing(p.flow, now);
      // A friend not in SFU mode (back in P2P while I'm still here, e.g. my reconnect hold) whose
      // voice flows on the direct link always plays from there: its SFU copy is about to close, and
      // waiting for it to go quiet first leaves the friend unheard for ~2 s.
      if (!x.rtc.sfu && p2pFlow) { if (e.active) this.#setActive(e, null); }
      // a direct link that still flows but is no longer wanted (the upload brake, 'd' gone) gives way once
      // the SFU copy flows, so the pair can close
      else if (vozOk && (quer || !sfuOk)) { if (e.active !== 'voz') this.#setActive(e, 'voz'); }
      // the SFU plays it: their copy flows, or they have no mic and no voice link is coming
      else if (e.active !== 'sfu' && (sfuOk || (ready && !v))) this.#setActive(e, 'sfu');
      if (e.active === 'sfu' || e.active === 'voz') {
        if (e.mic?.grew && now - e.mic.growAt < 1600) e.repulled = false;
        // Both ends hear each other through the SFU and the friend is in SFU mode itself: the direct
        // link can go. Not while a live I watch on it has no SFU copy yet. A friend whose hear list
        // overflowed (19+ people) can't name everyone: past the deadline its own silence check
        // already proved it hears us, so the link goes anyway (sfuPhase must not stay 'switch').
        const listed = hearsUid(x.rtc, myId) || (x.rtc.over && now - Math.max(this.sfuSince, e.since) > c.deadline + 2000);
        if (p && x.rtc.sfu && listed && !this.#liveHold(e)) { p.retiring = true; this.#dropPeer(p.socketId); }
        // Their voice stopped for 6 s while our SFU link is up: pull it again once, then give up.
        if (e.active === 'sfu' && e.mic && x.rtc.mic && this.sfu?.pc?.connectionState === 'connected' && now - e.mic.growAt > c.silence) {
          if (e.repulled) return this.#sfuFail('silence');
          e.repulled = true;
          this.#dropPull(e, 'mic');
        }
      } else if (!v && !quer && (x.rtc.sfu || !p2pFlow) && now - Math.max(this.sfuSince, e.since, e.reservaEm || 0) > c.deadline) return this.#sfuFail('silence');
      if (this.peers.has(p?.socketId)) links++;
    }
    if (this.sfuPhase === 'switch' && !links) { this.sfuPhase = 'stable'; this.#emit('change'); }
    if (this.sfuPhase === 'stable' && now - this.sfuSince > c.healthyReset) this.sfuFails = 0;
  }

  #healthP2p(room, now) {
    const c = this.sfuCfg, myId = this.myUserId, since = now - this.p2pSince;
    const up = (p) => !!p && (this.#flowing(p.flow, now) || (p.pc.connectionState === 'connected' && !p.meterStream && since > 4000));
    // A friend still in SFU mode ('s') that hears me through it, with no direct voice between us yet
    // (say its reconnect hold keeps it there): it refuses my direct link, so the SFU is the only path.
    // Keep it (my pulls and my session) until the friend leaves SFU mode or the direct link carries
    // voice. Bounded, so a friend stuck in SFU mode can't keep my session forever.
    const holds = (x) => since < c.retireSelf * 4 && !!x.rtc?.sfu && hearsUid(x.rtc, myId) && !up(this.#peerOf(x.userId));
    for (const x of room) {
      // The side with the higher socket id waits for the offer, then dials itself.
      if (!this.peers.has(x.socketId) && !this.#peerOf(x.userId) && since > c.offerWait && !this.gone?.has(x.socketId)) this.#peer(x.socketId);
      const e = this.sfuPeers.get(x.userId);
      if (!e) continue;
      const p2pUp = up(this.#peerOf(x.userId));
      if (e.active && (p2pUp || (since > c.retireSelf && !holds(x)))) this.#setActive(e, null);
      if (!e.active) this.#dropSfuPeer(x.userId);
    }
    if (this.sfu || this.sfuPub) {
      const heardBy = room.some((x) => hearsUid(x.rtc, myId));
      const done = this.sfuSelfFail ? !this.sfuPeers.size || since > c.retireSelfFail : (!this.sfuPeers.size && !heardBy) || since > c.retireSelf;
      // A live still shown from its SFU copy: the app drops that copy once the direct one decodes
      // (decode watchdog); closing the session first would blank the picture meanwhile.
      const liveWait = !this.sfuSelfFail && this.sfuStreams.size > 0 && since < c.retireSelf * 2;
      if (done && !liveWait && !room.some(holds)) this.#closeSfuSession();
    }
    if (!this.sfu && !this.sfuPub && !this.sfuPeers.size) {
      this.#stopHealth();
      if (this.sfuPhase === 'switch') { this.sfuPhase = null; this.#emit('change'); }
    }
  }

  #closeSfuSession() {
    for (const id of [...this.sfuStreams.keys()]) this.unwatchSfu(id);
    for (const uid of [...this.vozes.keys()]) this.#vozFechar(uid);
    for (const uid of [...this.sfuPeers.keys()]) this.#dropSfuPeer(uid);
    this.sfu?.destroy();
    this.sfu = null;
    this.sfuPub?.destroy();
    this.sfuPub = null;
    this.sfuMine = null;
    this.#pushState();
    this.#emit('change');
  }

  #resetSfu() {
    this.#stopHealth();
    for (const t of [this.modeTimer, this.sfuFailTimer, this.capTimer, this.duckTimer]) clearTimeout(t);
    for (const e of this.sfuPeers.values()) { clearTimeout(e.orphan); this.#dropPulls(e); }
    this.sfuPeers.clear();
    for (const uid of [...this.vozes.keys()]) this.#vozFechar(uid);
    this.vozFalhou.clear();
    this.sfuMine = null;
    this.mode = 'p2p'; this.sfuPhase = null; this.room = [];
    this.toSfuAt = this.toP2pAt = 0; this.resumeHoldUntil = 0; this.livePushFails = 0; this.sfuPcBad = 0;
    this.sfuFailReason = this.sfuFailErr = undefined; // a new call's reports must not carry the last one's failure
    this.sfuFails = 0; this.sfuBackoffUntil = 0; this.sfuFailed = false; this.sfuFlapUntil = 0; this.modeLog = [];
  }

  // ---------- usage estimate (backstop for the brake, see 'sfu:usage' in worker.js) ----------
  // Bytes Cloudflare sent this PC since the last count: everything on the SFU connections, plus P2P
  // links whose chosen path goes through the TURN relay (both are Realtime egress). Per connection,
  // from cumulative counters; a connection closed between two counts loses at most a minute.
  async #cloudBytes() {
    const pcs = [[this.sfu?.pc, true], [this.sfuPub?.pc, true], ...[...this.peers.values()].map((p) => [p.pc, false]), ...[...this.vozes.values()].map((v) => [v.pc, false])];
    const prev = this.usageSeen || new Map(), next = new Map();
    let add = 0;
    for (const [pc, all] of pcs) {
      if (!pc || pc.connectionState === 'closed') continue;
      const st = await pc.getStats().catch(() => null);
      if (!st) continue;
      let bytes = 0;
      st.forEach((s) => {
        if (s.type !== 'candidate-pair' || !s.bytesReceived) return;
        if (all) { bytes += s.bytesReceived; return; }
        const lt = st.get?.(s.localCandidateId)?.candidateType, rt = st.get?.(s.remoteCandidateId)?.candidateType;
        if (lt === 'relay' || rt === 'relay') bytes += s.bytesReceived;
      });
      next.set(pc, bytes);
      add += Math.max(0, bytes - (prev.get(pc) || 0));
    }
    this.usageSeen = next;
    return add;
  }
  // Every minute in a call (and once on leave). What the server didn't take (old server, too soon)
  // stays pending for the next count.
  async #reportUsage() {
    if (!this.roomId) return;
    if (this.sfu || this.sfuPub || this.relay) this.usagePending = Math.min(50e9, this.usagePending + (await this.#cloudBytes()));
    const b = Math.round(this.usagePending);
    if (b < 1e5 || !this.roomId) return; // under 100 KB: not worth a write
    this.socket.emit('sfu:usage', { b }, (r) => {
      // 'took': what the server counted (it has a ceiling per report); the rest waits for the next.
      if (r?.ok) this.usagePending = Math.max(0, this.usagePending - (typeof r.took === 'number' ? r.took : b));
      if (r?.sfuBrake) this.setBrake(r.sfuBrake);
    });
  }

  // ---------- call report ----------
  // One snapshot of every media connection for the owner's panel: P2P links per friend, the SFU pull
  // and push connections, plus the call's mode and size. Numbers only (see statsSummary).
  async callReport() {
    const label = new Map();
    const mark = (stream, what, uid) => stream?.getTracks?.().forEach((t) => label.set(t.id, { what, uid }));
    mark(this.mic, 'mic'); mark(this.cam, 'cam'); mark(this.screen, 'live'); mark(this.screen?.source, 'live');
    const conns = [];
    for (const p of this.peers.values()) {
      for (const [id, st] of p.streams) for (const t of st.getTracks()) label.set(t.id, { what: this.screenIds.has(id) ? 'live' : t.kind === 'audio' ? 'mic' : 'cam', uid: p.userId });
      conns.push({ via: 'p2p', uid: p.userId, pc: p.pc });
    }
    for (const e of this.sfuPeers.values()) { if (e.mic?.track) label.set(e.mic.track.id, { what: 'mic', uid: e.userId }); mark(e.cam?.stream, 'cam', e.userId); }
    for (const v of this.vozes.values()) { if (v.track) label.set(v.track.id, { what: 'mic', uid: v.userId }); conns.push({ via: 'voz', uid: v.userId, pc: v.pc }); }
    for (const x of this.sfuStreams.values()) mark(x.stream, 'live', x.userId);
    if (this.sfu?.pc) conns.push({ via: 'sfu-pull', pc: this.sfu.pc });
    if (this.sfuPub?.pc) conns.push({ via: 'sfu-push', pc: this.sfuPub.pc });
    const list = conns.slice(0, 12);
    const a = await Promise.all(list.map((c) => c.pc.getStats().catch(() => null)));
    await new Promise((r) => setTimeout(r, 1000));
    const b = await Promise.all(list.map((c) => c.pc.getStats().catch(() => null)));
    const room = this.roomId ? this.#roomNow() : [];
    return clean({
      v: 1, mode: this.mode, phase: this.sfuPhase, n: room.length, relay: !!this.relay, sfu: !!this.sfuAvailable, brake: this.sfuBrake,
      sfuFail: this.sfuFailReason, sfuFailErr: this.sfuFailErr, muted: !!this.muted, mic: !!this.mic, cam: !!this.cam,
      live: this.screen ? clean({ audio: this.screenAudioMode, codec: this.screenCodec, auto: !!this.liveAuto, rung: this.liveAuto ? LIVE_LADDER[this.liveRung] : this.screenPreset?.key, viewers: this.screenAudience || 0 }) : undefined,
      watching: this.watchSet.size, denoiser: this.denoiserKind, micLeve: this.micLeve || undefined,
      // the voice's path per friend and the direct voice's reserves this session (plan voz-direta.md)
      vozVia: this.sfuPeers.size ? Object.fromEntries([...this.sfuPeers.values()].map((e) => [String(e.userId).slice(0, 40), e.active || 'p2p'])) : undefined,
      voz: this.vozes.size || this.vozStats.reservas || this.vozStats.restarts ? { ok: this.#vozLigada(), links: this.vozes.size, ...this.vozStats } : undefined,
      // what each friend announces (d = direct voice, s = SFU session, c = capable, r = has me on
      // reserve): a friend with no voice link and no 'd' is an old app or one that joined with the key off
      vozFlags: this.mode === 'sfu' ? Object.fromEntries(room.filter((x) => x.socketId !== this.socket.id).map((x) => [String(x.userId).slice(0, 40), (x.rtc?.d ? 'd' : '') + (x.rtc?.sfu ? 's' : '') + (x.rtc?.cap ? 'c' : '') + (this.#reserva(x) ? 'r' : '')])) : undefined,
      heard: this.#heardLevels(),
      leak: this.#leakLevels(),
      voiceBuf: this.voiceBuf?.size ? Object.fromEntries([...this.voiceBuf].map(([k, v]) => [String(k).slice(0, 40), v])) : undefined,
      peers: list.map((c, i) => statsSummary(c, a[i], b[i], label)),
      pcAudio: (this.pcAudioConns = list.map((c) => c.pc), this.#pcAudio(a, b)),
    });
  }

  // Does my voice leave this PC whole? (13/10: WDOBLIZ arrived 25-30% concealed with ~0 packets lost:
  // a PC too busy with the game could be the cause.) Three readings, each since the previous report:
  //   mic: frames the device delivered vs. the ones it dropped (Chromium's MediaStreamTrack stats);
  //   out: seconds of my voice handed to WebRTC per second of clock (media-source; 1.0 = whole);
  //   ctx: underruns of the voice-processing engine (AudioContext.playoutStats, where it exists).
  // A stable name per RTCPeerConnection object for #pcAudio (a rebuilt link is a new object).
  #pcKey(pc) {
    if (!pc) return null;
    const m = (this.pcKeys ||= new WeakMap());
    if (!m.has(pc)) m.set(pc, 'pc' + (this.pcKeyN = (this.pcKeyN || 0) + 1));
    return m.get(pc);
  }
  #pcAudio(a, b) {
    const out = {};
    const prev = (this.pcAudioPrev ||= {}), now = performance.now();
    const raw = this.mic?.rawTrack, ts = raw?.stats;
    if (ts && typeof ts.totalFrames === 'number') {
      const p = prev.mic, tot = ts.totalFrames - (p?.tot || 0), del = ts.deliveredFrames - (p?.del || 0);
      out.mic = { dropPct: tot > 0 ? Math.round(((tot - del) * 1000) / tot) / 10 : 0, latMs: typeof ts.latency === 'number' ? Math.round(ts.latency) : undefined };
      prev.mic = { tot: ts.totalFrames, del: ts.deliveredFrames };
    }
    // media-source of the processed mic track. Each connection that sends it (one per friend on the
    // direct voice, the SFU) counts from when it was opened, so "since" only compares the SAME one:
    // the oldest (largest count) is kept by its connection + stats id; a rebuilt link starts over.
    const id = this.mic?.getAudioTracks?.()[0]?.id;
    let dur = null, d1 = null, key = null;
    b.forEach((st, i) => st?.forEach((s) => {
      if (s.type !== 'media-source' || s.kind !== 'audio' || s.trackIdentifier !== id || typeof s.totalSamplesDuration !== 'number') return;
      const sa = a[i]?.get?.(s.id);
      const r = sa && typeof sa.totalSamplesDuration === 'number' && s.timestamp > sa.timestamp ? (s.totalSamplesDuration - sa.totalSamplesDuration) / ((s.timestamp - sa.timestamp) / 1000) : null;
      const k = (this.#pcKey(this.pcAudioConns?.[i]) || i) + ':' + s.id;
      if (dur == null || s.totalSamplesDuration > dur) { dur = s.totalSamplesDuration; d1 = r; key = k; }
    }));
    if (dur != null) {
      const p = prev.out;
      const since = p && p.key === key && dur >= p.dur && now > p.t ? (dur - p.dur) / ((now - p.t) / 1000) : null;
      out.out = { r1s: d1 != null ? Math.round(d1 * 100) / 100 : undefined, since: since != null ? Math.round(since * 100) / 100 : undefined, sinceS: p ? Math.round((now - p.t) / 1000) : undefined };
      prev.out = { dur, t: now, key };
    }
    const ps = this.procCtx?.playoutStats;
    if (ps && typeof ps.underrunDuration === 'number') {
      const p = prev.ctx, und = ps.underrunDuration - (p?.und || 0), n = ps.underrunEvents - (p?.n || 0), totd = ps.totalDuration - (p?.tot || 0);
      out.ctx = { underrunMs: Math.round(und * 1000), events: n, ofS: Math.round(totd) };
      prev.ctx = { und: ps.underrunDuration, n: ps.underrunEvents, tot: ps.totalDuration };
    }
    return Object.keys(out).length ? out : undefined;
  }

  // Per friend: how loud their voice plays here while they talk (meter average, dBFS), plus mine.
  #heardLevels() {
    const out = {};
    for (const [key, m] of this.meters) {
      if (m.talkDb == null) continue;
      const uid = key === 'me' ? 'me' : this.#roomNow().find((p) => p.socketId === key)?.userId || key;
      out[String(uid).slice(0, 40)] = Math.round(m.talkDb * 10) / 10;
    }
    return Object.keys(out).length ? out : undefined;
  }

  // Per voice (and mine): sound that isn't speech reaching here, its level and share of the call time.
  #leakLevels() {
    const out = {};
    for (const [key, m] of this.meters) {
      if (!m.ticks || !m.leakTicks) continue;
      const uid = key === 'me' ? 'me' : this.#roomNow().find((p) => p.socketId === key)?.userId || key;
      out[String(uid).slice(0, 40)] = { db: Math.round(m.leakDb * 10) / 10, pct: Math.round((m.leakTicks * 1000) / m.ticks) / 10 };
    }
    return Object.keys(out).length ? out : undefined;
  }

  // The voice's real round trip (ms): the worst selected ICE pair among the paths that play a voice
  // (direct links, or our SFU pull), and whether one goes through a relay. null = nothing measured.
  async voiceRtt() {
    let rtt = null, relay = false;
    const pcs = new Set(this.audioPaths().map((x) => x.pc).filter(Boolean));
    for (const pc of pcs) {
      const st = await pc.getStats().catch(() => null);
      if (!st) continue;
      const by = new Map(); st.forEach((s) => by.set(s.id, s));
      let pair = null;
      st.forEach((s) => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = by.get(s.selectedCandidatePairId) || pair; });
      if (!pair || typeof pair.currentRoundTripTime !== 'number') continue;
      const ms = Math.round(pair.currentRoundTripTime * 1000);
      if (rtt == null || ms > rtt) rtt = ms;
      if (by.get(pair.localCandidateId)?.candidateType === 'relay' || by.get(pair.remoteCandidateId)?.candidateType === 'relay') relay = true;
    }
    return rtt == null ? null : { rtt, relay };
  }

  // Extra jitter buffer (ms) for a friend's voice, on whichever path plays it now. A friend on a shaky
  // Wi-Fi sends packets late or in bursts: a deeper buffer here turns those gaps into a little delay
  // instead of cut syllables. 0 = Chromium's own adaptive default. Called every few seconds by app.js
  // (also re-applies it after the voice moves between the SFU and a direct link).
  setVoiceBuffer(userId, ms) {
    (this.voiceBuf ||= new Map());
    if (ms > 0) this.voiceBuf.set(userId, ms); else this.voiceBuf.delete(userId);
    for (const x of this.audioPaths()) {
      if (x.userId !== userId || !x.pc || !x.track) continue;
      const r = x.pc.getReceivers().find((rc) => rc.track === x.track);
      if (r && 'jitterBufferTarget' in r && r.jitterBufferTarget !== (ms > 0 ? ms : null)) { try { r.jitterBufferTarget = ms > 0 ? ms : null; } catch {} }
    }
  }

  // Inbound audio packet counters per friend on whichever path plays them (app.js "unheard" check).
  async audioIn() {
    const out = [];
    for (const x of this.audioPaths()) {
      if (!x.pc || !x.track) { out.push({ userId: x.userId, via: x.via, packets: null }); continue; }
      let n = null, conceal = 0, total = 0, lost = null;
      const st = await x.pc.getStats(x.track).catch(() => null), by = new Map();
      st?.forEach((s) => by.set(s.id, s));
      // The route this voice takes: through a relay (TURN) or direct. The track's stats carry its
      // transport and selected pair; undefined when the browser leaves them out.
      let relay;
      st?.forEach((s) => {
        if (s.type !== 'transport' || !s.selectedCandidatePairId) return;
        const pair = by.get(s.selectedCandidatePairId);
        if (pair) relay = by.get(pair.localCandidateId)?.candidateType === 'relay' || by.get(pair.remoteCandidateId)?.candidateType === 'relay';
      });
      st?.forEach((s) => {
        if (s.type !== 'inbound-rtp' || s.kind !== 'audio') return;
        n = Math.max(n ?? 0, s.packetsReceived || 0);
        lost = Math.max(lost ?? 0, s.packetsLost || 0);
        // Samples the decoder had to invent (lost/late packets), minus the ones in silence: the
        // robotic sound. app.js turns it into a rate over a window ("voice-bad" report).
        conceal += Math.max(0, (s.concealedSamples || 0) - (s.silentConcealedSamples || 0));
        total += s.totalSamplesReceived || 0;
      });
      out.push({ userId: x.userId, via: x.via, packets: n, lost, state: x.pc.connectionState, conceal, total, relay });
    }
    return out;
  }

  // My voice's upload, per path that carries it (each direct link, the SFU): packets sent and the
  // ones the other end says it lost (RTCP, cumulative). app.js turns it into "your internet is
  // losing packets" for the person whose Wi-Fi is the problem.
  async micUplink() {
    const senders = [];
    for (const [sid, p] of this.peers) for (const [s, k] of p.senderStreams) if (k === 'mic' && s.track) senders.push(['p2p:' + sid, s]);
    const sm = this.sfuMine?.mic?.sender; // published through sfuPub (this.sfu only pulls)
    if (sm?.track) senders.push(['sfu', sm]);
    const out = [];
    for (const [key, s] of senders) {
      let sent = 0, lost = 0;
      (await s.getStats().catch(() => null))?.forEach((r) => {
        if (r.type === 'outbound-rtp' && r.kind === 'audio') sent += r.packetsSent || 0;
        if (r.type === 'remote-inbound-rtp' && r.kind === 'audio') lost += Math.max(0, r.packetsLost || 0);
      });
      out.push({ key, sent, lost });
    }
    return out;
  }

  // What each friend's voice comes through right now (tests; later the call report).
  audioPaths() {
    const out = [];
    for (const x of this.#roomNow()) {
      if (x.socketId === this.socket.id) continue;
      const e = this.sfuPeers.get(x.userId);
      if (e?.active === 'sfu') { out.push({ socketId: x.socketId, userId: x.userId, via: 'sfu', pc: this.sfu?.pc || null, track: e.mic?.track || null }); continue; }
      if (e?.active === 'voz') { const v = this.vozes.get(x.userId); out.push({ socketId: x.socketId, userId: x.userId, via: 'voz', pc: v?.pc || null, track: v?.track || null }); continue; }
      const p = this.#peerOf(x.userId) || this.peers.get(x.socketId);
      out.push({ socketId: x.socketId, userId: x.userId, via: p ? 'p2p' : null, pc: p?.pc || null, track: (p?.meterStream && p.streams.get(p.meterStream)?.getAudioTracks()[0]) || null });
    }
    return out;
  }

  // ---------- speaking detection ----------
  #meter(key, stream) {
    this.#unmeter(key);
    try {
      this.ctx ||= new AudioContext();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      // ~85 ms window at 48 kHz: covers the whole 90 ms tick. 512 (~10 ms) sampled a sliver of each
      // tick, so the ring missed syllables and flickered while someone talked.
      analyser.fftSize = 4096;
      src.connect(analyser);
      // Float samples: the 8-bit byte data bottomed out around -42 dBFS, so a quiet voice read as silence.
      this.meters.set(key, { src, analyser, buf: new Float32Array(analyser.fftSize), hold: 0 });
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
        m.analyser.getFloatTimeDomainData(m.buf);
        let sum = 0;
        for (let i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
        const rms = Math.sqrt(sum / m.buf.length);
        const silenced = key === 'me' ? !this.#micOpen() : false;
        // ~-32 dBFS: lights on normal speech, not just shouting.
        if (rms > 0.025 && !silenced) m.hold = 4; else if (m.hold > 0) m.hold--;
        // How loud this voice plays here while talking (the call report's "Voz que chega"; inbound
        // getStats has no audio energy for voices played through Web Audio: it read -100 dB).
        // Sound that isn't speech: between LEAK_MIN and the ring's threshold, not silenced. 1.5 s of it
        // marks the key as leaking; 1 s without it clears it. Counted for the call report too.
        const leakNow = !silenced && rms > LEAK_MIN && rms <= 0.025 && m.hold === 0;
        m.ticks = (m.ticks || 0) + 1;
        if (leakNow) {
          m.leakTicks = (m.leakTicks || 0) + 1; m.leakRun = (m.leakRun || 0) + 90; m.leakOff = 0;
          m.leakDb = m.leakDb == null ? 20 * Math.log10(rms) : m.leakDb + (20 * Math.log10(rms) - m.leakDb) * 0.05;
        } else { m.leakOff = (m.leakOff || 0) + 90; if (m.leakOff >= 1000) m.leakRun = 0; }
        const leaking = m.leakRun >= 1500;
        if (leaking !== this.leaking.has(key)) { leaking ? this.leaking.add(key) : this.leaking.delete(key); changed = true; }
        // Above -50 dBFS (the gate sends exact silence between words): low enough to show a quiet voice.
        if (rms > 0.003 && !silenced) m.talkDb = m.talkDb == null ? 20 * Math.log10(rms) : m.talkDb + (20 * Math.log10(rms) - m.talkDb) * 0.05;
        const now = m.hold > 0;
        if (now !== this.speaking.has(key)) { now ? this.speaking.add(key) : this.speaking.delete(key); changed = true; }
      }
      if (changed) this.#emit('speaking');
      this.#checkMicDead();
    }, 90);
  }

  // "Mic dead": the device hears a voice but what we send never lights the ring (the processed
  // chain went silent; seen once on the first call after updating to 0.2.31, leaving and joining
  // fixed it). Within a 30 s window: >= 4 s of raw voice (louder than -26 dBFS) with the mic open
  // and not one lit tick -> 'micdead', once per call. The raw meter only exists when a processing
  // chain sits between the device and the call.
  #meterRaw() {
    this.#unmeterRaw();
    this.micDead = null; // a new mic starts a fresh window
    const raw = this.mic?.rawTrack;
    // Chromium's fake device (tests) is a beep the denoiser removes: it would always look "dead".
    if (!raw || this.mic.getAudioTracks()[0] === raw || /^Fake /.test(this.micLabel || '')) return;
    try {
      this.ctx ||= new AudioContext();
      const src = this.ctx.createMediaStreamSource(new MediaStream([raw]));
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 4096;
      src.connect(analyser);
      this.rawMeter = { src, analyser, buf: new Uint8Array(analyser.fftSize) };
    } catch {}
  }
  #unmeterRaw() {
    try { this.rawMeter?.src.disconnect(); } catch {}
    this.rawMeter = null;
  }
  #checkMicDead() {
    const m = this.rawMeter;
    if (!m || this.micDeadSent === this.callGen) return;
    const now = Date.now();
    if (!this.micDead || now - this.micDead.start > 30000) this.micDead = { start: now, voiceMs: 0, lit: false };
    const w = this.micDead;
    if (this.speaking.has('me')) { w.lit = true; return; }
    if (w.lit || !this.#micOpen()) return;
    m.analyser.getByteTimeDomainData(m.buf);
    let sum = 0;
    for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / m.buf.length);
    if (rms > 0.05) w.voiceMs += 90;
    if (w.voiceMs >= 4000) {
      this.micDeadSent = this.callGen;
      this.#emit('micdead', { rawDb: Math.round(20 * Math.log10(rms)), denoiser: this.denoiserKind, ctx: this.procCtx?.state, gate: this.settings.gate ? this.settings.gateDb : 'off', vad: !!this.vadGate });
    }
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
