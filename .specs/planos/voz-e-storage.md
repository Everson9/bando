# Plan: cleaner voice + less storage (batch after 0.2.26)

Owner's request on 2026-10-08: "voz, corte, desfile", reduce storage use, convert to webp, limit uploads, sound effects at 10 s with a chosen segment. The owner asked the session to decide the details ("vc q sabe").

## Voice
1. **DeepFilterNet3** replaces RNNoise in "Cortar barulho de fundo", with an attenuation limit of 24 dB.
   - Fallback chain: RNNoise, then the browser's NS.
   - Before switching it on, measure the 50–87 ms blocks inside Electron, since those would be audible clicks. If they show up, run it in a separate worker, or keep RNNoise and leave DFN3 as an option.
   - Background: benchmark run 37694639134 (`tools/voice-bench`).
2. **Mic Opus on the SFU at 64 kbps + FEC.** Munge only the mic's m-line in the push session's answer (never the live audio). Measure `bytesSent`.

## Soundboard trim
- When uploading a sound longer than 10 s, a waveform appears with a **10 s window you can drag**, plus Play to preview, then Save.
- Under 10 s it goes through unchanged, but re-encoded.
- **Max 10 s.** The server rejects longer files, using the duration declared by the app plus a size cap.
- The cut and the re-encode happen in the app with WebAudio + MediaRecorder: Opus in WebM at 64 kbps mono, about 80 KB per sound. The original never goes up.

## Less storage
1. **Images → WebP** in the app before sending: largest side 1920 px, quality ~0.82. GIFs and animated images go through unchanged; a static image already small enough is not re-encoded.
   - Avatar 256 px, bando icon 256 px, emote 128 px, sticker 320 px.
2. **Limits:** attachments go from 25 MB to **15 MB**. The daily quota per account stays.
   - Audio: voice messages and others already go out compressed when recorded in the app.
   - Video is only limited, not converted. Converting video in the app is heavy for the friends' PCs.
3. **Old installers:** `scripts/publicar.js` deletes from the bucket any installer that isn't the current version (Windows `.exe`/blockmap and Mac `.dmg`), keeping `latest*.yml`.
4. **Orphans:** the existing admin op `orphans` sweeps files that nothing references; run it in the hourly cron, at most N deletions per run.

## Out of scope
- Deleting old messages or attachments automatically (that's user data, the owner hasn't decided).
- Converting video.
- Moving storage to another provider.
- Shrinking what is already stored (only new uploads get compressed).
