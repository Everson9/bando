// Pool rules (plan .specs/planos/sinuca.md, "regra de bar" with every edge case written down there).
// Pure functions on a JSON state, shared by the server (which applies them) and the app (which shows
// them). Modes: 'eight' (Bola 8), 'rotation' (Sinuquinha, balls 1-7), 'killer' (Mata-mata, 3 lives).
import { rackEight, rackRotation, rackKiller, respot, spotFree, FOOT, KILLER_SPOTS } from './pool-table.js';

export const MODES = { eight: { name: 'Bola 8', min: 2, max: 2 }, rotation: { name: 'Sinuquinha', min: 2, max: 2 }, killer: { name: 'Mata-mata', min: 2, max: 5 } };
export const LIVES = 3;
const SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];
const groupOf = (id) => (id >= 1 && id <= 7 ? 'solid' : id >= 9 && id <= 15 ? 'stripe' : null);
const other = (g) => (g === 'solid' ? 'stripe' : 'solid');

export function initPool(mode, players) {
  const st = { mode, order: [...players], turn: players[0], balls: {}, ballInHand: false, shotSeq: 0, shot: null, notice: null };
  if (mode === 'eight') Object.assign(st, { balls: rackEight(), groups: Object.fromEntries(players.map((u) => [u, null])), broken: false });
  else if (mode === 'rotation') Object.assign(st, { balls: rackRotation(), scores: Object.fromEntries(players.map((u) => [u, 0])) });
  else {
    const owner = Object.fromEntries(players.map((u, i) => [u, 21 + i]));
    Object.assign(st, { balls: rackKiller(players.length), owner, lives: Object.fromEntries(players.map((u) => [u, LIVES])) });
  }
  return st;
}
// The ball the player on turn strikes: the white, or their own ball in Mata-mata.
export const cueOf = (st, uid = st.turn) => (st.mode === 'killer' ? st.owner[uid] : 0);
const alive = (st) => (st.mode === 'killer' ? st.order.filter((u) => st.lives[u] > 0) : st.order);
function nextPlayer(st, from) {
  const live = alive(st);
  if (!live.length) return null;
  const i = st.order.indexOf(from);
  for (let k = 1; k <= st.order.length; k++) { const u = st.order[(i + k) % st.order.length]; if (live.includes(u)) return u; }
  return live[0];
}
const left = (st, ids) => ids.filter((id) => st.balls[id]);
// Where the white may be put with the ball in hand (anywhere free on the cloth).
export const placementOk = (st, pos) => spotFree(pos, st.balls, cueOf(st));
// What the player on turn must hit first (shown in the app; checked in applyShot).
export function target(st, uid = st.turn) {
  if (st.mode === 'rotation') return Math.min(...left(st, [1, 2, 3, 4, 5, 6, 7]));
  if (st.mode === 'eight') {
    const g = st.groups[uid];
    if (!g) return 'open';
    return left(st, g === 'solid' ? SOLIDS : STRIPES).length ? g : 8;
  }
  return 'others';
}

// The ball worth facing when a turn starts: the nearest one the player may hit first (any other ball
// when none of those is left). `from`: where the struck ball is (the white just put down in hand).
export function aimBall(st, uid = st.turn, from = null) {
  const cue = cueOf(st, uid), c = from || st.balls[cue];
  if (!c) return null;
  const t = target(st, uid);
  const legal = (id) => (typeof t === 'number' ? id === t : t === 'solid' || t === 'stripe' ? groupOf(id) === t : t === 'open' ? id !== 8 : true);
  let best = null;
  for (const want of [legal, () => true]) {
    let bd = Infinity;
    for (const [k, p] of Object.entries(st.balls)) {
      const id = Number(k);
      if (!p || id === cue || !want(id)) continue;
      const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
      if (d < bd) { bd = d; best = id; }
    }
    if (best != null) break;
  }
  return best;
}

// The stroke is over (sim = simulatePool's result): returns { st, foul, reason, end?: { winners, draw, how } }.
// end.how: a short Portuguese reason for the result notice.
export function applyShot(st0, sim, shooter = st0.turn) {
  const st = JSON.parse(JSON.stringify(st0));
  const pockets = sim.pocketed.map((p) => p.id);
  const cue = cueOf(st0, shooter);
  for (const [id, p] of Object.entries(sim.final)) st.balls[id] = p; // null = pocketed
  st.ballInHand = false;
  let foul = null, cont = false, end = null;
  if (st.mode === 'eight') {
    const g = st.groups[shooter], mine = g ? (g === 'solid' ? SOLIDS : STRIPES) : [];
    const mineLeftBefore = g ? left(st0, mine).length : 1;
    if (pockets.includes(0)) foul = 'a branca caiu';
    else if (sim.firstHit == null) foul = 'não acertou nenhuma bola';
    else if (st0.broken && !g && sim.firstHit === 8) foul = 'acertou a 8 primeiro';
    else if (st0.broken && g && mineLeftBefore > 0 && groupOf(sim.firstHit) !== g) foul = 'acertou primeiro a bola do outro';
    else if (st0.broken && g && mineLeftBefore === 0 && sim.firstHit !== 8) foul = 'tinha que acertar a 8 primeiro';
    if (pockets.includes(8)) {
      // The 8: on the break it wins (or loses with a foul); later only after clearing your group,
      // never together with your last ball, never with a foul.
      const win = !st0.broken ? !foul : !foul && g && mineLeftBefore === 0;
      const winners = win ? [shooter] : st.order.filter((u) => u !== shooter);
      end = { winners, draw: false, how: win ? 'encaçapou a 8' : 'a 8 caiu antes da hora' };
    } else {
      if (st0.broken && !g && !foul) {
        const firstOwn = sim.pocketed.find((p) => groupOf(p.id));
        if (firstOwn) {
          const mineG = groupOf(firstOwn.id);
          st.groups[shooter] = mineG;
          for (const u of st.order) if (u !== shooter) st.groups[u] = other(mineG);
          st.notice = `${mineG === 'solid' ? 'Lisas' : 'Listradas'}`;
        }
      }
      const myG = st.groups[shooter];
      cont = !foul && (st0.broken ? pockets.some((id) => myG && groupOf(id) === myG) || (!myG && pockets.some((id) => groupOf(id))) : pockets.some((id) => id !== 0));
    }
    st.broken = true;
  } else if (st.mode === 'rotation') {
    const tgt = target(st0);
    if (pockets.includes(0)) foul = 'a branca caiu';
    else if (sim.firstHit == null) foul = 'não acertou nenhuma bola';
    else if (sim.firstHit !== tgt) foul = `tinha que acertar a ${tgt} primeiro`;
    const objs = pockets.filter((id) => id !== 0);
    if (!foul) { st.scores[shooter] += objs.reduce((a, b) => a + b, 0); cont = objs.length > 0; }
    else {
      for (const u of st.order) if (u !== shooter) st.scores[u] += tgt;
      // Balls dropped on a foul come back (in number order) and don't score.
      for (const id of [...objs].sort((a, b) => a - b)) st.balls[id] = respot(FOOT, st.balls, id);
    }
    if (!left(st, [1, 2, 3, 4, 5, 6, 7]).length) {
      const top = Math.max(...st.order.map((u) => st.scores[u])), winners = st.order.filter((u) => st.scores[u] === top);
      end = winners.length > 1 ? { winners: [], draw: true, how: 'empate nos pontos' } : { winners, draw: false, how: 'mais pontos' };
    }
  } else {
    // Mata-mata: every dropped ball costs its owner a life; no contact costs the shooter one.
    const lost = {};
    if (sim.firstHit == null) { foul = 'não acertou ninguém'; lost[shooter] = 1; }
    for (const id of pockets) { const u = st.order.find((p) => st.owner[p] === id); if (u) lost[u] = (lost[u] || 0) + 1; }
    const wasAlive = alive(st0);
    for (const [u, n] of Object.entries(lost)) st.lives[u] = Math.max(0, st.lives[u] - n);
    for (const u of st.order) {
      const id = st.owner[u];
      if (st.lives[u] <= 0) st.balls[id] = null; // out: the ball leaves the table
      else if (!st.balls[id]) st.balls[id] = respot(KILLER_SPOTS[st.order.indexOf(u)], st.balls, id);
    }
    cont = !lost[shooter] && pockets.some((id) => id !== cue);
    const now = alive(st);
    if (now.length <= 1) end = now.length === 1 ? { winners: now, draw: false, how: 'último vivo' } : { winners: [], draw: true, how: 'todos caíram juntos', also: wasAlive };
    st.lost = lost; // who lost lives on this stroke (the app names them)
  }
  if (foul && st.mode !== 'killer') st.ballInHand = true;
  if (st.ballInHand && !st.balls[0]) st.balls[0] = null; // the next player places it
  if (!end) st.turn = cont && (st.mode !== 'killer' || st.lives[shooter] > 0) ? shooter : nextPlayer(st, shooter);
  return { st, foul, reason: foul, end };
}

// 45 s without a stroke (plan, Codex r2): a foul for Bola 8 / Sinuquinha, a life in Mata-mata.
export function applyTimeout(st0) {
  const st = JSON.parse(JSON.stringify(st0)), u = st.turn;
  let end = null;
  if (st.mode === 'killer') {
    st.lives[u] = Math.max(0, st.lives[u] - 1);
    if (st.lives[u] <= 0) st.balls[st.owner[u]] = null;
    const now = alive(st);
    if (now.length <= 1) end = { winners: now, draw: now.length === 0, how: 'tempo esgotado' };
  } else {
    if (st.mode === 'rotation') { const tgt = target(st); for (const p of st.order) if (p !== u) st.scores[p] += tgt; }
    st.ballInHand = true;
  }
  if (!end) st.turn = nextPlayer(st, u);
  return { st, foul: 'tempo esgotado', end };
}
// A player leaves mid-match (Mata-mata keeps going without them; the 2-player modes end).
export function applyLeave(st0, uid) {
  const st = JSON.parse(JSON.stringify(st0));
  if (st.mode !== 'killer') return { st, end: { winners: st.order.filter((u) => u !== uid), draw: false, how: 'saiu' } };
  st.lives[uid] = 0; st.balls[st.owner[uid]] = null;
  const now = alive(st);
  if (now.length <= 1) return { st, end: { winners: now, draw: now.length === 0, how: 'saiu' } };
  if (st.turn === uid) st.turn = nextPlayer(st, uid);
  return { st, end: null };
}
