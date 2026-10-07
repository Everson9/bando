# voice-bench

Offline benchmark of noise suppression for fan / AC / PC-fan noise in the Bando mic chain.
It runs **only on GitHub Actions** (`.github/workflows/voice-bench.yml`, manual trigger). Quality is scored in
4 parallel shards; CPU timing runs in its own job (one machine, one process at a time); a final job merges them:

```
gh workflow run voice-bench.yml -R Everson9/bando
gh run download -R Everson9/bando -n voice-bench-results
```

## What it does

1. `prep.py` downloads clean speech and fan/AC noise, builds 6 clips (~10 s, 3 utterances each,
   one male and one female speaker) and mixes each with 6 noises at SNR 0 / 5 / 10 dB.
   All audio is 48 kHz mono float32, speech at -26 dBFS.
2. `run.py` runs every candidate chain:
   - Chrome's getUserMedia processing (WebRTC APM high-pass, AGC2, noise suppression) is
     reproduced with [sonora](https://crates.io/crates/sonora), a Rust port of libwebrtc's APM (`wrtc/`).
   - AudioWorklet stages run in Node (`chain.mjs`) fed 128-sample render quanta, exactly like the
     audio thread. The baseline RNNoise and the noise gate are loaded from Bando's vendored copy in
     `app/renderer/vendor/noise/` (`@sapphi-red/web-noise-suppressor` 0.4.1).
   - Candidates: RNNoise (today), Chrome NS, RNNoise with a soft VAD-keyed gate, Speex,
     GTCRN (same package), DeepFilterNet3 WASM (`deepfilternet3-noise-filter` 1.3.0).
3. `metrics.py` scores each output: SI-SDR improvement, PESQ-WB, STOI, DNSMOS P.835
   (SIG/BAK/OVRL), residual noise in pauses, measured delay, CPU per 10 ms frame and worst
   128-sample block. It flags outputs that are silent or just the input passed through.

Results: `results/results.md`, `results/results.json`, `results/wav/` (3 clips at SNR 5 dB per config).

## Sources and licenses

- Clean speech: VCTK-based "Noisy speech database" (Valentini-Botinhao, 2017), `clean_testset_wav`,
  University of Edinburgh DataShare, https://datashare.ed.ac.uk/handle/10283/2791 — **CC BY 4.0**.
  (Used because it is 48 kHz studio speech; no CC0 corpus of that quality was available.)
- Noise, all **CC0** from Freesound (HQ previews, fetched at run time):
  - 555790 "PC fan noise" by savvytoo — https://freesound.org/s/555790/
  - 868380 "Macbook Fans" by cb9382 — https://freesound.org/s/868380/
  - 529339 "My room, and its noisy fan" by zawmbbeh — https://freesound.org/s/529339/
  - 732459 "Fan noise" by Yanqooba — https://freesound.org/s/732459/
  - 625419 "Household Air Conditioner Window Mounted 02" by abhisheky948 — https://freesound.org/s/625419/
  - 648721 "Air Conditioner.wav" by itinerantmonk108 — https://freesound.org/s/648721/
- DNSMOS via `speechmos` (Microsoft DNS Challenge models, MIT). PESQ via `pesq` (ITU-T P.862 reference
  code; check its license before any commercial use — here it is only a measurement tool).
- DeepFilterNet3 weights and WASM are fetched from the `deepfilternet3-noise-filter` CDN
  (DeepFilterNet is MIT / Apache-2.0).

## Caveats

- Mixes are synthetic (speech + recorded noise added digitally), not a real mic in a room.
- The Chrome AGC model is AGC2 adaptive digital; real Chrome on Windows also moves the analog
  mic volume. Treat the "current" rows as an approximation of today's chain.
- CPU numbers are from the runner CPU in Node 20; compare candidates with each other, not as
  absolute numbers for a user's PC.
