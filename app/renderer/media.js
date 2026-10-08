// What the app does to a picture or a sound before it goes up, so the bucket stores less:
//  - pictures become WebP, resized to what they are used for (animated ones go untouched);
//  - soundboard sounds become a <= 10 s Opus clip (64 kbps mono, in Ogg), cut where the user chose.
// The original file never leaves the PC when a converted one exists.

export const SOUND_MAX = 10; // seconds a soundboard sound may last
export const IMAGE_SIZES = { attachment: 1920, avatar: 256, icon: 256, emote: 128, sticker: 320 };
const WEBP_QUALITY = 0.82;

// ---------- pictures ----------
const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

// GIF (any), animated WebP (VP8X animation flag) and APNG (acTL chunk before the first IDAT).
export async function isAnimated(file) {
  const type = (file.type || '').toLowerCase();
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (type === 'image/gif' || ascii(head, 0, 4) === 'GIF8') return true;
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WEBP') return ascii(head, 12, 4) === 'VP8X' && !!(head[20] & 0x02);
  if (head[0] === 0x89 && ascii(head, 1, 3) === 'PNG') {
    let off = 8;
    for (let i = 0; i < 200 && off + 8 <= file.size; i++) {
      const h = new Uint8Array(await file.slice(off, off + 8).arrayBuffer());
      const len = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0, kind = ascii(h, 4, 4);
      if (kind === 'acTL') return true;
      if (kind === 'IDAT' || kind === 'IEND') return false;
      off += 12 + len;
    }
  }
  return false;
}

// Still picture -> WebP at most `max` px on the long side, or a `square` crop from the center.
// Returns the original when it can't be converted, is animated, or WebP wouldn't be smaller and
// nothing had to be resized. EXIF orientation is applied (the WebP carries no EXIF).
export async function toWebp(file, { square = 0, max = IMAGE_SIZES.attachment, quality = WEBP_QUALITY } = {}) {
  if (!/^image\/(png|jpe?g|webp|bmp)$/i.test(file.type || '')) return file;
  if (file.size > 40 * 1024 * 1024) return file; // too big to decode safely; the server limit applies
  if (await isAnimated(file)) return file;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return file; }
  const sw = bmp.width, sh = bmp.height;
  let sx = 0, sy = 0, cw = sw, ch = sh, w, h;
  if (square) {
    const side = Math.min(sw, sh);
    sx = Math.round((sw - side) / 2); sy = Math.round((sh - side) / 2); cw = ch = side;
    w = h = Math.min(square, side);
  } else {
    const k = Math.min(1, max / Math.max(sw, sh));
    w = Math.max(1, Math.round(sw * k)); h = Math.max(1, Math.round(sh * k));
  }
  let blob;
  try {
    if (typeof OffscreenCanvas === 'function') {
      const c = new OffscreenCanvas(w, h);
      c.getContext('2d').drawImage(bmp, sx, sy, cw, ch, 0, 0, w, h);
      blob = await c.convertToBlob({ type: 'image/webp', quality });
    } else {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, sx, sy, cw, ch, 0, 0, w, h);
      blob = await new Promise((r) => c.toBlob(r, 'image/webp', quality));
    }
  } catch { blob = null; } finally { bmp.close?.(); }
  if (!blob || blob.type !== 'image/webp') return file;
  const resized = w !== sw || h !== sh || cw !== sw || ch !== sh;
  if (!resized && blob.size >= file.size) return file;
  const name = (file.name || 'imagem').replace(/\.[^.]+$/, '') + '.webp';
  return new File([blob], name, { type: 'image/webp' });
}

// ---------- sounds ----------
// Min/max of each of `cols` columns (channels mixed), for drawing the waveform.
export function peaks(buffer, cols) {
  const out = new Float32Array(cols * 2);
  const chans = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
  const n = buffer.length, per = n / cols;
  for (let c = 0; c < cols; c++) {
    const a = Math.floor(c * per), b = Math.min(n, Math.max(a + 1, Math.floor((c + 1) * per)));
    // Long files: sampling every few samples is plenty for a picture.
    const step = Math.max(1, Math.floor((b - a) / 2000));
    let lo = 0, hi = 0;
    for (let i = a; i < b; i += step) {
      let v = 0;
      for (const d of chans) v += d[i];
      v /= chans.length;
      if (v < lo) lo = v; else if (v > hi) hi = v;
    }
    out[c * 2] = lo; out[c * 2 + 1] = hi;
  }
  return out;
}

// The chosen piece as 48 kHz mono samples, with a few ms of fade at both cuts (no click).
async function renderClip(buffer, start, len) {
  const rate = 48000, frames = Math.max(1, Math.round(len * rate));
  const ctx = new OfflineAudioContext(1, frames, rate);
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buffer;
  const fadeIn = start > 0.01 ? 0.005 : 0, fadeOut = start + len < buffer.duration - 0.01 ? 0.03 : 0.005;
  g.gain.setValueAtTime(fadeIn ? 0 : 1, 0);
  if (fadeIn) g.gain.linearRampToValueAtTime(1, fadeIn);
  g.gain.setValueAtTime(1, Math.max(fadeIn, len - fadeOut));
  g.gain.linearRampToValueAtTime(0, len);
  src.connect(g).connect(ctx.destination);
  src.start(0, start, len);
  return (await ctx.startRendering()).getChannelData(0);
}

// ---- Ogg container (RFC 3533 + RFC 7845), so the file says its own exact duration ----
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; }
  return t;
})();
function oggPage(packets, { granule, serial, seq, flags }) {
  const lacing = [];
  for (const p of packets) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
  const size = 27 + lacing.length + packets.reduce((s, p) => s + p.length, 0);
  const page = new Uint8Array(size), v = new DataView(page.buffer);
  page.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
  page[5] = flags;
  v.setUint32(6, granule % 0x100000000, true); v.setUint32(10, Math.floor(granule / 0x100000000), true);
  v.setUint32(14, serial, true); v.setUint32(18, seq, true);
  page[26] = lacing.length;
  page.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const p of packets) { page.set(p, at); at += p.length; }
  let crc = 0;
  for (let i = 0; i < size; i++) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ page[i]) & 0xff]) >>> 0;
  v.setUint32(22, crc, true);
  return page;
}
export function oggOpus(packets, { preSkip, samples, packetSamples = 960 }) {
  const serial = (Math.random() * 0xffffffff) >>> 0;
  const head = new Uint8Array(19), hv = new DataView(head.buffer);
  head.set([...'OpusHead'].map((c) => c.charCodeAt(0)), 0);
  head[8] = 1; head[9] = 1; hv.setUint16(10, preSkip, true); hv.setUint32(12, 48000, true); // v1, mono
  const vendor = new TextEncoder().encode('Bando');
  const tags = new Uint8Array(8 + 4 + vendor.length + 4), tv = new DataView(tags.buffer);
  tags.set([...'OpusTags'].map((c) => c.charCodeAt(0)), 0);
  tv.setUint32(8, vendor.length, true); tags.set(vendor, 12);
  const pages = [oggPage([head], { granule: 0, serial, seq: 0, flags: 2 }), oggPage([tags], { granule: 0, serial, seq: 1, flags: 0 })];
  const end = preSkip + samples;
  let seq = 2, done = 0;
  for (let i = 0; i < packets.length; i += 50) {
    const part = packets.slice(i, i + 50);
    done += part.length * packetSamples;
    const last = i + 50 >= packets.length;
    pages.push(oggPage(part, { granule: last ? end : Math.min(end, done), serial, seq: seq++, flags: last ? 4 : 0 }));
  }
  return new Blob(pages, { type: 'audio/ogg' });
}

// WebCodecs Opus encoder (fast, offline) -> Ogg Opus.
async function encodeOpus(pcm, bitrate) {
  const rate = 48000, packets = [];
  let preSkip = 312, err = null, packetSamples = 960;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && d.byteLength >= 12) {
        const b = new Uint8Array(d.buffer || d, d.byteOffset || 0, d.byteLength);
        if (ascii(b, 0, 8) === 'OpusHead') preSkip = b[10] | (b[11] << 8);
      }
      if (chunk.duration) packetSamples = Math.round((chunk.duration * rate) / 1e6) || 960;
      const p = new Uint8Array(chunk.byteLength); chunk.copyTo(p); packets.push(p);
    },
    error: (e) => { err = e; },
  });
  enc.configure({ codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate, opus: { frameDuration: 20000, complexity: 10 } });
  // Silence after the end so the encoder's delay never eats the last milliseconds; the Ogg end
  // position trims it back off.
  const padded = new Float32Array(pcm.length + 2 * 960);
  padded.set(pcm);
  for (let at = 0; at < padded.length; at += 4800) {
    const part = padded.subarray(at, Math.min(padded.length, at + 4800));
    const data = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((at / rate) * 1e6), data: part.slice() });
    enc.encode(data); data.close();
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
  if (!packets.length) throw new Error('encoder vazio');
  return oggOpus(packets, { preSkip, samples: pcm.length, packetSamples });
}

// Fallback without WebCodecs: MediaRecorder in real time (WebM, browser-written header).
async function recordOpus(pcm, bitrate) {
  const ctx = new AudioContext({ sampleRate: 48000 });
  try {
    const buf = ctx.createBuffer(1, pcm.length, 48000); buf.copyToChannel(pcm, 0);
    const src = ctx.createBufferSource(), dest = ctx.createMediaStreamDestination();
    src.buffer = buf; src.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: bitrate });
    const parts = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.start(); src.start();
    await new Promise((r) => (src.onended = r));
    rec.stop(); await stopped;
    return new Blob(parts, { type: 'audio/webm' });
  } finally { ctx.close().catch(() => {}); }
}

// The piece [start, start + len) of a decoded sound as a small Opus file (<= SOUND_MAX s).
export async function encodeSound(buffer, start = 0, len = SOUND_MAX, { bitrate = 64000 } = {}) {
  start = Math.max(0, Math.min(start, buffer.duration));
  len = Math.max(0.05, Math.min(len, SOUND_MAX, buffer.duration - start));
  const pcm = await renderClip(buffer, start, len);
  const blob = typeof AudioEncoder === 'function' ? await encodeOpus(pcm, bitrate) : await recordOpus(pcm, bitrate);
  return { blob, duration: pcm.length / 48000, ext: blob.type === 'audio/ogg' ? 'ogg' : 'webm' };
}
