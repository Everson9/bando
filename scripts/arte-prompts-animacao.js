// Generates .specs/arte/prompts-animacao.md: one image prompt per animation sheet (8 common + 3 specials per character).
// Each sheet is 1536x1024 = 3 columns x 2 rows of 512x512 cells, 6 frames in reading order.
// Usage: node scripts/arte-prompts-animacao.js
const fs = require('fs');
const path = require('path');

const R = path.resolve(__dirname, '..');
const BASE = path.join(R, 'assets', 'personagens');

const STYLE = 'Same 2D fighting game art style as the attached model sheet: clean thick black outlines, flat vibrant colors, two-tone cel shading, light from the top-left.';
const GRID = 'Landscape image 1536x1024 split into an invisible grid of 3 columns x 2 rows of equal 512x512 cells. One full-body figure per cell, 6 frames in reading order (left to right, top row then bottom row). Each figure centered horizontally in its cell, feet on the same baseline near the bottom of every cell, same scale in every cell, never crossing into another cell, with clear magenta space between figures. The character faces RIGHT in every frame. Plain flat magenta background (#FF00FF), no floor, no shadow, no text, no numbers, no grid lines.';
const ONLY = 'Draw only the character (and objects held in the hand). The opponent, projectiles, big effects and summoned creatures are NOT drawn: they are separate assets.';

const COMMON = [
  ['idle', 'Idle breathing loop in fighting stance: subtle breathing, shoulders and fists rising and falling, feet planted. Frame 6 loops back to frame 1.'],
  ['andar', 'Walk cycle moving forward in fighting stance, guard up, feet alternating. Loops.'],
  ['pulo', 'Vertical jump: 1) crouch to prepare, 2) takeoff, 3) rising with knees tucked, 4) peak of the jump, 5) falling, 6) landing crouch.'],
  ['defesa-dano', '1) crouching guard, 2) crouching block, 3) standing block with forearms in front of the face, 4) hit reaction to the face (head snapped back), 5) hit reaction to the stomach (bent forward), 6) dizzy/stunned, wobbling.'],
  ['soco', 'Frames 1-3: quick jab (guard, arm fully extended forward, return). Frames 4-6: heavy punch (wind-up pulling the arm back, powerful straight punch with the body twisting, recovery).'],
  ['chute', 'Frames 1-3: standing kick (knee up, leg extended forward at stomach height, return). Frames 4-6: crouching low sweep (crouch, leg sweeping forward along the ground, return).'],
  ['nocaute', '1) hit and flying backwards, 2) falling through the air, 3) lying on the back on the ground, 4) pushing up from the ground, 5) kneeling, getting up, 6) back to fighting stance.'],
  ['intro-vitoria', 'Frames 1-3: entrance intro — INTRO. Frames 4-6: victory celebration — VICTORY.'],
];

// [name, file of reference, body note, intro, victory, [special1, special2, super]] — each special: [slug, 6-frame description]
const CHARS = {
  'balestrin': ['01 — Júlio Balestrin', 'Heavy and slow: wide base, big powerful movements.', 'flexing a double-biceps pose', 'front lat spread pose shouting', [
    ['supino-humano', 'Human Bench Press: 1) lunging forward with both arms reaching, 2) grabbing an invisible opponent at chest height, 3) lifting it over the head with both arms straight, 4) arms bent lowering it (rep), 5) arms straight pressing it up again, 6) throwing it forward.'],
    ['pre-treino', 'Pre-workout: 1) pulling out a shaker bottle, 2) drinking with the head back, 3) finishing, crushing the bottle, 4) roaring with veins popping, 5) energized stance trembling, 6) energized stance trembling (slight variation, loops with 5).'],
    ['super-dia-de-perna', 'SUPER Leg Day: 1) planting the feet wide, 2) deep squat, 3) standing up explosively, 4) deep squat again, 5) jumping up high, 6) landing in a squat slamming the ground.'],
  ]],
  'bistecone': ['03 — Bistecone', 'Fast and expressive, streamer energy with big gestures.', 'waving at the camera like starting a live stream', 'pointing at the camera with both hands, huge smile', [
    ['chat-spam', 'Chat Spam: 1) holding up a phone, 2) typing fast with both thumbs, 3) typing, excited, 4) thrusting the phone forward, 5) arm extended forward commanding, 6) back to stance.'],
    ['donate-surpresa', 'Surprise Donation: 1) startled by a notification sound, 2) pointing up at the sky, 3) looking up expectant, 4) catching a box above the head, 5) opening the box, 6) shocked reaction.'],
    ['super-raid', 'SUPER Raid: 1) shouting with hands cupped around the mouth, 2) both arms raised calling the crowd, 3) jumping celebrating, 4) pointing forward commanding the charge, 5) ducking and covering the head, 6) frozen dramatic pose like a screenshot.'],
  ]],
  'cariani': ['02 — Renato Cariani', 'Strong and precise, confident teacher posture.', 'pulling the lab goggles down over the eyes', 'arms crossed, satisfied nod', [
    ['formula-molecular', 'Molecular Formula: 1) pulling a glass vial from the pocket, 2) shaking the vial, 3) winding up to throw, 4) throwing overhand, 5) follow-through, 6) back to stance.'],
    ['aula-na-lousa', 'Blackboard Lesson: 1) raising a piece of chalk, 2) writing in the air in front of him, 3) writing, 4) tapping the air firmly with the chalk, 5) standing behind the (invisible) board with arms crossed, 6) back to stance.'],
    ['super-reacao-em-cadeia', 'SUPER Chain Reaction: 1) pointing forward with the index finger, 2) drawing a line in the air, 3) drawing a second line, 4) snapping the fingers, 5) shielding the face with the forearm, 6) confident pose adjusting the goggles.'],
  ]],
  'eddie-murphy': ['04 — Eddie Murphy', 'Comic, very expressive face, loose and playful movements.', 'laughing and pointing at the opponent', 'laughing hysterically with the hand on the belly', [
    ['risada', 'Stunning Laugh: 1) inhaling, chest up, 2) starting to laugh, 3) laughing harder, head back, 4) laughing at full volume, mouth wide open, 5) bent over laughing, 6) wiping a tear, back to stance.'],
    ['troca-de-personagem', 'Character Swap: 1) spinning, 2) spinning faster (blurred), 3) jumping up high, 4) falling belly-first, 5) belly slam on the ground, 6) bouncing back up.'],
    ['super-burro', 'SUPER Talking Donkey: 1) whistling with fingers, 2) looking to the side expectant, 3) gesturing wildly while talking, 4) talking, hands on hips, 5) talking, arms spread, 6) exhausted, shrugging.'],
  ]],
  'keanu': ['05 — Keanu Reeves', 'Technical and economical, calm precise movements.', 'buttoning the suit jacket, serious stare', 'quiet nod, hands at the sides', [
    ['lapis', 'Pencil: 1) pulling a pencil from the inner jacket pocket, 2) holding it like a knife, 3) aiming, 4) throwing it forward, 5) follow-through, 6) back to guard.'],
    ['bullet-time', 'Bullet Time: 1) parry stance, 2) leaning back, 3) leaning far back almost horizontal (Matrix dodge), 4) springing back up, 5) fast counter palm strike, 6) back to guard.'],
    ['super-john-wick', 'SUPER John Wick: 1) crouching to pet a dog (not drawn), 2) standing, cold stare, 3) elbow strike, 4) spinning back kick, 5) judo throw motion, 6) final pose adjusting the cuffs.'],
  ]],
  'jesus': ['07 — Jesus', 'Calm and serene, no gratuitous aggression; defensive open-palm martial style.', 'arms opening in a gentle blessing', 'serene smile, hands together', [
    ['andar-sobre-aguas', 'Walking on Water: 1) palm lowered toward the ground, 2) stepping forward calmly, 3) gliding pose, 4) gliding pose (variation), 5) gliding pose (loops with 3), 6) stopping, serene.'],
    ['multiplicacao', 'Multiplication: 1) raising both hands, 2) looking up, 3) hands glowing, holding bread, 4) tossing bread forward gently, 5) hand over the heart (healing), 6) back to stance.'],
    ['super-outra-face', 'SUPER Turn the Other Cheek: 1) calm stance, eyes closed, 2) waiting stance (loop), 3) taking a hit, head turned, 4) turning back, glowing, 5) pushing both palms forward releasing light, 6) serene pose.'],
  ]],
  'ryan-gosling': ['08 — Ryan Gosling', 'Cool and contained, minimal expression, economical movements.', 'chewing the toothpick, slow stare', 'leaning back, hands in jacket pockets', [
    ['palito', 'Toothpick: 1) taking the toothpick from the mouth, 2) holding it between fingers, 3) flicking it forward, 4) follow-through, 5) putting a new one in the mouth, 6) back to stance.'],
    ['escorpiao', 'Scorpion Jacket: 1) lowering the body, 2) dashing forward, 3) dashing (stretched), 4) raising the foot, 5) stomping down hard, 6) recovery.'],
    ['super-literally-me', 'SUPER Literally Me: 1) turning the head to stare straight at the viewer, 2) cracking the knuckles, 3) slow heavy punch, 4) slow elbow, 5) slow knee strike, 6) walking away, back turned showing the scorpion.'],
  ]],
  'marina-silva': ['09 — Marina Silva', 'Firm and natural gestures, controlled and grounded.', 'adjusting the blazer, determined look', 'raising a fist, confident smile', [
    ['floresta-em-pe', 'Standing Forest: 1) kneeling, palm on the ground, 2) palm pressing, 3) rising with the arm lifting upward, 4) arm raised high, 5) holding, 6) back to stance.'],
    ['cipo', 'Vine Whip: 1) arm pulled back, 2) whipping motion forward, 3) arm fully extended, 4) pulling back hard with both hands, 5) holding tight, 6) releasing.'],
    ['super-demarcacao', 'SUPER Demarcation: 1) raising both arms, 2) arms wide open, 3) commanding gesture forward, 4) both hands pulling, 5) arms crossing, 6) final pose, chin up.'],
  ]],
  'joao-gomes': ['10 — João Gomes', 'Cowboy and piseiro dance body language, bouncy rhythm.', 'tipping the cap, big smile', 'dancing piseiro steps', [
    ['laco', 'Cowboy Lasso: 1) swinging a lasso above the head, 2) swinging (variation), 3) throwing forward, 4) arm extended, 5) pulling back with both hands, 6) coiling the rope.'],
    ['pisada-piseiro', 'Piseiro Stomp: 1) dance step, 2) dance step (other foot), 3) lifting the knee high, 4) stomping hard on the ground, 5) dance step, 6) back to stance.'],
    ['super-vaquejada', 'SUPER Vaquejada: 1) whistling, 2) jumping as if mounting (horse not drawn), 3) riding pose, 4) riding pose leaning forward, 5) grabbing and pulling down forward, 6) landing, tipping the cap.'],
  ]],
  'peter-griffin': ['11 — Peter Griffin', 'Heavy comic tank, exaggerated weight, long comedic pauses.', 'scratching the belly, goofy smile', 'laughing with the head back', [
    ['joelho-ralado', 'Scraped Knee: 1) falling down, 2) sitting holding the knee, 3) hissing in pain, eyes shut, 4) still hissing (loops with 3), 5) sudden surprise punch from the ground, 6) getting up.'],
    ['barrigada', 'Belly Roll: 1) crouching, 2) curling into a ball, 3) rolling (ball), 4) rolling (rotated), 5) bouncing out of the roll, 6) standing up.'],
    ['super-galinha', 'SUPER Chicken Fight: 1) angry face, rolling up the sleeves, 2) fists up, 3) wild punch, 4) getting hit, head snapped, 5) tackling forward, 6) exhausted, panting.'],
  ]],
  'chico-science': ['12 — Chico Science', 'Rhythmic, every move synced to percussion, mangue beat swagger.', 'adjusting the sunglasses, nodding to a beat', 'dancing with arms in the air', [
    ['alfaia', 'Alfaia Drum: 1) raising drumsticks over a bass drum strapped to the chest, 2) hitting, 3) hitting other side, 4) both sticks high, 5) strong hit, 6) back to stance.'],
    ['caranguejo', 'Brainy Crab: 1) crouching, 2) hands as if releasing something on the ground, 3) pointing forward, 4) dancing sideways like a crab, 5) dancing, 6) celebrating.'],
    ['super-manguebeat', 'SUPER Manguebeat: 1) planting a satellite antenna pole into the ground, 2) stepping back, 3) dancing to the beat, 4) dancing (variation), 5) spinning, 6) final pose arms crossed.'],
  ]],
  'caneta-azul': ['13 — Caneta Azul (Manoel Gomes)', 'Simple and repetitive on purpose, comic timing.', 'holding up the blue pen proudly', 'singing with the hand on the chest', [
    ['caneta-azul', 'Blue Pen: 1) pulling out the blue pen, 2) showing it, 3) winding up, 4) throwing it forward, 5) follow-through, 6) back to stance.'],
    ['azul-caneta', 'Pen Blue: 1) spinning the blue pen in the fingers, 2) behind the back, 3) winding up from below, 4) underhand throw forward, 5) follow-through, 6) back to stance.'],
    ['super-hit-viral', 'SUPER Viral Hit: 1) hand on the chest, eyes closed, 2) singing passionately, 3) singing, arm extended, 4) singing (variation), 5) pointing at the opponent, 6) final pose holding the pen up.'],
  ]],
  'jin-woo': ['14 — Sung Jin-Woo', 'Very fast and cold, dark presence, sharp movements.', 'eyes glowing purple, coat flaring', 'turning away with the coat flowing', [
    ['adaga-kamish', 'Kamish Dagger: 1) drawing the dagger, 2) sinking low into a shadow stance, 3) dashing forward (blur), 4) slashing, 5) reappearing upright, 6) sheathing the dagger.'],
    ['autoridade-soberano', "Ruler's Authority: 1) extending an open hand, 2) fingers clawed, 3) lifting the hand up, 4) holding it up, 5) slamming the hand down, 6) closing the fist."],
    ['super-arise', 'SUPER Arise: 1) kneeling, one hand on the ground, 2) head down, 3) standing up slowly, 4) eyes glowing, saying the word, 5) pointing forward commanding, 6) final pose, coat flaring.'],
  ]],
  'nami': ['15 — Nami', 'She has NO legs: she glides on her mermaid tail. Adapt every pose: tail coils instead of crouching, tail spring for jumping, tail swipe instead of kicks, tail undulating instead of walking.', 'spinning the staff, water swirling', 'twirling with the staff raised', [
    ['prisao-aquatica', 'Aqua Prison: 1) spinning the staff, 2) spinning faster, 3) aiming the staff forward, 4) thrusting the staff, 5) follow-through, 6) back to stance.'],
    ['fluxo-refluxo', 'Ebb and Flow: 1) channeling with the staff raised, 2) pointing forward, 3) releasing, 4) arm extended, 5) receiving energy back, glowing, 6) back to stance.'],
    ['super-maremoto', 'SUPER Tidal Wave: 1) raising the staff high, 2) spinning it overhead, 3) slamming it toward the ground, 4) arms wide, commanding, 5) holding, 6) recovering.'],
  ]],
};

let out = `# Prompts das folhas de animação (fase 2)

Gerado por \`scripts/arte-prompts-animacao.js\`. Cada personagem tem **11 folhas**: 8 de movimento comum + 3 dos especiais. Cada folha é uma imagem 1536×1024 com **6 quadros** numa grade 3×2 (células de 512×512, o tamanho do quadro no jogo).

Como gerar cada folha no Codex:

1. Anexe **só** a folha-modelo do personagem (\`modelo.png\`, caminho em cada seção). Não use a foto original: a folha-modelo é a referência que trava rosto e roupa.
2. Cole o prompt do bloco.
3. Salve no caminho indicado em "Salvar em".

Depois, \`python scripts/arte-recortar.py <slug>\` corta os 6 quadros de cada folha, tira o magenta e alinha os pés no chão (y=480).

Onde fica cada coisa:
- Folha-modelo (anexar): \`${BASE}\\<slug>\\modelo.png\`
- Folhas geradas (salvar): \`${BASE}\\<slug>\\folhas\\<acao>.png\`
- Quadros recortados (o script cria): \`${BASE}\\<slug>\\<acao>\\<slug>_<acao>_01.png\`
`;

for (const [slug, [nome, body, intro, victory, specials]] of Object.entries(CHARS)) {
  const modelo = path.join(BASE, slug, 'modelo.png');
  out += `\n---\n\n## ${nome}\n\nAnexar: \`${modelo}\`\n`;
  const sheets = [
    ...COMMON.map(([acao, d]) => [acao, d.replace('INTRO', intro).replace('VICTORY', victory)]),
    ...specials,
  ];
  for (const [acao, desc] of sheets) {
    const prompt = `Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. ${STYLE} ${GRID} Character: ${body} Animation: ${desc} ${ONLY}`;
    out += `\n### ${acao}\n\nSalvar em: \`${path.join(BASE, slug, 'folhas', acao + '.png')}\`\n\n\`\`\`text\n${prompt}\n\`\`\`\n`;
  }
}

fs.writeFileSync(path.join(R, '.specs', 'arte', 'prompts-animacao.md'), out);
console.log(`${Object.keys(CHARS).length} personagens, ${Object.keys(CHARS).length * 11} folhas`);
