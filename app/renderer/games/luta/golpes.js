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
def(6, ESP({ nome: 'laco', som: 'laco', arte: ['laco'], mana: 400, startup: 15, active: 8, recovery: 22, dmg: 76, hitstun: 0, derruba: true, caixa: [[60, -300, 330, 70]], hitstop: 8 }));
def(7, ESP({ nome: 'pisada-piseiro', som: 'sanfona', arte: ['pisada-piseiro'], mana: 380, startup: 18, active: 4, recovery: 24,
  proj: PRJ({ em: 18, vx: 850, w: 150, h: 70, y: 0, vida: 70, dmg: 64, nivel: 'baixo', arte: 'joao-gomes/onda-chao', k: 0.55, dy: -50, impacto: 'comum/poeira' }) }));
// Chico Science
def(9, ESP({ nome: 'alfaia', som: 'maracatu', arte: ['alfaia'], mana: 380, startup: 15, active: 4, recovery: 18,
  proj: PRJ({ em: 15, vx: 1100, h: 160, vida: 80, dmg: 67, push: 800, arte: 'chico-science/onda-sonora', k: 0.6, dy: -230 }) }));
def(10, ESP({ nome: 'caranguejo', som: 'belisco', somAcerto: 'belisco', arte: ['caranguejo'], startup: 20, active: 4, recovery: 24,
  proj: PRJ({ em: 20, vx: 440, w: 110, h: 80, y: 0, vida: 200, dmg: 60, nivel: 'baixo', hitstun: 22, blockstun: 14, push: 500, arte: 'chico-science/caranguejo', k: 0.38, dy: -55, impacto: 'chico-science/lama' }) }));
// Balestrin: close and heavy
def(12, ESP({ nome: 'supino-humano', somAcerto: 'anilha', arte: ['supino-humano'], mana: 550, startup: 12, active: 4, recovery: 30, dmg: 125, derruba: true, agarrao: true, caixa: [[30, -380, 150, 380]], hitstop: 10 }));
def(13, ESP({ nome: 'pre-treino', som: 'gole', arte: ['pre-treino'], startup: 8, active: 30, recovery: 10, barra: 350, acessorio: { fx: 'balestrin/aura-pre-treino', k: 0.95, dx: 0, dy: -230, luz: true } }));
// Cariani: chemistry zoner
def(15, ESP({ nome: 'formula-molecular', som: 'borbulha', somAcerto: 'pop', arte: ['formula-molecular'], mana: 300, startup: 12, active: 4, recovery: 18,
  proj: PRJ({ em: 12, vx: 1000, w: 90, h: 90, y: 200, vida: 90, dmg: 85, arte: 'cariani/ampola.webp', k: 0.22, dy: -45, impacto: 'cariani/explosao-quimica' }) }));
def(16, ESP({ nome: 'aula-na-lousa', som: 'giz', arte: ['aula-na-lousa'], startup: 16, active: 4, recovery: 18,
  proj: PRJ({ em: 16, vx: 0, x0: 170, w: 150, h: 320, y: 0, vida: 240, escudo: true, arte: 'cariani/lousa.webp', k: 0.44, dy: -120 }) }));
// Bistecone: chaotic streamer
def(18, ESP({ nome: 'chat-spam', som: 'notificacao', arte: ['chat-spam'], mana: 380, startup: 12, active: 4, recovery: 18,
  proj: PRJ({ em: 12, vx: 1250, w: 100, h: 100, y: 180, vida: 70, dmg: 58, arte: 'bistecone/emotes', k: 0.32, dy: -50 }) }));
def(19, ESP({ nome: 'donate-surpresa', som: 'ka-ching', arte: ['donate-surpresa'], startup: 18, active: 4, recovery: 22,
  proj: PRJ({ em: 18, vx: 0, x0: 320, w: 140, h: 160, y: 0, vida: 30, dmg: 105, derruba: true, arte: 'bistecone/caixa-donate.webp', k: 0.3, dy: -80 }) }));
// Eddie Murphy: comic chaos
def(21, ESP({ nome: 'risada', som: 'boing', arte: ['risada'], mana: 380, startup: 14, active: 4, recovery: 22,
  proj: PRJ({ em: 14, vx: 700, w: 160, h: 200, vida: 90, dmg: 55, hitstun: 40, arte: 'eddie-murphy/ondas-risada', k: 0.6, dy: -230 }) }));
def(22, ESP({ nome: 'troca-de-personagem', som: 'apito', arte: ['troca-de-personagem'], mana: 500, startup: 12, active: 16, recovery: 20, dmg: 105, derruba: true,
  caixa: [[0, -300, 210, 300]], avanca: 1100 }));
// Keanu: technical and defensive
def(24, ESP({ nome: 'lapis', arte: ['lapis'], mana: 280, startup: 10, active: 4, recovery: 16,
  proj: PRJ({ em: 10, vx: 1550, w: 90, h: 34, y: 220, vida: 60, dmg: 64, arte: 'keanu/lapis.webp', k: 0.24, dy: -15 }) }));
def(25, ESP({ nome: 'bullet-time', som: 'matrix', arte: ['bullet-time'], startup: 4, active: 24, recovery: 16, dmg: 120, derruba: true, contra: true }));
// Jesus: support and counters
def(27, ESP({ nome: 'multiplicacao', som: 'coro', arte: ['multiplicacao'], mana: 290, startup: 16, active: 4, recovery: 20, cura: 70,
  proj: PRJ({ em: 16, vx: 850, vida: 90, dmg: 66, arte: 'jesus/paes-e-peixes', k: 0.34, dy: -60 }) }));
def(28, ESP({ nome: 'andar-sobre-aguas', som: 'agua', arte: ['andar-sobre-aguas'], mana: 300, startup: 6, active: 26, recovery: 10, avanca: 1000, invul: 14,
  acessorio: { fx: 'jesus/agua', k: 0.8, dx: 0, dy: -30, atras: true, luz: true } }));
// Ryan Gosling: cold and economical
def(30, ESP({ nome: 'palito', arte: ['palito'], mana: 340, startup: 9, active: 4, recovery: 14,
  proj: PRJ({ em: 9, vx: 1650, w: 80, h: 26, y: 230, vida: 55, dmg: 40, arte: 'ryan-gosling/palito.webp', k: 0.24, dy: -12 }) }));
def(31, ESP({ nome: 'escorpiao', som: 'motor', arte: ['escorpiao'], mana: 500, startup: 10, active: 14, recovery: 24, dmg: 82, derruba: true,
  caixa: [[0, -360, 220, 360]], avanca: 1500, acessorio: { fx: 'ryan-gosling/rastro-escorpiao', k: 0.8, dx: -160, dy: -200, atras: true, luz: true } }));
// Marina Silva: zoner and arena control
def(33, ESP({ nome: 'cipo', som: 'folhas', arte: ['cipo'], mana: 400, startup: 14, active: 8, recovery: 22, dmg: 100, derruba: true, agarrao: true, caixa: [[60, -300, 360, 80]],
  acessorio: { fx: 'marina-silva/cipo', k: 0.7, dx: 240, dy: -260 } }));
def(34, ESP({ nome: 'floresta-em-pe', som: 'folhas', arte: ['floresta-em-pe'], mana: 380, startup: 18, active: 4, recovery: 22,
  proj: PRJ({ em: 18, vx: 0, x0: 330, w: 160, h: 380, y: 0, vida: 36, dmg: 85, derruba: true, arte: 'marina-silva/arvore', k: 0.8, dy: -200 }) }));
// Peter Griffin: comic tank
def(36, ESP({ nome: 'joelho-ralado', arte: ['joelho-ralado'], startup: 6, active: 30, recovery: 18, dmg: 100, derruba: true, contra: true }));
def(37, ESP({ nome: 'barrigada', som: 'boing', arte: ['barrigada'], mana: 500, startup: 12, active: 20, recovery: 24, dmg: 95, derruba: true, nivel: 'baixo',
  caixa: [[0, -260, 250, 260]], avanca: 1200 }));
// Caneta Azul: repetitive on purpose
def(39, ESP({ nome: 'caneta-azul', som: 'rabisco', arte: ['caneta-azul'], mana: 300, startup: 10, active: 4, recovery: 16,
  proj: PRJ({ em: 10, vx: 1300, w: 100, h: 30, y: 220, vida: 70, dmg: 50, arte: 'caneta-azul/caneta.webp', k: 0.26, dy: -12 }) }));
def(40, ESP({ nome: 'azul-caneta', som: 'rabisco', arte: ['azul-caneta'], startup: 14, active: 4, recovery: 18,
  proj: PRJ({ em: 14, vx: 900, w: 180, h: 120, y: 170, vida: 80, dmg: 60, arte: 'caneta-azul/palavras', k: 0.42, dy: -60 }) }));
// Sung Jin-Woo: fast technical summoner
def(42, ESP({ nome: 'adaga-kamish', som: 'sombra', arte: ['adaga-kamish'], mana: 380, startup: 8, active: 12, recovery: 20, dmg: 94, invul: 8,
  caixa: [[0, -360, 230, 360]], avanca: 1700, acessorio: { fx: 'jin-woo/corte-sombra', k: 0.6, dx: 160, dy: -200 } }));
def(43, ESP({ nome: 'autoridade-soberano', som: 'sombra', arte: ['autoridade-soberano'], mana: 400, startup: 14, active: 10, recovery: 22, dmg: 118, derruba: true, agarrao: true,
  caixa: [[80, -380, 430, 380]], acessorio: { fx: 'jin-woo/aura-roxa', k: 0.8, dx: 320, dy: -200 } }));
// Nami: water zoner
def(45, ESP({ nome: 'prisao-aquatica', som: 'agua', arte: ['prisao-aquatica'], mana: 370, startup: 14, active: 4, recovery: 22,
  proj: PRJ({ em: 14, vx: 800, w: 140, h: 140, vida: 90, dmg: 55, hitstun: 34, arte: 'nami/bolha', k: 0.45, dy: -70, impacto: 'nami/espuma' }) }));
def(46, ESP({ nome: 'fluxo-refluxo', som: 'agua', somAcerto: 'agua', arte: ['fluxo-refluxo'], mana: 330, startup: 12, active: 4, recovery: 18, cura: 50,
  proj: PRJ({ em: 12, vx: 1200, w: 110, h: 100, y: 190, vida: 70, dmg: 50, arte: 'nami/projetil-agua', k: 0.42, dy: -55, impacto: 'nami/espuma' }) }));

// ---- cinematic supers (owner, 11/10: "the I+U supers are too simple: they have to be built, funny, about each
// character"). A short catch (melee box or projectile); a clean hit freezes the fight into a scene:
//   cine.dur ticks · dist (victim in front, px) · golpes [[tick, damage]] (~280 in all) · reacao [[tick, frame of
//   the victim's dano-super sheet: 0 scared, 1 tied, 2 dizzy, 3 burnt, 4 flat, 5 flying]] · quadros (optional
//   [[tick, attacker frame 0-11]], default spread over dur). Everything in `cena` is drawing and sound only:
//   falas [[tick, caption]], janela [[tick, system window text]], objetos [{ fx, de, ate, alvo a|v|entre|tela,
//   dx, dy, k, anim fixo|cai|entra|atravessa|arco, luz, atras, uma }], vitima [[tick, modo normal|acima|balanca|
//   gira|voa|sobe|afunda|escondido|arremesso]], esconderAtacante [[tick, 0|1]], tinta [[tick, color, alpha]],
//   sons [[tick, sfx | 'voz:<take>']], fundo (stage art replaced during the scene).
const CINE = (o) => SUPER(Object.assign({ quadros: false, startup: 14, active: 14, recovery: 26, dmg: 30, hitstop: 8 }, o));
const PEGA = { caixa: [[0, -380, 300, 380]], avanca: 1000 };
def(8, CINE({ nome: 'valeu-o-boi', arte: ['super2-a', 0, 3, 3], velha: 'super-vaquejada', startup: 16, active: 8, caixa: [[60, -300, 440, 90]],
  cine: { dur: 200, dist: 300, golpes: [[70, 40], [95, 40], [120, 50], [150, 110], [175, 40]], reacao: [[0, 1], [125, 5], [152, 4]],
    cena: { falas: [[10, 'ÔÔÔÔÔÔ!'], [150, 'VALEU O BOI!']], vitima: [[0, 'normal'], [60, 'balanca'], [125, 'gira'], [150, 'normal']],
      objetos: [{ fx: 'joao-gomes/laco', de: 0, ate: 150, alvo: 'v', dy: -170, k: 0.6 }, { fx: 'joao-gomes/s2-placa.webp', de: 158, ate: 200, alvo: 'v', dx: 70, dy: -230, k: 0.4, anim: 'cai' }],
      sons: [[0, 'laco'], [10, 'sanfona'], [12, 'voz:poder'], [60, 'laco'], [125, 'laco'], [150, 'queda-chao'], [158, 'torcida']] } } }));
def(11, CINE({ nome: 'da-lama-ao-caos', arte: ['super2-a', 0, 3, 3], velha: 'super-manguebeat', ...PEGA, avanca: 900,
  cine: { dur: 200, golpes: [[75, 40], [90, 40], [105, 40], [125, 80], [170, 80]], reacao: [[0, 0], [70, 2], [125, 0], [160, 2]],
    cena: { falas: [[40, 'MANGUEBEAT!'], [150, 'DA LAMA AO CAOS!']], vitima: [[0, 'normal'], [125, 'afunda']],
      objetos: [{ fx: 'chico-science/s2-antena.webp', de: 15, ate: 200, alvo: 'a', dx: 130, dy: -130, k: 0.42, anim: 'cai', atras: true },
        { fx: 'chico-science/onda-sonora', de: 45, ate: 120, alvo: 'entre', dy: -230, k: 0.8, luz: true },
        { fx: 'chico-science/s2-caranguejo', de: 70, ate: 150, alvo: 'v', dx: -90, dy: -40, k: 0.26, anim: 'entra' }, { fx: 'chico-science/s2-caranguejo', de: 80, ate: 150, alvo: 'v', dx: 90, dy: -40, k: 0.26, anim: 'entra' },
        { fx: 'chico-science/lama', de: 122, ate: 160, alvo: 'v', dy: -60, k: 0.8, uma: true }, { fx: 'chico-science/s2-caranguejo', de: 150, ate: 200, alvo: 'v', dy: -330, k: 0.22 }],
      tinta: [[125, '#5a3b1e', 0.4]], sons: [[15, 'aterrissar'], [45, 'maracatu'], [72, 'belisco'], [92, 'belisco'], [122, 'lama'], [150, 'maracatu']] } } }));
def(14, CINE({ nome: 'ta-impossivel', arte: ['super2-a', 2, 2, 2], velha: 'super-dia-de-perna', startup: 10, active: 8, agarrao: true, caixa: [[30, -380, 240, 380]],
  cine: { dur: 210, dist: 120, golpes: [[70, 40], [105, 40], [140, 50], [182, 190]], reacao: [[0, 0], [35, 5], [185, 4]],
    cena: { falas: [[8, 'TÁ IMPOSSÍVEL!'], [70, '1!'], [105, '2!'], [140, '3!!!']], vitima: [[0, 'normal'], [35, 'acima'], [160, 'arremesso'], [185, 'normal']],
      sons: [[8, 'voz:poder'], [70, 'anilha'], [105, 'anilha'], [140, 'anilha'], [160, 'whoosh-forte'], [182, 'queda-chao']] } } }));
def(17, CINE({ nome: 'eu-quero-eu-posso', arte: ['super2-a', 0, 2, 2], velha: 'super-reacao-em-cadeia', ...PEGA, avanca: 800,
  cine: { dur: 220, golpes: [[90, 30], [110, 30], [130, 30], [150, 30], [178, 160]], reacao: [[0, 0], [60, 2], [176, 3]],
    cena: { falas: [[48, 'EU QUERO, EU POSSO!'], [105, 'PREENCHIMENTO!'], [200, 'CRAZY, CARA!']],
      objetos: [{ fx: 'cariani/s2-carrinho.webp', de: 50, ate: 176, alvo: 'a', dx: -150, dy: -110, k: 0.36, anim: 'entra', atras: true }, { fx: 'cariani/s2-nuvem-rosa', de: 174, ate: 210, alvo: 'v', dy: -220, k: 1.1, uma: true }],
      tinta: [[95, '#7ddc6a', 0.3], [176, '#ff6fb5', 0.5]], sons: [[2, 'spray'], [55, 'giz'], [95, 'spray'], [140, 'borbulha'], [176, 'pop'], [178, 'explosao']] } } }));
def(20, CINE({ nome: 'tome-bistecone', arte: ['super2-a', 2, 4, 4], velha: 'super-raid', ...PEGA,
  cine: { dur: 190, golpes: [[75, 70], [95, 70], [115, 140]], reacao: [[0, 0], [75, 2], [115, 5], [150, 3]],
    cena: { falas: [[4, 'UM IDIOTA!'], [70, 'TOME, BISTECONE!']], vitima: [[0, 'normal'], [115, 'voa'], [150, 'normal']],
      objetos: [{ fx: 'comum/fumaca-sumir', de: 150, ate: 175, alvo: 'v', dy: -260, k: 0.7, uma: true }],
      tinta: [[150, '#6b3a1a', 0.35]], sons: [[4, 'voz:poder'], [30, 'chiado'], [75, 'soco-forte'], [95, 'soco-forte'], [115, 'chute-forte'], [140, 'torcida']] } } }));
def(23, CINE({ nome: 'risada-fatal', arte: ['super2-a', 1, 2, 2], velha: 'super-burro', startup: 18, active: 4, recovery: 30,
  proj: PRJ({ em: 18, vx: 900, w: 180, h: 220, vida: 90, dmg: 30, arte: 'eddie-murphy/ondas-risada', k: 0.65, dy: -230 }),
  cine: { dur: 200, golpes: [[25, 35], [40, 35], [55, 35], [105, 205]], reacao: [[0, 0], [105, 5], [140, 3]],
    cena: { falas: [[5, 'HÁ!'], [25, 'HÁ HÁ HÁ!'], [150, 'DO I LOOK LIKE I CARE?']], vitima: [[0, 'normal'], [105, 'voa'], [140, 'normal']],
      objetos: [{ fx: 'eddie-murphy/ondas-risada', de: 15, ate: 60, alvo: 'entre', dy: -230, k: 0.7, luz: true }, { fx: 'eddie-murphy/s2-banana.webp', de: 62, ate: 104, alvo: 'v', dy: -150, k: 0.11, anim: 'arco' },
        { fx: 'comum/ko-explosao', de: 104, ate: 125, alvo: 'v', dy: -200, k: 0.9, luz: true, uma: true }],
      tinta: [[140, '#2b2b2b', 0.35]], sons: [[15, 'boing'], [62, 'apito'], [105, 'explosao']] } } }));
def(26, CINE({ nome: 'tirar-o-folego', arte: ['super2-a', 0, 1, 1], velha: 'super-john-wick', startup: 10, caixa: [[0, -380, 260, 380]], avanca: 1300,
  cine: { dur: 210, golpes: [[60, 25], [68, 25], [76, 25], [84, 25], [92, 25], [100, 155]], reacao: [[0, 1], [60, 2], [150, 4]],
    cena: { falas: [[5, 'VOCÊ É DE TIRAR O FÔLEGO!'], [150, '...']], vitima: [[0, 'normal']],
      objetos: [{ fx: 'keanu/s2-codigo', de: 28, ate: 72, alvo: 'tela', k: 1, luz: true, alfa: 0.4 }, { fx: 'keanu/s2-banco.webp', de: 104, ate: 200, alvo: 'a', dy: -60, k: 0.42, atras: true }],
      tinta: [[5, '#ff8fc7', 0.35], [60, '#ff8fc7', 0]], sons: [[5, 'brilho'], [28, 'matrix'], [60, 'whoosh-leve'], [76, 'whoosh-leve'], [92, 'whoosh-leve'], [100, 'soco-forte'], [104, 'aterrissar']] } } }));
def(29, CINE({ nome: 'multiplicacao-dos-paes', arte: ['super2-a', 1, 1, 1], velha: 'super-outra-face', ...PEGA,
  cine: { dur: 210, golpes: [[100, 40], [120, 40], [140, 40], [160, 80]], reacao: [[0, 0], [100, 4]],
    cena: { falas: [[5, 'PAZ!'], [80, 'MULTIPLICAI-VOS!'], [185, 'LEVANTA, IRMÃO.']], vitima: [[0, 'normal'], [20, 'afunda'], [78, 'normal']],
      objetos: [{ fx: 'jesus/luz-divina', de: 0, ate: 30, alvo: 'a', dy: -260, k: 1.0, luz: true }, { fx: 'jesus/agua', de: 15, ate: 80, alvo: 'v', dy: -20, k: 1.3 },
        { fx: 'jesus/s2-paes', de: 75, ate: 200, alvo: 'v', dy: -280, k: 0.9 }],
      sons: [[0, 'coro'], [15, 'agua'], [75, 'coro'], [100, 'aterrissar'], [140, 'aterrissar'], [160, 'queda-chao']] } } }));
def(32, CINE({ nome: 'i-drive', arte: ['super2-a', 0, 2, 2], velha: 'super-literally-me', startup: 14, active: 4, recovery: 30,
  proj: PRJ({ em: 14, vx: 1700, x0: 60, w: 300, h: 160, y: 0, vida: 70, dmg: 30, arte: 'ryan-gosling/s2-carro.webp', k: 0.5, dy: -90 }),
  cine: { dur: 220, golpes: [[3, 130], [130, 55], [150, 55], [170, 60]], reacao: [[0, 5], [40, 2], [180, 4]],
    cena: { falas: [[60, 'I DRIVE.'], [115, "I'M JUST KEN!"], [200, 'literally me']], vitima: [[0, 'voa'], [40, 'normal']], fundo: 'fx/ryan-gosling/ambiente-neon.webp',
      objetos: [{ fx: 'ryan-gosling/s2-carro.webp', de: 0, ate: 30, alvo: 'v', dy: -90, k: 0.5, anim: 'atravessa' }, { fx: 'comum/impacto-forte', de: 128, ate: 175, alvo: 'v', dy: -260, k: 0.5, luz: true }],
      sons: [[0, 'motor'], [3, 'explosao'], [115, 'guitarra'], [150, 'guitarra']] } } }));
def(35, CINE({ nome: 'regularidades-cosmicas', arte: ['super2-a', 0, 4, 4], velha: 'super-demarcacao', startup: 16, active: 8, caixa: [[60, -300, 400, 90]],
  cine: { dur: 220, dist: 280, golpes: [[95, 50], [115, 50], [135, 50], [155, 130]], reacao: [[0, 0], [90, 1], [152, 4]],
    cena: { falas: [[40, 'REGULARIDADES CÓSMICAS!'], [160, 'ÁREA PROTEGIDA!']], vitima: [[0, 'normal']],
      objetos: [{ fx: 'marina-silva/s2-cosmos', de: 30, ate: 95, alvo: 'tela', k: 1.2, luz: true, alfa: 0.5 }, { fx: 'marina-silva/arvore', de: 60, ate: 220, alvo: 'v', dx: -40, dy: -200, k: 0.9, atras: true, uma: true },
        { fx: 'marina-silva/cipo', de: 90, ate: 155, alvo: 'v', dy: -200, k: 0.6 }, { fx: 'marina-silva/arara', de: 115, ate: 170, alvo: 'v', dy: -400, k: 0.45 },
        { fx: 'marina-silva/s2-placa.webp', de: 152, ate: 220, alvo: 'v', dx: 60, dy: -200, k: 0.4, anim: 'cai' }],
      tinta: [[152, '#3aa655', 0.3]], sons: [[30, 'brilho'], [60, 'folhas'], [90, 'folhas'], [118, 'apito'], [155, 'queda-chao']] } } }));
def(38, CINE({ nome: 'bird-is-the-word', arte: ['super2-a', 0, 5, 5], velha: 'super-galinha', ...PEGA, avanca: 1200,
  cine: { dur: 220, golpes: [[85, 50], [100, 50], [115, 50], [130, 130]], reacao: [[0, 0], [130, 4]],
    cena: { falas: [[5, 'BIRD IS THE WORD!'], [140, 'SSSSS... AAAHHH!'], [195, 'HEHEHEHE']], vitima: [[0, 'normal'], [72, 'escondido'], [130, 'normal']], esconderAtacante: [[78, 1], [126, 0]],
      objetos: [{ fx: 'peter-griffin/galinha', de: 45, ate: 72, alvo: 'v', dx: 160, dy: -220, k: 0.9, anim: 'entra' }, { fx: 'peter-griffin/s2-nuvem-briga', de: 72, ate: 130, alvo: 'entre', dy: -220, k: 1.2 },
        { fx: 'peter-griffin/galinha', de: 130, ate: 220, alvo: 'v', dy: -160, k: 0.7 }],
      sons: [[45, 'galinha'], [85, 'soco-forte'], [95, 'galinha'], [100, 'chute-forte'], [115, 'soco-forte'], [130, 'queda-chao'], [135, 'galinha']] } } }));
def(41, CINE({ nome: 'caneta-azul-azul-caneta', arte: ['super2-a', 0, 3, 3], velha: 'super-hit-viral', ...PEGA, avanca: 900,
  cine: { dur: 210, golpes: [[55, 30], [65, 30], [75, 30], [85, 30], [105, 160]], reacao: [[0, 0], [50, 2], [105, 3]],
    cena: { falas: [[5, 'CANETA AZUUUL!'], [40, 'AZUL CANETAAA!'], [150, 'CADÊ MINHA CANETA?']], vitima: [[0, 'normal']],
      objetos: [{ fx: 'caneta-azul/notas', de: 0, ate: 40, alvo: 'a', dy: -320, k: 0.7 }, { fx: 'caneta-azul/s2-tinta', de: 104, ate: 135, alvo: 'v', dy: -230, k: 1.0, uma: true }],
      tinta: [[55, '#2453ff', 0.25], [105, '#2453ff', 0.6]], sons: [[5, 'voz:poder'], [55, 'rabisco'], [80, 'rabisco'], [105, 'splash-tinta']] } } }));
def(44, CINE({ nome: 'levanta', arte: ['super2-a', 1, 1, 1], velha: 'super-arise', startup: 22, active: 4, recovery: 28,
  proj: PRJ({ em: 22, vx: 900, w: 200, h: 360, y: 0, vida: 120, dmg: 30, arte: 'jin-woo/cavaleiro-sombra', k: 0.8, dy: -190 }),
  cine: { dur: 210, golpes: [[60, 30], [75, 30], [90, 30], [105, 30], [128, 160]], reacao: [[0, 0], [40, 1], [125, 5], [160, 4]],
    cena: { falas: [[20, 'LEVANTA!']], janela: [[5, 'SISTEMA · LEVEL UP!'], [170, 'SISTEMA · Derrotado! +1000 XP']], vitima: [[0, 'normal'], [125, 'voa'], [160, 'normal']],
      objetos: [{ fx: 'jin-woo/portal-sombra', de: 20, ate: 60, alvo: 'v', dy: -30, k: 0.9 }, { fx: 'jin-woo/cavaleiro-sombra', de: 40, ate: 120, alvo: 'v', dx: -170, dy: -190, k: 0.7 },
        { fx: 'jin-woo/inseto-sombra', de: 45, ate: 120, alvo: 'v', dx: 170, dy: -190, k: 0.7 }, { fx: 'jin-woo/corte-sombra', de: 124, ate: 150, alvo: 'v', dy: -220, k: 0.9, luz: true, uma: true }],
      sons: [[5, 'level-up'], [20, 'sombra'], [124, 'whoosh-forte'], [170, 'level-up']] } } }));
def(47, CINE({ nome: 'maremoto', arte: ['super2-a', 1, 3, 3], velha: 'super-maremoto', startup: 22, active: 4, recovery: 28,
  proj: PRJ({ em: 22, vx: 900, w: 300, h: 420, y: 0, vida: 130, dmg: 30, arte: 'nami/maremoto', k: 1.0, dy: -230 }),
  cine: { dur: 220, golpes: [[5, 100], [110, 20], [125, 20], [140, 20], [172, 90]], reacao: [[0, 5], [50, 2], [100, 1], [150, 2], [172, 4]],
    cena: { falas: [[0, 'MAREMOTO!'], [55, 'ATORDOADO!'], [105, 'PRISÃO AQUÁTICA!'], [150, 'FLUXO E REFLUXO!']], vitima: [[0, 'sobe'], [50, 'normal']],
      objetos: [{ fx: 'nami/maremoto', de: 0, ate: 40, alvo: 'v', dy: -230, k: 1.0, anim: 'atravessa' }, { fx: 'nami/espuma', de: 48, ate: 70, alvo: 'v', dy: -40, k: 0.8, uma: true },
        { fx: 'comum/tontura', de: 50, ate: 105, alvo: 'v', dy: -430, k: 0.5 }, { fx: 'nami/bolha', de: 100, ate: 150, alvo: 'v', dy: -220, k: 0.9 },
        { fx: 'nami/projetil-agua', de: 148, ate: 172, alvo: 'v', dy: -230, k: 0.6, luz: true }, { fx: 'nami/espuma', de: 170, ate: 195, alvo: 'v', dy: -200, k: 0.8, uma: true }],
      sons: [[0, 'onda'], [50, 'queda-chao'], [100, 'borbulha'], [148, 'agua'], [172, 'agua']] } } }));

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
  jesus: { andarFrente: 520, andarTras: 440, vida: 1040 },
  bistecone: { andarFrente: 560, andarTras: 450, vida: 950 },
};
