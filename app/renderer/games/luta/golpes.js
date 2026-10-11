// Frame data of the fighting game (plan .specs/planos/jogo-luta.md). Everything here is part of the
// deterministic simulation: integers only, and any change here changes SIM_VER (both players and the
// server must run the same table).
//
// Times are in 60 Hz ticks. Damage is out of 1000 hp. Push is how far the defender slides, in world
// pixels x100 per tick at the start (it decays). `arte` is [action, art frame for startup, active, recovery].

export const MOVES = [
  null,
  // 1 jab: fast poke, low reward
  { nome: 'soco', arte: ['soco', 0, 1, 2], startup: 4, active: 3, recovery: 8, dmg: 40, hitstun: 14, blockstun: 9, push: 600, nivel: 'alto', hitstop: 5 },
  // 2 heavy punch: slow, big damage, more pushback
  { nome: 'soco-forte', arte: ['soco', 3, 4, 5], startup: 9, active: 4, recovery: 18, dmg: 95, hitstun: 20, blockstun: 14, push: 1000, nivel: 'alto', hitstop: 8 },
  // 3 kick: mid range
  { nome: 'chute', arte: ['chute', 0, 1, 2], startup: 6, active: 3, recovery: 12, dmg: 60, hitstun: 16, blockstun: 11, push: 800, nivel: 'alto', hitstop: 6 },
  // 4 sweep (down + kick): low, knocks down, punishable on block
  { nome: 'rasteira', arte: ['chute', 3, 4, 5], startup: 8, active: 4, recovery: 22, dmg: 70, hitstun: 0, blockstun: 12, push: 700, nivel: 'baixo', hitstop: 7, derruba: true },
  // 5 jump kick: hits standing-block only (crouch block does not stop it)
  { nome: 'chute-pulo', arte: ['chute', 1, 1, 1], startup: 3, active: 12, recovery: 0, dmg: 70, hitstun: 18, blockstun: 12, push: 700, nivel: 'pulo', hitstop: 6 },
];

export const JAB = 1, HEAVY = 2, KICK = 3, SWEEP = 4, JKICK = 5;

// ---- specials (phase 3). Same fields as above, plus:
//   quadros: the 6 art frames of the special's folder are spread over the whole move
//   caixa:   explicit hitbox for the active ticks (art px from the pivot, facing right) instead of the art's
//   proj:    spawns a projectile at tick `em`: { tipo (art), vx (px x100/tick), w, h, y (height of the box
//            bottom above the floor, px), vida (ticks), dmg, nivel, hitstun, blockstun, push, derruba }
//   avanca:  forward speed while active (dash), px x100 per tick
//   custo:   meter spent (super = 1000);  invul: ticks of invulnerability from the start
//   multi:   the hitbox may hit again every N ticks while active (super flurries)
const ESP = (o) => Object.assign({ nivel: 'alto', hitstop: 6, push: 700, blockstun: 12, hitstun: 18, dmg: 0 }, o);
MOVES[6] = ESP({ nome: 'laco', arte: ['laco'], quadros: true, startup: 14, active: 8, recovery: 20, dmg: 80, hitstun: 0, derruba: true,
  caixa: [[60, -300, 330, 70]], hitstop: 8 });
MOVES[7] = ESP({ nome: 'pisada-piseiro', arte: ['pisada-piseiro'], quadros: true, startup: 16, active: 4, recovery: 22,
  proj: { em: 16, tipo: 'onda-chao', vx: 900, w: 150, h: 70, y: 0, vida: 70, dmg: 70, nivel: 'baixo', hitstun: 18, blockstun: 12, push: 700 } });
MOVES[8] = ESP({ nome: 'super-vaquejada', arte: ['super-vaquejada'], quadros: true, startup: 18, active: 36, recovery: 24, dmg: 70, hitstun: 22,
  caixa: [[0, -380, 260, 380]], avanca: 1400, custo: 1000, invul: 24, multi: 9, hitstop: 7, super: true });
MOVES[9] = ESP({ nome: 'alfaia', arte: ['alfaia'], quadros: true, startup: 15, active: 4, recovery: 18,
  proj: { em: 15, tipo: 'onda-sonora', vx: 1100, w: 120, h: 160, y: 150, vida: 80, dmg: 65, nivel: 'alto', hitstun: 18, blockstun: 12, push: 800 } });
MOVES[10] = ESP({ nome: 'caranguejo', arte: ['caranguejo'], quadros: true, startup: 20, active: 4, recovery: 24,
  proj: { em: 20, tipo: 'caranguejo', vx: 420, w: 110, h: 80, y: 0, vida: 200, dmg: 55, nivel: 'baixo', hitstun: 22, blockstun: 14, push: 500 } });
MOVES[11] = ESP({ nome: 'super-manguebeat', arte: ['super-manguebeat'], quadros: true, startup: 20, active: 40, recovery: 22, dmg: 65, hitstun: 20,
  caixa: [[-80, -420, 620, 420]], custo: 1000, invul: 26, multi: 12, hitstop: 7, super: true, derrubaNoFim: true });

// Which special each button does, per fighter: esp1 = Especial, esp2 = forward + Especial, super = Especial +
// heavy punch with a full meter. Fighters without an entry have no specials yet.
export const ESPECIAIS = {
  'joao-gomes': { esp1: 6, esp2: 7, super: 8 },
  'chico-science': { esp1: 9, esp2: 10, super: 11 },
};

// Per character: walk speeds (px x100 per tick), max hp. Everyone starts equal; tuning comes with testing.
export const PERSONAGEM_PADRAO = { andarFrente: 520, andarTras: 420, vida: 1000 };
// Archetypes from the art guide: the big ones are slow and tough, the technical ones quick and lighter.
export const PERSONAGENS = {
  'joao-gomes': { andarFrente: 560, andarTras: 440 },
  'chico-science': { andarFrente: 540, andarTras: 440 },
  balestrin: { andarFrente: 430, andarTras: 360, vida: 1150 },
  'peter-griffin': { andarFrente: 420, andarTras: 350, vida: 1200 },
  cariani: { andarFrente: 500, andarTras: 420, vida: 1050 },
  keanu: { andarFrente: 580, andarTras: 470 },
  'ryan-gosling': { andarFrente: 570, andarTras: 460 },
  'jin-woo': { andarFrente: 620, andarTras: 500, vida: 950 },
  nami: { andarFrente: 540, andarTras: 460, vida: 950 },
  jesus: { andarFrente: 500, andarTras: 430, vida: 1050 },
  bistecone: { andarFrente: 560, andarTras: 450, vida: 950 },
};
