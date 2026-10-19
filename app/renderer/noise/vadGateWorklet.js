// Mic gate keyed by RNNoise's voice probability (owner, 09/10: background leaking through the mic).
// The old gate opened on loudness, so a keyboard, a fan burst or a video playing near the mic went
// through. This one opens only while RNNoise hears a voice AND the block is above the user's
// sensitivity (Configurações › Voz), with soft ramps instead of cutting to dead silence:
// 5 ms to open, 200 ms to fade, 300 ms hold, and a floor (-30 dB) instead of zero, so word endings
// and breaths don't chop. Measured on tools/voice-bench (config cur_vadgate*, 09/10): background
// score (DNSMOS BAK) 3.41 -> 3.65 and overall 2.38 -> 2.45 against the hard gate, speech kept.
// The floor is for the pauses between words: after 1 s closed the gate keeps fading down to -70 dB
// (owner, 19/10: "diminuo e aumento a sensibilidade e continua vazando"). A loud background through
// a -30 dB floor still reached the friends and counted as a leak, whatever the sensitivity said.
// The voice probability comes from the RNNoise worklet in this same AudioContext: rtc.js loads it
// patched to leave the value of each processed frame in globalThis.__bandoVad.
const db2lin = (db) => 10 ** (db / 20);

class VadGate extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const p = o.processorOptions || {};
    this.pOpen = p.pOpen ?? 0.5;
    this.pClose = p.pClose ?? 0.2;
    this.openLin = db2lin(p.openDb ?? -50);
    this.closeLin = db2lin((p.openDb ?? -50) - 6);
    this.floor = db2lin(p.floorDb ?? -30);
    this.deep = db2lin(p.deepDb ?? -70);
    this.deepBlocks = Math.round(((p.deepAfterMs ?? 1000) / 1000) * sampleRate / 128);
    this.closed = 0;
    this.holdBlocks = Math.round(((p.holdMs ?? 300) / 1000) * sampleRate / 128);
    this.aAtt = Math.exp(-1 / (0.005 * sampleRate));
    this.aRel = Math.exp(-1 / (0.2 * sampleRate));
    this.open = false; this.hold = 0; this.g = this.floor;
    this.port.onmessage = (e) => { if (e.data?.openDb != null) { this.openLin = db2lin(e.data.openDb); this.closeLin = db2lin(e.data.openDb - 6); } };
  }
  process(inputs, outputs) {
    const i = inputs[0]?.[0], o = outputs[0]?.[0];
    if (!i || !o) return true;
    let e = 0;
    for (let k = 0; k < i.length; k++) e += i[k] * i[k];
    const rms = Math.sqrt(e / i.length), vad = globalThis.__bandoVad ?? 1;
    const act = this.open ? vad > this.pClose && rms > this.closeLin : vad > this.pOpen && rms > this.openLin;
    if (act) { this.open = true; this.hold = this.holdBlocks; } else if (this.hold > 0) this.hold--; else this.open = false;
    this.closed = this.open ? 0 : this.closed + 1;
    const tgt = this.open ? 1 : this.closed > this.deepBlocks ? this.deep : this.floor;
    let g = this.g;
    for (let k = 0; k < i.length; k++) { const a = tgt > g ? this.aAtt : this.aRel; g = tgt + (g - tgt) * a; o[k] = i[k] * g; }
    this.g = g;
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(o);
    return true;
  }
}
registerProcessor('bando-vad-gate', VadGate);
