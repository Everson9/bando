// Fighting game table (plan .specs/planos/jogo-luta.md). Rides on the games.js table (seats, queue, rei
// da mesa, ranking) with its own sub-steps inside phase 'playing':
//   boneco (pick fighter) -> mapa (vote stage) -> carregando (assets + same SIM_VER) -> luta -> apurando
// During `luta` each fighter sends ONLY their own inputs (game:input); the Hub checks they fit (seat of that
// socket, no gap, no overlap with different bytes, not ahead of the server clock), logs them in luta_log,
// relays them to the opponent and the spectators, and answers with the last tick it holds (resume after a
// reconnect). The result for the ranking comes from re-simulating that log in the GolfSim DO, never from
// what the clients claim. Leaving before the fight starts cancels without ranking; leaving during it is W.O.
import { SIM_VER } from '../../app/renderer/games/luta/versao.js';
import { SLUGS, MAPAS } from '../../app/renderer/games/luta/elenco.js';
import { apurar } from '../../app/renderer/games/luta/apurar.js';

export const LUTA_MIN_VER = '0.2.46';
const T_BONECO = 20_000, T_MAPA = 20_000, T_CARREGANDO = 30_000, T_LARGADA = 2_500;
const T_WO = 10_000, T_FIM = 5_000, T_APURAR = 10_000, T_REVANCHE = 10_000;
// MAX_QUADROS: 3 rounds of 60 s + intros + KOs + hitstops + cinematic supers (the clock stops during them)
const MAX_QUADROS = 18_000, LOTE_MAX = 8, FOLGA_FUTURO = 30, LOG_TTL = 24 * 3600_000;
// Inputs wait in memory and reach luta_log in blocks: one INSERT per batch (~30/s per seat) burned the
// free tier's 100k rows written per day in ~15 min of fighting (12/10) and took the whole server down.
const BLOCO_MS = 5_000;
const ETAPA_TEMPO = { boneco: T_BONECO, mapa: T_MAPA, carregando: T_CARREGANDO };

function b64(arr) {
  let s = '';
  for (let i = 0; i < arr.length; i += 4096) s += String.fromCharCode.apply(null, Array.from(arr.subarray ? arr.subarray(i, i + 4096) : arr.slice(i, i + 4096)));
  return btoa(s);
}
function verOk(v) {
  if (typeof v !== 'string') return false;
  const a = v.split('.').map((x) => parseInt(x, 10) || 0), b = LUTA_MIN_VER.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aleatorio = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

export const lutaMethods = {
  lutaTabela() {
    if (this._lutaTab) return;
    this.sql.exec('CREATE TABLE IF NOT EXISTS luta_log (match TEXT NOT NULL, assento INTEGER NOT NULL, de INTEGER NOT NULL, n INTEGER NOT NULL, bytes TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS luta_log_m ON luta_log (match, assento, de)');
    this._lutaTab = true;
  },
  // Per-match runtime (memory); rebuilt from luta_log if the DO was evicted.
  lutaRt(matchId) {
    const m = (this._lutaRt ||= new Map());
    let rt = m.get(matchId);
    if (!rt) {
      this.lutaTabela();
      rt = { ultimo: [-1, -1], lastAt: [0, 0], recente: [new Map(), new Map()], pend: [[], []], pendDe: [0, 0], gravadoAt: Date.now() };
      for (const r of this.sql.exec('SELECT assento, MAX(de + n - 1) AS u, MAX(at) AS at FROM luta_log WHERE match = ? GROUP BY assento', matchId)) {
        rt.ultimo[r.assento] = r.u; rt.lastAt[r.assento] = r.at;
      }
      rt.pendDe = [rt.ultimo[0] + 1, rt.ultimo[1] + 1];
      m.set(matchId, rt);
    }
    return rt;
  },
  // Writes what is waiting in memory (one row per seat). Lost if the DO is evicted before: the fighter's
  // client resends from the server's `ate`, the same as after a reconnect.
  lutaGravar(matchId) {
    const rt = this._lutaRt?.get(matchId);
    if (!rt) return;
    rt.gravadoAt = Date.now();
    for (const a of [0, 1]) {
      if (!rt.pend[a].length) continue;
      this.lutaTabela();
      this.sql.exec('INSERT INTO luta_log (match, assento, de, n, bytes, at) VALUES (?, ?, ?, ?, ?, ?)', matchId, a, rt.pendDe[a], rt.pend[a].length, b64(rt.pend[a]), rt.lastAt[a]);
      rt.pendDe[a] += rt.pend[a].length; rt.pend[a] = [];
    }
  },
  lutaApagarLog(matchId) {
    this.lutaTabela();
    this.sql.exec('DELETE FROM luta_log WHERE match = ? OR at < ?', matchId, Date.now() - LOG_TTL);
    this._lutaRt?.delete(matchId);
  },
  // Reads the log plus what still waits in memory, without writing (luta:log is per socket: N spectators
  // forcing writes would undo the blocks).
  lutaEntradas(matchId) {
    this.lutaTabela();
    const out = [[], []];
    for (const r of this.sql.exec('SELECT assento, de, bytes FROM luta_log WHERE match = ? ORDER BY assento, de', matchId)) {
      const arr = out[r.assento], b = deB64(r.bytes);
      for (let i = 0; i < b.length; i++) arr[r.de + i] = b[i];
    }
    const rt = this._lutaRt?.get(matchId);
    if (rt) for (const a of [0, 1]) rt.pend[a].forEach((b, i) => { out[a][rt.pendDe[a] + i] = b; });
    return out.map((a) => { const u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a[i] || 0; return u; });
  },

  // game:start for a fight table (also the automatic rematch).
  lutaComecar(t) {
    const now = Date.now();
    const escolha = {};
    t.seats.forEach((s, i) => { escolha[s.userId] = { boneco: SLUGS[i % SLUGS.length], ok: false, mapa: 'aleatorio', mapaOk: false }; });
    if (t.matchId) this.lutaApagarLog(t.matchId);
    Object.assign(t, { phase: 'playing', state: null, turn: null, clocks: null, turnAt: now, moveAt: now, startedAt: now, drawOffer: null, away: {}, result: null, settled: false, aviso: null });
    t.matchId = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('');
    t.luta = { etapa: 'boneco', prazo: now + this.gameT(T_BONECO), escolha, simVer: SIM_VER };
  },
  lutaEtapa(t, etapa) {
    const now = Date.now();
    t.luta.etapa = etapa;
    t.luta.prazo = ETAPA_TEMPO[etapa] ? now + this.gameT(ETAPA_TEMPO[etapa]) : null;
    t.moveAt = now;
    if (etapa === 'carregando') {
      const [a, b] = t.seats.map((s) => t.luta.escolha[s.userId]);
      t.luta.bonecos = [a.boneco, b.boneco];
      t.luta.mapa = a.mapa === b.mapa && a.mapa !== 'aleatorio' ? a.mapa : MAPAS[aleatorio(MAPAS.length)];
      t.luta.semente = 1 + aleatorio(0x7ffffffe);
      t.luta.pronto = {};
    }
    if (etapa === 'luta') {
      t.luta.inicio = now + T_LARGADA;
      t.luta.fim = [null, null];
      t.luta.metricas = [null, null];
      const rt = this.lutaRt(t.matchId);
      rt.lastAt = [t.luta.inicio, t.luta.inicio];
    }
    if (etapa === 'apurando') t.luta.apurarAt = now;
  },
  // Back to the open table with no result (someone left / did not load before the fight began).
  lutaCancelar(roomId, t, motivo, sai = null) {
    if (t.matchId) this.lutaApagarLog(t.matchId);
    if (sai) { t.seats = t.seats.filter((s) => s.userId !== sai); t.queue = t.queue.filter((q) => q !== sai); }
    const fora = [];
    while (t.seats.length < 2 && t.queue.length) {
      const nxt = t.queue.shift(), sock = this.voiceList(roomId).find((p) => p.userId === nxt);
      if (sock) t.seats.push({ userId: nxt, sid: sock.socketId }); else fora.push(nxt);
    }
    t.queue.unshift(...fora);       // not in the call this second: keeps the place
    if (t.by && !t.seats.some((s) => s.userId === t.by)) t.by = t.seats[0]?.userId || null;
    Object.assign(t, { phase: 'open', luta: null, state: null, turn: null, away: {}, settled: false, aviso: motivo, moveAt: Date.now() });
    console.log(JSON.stringify({ ev: 'luta:cancelada', motivo }));
    if (!t.seats.length) return this.gameSet(roomId, null);
    this.gameSet(roomId, t);
  },
  lutaDeadline(t) {
    const L = t.luta;
    if (t.phase !== 'playing' || !L) {
      // the automatic rematch; once past (somebody is out of the call) it waits for a manual start instead of spinning the alarm
      const at = t.result && t.seats.length === 2 ? t.result.at + this.gameT(T_REVANCHE) : Infinity;
      return at > Date.now() - 1000 ? at : Infinity;
    }
    if (L.prazo) return L.prazo;
    if (L.etapa === 'luta') return Date.now() + 1000;           // W.O. / end checks while fighting
    if (L.etapa === 'apurando') return L.apurarAt + T_APURAR;
    return Infinity;
  },
  lutaTick(roomId, t) {
    const now = Date.now(), L = t.luta;
    if (t.phase === 'open') {
      // rematch / next of the queue starts by itself a few seconds after the result
      const here = new Set(this.voiceList(roomId).map((p) => p.socketId));
      if (t.result && t.seats.length === 2 && now >= t.result.at + this.gameT(T_REVANCHE) && t.seats.every((s) => here.has(s.sid))) {
        this.lutaComecar(t); this.gameSet(roomId, t);
      }
      return;
    }
    if (!L) return;
    if (L.etapa === 'boneco' && now >= L.prazo) { for (const e of Object.values(L.escolha)) e.ok = true; this.lutaEtapa(t, 'mapa'); return this.gameSet(roomId, t); }
    if (L.etapa === 'mapa' && now >= L.prazo) { this.lutaEtapa(t, 'carregando'); return this.gameSet(roomId, t); }
    if (L.etapa === 'carregando' && now >= L.prazo) return this.lutaCancelar(roomId, t, 'alguém não carregou a luta a tempo');
    if (L.etapa === 'luta') {
      const rt = this.lutaRt(t.matchId);
      if (now < L.inicio + this.gameT(T_WO)) return;
      const calado = [0, 1].map((a) => now - rt.lastAt[a] > this.gameT(T_WO));
      if (calado[0] && calado[1]) return this.gameFinish(roomId, t, { how: 'os dois caíram' });
      for (const a of [0, 1]) if (calado[a]) return this.gameFinish(roomId, t, { winners: [t.seats[1 - a].userId], how: 'W.O.' });
      const fimAt = L.fimAt || 0;
      const teto = L.inicio + Math.ceil((MAX_QUADROS / 60) * 1000) + 5000;
      // not awaited: lutaApurar takes the room lock again after the re-simulation (we are inside it now)
      if ((fimAt && now >= fimAt) || now >= teto) this.lutaApurar(roomId);
      return;
    }
    if (L.etapa === 'apurando' && now >= L.apurarAt + T_APURAR) return this.gameFinish(roomId, t, { how: 'sem apuração' });
  },

  lutaMovimento(roomId, t, me, att, mv) {
    const L = t.luta;
    const assento = t.seats.findIndex((s) => s.userId === me.id && s.sid === att.sid);
    if (!L || assento < 0) return { ok: false, error: 'Você não está nesta luta' };
    const e = L.escolha[me.id];
    const tipo = mv?.tipo;
    if (tipo === 'boneco') {
      if (L.etapa !== 'boneco') return { ok: false, error: 'A escolha de lutador acabou' };
      if (!SLUGS.includes(mv.slug)) return { ok: false, error: 'Lutador desconhecido' };
      if (e.ok) return { ok: true };
      e.boneco = mv.slug; if (mv.ok) e.ok = true;
      if (Object.values(L.escolha).every((x) => x.ok)) this.lutaEtapa(t, 'mapa');
      this.gameSet(roomId, t);
      return { ok: true };
    }
    if (tipo === 'mapa') {
      if (L.etapa !== 'mapa') return { ok: false, error: 'A votação de mapa acabou' };
      if (mv.mapa !== 'aleatorio' && !MAPAS.includes(mv.mapa)) return { ok: false, error: 'Mapa desconhecido' };
      if (e.mapaOk) return { ok: true };
      e.mapa = mv.mapa; if (mv.ok) e.mapaOk = true;
      if (Object.values(L.escolha).every((x) => x.mapaOk)) this.lutaEtapa(t, 'carregando');
      this.gameSet(roomId, t);
      return { ok: true };
    }
    if (tipo === 'pronto') {
      if (L.etapa !== 'carregando') return { ok: false, error: 'Não está carregando' };
      if (mv.simVer !== SIM_VER) return { ok: false, error: 'Sua versão da luta é diferente: atualize o Bando' };
      L.pronto[me.id] = true;
      if (t.seats.every((s) => L.pronto[s.userId])) this.lutaEtapa(t, 'luta');
      this.gameSet(roomId, t);
      return { ok: true };
    }
    if (tipo === 'fim') {
      if (L.etapa !== 'luta') return { ok: true };
      const q = mv.quadro | 0;
      if (q <= 0 || q > MAX_QUADROS) return { ok: false, error: 'Quadro inválido' };
      L.fim[assento] = q;
      if (mv.metricas && typeof mv.metricas === 'object') {
        const txt = JSON.stringify(mv.metricas);
        if (txt.length <= 1500) L.metricas[assento] = mv.metricas;
      }
      // after a false 'it's over' the next check waits (10 s more per false claim, up to a minute), so a
      // tampered client can't make the server re-simulate the whole log over and over
      const livre = L.fimLivre || 0;
      if (L.fim[0] && L.fim[1] && Date.now() >= livre) { this.gameSet(roomId, t); this.lutaApurar(roomId); return { ok: true }; }
      L.fimAt ||= Math.max(Date.now() + this.gameT(T_FIM), livre);
      this.gameSet(roomId, t);
      return { ok: true };
    }
    return { ok: false, error: 'Movimento desconhecido' };
  },

  // Re-simulate the log in the physics DO and settle. Runs outside the room lock while waiting.
  async lutaApurar(roomId) {
    const t = this.gameGet(roomId);
    if (!t || t.luta?.etapa !== 'luta') return;
    const matchId = t.matchId, L = t.luta;
    this.lutaEtapa(t, 'apurando');
    this.gameSet(roomId, t);
    const [in0, in1] = this.lutaEntradas(matchId);
    // every input both seats really sent (the claimed end only triggers the check; the sim decides)
    const ate = Math.min(in0.length, in1.length);
    const req = { kind: 'luta', slugs: L.bonecos, semente: L.semente, in0: b64(in0.subarray(0, ate)), in1: b64(in1.subarray(0, ate)), matchId };
    let r;
    try {
      if (this.env?.GOLF) {
        const stub = this.env.GOLF.get(this.env.GOLF.idFromName(roomId));
        r = await (await stub.fetch('https://golf/sim', { method: 'POST', body: JSON.stringify(req) })).json();
      } else r = apurar(L.bonecos, L.semente, in0.subarray(0, ate), in1.subarray(0, ate));
    } catch (e) { console.error('luta:apurar', e); r = null; }
    return this.withGame(roomId, () => {
      const cur = this.gameGet(roomId);
      if (!cur || cur.matchId !== matchId || cur.luta?.etapa !== 'apurando') return;
      console.log(JSON.stringify({ ev: 'luta:apurada', acabou: r?.acabou, vencedor: r?.vencedor, quadro: r?.quadro, fim: L.fim, metricas: cur.luta.metricas }));
      const ids = cur.seats.map((s) => s.userId);
      if (r && !r.acabou && Date.now() < cur.luta.inicio + Math.ceil((MAX_QUADROS / 60) * 1000)) {
        // somebody said "it's over" and it isn't: the fight goes on (inputs were accepted meanwhile)
        cur.luta.etapa = 'luta'; cur.luta.fim = [null, null]; cur.luta.fimAt = 0; cur.luta.falsos = (cur.luta.falsos || 0) + 1;
        cur.luta.fimLivre = Date.now() + this.gameT(Math.min(60_000, 10_000 * cur.luta.falsos));
        console.log(JSON.stringify({ ev: 'luta:fim-falso', quadro: r.quadro, falsos: cur.luta.falsos }));
        return this.gameSet(roomId, cur);
      }
      if (!r || !r.acabou) return this.gameFinish(roomId, cur, { how: 'inconclusiva' });
      if (r.vencedor === 2) return this.gameFinish(roomId, cur, { draw: true, how: 'empate' });
      return this.gameFinish(roomId, cur, { winners: [ids[r.vencedor]], how: `${r.rounds[0]} x ${r.rounds[1]}` });
    });
  },

  // One batch of a fighter's own inputs. Synchronous on purpose: no other event runs in between.
  lutaInput(att, me, d) {
    const t = this.gameGet(d.roomId);
    if (!t || t.game !== 'luta' || t.phase !== 'playing' || (t.luta?.etapa !== 'luta' && t.luta?.etapa !== 'apurando') || d.matchId !== t.matchId) return { ok: false, error: 'fora da luta' };
    const assento = t.seats.findIndex((s) => s.userId === me.id && s.sid === att.sid);
    if (assento < 0) return { ok: false, error: 'Você não está nesta luta' };
    // own brake: ~30 batches/s are normal, a loop is not
    const bk = (this._lutaRl ||= new Map()), now = Date.now();
    if (bk.size > 200) for (const [k, v] of bk) if (now - v.at > 60_000) bk.delete(k);
    const s = bk.get(att.sid) || { tok: 60, at: now };
    s.tok = Math.min(60, s.tok + ((now - s.at) / 1000) * 45); s.at = now; bk.set(att.sid, s);
    if (s.tok < 1) return { ok: false, error: 'lotes demais' };
    s.tok -= 1;
    const de = d.de, bytes = d.bytes;
    if (!Number.isInteger(de) || de < 0 || !Array.isArray(bytes) || !bytes.length || bytes.length > LOTE_MAX || !bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)) return { ok: false, error: 'lote inválido' };
    const rt = this.lutaRt(t.matchId), ultimo = rt.ultimo[assento];
    const ate = de + bytes.length - 1;
    if (ate >= MAX_QUADROS) return { ok: false, error: 'luta longa demais' };
    const esperado = Math.floor(((now - t.luta.inicio) * 60) / 1000);
    if (ate > esperado + FOLGA_FUTURO) return { ok: false, error: 'quadro do futuro', ate: ultimo };
    if (de > ultimo + 1) return { ok: false, error: 'buraco', ate: ultimo };
    const rec = rt.recente[assento];
    for (let f = de; f <= Math.min(ate, ultimo); f++) {
      if (rec.has(f) && rec.get(f) !== bytes[f - de]) return { ok: false, error: 'lote diferente do já recebido', ate: ultimo };
    }
    if (ate <= ultimo) return { ok: true, ate: ultimo };          // a resend after a reconnect: nothing new
    const novoDe = ultimo + 1, novos = bytes.slice(novoDe - de);
    rt.pend[assento].push(...novos);
    novos.forEach((b, i) => rec.set(novoDe + i, b));
    if (rec.size > 256) for (const f of rec.keys()) { if (f < ate - 200) rec.delete(f); else break; }
    rt.ultimo[assento] = ate; rt.lastAt[assento] = now;
    if (now - rt.gravadoAt >= BLOCO_MS) this.lutaGravar(t.matchId);
    const cs = Array.isArray(d.cs) ? d.cs.filter((x) => Array.isArray(x) && Number.isInteger(x[0]) && Number.isInteger(x[1])).slice(0, 4) : [];
    const out = { roomId: d.roomId, matchId: t.matchId, assento, de: novoDe, bytes: novos, atual: Math.max(0, Math.min(MAX_QUADROS, d.atual | 0)), vant: Math.max(-64, Math.min(64, d.vant | 0)), cs };   // relayed metadata stays in a sane window
    const outro = t.seats[1 - assento];
    for (const p of this.voiceList(d.roomId)) {
      if (p.socketId === att.sid) continue;
      if (p.socketId !== outro.sid && !verOk(p.ver)) continue;
      this.toSid(p.socketId, 'luta:frames', out);
    }
    return { ok: true, ate };
  },
};

export const lutaVerOk = verOk;

export function lutaHandlers(H, guard) {
  return {
    'game:input': H(function ({ att, me, d }) {
      const g = guard(this, att, d);
      if (g) return g;
      if (!verOk(att.ver)) return { ok: false, error: 'Atualize o Bando pra lutar' };
      return this.lutaInput(att, me, d);
    }),
    // Everything logged so far for this fight: a spectator who joined mid-fight, or a fighter back from a
    // reconnect (also says up to which tick the server holds each seat, to resend from there).
    'luta:log': H(function ({ att, d }) {
      const g = guard(this, att, d);
      if (g) return g;
      const t = this.gameGet(d.roomId);
      if (!t || t.game !== 'luta' || t.matchId !== d.matchId || !t.luta) return { ok: false, error: 'fora da luta' };
      // a few per socket: it reads the whole fight (a rejoin or a late spectator needs it once)
      const lim = (this._lutaLogRl ||= new Map()), agora = Date.now(), q = lim.get(att.sid) || { tok: 4, at: agora };
      q.tok = Math.min(4, q.tok + (agora - q.at) / 5000); q.at = agora; lim.set(att.sid, q);
      if (lim.size > 200) for (const [k, v] of lim) if (agora - v.at > 60_000) lim.delete(k);
      if (q.tok < 1) return { ok: false, error: 'devagar' };
      q.tok -= 1;
      const [a, b] = this.lutaEntradas(t.matchId);
      const rt = this.lutaRt(t.matchId);
      return { ok: true, in0: b64(a), in1: b64(b), ultimo: rt.ultimo };
    }),
  };
}
