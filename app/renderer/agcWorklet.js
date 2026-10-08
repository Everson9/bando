// Mic level control that replaces the browser AGC on the AI-denoiser path.
// The browser AGC raises gain in the pauses (a fan got ~11 dB louder, tools/voice-bench run 37694639134).
// This one only learns from blocks that look like speech (well above the tracked noise floor) and
// holds its gain in the pauses, so the denoiser's leftover hiss isn't pumped up between words.
// A fixed compressor (0.2.27) gave only ~+8.6 dB: normal speech on a quiet mic stayed around -35 dBFS,
// friends had to shout to be heard and to light the speaking ring.
const TARGET_DB = -23;  // block-level speech we aim for (~-20 dBFS RMS out, peaks keep headroom under the -3 dB limiter)
const MAX_GAIN_DB = 24;
const MIN_GAIN_DB = -6;
const UP_DB_S = 6;      // slow up: no pumping on a single loud word
const DOWN_DB_S = 30;   // fast down: a shout gets tamed quickly (the limiter catches the first peaks)
const SPEECH_OVER_FLOOR_DB = 10;
const SPEECH_MIN_DB = -65;

class AgcProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.gainDb = 6;       // modest start; settles within a couple of seconds of speech
    this.levelDb = null;   // smoothed speech level (input side)
    this.floorDb = -70;    // tracked noise floor
    this.g = 10 ** (this.gainDb / 20);
    this.blocks = 0; this.speechBlocks = 0;
    // The call report asks for the numbers (rtc.js micStats): what a "your voice is low" complaint needs.
    this.port.onmessage = () => this.port.postMessage({
      gainDb: Math.round(this.gainDb * 10) / 10,
      speechDb: this.levelDb === null ? null : Math.round(this.levelDb * 10) / 10,
      floorDb: Math.round(this.floorDb * 10) / 10,
      speechPct: this.blocks ? Math.round((this.speechBlocks * 1000) / this.blocks) / 10 : 0,
    });
  }

  process(inputs, outputs) {
    const inp = inputs[0]?.[0];
    const out = outputs[0]?.[0];
    if (!out) return true;
    if (!inp) { out.fill(0); return true; }
    let e = 0;
    for (let i = 0; i < inp.length; i++) e += inp[i] * inp[i];
    const db = 10 * Math.log10(e / inp.length + 1e-12);
    const dt = inp.length / sampleRate;
    // Noise floor: follows quiet blocks down fast, creeps up slowly (1 dB/s) so speech doesn't drag it.
    this.floorDb = db < this.floorDb ? this.floorDb + (db - this.floorDb) * 0.2 : Math.min(db, this.floorDb + 1 * dt);
    const speech = db > SPEECH_MIN_DB && db > this.floorDb + SPEECH_OVER_FLOOR_DB;
    this.blocks++; if (speech) this.speechBlocks++;
    if (speech) {
      // ~0.4 s smoothing of the speech level, in dB.
      this.levelDb = this.levelDb === null ? db : this.levelDb + (db - this.levelDb) * Math.min(1, dt / 0.4);
      const want = Math.max(MIN_GAIN_DB, Math.min(MAX_GAIN_DB, TARGET_DB - this.levelDb));
      const step = (want > this.gainDb ? UP_DB_S : DOWN_DB_S) * dt;
      this.gainDb = want > this.gainDb ? Math.min(want, this.gainDb + step) : Math.max(want, this.gainDb - step);
    }
    // Ramp the linear gain across the block: no zipper noise.
    const g1 = 10 ** (this.gainDb / 20), g0 = this.g, n = inp.length;
    for (let i = 0; i < n; i++) out[i] = inp[i] * (g0 + (g1 - g0) * (i + 1) / n);
    this.g = g1;
    return true;
  }
}
registerProcessor('bando-agc', AgcProcessor);
