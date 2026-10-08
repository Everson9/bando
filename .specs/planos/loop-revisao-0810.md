# Loop 08/10 (afternoon): review + panel + e2e

Owner asked for all 3, in a /loop. Each tick: read this file, do the next open item, mark it with a
1-line result, commit. **Never** deploy the server or publish a version (the owner says "sobe"; the
pending batch is in STATE). Nothing heavy while `Bando.exe` is running (owner gaming / in a call).

## Items

- [x] **A. Review of the big features from 0.2.25-0.2.27** (read-only, subagents, one per area):
  - A1. SFU calls with 3+ people (switching P2P↔SFU, fallback, make-before-break, the hear list);
  - A2. the 1 TB brake (levels, TURN cut, estimates, cron, panel);
  - A3. invisible mode (presence leaks: online lists, typing, calls, DMs);
  - A4. Win10 native live audio (native-audio.js, loopback-capture, device change / wake restart, fallback).
  - Verify each finding against the code. Fix the real ones with a test (unit or light local server).
    Commit per area.
- [x] **B. Panel shows the mic numbers legibly**: micAgc (gain, speech, floor, % speech), the `level`
  of each received audio, a summary for mic-dead / voice-bad. No more raw JSON as the only way to read them.
  Test: render the panel with sample reports (light local server) and check it with a screenshot.
- [ ] **C. Full `test/e2e.js` battery + `test/sfu-3mais.js` (real SFU)**: ONLY with `Bando.exe` closed
  (`tasklist`). If it's open, skip it this tick. Fix whatever fails. sfu-3mais is mandatory before
  publishing (the SFU security changed).

## Results
- **A (done):** 4 reviewers, 9 real findings fixed:
  - SFU: pull only within the same call + a session relayed only by its owner (security; freio-relatorio 70/70); live pull race;
  - brake: CF failure logged + re-decides, future timestamp clamped, warning when the relay is cut;
  - native audio: stop while 'Starting' leaked the capture (47/47).
  - **Kept on purpose:** a stale reading takes the higher number (fail-safe, in the unit test).
  - **For the owner to decide:**
    - invisible inside a voice room shows up for the whole guild (it was the original design);
    - declining a call and adding music show activity.
  - **Unconfirmed:**
    - TURN renewal at 95% may drop relayed calls every 2 h;
    - native start/stop has no timeout on the main thread.
  - **Missing before publishing:** test/sfu-3mais.js (Electron + real SFU).
- **B (done):** "Mic de X" / "Voz que chega" panel with warning tags, checked in an Electron screenshot.
- **Extra (owner's call, 08/10 afternoon):**
  - AGC background cut (phone video -41 -> -63 dBFS) + gain 32 (owner's mic at -50 raw);
  - DFN swaps on scattered spikes;
  - report `heard` (getStats level came back -100);
  - invisible hidden from outsiders (owner said "decide": decided, privacy page updated);
  - call panel shows the voice delay (28 ms) instead of the server ping (500).
  - Review of this diff running.
