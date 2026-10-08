# Assistir junto (YouTube)

2026-10-08 · bando · decided by the owner (plano-sob-fogo interrogation, 8 questions + "live too")

## Objetivo

Inside a call, someone pastes a YouTube link and everyone in the call watches the same video at the
same moment, as a big tile in the call, without anyone streaming it. Whoever put the video on (and
the moderators) pause, skip forward/back and swap it. Anyone can step out of the video for themselves.

## Abordagem

- **Server, `web/src/worker.js`:** a "watch" state per voice room, separate from the Rádio's (kv
  `watch:<roomId>`, the same pattern as `music:` in `musicGet/musicSet`):
  - fields: `current {id, title, live, by, startedAt, offset, paused, pausedAt}`, `queue[]`;
  - events: `watch:add {roomId, url}`, `watch:pause/play {roomId}`, `watch:seek {roomId, at}`,
    `watch:skip`, `watch:remove`, `watch:ended {key}`, `watch:get`;
  - broadcast `watch:update {roomId, state, now}` ONLY to the people in that room (not to the whole bando).
  - Title via YouTube's oEmbed (as `music:add` already does). Accepts watch, youtu.be, Shorts and
    `?t=`; live (`/live/` or a video that is a live) comes with `live: true`.
  - Control: pause/seek/skip/remove from the person who added it (`by`) or a moderator and up
    (`rank >= 1`). If `by` is no longer in the room, anyone in the room.
  - Rádio: on `watch:add` with nothing playing, the room's Rádio pauses (state `pausedBy: 'watch'`);
    when the queue is done or the video closes, the Rádio resumes if it was paused by this.
- **Hosted page:** `web/public/player.html` already wraps the official embed and takes postMessage.
  Reused for the video (same page, a new iframe, visible): it gets
  `{cmd:'load', id, start, playing, controls:false}` and reports time.
- **App, `app/renderer/app.js`:**
  - "Assistir junto" button in the call controls -> box to paste the link (it goes into the queue if
    something is playing).
  - Video tile in the call grid (like a live: can be featured / full screen / small), with a bar
    (title, pause/play, ±10 s, skip, "Sair do vídeo").
  - The controls show only to whoever is allowed.
  - "Sair do vídeo" just closes it locally (iframe destroyed); "Voltar pro vídeo" rejoins already synced.
  - Sync: everyone computes `position = offset + (now_server - startedAt)` with the clock offset the
    Rádio already uses (`music.offset`), and corrects if it drifts more than 2 s.
  - Live: no ±10 s; unpausing goes back to live (seekTo(Infinity) / no start).
- **Source icons (owner, 08/10):** small YouTube / Spotify glyph showing where each item came from:
  - **Rádio:** next to each queue item and to "tocando agora". A song added by a Spotify link gets the
    Spotify icon + "via YouTube" in the hint (it plays from YouTube); a YouTube link gets the YouTube icon.
    The server already knows the source (spotifyTracks); it now keeps `src: 'yt'|'spotify'` per item.
  - **Assistir junto:** YouTube icon on the video tile's bar and in its queue.
  - Simplified inline SVG in the brand's own color (YouTube red, Spotify green), 14-16 px, only to
    say where it came from (no link or logo standing in for a button).
- **DESIGN.md:** the video tile and its bar (tokens that already exist; legibility floor).

## Decisões e trade-offs

- **Separate from the Rádio** — its own queue and player; more code than reusing the Rádio, but music and video don't mix.
- **The Rádio pauses itself during the video** — nobody hears the two together; when the video ends, it resumes where it stopped.
- **Control: whoever put it + moderators; free if that person left** — less trolling; a friend can't pause someone else's video.
- **Big tile in the call** — reuses the live grid (feature/full screen); takes space from the cameras while it's featured.
- **"Sair do vídeo" per person** — whoever is gaming doesn't load the player (no CPU/internet).
- **Only a button + pasted link** — no chat-link detection in this version.
- **Video, Shorts and YouTube live** — playlists left out.
- **Brand icons only as a "where it came from" indicator** — no Spotify playback (it keeps going through YouTube, as today).
- **YouTube's official embed** — ads and videos that block embedding are YouTube's call (a blocked video is skipped with a warning, as in the Rádio).
- **Sync by server clock, ±2 s** — not frame-perfect; good enough to watch together on voice.

## Riscos e perguntas em aberto

- **CPU/RAM:** a 1080p embed on a gaming PC. To measure; maybe force a lower quality (`setPlaybackQuality` is
  ignored by YouTube today) or recommend "Sair do vídeo".
- **The embed in the app:** the Rádio iframe was removed in 0.2.22 for performance (it was always on).
  Here it only exists while there's a video and for whoever didn't leave it. To check that it really is destroyed.
- **Ads:** each person can get a different ad at a different time and drift; the 2 s correction pulls them back.
- **YouTube live latency:** every viewer has their own delay to "live"; sync between friends is approximate.
- **Old apps (<= 0.2.35):** they don't see the video; whoever is in the call on an old version gets nothing (no warning).
- **Server load:** watch events are like the Rádio's (low); `watch:update` only to the room.
- **The free tier:** none (the video comes from YouTube, not our server).

## Fora de escopo

- Mini-games (later).
- Playlists, other sites (Twitch, Netflix…), local files.
- YouTube link detected in the chat.
- Chat on top of the video / reactions.
- Watching without being in the call.
- Changing the existing Rádio (besides pausing/resuming itself and the source icons).
- Moving someone between rooms (plan mover-call.md).

## Como se prova que ficou pronto

- Server test (local wrangler):
  - add/pause/seek/skip/remove with the permission rules (who added it, mod, someone else, who added it left the room);
  - `watch:update` reaches only the room;
  - the Rádio pauses and resumes;
  - Shorts, `?t=` and live links accepted;
  - another site refused.
- Electron test with 2 windows: B sees A's video; A pauses, B pauses; A skips to 1:00, B lands at ~1:00 (±2 s);
  B "Sair do vídeo" destroys the iframe and comes back synced.
- Check in the real call: owner + friends watching a video and a live together.
- Rádio with a Spotify song and a YouTube one in the queue: each with its icon; the video tile with the YouTube icon.
- e2e and sim-* still green.
