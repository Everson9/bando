// Builds the list of every non-character image the fighting game needs (stages, screens, HUD, portraits,
// effects) and writes it to scripts/arte-assets.json, which scripts/arte-gerar.js consumes.
// Usage: node scripts/arte-manifesto.js
// Output paths are under assets/jogo-luta/ (raw generations; arte-processar.py writes the game-ready copies).
const fs = require('fs');
const path = require('path');

const PERS = 'assets/personagens';
const ref = (slug) => `${PERS}/${slug}/modelo.png`;

const LOOK = 'bold cartoon style with a light anime influence, like a modern hand-drawn 2D fighting game: clean thick black outlines, flat vibrant colors with two-tone cel shading, light from the top-left';
const MAGENTA = 'Plain flat magenta background (#FF00FF) filling the whole canvas edge to edge: no dark background, no gradient, no glow behind the subject, no floor, no shadow';

const items = [];

// ---- stages -------------------------------------------------------------------------------------------
const STAGE = 'Side view of a fighting game arena seen from the front at eye level. A flat floor runs across the whole width in the bottom 20% of the image (the fighters will stand on it), with a clear horizontal ground line. The middle band at fighter height is kept readable and uncluttered; the detail lives in the background and at the edges. Colors a little softer and less saturated than the characters so the fighters stand out.';
const stages = {
  'academia': 'A huge old-school bodybuilding gym at night: racks of iron plates and dumbbells, mirrors along the back wall, a squat rack, chalk dust floating in warm overhead spotlights, rubber floor with painted lines.',
  'laboratorio': 'A slightly mad chemistry lab: shelves of glowing green and blue flasks, bubbling beakers, a big chalkboard covered in molecule drawings (no readable text), steel benches, tiled floor, green light spilling around.',
  'estudio-live': 'A giant streamer bedroom turned arena: walls of RGB LED strips in purple and cyan, huge monitors showing abstract chat bubbles and emotes (no readable text), a ring light, a gaming chair in the background, neon-lit carpet floor.',
  'mangue-recife': 'Recife mangrove at golden sunset in manguebeat spirit: mangrove roots over the mud, wooden stilt houses, a big satellite dish antenna planted in the mud, crabs on the roots, the city bridges in the distance, mud and wooden boardwalk floor.',
  'sertao-vaquejada': 'A northeastern Brazilian vaquejada arena at sunset in the sertão: wooden fences, sand track, mandacaru cactus, string lights and colored flags over the stands, a parked accordion stage far away, orange dusty sky.',
  'floresta': 'Amazon rainforest by a wide river: a gigantic samaúma tree, hanging vines, scarlet macaws, mist over the water, rays of light through the canopy, forest floor of roots and leaves.',
  'rua-neon': 'A Los Angeles street at night in 80s synthwave mood: wet asphalt reflecting pink and cyan neon signs (no readable text), a closed diner, a retro sports car parked on the side, palm trees silhouetted against a purple sky.',
  'masmorra-portal': 'A dark dungeon gate raid site: ancient stone ruins, a huge glowing blue portal in the background, purple shadow mist creeping on the cracked stone floor, broken pillars, floating embers.',
  'mar-da-galileia': 'A calm sea shore at dawn in ancient Galilee: small wooden fishing boats, nets drying on poles, olive trees and soft hills, golden sunlight reflecting on still water, a pebble beach floor.',
  'recife-de-coral': 'An enchanted underwater coral reef temple: giant colorful corals, sunken stone arches covered in shells, schools of small fish, light beams from the surface, glowing sea plants, sandy sea floor.',
  'quintal-suburbio': 'An American suburban backyard on a sunny afternoon: a wooden fence, a barbecue grill, a garden hose, a kiddie pool, a two-story house in the background, trimmed grass floor.',
  'palco-show': 'A huge Brazilian concert stage at night seen from the stage edge: rows of colored spotlights and lasers, giant speaker stacks, a cheering crowd silhouette far in the dark, smoke machines, a glossy black stage floor.',
};
for (const [id, desc] of Object.entries(stages)) {
  items.push({ id: `cenario-${id}`, dest: `assets/jogo-luta/cenarios/${id}.png`, kind: 'bg',
    prompt: `Generate an image with your image generation tool. 2D fighting game stage background, hand-painted, ${LOOK}. Landscape image 1536x1024. ${STAGE} ${desc} No characters, no people in the foreground, no text, no letters, no logos, no watermark, no UI.` });
}

// ---- screens ------------------------------------------------------------------------------------------
const SCREEN = (desc) => `Generate an image with your image generation tool. Background art for a 2D fighting game menu screen, ${LOOK}. Landscape image 1536x1024. ${desc} No characters, no text, no letters, no logos, no watermark, no buttons or UI.`;
const screens = {
  'titulo': 'Epic title screen: a fighting arena under dramatic crossing spotlights, a roaring crowd silhouette, sparks and confetti in the air, orange and purple energy. Leave the upper-middle third calm and darker for the game logo.',
  'menu': 'Energetic abstract menu background: diagonal halftone stripes and speed lines in deep purple, magenta and orange, subtle comic-book texture, a soft glow on the left side. Calm enough for menu text on top.',
  'selecao': 'Character select screen background: a dark arena with two spotlight circles on the floor, one on the left in red and one on the right in blue, a glowing hexagon grid on the back wall, floating dust. The center is darker for a grid of portraits.',
  'versus': 'Versus screen background: the image split by a jagged diagonal lightning bolt from top-right to bottom-left, the left half fiery red-orange energy, the right half electric blue energy, crackling sparks along the split.',
  'vitoria': 'Victory screen background: a golden spotlight on a small podium in a dark arena, confetti and gold sparkles raining down, warm rim light, the crowd cheering in silhouette.',
  'configuracoes': 'Settings and pause screen background: a dark studio with a big glowing audio mixing console and equalizer bars in purple and cyan, blurred bokeh lights. Calm and dark for menus on top.',
};
for (const [id, desc] of Object.entries(screens)) {
  items.push({ id: `tela-${id}`, dest: `assets/jogo-luta/telas/${id}.png`, kind: 'bg', prompt: SCREEN(desc) });
}

// Loading screens: two fighters squaring off (two model sheets attached).
const duelos = [['balestrin', 'cariani'], ['keanu', 'ryan-gosling'], ['chico-science', 'joao-gomes'], ['marina-silva', 'jesus'], ['bistecone', 'eddie-murphy'], ['jin-woo', 'nami']];
for (const [a, b] of duelos) {
  items.push({ id: `carregando-${a}-x-${b}`, dest: `assets/jogo-luta/telas/carregando-${a}-x-${b}.png`, kind: 'bg', refs: [ref(a), ref(b)],
    prompt: `Generate an image with your image generation tool. Using the two attached model sheets as the exact references for two characters (same faces, hair, outfits and colors), create a loading screen illustration for a 2D fighting game, ${LOOK}. Landscape image 1536x1024. The first character on the left facing right and the second character on the right facing left, both full body in fighting stances, squaring off with energy crackling between them, dramatic low camera, an arena with spotlights and sparks behind them. No text, no letters, no logos, no watermark.` });
}

// ---- logo and texts (sprites with lettering) --------------------------------------------------------
const TEXT = (words, extra) => `Generate an image with your image generation tool. A 2D fighting game title lettering that reads exactly "${words}" (only these letters, spelled exactly like this), ${extra}, thick black outline around the letters, ${LOOK}. Centered with margin, nothing cropped. Landscape image 1536x1024. ${MAGENTA}, no other text, no watermark.`;
const texts = {
  'logo': ['PANCADARIA DO BANDO', 'big chunky arcade logo, the word PANCADARIA large on top and DO BANDO smaller below, orange-to-yellow gradient letters with a purple 3D extrusion, sparks and a cracked-impact burst behind the letters'],
  'vs': ['VS', 'huge metallic letters, red on the V and blue on the S, electric sparks'],
  'round-1': ['ROUND 1', 'bold silver letters with orange fire edges'],
  'round-2': ['ROUND 2', 'bold silver letters with orange fire edges'],
  'round-final': ['ROUND FINAL', 'bold silver letters with red fire edges'],
  'lute': ['LUTE!', 'explosive yellow-orange letters with an impact burst'],
  'ko': ['K.O.', 'giant red letters shattering like glass, impact cracks'],
  'perfeito': ['PERFEITO!', 'shiny golden letters with sparkles'],
  'tempo': ['TEMPO!', 'cyan letters with a clock-shaped burst'],
  'vitoria': ['VITÓRIA!', 'golden letters with laurel and confetti accents'],
  'empate': ['EMPATE', 'grey-blue letters with a cracked edge'],
  'super': ['SUPER!', 'electric purple letters with lightning'],
  'combo': ['COMBO', 'italic speedy orange letters with motion lines'],
};
for (const [id, [words, extra]] of Object.entries(texts)) {
  items.push({ id: `texto-${id}`, dest: `assets/jogo-luta/ui/texto-${id}.png`, kind: 'sprite', prompt: TEXT(words, extra) });
}

// ---- HUD pieces -----------------------------------------------------------------------------------------
const UI = (desc, shape) => `Generate an image with your image generation tool. ${desc}, a 2D fighting game interface piece, ${LOOK}, polished arcade look. ${shape} ${MAGENTA}. No text, no numbers, no letters, no watermark.`;
const hud = {
  'barra-vida': ['A long horizontal health bar frame for player 1: an ornate metal frame with orange accents, a round slot on the far left for the character portrait, the long interior of the bar left completely EMPTY and magenta so a color fill can be drawn inside by code', 'Wide image 1536x1024, the bar spanning most of the width in the middle.'],
  'barra-super': ['A horizontal super meter frame split into 3 equal segments: dark metal frame with purple glowing edges, every segment interior left completely EMPTY and magenta', 'Wide image 1536x1024, the bar spanning most of the width in the middle.'],
  'relogio': ['A round timer frame for the top center of the screen: a shield-shaped metal emblem with a big EMPTY magenta circle in the middle for the numbers, small wings on the sides', 'Square image 1024x1024, centered.'],
  'marcadores-round': ['Two round-win markers side by side: on the left an unlit dark grey star gem, on the right a lit glowing golden star gem', 'Landscape image 1536x1024, the two gems large and centered with space between them.'],
  'cursor-p1-p2': ['Two square character-select cursor frames side by side: the left one thick and glowing red with a small tab on top, the right one thick and glowing blue with a small tab on top, the inside of both frames EMPTY and magenta', 'Landscape image 1536x1024, both frames large and centered.'],
  'moldura-retrato': ['A square portrait slot frame for a character select grid: a beveled dark metal square with thin orange edges, the inside EMPTY and magenta', 'Square image 1024x1024, centered.'],
  'botao': ['Two wide menu button plates one above the other: the top one dark purple metal (normal), the bottom one bright orange glowing (selected), both with angled arcade-style corners and EMPTY centers for text', 'Landscape image 1536x1024, both buttons large and centered.'],
};
for (const [id, [desc, shape]] of Object.entries(hud)) {
  items.push({ id: `hud-${id}`, dest: `assets/jogo-luta/ui/hud-${id}.png`, kind: 'sprite', prompt: UI(desc, shape) });
}
items.push({ id: 'hud-icones', dest: 'assets/jogo-luta/ui/hud-icones.png', kind: 'sheet',
  prompt: `Generate an image with your image generation tool. A sheet of 6 menu icons for a 2D fighting game settings screen, ${LOOK}, white icons with an orange accent and thick black outline. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells, one icon centered in each cell with lots of margin, in this order: 1) speaker with sound waves (master volume), 2) music note (music), 3) explosion burst (sound effects), 4) game controller (controls), 5) expand-arrows square (fullscreen), 6) left arrow (back). ${MAGENTA}. No text, no watermark.` });

// ---- portraits ------------------------------------------------------------------------------------------
const CAST = ['balestrin', 'cariani', 'bistecone', 'eddie-murphy', 'keanu', 'jesus', 'ryan-gosling', 'marina-silva', 'joao-gomes', 'peter-griffin', 'chico-science', 'caneta-azul', 'jin-woo', 'nami'];
for (const slug of CAST) {
  items.push({ id: `retrato-${slug}`, dest: `assets/jogo-luta/retratos/${slug}.png`, kind: 'sprite', refs: [ref(slug)],
    prompt: `Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors), draw a character select portrait for a 2D fighting game: head and upper torso (bust), three-quarter view facing right, a confident fighting-game expression full of personality, dramatic rim light. ${LOOK}. Square image 1024x1024, the bust centered and filling most of the frame, top of the head fully visible. ${MAGENTA}. No text, no watermark.` });
}

// ---- effects --------------------------------------------------------------------------------------------
const SHEET = (desc) => `Generate an image with your image generation tool. A 6-frame animation sheet of a visual effect for a 2D fighting game: ${desc}. ${LOOK}. Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One drawing per cell, 6 frames in reading order (left to right, top row then bottom row), each centered in its cell, never crossing into another cell, with clear magenta space between them. ${MAGENTA}. Draw only the effect: no fighters, no people, no text, no numbers, no grid lines, no watermark.`;
const PROP = (desc) => `Generate an image with your image generation tool. A single game prop for a 2D fighting game: ${desc}. ${LOOK}. One object centered, fully visible with margin around it, nothing cropped. Square image 1024x1024. ${MAGENTA}. No people, no text, no watermark.`;
const fx = (dir, id, kind, desc) => items.push({ id: `fx-${dir}-${id}`, dest: `assets/jogo-luta/fx/${dir}/${id}.png`, kind, prompt: kind === 'sheet' ? SHEET(desc) : PROP(desc) });

// common
fx('comum', 'impacto-leve', 'sheet', 'a small hit spark: a white-yellow starburst flash that pops, peaks and fades with a few flying sparks');
fx('comum', 'impacto-forte', 'sheet', 'a big heavy hit explosion: an orange-white starburst with a shockwave ring and flying debris lines, growing then breaking apart');
fx('comum', 'bloqueio', 'sheet', 'a block spark: a blue-white hexagonal shield flash that ripples and fades');
fx('comum', 'poeira', 'sheet', 'a dust cloud puff on landing: brownish-grey cartoon dust balls spreading sideways along the ground and dissipating');
fx('comum', 'ko-explosao', 'sheet', 'a knockout flash: a huge white-red radial burst with comic speed lines filling the cell, then fading');
fx('comum', 'super-ativacao', 'sheet', 'a super move activation: a vertical pillar of purple and gold energy with swirling light rings, rising and bursting');
fx('comum', 'aura', 'sheet', 'a looping power aura: transparent orange-yellow flames flickering upward in an oval shape, empty in the middle where a fighter would stand');
fx('comum', 'fumaca-sumir', 'sheet', 'a cartoon smoke puff for appearing/disappearing: a white-grey cloud bursting out and thinning away with little stars');
fx('comum', 'tontura', 'sheet', 'dizzy stars: a small ring of yellow cartoon stars and birds spinning in a circle, loop');
fx('comum', 'cura', 'sheet', 'a healing effect: soft green and white sparkles and plus-sign shapes rising upward and fading');

// per character (from the move list in .specs/arte/personagens-2d.md)
fx('balestrin', 'shake', 'prop', 'a big protein shaker bottle, black lid, neon green liquid inside');
fx('balestrin', 'aura-pre-treino', 'sheet', 'an intense pre-workout buff: red-orange energy veins and pulsing muscle-power aura with sweat drops flying, loop');
fx('balestrin', 'rachadura', 'sheet', 'a ground crack from a giant leg-day stomp: the floor splitting outward with rocks and dust bursting up, then settling');
fx('cariani', 'ampola', 'prop', 'a glass chemistry ampoule vial filled with glowing toxic green liquid, cork top');
fx('cariani', 'explosao-quimica', 'sheet', 'a chemical explosion: a green-yellow bubbling blast with glass shards and toxic bubbles');
fx('cariani', 'nuvem-veneno', 'sheet', 'a lingering toxic gas cloud: a low wide green poison cloud with skull-shaped bubbles drifting, loop');
fx('cariani', 'lousa', 'prop', 'a big standing classroom chalkboard on a wooden frame with wheels, covered in white chalk molecule diagrams and arrows (no readable words)');
fx('cariani', 'moleculas', 'sheet', 'glowing molecule orbs: colorful atom balls connected by bright energy bonds, appearing one by one and linking into a chain');
fx('bistecone', 'emotes', 'sheet', 'six different flying chat emote faces as projectiles: laughing face, fire, skull, heart, crying-laughing, sunglasses face, each a round cartoon icon with a motion trail');
fx('bistecone', 'caixa-donate', 'prop', 'a mystery gift box falling from above: purple and gold wrapped box with a big bow and a glowing question mark sticker');
fx('bistecone', 'donate-resultados', 'sheet', 'six mystery box outcomes popping out: 1) green heart (heal), 2) lit bomb (damage), 3) red up-arrow (buff), 4) rubber chicken (troll), 5) gold coins, 6) confetti burst');
fx('bistecone', 'raid', 'sheet', 'a stampede of a raid: a wave of tiny cartoon fans with headsets and glowing chat bubbles charging forward, filling more of the cell each frame');
fx('eddie-murphy', 'ondas-risada', 'sheet', 'stunning laughter sound waves: big yellow comic sound-wave rings expanding forward with tiny laughing mouths, loop');
fx('eddie-murphy', 'burro', 'sheet', 'an original talking cartoon donkey sidekick (grey, big teeth, huge expressive eyes, not any existing character): trotting in, talking excitedly, gesturing with its hoof, laughing, facing right');
fx('keanu', 'lapis', 'prop', 'a sharp yellow wooden pencil flying horizontally pointing right, with a speed trail');
fx('keanu', 'cachorro', 'sheet', 'a loyal beagle puppy: running in, barking, jumping, sitting proudly, facing right');
fx('keanu', 'flash-disparo', 'sheet', 'muzzle-flash style impact flashes: sharp orange-white star flashes with smoke wisps, short and punchy');
fx('jesus', 'agua', 'sheet', 'water spreading on the ground: a clear blue ripple puddle expanding with sparkles of light, loop');
fx('jesus', 'paes-e-peixes', 'sheet', 'six food projectiles glowing softly: round bread loaf, fish, baguette, fish, small bread roll, fish, each with a gentle golden glow');
fx('jesus', 'luz-divina', 'sheet', 'a divine light beam: a warm golden-white column of light from above with floating feathers of light, growing then fading');
fx('jesus', 'projetil-luz', 'sheet', 'a soft orb of golden light flying right, pulsing, with a sparkling trail');
fx('ryan-gosling', 'palito', 'prop', 'a thin wooden toothpick flying horizontally pointing right with a speed trail');
fx('ryan-gosling', 'rastro-escorpiao', 'sheet', 'a dash trail shaped like a golden scorpion: a glowing gold scorpion silhouette streak stretching right, then fading');
fx('ryan-gosling', 'ambiente-neon', 'bg', null);
fx('marina-silva', 'arvore', 'sheet', 'a tree growing out of the ground: from a sprout to a thick young tree with roots breaking the floor, 6 growth stages');
fx('marina-silva', 'cipo', 'sheet', 'a whipping jungle vine with leaves: lashing forward to the right, curling, grabbing, and pulling back');
fx('marina-silva', 'arara', 'sheet', 'a scarlet macaw flying to the right, wing-flap cycle, loop');
fx('marina-silva', 'floresta-demarcacao', 'bg', null);
fx('joao-gomes', 'laco', 'sheet', 'a cowboy lasso rope: spinning loop overhead, then flying forward to the right and tightening');
fx('joao-gomes', 'onda-chao', 'sheet', 'a ground shockwave from a piseiro dance stomp: a dusty orange wave rolling along the floor to the right with musical notes');
fx('joao-gomes', 'cavalo', 'sheet', 'a brown vaquejada horse with saddle (no rider), galloping to the right, gallop cycle loop');
fx('joao-gomes', 'notas-sanfona', 'sheet', 'floating musical notes and a small red accordion bouncing, colorful notes spreading out');
fx('peter-griffin', 'galinha', 'sheet', 'an original giant angry yellow rooster-like chicken fighter (not any existing character): taunting, flapping, pecking, punching with a wing, facing left');
fx('peter-griffin', 'destrocos', 'sheet', 'cartoon debris flying: broken wooden planks, bricks and dust bursting out and falling');
fx('chico-science', 'onda-sonora', 'sheet', 'a rhythmic drum sound wave: concentric orange and green beat rings pulsing outward to the right in time');
fx('chico-science', 'caranguejo', 'sheet', 'a mangrove crab with a visible glowing brain on top of its shell: walking sideways to the right, then pinching with its claws');
fx('chico-science', 'lama', 'sheet', 'mud splashes from the mangrove: dark brown mud splatters bursting up and dripping');
fx('caneta-azul', 'caneta', 'prop', 'a blue ballpoint pen flying horizontally pointing right with a blue ink trail');
fx('caneta-azul', 'notas', 'sheet', 'blue musical notes and little blue pens swirling outward in a fun spiral');
fx('caneta-azul', 'palavras', 'sheet', 'six comic lettering bursts as projectiles reading exactly: "AZUL", "CANETA", "AZUL", "CANETA", "AZUL", "CANETA" in chunky blue letters with a white outline');
fx('jin-woo', 'corte-sombra', 'sheet', 'a dark slash: a crescent purple-black blade slash arc with shadow particles, sweeping right');
fx('jin-woo', 'aura-roxa', 'sheet', 'a telekinetic dark aura: purple-black flames and floating shadow wisps, loop');
fx('jin-woo', 'cavaleiro-sombra', 'sheet', 'an original shadow knight summon (black armor glowing purple eyes, made of dark smoke): rising out of a black puddle, drawing a sword, charging right');
fx('jin-woo', 'inseto-sombra', 'sheet', 'an original insectoid shadow warrior summon (dark chitin, glowing purple eyes, made of dark smoke): emerging from the ground, screeching, lunging right');
fx('jin-woo', 'portal-sombra', 'sheet', 'a black-purple shadow puddle portal opening on the ground, swirling and closing');
fx('nami', 'bolha', 'sheet', 'a big trapping water bubble: forming from droplets, flying right, wobbling, then popping into a splash');
fx('nami', 'projetil-agua', 'sheet', 'a bouncing water bolt: a swirling blue water orb with a foamy trail flying right, loop');
fx('nami', 'maremoto', 'sheet', 'a giant tidal wave crashing to the right: a towering curling blue wave with white foam, building up then crashing');
fx('nami', 'espuma', 'sheet', 'a water impact splash: white foam and blue droplets bursting out and falling');

// cinematic supers (owner, 11/10): the props and effects of each scene
fx('joao-gomes', 's2-placa', 'prop', 'a rustic wooden sign on a post with chunky painted letters reading exactly "VALEU O BOI!", a little crooked, cartoon');
fx('chico-science', 's2-antena', 'prop', 'a satellite dish antenna on a pole stuck in a lump of dark mangrove mud, slightly rusty, with a few colorful ribbons tied to it');
fx('chico-science', 's2-caranguejo', 'sheet', 'a funny mangrove crab wearing round dark sunglasses, dancing and snapping its claws to a beat, loop');
fx('cariani', 's2-carrinho', 'prop', 'a beauty salon cart on wheels loaded with nail polish bottles, a hair dryer, curlers and bubbling pink and green chemistry flasks');
fx('cariani', 's2-nuvem-rosa', 'sheet', 'a cartoon explosion of pink cosmetic smoke with sparkles, little hearts and flying curlers, growing then dissolving');
fx('eddie-murphy', 's2-banana', 'prop', 'a single ripe yellow banana, cartoon, slightly curved, facing right');
fx('keanu', 's2-banco', 'prop', 'a plain wooden park bench with iron legs seen from the side, empty');
fx('keanu', 's2-codigo', 'sheet', 'falling columns of bright green digital rain glyphs (abstract symbols, no readable text) streaming down, loop');
fx('jesus', 's2-paes', 'sheet', 'round golden bread loaves multiplying: one loaf, then two, then many, then a big pile of breads raining down, warm golden glow');
fx('ryan-gosling', 's2-carro', 'prop', 'a sleek 1970s American muscle car in dark silver seen exactly from the side facing right, headlights on, no driver visible, no logos');
fx('marina-silva', 's2-placa', 'prop', 'a green wooden sign on a post with white painted letters reading exactly "AREA PROTEGIDA", with a little leaf drawing');
fx('marina-silva', 's2-cosmos', 'sheet', 'a burst of cosmic sky: stars, small planets with rings and swirling galaxies spreading out in a circle, magical, loop');
fx('peter-griffin', 's2-nuvem-briga', 'sheet', 'a classic cartoon fight cloud: a rolling white-grey dust ball with fists, feet, feathers and stars poking out, loop');
fx('caneta-azul', 's2-tinta', 'sheet', 'a huge splash of blue ballpoint pen ink bursting out in drops and splats, then dripping down');
fx('nami', 's2-moedas', 'sheet', 'a burst of shiny gold coins flying up and raining down with sparkles');

// full-screen super backgrounds (replace the stage during the super)
const SUPER_BG = {
  'fx-ryan-gosling-ambiente-neon': 'A Literally Me super background: a dark empty city at night bathed in hot pink and electric cyan neon light streaks, rain, lens flares, intense synthwave mood. The floor is wet reflective asphalt along the bottom 20%.',
  'fx-marina-silva-floresta-demarcacao': 'A Demarcação super background: the whole arena taken over by a lush rainforest, giant tree trunks, hanging vines, flying macaws, green light rays. The floor is forest ground along the bottom 20%.',
};
for (const it of items) {
  if (SUPER_BG[it.id]) {
    it.kind = 'bg';
    it.prompt = `Generate an image with your image generation tool. Full-screen 2D fighting game super move background, hand-painted, ${LOOK}. Landscape image 1536x1024. ${SUPER_BG[it.id]} No characters, no people, no text, no logos, no watermark.`;
  }
}

// Light effects (flashes, glows, energy) are drawn on pure black and composited additively in the game:
// the generator refuses magenta behind glows anyway, and black-to-alpha is the standard VFX path.
const LUZ = new Set(['fx-comum-impacto-leve', 'fx-jesus-agua', 'fx-comum-impacto-forte', 'fx-comum-bloqueio', 'fx-comum-ko-explosao', 'fx-comum-super-ativacao',
  'fx-comum-aura', 'fx-comum-fumaca-sumir', 'fx-comum-cura', 'fx-balestrin-aura-pre-treino', 'fx-cariani-explosao-quimica',
  'fx-cariani-nuvem-veneno', 'fx-cariani-moleculas', 'fx-eddie-murphy-ondas-risada', 'fx-keanu-flash-disparo',
  'fx-jesus-luz-divina', 'fx-jesus-projetil-luz', 'fx-ryan-gosling-rastro-escorpiao', 'fx-chico-science-onda-sonora',
  'fx-nami-projetil-agua', 'fx-nami-espuma',
  // the cinematic supers' glowing effects (the generator drew them over a dark glow anyway)
  'fx-marina-silva-s2-cosmos', 'fx-cariani-s2-nuvem-rosa', 'fx-caneta-azul-s2-tinta', 'fx-keanu-s2-codigo']);
// opaque drawings that came over a dark background: cut from the edges (arte-processar.py dark_to_alpha)
const ESCURO = new Set(['fx-chico-science-s2-caranguejo', 'fx-peter-griffin-s2-nuvem-briga', 'fx-jesus-s2-paes', 'fx-nami-s2-moedas']);
const BLACK = 'Pure solid black background (#000000) filling the whole canvas edge to edge, no gradient, no vignette, no colored haze in the background: the effect is composited additively in the game, so only the effect itself has color and light';
for (const it of items) {
  if (ESCURO.has(it.id)) it.fundo = 'escuro';
  if (LUZ.has(it.id)) { it.fundo = 'preto'; it.prompt = it.prompt.replace(MAGENTA, BLACK).replace(/clear magenta space/g, 'clear black space'); }
}

const out = path.join(__dirname, 'arte-assets.json');
fs.writeFileSync(out, JSON.stringify(items, null, 2));
const by = {};
for (const it of items) by[it.kind] = (by[it.kind] || 0) + 1;
console.log(`${items.length} imagens -> ${path.relative(process.cwd(), out)}`, by);
