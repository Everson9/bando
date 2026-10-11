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
//   proj:    spawns a projectile at tick `em`: { vx (px x100/tick), x0 (spawn distance, px), w, h, y (height of
//            the box bottom above the floor, px), vida (ticks), dmg, nivel, hitstun, blockstun, push, derruba,
//            escudo (only blocks projectiles, never hits) }  + drawing: arte (fx path or .webp), k (size), dy
//   avanca:  forward speed while active (dash), px x100 per tick
//   custo:   meter spent (super = 1000);  invul: ticks of invulnerability from the start
//   multi:   the hitbox may hit again every N ticks while active (super flurries)
//   agarrao: cannot be blocked, only catches a fighter on the ground
//   contra:  during the active ticks, a hit taken is answered with this move's damage instead (counter)
//   cura / barra: hp healed / meter gained when the move starts
//   acessorio: art drawn with the fighter while the move is active { fx, k, dx, dy, atras, luz }
//   fundo:   stage art replaced while the move is active (supers)
// mana: what a special costs out of 1000 (refills 120/s): two in a row, then about one every 4 s (owner, 11/10: no spamming)
const ESP = (o) => Object.assign({ nivel: 'alto', hitstop: 6, push: 700, blockstun: 12, hitstun: 18, dmg: 0, quadros: true, mana: 450 }, o);
const PRJ = (o) => Object.assign({ x0: 120, y: 150, w: 120, h: 120, vida: 80, nivel: 'alto', hitstun: 18, blockstun: 12, push: 700, hitstop: 6, k: 0.5, dy: 0 }, o);
// Supers can't be interrupted while they hit (melee/area: invulnerable through the active ticks; projectile
// supers only at the start, the projectile carries on). A counter super sets invul: 0 on purpose.
const SUPER = (o) => { const m = ESP(Object.assign({ custo: 1000, super: true, hitstop: 7, mana: 0 }, o)); if (o.invul === undefined || !o.proj) m.invul = o.invul === 0 ? 0 : o.proj ? m.startup + 4 : m.startup + m.active; return m; };
const def = (id, o) => { MOVES[id] = o; return id; };

// João Gomes
def(6, ESP({ nome: 'laco', arte: ['laco'], mana: 400, startup: 15, active: 8, recovery: 22, dmg: 76, hitstun: 0, derruba: true, caixa: [[60, -300, 330, 70]], hitstop: 8 }));
def(7, ESP({ nome: 'pisada-piseiro', arte: ['pisada-piseiro'], mana: 380, startup: 18, active: 4, recovery: 24,
  proj: PRJ({ em: 18, vx: 850, w: 150, h: 70, y: 0, vida: 70, dmg: 64, nivel: 'baixo', arte: 'joao-gomes/onda-chao', k: 0.55, dy: -50, impacto: 'comum/poeira' }) }));
def(8, SUPER({ nome: 'super-vaquejada', arte: ['super-vaquejada'], startup: 18, active: 36, recovery: 24, dmg: 70, hitstun: 22,
  caixa: [[0, -380, 260, 380]], avanca: 1400, multi: 9, acessorio: { fx: 'joao-gomes/cavalo', k: 1.0, dx: -10, dy: -170, atras: true } }));
// Chico Science
def(9, ESP({ nome: 'alfaia', arte: ['alfaia'], mana: 380, startup: 15, active: 4, recovery: 18,
  proj: PRJ({ em: 15, vx: 1100, h: 160, vida: 80, dmg: 67, push: 800, arte: 'chico-science/onda-sonora', k: 0.6, dy: -230 }) }));
def(10, ESP({ nome: 'caranguejo', arte: ['caranguejo'], startup: 20, active: 4, recovery: 24,
  proj: PRJ({ em: 20, vx: 440, w: 110, h: 80, y: 0, vida: 200, dmg: 60, nivel: 'baixo', hitstun: 22, blockstun: 14, push: 500, arte: 'chico-science/caranguejo', k: 0.38, dy: -55, impacto: 'chico-science/lama' }) }));
def(11, SUPER({ nome: 'super-manguebeat', arte: ['super-manguebeat'], startup: 20, active: 40, recovery: 22, dmg: 65, hitstun: 20, invul: 26,
  caixa: [[-80, -420, 620, 420]], multi: 12, acessorio: { fx: 'chico-science/onda-sonora', k: 1.25, dx: 260, dy: -230, luz: true } }));
// Balestrin: close and heavy
def(12, ESP({ nome: 'supino-humano', arte: ['supino-humano'], mana: 550, startup: 12, active: 4, recovery: 30, dmg: 125, derruba: true, agarrao: true, caixa: [[30, -380, 150, 380]], hitstop: 10 }));
def(13, ESP({ nome: 'pre-treino', arte: ['pre-treino'], startup: 8, active: 30, recovery: 10, barra: 350, acessorio: { fx: 'balestrin/aura-pre-treino', k: 0.95, dx: 0, dy: -230, luz: true } }));
def(14, SUPER({ nome: 'super-dia-de-perna', arte: ['super-dia-de-perna'], startup: 18, active: 42, recovery: 24, dmg: 62, hitstun: 22,
  caixa: [[-160, -220, 560, 220]], multi: 10, acessorio: { fx: 'balestrin/rachadura', k: 0.9, dx: 120, dy: -70 } }));
// Cariani: chemistry zoner
def(15, ESP({ nome: 'formula-molecular', arte: ['formula-molecular'], mana: 300, startup: 12, active: 4, recovery: 18,
  proj: PRJ({ em: 12, vx: 1000, w: 90, h: 90, y: 200, vida: 90, dmg: 85, arte: 'cariani/ampola.webp', k: 0.22, dy: -45, impacto: 'cariani/explosao-quimica' }) }));
def(16, ESP({ nome: 'aula-na-lousa', arte: ['aula-na-lousa'], startup: 16, active: 4, recovery: 18,
  proj: PRJ({ em: 16, vx: 0, x0: 170, w: 150, h: 320, y: 0, vida: 240, escudo: true, arte: 'cariani/lousa.webp', k: 0.44, dy: -120 }) }));
def(17, SUPER({ nome: 'super-reacao-em-cadeia', arte: ['super-reacao-em-cadeia'], startup: 20, active: 40, recovery: 22, dmg: 60,
  caixa: [[100, -400, 640, 400]], multi: 10, acessorio: { fx: 'cariani/explosao-quimica', k: 1.1, dx: 420, dy: -220, luz: true } }));
// Bistecone: chaotic streamer
def(18, ESP({ nome: 'chat-spam', arte: ['chat-spam'], mana: 380, startup: 12, active: 4, recovery: 18,
  proj: PRJ({ em: 12, vx: 1250, w: 100, h: 100, y: 180, vida: 70, dmg: 58, arte: 'bistecone/emotes', k: 0.32, dy: -50 }) }));
def(19, ESP({ nome: 'donate-surpresa', arte: ['donate-surpresa'], startup: 18, active: 4, recovery: 22,
  proj: PRJ({ em: 18, vx: 0, x0: 320, w: 140, h: 160, y: 0, vida: 30, dmg: 105, derruba: true, arte: 'bistecone/caixa-donate.webp', k: 0.3, dy: -80 }) }));
def(20, SUPER({ nome: 'super-raid', arte: ['super-raid'], startup: 20, active: 45, recovery: 22, dmg: 55,
  caixa: [[60, -400, 720, 400]], multi: 9, acessorio: { fx: 'bistecone/raid', k: 1.15, dx: 400, dy: -200 } }));
// Eddie Murphy: comic chaos
def(21, ESP({ nome: 'risada', arte: ['risada'], mana: 380, startup: 14, active: 4, recovery: 22,
  proj: PRJ({ em: 14, vx: 700, w: 160, h: 200, vida: 90, dmg: 55, hitstun: 40, arte: 'eddie-murphy/ondas-risada', k: 0.6, dy: -230 }) }));
def(22, ESP({ nome: 'troca-de-personagem', arte: ['troca-de-personagem'], mana: 500, startup: 12, active: 16, recovery: 20, dmg: 105, derruba: true,
  caixa: [[0, -300, 210, 300]], avanca: 1100 }));
def(23, SUPER({ nome: 'super-burro', arte: ['super-burro'], startup: 20, active: 4, recovery: 30, invul: 22,
  proj: PRJ({ em: 20, vx: 650, w: 220, h: 260, y: 0, vida: 140, dmg: 240, derruba: true, hitstop: 12, arte: 'eddie-murphy/burro', k: 0.7, dy: -150 }) }));
// Keanu: technical and defensive
def(24, ESP({ nome: 'lapis', arte: ['lapis'], mana: 280, startup: 10, active: 4, recovery: 16,
  proj: PRJ({ em: 10, vx: 1550, w: 90, h: 34, y: 220, vida: 60, dmg: 64, arte: 'keanu/lapis.webp', k: 0.24, dy: -15 }) }));
def(25, ESP({ nome: 'bullet-time', arte: ['bullet-time'], startup: 4, active: 24, recovery: 16, dmg: 120, derruba: true, contra: true }));
def(26, SUPER({ nome: 'super-john-wick', arte: ['super-john-wick'], startup: 16, active: 50, recovery: 22, dmg: 40, hitstun: 20,
  caixa: [[0, -380, 250, 380]], avanca: 900, multi: 6, acessorio: { fx: 'keanu/flash-disparo', k: 0.6, dx: 200, dy: -270, luz: true } }));
// Jesus: support and counters
def(27, ESP({ nome: 'multiplicacao', arte: ['multiplicacao'], mana: 280, startup: 16, active: 4, recovery: 20, cura: 80,
  proj: PRJ({ em: 16, vx: 850, vida: 90, dmg: 66, arte: 'jesus/paes-e-peixes', k: 0.34, dy: -60 }) }));
def(28, ESP({ nome: 'andar-sobre-aguas', arte: ['andar-sobre-aguas'], mana: 300, startup: 6, active: 26, recovery: 10, avanca: 1000, invul: 14,
  acessorio: { fx: 'jesus/agua', k: 0.8, dx: 0, dy: -30, atras: true, luz: true } }));
def(29, SUPER({ nome: 'super-outra-face', arte: ['super-outra-face'], startup: 6, active: 60, recovery: 14, dmg: 300, derruba: true, contra: true, invul: 0,
  acessorio: { fx: 'jesus/luz-divina', k: 1.1, dx: 0, dy: -260, luz: true } }));
// Ryan Gosling: cold and economical
def(30, ESP({ nome: 'palito', arte: ['palito'], mana: 340, startup: 9, active: 4, recovery: 14,
  proj: PRJ({ em: 9, vx: 1650, w: 80, h: 26, y: 230, vida: 55, dmg: 40, arte: 'ryan-gosling/palito.webp', k: 0.24, dy: -12 }) }));
def(31, ESP({ nome: 'escorpiao', arte: ['escorpiao'], mana: 500, startup: 10, active: 14, recovery: 24, dmg: 82, derruba: true,
  caixa: [[0, -360, 220, 360]], avanca: 1500, acessorio: { fx: 'ryan-gosling/rastro-escorpiao', k: 0.8, dx: -160, dy: -200, atras: true, luz: true } }));
def(32, SUPER({ nome: 'super-literally-me', arte: ['super-literally-me'], startup: 18, active: 48, recovery: 22, dmg: 45,
  caixa: [[0, -380, 250, 380]], avanca: 700, multi: 7, fundo: 'fx/ryan-gosling/ambiente-neon.webp' }));
// Marina Silva: zoner and arena control
def(33, ESP({ nome: 'cipo', arte: ['cipo'], mana: 400, startup: 14, active: 8, recovery: 22, dmg: 100, derruba: true, agarrao: true, caixa: [[60, -300, 360, 80]],
  acessorio: { fx: 'marina-silva/cipo', k: 0.7, dx: 240, dy: -260 } }));
def(34, ESP({ nome: 'floresta-em-pe', arte: ['floresta-em-pe'], mana: 380, startup: 18, active: 4, recovery: 22,
  proj: PRJ({ em: 18, vx: 0, x0: 330, w: 160, h: 380, y: 0, vida: 36, dmg: 85, derruba: true, arte: 'marina-silva/arvore', k: 0.8, dy: -200 }) }));
def(35, SUPER({ nome: 'super-demarcacao', arte: ['super-demarcacao'], startup: 20, active: 48, recovery: 22, dmg: 60,
  caixa: [[-100, -420, 820, 420]], multi: 12, fundo: 'fx/marina-silva/floresta-demarcacao.webp', acessorio: { fx: 'marina-silva/arara', k: 0.6, dx: 300, dy: -380 } }));
// Peter Griffin: comic tank
def(36, ESP({ nome: 'joelho-ralado', arte: ['joelho-ralado'], startup: 6, active: 30, recovery: 18, dmg: 100, derruba: true, contra: true }));
def(37, ESP({ nome: 'barrigada', arte: ['barrigada'], mana: 500, startup: 12, active: 20, recovery: 24, dmg: 95, derruba: true, nivel: 'baixo',
  caixa: [[0, -260, 250, 260]], avanca: 1200 }));
def(38, SUPER({ nome: 'super-galinha', arte: ['super-galinha'], startup: 18, active: 48, recovery: 24, dmg: 55,
  caixa: [[60, -420, 320, 420]], multi: 8, acessorio: { fx: 'peter-griffin/galinha', k: 0.9, dx: 240, dy: -220 } }));
// Caneta Azul: repetitive on purpose
def(39, ESP({ nome: 'caneta-azul', arte: ['caneta-azul'], mana: 300, startup: 10, active: 4, recovery: 16,
  proj: PRJ({ em: 10, vx: 1300, w: 100, h: 30, y: 220, vida: 70, dmg: 50, arte: 'caneta-azul/caneta.webp', k: 0.26, dy: -12 }) }));
def(40, ESP({ nome: 'azul-caneta', arte: ['azul-caneta'], startup: 14, active: 4, recovery: 18,
  proj: PRJ({ em: 14, vx: 900, w: 180, h: 120, y: 170, vida: 80, dmg: 60, arte: 'caneta-azul/palavras', k: 0.42, dy: -60 }) }));
def(41, SUPER({ nome: 'super-hit-viral', arte: ['super-hit-viral'], startup: 20, active: 50, recovery: 22, dmg: 55,
  caixa: [[-60, -420, 720, 420]], multi: 10, acessorio: { fx: 'caneta-azul/notas', k: 1.0, dx: 300, dy: -250 } }));
// Sung Jin-Woo: fast technical summoner
def(42, ESP({ nome: 'adaga-kamish', arte: ['adaga-kamish'], mana: 380, startup: 8, active: 12, recovery: 20, dmg: 94, invul: 8,
  caixa: [[0, -360, 230, 360]], avanca: 1700, acessorio: { fx: 'jin-woo/corte-sombra', k: 0.6, dx: 160, dy: -200 } }));
def(43, ESP({ nome: 'autoridade-soberano', arte: ['autoridade-soberano'], mana: 400, startup: 14, active: 10, recovery: 22, dmg: 118, derruba: true, agarrao: true,
  caixa: [[80, -380, 430, 380]], acessorio: { fx: 'jin-woo/aura-roxa', k: 0.8, dx: 320, dy: -200 } }));
def(44, SUPER({ nome: 'super-arise', arte: ['super-arise'], startup: 22, active: 4, recovery: 28, invul: 26,
  proj: PRJ({ em: 22, vx: 900, w: 200, h: 360, y: 0, vida: 120, dmg: 240, derruba: true, hitstop: 12, arte: 'jin-woo/cavaleiro-sombra', k: 0.8, dy: -190 }) }));
// Nami: water zoner
def(45, ESP({ nome: 'prisao-aquatica', arte: ['prisao-aquatica'], mana: 370, startup: 14, active: 4, recovery: 22,
  proj: PRJ({ em: 14, vx: 800, w: 140, h: 140, vida: 90, dmg: 55, hitstun: 34, arte: 'nami/bolha', k: 0.45, dy: -70, impacto: 'nami/espuma' }) }));
def(46, ESP({ nome: 'fluxo-refluxo', arte: ['fluxo-refluxo'], mana: 330, startup: 12, active: 4, recovery: 18, cura: 50,
  proj: PRJ({ em: 12, vx: 1200, w: 110, h: 100, y: 190, vida: 70, dmg: 50, arte: 'nami/projetil-agua', k: 0.42, dy: -55, impacto: 'nami/espuma' }) }));
def(47, SUPER({ nome: 'super-maremoto', arte: ['super-maremoto'], startup: 22, active: 4, recovery: 28, invul: 24,
  proj: PRJ({ em: 22, vx: 900, w: 300, h: 420, y: 0, vida: 130, dmg: 230, derruba: true, hitstop: 12, arte: 'nami/maremoto', k: 1.0, dy: -230, impacto: 'nami/espuma' }) }));

// Which special each button does: esp1 = Especial, esp2 = forward + Especial, super = Especial + heavy punch
// with a full meter. Fighters without an entry have no specials.
export const ESPECIAIS = {
  'joao-gomes': { esp1: 6, esp2: 7, super: 8 },
  'chico-science': { esp1: 9, esp2: 10, super: 11 },
  balestrin: { esp1: 12, esp2: 13, super: 14 },
  cariani: { esp1: 15, esp2: 16, super: 17 },
  bistecone: { esp1: 18, esp2: 19, super: 20 },
  'eddie-murphy': { esp1: 21, esp2: 22, super: 23 },
  keanu: { esp1: 24, esp2: 25, super: 26 },
  jesus: { esp1: 27, esp2: 28, super: 29 },
  'ryan-gosling': { esp1: 30, esp2: 31, super: 32 },
  'marina-silva': { esp1: 33, esp2: 34, super: 35 },
  'peter-griffin': { esp1: 36, esp2: 37, super: 38 },
  'caneta-azul': { esp1: 39, esp2: 40, super: 41 },
  'jin-woo': { esp1: 42, esp2: 43, super: 44 },
  nami: { esp1: 45, esp2: 46, super: 47 },
};

// Per character: walk speeds (px x100 per tick), max hp. Everyone starts equal; tuning comes with testing.
export const PERSONAGEM_PADRAO = { andarFrente: 520, andarTras: 420, vida: 1000 };
// Archetypes from the art guide: the big ones are slow and tough, the technical ones quick and lighter.
export const PERSONAGENS = {
  'joao-gomes': { andarFrente: 560, andarTras: 440 },
  'chico-science': { andarFrente: 540, andarTras: 440 },
  balestrin: { andarFrente: 430, andarTras: 360, vida: 1100 },
  'peter-griffin': { andarFrente: 420, andarTras: 350, vida: 1100 },
  cariani: { andarFrente: 500, andarTras: 420, vida: 1050 },
  keanu: { andarFrente: 590, andarTras: 480, vida: 1040 },
  'eddie-murphy': { andarFrente: 540, andarTras: 440 },
  'ryan-gosling': { andarFrente: 570, andarTras: 460 },
  'jin-woo': { andarFrente: 620, andarTras: 500, vida: 950 },
  nami: { andarFrente: 540, andarTras: 460, vida: 950 },
  jesus: { andarFrente: 520, andarTras: 440, vida: 1100 },
  bistecone: { andarFrente: 560, andarTras: 450, vida: 950 },
};
