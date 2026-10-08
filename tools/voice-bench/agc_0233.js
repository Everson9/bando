// The AGC AudioWorklet of the 0.2.33 work (background cut, gain up to +36 dB). Never shipped: on 08/10
// the app went back to the browser AGC + RNNoise (better voice in real calls). Kept for voice-bench only.
// Mic level control that replaces the browser AGC on the AI-denoiser path.
// The browser AGC raises gain in the pauses (a fan got ~11 dB louder, tools/voice-bench run 37694639134).
// This one only learns from blocks that look like speech (well above the tracked noise floor), holds
// its gain in the pauses and never lifts the leftover hiss above NOISE_CEIL_DB.
// A fixed compressor (0.2.27) gave only ~+8.6 dB: normal speech on a quiet mic stayed around -35 dBFS,
// friends had to shout to be heard and to light the speaking ring.
const TARGET_DB = -23;  // block-level speech we aim for (~-20 dBFS RMS out, peaks keep headroom under the -3 dB limiter)
// 24 wasn't enough: real mics measured at -48..-60 dBFS of raw speech (call reports, 08/10: Chromium's AGC
// used to raise the Windows mic volume itself; with it off, mics stay as low as Windows has them) still came
// out quiet. The noise ceiling below keeps a high gain from lifting the hiss.
const MAX_GAIN_DB = 36;
const MIN_GAIN_DB = -6;
const UP_DB_S = 6;      // slow up: no pumping on a single loud word
const DOWN_DB_S = 30;   // fast down: a shout gets tamed quickly (the limiter catches the first peaks)
const SPEECH_OVER_FLOOR_DB = 10;
const SPEECH_MIN_DB = -65;
// The AGC never lifts leftover noise in the pauses above this, so it stays under the noise gate
// (default -50 open / -56 close) instead of opening it between words. A noisy mic gets less lift, by
// design. A floor above -56 dBFS is already over the gate before any gain: the AGC still cuts at most
// MIN_GAIN_DB there (cutting more would bury the speech with it).
const NOISE_CEIL_DB = -62;
const CHUNK_BLOCKS = 37; // ~100 ms of 128-sample blocks at 48 kHz
// Background voices (a video on the phone, a TV, someone across the room) are speech to the denoiser
// and to the floor tracker: with up to +24 dB of gain they came through loud while the person was
// quiet. The person's own voice is the reference: the 70th percentile of the loudest block of each
// ~100 ms chunk that had speech, over the last ~60 s of TIME (a ring of 600 chunks, silent ones left
// empty), recomputed once a second, and only once there are 3 s of speech. A burst of shouting or
// laughing is too small a share to move it (the 90th percentile did: normal talk then counted as
// background). Blocks more than NEAR_DB under it are not the person: they don't teach the AGC and get
// pulled down BG_CUT_DB (not muted, so it never sounds chopped), with a hold for word tails. The audio
// goes out LOOKAHEAD samples late, so the cut is already open when a word starts (a soft first
// consonant isn't clipped while the gate waits for the vowel).
const REF_CHUNKS = 600, REF_MIN = 30, REF_PCT = 0.7, REF_EVERY = 10;
const NEAR_DB = 20, BG_CUT_DB = 14, BG_HOLD_S = 0.25, BG_RELEASE_S = 0.15;
const LOOKAHEAD = 512; // ~10.7 ms at 48 kHz

class AgcProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    // The pause hiss must also stay under a gate set more sensitive than the default (slider down to
    // -70): 6 dB under its close level, never above NOISE_CEIL_DB.
    const gateDb = options?.processorOptions?.gateDb;
    this.ceilDb = typeof gateDb === 'number' ? Math.min(NOISE_CEIL_DB, gateDb - 12) : NOISE_CEIL_DB;
    this.dead = false;
    this.gainDb = 6;       // modest start; settles within a couple of seconds of speech
    this.levelDb = null;   // smoothed speech level (input side)
    this.floorDb = -70;    // tracked noise floor (until the first chunks are in)
    this.mins = new Array(30).fill(-70); this.minAt = 0;
    this.chunkMin = Infinity; this.chunkN = 0;
    this.g = 10 ** (this.gainDb / 20);
    this.blocks = 0; this.speechBlocks = 0;
    this.refRing = new Float32Array(REF_CHUNKS).fill(NaN); this.refAt = 0; this.refTick = 0; this.chunkSpeechMax = -Infinity;
    this.refScratch = new Float32Array(REF_CHUNKS); // preallocated: nothing allocated on the audio thread
    this.dly = new Float32Array(LOOKAHEAD); this.dlyAt = 0;
    this.refDb = null; this.nearHold = 0; this.bg = 1; this.bgCut = 10 ** (-BG_CUT_DB / 20);
    // The call report asks for the numbers (rtc.js micStats): what a "your voice is low" complaint needs.
    // 'destroy' (rtc.js release): stop returning true so the processor can be collected; a chain
    // rebuilt by every gate/device/test change otherwise left one running per rebuild.
    this.port.onmessage = (e) => (e.data === 'destroy' ? (this.dead = true) : this.port.postMessage({
      id: e.data,
      gainDb: Math.round(this.gainDb * 10) / 10,
      speechDb: this.levelDb === null ? null : Math.round(this.levelDb * 10) / 10,
      floorDb: Math.round(this.floorDb * 10) / 10,
      speechPct: this.blocks ? Math.round((this.speechBlocks * 1000) / this.blocks) / 10 : 0,
      voiceRefDb: this.refDb === null ? null : Math.round(this.refDb * 10) / 10,
    }));
  }

  process(inputs, outputs) {
    const inp = inputs[0]?.[0];
    const out = outputs[0]?.[0];
    if (this.dead) return false;
    if (!out) return true;
    // No input for a quantum is normal (the DFN -> RNNoise swap reconnects in two steps): keep running.
    if (!inp) { out.fill(0); return true; }
    let e = 0;
    for (let i = 0; i < inp.length; i++) e += inp[i] * inp[i];
    const db = 10 * Math.log10(e / inp.length + 1e-12);
    const dt = inp.length / sampleRate;
    // Noise floor by minimum statistics: the quietest block of the last ~3 s (30 chunks of ~100 ms).
    // Real speech has short silences between words, so the floor sits on the noise, not on the speech
    // troughs, and a fan turning on is learned within ~3 s. Speech is judged against it.
    if (db < this.chunkMin) this.chunkMin = db;
    const floor = Math.min(this.floorDb, this.chunkMin);
    const speech = db > SPEECH_MIN_DB && db > floor + SPEECH_OVER_FLOOR_DB;
    if (speech && db > this.chunkSpeechMax) this.chunkSpeechMax = db;
    if (++this.chunkN >= CHUNK_BLOCKS) {
      this.mins[this.minAt] = this.chunkMin; this.minAt = (this.minAt + 1) % this.mins.length;
      this.chunkMin = Infinity; this.chunkN = 0;
      this.floorDb = Math.min(...this.mins);
      // Voice reference over time: a chunk without speech leaves its slot empty (silence never pulls
      // the reference down, and old speech still ages out after 60 s).
      this.refRing[this.refAt] = this.chunkSpeechMax > -Infinity ? this.chunkSpeechMax : NaN;
      this.refAt = (this.refAt + 1) % REF_CHUNKS;
      this.chunkSpeechMax = -Infinity;
      if (++this.refTick >= REF_EVERY) {
        this.refTick = 0;
        let k = 0;
        for (let i = 0; i < REF_CHUNKS; i++) { const v = this.refRing[i]; if (v === v) this.refScratch[k++] = v; }
        if (k >= REF_MIN) {
          const v = this.refScratch.subarray(0, k).sort(); // typed-array sort: numeric, in place
          this.refDb = v[Math.min(k - 1, Math.floor(k * REF_PCT))];
        }
      }
    }
    this.blocks++; if (speech) this.speechBlocks++;
    // Near = the person (or no reference yet). Far speech-like blocks: background.
    const near = this.refDb === null || db >= this.refDb - NEAR_DB;
    if (speech && near) this.nearHold = BG_HOLD_S; else this.nearHold = Math.max(0, this.nearHold - dt);
    // Only the person's own voice opens it: the silences between a background voice's syllables used
    // to reopen it every time, so it never closed. Before any reference exists nothing is cut.
    const bgWant = this.nearHold > 0 || this.refDb === null ? 1 : this.bgCut;
    // Ceiling from the noise floor (digital silence counts as -100): applies in pauses too, so a
    // rising floor pulls the gain down.
    const cap = Math.min(MAX_GAIN_DB, this.ceilDb - Math.max(floor, -100));
    let want = null;
    if (speech && near) {
      // ~0.4 s smoothing of the speech level, in dB.
      this.levelDb = this.levelDb === null ? db : this.levelDb + (db - this.levelDb) * Math.min(1, dt / 0.4);
      want = Math.max(MIN_GAIN_DB, Math.min(cap, TARGET_DB - this.levelDb));
    } else if (this.gainDb > cap) want = Math.max(MIN_GAIN_DB, cap);
    if (want !== null) {
      const step = (want > this.gainDb ? UP_DB_S : DOWN_DB_S) * dt;
      this.gainDb = want > this.gainDb ? Math.min(want, this.gainDb + step) : Math.max(want, this.gainDb - step);
    }
    // Background cut: opens at once (a word start is never lost), closes over BG_RELEASE_S.
    const bg0 = this.bg;
    this.bg = bgWant >= bg0 ? bgWant : Math.max(bgWant, bg0 - (1 - this.bgCut) * (dt / BG_RELEASE_S));
    // Ramp the linear gain across the block: no zipper noise.
    const g1 = 10 ** (this.gainDb / 20) * this.bg, g0 = this.g, n = inp.length;
    const dly = this.dly; let at = this.dlyAt;
    for (let i = 0; i < n; i++) {
      const x = dly[at]; dly[at] = inp[i]; if (++at === LOOKAHEAD) at = 0;
      out[i] = x * (g0 + (g1 - g0) * (i + 1) / n);
    }
    this.dlyAt = at;
    this.g = g1;
    return true;
  }
}
registerProcessor('bando-agc', AgcProcessor);
