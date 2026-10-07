# Plan: calls with 3+ people go through the SFU, plus a call report

Status: approved by the owner on 2026-10-07. Implementation has not started.

## Why

In a P2P mesh, everyone uploads N-1 copies of their mic, camera and live. With 4 or 5 people, home upload bandwidth chokes. Lives drop to 1-10 fps, and audio cuts out or turns robotic for part of the call. The fixes from the 06→07/10 night (negotiation, recovery, watchdog) cannot raise that ceiling.

Research done on 07/10, with numbers checked against the official pricing pages:
- Cloudflare Realtime is the only free option that fits. It is already integrated, has a PoP in São Paulo (about +5-20 ms), and gives 1 TB of egress per month. Our estimated usage is ~350 GB with 1 live and ~690 GB with cameras on.
- LiveKit Cloud, Daily, 100ms and Agora would cost about US$30-60/month at our usage.
- Oracle with self-hosted LiveKit was turned down by the owner: getting a machine there is too much hassle.

## Decisions (owner)

1. **2 people (a server call or a 1:1 DM): stays P2P.** The SFU would only add a hop and saves nothing.
2. **3 or more people: everything goes through the SFU**: mic, camera and live. Each PC keeps a single media connection. The switch happens automatically when a 3rd person joins, and the call goes back to P2P when it is down to 2.
3. **SFU failure falls back to P2P on its own.** The call continues as it does today, with a small notice. Nobody is left without a call.
4. **Automatic brake on the free tier.** At 80% of the 1 TB in the month, the live is capped at 720p30 and the panel warns the owner. At 95%, everything goes back to P2P until the month turns. It never goes past the free tier.
5. **Call report.** When someone goes silent, a live freezes or a connection drops, the app saves the connection's technical numbers (getStats: codec, bitrate, loss, jitter, fps, ICE state, limitation reason), with no audio or image. The report goes to the server and appears in the owner's panel. It is kept for **30 days** and then deleted automatically. The privacy policy gets updated.

## Order of delivery

1. **Fix the SFU bug** (viewer receives packets and decodes 0 frames). This has to come first.
   - a. Experiment against the real server, with the SFU switched on **only for test accounts** (a list of usernames in a secret, not for everyone). Read the codec/PT and PLI/keyframe stats.
   - b. Ranked suspects:
     - Codec/payload type mismatch between the push leg and the pull leg (PT 106 vs 125). Fix: `setCodecPreferences` with a single H.264 entry plus rtx on both legs.
     - The keyframe request never reaches the encoder. Fix: an app-level keyframe request (`sfuKey`) that restarts the sender.
     - VP8 not publishing. The full push response needs logging first.
   - c. Done when `test/sfu-live.js EXPECT_SFU=1` passes, with a viewer through the SFU at 720p and frames flowing.
2. **3+ rule in the engine.** One SFU session per person in the room: push mic, camera and live, pull everyone else's. Switch P2P↔SFU at 3 people without the call dropping: open the SFU, wait for media, then close the P2P links. Fall back automatically if anything fails.
3. **Usage brake.** The server knows the month's usage (cron reading with CF_API_TOKEN, or an estimate from bytes reported by the clients until the token exists) and sends `sfu: off | capped | on` in the voice state.
4. **Call report**, stored in a `reports` table in the DO with 30-day TTL, shown in the panel, policy updated.
5. Tests: new `test/sfu-3mais.js` (3-4 people: switch to SFU on join, back to P2P at 2, simulated SFU failure falls back to P2P, brake at 80/95%). The current battery plus the sim-* tests must stay green.

## Out of scope

- LiveKit, Oracle or any other provider.
- Simulcast and multiple qualities per viewer (only 1 quality per live for now).
- Server-side recording of calls or lives.
- Changing the E2E of DMs (P2P media and media through the Cloudflare SFU are DTLS-SRTP; the SFU decrypts in order to forward, as Discord does — the policy already says so).
- Groups larger than ~10 in one call.
- A paid plan or automatic overage (the brake exists precisely so it never happens).

## Risks

- Cloudflare's policy for usage past the free tier on an account without a card is not documented. The brake removes the risk.
- The SFU bug may not be any of the three suspects. If it is not fixed within a reasonable time, stop and take it back to the owner. Do not start rule 2 on a broken SFU.
- The brake depends on the panel's automatic reading. Without the owner's CF_API_TOKEN it relies on the client-side estimate.
