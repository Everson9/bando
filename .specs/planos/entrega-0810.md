# Delivery 08/10 (night): the pending batch out

Owner (~17:20): "you can close my Bando, do everything, you can publish, nobody's in a call". Each
tick: the next open item, a 1-line result, commit.

- [ ] 1. Close the owner's Bando by PID (never by name).
- [ ] 2. Tests: test/sfu-3mais.js (real SFU, the security changed), test/e2e.js, call-restart, sim-mic,
      sim-mod-mute, invisivel, freio-relatorio, unit tests. Fix what fails.
- [ ] 3. Server: `cd web && npx wrangler deploy --var "SFU_TESTERS:zzsfu_*" --var "SFU_ENABLED:1"`
      (new server accepts the old app). Check that the panel and /api/turn answer.
- [ ] 4. 0.2.33: bump + tag; build on CI if GitHub Actions has minutes, otherwise Windows locally
      (`npm run instalador`; Mac only via CI). `node scripts/publicar.js` (--only=win if no Mac).
- [ ] 5. Check latest.yml + /download; STATE + pendências; clear the corrida.

## Results
