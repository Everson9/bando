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
