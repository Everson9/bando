// AudioWorklet: PCM chunks from the native process-loopback capture (app/native-audio.js, 16-bit
// 48 kHz stereo, ~10 ms each, silence not sent) -> a small ring buffer -> the live's audio track
// (app/renderer/live-audio.js connects this node to a MediaStreamAudioDestinationNode).
//
// Jitter: playback starts once PREBUFFER frames (~40 ms) are queued and re-waits for them after an
// underrun (the capture sends nothing during silence, so every pause is an underrun).
// Clock drift (capture clock vs this context's clock): the smoothed fill level is kept inside a
// band around the prebuffer by playing a 128-frame block from 129 frames (above the band) or 127
// (below it), linearly interpolated: a 0.8% speed change with no click (dropping or repeating a
// raw frame would put a discontinuity, i.e. noise, in every corrected block). A burst far above
// the band (main thread stalled, then caught up) is cut back at once.
const RATE = 48000;
const PREBUFFER = Math.round(RATE * 0.04); // 40 ms
const HIGH = PREBUFFER + Math.round(RATE * 0.03); // smoothed fill above this: play a bit faster
const LOW = Math.round(RATE * 0.015); // below this: a bit slower
const BURST = PREBUFFER + Math.round(RATE * 0.15); // instant fill above this: cut to PREBUFFER
const CAP = RATE; // 1 s ring

class PcmRing extends AudioWorkletProcessor {
  constructor() {
    super();
    this.l = new Float32Array(CAP);
    this.r = new Float32Array(CAP);
    this.read = 0; this.fill = 0;
    this.frac = 0; // fractional read position between this.read and the next frame
    this.playing = false;
    this.avg = PREBUFFER;
    this.stats = { chunks: 0, underruns: 0, faster: 0, slower: 0, cut: 0 };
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
      this.frac = 0;
    }
    this.avg += (this.fill - this.avg) * 0.01;
    let step = this.avg > HIGH ? (n + 1) / n : this.avg < LOW ? (n - 1) / n : 1;
    // Frames this block reads, including the one after the last position (interpolation).
    const need = (s) => Math.floor(this.frac + (n - 1) * s) + 2;
    if (step !== 1 && this.fill < need(step)) step = 1;
    if (this.fill < need(step)) {
      // Underrun: play what is left as is, then silence until the prebuffer is back.
      const take = Math.min(this.fill, n);
      let rd = this.read, i = 0;
      for (; i < take; i++) { L[i] = this.l[rd]; R[i] = this.r[rd]; if (++rd === CAP) rd = 0; }
      for (; i < n; i++) { L[i] = 0; R[i] = 0; }
      this.read = rd; this.fill -= take; this.frac = 0;
      this.playing = false; this.stats.underruns++;
      return true;
    }
    if (step > 1) this.stats.faster++; else if (step < 1) this.stats.slower++;
    const base = this.read, l = this.l, r = this.r;
    for (let i = 0; i < n; i++) {
      const pos = this.frac + i * step;
      const k = Math.floor(pos), t = pos - k;
      let a = base + k; if (a >= CAP) a -= CAP;
      let b = a + 1; if (b === CAP) b = 0;
      L[i] = l[a] + (l[b] - l[a]) * t;
      R[i] = r[a] + (r[b] - r[a]) * t;
    }
    const adv = this.frac + n * step;
    const used = Math.floor(adv);
    this.frac = adv - used;
    this.read = (this.read + used) % CAP;
    this.fill -= used;
    return true;
  }
}

registerProcessor('bando-pcm-ring', PcmRing);
