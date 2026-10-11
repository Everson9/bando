// Fighting game simulation (plan .specs/planos/jogo-luta.md). Deterministic and shared: both players'
// PCs, the spectators and the server (re-simulation for the ranking) run this exact code.
//
// DETERMINISM RULES (the synctest in test/luta-sim.js enforces them):
// - The whole match state is one Int32Array (`novoEstado`). Nothing else may influence `step`.
// - Integers only: positions are world pixels x100 (FP). Every arithmetic result goes through `| 0`;
//   divisions are explicit and truncated. No floats, no Math.random, no clock, no object key order.
// - Fixed order: player 0 before player 1, and hits are decided from the positions before anybody
//   reacts, so two hits on the same tick both land (a trade).
// - `step` may push presentation events (sounds, sparks) into `ev`; they never feed back into the state.
//
// Input byte per tick: bit 0 up, 1 down, 2 left, 3 right, 4 punch, 5 heavy punch, 6 kick, 7 special.
import { MOVES, JAB, HEAVY, KICK, SWEEP, JKICK, PERSONAGEM_PADRAO, PERSONAGENS, ESPECIAIS } from './golpes.js';

export const UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8, LP = 16, HP = 32, KK = 64, SP = 128;
export const FP = 100;
export const STAGE_W = 2304;            // world pixels (1536 px stage art drawn at 1.5x)
export const CAM_W = 1600;              // world pixels the camera shows
export const ROUND_TICKS = 60 * 60;
export const ROUNDS_TO_WIN = 2;
export const MAX_ROUNDS = 3;

// global slots
// CINE: the cinematic super playing (its move id, 0 = none), CINEF its tick, CINEP who does it
export const G = { FRAME: 0, PHASE: 1, PHASEF: 2, TIMER: 3, ROUND: 4, WINS0: 5, WINS1: 6, HITSTOP: 7, RNG: 8, WINNER: 9, ROUNDWIN: 10, CINE: 11, CINEF: 12, CINEP: 13 };
const G_SIZE = 16;
// per fighter slots
export const F = { X: 0, Y: 1, VX: 2, VY: 3, FACE: 4, HP: 5, METER: 6, ST: 7, STF: 8, STUN: 9, MOVE: 10, HIT: 11, COMBO: 12, PREV: 13, PB_LP: 14, PB_HP: 15, PB_K: 16, PB_SP: 17, INVUL: 18, AIRATK: 19, SLIDE: 20, MHIT: 21, MANA: 22, TAP_L: 23, TAP_R: 24, DASHDIR: 25, DASHAT: 26 };
const F_SIZE = 32;
export const fb = (p) => G_SIZE + p * F_SIZE;
// projectiles (specials): a few slots after the fighters
export const PJ = { ON: 0, DONO: 1, MOVE: 2, X: 3, Y: 4, VX: 5, VIDA: 6, T: 7 };
export const PJ_N = 4;
const PJ_SIZE = 8, PJ_BASE = G_SIZE + 2 * F_SIZE;
export const pj = (i) => PJ_BASE + i * PJ_SIZE;
export const SIZE = PJ_BASE + PJ_N * PJ_SIZE;

export const PH = { INTRO: 0, FIGHT: 1, KO: 2, END: 3 };
export const ST = { IDLE: 0, WALKF: 1, WALKB: 2, CROUCH: 3, JUMP: 4, ATTACK: 5, BLOCK_S: 6, BLOCK_C: 7, HIT_HI: 8, HIT_LO: 9, KD: 10, KO: 11, INTRO: 12, WIN: 13, LAND: 14, DASH: 15, BACKDASH: 16 };

const INTRO_TICKS = 100, KO_TICKS = 170, BUFFER = 6, PREJUMP = 4, LANDING = 4;
const JUMP_VY = 3100, GRAVITY = 140, JUMP_VX = 950;
// dash: double tap forward / back; mana: what the specials spend, refilled over time
const DASH_TAP = 12, DASH_TICKS = 16, DASH_VX = 1900, BACKDASH_TICKS = 16, BACKDASH_VX = 1300, BACKDASH_INVUL = 7;
export const MANA_MAX = 1000;
const MANA_REGEN = 2;
const KD_FALL = 18, KD_LIE = 30, KD_UP = 16, WAKE_INVUL = 10;
const METER_MAX = 1000;

export function personagem(slug) {
  const p = Object.assign({}, PERSONAGEM_PADRAO, PERSONAGENS[slug] || {}, { especiais: ESPECIAIS[slug] || null });
  p.andarFrente = ((p.andarFrente * 6) / 5) | 0; p.andarTras = ((p.andarTras * 6) / 5) | 0;   // owner, 11/10: walking felt slow
  return p;
}

// ctx = { dados: [boxesP0, boxesP1], params: [personagem(slug0), personagem(slug1)] }
export function novoEstado(ctx, semente = 1) {
  const s = new Int32Array(SIZE);
  s[G.RNG] = semente | 0 || 1;
  s[G.ROUND] = 1;
  s[G.WINNER] = -1;
  s[G.ROUNDWIN] = -1;
  iniciarRound(s, ctx);
  return s;
}

function iniciarRound(s, ctx) {
  s[G.PHASE] = PH.INTRO; s[G.PHASEF] = 0; s[G.TIMER] = ROUND_TICKS; s[G.HITSTOP] = 0; s[G.ROUNDWIN] = -1; s[G.CINE] = 0; s[G.CINEF] = 0;
  s.fill(0, PJ_BASE, SIZE);
  for (let p = 0; p < 2; p++) {
    const b = fb(p), meter = s[b + F.METER];
    s.fill(0, b, b + F_SIZE);
    s[b + F.X] = ((STAGE_W >> 1) + (p ? 260 : -260)) * FP;
    s[b + F.FACE] = p ? -1 : 1;
    s[b + F.HP] = ctx.params[p].vida;
    s[b + F.METER] = meter;
    s[b + F.MANA] = MANA_MAX;
    s[b + F.ST] = ST.INTRO;
    s[b + F.PB_LP] = s[b + F.PB_HP] = s[b + F.PB_K] = s[b + F.PB_SP] = -1000;
  }
}

// ---- art frame for a fighter (shared with the view and with hit detection) ----
// returns [action, index 0-5, mirrored-walk flag]
export function arte(s, p) {
  if (s[G.CINE]) return arteCine(s, p);
  const b = fb(p), st = s[b + F.ST], f = s[b + F.STF];
  switch (st) {
    case ST.IDLE: return ['idle', ((f / 5) | 0) % 6];
    case ST.WALKF: return ['andar', ((f / 5) | 0) % 6];
    case ST.WALKB: return ['andar', 5 - (((f / 5) | 0) % 6)];
    case ST.CROUCH: return ['defesa-dano', 0];
    case ST.BLOCK_C: return ['defesa-dano', 1];
    case ST.BLOCK_S: return ['defesa-dano', 2];
    case ST.HIT_HI: return ['defesa-dano', 3];
    case ST.HIT_LO: return ['defesa-dano', 4];
    case ST.LAND: return ['pulo', 5];
    case ST.DASH: return ['andar', ((f / 2) | 0) % 6];
    case ST.BACKDASH: return ['pulo', f < 10 ? 1 : 5];
    case ST.JUMP: {
      if (s[b + F.MOVE]) return moveArte(s, b);
      if (f < PREJUMP) return ['pulo', 0];
      const vy = s[b + F.VY];
      if (f < PREJUMP + 4) return ['pulo', 1];
      if (vy > 800) return ['pulo', 2];
      if (vy > -800) return ['pulo', 3];
      return ['pulo', 4];
    }
    case ST.ATTACK: return moveArte(s, b);
    case ST.KD: case ST.KO: {
      if (f < KD_FALL) return ['nocaute', ((f * 3) / KD_FALL) | 0];
      if (st === ST.KO || f < KD_FALL + KD_LIE) return ['nocaute', 3];
      return ['nocaute', f < KD_FALL + KD_LIE + (KD_UP >> 1) ? 4 : 5];
    }
    case ST.INTRO: return ['intro-vitoria', Math.min(2, (f / 10) | 0)];
    case ST.WIN: return ['intro-vitoria', 3 + Math.min(2, (f / 10) | 0)];
  }
  return ['idle', 0];
}

// the cinematic: the attacker plays its 12 scene frames (super2-a then super2-b), the victim its comic reactions
const ultimo = (lst, f, padrao) => { let v = padrao; for (const [t, x] of lst) { if (t <= f) v = x; else break; } return v; };
function arteCine(s, p) {
  const c = MOVES[s[G.CINE]].cine, f = s[G.CINEF];
  if (p === s[G.CINEP]) {
    const i = c.quadros ? ultimo(c.quadros, f, 0) : Math.min(11, ((f * 12) / c.dur) | 0);
    return [i < 6 ? 'super2-a' : 'super2-b', i % 6];
  }
  return ['dano-super', ultimo(c.reacao, f, 0)];
}

function moveArte(s, b) {
  const m = MOVES[s[b + F.MOVE]], f = s[b + F.STF];
  if (m.quadros) return [m.arte[0], Math.min(5, ((f * 6) / (m.startup + m.active + m.recovery)) | 0)];
  const i = f < m.startup ? 1 : f < m.startup + m.active ? 2 : 3;
  return [m.arte[0], m.arte[i]];
}

// ---- boxes in world FP (screen-down y: 0 = floor, negative = up) ----
function caixas(s, p, ctx, tipo) {
  const b = fb(p);
  const [acao, i] = arte(s, p);
  const q = ctx.dados[p].quadros[acao];
  const lst = q && q[i] && q[i][tipo];
  if (!lst || !lst.length) return null;
  const face = s[b + F.FACE], px = s[b + F.X], py = -s[b + F.Y];
  const out = [];
  for (const [x, y, w, h] of lst) {
    const x0 = face > 0 ? x : -(x + w);
    out.push([px + x0 * FP, py + y * FP, w * FP, h * FP]);
  }
  return out;
}

// explicit hitbox of a special (art px from the pivot, facing right) -> world FP
function caixaGolpe(s, p, lst) {
  const b = fb(p), face = s[b + F.FACE], px = s[b + F.X], py = -s[b + F.Y];
  return lst.map(([x, y, w, h]) => [px + (face > 0 ? x : -(x + w)) * FP, py + y * FP, w * FP, h * FP]);
}

const sobrepoe = (a, c) => a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3];

// ---- input helpers ----
const frente = (s, b, inp) => (s[b + F.FACE] > 0 ? inp & RIGHT : inp & LEFT) !== 0;
const tras = (s, b, inp) => (s[b + F.FACE] > 0 ? inp & LEFT : inp & RIGHT) !== 0;

function registrarBotoes(s, b, inp) {
  const prev = s[b + F.PREV], fr = s[G.FRAME];
  if (inp & LP && !(prev & LP)) s[b + F.PB_LP] = fr;
  if (inp & HP && !(prev & HP)) s[b + F.PB_HP] = fr;
  if (inp & KK && !(prev & KK)) s[b + F.PB_K] = fr;
  if (inp & SP && !(prev & SP)) s[b + F.PB_SP] = fr;
  // a second tap of the same side within DASH_TAP ticks asks for a dash that way
  if (inp & LEFT && !(prev & LEFT)) { if (fr - s[b + F.TAP_L] <= DASH_TAP) { s[b + F.DASHDIR] = -1; s[b + F.DASHAT] = fr; } s[b + F.TAP_L] = fr; }
  if (inp & RIGHT && !(prev & RIGHT)) { if (fr - s[b + F.TAP_R] <= DASH_TAP) { s[b + F.DASHDIR] = 1; s[b + F.DASHAT] = fr; } s[b + F.TAP_R] = fr; }
  s[b + F.PREV] = inp;
}
const apertou = (s, b, slot) => s[G.FRAME] - s[b + slot] <= BUFFER;
const consumir = (s, b, slot) => { s[b + slot] = -1000; };

function mudar(s, b, st) { s[b + F.ST] = st; s[b + F.STF] = 0; }

function iniciarGolpe(s, b, id, ev, p, prm) {
  s[b + F.MOVE] = id; s[b + F.HIT] = 0; s[b + F.MHIT] = 0;
  const m = MOVES[id];
  if (m.custo) s[b + F.METER] = Math.max(0, s[b + F.METER] - m.custo);
  if (m.invul) s[b + F.INVUL] = m.invul;
  if (m.barra) s[b + F.METER] = Math.min(METER_MAX, s[b + F.METER] + m.barra);
  if (m.cura && prm) s[b + F.HP] = Math.min(prm.vida, s[b + F.HP] + m.cura);
  if (m.super && ev) ev.push({ f: s[G.FRAME], t: 'super', p, m: id });
  if (id !== JKICK) { mudar(s, b, ST.ATTACK); s[b + F.VX] = 0; } else { s[b + F.STF] = 0; s[b + F.AIRATK] = 1; }
  if (ev) ev.push({ f: s[G.FRAME], t: 'golpe', p, m: id });
}

// Ground fighter that can act: attacks first, then jump, crouch, walk.
function agirNoChao(s, b, inp, ev, p, prm) {
  const baixo = (inp & DOWN) !== 0;
  if (apertou(s, b, F.PB_SP)) {
    consumir(s, b, F.PB_SP);
    const e = prm.especiais;
    if (e) {
      if (e.super && s[b + F.METER] >= METER_MAX && ((inp & HP) || apertou(s, b, F.PB_HP))) { consumir(s, b, F.PB_HP); return iniciarGolpe(s, b, e.super, ev, p, prm); }
      const id = frente(s, b, inp) && e.esp2 ? e.esp2 : e.esp1;
      if (id) {
        const custo = MOVES[id].mana || 0;
        if (s[b + F.MANA] < custo) { if (ev) ev.push({ f: s[G.FRAME], t: 'sem-mana', p }); }
        else { s[b + F.MANA] -= custo; return iniciarGolpe(s, b, id, ev, p, prm); }
      }
    }
  }
  if (apertou(s, b, F.PB_HP)) { consumir(s, b, F.PB_HP); return iniciarGolpe(s, b, HEAVY, ev, p); }
  if (apertou(s, b, F.PB_K)) { consumir(s, b, F.PB_K); return iniciarGolpe(s, b, baixo ? SWEEP : KICK, ev, p); }
  if (apertou(s, b, F.PB_LP)) { consumir(s, b, F.PB_LP); return iniciarGolpe(s, b, JAB, ev, p); }
  if (s[b + F.DASHDIR] && s[G.FRAME] - s[b + F.DASHAT] <= 2) {
    const adiante = s[b + F.DASHDIR] === s[b + F.FACE];
    s[b + F.DASHDIR] = 0;
    if (adiante) { mudar(s, b, ST.DASH); s[b + F.VX] = DASH_VX * s[b + F.FACE]; }
    else { mudar(s, b, ST.BACKDASH); s[b + F.VX] = -BACKDASH_VX * s[b + F.FACE]; s[b + F.INVUL] = BACKDASH_INVUL; }
    if (ev) ev.push({ f: s[G.FRAME], t: 'dash', p });
    return;
  }
  if (inp & UP) {
    mudar(s, b, ST.JUMP); s[b + F.MOVE] = 0; s[b + F.AIRATK] = 0;
    s[b + F.VX] = frente(s, b, inp) ? JUMP_VX * s[b + F.FACE] : tras(s, b, inp) ? -JUMP_VX * s[b + F.FACE] : 0;
    return;
  }
  const st = s[b + F.ST];
  if (baixo) { if (st !== ST.CROUCH) mudar(s, b, ST.CROUCH); s[b + F.VX] = 0; return; }
  if (frente(s, b, inp)) { if (st !== ST.WALKF) mudar(s, b, ST.WALKF); s[b + F.VX] = prm.andarFrente * s[b + F.FACE]; return; }
  if (tras(s, b, inp)) { if (st !== ST.WALKB) mudar(s, b, ST.WALKB); s[b + F.VX] = -prm.andarTras * s[b + F.FACE]; return; }
  if (st !== ST.IDLE) mudar(s, b, ST.IDLE);
  s[b + F.VX] = 0;
}

const livre = (st) => st === ST.IDLE || st === ST.WALKF || st === ST.WALKB || st === ST.CROUCH;

function atualizarLutador(s, p, inp, ctx, ev) {
  const b = fb(p), prm = ctx.params[p];
  registrarBotoes(s, b, inp);
  const st = s[b + F.ST];
  s[b + F.STF] = (s[b + F.STF] + 1) | 0;
  if (s[b + F.INVUL] > 0) s[b + F.INVUL]--;
  const luta = s[G.PHASE] === PH.FIGHT;
  if (luta && s[b + F.MANA] < MANA_MAX) s[b + F.MANA] = Math.min(MANA_MAX, s[b + F.MANA] + MANA_REGEN);

  switch (st) {
    case ST.INTRO: case ST.WIN: s[b + F.VX] = 0; return;
    case ST.ATTACK: {
      const m = MOVES[s[b + F.MOVE]], fa = s[b + F.STF];
      if (m.avanca) s[b + F.VX] = fa >= m.startup && fa < m.startup + m.active ? m.avanca * s[b + F.FACE] : 0;
      if (m.proj && fa === m.proj.em) lancarProjetil(s, p, s[b + F.MOVE], ev);
      if (s[b + F.STF] >= m.startup + m.active + m.recovery) { s[b + F.MOVE] = 0; mudar(s, b, ST.IDLE); if (luta) agirNoChao(s, b, inp, ev, p, prm); }
      return;
    }
    case ST.JUMP: {
      const f = s[b + F.STF];
      if (f === PREJUMP) s[b + F.VY] = JUMP_VY;
      if (f > PREJUMP) {
        if (luta && !s[b + F.AIRATK] && (apertou(s, b, F.PB_K) || apertou(s, b, F.PB_LP) || apertou(s, b, F.PB_HP))) {
          consumir(s, b, F.PB_K); consumir(s, b, F.PB_LP); consumir(s, b, F.PB_HP);
          s[b + F.MOVE] = JKICK; s[b + F.HIT] = 0; s[b + F.AIRATK] = 1; s[b + F.SLIDE] = f; // SLIDE keeps when the air attack began
          if (ev) ev.push({ f: s[G.FRAME], t: 'golpe', p, m: JKICK });
        }
        if (s[b + F.MOVE] === JKICK && f - s[b + F.SLIDE] >= MOVES[JKICK].startup + MOVES[JKICK].active) s[b + F.MOVE] = 0;
        s[b + F.VY] = (s[b + F.VY] - GRAVITY) | 0;
        s[b + F.Y] = (s[b + F.Y] + s[b + F.VY]) | 0;
        if (s[b + F.Y] <= 0 && s[b + F.VY] < 0) {
          s[b + F.Y] = 0; s[b + F.VY] = 0; s[b + F.VX] = 0; s[b + F.MOVE] = 0; s[b + F.SLIDE] = 0;
          mudar(s, b, ST.LAND);
          if (ev) ev.push({ f: s[G.FRAME], t: 'pousou', p });
        }
      }
      return;
    }
    case ST.DASH: case ST.BACKDASH: {
      // fast start, then it slows down (integer decay); back to free when it ends
      s[b + F.VX] = ((s[b + F.VX] * 88) / 100) | 0;
      if (s[b + F.STF] >= (st === ST.DASH ? DASH_TICKS : BACKDASH_TICKS)) { s[b + F.VX] = 0; mudar(s, b, ST.IDLE); if (luta) agirNoChao(s, b, inp, ev, p, prm); }
      return;
    }
    case ST.LAND:
      if (s[b + F.STF] >= LANDING) { mudar(s, b, ST.IDLE); if (luta) agirNoChao(s, b, inp, ev, p, prm); }
      return;
    case ST.BLOCK_S: case ST.BLOCK_C: case ST.HIT_HI: case ST.HIT_LO:
      s[b + F.STUN]--;
      if (s[b + F.STUN] <= 0) { s[b + F.COMBO] = 0; mudar(s, b, ST.IDLE); if (luta) agirNoChao(s, b, inp, ev, p, prm); }
      return;
    case ST.KD: {
      const f = s[b + F.STF];
      if (s[b + F.Y] > 0 || s[b + F.VY] > 0) {          // knocked out of the air: fall
        s[b + F.VY] = (s[b + F.VY] - GRAVITY) | 0;
        s[b + F.Y] = (s[b + F.Y] + s[b + F.VY]) | 0;
        if (s[b + F.Y] <= 0) { s[b + F.Y] = 0; s[b + F.VY] = 0; }
      }
      if (f === KD_FALL && ev) ev.push({ f: s[G.FRAME], t: 'chao', p });
      if (f >= KD_FALL + KD_LIE + KD_UP) { s[b + F.COMBO] = 0; s[b + F.INVUL] = WAKE_INVUL; mudar(s, b, ST.IDLE); }
      return;
    }
    case ST.KO: {
      if (s[b + F.Y] > 0 || s[b + F.VY] > 0) {
        s[b + F.VY] = (s[b + F.VY] - GRAVITY) | 0;
        s[b + F.Y] = (s[b + F.Y] + s[b + F.VY]) | 0;
        if (s[b + F.Y] <= 0) { s[b + F.Y] = 0; s[b + F.VY] = 0; }
      }
      if (s[b + F.STF] === KD_FALL && ev) ev.push({ f: s[G.FRAME], t: 'chao', p });
      return;
    }
  }
  // free on the ground
  if (luta) agirNoChao(s, b, inp, ev, p, prm);
  else { s[b + F.VX] = 0; if (st !== ST.IDLE) mudar(s, b, ST.IDLE); }
}

// ---- hits ----
function golpeAtivo(s, b) {
  const id = s[b + F.MOVE];
  if (!id) return 0;
  const m = MOVES[id];
  if (m.proj || m.contra || !(m.caixa || !m.quadros)) return 0;   // projectile / counter / no hitbox: nothing to hit with
  const f = id === JKICK ? s[b + F.STF] - s[b + F.SLIDE] : s[b + F.STF];
  if (!(f >= m.startup && f < m.startup + m.active)) return 0;
  if (s[b + F.HIT] && !(m.multi && f - s[b + F.MHIT] >= m.multi)) return 0;
  return id;
}

function podeDefender(s, d, inp, nivel) {
  const st = s[d + F.ST];
  if (!(livre(st) || st === ST.BLOCK_S || st === ST.BLOCK_C)) return 0;
  if (!tras(s, d, inp)) return 0;
  const agachado = (inp & DOWN) !== 0;
  if (agachado) return nivel === 'pulo' ? 0 : ST.BLOCK_C;
  return nivel === 'baixo' ? 0 : ST.BLOCK_S;
}

// Decide hits of both players from the same snapshot, then apply (trades are possible).
function resolverGolpes(s, ctx, inps, ev) {
  const res = [null, null];
  for (let p = 0; p < 2; p++) {
    const a = fb(p), d = fb(1 - p);
    const id = golpeAtivo(s, a);
    if (!id) continue;
    const dst = s[d + F.ST];
    if (s[d + F.INVUL] > 0 || dst === ST.KO || (dst === ST.KD && s[d + F.STF] >= KD_FALL)) continue;
    const hit = MOVES[id].caixa ? caixaGolpe(s, p, MOVES[id].caixa) : caixas(s, p, ctx, 'hit'), hurt = caixas(s, 1 - p, ctx, 'hurt');
    if (!hit || !hurt) continue;
    let toca = false;
    for (const h of hit) for (const u of hurt) if (sobrepoe(h, u)) toca = true;
    if (!toca) continue;
    const m = MOVES[id];
    if (m.agarrao && (s[d + F.Y] > 0 || dst === ST.KD)) continue;     // a grab only catches someone on the ground
    if (contraAtivo(s, d)) { res[p] = { id, contra: true }; continue; }
    res[p] = { id, bloqueio: m.agarrao ? 0 : podeDefender(s, d, inps[1 - p], m.nivel) };
  }
  // plain hits first (trades included); a cinematic super starts after, only if its attacker is still up and
  // attacking (a super is invulnerable while it hits, so a real trade with one is rare, but the rule is symmetric)
  let stop = 0, cine = -1;
  for (let p = 0; p < 2; p++) {
    const r = res[p];
    if (!r) continue;
    if (MOVES[r.id].cine && !r.bloqueio && !r.contra) { if (cine < 0) cine = p; else cine = 2; continue; }
    const a = fb(p), d = fb(1 - p), m = MOVES[r.id];
    s[a + F.HIT] = 1; s[a + F.MHIT] = s[a + F.STF];
    const dir = s[d + F.X] > s[a + F.X] ? 1 : s[d + F.X] < s[a + F.X] ? -1 : s[a + F.FACE];
    if (r.contra) {                                     // the defender's counter answers: the attacker takes it
      const cid = s[d + F.MOVE];
      s[d + F.HIT] = 1;
      if (ev) ev.push({ f: s[G.FRAME], t: 'contra', p: 1 - p, m: cid });
      stop = Math.max(stop, aplicarGolpe(s, 1 - p, MOVES[cid], cid, 0, -dir, ev));
      continue;
    }
    stop = Math.max(stop, aplicarGolpe(s, p, m, r.id, r.bloqueio, dir, ev));
  }
  if (cine === 0 || cine === 1) {
    const a = fb(cine);
    if (s[a + F.ST] === ST.ATTACK && s[a + F.HP] > 0) { s[a + F.HIT] = 1; iniciarCine(s, cine, res[cine].id, ev); return; }
  }
  if (stop) s[G.HITSTOP] = stop;
}

// A fighter inside the active ticks of a counter move (and it has not answered yet).
function contraAtivo(s, d) {
  const id = s[d + F.MOVE];
  if (!id || s[d + F.ST] !== ST.ATTACK || s[d + F.HIT]) return false;
  const m = MOVES[id], f = s[d + F.STF];
  return !!m.contra && f >= m.startup && f < m.startup + m.active;
}

// One hit (a move or a projectile) of player pa on the other one. Returns the hitstop it causes.
function aplicarGolpe(s, pa, m, id, bloqueio, dir, ev) {
  const a = fb(pa), d = fb(1 - pa);
  const y = -s[d + F.Y] - 260 * FP;
  if (bloqueio) {
    mudar(s, d, bloqueio); s[d + F.STUN] = m.blockstun; s[d + F.VX] = 0;
    s[d + F.SLIDE] = m.push * dir;
    ganhar(s, a, (m.dmg / 4) | 0); ganhar(s, d, (m.dmg / 8) | 0);
    if (ev) ev.push({ f: s[G.FRAME], t: 'bloqueio', p: 1 - pa, m: id, x: s[d + F.X], y });
    return m.hitstop;
  }
  const combo = s[d + F.COMBO];
  const escala = 100 - 10 * Math.min(combo, 5);
  const dano = ((m.dmg * escala) / 100) | 0;
  s[d + F.HP] = Math.max(0, s[d + F.HP] - dano);
  s[d + F.COMBO] = combo + 1;
  s[d + F.MOVE] = 0;
  ganhar(s, a, (m.dmg / 2) | 0); ganhar(s, d, (m.dmg / 4) | 0);
  const noAr = s[d + F.Y] > 0;
  if (s[d + F.HP] === 0) {
    mudar(s, d, ST.KO); s[d + F.VX] = 0; s[d + F.SLIDE] = 1400 * dir; s[d + F.VY] = noAr ? 0 : 1600;
  } else if (m.derruba || noAr) {
    mudar(s, d, ST.KD); s[d + F.VX] = 0; s[d + F.SLIDE] = 900 * dir; if (!noAr) s[d + F.VY] = 0;
  } else {
    const baixo = m.nivel === 'baixo' || s[d + F.ST] === ST.CROUCH;
    mudar(s, d, baixo ? ST.HIT_LO : ST.HIT_HI); s[d + F.STUN] = m.hitstun; s[d + F.VX] = 0;
    s[d + F.SLIDE] = m.push * dir;
  }
  if (ev) ev.push({ f: s[G.FRAME], t: 'acerto', p: 1 - pa, m: id, dano, x: s[d + F.X], y, ko: s[d + F.HP] === 0, combo: s[d + F.COMBO] });
  return m.hitstop;
}

// ---- cinematic super (owner, 11/10): a clean catch freezes the fight into a scripted scene; the damage lands on
// the scene's beats and the victim is knocked down at the end. The clock stops meanwhile.
function iniciarCine(s, pa, id, ev) {
  const a = fb(pa), d = fb(1 - pa), c = MOVES[id].cine, face = s[a + F.FACE];
  s[G.CINE] = id; s[G.CINEF] = 0; s[G.CINEP] = pa;
  s.fill(0, PJ_BASE, SIZE);                                   // the scene owns the screen: projectiles vanish
  for (const b of [a, d]) { s[b + F.VX] = 0; s[b + F.VY] = 0; s[b + F.Y] = 0; s[b + F.SLIDE] = 0; s[b + F.INVUL] = 0; }
  s[d + F.MOVE] = 0; s[d + F.COMBO] = 0; s[d + F.FACE] = -face;
  // the victim stands `dist` in front; against a wall the attacker steps back instead
  const dist = (c.dist || 230) * FP, lo = 140 * FP, hi = STAGE_W * FP - 140 * FP;
  let xd = s[a + F.X] + face * dist;
  if (xd < lo || xd > hi) { xd = Math.max(lo, Math.min(hi, xd)); s[a + F.X] = xd - face * dist; }
  s[d + F.X] = xd;
  if (ev) ev.push({ f: s[G.FRAME], t: 'cine', p: pa, m: id });
}
function passoCine(s, ctx, ev) {
  const id = s[G.CINE], c = MOVES[id].cine, pa = s[G.CINEP], a = fb(pa), d = fb(1 - pa);
  const f = s[G.CINEF] = (s[G.CINEF] + 1) | 0;
  for (const [t, dano] of c.golpes) {
    if (t !== f || s[d + F.HP] === 0) continue;
    s[d + F.HP] = Math.max(0, s[d + F.HP] - dano);
    ganhar(s, d, (dano / 4) | 0);
    if (ev) ev.push({ f: s[G.FRAME], t: 'acerto', p: 1 - pa, m: id, dano, x: s[d + F.X], y: -260 * FP, ko: s[d + F.HP] === 0, combo: 0, cine: 1 });
  }
  if (f < c.dur) return;
  // the end: the attacker recovers, the victim falls (knocked out when the scene emptied the bar)
  s[G.CINE] = 0; s[G.CINEF] = 0;
  s[a + F.MOVE] = 0; mudar(s, a, ST.LAND);
  const dir = s[d + F.X] > s[a + F.X] ? 1 : -1;
  if (s[d + F.HP] === 0) { mudar(s, d, ST.KO); s[d + F.SLIDE] = 1400 * dir; s[d + F.VY] = 1600; }
  else { mudar(s, d, ST.KD); s[d + F.SLIDE] = 900 * dir; s[d + F.VY] = 0; }
  if (ev) ev.push({ f: s[G.FRAME], t: 'cine-fim', p: pa, m: id });
}

// ---- projectiles ----
function lancarProjetil(s, p, id, ev) {
  const pr = MOVES[id].proj, b = fb(p);
  for (let i = 0; i < PJ_N; i++) {
    const q = pj(i);
    if (s[q + PJ.ON]) continue;
    s[q + PJ.ON] = 1; s[q + PJ.DONO] = p; s[q + PJ.MOVE] = id;
    s[q + PJ.X] = s[b + F.X] + s[b + F.FACE] * pr.x0 * FP; s[q + PJ.Y] = pr.y * FP;
    s[q + PJ.VX] = pr.vx * s[b + F.FACE]; s[q + PJ.VIDA] = pr.vida; s[q + PJ.T] = 0;
    if (ev) ev.push({ f: s[G.FRAME], t: 'projetil', p, m: id });
    return;
  }
}
function caixaProjetil(s, q) {
  const pr = MOVES[s[q + PJ.MOVE]].proj;
  return [s[q + PJ.X] - ((pr.w * FP) >> 1), -(s[q + PJ.Y] + pr.h * FP), pr.w * FP, pr.h * FP];
}
// moves, ages, clashes (two projectiles cancel) and hits; slots in order, decisions from one snapshot
function projeteis(s, ctx, inps, ativo, ev) {
  for (let i = 0; i < PJ_N; i++) {
    const q = pj(i);
    if (!s[q + PJ.ON]) continue;
    s[q + PJ.X] = (s[q + PJ.X] + s[q + PJ.VX]) | 0; s[q + PJ.VIDA]--; s[q + PJ.T]++;
    if (s[q + PJ.VIDA] <= 0 || s[q + PJ.X] < 0 || s[q + PJ.X] > STAGE_W * FP) s[q + PJ.ON] = 0;
  }
  for (let i = 0; i < PJ_N; i++) for (let j = i + 1; j < PJ_N; j++) {
    const a = pj(i), c = pj(j);
    if (s[a + PJ.ON] && s[c + PJ.ON] && s[a + PJ.DONO] !== s[c + PJ.DONO] && sobrepoe(caixaProjetil(s, a), caixaProjetil(s, c))) {
      // a shield (the blackboard) stops the other projectile and stays; two normal ones cancel
      const ea = MOVES[s[a + PJ.MOVE]].proj.escudo, ec = MOVES[s[c + PJ.MOVE]].proj.escudo;
      if (ea && ec) continue;
      if (!ea) s[a + PJ.ON] = 0;
      if (!ec) s[c + PJ.ON] = 0;
      if (ev) ev.push({ f: s[G.FRAME], t: 'choque', x: (s[a + PJ.X] + s[c + PJ.X]) >> 1, y: -s[a + PJ.Y] - 60 * FP });
    }
  }
  if (!ativo) return;
  let stop = 0, cine = -1, cineId = 0;
  for (let i = 0; i < PJ_N; i++) {
    const q = pj(i);
    if (!s[q + PJ.ON]) continue;
    const dono = s[q + PJ.DONO], d = fb(1 - dono), dst = s[d + F.ST];
    if (s[d + F.INVUL] > 0 || dst === ST.KO || (dst === ST.KD && s[d + F.STF] >= KD_FALL)) continue;
    const hurt = caixas(s, 1 - dono, ctx, 'hurt');
    if (!hurt) continue;
    const box = caixaProjetil(s, q);
    if (!hurt.some((u) => sobrepoe(box, u))) continue;
    const id = s[q + PJ.MOVE], pr = MOVES[id].proj;
    if (pr.escudo) continue;
    s[q + PJ.ON] = 0;
    if (contraAtivo(s, d)) { s[d + F.HIT] = 1; if (ev) ev.push({ f: s[G.FRAME], t: 'contra', p: 1 - dono, m: s[d + F.MOVE] }); continue; }
    const dir = s[q + PJ.VX] > 0 ? 1 : -1;
    const bq = podeDefender(s, d, inps[1 - dono], pr.nivel);
    if (MOVES[id].cine && !bq && cine < 0) { cine = dono; cineId = id; continue; }
    stop = Math.max(stop, aplicarGolpe(s, dono, pr, id, bq, dir, ev));
  }
  // a projectile that catches starts its scene after the other hits of the tick, if both are still standing
  if (cine >= 0 && s[fb(0) + F.HP] > 0 && s[fb(1) + F.HP] > 0) { iniciarCine(s, cine, cineId, ev); return; }
  if (stop) s[G.HITSTOP] = Math.max(s[G.HITSTOP], stop);
}

function ganhar(s, b, n) { s[b + F.METER] = Math.min(METER_MAX, s[b + F.METER] + n); }

// ---- movement, pushing, walls ----
function mover(s, ctx) {
  for (let p = 0; p < 2; p++) {
    const b = fb(p);
    let vx = s[b + F.VX];
    const slide = s[b + F.SLIDE];
    if (s[b + F.ST] !== ST.JUMP && slide) {            // knockback slide decays by 1/8 per tick
      vx = (vx + slide) | 0;
      const nx = slide - ((slide / 8) | 0);
      s[b + F.SLIDE] = Math.abs(nx) < 60 ? 0 : nx;
    }
    s[b + F.X] = (s[b + F.X] + vx) | 0;
  }
  // push boxes: keep the two bodies apart when they are at similar height
  const a = fb(0), c = fb(1);
  const half = ((ctx.dados[0].pushW + ctx.dados[1].pushW) >> 1) * FP;
  const dy = Math.abs(s[a + F.Y] - s[c + F.Y]);
  const dx = s[c + F.X] - s[a + F.X];
  if (dy < 200 * FP && Math.abs(dx) < half) {
    const over = half - Math.abs(dx);
    const lado = dx > 0 ? 1 : dx < 0 ? -1 : s[a + F.FACE];
    const h1 = over >> 1, h2 = over - h1;
    s[a + F.X] -= h1 * lado; s[c + F.X] += h2 * lado;
  }
  // camera width: they cannot be further apart than the screen
  const maxD = (CAM_W - 220) * FP;
  const d2 = s[c + F.X] - s[a + F.X];
  if (Math.abs(d2) > maxD) {
    const ex = Math.abs(d2) - maxD, e1 = ex >> 1, e2 = ex - e1, sg = d2 > 0 ? 1 : -1;
    s[a + F.X] += e1 * sg; s[c + F.X] -= e2 * sg;
  }
  // stage walls
  for (let p = 0; p < 2; p++) {
    const b = fb(p), w = (ctx.dados[p].pushW >> 1) * FP;
    if (s[b + F.X] < w) s[b + F.X] = w;
    if (s[b + F.X] > STAGE_W * FP - w) s[b + F.X] = STAGE_W * FP - w;
  }
  // face each other when free on the ground
  for (let p = 0; p < 2; p++) {
    const b = fb(p), o = fb(1 - p);
    if (livre(s[b + F.ST]) && s[b + F.Y] === 0) {
      const dd = s[o + F.X] - s[b + F.X];
      if (dd > 0) s[b + F.FACE] = 1; else if (dd < 0) s[b + F.FACE] = -1;
    }
  }
}

// ---- round flow ----
function fluxo(s, ctx, ev) {
  const fase = s[G.PHASE];
  s[G.PHASEF] = (s[G.PHASEF] + 1) | 0;
  if (fase === PH.INTRO) {
    if (s[G.PHASEF] >= INTRO_TICKS) {
      s[G.PHASE] = PH.FIGHT; s[G.PHASEF] = 0;
      for (let p = 0; p < 2; p++) mudar(s, fb(p), ST.IDLE);
      if (ev) ev.push({ f: s[G.FRAME], t: 'lute' });
    }
    return;
  }
  if (fase === PH.FIGHT) {
    s[G.TIMER] = Math.max(0, s[G.TIMER] - 1);
    const hp0 = s[fb(0) + F.HP], hp1 = s[fb(1) + F.HP];
    let w = -2;
    if (hp0 === 0 && hp1 === 0) w = 2;
    else if (hp1 === 0) w = 0;
    else if (hp0 === 0) w = 1;
    else if (s[G.TIMER] === 0) {
      // time over: higher hp share wins (cross-multiplied, integers)
      const a = hp0 * ctx.params[1].vida, c = hp1 * ctx.params[0].vida;
      w = a > c ? 0 : c > a ? 1 : 2;
      if (ev) ev.push({ f: s[G.FRAME], t: 'tempo' });
    }
    if (w !== -2) {
      s[G.PHASE] = PH.KO; s[G.PHASEF] = 0; s[G.ROUNDWIN] = w;
      if (w === 0 || w === 2) s[G.WINS0]++;
      if (w === 1 || w === 2) s[G.WINS1]++;
      if (ev && s[G.TIMER] > 0) ev.push({ f: s[G.FRAME], t: 'ko', p: w });
      // a round won without taking any damage
      if (ev && (w === 0 || w === 1) && s[fb(w) + F.HP] === ctx.params[w].vida) ev.push({ f: s[G.FRAME], t: 'perfeito', p: w });
    }
    return;
  }
  if (fase === PH.KO) {
    const w = s[G.ROUNDWIN];
    if (s[G.PHASEF] === 70) for (let p = 0; p < 2; p++) {
      const b = fb(p);
      if ((w === p) && s[b + F.ST] !== ST.KO) { mudar(s, b, ST.WIN); s[b + F.VX] = 0; s[b + F.SLIDE] = 0; }
    }
    if (s[G.PHASEF] >= KO_TICKS) {
      const w0 = s[G.WINS0], w1 = s[G.WINS1];
      const acabou = w0 >= ROUNDS_TO_WIN || w1 >= ROUNDS_TO_WIN || s[G.ROUND] >= MAX_ROUNDS;
      if (acabou) {
        s[G.PHASE] = PH.END; s[G.PHASEF] = 0;
        s[G.WINNER] = w0 > w1 ? 0 : w1 > w0 ? 1 : 2;
        if (ev) ev.push({ f: s[G.FRAME], t: 'fim', p: s[G.WINNER] });
      } else {
        s[G.ROUND]++;
        iniciarRound(s, ctx);
        if (ev) ev.push({ f: s[G.FRAME], t: 'round', n: s[G.ROUND] });
      }
    }
  }
}

// One 60 Hz tick. Mutates `s` in place.
export function step(s, in0, in1, ctx, ev) {
  if (s[G.PHASE] === PH.END) return;          // the match is over: the state freezes (both PCs end identical)
  s[G.FRAME] = (s[G.FRAME] + 1) | 0;
  if (s[G.HITSTOP] > 0) {                     // impact freeze: only the buttons are remembered
    s[G.HITSTOP]--;
    registrarBotoes(s, fb(0), in0 & 255); registrarBotoes(s, fb(1), in1 & 255);
    return;
  }
  if (s[G.CINE]) {                            // a cinematic super plays: nobody acts, the clock stops
    registrarBotoes(s, fb(0), in0 & 255); registrarBotoes(s, fb(1), in1 & 255);
    passoCine(s, ctx, ev);
    return;
  }
  const inps = [in0 & 255, in1 & 255];
  // in KO / intro nobody takes input
  const ativo = s[G.PHASE] === PH.FIGHT;
  atualizarLutador(s, 0, ativo ? inps[0] : 0, ctx, ev);
  atualizarLutador(s, 1, ativo ? inps[1] : 0, ctx, ev);
  mover(s, ctx);
  if (ativo) resolverGolpes(s, ctx, inps, ev);
  projeteis(s, ctx, inps, ativo, ev);
  fluxo(s, ctx, ev);
}

// FNV-1a over the state words (Math.imul keeps it in 32 bits on every machine).
export function checksum(s) {
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < s.length; i++) {
    let v = s[i];
    for (let k = 0; k < 4; k++) { h ^= v & 255; h = Math.imul(h, 0x01000193); v >>>= 8; }
  }
  return h >>> 0;
}

export function copiar(s) { return new Int32Array(s); }
