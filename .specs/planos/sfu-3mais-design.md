# Design: step 2 of sfu-3mais (calls with 3+ people go through the SFU)

Status: design, 2026-10-07. Implements step 2 of `.specs/planos/sfu-3mais.md`. No code written yet.
Builds on the "Result of step 1": VP8 through the Cloudflare SFU works, hardware H.264 does not.

## 0. What the code does today (facts this design relies on)

- `VoiceEngine` (app/renderer/rtc.js) is a full mesh: one `RTCPeerConnection` per friend in `this.peers`
  (key = socketId), mic/cam/live added per link by `#addStream`, perfect negotiation in `#onSignal`,
  ICE watchdog / `#rebuild`, re-keying on reconnect by `#adopt`, 20 s orphan grace in `#peerLeft`.
- The SFU is used only for the "hybrid live" (`publishScreenToSfu` / `watchSfu`), and that path is
  dead in practice: `P2P_VIEWERS = 99` in app.js, so nobody ever pulls a live from the SFU.
  `publishScreenToSfu` pushes `this.screen`'s video track, which is the GPU canvas pipe with H.264
  preference when `screenCodec === 'H264'`: exactly the case step 1 showed is broken.
- `SfuClient` (app/renderer/sfu.js): one pc per app, queued `push(items)` / `pull(session, names)` /
  `close(mids)`, `onClosed` fires on `connectionState === 'failed'`. The pc uses only
  `stun.cloudflare.com` (no TURN).
- `sfuAvailable` comes from `/api/turn` (`sfu: this.sfuAllowed(user)`): true only for `zzsfu_*` today.
- **The server whitelists voice-state fields.** `voice:state` (worker.js ~1492) copies only
  `muted, deafened, video, screen, watch, via, sfu`; anything else is dropped. `voice:join`
  (~1455) builds the state from scratch with `muted, deafened, serverMuted, video:null, screen:null,
  joined, ver`. `voiceList` spreads `att.voice`, so whatever is stored there is relayed unchanged
  in `voice:update` and in the `peers` of the join ACK. `rtc:signal` relays any `data` unchanged.
- Ordering: on `voice:join` the server does `broadcastVoice` **before** sending `voice:peer-joined`,
  and both go over the same WebSocket, so a client always sees the newcomer's state before the
  peer-joined event.
- Inbound audio liveness is already measured in tests with `inbound-rtp` `totalAudioEnergy` /
  `bytesReceived` (test/sim-mic.js `FROM_BETO`).

## 1. Capability and media info in the participant state

### 1.1 New field `rtc`

Every new client sends one object, in `voice:join` state and in every `voice:state`:

```js
rtc: {
  v: 1,                 // schema version
  cap: true|false,      // "I can do SFU calls right now" (see 1.3)
  fail: true|false,     // cap is off because MY SFU just failed (lets others show the toast)
  s: 'sessionId'|null,  // my Cloudflare session, null when I publish nothing
  mic: 'mic'|null,      // track names I publish in that session
  cam: 'cam-<id8>'|null,
  scr: 'scr-<id8>-v'|null,
  scra: 'scr-<id8>-a'|null,
  hear: 'uid,uid,...'|null, // userIds whose mic I am hearing THROUGH THE SFU (make-before-break handshake)
}
```

`<id8>` = first 8 word chars of the MediaStream id (camera or live). A new camera / new live gets a new
name, so a close + re-push in the same session never collides with an old name.

Old clients (0.2.24) send no `rtc`: to everyone else that participant is `cap = false`.

The old `sfu` field (hybrid live) is retired: new clients always send `sfu: null`. Old clients only read
`p.sfu` when they themselves chose `via === 'sfu'`, which never happens with `P2P_VIEWERS = 99`.

### 1.2 Server change (needs a deploy, done by the main session)

Minimal and backward compatible. One sanitizer, used in two handlers:

```js
// worker.js, near the voice handlers
cleanRtc(x, user) {
  if (!x || typeof x !== 'object' || x.v !== 1) return null;
  const name = (k) => (typeof x[k] === 'string' && /^[\w-]{1,100}$/.test(x[k]) ? x[k] : null);
  return {
    v: 1,
    cap: !!x.cap && this.sfuAllowed(user),   // server-enforced: no SFU access, no capability
    fail: !!x.fail,
    s: name('s'), mic: name('mic'), cam: name('cam'), scr: name('scr'), scra: name('scra'),
    hear: typeof x.hear === 'string' && /^[\w,]{0,220}$/.test(x.hear) ? x.hear || null : null,
  };
}
```

- `voice:join`: add `rtc: this.cleanRtc(st.rtc, me)` to the object passed to `setAtt` (st = d.state).
- `voice:state`: `if ('rtc' in d) v.rtc = this.cleanRtc(d.rtc, me);` (the handler needs `me`; H
  already passes it to other handlers, add it to the destructuring).
- Nothing else. `voiceList` / `voiceSnapshot` / join ACK relay it as is.
- Backward compatible both ways: old clients never send `rtc`, so they get `rtc: null` (not capable);
  a new client against the OLD server gets `rtc` stripped, so nobody looks capable and every call stays
  P2P. Deploy order does not matter for safety, but the server goes first so the feature can be tested.
- `cap` is forced false unless `sfuAllowed(user)`: friends (not in SFU_TESTERS) are never capable even on
  a new client, so their calls stay P2P no matter what the client does. Step 3 (usage brake) plugs in
  here too: at 95 % `sfuAllowed` returns false and every `cap` goes false on the next state push.
  (The server only re-evaluates `cap` when a state arrives; step 3 must also re-broadcast the room.)
- 220 chars of `hear` fit 12 userIds (hex(8) = 16 chars + comma), above the ~10 people out of scope limit.

### 1.3 When a client says `cap: true`

`cap = this.sfuAvailable && Date.now() >= (this.sfuBackoffUntil || 0) && this.settings.sfu !== false` (an escape hatch
`LS bando.sfu = false` for the owner; no UI). After a failure `cap` is false and `fail` is true until
the backoff ends (section 5).

## 2. Mode per call

### 2.1 Pure decision function (exported from rtc.js, unit-testable)

```js
// room: participants as in voice:update (deduped), meId: my socketId
export function targetMode(room, meId) {
  if (room.length < 3) return { mode: 'p2p', why: 'small' };
  if (room.some((p) => !p.rtc?.cap)) return { mode: 'p2p', why: 'nocap' };
  return { mode: 'sfu', why: 'ok' };
}
```

My own `cap` is part of `room` (my own entry comes from the server), so "every participant capable AND
sfuAvailable" is one rule. Until my own voice:update arrives, the engine uses its local `cap`.

### 2.2 Hysteresis (engine, `#decideMode`)

| current | target / reason | action |
|---|---|---|
| p2p | sfu (stable 1.5 s) | go SFU. The 1.5 s lets everyone's state settle after a join |
| sfu | p2p, `why = 'nocap'` | go P2P **at once** (an old client or a failed SFU can't wait) |
| sfu | p2p, `why = 'small'`, 2 people | go P2P only after 10 s continuously at 2 |
| sfu | p2p, `why = 'small'`, alone | tear the SFU down at once (nobody to hear) |
| any | flapping: 4+ switches in 120 s | local `cap = false` for 5 min (no toast) |

Every client runs the same rule on the same shared state, so they converge within the debounce. Brief
disagreement is harmless: links are only torn down after the two ends confirm (section 4).

### 2.3 Mixed calls

An old client in the room (no `rtc`) or a non-tester (server forces `cap: false`) makes `why = 'nocap'`,
so everyone stays (or goes back to) P2P. The old client builds P2P links to everyone exactly as today
(its `#join` calls `#peer` for each `res.peers`, and our `#onSignal` accepts its offers). Friends on
0.2.24 never see any difference.

## 3. SFU mode: what goes up, what comes down

One SFU session per person (`SfuClient`, one pc). Tracks:

| what | push (once) | pull | codec / tuning |
|---|---|---|---|
| mic | always (if I have a mic) as `mic` | every other participant's `rtc.mic` | Opus, `tuneAudioSender(s, 96_000)`, priority high. No SDP munge |
| camera | while on, as `cam-<id8>` | every other `rtc.cam` | **VP8** (`preferCodec(tr, 'video/VP8')`, never `preferH264`), 1280x720 source, `maxBitrate 900_000`, `scaleResolutionDownBy 1.5` (480p), `maxFramerate 30`, `degradationPreference 'balanced'`; `camLight` still applies |
| live video | while live AND at least 1 participant watches it (watch list), as `scr-<id8>-v` | only lives I watch (`S.watching`), from the sharer's `rtc.scr` | **VP8 software on the raw capture track** (`this.screen.source.getVideoTracks()[0]`, never the GPU canvas pipe), `tuneScreenSender(s, softCap(preset))` |
| live audio | together with live video, `scr-<id8>-a` | with the live, `rtc.scra` | Opus, 160 kbps (as today) |

- The live keeps the current watch model: viewers announce `watch` in their state; the sharer publishes
  when `watchers > 0` and unpublishes after 15 s with 0 watchers (the existing `S.sfuIdle` logic in
  app.js, now counting all watchers, not only `via === 'sfu'`). No `sfuNeed` signal is needed: the watch
  list is the request.
- Live started while the call is in SFU mode: `startScreen` forces `gpu = false` (VP8, `softCap`, no
  canvas pipe), the same branch as `settings.liveGpu === false`.
- Live started on GPU in P2P mode and the call switches to SFU: the pipe stays (P2P links may still
  carry it during the switch), the SFU push takes the raw capture track with VP8 and `softCap`. When the
  call goes back to P2P the links get `this.screen` (pipe, H.264) again via `#peer`'s `#addStream`.
- Track names and my session go into `rtc` via `#pushState` right after each successful push/close.
- Others learn them from `voice:update` (and from the join ACK `peers` for a newcomer).

### 3.1 Pull bookkeeping (new in VoiceEngine)

```js
this.sfuMine = null;          // { session, mic: {name, mid, sender}, cam: {...}, scr: {...}, scra: {...} }
this.sfuPeers = new Map();    // socketId -> { userId, session, mic, cam, orphan, ok, okAt }
                              //   mic/cam = { name, mid, track, stream, el, forStream, lastPkts, lastAt }
this.sfuStreams               // kept: lives pulled through the SFU, key = live stream id (watchSfu)
```

Pull rules, run by `#reconcileSfu()` (on every `syncRoom` and every 1 s while mode is sfu):
- X has `rtc.s` and a name I don't hold yet -> pull it (batch the names of one X in one `pull` call).
- X's name changed (camera restarted) or vanished -> `close` my mid for the old one.
- X's `rtc.s` changed (X rebuilt its session) -> close all of X's mids, pull again.
- X left with `reason: 'leave'` -> close X's mids now. `reason: 'drop'` -> 20 s orphan timer, like
  `#peerLeft`. X back with a new socketId and the same `rtc.s` -> re-key the entry (and its meter key),
  no re-pull (the same idea as `#adopt`).
- A pull that errors because X hasn't published yet is retried on the next tick (no fallback). A pull
  that errors while X's state names that track: retry once after 2 s, then `#sfuFail('pull')`.

### 3.2 Remote audio in SFU mode

Each pulled mic gets an `<audio>` element and goes through the same `#level(el, stream, vol)` path, so
per-friend volume (0-200 %, GainNode above 100 %), deafen and `setOutput` keep working. To avoid five
loops that each forget one map, add one iterator and use it in `setDeafened`, `setUserVolume`,
`setStreamVolume`, `setOutput`:

```js
*#audioOuts() { // { el, userId, kind: 'mic'|'screen' } for every remote audio element we own
  for (const p of this.peers.values()) for (const [id, el] of p.audioEls) yield { el, userId: p.userId, kind: this.screenIds.has(id) ? 'screen' : 'mic', standby: p.standby };
  for (const e of this.sfuPeers.values()) if (e.mic?.el) yield { el: e.mic.el, userId: e.userId, kind: 'mic', standby: e.standby };
  for (const e of this.sfuStreams.values()) if (e.el) yield { el: e.el, userId: e.userId, kind: 'screen' };
}
```

`standby` = this source is the inactive one during a switch (section 4): volume 0, element kept playing.

Speaking indicator: the meter key stays the friend's socketId (`#meter(socketId, stream)`), pointed at
whichever source is active. The UI (`updateSpeaking`, overlay) is unchanged.

## 4. Switching without an audible gap (make-before-break)

Model the switch as per-friend reconciliation, not as a one-shot sequence, so an abort (a 3rd person
leaves mid-switch, or comes back during the 10 s hold) is just a new target for the same loop.

Per friend X the engine knows which transports exist (P2P link in `this.peers`, SFU pulls in
`this.sfuPeers`) and which one is **active** (the one playing audio, feeding the meter, giving the tile
its camera stream).

### 4.1 p2p -> sfu

1. `#ensureMine()`: push mic (+ camera if on, + live if watched) in **one** `push` call. On success
   `#pushState()` with `rtc.s` and the names. Any error -> `#sfuFail('push')`.
2. For every capable X: pull X's mic and cam as soon as X's `rtc` names them (3.1).
3. X's SFU mic is "flowing" when `inbound-rtp` audio `packetsReceived` grew over the last ~1 s (works
   for a muted friend: Chrome keeps sending Opus silence, DTX is off). X with `rtc.mic = null`
   (listen-only) counts as flowing once its pull set is complete.
4. Flowing -> SFU becomes active for X: P2P audio element on standby, meter moved, `remoteStream` gives
   the SFU camera. Add X.userId to my `rtc.hear`, `#pushState()`.
5. **Close the P2P link to X only when** X is flowing for me **and** X's `rtc.hear` contains my userId.
   Both ends see the same two facts, so both drop the link within a second. Mark `p.retiring = true`
   before `#dropPeer`, so the ICE watchdog / `#rebuild` / `restartIce` never revive it.
6. Deadline: 12 s after entering SFU mode, any capable X that published but is not flowing, or any
   capable X that has not published at all -> `#sfuFail('silence')`.
7. Done when no P2P link is left: `phase = 'stable'`.

The newcomer that makes it 3: its `#join` computes the mode from `res.peers` + itself. If it is `sfu`
it skips `#peer` for capable peers and goes straight to step 1 (joining has no audio to lose). The
existing two do steps 1-7 between themselves and simply pull the newcomer. The `voice:peer-joined`
handler must not schedule its 1.5 s `#peer` for a capable newcomer while the target mode is `sfu`.

### 4.2 sfu -> p2p

1. Build the mesh while the SFU keeps playing: for each X, the side with the lower socketId calls
   `#peer(X)` at once (it offers through `onnegotiationneeded`); the other side waits for the offer
   (`#onSignal` creates the peer) and calls `#peer(X)` itself after 3 s if none came. Existing perfect
   negotiation handles a collision.
2. X's P2P audio flowing (`packetsReceived` growing on `p.pc`) -> P2P becomes active for X, the SFU
   element goes on standby, then `close` X's mic/cam mids, remove X from `rtc.hear`, `#pushState()`.
3. My own session goes away (`sfu.destroy()`, `rtc.s = null`, names null) when every link is active
   on P2P **and** no participant's `rtc.hear` still contains me, or 15 s after the switch started.
4. Lives: on the `mode` event the app re-routes every watched live (6.1), the P2P live arrives on the
   new link, `unwatchSfu` once the P2P live decoded a frame (or immediately if the SFU is the reason).

### 4.3 Signals during SFU mode

In stable SFU mode an offer from a **capable** X is ignored (we just dropped that link on purpose). It
cannot be a fallback: a peer that withdraws `cap` pushes its state first and then signals, the server
handles one socket's messages in order, so we always see `cap: false` (mode -> p2p) before its offer.
Offers from non-capable peers are always accepted (that is the old-client path).

## 5. Fallback to P2P

`#sfuFail(reason)`, called on:
- `sessions/new` or push error (`#ensureMine`),
- pull error for a track the remote state names (after one retry),
- `SfuClient.onClosed` (pc `failed`) or pc `disconnected` for more than 5 s (new in sfu.js),
- no audio flowing from a capable friend within the 12 s deadline (4.1.6),
- during stable SFU: a pulled mic whose `packetsReceived` stops for 6 s while the pc is connected
  (re-pull once, then fail).

It does, in order:
1. `sfuBackoffUntil = now + BACKOFF[k++]` with `BACKOFF = [30, 120, 300, 900]` s (stays at 900);
   `k` resets after 10 min of healthy SFU. `rtc.cap = false, fail = true`, `#pushState()`.
2. Builds the P2P mesh **immediately** to everyone (4.2.1) and makes P2P active per friend as soon as
   it flows, without waiting for the handshake: its SFU is not trusted any more.
3. Destroys its SFU session once P2P is active for everyone (or after 5 s).
4. Toast (only on this client): **"Servidor de voz falhou, voltei pro direto"**.

Everyone else sees `cap: false` -> `why = 'nocap'` -> immediate sfu -> p2p, with the normal
make-before-break (their own SFU links still work). If the state that turned the call P2P carries
`fail: true`, they show **"A call voltou pro modo direto"** once. A normal switch (3rd joins, back to 2)
shows nothing.

When the backoff ends the client re-advertises `cap: true, fail: false` and the normal rules apply (it
switches back only if the room is still 3+). The backoff per client plus the flap limit (2.2) mean the
call can't loop rapidly. The SFU attempt counter resets on leave.

## 6. Everything that must keep working

| feature | how, in SFU mode |
|---|---|
| mute / PTT / deafen | the mic track is the same object in P2P senders and the SFU sender, `t.enabled` covers both. Deafen walks `#audioOuts()` |
| per-friend volume | `#audioOuts()` + `#level`, keyed by userId as today |
| live volume | `sfuStreams` (unchanged) + `#audioOuts()` |
| speaking / meters | meter key = socketId, moved to the active source; `me` meter unchanged |
| noise suppression chain | unchanged: `#getMic` output track is what gets pushed |
| device switch (`setInput`) | the senders list also takes `this.sfuMine.mic.sender` (`replaceTrack`). First mic of a listen-only call in SFU mode: `#ensureMine()` pushes it, then `#pushState()` |
| `setOutput` | `#audioOuts()` |
| camera on/off | on: push `cam-<id8>` (VP8). off: `close` its mid, `rtc.cam = null`. Camera `ended` -> same as off |
| live start / stop | start: push if watched (3), forced VP8 in SFU mode. stop: `close` both mids, names null (replaces today's `sfuScreen` close in `stopScreen`) |
| live switch source | `#doSwitchScreen`: also `replaceTrack(nv)` on `sfuMine.scr.sender` **before** the old source tracks are stopped (today it only matches `s.track === oldV`, which is the pipe track on the GPU path) |
| live quality (manual / auto) | `#applyScreenPreset` and `#screenSenders` use `sfuMine.scr.sender`, preset passed through `softCap` |
| watch / unwatch | `watchSfu(streamId, userId, { session: X.rtc.s, video: X.rtc.scr, audio: X.rtc.scra })` / `unwatchSfu` (unchanged) |
| moderator mute | server sets `serverMuted`, app calls `engine.setMuted(true)`: same track, nothing new |
| WS drop / server restart | media is independent of the WS, like P2P. `resume()` sends `rtc` inside the `voice:join` state; friends re-key `sfuPeers` by userId + same session (3.1) |
| leave / kick | `leave()` closes pulls, destroys the session, clears `sfuPeers`, `sfuMine`, backoff state |
| decode watchdog | stays P2P-only for `via === 'p2p'`; add the same 10 s stall check for `via === 'sfu'` using `sfu.pc` stats on that track: stall -> `unwatchSfu` + `watchSfu` once, then the existing toast |
| ICE watchdog / rebuild | skip a peer with `p.retiring` |
| camera tuning `#tune` / `#retuneCams` | P2P only; the SFU camera sender gets fixed params (3) |
| auto live ladder / GPU dead-man | ladder samples the SFU sender too; dead-man stays tied to the pipe (P2P) |

## 7. Exact code changes

### web/src/worker.js (deploy)
- New method `cleanRtc(x, user)` (1.2).
- `voice:join`: `rtc: this.cleanRtc(st.rtc, me)` in the stored voice object.
- `voice:state`: take `me` from H's argument; `if ('rtc' in d) v.rtc = this.cleanRtc(d.rtc, me)`.

### app/renderer/sfu.js (SfuClient)
- Constructor takes `iceServers` (the TURN list from `/api/turn`, so a strict NAT can still reach the
  SFU); default stays `stun.cloudflare.com`.
- `push()` returns `{ sessionId, mids, senders }`.
- `pull()` timeout message generic (`'SFU não entregou a mídia'`), timeout per pull 10 s.
- `onconnectionstatechange`: `failed` -> `onClosed('failed')`; `disconnected` for 5 s -> `onClosed('disconnected')`.
- New `stats()` = `this.pc?.getStats()` (used by health checks and the step 4 report).
- `close()` unchanged; `destroy()` also clears `queue`.

### app/renderer/rtc.js (VoiceEngine)
- New exports: `targetMode(room, meId)`.
- New state: `mode`, `phase`, `room` (last participants), `sfuMine`, `sfuPeers`, `sfuBackoffUntil`,
  `sfuFails`, `modeLog` (switch times for the flap limit).
- New `syncRoom(participants)`: stores the room, re-keys/orphans `sfuPeers`, runs `#decideMode()` and
  `#reconcileSfu()`. Called by app.js on every `voice:update` for my room, and by `#join` / `resume()`
  with `res.peers` + me.
- New `#decideMode()` (2.2), emits `'mode'` with `{ mode, why, fail }` on change.
- New `#ensureMine()`, `#reconcileSfu()`, `#health()` (1 s timer while `mode === 'sfu'` or a switch is
  running: packet counters for active/standby sources, deadlines, handshake), `#sfuFail(reason)`,
  `#setActive(socketId, 'p2p'|'sfu')`, `*#audioOuts()`, `#rtcState()` (builds the `rtc` object).
- New `audioPaths()` -> `[{ socketId, userId, via, pc, track }]`: what each friend's voice currently
  comes through. Used by test/sfu-3mais.js and later by the call report (step 4).
- `#getSfu()`: pass `this.iceServers`; `onClosed` -> `#sfuFail('pc')` while in SFU mode (the old
  "conexão com o servidor de live caiu" toast goes away).
- `#join`: send `rtc: this.#rtcState()` in the join state; after the ACK, `syncRoom([...res.peers, me])`
  and call `#peer` only for peers when the mode is `p2p` (or the peer isn't capable).
- `resume()`: `rtc` in the join state; `syncRoom` with `res.peers`.
- `leave()`: clear `sfuPeers` (elements, meters), `sfuMine`, timers, `mode = 'p2p'`, backoff.
- `#pushState()`: add `rtc: this.#rtcState()`, send `sfu: null`.
- `voice:peer-joined` handler: skip the 1.5 s `#peer` when the target mode is `sfu` and the newcomer
  is capable.
- `voice:peer-left` handler: also orphan / close the `sfuPeers` entry.
- `#onSignal`: ignore descriptions from a capable peer while `mode === 'sfu' && phase === 'stable'`;
  drop the `sfuNeed` branch (no client sends it any more).
- `#peer` -> `watchIce` / `#rebuild` / `onconnectionstatechange`: skip when `p.retiring`.
- `setDeafened`, `setUserVolume`, `setStreamVolume`, `setOutput`, `#applyVolume`: use `#audioOuts()` and
  honour `standby`.
- `setInput`: include `sfuMine.mic.sender`; first mic in SFU mode -> `#ensureMine()`.
- `startCamera` / `stopCamera`: in SFU mode push / close `cam-<id8>` (VP8, fixed params) and `#pushState()`.
- `startScreen`: `gpu = false` when `this.mode === 'sfu'`. `stopScreen`: close `sfuMine.scr/scra`.
- `publishScreenToSfu()` becomes the SFU-mode live publisher: raw capture track, `preferCodec(tr,
  'video/VP8')`, `softCap`, names `scr-<id8>-v/-a` into `sfuMine`; `unpublishScreenFromSfu()` closes them.
  `sfuScreen` / `requestSfu` removed.
- `#doSwitchScreen`, `#applyScreenPreset`, `#screenSenders`: handle `sfuMine.scr.sender` (6).
- `remoteStream(socketId, streamId)`: live from `sfuStreams`; camera from `sfuPeers.get(socketId).cam`
  when its `forStream === streamId` and it is the active source; else P2P.

### app/renderer/app.js
- `voice:update`: call `engine.syncRoom(participants)` right after `bindUser` when `roomId === engine.roomId`.
- Friend-live branch: `via === 'sfu'` pulls from `p.rtc` (`{ session: p.rtc.s, video: p.rtc.scr, audio:
  p.rtc.scra }`) instead of `p.sfu`, when `p.rtc?.scr` exists.
- `startWatching`: `useSfu = engine.mode === 'sfu'` (P2P_VIEWERS and `requestSfu` retry go away); with
  `useSfu` and the sharer's `rtc.scr` not there yet, just set the watch state: the sharer publishes on
  seeing the watcher, and the next `voice:update` pulls.
- Sharer block: in SFU mode, `watchers.length > 0` -> `engine.publishScreenToSfu()`; 0 watchers for
  15 s -> `unpublishScreenFromSfu()` (existing timer, counting every watcher).
- `engine.addEventListener('mode', ...)`: re-route every `S.watching` live (`S.watchVia.delete(id)`,
  `startWatching`), show the fallback toasts of section 5 (copy above, `toast(msg, true)` for the
  failure one), `mark('stage')`.
- Decode watchdog: also check `via === 'sfu'` (6).
- `pullSfu` failure toast: in SFU mode **"Live não chegou pelo servidor, tentando de novo"** and retry
  once (no P2P fallback for a single live inside an SFU call, there is no P2P link); after the retry,
  the live failure counts as `#sfuFail('pull')`.
- Remove `P2P_VIEWERS` and the hybrid comments.

### Debug hooks (test only, no UI)
- `window.__bando.engine` already exposed. Add `engine.sfuFault = null | 'push' | 'silence'`: `'push'`
  makes the next `#ensureMine()` throw (as a `sessions/new` error would); `'silence'` makes this client
  `replaceTrack(null)` on its SFU mic sender, so the **others** detect missing audio for real.

## 8. Test plan

### 8.1 New test/sfu-3mais.js (production server, zzsfu accounts only)

Harness copied from test/sfu-live.js: `quiet()/quietShow()` windows, fake media (the fake mic is a beep,
so `totalAudioEnergy` grows), sign in `zzsfu_ana / zzsfu_beto / zzsfu_caio` (`senha-teste-1`, register
only if login fails), create a throwaway guild, **delete it at the end** (`guild:delete`) so prod does
not pile up test guilds. Never touches other accounts. `HEAR` helper: for each friend, energy delta over
3 s on whatever `engine.audioPaths()` says is active, plus `via`.

1. Ana + Beto join: `engine.mode === 'p2p'` on both, `peers.size === 1`, both hear each other (P2P).
2. Caio joins: within 15 s `mode === 'sfu'` on all three, `peers.size === 0`, `sfuMine.mic` set, and
   every pair hears each other via `sfu` (6 directions, energy delta > 0). Log the gap: during the
   switch, sample Ana's energy from Beto every 250 ms; **no 750 ms window with zero energy growth**.
3. Camera via SFU: Beto turns the camera on; Ana and Caio get a `cam` tile whose video decodes frames
   (`framesDecoded` grows on `sfu.pc`), codec VP8. Log resolution/fps at 10 s, 30 s, 60 s (ramp-up
   question from step 1).
4. Live via SFU: Ana goes live (default quality); `screenCodec === 'VP8'`, nothing pushed while nobody
   watches; Beto watches -> `scr` published, Beto decodes > 30 frames via `sfu`; Beto stops -> 15 s
   later the live tracks are closed.
5. Device / mute sanity in SFU mode: Beto mutes -> Ana's energy from Beto stops growing, packets keep
   arriving (no fallback); unmute -> energy again. Beto `reloadMic()` -> Ana still hears him (the SFU
   sender got the new track).
6. Caio leaves: during the first 10 s mode stays `sfu` and audio flows; after ~10 s both go `p2p`,
   `peers.size === 1`, `sfuMine === null`, Ana and Beto hear each other, again with no 750 ms silence.
7. Caio rejoins (back to sfu). Then `engine.sfuFault = 'silence'` on Beto: within ~15 s every client is
   `p2p`, Beto shows the failure toast, Ana and Caio the "voltou pro modo direto" toast, all 6
   directions hear each other via `p2p`, Beto's `rtc.cap === false`. No switch back before 30 s.
8. Backoff ends (wait 35 s): Beto re-advertises `cap`, the call goes `sfu` again and everyone hears.
9. Push failure on join: Caio leaves, sets `engine.sfuFault = 'push'`, rejoins: the call ends up `p2p`
   for all (Caio withdrew `cap`), everyone hears via `p2p`.
10. Clean up: everyone leaves, guild deleted, windows closed, `app.exit`. Process check after the run.

Run: `env -u ELECTRON_RUN_AS_NODE npx electron test/sfu-3mais.js`, alone, after the server deploy.

### 8.2 Unit (no network)

`targetMode` table test (sizes 1-5, missing `rtc`, `cap:false`, `fail:true`) and the hysteresis table
of 2.2 with a fake clock, in a small node script (`test/sfu-mode-unit.js`, like `hotkeys-unit.js`).

### 8.3 P2P regression (local `wrangler dev`, must stay green)

Local wrangler has no SFU keys, so `sfuAvailable` is false and `cap` is false for everyone: every call
is P2P and these exercise the new code paths in their "off" state:
`test/call-restart.js`, `test/sim-mic.js`, `test/sim-mod-mute.js`, `test/sim-live-rede.js`,
`test/sim-live-trava.js`.
`test/sfu-live.js` (prod) puts 3 zzsfu accounts in one call, which is now SFU mode: its P2P expectations
("Beto assiste direto", `peers.size === 2`) no longer hold. Update it to expect SFU mode, or retire it in
favour of 8.1 step 4 (which covers the live via SFU).
Plus one extra check in `sim-mic.js` style: 3 local clients, `engine.mode === 'p2p'` the whole time and
`rtc.cap === false` in everyone's state (the local server relays `rtc` once the worker change is in).
Never `test/e2e.js`.

## 9. Order of implementation

1. Server `cleanRtc` (+ deploy by the main session).
2. sfu.js changes.
3. Engine: `rtc` state, `targetMode`, `syncRoom`, mode decision, SFU mic only (no cam/live), fallback.
   Test steps 1, 2, 6, 7 of 8.1 plus the P2P battery.
4. Camera via SFU, then live via SFU, then watchdog / quality / switch source.
5. Full 8.1, then the backoff/flap edge cases.

## 10. Open points to measure (not decisions)

- Bandwidth ramp-up on the SFU leg for camera and live (8.1 step 3 logs it). If the live stays at
  360p for >20 s, try `setParameters` with a higher `maxBitrate` from the start, or a short
  `scaleResolutionDownBy` warm-up. SDP munging stays off on the SFU leg (step 1: it broke codec match).
- Whether Cloudflare re-sends a keyframe to a new puller fast enough for cameras (lives already wait for a
  decoded frame in `watchSfu`; cameras show black until the next keyframe).
- 12 s / 6 s / 10 s timers are starting values; tune from 8.1 logs.
