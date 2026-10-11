// Generates .specs/arte/prompts-super.md: the art of the new cinematic supers (owner, 11/10: "the I+U supers are
// too simple, they have to be built, funny and about each character"). Per character, 3 sheets of 6 frames:
//   super2-a / super2-b  the attacker's 12 frames of the cinematic (the scene beats in order)
//   dano-super           the victim's comic reactions, shared by every super that hits this character
// Same format as prompts-animacao.md, so scripts/arte-folhas.js generates them (FOLHAS_MD=.specs/arte/prompts-super.md).
// Usage: node scripts/arte-prompts-super.js
const fs = require('fs');
const path = require('path');

const R = path.resolve(__dirname, '..');
const BASE = path.join(R, 'assets', 'personagens');
const ANIM = fs.readFileSync(path.join(__dirname, 'arte-prompts-animacao.js'), 'utf8');
const pega = (nome) => ANIM.match(new RegExp(`const ${nome} = '([^']*)'`))[1];
const STYLE = pega('STYLE'), GRID = pega('GRID');
const ONLY = 'Draw only the character and the objects held in the hand. The opponent, vehicles, animals, big effects and summoned creatures are NOT drawn: they are separate assets.';

// the header of each character, as in prompts-animacao.md: [title, body note]
const head = {};
for (const m of ANIM.matchAll(/^ {2}'([a-z-]+)': \['([^']+)', '([^']+)'/gm)) head[m[1]] = [m[2], m[3]];

// the victim's sheet: one comic reaction per cell (the game tints and animates them per super)
const DANO = 'Comic knockout reactions for a cinematic super move, one per cell, the character facing RIGHT as if the attacker were on the right: 1) shocked and scared, eyes huge, both arms up, leaning back; 2) tied up and trapped, arms pinned to the body, struggling; 3) dizzy and stunned, spiral eyes, tongue out, wobbling on weak knees; 4) burnt and covered in black soot, hair frazzled and smoking, blinking with a dazed face (no injuries, cartoon style); 5) flattened like a pancake lying face down on the floor, very thin and wide; 6) flying backwards through the air spinning, arms and legs flailing, cartoon panic face.';

// [slug, sheet a, sheet b] — 12 beats of the attacker in order (6 + 6)
const SUPERS = {
  'joao-gomes': [
    'SUPER Valeu o Boi, part 1: 1) adjusting the leather cowboy hat with one hand, cocky smile, 2) hand on the chest singing a long deep note with the mouth wide open, 3) spinning a lasso rope loop over the head, 4) throwing the lasso forward with the arm extended, 5) leaning back pulling the rope hard with both hands, 6) pulling even harder, heels dug in.',
    'SUPER Valeu o Boi, part 2: 1) swinging the rope to the left with the whole body, 2) swinging the rope to the right, 3) spinning in place swinging the rope around, 4) slamming the rope down with both hands, 5) tipping the hat proudly, 6) piseiro dance victory step pointing forward.',
  ],
  'chico-science': [
    'SUPER Da Lama ao Caos, part 1: 1) lifting a satellite dish antenna above the head with both hands, 2) stabbing the antenna pole down into the mud in front of him, 3) stepping back with a cool nod, sunglasses on, 4) drumming a big maracatu alfaia drum strapped to the body, sticks up, 5) drumming down hard, 6) drumming the other side, rhythmic stance.',
    'SUPER Da Lama ao Caos, part 2: 1) drumming in a frenzy, sticks blurring, 2) raising both drumsticks high, 3) manguebeat dance step, one leg up, 4) pointing forward with a drumstick, 5) crossing the arms, very cool, 6) tipping the straw hat with a smile.',
  ],
  balestrin: [
    'SUPER Ta Impossivel, part 1: 1) double biceps flex, veins popping, 2) front lat spread roaring, 3) crouching forward grabbing with both hands at waist height, 4) deep squat with both arms holding an invisible heavy weight at the chest, 5) pressing it straight up overhead, arms locked, 6) lowering it to the chest, arms bent.',
    'SUPER Ta Impossivel, part 2: 1) pressing up again faster, face red, 2) lowering it again, 3) pressing up a third time screaming, veins everywhere, 4) throwing the invisible weight forward over the head, 5) follow-through with the arms forward, 6) most muscular crab pose, shouting.',
  ],
  cariani: [
    'SUPER Eu Quero Eu Posso, part 1: 1) calmly painting his own fingernails with a tiny nail polish brush, 2) blowing on his nails, eyes closed, satisfied, 3) pointing forward confidently shouting, 4) snapping on blue latex gloves, 5) holding a cosmetic spatula with green face mask cream, 6) applying the cream forward with quick strokes.',
    'SUPER Eu Quero Eu Posso, part 2: 1) spraying forward with a pink beauty spray bottle, 2) shaking a bubbling chemistry flask with a mad grin, 3) pouring the flask forward, 4) flinching and shielding the face with the forearm, 5) peeking over the arm, 6) blowing on his painted nails again, smug, one hand on the hip.',
  ],
  bistecone: [
    'SUPER Tome Bistecone, part 1: 1) screaming with both hands cupped around the mouth, face red, 2) jumping with both arms up, hyped, 3) pulling out a giant grilled T-bone steak held like a club, 4) winding up the steak behind the head, 5) swinging the steak forward with a smack, 6) backhand swing with the steak.',
    'SUPER Tome Bistecone, part 2: 1) overhead slam with the steak, 2) taking a huge bite of the steak, cheeks full, 3) chewing happily, 4) pointing at the camera laughing hysterically, 5) laughing doubled over slapping the knee, 6) waving at the camera like ending a live stream.',
  ],
  'eddie-murphy': [
    'SUPER Risada Fatal, part 1: 1) index finger on the temple, sly thinking face, 2) bursting into a huge laugh, head thrown back, 3) laughing and pointing forward, 4) laughing doubled over, 5) pulling out a banana with a mischievous grin, 6) tossing the banana forward underhand.',
    'SUPER Risada Fatal, part 2: 1) covering the ears and ducking as if something exploded, 2) peeking up, 3) laughing again, slapping his leg, 4) arms crossed, bored face as if saying "do I look like I care?", 5) shrugging with palms up, 6) dusting off the shoulder, smug.',
  ],
  keanu: [
    'SUPER Voce E de Tirar o Folego, part 1: 1) pointing at the opponent with a huge excited smile and open arms, 2) both arms wide celebrating, 3) bending backwards in slow motion dodging bullets, coat flowing, 4) coming back up, calm, 5) pulling out a yellow pencil, 6) fast pencil jab forward.',
    'SUPER Voce E de Tirar o Folego, part 2: 1) another pencil jab, blurred, 2) final pencil thrust pose, 3) sitting down as if on a park bench (bench not drawn), shoulders down, 4) sitting, eating a sandwich alone, sad face, 5) sitting, sighing with the sandwich, 6) standing up, small wave with a kind smile.',
  ],
  jesus: [
    'SUPER Multiplicacao dos Paes, part 1: 1) raising both open hands to the sky with a soft golden glow, peaceful smile, 2) walking calmly forward as if on water, robe flowing, 3) holding a round loaf of bread with both hands, 4) breaking the loaf in two halves, 5) holding the halves up, delighted, 6) tossing the breads upward with both hands.',
    'SUPER Multiplicacao dos Paes, part 2: 1) arms wide watching the breads multiply above, joyful, 2) laughing gently, 3) blessing with one raised hand, 4) leaning forward offering a hand to help someone up, 5) patting the air kindly, 6) serene pose with hands together.',
  ],
  'ryan-gosling': [
    'SUPER I Drive, part 1: 1) toothpick in the mouth, intense blank stare, 2) popping the collar of the white satin scorpion jacket, 3) tightening driving gloves, 4) turning away and walking off cool, 5) looking back over the shoulder, 6) small knowing nod.',
    'SUPER I Drive, part 2 (now dressed as a plastic doll boyfriend: pink fur coat over bare chest, sunglasses, same face): 1) strumming an electric guitar, 2) power chord kneeling, head back, 3) guitar raised over the head, 4) singing dramatically with eyes closed, 5) one single tear rolling down, 6) pointing forward, blank stare again.',
  ],
  'marina-silva': [
    'SUPER Regularidades Cosmicas, part 1: 1) kneeling and planting a small seedling in the ground, 2) standing up serenely, 3) raising both hands to the sky, eyes closed, 4) speaking with an index finger raised, very convinced, 5) arms wide open commanding nature, 6) pointing forward firmly.',
    'SUPER Regularidades Cosmicas, part 2: 1) pulling an invisible vine with both hands, 2) a red macaw landing on her raised arm (bird drawn small on the arm), 3) smiling at the macaw, 4) dropping a sign into a recycling bin (bin not drawn), 5) dusting off the hands, 6) calm confident smile, hands together.',
  ],
  'peter-griffin': [
    'SUPER Bird Is the Word, part 1: 1) singing and dancing with arms flapping like a bird, 2) dancing, the other side, 3) dancing, jumping, 4) freezing, surprised, mouth open, 5) fists up, angry, 6) charging forward running clumsily.',
    'SUPER Bird Is the Word, part 2: 1) sitting on the floor holding his knee, sucking air through the teeth, 2) holding the knee, moaning, eyes squeezed, 3) holding the knee, still moaning, 4) getting up wobbly, 5) laughing with a fist to the mouth, eyes closed, 6) laughing harder, belly bouncing.',
  ],
  'caneta-azul': [
    'SUPER Caneta Azul Azul Caneta, part 1: 1) hand on the chest singing loudly with eyes closed, 2) both arms raised singing even louder, 3) pulling out a GIANT blue ballpoint pen as tall as himself, 4) scribbling forward with the giant pen, 5) scribbling upward, 6) scribbling downward, tongue out, concentrated.',
    'SUPER Caneta Azul Azul Caneta, part 2: 1) the giant pen bursting in his hands, blue ink splashing on him, 2) covered in blue ink, shocked, 3) looking around confused for the pen, 4) checking his pockets, 5) shrugging, sad, 6) singing again with the hand on the chest, happy.',
  ],
  'jin-woo': [
    'SUPER Levanta, part 1: 1) eyes glowing purple, dark aura, 2) extending one hand forward commanding, 3) both arms rising, palms up, shadows lifting, 4) arms crossed, cold stare, 5) drawing two daggers, 6) crouching ready to dash, daggers forward.',
    'SUPER Levanta, part 2: 1) X-shaped double slash with both daggers, 2) follow-through, 3) landing with the back turned, 4) standing up slowly, 5) sheathing the daggers, 6) cold smirk over the shoulder.',
  ],
  nami: [
    'SUPER Maremoto, part 1: 1) raising the staff high, water swirling around her tail, 2) spinning the staff overhead, 3) both arms up summoning, hair flowing, 4) thrusting the staff forward sending a giant wave, 5) holding the pose as the wave goes, 6) tail flick, satisfied.',
    'SUPER Maremoto, part 2 (she is the mermaid tide caller, not a pirate): 1) spinning the staff and conjuring a water bubble in front of her, 2) thrusting the staff to launch the bubble forward, 3) pointing the staff forward sending a bouncing stream of water, 4) swirling the staff overhead, healing water spiraling around her tail, 5) raising the staff high blessing herself with glowing water, 6) graceful victory twirl on her tail, smiling.',
  ],
};

let out = `# Prompts das folhas dos supers cinematográficos (11/10)

Gerado por \`scripts/arte-prompts-super.js\`. Por personagem, **3 folhas** de 6 quadros (1536×1024, grade 3×2): \`super2-a\` e \`super2-b\` (os 12 quadros do atacante na cena do super) e \`dano-super\` (as reações cômicas de quem apanha, usadas por todos os supers).

Gerar: \`FOLHAS_MD=.specs/arte/prompts-super.md node scripts/arte-folhas.js [<slug>...]\` (corta sozinho com arte-recortar.py).
`;

for (const [slug, [a, b]] of Object.entries(SUPERS)) {
  const [nome, body] = head[slug];
  out += `\n---\n\n## ${nome}\n\nAnexar: \`${path.join(BASE, slug, 'modelo.png')}\`\n`;
  for (const [acao, desc] of [['super2-a', a], ['super2-b', b], ['dano-super', DANO]]) {
    const prompt = `Generate an image with your image generation tool. Using the attached model sheet as the exact character reference (same face, hair, outfit, colors and proportions — do not change the design), create a 6-frame animation sheet for a 2D fighting game. ${STYLE} ${GRID} Character: ${body} Animation: ${desc} ${ONLY} Keep it a light, funny cartoon: no blood, no injuries.`;
    out += `\n### ${acao}\n\nSalvar em: \`${path.join(BASE, slug, 'folhas', acao + '.png')}\`\n\n\`\`\`text\n${prompt}\n\`\`\`\n`;
  }
}

fs.writeFileSync(path.join(R, '.specs', 'arte', 'prompts-super.md'), out);
console.log(`${Object.keys(SUPERS).length} personagens, ${Object.keys(SUPERS).length * 3} folhas`);
