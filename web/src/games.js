// Joguinhos na call (plan .specs/planos/joguinhos.md): one table per voice room, kept in kv
// `game:<roomId>`, sent only to the people in that room. The server holds the rules (chess.js,
// our damas module) and the clocks; every change to a table goes through withGame(roomId), one at
// a time, and a finished match is settled (result + ranking) exactly once.
import { Chess } from '../../app/renderer/vendor/chess.js';
import * as Damas from '../../app/renderer/games/damas.js';
import { DurableObject } from 'cloudflare:workers';
import { COURSES, MAX_STROKES, holePoints, teeSpot } from '../../app/renderer/games/golf-course.js';
const courseOf = (st) => COURSES[st.course || 0] || COURSES[0];
import { simulate } from '../../app/renderer/games/golf-sim.js';
import { simulatePool } from '../../app/renderer/games/pool-sim.js';
import { MODES, initPool, cueOf, applyShot, applyTimeout, applyLeave, placementOk } from '../../app/renderer/games/pool-rules.js';
import { q as poolQ } from '../../app/renderer/games/pool-table.js';
import { lutaMethods, lutaHandlers, lutaVerOk } from './luta.js';
import { apurar as lutaApurarSim } from '../../app/renderer/games/luta/apurar.js';

// 0.2.38: golf scores by points over the whole course; a 0.2.37 app would show the old strokes card.
export const GAMES_MIN_VER = '0.2.44'; // 0.2.44: Mundo Invertido v2 (worlds apart, portals back and forth, demons) changes the golf physics
const GAMES = { chess: { seats: 2, min: 2, name: 'Xadrez' }, damas: { seats: 2, min: 2, name: 'Damas' }, pool: { seats: 5, min: 2, name: 'Sinuca' }, golf: { seats: 4, min: 1, name: 'Minigolfe' }, luta: { seats: 2, min: 2, name: 'Luta' } };
const HOLES = [3, 6, 9];
// Seats: Sinuca depends on the mode (Bola 8 / Sinuquinha 2, Mata-mata up to 5).
const seatsOf = (t) => (t.game === 'pool' ? MODES[t.mode]?.max || 2 : GAMES[t.game].seats);
const minOf = (t) => (t.game === 'pool' ? MODES[t.mode]?.min || 2 : GAMES[t.game].min);
// Games where the turn is a userId and everyone keeps their seat after a match (no "rei da mesa").
const groupTable = (t) => t.game === 'golf' || (t.game === 'pool' && t.mode === 'killer');
const byUser = (t) => t.game === 'golf' || t.game === 'pool';
const SHOT_MS = 45_000; // golf: a turn with no stroke for this long costs a stroke and passes
const CLOCKS = [0, 180, 300, 600]; // seconds per player; 0 = no clock
const RECONNECT_MS = 60_000; // a dropped player keeps the seat this long
const WO_MS = 180_000; // no clock: the other side may claim the win after this long
const STUCK_MS = 30 * 60_000; // nothing happened for this long: the table closes, no result
const QUEUE_MAX = 12;
const COLORS = ['w', 'b'];

export function verAtLeast(v, min) {
  if (typeof v !== 'string') return false;
  const a = v.split('.').map((x) => parseInt(x, 10) || 0), b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('');

// Rules adapters: same shape for every board game.
const RULES = {
  chess: {
    init: () => ({ moves: [], fen: new Chess().fen() }),
    replay(st) { const c = new Chess(); for (const m of st.moves) c.move(m); return c; },
    play(st, move) {
      if (typeof move !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return { ok: false, error: 'Lance inválido' };
      const c = this.replay(st);
      let m;
      try { m = c.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] || 'q' }); } catch { return { ok: false, error: 'Lance inválido' }; }
      const next = { moves: [...st.moves, m.san], fen: c.fen(), last: [m.from, m.to], check: c.inCheck() };
      let end = null;
      if (c.isCheckmate()) end = { winner: m.color, how: 'mate' };
      else if (c.isStalemate()) end = { draw: true, how: 'afogamento' };
      else if (c.isThreefoldRepetition()) end = { draw: true, how: 'repetição' };
      else if (c.isInsufficientMaterial()) end = { draw: true, how: 'material' };
      else if (c.isDraw()) end = { draw: true, how: '50 lances' };
      return { ok: true, st: next, turn: c.turn(), end };
    },
  },
  damas: {
    init: () => Damas.newGame(),
    play(st, move) {
      if (typeof move !== 'string' || move.length > 40) return { ok: false, error: 'Lance inválido' };
      const r = Damas.play(st, move);
      if (!r.ok) return r;
      const o = Damas.outcome(r.state);
      const next = { ...r.state, last: move.split(/[-x]/) };
      return { ok: true, st: next, turn: r.state.turn, end: o ? (o.draw ? { draw: true, how: '20 lances de dama' } : { winner: o.winner, how: 'sem lances' }) : null };
    },
  },
};

// ----- Minigolf (turn = userId, not a colour) -----
// The DO that runs the physics: stateless, one per room, so a stroke never blocks the main hub.
export class GolfSim extends DurableObject {
  async fetch(req) {
    const d = await req.json();
    if (d.kind === 'luta') {
      const t0 = performance.now();
      const dec = (x) => Uint8Array.from(atob(x || ''), (c) => c.charCodeAt(0));
      const r = lutaApurarSim(d.slugs, d.semente, dec(d.in0), dec(d.in1));
      return Response.json({ ...r, matchId: d.matchId, ms: performance.now() - t0 });
    }
    if (d.kind === 'pool') {
      const t0 = performance.now();
      const r = simulatePool(d.balls, d.cueId, d.angle, d.power);
      return Response.json({ ...r, matchId: d.matchId, shotSeq: d.shotSeq, ms: performance.now() - t0 });
    }
    const hole = (COURSES[d.course || 0] || COURSES[0]).holes[d.hole];
    if (!hole) return Response.json({ error: 'hole' }, { status: 400 });
    const t0 = performance.now();
    const r = simulate(hole, d.from, d.angle, d.power, d.startMs, d.others || []);
    return Response.json({ ...r, matchId: d.matchId, shotSeq: d.shotSeq, ms: performance.now() - t0 });
  }
}
function golfInit(t) {
  const course = (t.course || 0) % COURSES.length, holes = COURSES[course].holes;
  const order = t.seats.map((s) => s.userId);
  const balls = {};
  for (const [i, u] of order.entries()) balls[u] = { pos: teeSpot(holes[0], i), strokes: [], holed: [], done: false, gone: false };
  // The whole course, always: points per hole decide (see holePoints).
  return { course, holes: holes.length, hole: 0, order, balls, shot: null, shotSeq: 0 };
}
const golfActive = (st) => st.order.filter((u) => !st.balls[u].gone);
// Next to play on this hole: round robin after `after`, skipping who holed out or left. null = hole over.
function golfNextPlayer(st, after) {
  const act = golfActive(st).filter((u) => !st.balls[u].done);
  if (!act.length) return null;
  const i = st.order.indexOf(after);
  for (let k = 1; k <= st.order.length; k++) { const u = st.order[(i + k + st.order.length) % st.order.length]; if (act.includes(u)) return u; }
  return act[0];
}
// After a stroke (or a skipped turn): next player, next hole, or the end with the winners.
function golfAdvance(st, after) {
  const nxt = golfNextPlayer(st, after);
  if (nxt) return { turn: nxt };
  if (st.hole + 1 < st.holes) {
    st.hole++;
    const tee = courseOf(st).holes[st.hole].tee;
    st.order.forEach((u, i) => Object.assign(st.balls[u], { pos: teeSpot(courseOf(st).holes[st.hole], i), done: false }));
    return { turn: golfActive(st)[0] || null };
  }
  const act = golfActive(st);
  // Most points wins; a tie goes to fewer strokes; still tied: all of them win.
  const pts = (u) => golfPoints(st.balls[u]), strokes = (u) => st.balls[u].strokes.reduce((a, b) => a + (b || 0), 0);
  const top = Math.max(...act.map(pts)), lead = act.filter((u) => pts(u) === top);
  const least = Math.min(...lead.map(strokes));
  return { end: { winners: lead.filter((u) => strokes(u) === least), how: 'fim do percurso' } };
}
export const golfPoints = (b) => b.strokes.reduce((a, s, i) => a + holePoints(s || 0, !!b.holed?.[i]), 0);
const golfStroke = (st, u, n = 1) => { const b = st.balls[u]; b.strokes[st.hole] = (b.strokes[st.hole] || 0) + n; if (b.strokes[st.hole] >= MAX_STROKES) b.done = true; };

export const gameMethods = {
  // Every game time goes through here: a test server (var GAME_FAST) runs them 20x faster.
  gameT(ms) { return this.env?.GAME_FAST ? Math.round(ms / 20) : ms; },
  withGame(roomId, fn) {
    const locks = (this.gameLocks ||= new Map());
    const run = (locks.get(roomId) || Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => {});
    locks.set(roomId, tail);
    tail.then(() => { if (locks.get(roomId) === tail) locks.delete(roomId); });
    return run;
  },
  gameGet(roomId) {
    const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'game:' + roomId)][0];
    return row ? JSON.parse(row.v) : null;
  },
  // Writes the table (null = gone), tells the room, and moves the alarm to the next deadline.
  gameSet(roomId, t) {
    if (!t) this.sql.exec('DELETE FROM kv WHERE k = ?', 'game:' + roomId);
    else { t.rev = (t.rev || 0) + 1; this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'game:' + roomId, JSON.stringify(t)); }
    this.gameBroadcast(roomId, t);
    this.gameSchedule();
  },
  gameView(t) {
    if (!t) return null;
    const { settled, ...v } = t;
    return v;
  },
  gameBroadcast(roomId, t) {
    const out = { roomId, table: this.gameView(t), now: Date.now() };
    // Older apps get nothing: they would draw this table with rules they don't know (Codex r5).
    for (const p of this.voiceList(roomId)) if (verAtLeast(p.ver, GAMES_MIN_VER) && (t?.game !== 'luta' || lutaVerOk(p.ver))) this.toSid(p.socketId, 'game:update', out);
  },
  gameDeadline(t) {
    const d = [];
    if (t.game === 'luta') d.push(this.lutaDeadline(t));
    if (t.phase === 'playing') {
      if (byUser(t)) d.push(t.turnAt + this.gameT(SHOT_MS));
      else if (t.game === 'luta') { /* see lutaDeadline */ } else if (t.clock) d.push(t.turnAt + t.clocks[COLORS.indexOf(t.turn)]);
      d.push(t.moveAt + this.gameT(STUCK_MS));
    } else d.push((t.moveAt || t.created) + this.gameT(STUCK_MS));
    for (const at of Object.values(t.away || {})) d.push(at);
    return Math.min(...d);
  },
  gameSchedule() {
    let next = Infinity;
    for (const r of this.sql.exec("SELECT v FROM kv WHERE k LIKE 'game:%'")) next = Math.min(next, this.gameDeadline(JSON.parse(r.v)));
    const s = this.ctx.storage;
    if (next === Infinity) s.deleteAlarm(); else s.setAlarm(Math.max(Date.now() + 50, next));
  },
  gameStat(k) {
    const day = new Date().toISOString().slice(0, 10), key = `gstat:${day}`;
    const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', key)][0];
    const s = row ? JSON.parse(row.v) : {};
    s[k] = (s[k] || 0) + 1;
    this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', key, JSON.stringify(s));
  },
  // Ends the match once: result + ranking + the next table in one transaction. winners = userIds
  // (empty and draw=false: no result, nobody scores).
  gameFinish(roomId, t, { winners = [], draw = false, how }) {
    if (t.settled || t.phase !== 'playing') return;
    const players = t.seats.map((s) => s.userId);
    const g = this.access(players[0], roomId)?.guild || null;
    const counts = (draw || winners.length) && players.length >= 2;
    this.ctx.storage.transactionSync(() => {
      t.settled = true;
      if (g && counts) {
        const key = 'rank:' + g.id;
        const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', key)][0];
        const rk = row ? JSON.parse(row.v) : {};
        const tab = (rk[t.game] ||= {});
        for (const uid of players) {
          if (!this.users[uid]) continue; // account deleted meanwhile
          const e = (tab[uid] ||= { w: 0, p: 0 });
          e.p++; if (winners.includes(uid)) e.w++;
        }
        this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', key, JSON.stringify(rk));
      }
      t.result = { matchId: t.matchId, winners, draw, how, players, ranked: !!(g && counts), at: Date.now() };
      console.log(JSON.stringify({ ev: 'game:end', game: t.game, how, ms: Date.now() - t.startedAt, ranked: t.result.ranked }));
      this.gameStat('ended');
      // Rei da mesa: the winner stays, the loser goes to the end of the queue and the first in the
      // queue sits. A draw sends both out when two are waiting. No queue: a rematch with the same two.
      let seats = t.seats.map((s) => ({ ...s }));
      if (groupTable(t)) {
        const here = new Set(this.voiceList(roomId).map((p) => p.userId));
        seats = seats.filter((s) => here.has(s.userId) && !(t.left || []).includes(s.userId));
        while (seats.length < seatsOf(t) && t.queue.length) {
          const nxt = t.queue.shift(), sock = this.voiceList(roomId).find((p) => p.userId === nxt);
          if (sock) seats.push({ userId: nxt, sid: sock.socketId });
        }
      }
      const out = groupTable(t) ? [] : draw ? (t.queue.length >= 2 ? [0, 1] : []) : seats.map((s, i) => (winners.includes(s.userId) ? -1 : i)).filter((i) => i >= 0 && t.queue.length);
      for (const i of out) {
        const nxt = t.queue.shift();
        const sock = this.voiceList(roomId).find((p) => p.userId === nxt);
        if (!nxt || !sock) continue;
        if (t.queue.length < QUEUE_MAX && !t.queue.includes(seats[i].userId)) t.queue.push(seats[i].userId);
        seats[i] = { userId: nxt, sid: sock.socketId };
      }
      if (t.game === 'golf') { t.course = ((t.course || 0) + 1) % COURSES.length; t.holes = COURSES[t.course].holes.length; }
      if (t.game === 'luta') {
        if (t.matchId) this.lutaApagarLog(t.matchId);
        t.lastLuta = t.luta ? { bonecos: t.luta.bonecos, mapa: t.luta.mapa } : null; t.luta = null;
        // who left while the result was being checked leaves the seat (and the queue) now; the queue fills it
        t.queue = t.queue.filter((q) => !(t.left || []).includes(q));
        for (const uid of t.left || []) {
          const i = seats.findIndex((x) => x.userId === uid);
          if (i < 0) continue;
          seats.splice(i, 1);
          const nxt = t.queue.find((q) => this.voiceList(roomId).some((p) => p.userId === q));
          if (nxt) { t.queue = t.queue.filter((q) => q !== nxt); seats.push({ userId: nxt, sid: this.voiceList(roomId).find((p) => p.userId === nxt).socketId }); }
        }
      }
      Object.assign(t, { phase: 'open', seats, ready: [], left: [], lastState: t.state, state: null, turn: null, clocks: null, turnAt: null, drawOffer: null, away: {}, moveAt: Date.now() });
      t.rev = (t.rev || 0) + 1;
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'game:' + roomId, JSON.stringify(t));
    });
    this.gameBroadcast(roomId, t);
    this.gameSchedule();
  },
  // Every deadline: time out, a dropped player who didn't come back, a stuck table.
  async gameAlarm() {
    const rows = [...this.sql.exec("SELECT k FROM kv WHERE k LIKE 'game:%'")].map((r) => r.k.slice(5));
    for (const roomId of rows) {
      try { await this.withGame(roomId, () => this.gameTick(roomId)); } catch (e) { console.error('gameTick', roomId, e); }
    }
    this.gameSchedule();
  },
  gameTick(roomId) {
    const t = this.gameGet(roomId);
    if (!t) return;
    const now = Date.now();
    const inRoom = this.voiceList(roomId).length > 0;
    if (t.game === 'luta') {
      if (!inRoom) { if (t.phase === 'playing') { if (['luta', 'finalizando', 'apurando'].includes(t.luta?.etapa)) return this.gameFinish(roomId, t, { how: 'todos saíram' }); return this.lutaCancelar(roomId, t, 'todos saíram'); } return this.gameSet(roomId, null); }
      const rev = t.rev;
      this.lutaTick(roomId, t);
      const t2 = this.gameGet(roomId);
      if (!t2 || t2.rev !== rev || t2.phase !== 'playing') return;
      for (const [uid, at] of Object.entries(t2.away || {})) if (now >= at && (t2.luta?.etapa === 'luta' || t2.luta?.etapa === 'finalizando')) return this.gameFinish(roomId, t2, { winners: t2.seats.filter((s) => s.userId !== uid).map((s) => s.userId), how: 'caiu' });
      if (now >= t2.moveAt + this.gameT(STUCK_MS)) return this.gameFinish(roomId, t2, { how: 'parada' });
      return;
    }
    if (t.phase === 'playing') {
      if (t.game === 'pool' && now >= t.turnAt + this.gameT(SHOT_MS)) {
        const r = applyTimeout(t.state);
        r.st.notice = 'tempo';
        return this.poolAfter(roomId, t, r, Date.now(), 0);
      }
      if (t.game === 'golf' && now >= t.turnAt + this.gameT(SHOT_MS)) {
        // Took too long: one stroke of penalty, the next one plays.
        golfStroke(t.state, t.turn);
        return this.golfAfter(roomId, t, t.turn);
      }
      const cur = COLORS.indexOf(t.turn);
      if (!byUser(t) && t.clock && now >= t.turnAt + t.clocks[cur]) return this.gameFinish(roomId, t, { winners: [t.seats[1 - cur].userId], how: 'tempo' });
      for (const [uid, at] of Object.entries(t.away || {})) {
        if (now < at) continue;
        if (byUser(t)) { delete t.away[uid]; return this.gameOut(roomId, t, uid, 'caiu'); }
        const others = t.seats.filter((s) => s.userId !== uid);
        // Everyone dropped together: nobody wins on a network blip.
        if (others.every((s) => t.away[s.userId])) { this.gameFinish(roomId, t, { how: 'todos caíram' }); if (!inRoom) this.gameSet(roomId, null); return; }
        return this.gameFinish(roomId, t, { winners: others.map((s) => s.userId), how: 'caiu' });
      }
      if (now >= t.moveAt + this.gameT(STUCK_MS)) { this.gameFinish(roomId, t, { how: 'parada' }); this.gameStat('stuck'); return; }
    } else if (!inRoom || now >= (t.moveAt || t.created) + this.gameT(STUCK_MS)) return this.gameSet(roomId, null);
  },
  // Someone left the room. 'drop' (socket fell, or the same account joined elsewhere) keeps the
  // seat for RECONNECT_MS; leaving or switching rooms on purpose gives the match up at once.
  gameLeft(roomId, sid, why, userId) {
    return this.withGame(roomId, () => {
      const t = this.gameGet(roomId);
      if (!t) return;
      const seat = t.seats.find((s) => s.sid === sid);
      const uid = seat?.userId || userId;
      const empty = !this.voiceList(roomId).length;
      if (t.game === 'luta' && t.phase === 'playing' && seat) {
        const et = t.luta?.etapa;
        // finishing: whoever already handed in their 'fim' and every block leaves like after the fight; the
        // one still owing them leaves like during it (a W.O.: leaving must not dodge a defeat)
        const quite = et === 'finalizando' && this.lutaQuite(t, t.seats.indexOf(seat));
        if (et === 'luta' || (et === 'finalizando' && !quite)) {
          if (why === 'drop') { (t.away ||= {})[seat.userId] = Date.now() + this.gameT(10_000); return this.gameSet(roomId, t); }
          return this.gameOut(roomId, t, seat.userId, 'saiu');
        }
        if (et === 'apurando' || quite) { if (why !== 'drop') { (t.left ||= []).includes(seat.userId) || t.left.push(seat.userId); this.gameSet(roomId, t); } return; }
        return this.lutaCancelar(roomId, t, `${this.users[seat.userId]?.name || 'Alguém'} saiu antes da luta`, why === 'drop' ? null : seat.userId);
      }
      if (t.phase === 'playing' && seat) {
        if (why === 'drop') { (t.away ||= {})[seat.userId] = Date.now() + this.gameT(RECONNECT_MS); return this.gameSet(roomId, t); }
        return this.gameOut(roomId, t, seat.userId, 'saiu');
      }
      if (t.phase === 'open') {
        if (seat && why !== 'drop') t.seats = t.seats.filter((s) => s !== seat);
        if (uid && why !== 'drop') t.queue = t.queue.filter((q) => q !== uid);
        if (seat && t.by === seat.userId && why !== 'drop') t.by = t.seats[0]?.userId || null;
      }
      if (empty && !Object.keys(t.away || {}).length) return this.gameSet(roomId, null);
      if (t.phase === 'open' && !t.seats.length) return this.gameSet(roomId, null);
      this.gameSet(roomId, t);
    });
  },
  // A player gives the match up (left, fell for good, resigned). Board games: the other side wins.
  // Golf: the ball leaves the course and the rest keep playing; one left of 2+ wins, none: no result.
  gameOut(roomId, t, uid, how) {
    if (t.game === 'luta') {
      const et = t.luta?.etapa;
      if (et === 'apurando') return;
      if (et !== 'luta' && et !== 'finalizando') return this.lutaCancelar(roomId, t, `${this.users[uid]?.name || 'Alguém'} desistiu antes da luta`, uid);
    }
    if (t.game === 'pool') {
      const r = applyLeave(t.state, uid);
      if (r.end) return this.gameFinish(roomId, t, { ...r.end, how });
      const turnChanged = r.st.turn !== t.state.turn;
      t.state = r.st;
      if (turnChanged) Object.assign(t, { turn: r.st.turn, turnAt: Date.now() });
      return this.gameSet(roomId, t);
    }
    if (t.game !== 'golf') return this.gameFinish(roomId, t, { winners: t.seats.filter((s) => s.userId !== uid).map((s) => s.userId), how });
    const st = t.state, b = st.balls[uid];
    if (!b || b.gone) return;
    b.gone = true;
    const act = golfActive(st);
    if (!act.length) return this.gameFinish(roomId, t, { how });
    if (act.length === 1 && st.order.length >= 2) return this.gameFinish(roomId, t, { winners: act, how });
    if (t.turn === uid) return this.golfAfter(roomId, t, uid);
    this.gameSet(roomId, t);
  },
  poolAfter(roomId, t, r, startMs, playMs) {
    t.state = r.st;
    if (r.end) return this.gameFinish(roomId, t, r.end);
    Object.assign(t, { turn: r.st.turn, turnAt: Math.max(Date.now(), startMs + playMs), moveAt: Date.now() });
    this.gameSet(roomId, t);
  },
  // One pool stroke: validate (turn, numbers, the white's spot with the ball in hand), simulate in the
  // physics DO, apply the rules. The stroke's sequence is consumed inside the room's serial queue.
  async poolShot(roomId, t, me, d) {
    const angle = +d.move?.angle, power = +d.move?.power;
    if (!Number.isFinite(angle) || !Number.isFinite(power) || power < 0 || power > 1 || Math.abs(angle) > 100) return { ok: false, error: 'Tacada inválida' };
    const st = t.state, cueId = cueOf(st, me.id);
    if (st.ballInHand && t.state.mode !== 'killer') {
      const c = d.move?.cue, pos = Array.isArray(c) ? [poolQ(+c[0]), poolQ(+c[1])] : null;
      if (!pos || !placementOk(st, pos)) return { ok: false, error: 'Põe a branca num lugar livre da mesa' };
      st.balls[cueId] = pos;
    }
    if (!st.balls[cueId]) return { ok: false, error: 'Sem bola pra tacar' };
    const now = Date.now(), at = +d.move?.at;
    const seq = st.shotSeq + 1, startMs = Number.isFinite(at) ? Math.round(Math.min(now, Math.max(now - 250, at))) : now;
    const balls = Object.fromEntries(Object.entries(st.balls).filter(([, p]) => p));
    const req = { kind: 'pool', balls, cueId, angle, power, matchId: t.matchId, shotSeq: seq };
    let r;
    if (this.env?.GOLF) {
      const stub = this.env.GOLF.get(this.env.GOLF.idFromName(roomId));
      r = await (await stub.fetch('https://golf/sim', { method: 'POST', body: JSON.stringify(req) })).json();
    } else r = simulatePool(balls, cueId, angle, power);
    const cur = this.gameGet(roomId);
    if (!cur || cur.matchId !== req.matchId || cur.state?.shotSeq !== st.shotSeq || (r.matchId && r.shotSeq !== seq)) return { ok: false, error: 'Partida já acabou' };
    if (r.ms != null) this.poolMs = Math.max(this.poolMs || 0, r.ms);
    const res = applyShot(st, r, me.id);
    res.st.shotSeq = seq;
    res.st.shot = { uid: me.id, seq, startMs, cueId, from: balls, tracks: r.tracks, events: r.events, frames: r.frames, pocketed: r.pocketed, foul: res.foul };
    const playMs = (r.frames / 15) * 1000 + 600;
    this.poolAfter(roomId, t, res, startMs, playMs);
    return { ok: true, foul: res.foul };
  },
  golfAfter(roomId, t, after, delayMs = 0) {
    const r = golfAdvance(t.state, after);
    if (r.end) return this.gameFinish(roomId, t, r.end);
    Object.assign(t, { turn: r.turn, turnAt: Date.now() + delayMs, moveAt: Date.now() });
    this.gameSet(roomId, t);
  },
  // One stroke: the GolfSim DO simulates it; the answer only counts if the table is still on that
  // match and that stroke (a late answer for a closed match is dropped).
  async golfShot(roomId, t, me, d) {
    const angle = +d.move?.angle, power = +d.move?.power;
    if (!Number.isFinite(angle) || !Number.isFinite(power) || power < 0 || power > 1 || Math.abs(angle) > 100) return { ok: false, error: 'Tacada inválida' };
    const st = t.state, ball = st.balls[me.id];
    // The stroke starts when the mouse was let go (the shooter's PC already plays it from there):
    // their server-clock time, at most 250 ms back: about the trip here, too little to shop for a
    // windmill phase (Codex r6/r7; a scripted client could still nudge it by a fraction of a turn). Older: the server's time wins and its trajectory replaces the local one.
    const now = Date.now(), at = +d.move?.at;
    const seq = st.shotSeq + 1, startMs = Number.isFinite(at) ? Math.round(Math.min(now, Math.max(now - 250, at))) : now;
    // Everyone else's ball still on this hole is on the green and can be hit (owner, 09/10).
    const others = golfActive(st).filter((u) => u !== me.id && !st.balls[u].done).map((u) => ({ id: u, pos: st.balls[u].pos }));
    const req = { course: st.course || 0, hole: st.hole, from: ball.pos, angle, power, startMs, matchId: t.matchId, shotSeq: seq, others };
    let r;
    if (this.env?.GOLF) {
      const stub = this.env.GOLF.get(this.env.GOLF.idFromName(roomId));
      r = await (await stub.fetch('https://golf/sim', { method: 'POST', body: JSON.stringify(req) })).json();
    } else r = simulate(courseOf(st).holes[st.hole], ball.pos, angle, power, startMs, others);
    const cur = this.gameGet(roomId);
    if (!cur || cur.matchId !== req.matchId || cur.state?.shotSeq !== st.shotSeq || (r.matchId && r.shotSeq !== seq)) return { ok: false, error: 'Partida já acabou' };
    if (r.ms != null) { this.golfMs = Math.max(this.golfMs || 0, r.ms); }
    golfStroke(st, me.id, r.result === 'out' || r.result === 'lava' ? 2 : 1); // out of bounds or lava: the stroke + one of penalty, ball back
    if (r.result === 'cup') { ball.done = true; (ball.holed ||= [])[st.hole] = true; }
    if (r.result === 'stop') ball.pos = r.end;
    // Balls that got hit: moved (no stroke for them); knocked into the cup counts as holed with the
    // strokes they had (at least 1); knocked off the green or into lava goes back where it was.
    for (const [uid, o] of Object.entries(r.others || {})) {
      const b = st.balls[uid];
      if (!b || b.gone || b.done) continue;
      if (o.result === 'cup') { b.done = true; (b.holed ||= [])[st.hole] = true; b.strokes[st.hole] = Math.max(1, b.strokes[st.hole] || 0); }
      else if (o.result === 'stop' && Array.isArray(o.end)) b.pos = o.end;
    }
    st.shotSeq = seq;
    st.shot = { uid: me.id, hole: st.hole, traj: r.traj, events: r.events || [], startMs, result: r.result, seq, strokes: ball.strokes[st.hole], others: r.others || {} };
    const longest = Math.max(r.traj.length, ...Object.values(r.others || {}).map((o) => o.traj.length));
    const playMs = (longest / 30) * 1000 + 700;
    this.golfAfter(roomId, t, me.id, Math.max(300, startMs + playMs + 300 - Date.now())); // next turn when the ball has stopped
    return { ok: true, result: r.result };
  },
  // Back in the room (or the same account on a new PC): the seat follows the new socket.
  gameJoined(roomId, userId, sid) {
    return this.withGame(roomId, () => {
      const t = this.gameGet(roomId);
      if (!t) return;
      const seat = t.seats.find((s) => s.userId === userId);
      if (seat) { const novo = seat.sid !== sid; seat.sid = sid; if (t.away) delete t.away[userId]; if (novo) this.lutaNovoSid(t); this.gameSet(roomId, t); }
      else this.gameBroadcast(roomId, t);
    });
  },
  gameForgetUser(userId) {
    for (const r of [...this.sql.exec("SELECT k, v FROM kv WHERE k LIKE 'rank:%'")]) {
      const rk = JSON.parse(r.v);
      let changed = false;
      for (const tab of Object.values(rk)) if (tab[userId]) { delete tab[userId]; changed = true; }
      if (changed) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', r.k, JSON.stringify(rk));
    }
  },
};

export function gameHandlers(H) {
  // Common guard: in the room, new enough app. Returns an error reply or null.
  const guard = (self, att, d) => {
    if (typeof d.roomId !== 'string' || att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
    if (!verAtLeast(att.ver, GAMES_MIN_VER)) { self.gameStat('refused'); return { ok: false, error: 'Atualize o Bando pra jogar' }; }
    return null;
  };
  const isMod = (self, me, roomId) => { const g = self.access(me.id, roomId)?.guild; return !!g && self.rank(g, me.id) >= 1; };
  const locked = (self, att, d, fn) => guard(self, att, d) || self.withGame(d.roomId, () => fn(self.gameGet(d.roomId)));
  return {
    'game:get': H(function ({ att, d }) {
      if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
      if (!verAtLeast(att.ver, GAMES_MIN_VER)) return { ok: true, table: null, now: Date.now() };
      const t = this.gameGet(d.roomId);
      if (t?.game === 'luta' && !lutaVerOk(att.ver)) return { ok: true, table: null, now: Date.now() };
      return { ok: true, table: this.gameView(t), now: Date.now() };
    }),
    'game:open': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (t) return { ok: false, error: 'Já tem uma mesa nesta sala' };
        if (!GAMES[d.game]) return { ok: false, error: 'Jogo desconhecido' };
        if (d.game === 'luta' && !lutaVerOk(att.ver)) return { ok: false, error: 'Atualize o Bando pra lutar' };
        if (d.game === 'pool' && !MODES[d.mode]) return { ok: false, error: 'Modo de sinuca desconhecido' };
        const clock = d.game === 'golf' || d.game === 'luta' ? 0 : CLOCKS.includes(+d.clock) ? +d.clock : 0;
        const holes = d.game === 'golf' ? COURSES[0].holes.length : null; // golf: always the whole course (owner, 08/10)
        const now = Date.now();
        this.gameStat('opened');
        const course = d.game === 'golf' && Number.isInteger(d.course) && d.course >= 0 && d.course < COURSES.length ? d.course : 0;
        this.gameSet(d.roomId, { matchId: newId(), game: d.game, clock, holes: d.game === 'golf' ? COURSES[course].holes.length : holes, course, mode: d.game === 'pool' ? d.mode : undefined, by: me.id, phase: 'open', seats: [{ userId: me.id, sid: att.sid }], queue: [], created: now, moveAt: now, away: {}, result: null });
        return { ok: true };
      });
    }),
    'game:sit': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t) return { ok: false, error: 'Não tem mesa aberta' };
        if (t.game === 'luta' && !lutaVerOk(att.ver)) return { ok: false, error: 'Atualize o Bando pra lutar' };
        if (t.seats.some((s) => s.userId === me.id)) return { ok: true };
        if (t.phase === 'open' && t.seats.length < seatsOf(t)) {
          t.seats.push({ userId: me.id, sid: att.sid });
          t.queue = t.queue.filter((q) => q !== me.id);
        } else if (!t.queue.includes(me.id)) {
          if (t.queue.length >= QUEUE_MAX) return { ok: false, error: 'Fila cheia' };
          t.queue.push(me.id);
        }
        t.moveAt = Date.now();
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    // "Jogar de novo" after a golf round: sit (if there's room) and mark me in; again = out.
    'game:ready': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'open' || !byUser(t)) return { ok: false, error: 'Não tem rodada pra confirmar' };
        t.ready ||= [];
        if (t.ready.includes(me.id)) t.ready = t.ready.filter((u) => u !== me.id);
        else {
          if (!t.seats.some((s) => s.userId === me.id)) {
            if (t.seats.length >= seatsOf(t)) {
              // Full of last round's players: the seat of one who hasn't confirmed goes to me.
              const i = t.seats.findIndex((s) => !t.ready.includes(s.userId) && s.userId !== t.by); // never the opener's seat
              if (i < 0) return { ok: false, error: 'Mesa cheia' };
              t.seats.splice(i, 1);
            }
            t.seats.push({ userId: me.id, sid: att.sid });
            t.queue = t.queue.filter((q) => q !== me.id);
          }
          t.ready.push(me.id);
        }
        t.moveAt = Date.now();
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    // "Sair do jogo": out of the seat, the queue and the rematch list; mid-match it gives the match up.
    'game:leave': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t) return { ok: true };
        if (t.phase === 'playing' && t.seats.some((s) => s.userId === me.id) && !t.state?.balls?.[me.id]?.gone) this.gameOut(d.roomId, t, me.id, 'desistência');
        const now = this.gameGet(d.roomId);
        if (!now) return { ok: true };
        now.queue = now.queue.filter((q) => q !== me.id);
        if (now.ready) now.ready = now.ready.filter((u) => u !== me.id);
        // Mid-golf the seat stays (the ball is out of play) so the round's scorecard keeps the player;
        // they're marked as gone and the seat goes when the round ends (Codex r8).
        if (now.phase !== 'playing') now.seats = now.seats.filter((s) => s.userId !== me.id);
        else (now.left ||= []).includes(me.id) || now.left.push(me.id);
        if (now.by === me.id) now.by = now.seats.find((s) => s.userId !== me.id)?.userId || null;
        if (now.phase !== 'playing' && !now.seats.length) { this.gameSet(d.roomId, null); return { ok: true }; }
        this.gameSet(d.roomId, now);
        return { ok: true };
      });
    }),
    'game:stand': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t) return { ok: true };
        if (t.phase === 'playing' && t.seats.some((s) => s.userId === me.id)) return { ok: false, error: 'Desista da partida primeiro' };
        t.seats = t.seats.filter((s) => s.userId !== me.id);
        t.queue = t.queue.filter((q) => q !== me.id);
        if (t.by === me.id) t.by = t.seats[0]?.userId || null;
        this.gameSet(d.roomId, t.seats.length ? t : null);
        return { ok: true };
      });
    }),
    'game:start': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'open') return { ok: false, error: 'Não tem mesa esperando' };
        if (t.by !== me.id && !isMod(this, me, d.roomId)) return { ok: false, error: 'Só quem abriu a mesa começa' };
        // Golf after a round: only who said "Jogar de novo" (and whoever starts it) keeps the seat.
        if (byUser(t) && t.result) t.seats = t.seats.filter((s) => s.userId === me.id || (t.ready || []).includes(s.userId));
        if (t.seats.length < minOf(t)) return { ok: false, error: 'Falta gente na mesa' };
        if (t.seats.length > seatsOf(t)) return { ok: false, error: 'Gente demais pra esse modo' };
        // Everyone seated must be in the call right now (a seat kept by a fall would hand out a win).
        const here = new Set(this.voiceList(d.roomId).map((p) => p.socketId));
        const missing = t.seats.find((s) => !here.has(s.sid));
        if (missing) return { ok: false, error: `${this.users[missing.userId]?.name || 'Alguém'} não está na call` };
        if (t.game === 'luta') { this.lutaComecar(t); this.gameSet(d.roomId, t); return { ok: true }; }
        const now = Date.now();
        const golf = t.game === 'golf', pool = t.game === 'pool';
        const state = golf ? golfInit(t) : pool ? initPool(t.mode, t.seats.map((x) => x.userId)) : RULES[t.game].init();
        Object.assign(t, { matchId: newId(), phase: 'playing', state, turn: golf || pool ? t.seats[0].userId : 'w', clocks: t.clock ? [this.gameT(t.clock * 1000), this.gameT(t.clock * 1000)] : null, turnAt: now, moveAt: now, startedAt: now, drawOffer: null, away: {}, result: null, settled: false });
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    'game:move': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing') return { ok: false, error: 'Nenhuma partida rolando' };
        if (d.matchId !== t.matchId) return { ok: false, error: 'Partida já acabou' };
        if (t.game === 'luta') return this.lutaMovimento(d.roomId, t, me, att, d.move);
        if (t.game === 'golf') {
          const seat = t.seats.find((s) => s.userId === me.id);
          if (t.turn !== me.id || seat?.sid !== att.sid) return { ok: false, error: 'Não é a sua vez' };
          if (Date.now() < t.turnAt - 50) return { ok: false, error: 'Espera a bola parar' };
          if (Date.now() >= t.turnAt + this.gameT(SHOT_MS)) return { ok: false, error: 'Acabou o seu tempo' }; // the alarm applies the timeout
          return this.golfShot(d.roomId, t, me, d);
        }
        if (t.game === 'pool') {
          const seat = t.seats.find((s) => s.userId === me.id);
          if (t.turn !== me.id || seat?.sid !== att.sid) return { ok: false, error: 'Não é a sua vez' };
          if (Date.now() < t.turnAt - 50) return { ok: false, error: 'Espera as bolas pararem' };
          if (Date.now() >= t.turnAt + this.gameT(SHOT_MS)) return { ok: false, error: 'Acabou o seu tempo' };
          return this.poolShot(d.roomId, t, me, d);
        }
        const cur = COLORS.indexOf(t.turn), seat = t.seats[cur];
        if (seat.userId !== me.id || seat.sid !== att.sid) return { ok: false, error: 'Não é a sua vez' };
        const now = Date.now();
        if (t.clock && now >= t.turnAt + t.clocks[cur]) { this.gameFinish(d.roomId, t, { winners: [t.seats[1 - cur].userId], how: 'tempo' }); return { ok: false, error: 'Acabou o seu tempo' }; }
        const r = RULES[t.game].play(t.state, d.move);
        if (!r.ok) { this.gameStat('illegal'); return r; }
        if (t.clock) t.clocks[cur] -= now - t.turnAt;
        Object.assign(t, { state: r.st, turn: r.turn, turnAt: now, moveAt: now, drawOffer: null });
        if (r.end) {
          const winners = r.end.winner ? [t.seats[COLORS.indexOf(r.end.winner)].userId] : [];
          this.gameFinish(d.roomId, t, { winners, draw: !!r.end.draw, how: r.end.how });
        } else this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    'game:resign': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing' || !t.seats.some((s) => s.userId === me.id)) return { ok: false, error: 'Você não está jogando' };
        this.gameOut(d.roomId, t, me.id, 'desistência');
        return { ok: true };
      });
    }),
    // Offer a draw, or accept the other side's offer.
    'game:draw': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing' || !t.seats.some((s) => s.userId === me.id)) return { ok: false, error: 'Você não está jogando' };
        if (byUser(t)) return { ok: false, error: 'Esse jogo não tem empate combinado' };
        if (t.drawOffer && t.drawOffer !== me.id) { this.gameFinish(d.roomId, t, { draw: true, how: 'acordo' }); return { ok: true, draw: true }; }
        t.drawOffer = me.id;
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    // No clock and the other side hasn't moved in WO_MS: the waiting player takes the win.
    'game:wo': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing' || t.clock || byUser(t)) return { ok: false, error: 'Não dá' };
        const cur = COLORS.indexOf(t.turn);
        if (t.seats[1 - cur]?.userId !== me.id) return { ok: false, error: 'Só quem está esperando a vez' };
        if (Date.now() - t.turnAt < this.gameT(WO_MS)) return { ok: false, error: 'Ainda não deu 3 minutos' };
        this.gameFinish(d.roomId, t, { winners: [me.id], how: 'W.O.' });
        return { ok: true };
      });
    }),
    // Who opened it or a moderator. Mid-match: the match ends with no result for anyone.
    'game:close': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t) return { ok: true };
        if (t.by !== me.id && !isMod(this, me, d.roomId)) return { ok: false, error: 'Só quem abriu a mesa ou um moderador' };
        if (t.phase === 'playing') this.gameFinish(d.roomId, t, { how: 'fechada' });
        this.gameSet(d.roomId, null);
        return { ok: true };
      });
    }),
    ...lutaHandlers(H, guard),
    'game:rank': H(function ({ me, d }) {
      const g = this.guilds[d.guildId];
      if (!g || !g.members.includes(me.id)) return { ok: false, error: 'Sem acesso' };
      const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'rank:' + g.id)][0];
      return { ok: true, rank: row ? JSON.parse(row.v) : {} };
    }),
  };
}

Object.assign(gameMethods, lutaMethods);
