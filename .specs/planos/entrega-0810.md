# Delivery 08/10 (night): the pending batch out

Owner (~17:20): "you can close my Bando, do everything, you can publish, nobody's in a call". Each
tick: the next open item, a 1-line result, commit.

- [x] 1. Close the owner's Bando by PID (never by name).
- [x] 2. Tests: test/sfu-3mais.js (real SFU, the security changed), test/e2e.js, call-restart, sim-mic,
      sim-mod-mute, invisivel, freio-relatorio, unit tests. Fix what fails.
- [x] 3. Server: `cd web && npx wrangler deploy --var "SFU_TESTERS:zzsfu_*" --var "SFU_ENABLED:1"`
      (new server accepts the old app). Check that the panel and /api/turn answer.
- [x] 3b. **Codex review of everything since v0.2.32** (owner asked, before going up). Fix what is real.
- [x] 4. 0.2.33: bump + tag; build on CI if GitHub Actions has minutes, otherwise Windows locally
      (`npm run instalador`; Mac only via CI). `node scripts/publicar.js` (--only=win if no Mac).
- [x] 5. Check latest.yml + /download; STATE + pendências; clear the corrida.

## Results
- 1: Bando 9488 tree closed by PID.
- 3: server d02b3917 (with the SFU vars) BEFORE the tests: sfu-3mais uses production.
- 2: sfu-3mais 32/32, e2e 34/0, call-restart 12/12, sim-mic 21/21, sim-mod-mute 20/20, smoke-app 9/9, e2e-dm 15/15 (+ freio-relatorio 70/70, invisivel 30/30 earlier).
- 3b: Codex r8, 2 findings fixed (SFU session advertised in the room; native stop 5 s). Server 5ac81016, sfu-3mais 32/32 again.
- 4: Actions without minutes -> Windows built locally, published (win 0.2.33; mac stays 0.2.32).
- 5: latest.yml 0.2.33, /download/win 106880315 bytes, 4 online notified.
