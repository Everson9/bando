// AudioWorklet: PCM chunks from the native process-loopback capture (app/native-audio.js, 16-bit
// 48 kHz stereo, ~10 ms each, silence not sent) -> a small ring buffer -> the live's audio track
// (app/renderer/live-audio.js connects this node to a MediaStreamAudioDestinationNode).
//
// Jitter: playback starts once PREBUFFER frames (~30 ms) are queued and re-waits for them after an
// underrun (the capture sends nothing during silence, so every pause is an underrun).
// Clock drift (capture clock vs this context's clock): the smoothed fill level is kept near the
// prebuffer by dropping or repeating ONE frame per 128-frame block when it leaves a +-band
// (0.8% speed change, inaudible). A burst far above it (main thread stalled, then caught up) is
// cut back at once.
const RATE = 48000;
const PREBUFFER = Math.round(RATE * 0.03); // 30 ms
const HIGH = PREBUFFER + Math.round(RATE * 0.02); // smoothed fill above this: drop 1 frame/block
const LOW = Math.round(RATE * 0.015); // below this: repeat 1 frame/block
const BURST = PREBUFFER + Math.round(RATE * 0.12); // instant fill above this: cut to PREBUFFER
const CAP = RATE; // 1 s ring

class PcmRing extends AudioWorkletProcessor {
  constructor() {
    super();
    this.l = new Float32Array(CAP);
    this.r = new Float32Array(CAP);
    this.read = 0; this.fill = 0;
    this.playing = false;
    this.avg = PREBUFFER;
    this.stats = { chunks: 0, underruns: 0, dropped: 0, repeated: 0, cut: 0 };
    this.src = null;
    this.alive = true;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.port) { this.src = d.port; this.src.onmessage = (m) => this.push(m.data); }
      if (d.stop) this.close();
      if (d.stats) this.port.postMessage({ stats: { ...this.stats, fill: this.fill, avg: Math.round(this.avg) } });
    };
  }

  close() {
    if (!this.alive) return;
    this.alive = false;
    try { this.src?.postMessage('stop'); this.src?.close(); } catch {}
    this.src = null;
  }

  push(u8) {
    if (!this.alive || !u8 || !u8.byteLength) return;
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const frames = u8.byteLength >> 2;
    this.stats.chunks++;
    // Overflow (shouldn't happen: BURST cuts first): keep the newest audio.
    if (this.fill + frames > CAP) { const over = this.fill + frames - CAP; this.read = (this.read + over) % CAP; this.fill -= over; }
    let w = (this.read + this.fill) % CAP;
    for (let i = 0; i < frames; i++) {
      this.l[w] = view.getInt16(i * 4, true) / 32768;
      this.r[w] = view.getInt16(i * 4 + 2, true) / 32768;
      if (++w === CAP) w = 0;
    }
    this.fill += frames;
    if (this.fill > BURST) { const cut = this.fill - PREBUFFER; this.read = (this.read + cut) % CAP; this.fill = PREBUFFER; this.avg = PREBUFFER; this.stats.cut++; }
  }

  process(_inputs, outputs) {
    if (!this.alive) return false;
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    const n = L.length;
    if (!this.playing) {
      if (this.fill < PREBUFFER) { L.fill(0); R.fill(0); return true; }
      this.playing = true;
      this.avg = this.fill;
    }
    this.avg += (this.fill - this.avg) * 0.01;
    // Drift: one frame more or less per block.
    let skip = 0, repeat = false;
    if (this.avg > HIGH && this.fill > n + 1) { skip = 1; this.stats.dropped++; }
    else if (this.avg < LOW && this.fill >= n) { repeat = true; this.stats.repeated++; }
    if (skip) { this.read = (this.read + 1) % CAP; this.fill--; }
    const take = Math.min(n - (repeat ? 1 : 0), this.fill);
    let rd = this.read, i = 0;
    for (; i < take; i++) {
      L[i] = this.l[rd]; R[i] = this.r[rd];
      if (++rd === CAP) rd = 0;
    }
    if (repeat && i > 0) { L[i] = L[i - 1]; R[i] = R[i - 1]; i++; }
    for (; i < n; i++) { L[i] = 0; R[i] = 0; }
    this.read = rd; this.fill -= take;
    if (this.fill === 0 && take < n - (repeat ? 1 : 0)) { this.playing = false; this.stats.underruns++; }
    return true;
  }
}

registerProcessor('bando-pcm-ring', PcmRing);
