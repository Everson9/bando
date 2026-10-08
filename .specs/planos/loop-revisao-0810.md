# Loop 08/10 (afternoon): review + panel + e2e

Owner asked for all 3, in a /loop. Each tick: read this file, do the next open item, mark it with a
1-line result, commit. **Never** deploy the server or publish a version (the owner says "sobe"; the
pending batch is in STATE). Nothing heavy while `Bando.exe` is running (owner gaming / in a call).

## Items

- [ ] **A. Review of the big features from 0.2.25-0.2.27** (read-only, subagents, one per area):
  - A1. SFU calls with 3+ people (switching P2P↔SFU, fallback, make-before-break, the hear list);
  - A2. the 1 TB brake (levels, TURN cut, estimates, cron, panel);
  - A3. invisible mode (presence leaks: online lists, typing, calls, DMs);
  - A4. Win10 native live audio (native-audio.js, loopback-capture, device change / wake restart, fallback).
  - Verify each finding against the code. Fix the real ones with a test (unit or light local server).
    Commit per area.
- [ ] **B. Panel shows the mic numbers legibly**: micAgc (gain, speech, floor, % speech), the `level`
  of each received audio, a summary for mic-dead / voice-bad. No more raw JSON as the only way to read them.
  Test: render the panel with sample reports (light local server) and check it with a screenshot.
- [ ] **C. Full `test/e2e.js` battery**: ONLY with `Bando.exe` closed (`tasklist`). If it's open,
  skip it this tick. Fix whatever fails.

## Results
