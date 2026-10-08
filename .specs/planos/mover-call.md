# Mover pessoa de call

2026-10-08 · bando · decided by the owner (plano-sob-fogo interrogation, 6 questions)

## Objetivo

A moderator, admin or owner of a bando moves someone already in one of the bando's voice rooms into
another room, by dragging them in the sidebar or through the right-click menu. The moved person
changes rooms without doing anything and sees who moved them.

## Abordagem

- **Server, `web/src/worker.js`:** new event `voice:move { guildId, userId, roomId }`.
  - Checks:
    - `canAct(g, me, userId, 1)`, the same rank rule as `voice:mute`;
    - the target room is a voice channel of the same bando;
    - the target isn't banned from calls (`voiceBans`);
    - the person is in a room of this bando right now (a socket with `att.voice.roomId` in `g.channels`).
  - Sends `voice:moved { roomId, by: publicUser(me) }` to THAT socket (the one in the call), not every PC of the account.
  - Answers `{ ok: true }`, or `{ ok: false, error }` when the app is old (`att.ver` < 0.2.35): "Fulano está numa versão antiga, pede pra atualizar".
- **App, `app/renderer/app.js`:** `net.on('voice:moved')` runs the same flow as clicking the target room.
  - That flow is `engine.leave()` then `engine.join(roomId)`, already used when changing rooms by hand.
  - Live and camera stop (as they already do on a room change) and a toast says "Fulano te moveu pra <sala>".
- **Sidebar UI (moderator only, rank > the person's):**
  - each participant in a room card becomes `draggable`, and the other voice rooms are drop targets;
  - right-click on the participant › "Mover para" › list of the other rooms.
  - Someone with no permission sees neither.

## Decisões e trade-offs

- **Moderator and up, only on a lower rank** — a mod can't move another mod or an admin (same as mute).
- **Drag and menu** — two ways to the same server event; more UI to test.
- **Old app: the mover is told and nothing happens** — whoever is on 0.2.34 or older doesn't move (no auto-kick).
- **Live/camera stop on the move** — the person has to turn them back on in the new room (re-starting by itself is out).
- **Only people already in a call** — nobody gets pulled into a call (it would open their mic without warning).
- **One person at a time** — no "move everyone in the room".
- **The client does the room change (leave + join)** — 1-2 s of a gap for the moved person, as on a manual change; the server can't move media.

## Riscos e perguntas em aberto

- **Drag and drop in Electron** with the sidebar re-rendering on every `voice:update`: the drag can lose its element mid-way. To be checked when built (maybe hold the re-render while dragging).
- **Two PCs of the same account:** only the socket that's in the call moves; the other PC isn't touched.
- **The moved person is mid-join somewhere else** (callGen race): `engine.join` already drops stale joins; to be checked in the test.
- **DM (private call):** doesn't apply, there's no bando or other room. The server refuses.

## Fora de escopo

- "Move everyone in the room".
- Pulling someone who isn't in a call.
- Re-starting live/camera by itself after the move.
- Moving between different bandos.
- Mini-games and the YouTube feature (separate plans).
- Any change to the existing mute/kick/ban.

## Como se prova que ficou pronto

- Server test (light local wrangler, like test/sim-mod-mute.js):
  - mod moves member: 'voice:moved' arrives only to the socket in the call;
  - mod moves admin: refused;
  - member moves anyone: refused;
  - target room from another bando or text: refused;
  - person banned from calls: refused;
  - person outside a call: refused;
  - person with ver < 0.2.35: `{ ok: false }` with the "versão antiga" message.
- Electron test with 2-3 windows: moved person changes rooms by itself, the others see them in the new room, live is stopped, toast shown.
- Manual check in the sidebar: drag works, the menu shows the rooms, nothing shows up for someone without permission.
- sim-mod-mute and e2e still green.
