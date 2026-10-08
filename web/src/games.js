// Joguinhos na call (plan .specs/planos/joguinhos.md): one table per voice room, kept in kv
// `game:<roomId>`, sent only to the people in that room. The server holds the rules (chess.js,
// our damas module) and the clocks; every change to a table goes through withGame(roomId), one at
// a time, and a finished match is settled (result + ranking) exactly once.
import { Chess } from '../../app/renderer/vendor/chess.js';
import * as Damas from '../../app/renderer/games/damas.js';

export const GAMES_MIN_VER = '0.2.37';
const GAMES = { chess: { seats: 2, name: 'Xadrez' }, damas: { seats: 2, name: 'Damas' } };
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
    for (const p of this.voiceList(roomId)) this.toSid(p.socketId, 'game:update', out);
  },
  gameDeadline(t) {
    const d = [];
    if (t.phase === 'playing') {
      if (t.clock) d.push(t.turnAt + t.clocks[COLORS.indexOf(t.turn)]);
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
    const counts = draw || winners.length;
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
      const seats = t.seats.map((s) => ({ ...s }));
      const out = draw ? (t.queue.length >= 2 ? [0, 1] : []) : seats.map((s, i) => (winners.includes(s.userId) ? -1 : i)).filter((i) => i >= 0 && t.queue.length);
      for (const i of out) {
        const nxt = t.queue.shift();
        const sock = this.voiceList(roomId).find((p) => p.userId === nxt);
        if (!nxt || !sock) continue;
        if (t.queue.length < QUEUE_MAX && !t.queue.includes(seats[i].userId)) t.queue.push(seats[i].userId);
        seats[i] = { userId: nxt, sid: sock.socketId };
      }
      Object.assign(t, { phase: 'open', seats, lastState: t.state, state: null, turn: null, clocks: null, turnAt: null, drawOffer: null, away: {}, moveAt: Date.now() });
      t.rev = (t.rev || 0) + 1;
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'game:' + roomId, JSON.stringify(t));
    });
    this.gameBroadcast(roomId, t);
    this.gameSchedule();
  },
  // Every deadline: time out, a dropped player who didn't come back, a stuck table.
  async gameAlarm() {
    const rows = [...this.sql.exec("SELECT k FROM kv WHERE k LIKE 'game:%'")].map((r) => r.k.slice(5));
    for (const roomId of rows) await this.withGame(roomId, () => this.gameTick(roomId));
    this.gameSchedule();
  },
  gameTick(roomId) {
    const t = this.gameGet(roomId);
    if (!t) return;
    const now = Date.now();
    const inRoom = this.voiceList(roomId).length > 0;
    if (t.phase === 'playing') {
      const cur = COLORS.indexOf(t.turn);
      if (t.clock && now >= t.turnAt + t.clocks[cur]) return this.gameFinish(roomId, t, { winners: [t.seats[1 - cur].userId], how: 'tempo' });
      for (const [uid, at] of Object.entries(t.away || {})) {
        if (now < at) continue;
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
      if (t.phase === 'playing' && seat) {
        if (why === 'drop') { (t.away ||= {})[seat.userId] = Date.now() + this.gameT(RECONNECT_MS); return this.gameSet(roomId, t); }
        return this.gameFinish(roomId, t, { winners: t.seats.filter((s) => s !== seat).map((s) => s.userId), how: 'saiu' });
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
  // Back in the room (or the same account on a new PC): the seat follows the new socket.
  gameJoined(roomId, userId, sid) {
    return this.withGame(roomId, () => {
      const t = this.gameGet(roomId);
      if (!t) return;
      const seat = t.seats.find((s) => s.userId === userId);
      if (seat) { seat.sid = sid; if (t.away) delete t.away[userId]; this.gameSet(roomId, t); }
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
      return { ok: true, table: this.gameView(this.gameGet(d.roomId)), now: Date.now() };
    }),
    'game:open': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (t) return { ok: false, error: 'Já tem uma mesa nesta sala' };
        if (!GAMES[d.game]) return { ok: false, error: 'Jogo desconhecido' };
        const clock = CLOCKS.includes(+d.clock) ? +d.clock : 0;
        const now = Date.now();
        this.gameStat('opened');
        this.gameSet(d.roomId, { matchId: newId(), game: d.game, clock, by: me.id, phase: 'open', seats: [{ userId: me.id, sid: att.sid }], queue: [], created: now, moveAt: now, away: {}, result: null });
        return { ok: true };
      });
    }),
    'game:sit': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t) return { ok: false, error: 'Não tem mesa aberta' };
        if (t.seats.some((s) => s.userId === me.id)) return { ok: true };
        if (t.phase === 'open' && t.seats.length < GAMES[t.game].seats) {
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
        if (t.seats.length !== GAMES[t.game].seats) return { ok: false, error: 'Falta gente na mesa' };
        const now = Date.now();
        Object.assign(t, { matchId: newId(), phase: 'playing', state: RULES[t.game].init(), turn: 'w', clocks: t.clock ? [this.gameT(t.clock * 1000), this.gameT(t.clock * 1000)] : null, turnAt: now, moveAt: now, startedAt: now, drawOffer: null, away: {}, result: null, settled: false });
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    'game:move': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing') return { ok: false, error: 'Nenhuma partida rolando' };
        if (d.matchId !== t.matchId) return { ok: false, error: 'Partida já acabou' };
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
        this.gameFinish(d.roomId, t, { winners: t.seats.filter((s) => s.userId !== me.id).map((s) => s.userId), how: 'desistência' });
        return { ok: true };
      });
    }),
    // Offer a draw, or accept the other side's offer.
    'game:draw': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing' || !t.seats.some((s) => s.userId === me.id)) return { ok: false, error: 'Você não está jogando' };
        if (t.drawOffer && t.drawOffer !== me.id) { this.gameFinish(d.roomId, t, { draw: true, how: 'acordo' }); return { ok: true, draw: true }; }
        t.drawOffer = me.id;
        this.gameSet(d.roomId, t);
        return { ok: true };
      });
    }),
    // No clock and the other side hasn't moved in WO_MS: the waiting player takes the win.
    'game:wo': H(function ({ att, me, d }) {
      return locked(this, att, d, (t) => {
        if (!t || t.phase !== 'playing' || t.clock) return { ok: false, error: 'Não dá' };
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
    'game:rank': H(function ({ me, d }) {
      const g = this.guilds[d.guildId];
      if (!g || !g.members.includes(me.id)) return { ok: false, error: 'Sem acesso' };
      const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'rank:' + g.id)][0];
      return { ok: true, rank: row ? JSON.parse(row.v) : {} };
    }),
  };
}
