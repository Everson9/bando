// Runs Codex once per character to generate the phase-1 model sheet.
// Usage: node scripts/arte-modelos.js <slug> [<slug>...]   (skips slugs that already have modelo.png)
// Keeps retrying failed slugs (image service 503s) every WAIT_MIN minutes until all exist or MAX_HOURS pass.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = require('path').resolve(__dirname, '..');
const REFS = path.join(REPO, 'assets/referencias-pessoas-personagens/png');
const OUT = path.join(REPO, 'assets/personagens');
const CODEX_JS = process.env.CODEX_JS || require('path').join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js');
const PILOTO = path.join(OUT, 'bistecone/modelo.png');

const STYLE = 'Style: 2D fighting game character art, bold cartoon style with a light anime influence, like a modern hand-drawn fighting game. Clean thick black outlines, flat vibrant colors with two-tone cel shading, light coming from the top-left. Slightly stylized proportions: head a bit larger than realistic, strong readable silhouette, hands and feet clearly drawn. Full body always visible from head to feet, nothing cropped. Plain flat magenta background (#FF00FF), no floor, no shadow, no scenery, no text, no logo, no watermark.';

const CHARS = {
  'balestrin':     ['01-julio-balestrin.png', 'a real person (Brazilian bodybuilder) as a friendly recognizable caricature', 'Huge bodybuilder, bald, wide smile. Black cut-off tank top, black training shorts, gym sneakers, wristbands. The reference is a collage: use only the man in the center.'],
  'cariani':       ['02-renato-cariani.png', 'a real person as a friendly recognizable caricature', 'Muscular, tattoos on both arms, dark combed hair, short beard. Tight black t-shirt, dark gray jogger pants, black sneakers, wristwatch, lab safety goggles resting on the forehead.'],
  'bistecone':     ['03-bistecone.png', 'a real person (Brazilian streamer) as a friendly recognizable caricature', 'Young slim man, black-framed glasses, short brown hair. Open black blazer over black t-shirt, gamer headset around the neck, dark jeans, white sneakers.'],
  'eddie-murphy':  ['04-eddie-murphy.png', 'a real person as a friendly recognizable caricature', 'Huge signature smile. Black leather jacket, white t-shirt, blue jeans, white 80s sneakers.'],
  'keanu':         ['05-keanu-reeves.png', 'a real person as a friendly recognizable caricature', 'Long dark hair and beard (John Wick look). Black three-piece suit, black shirt, black dress shoes.'],
  'bob-esponja':   ['06-bob-esponja.png', 'an existing cartoon character redrawn in this house style (do not copy the original line work)', 'Yellow square sponge: white shirt, red tie, brown square pants, long socks, black shoes. Shorter than the others.'],
  'jesus':         ['07-jesus-cartoon.png', 'a respectful, gentle depiction redrawn in this house style', 'Long brown hair, beard, serene kind expression. Light-colored robe, brown sash at the waist, sandals. Calm dignified fighting stance (open palms, defensive).'],
  'ryan-gosling':  ['08-ryan-gosling.png', 'a real person as a friendly recognizable caricature', 'Drive movie look: white satin jacket with a gold scorpion on the back, white t-shirt, jeans, brown boots, toothpick in the corner of the mouth, cool calm expression.'],
  'marina-silva':  ['09-marina-silva.png', 'a real person (Brazilian public figure) as a friendly respectful caricature', 'Hair tied in a bun, thin face, discreet necklace. White blazer, dark blouse, long dark skirt, flat shoes.'],
  'joao-gomes':    ['10-joao-gomes.png', 'a real person (Brazilian singer) as a friendly recognizable caricature', 'Dark cap, wide smile. Red plaid long-sleeve shirt, jeans, belt with a big buckle, brown cowboy boots.'],
  'peter-griffin': ['11-peter-griffin.png', 'an existing cartoon character redrawn in this house style (do not copy the original line work)', 'Big heavy man: round glasses, white shirt, green pants, black belt, brown shoes.'],
  'chico-science': ['12-chico-science.png', 'a real person (Brazilian musician) as a friendly recognizable caricature', 'Light bucket hat, round red sunglasses, bead necklace. Colorful striped t-shirt, cargo shorts, sneakers.'],
  'caneta-azul':   ['13-caneta-azul-manoel-gomes.png', 'a real person (Brazilian singer) as a friendly recognizable caricature', 'Short black hair, smile. Light blue dress shirt, dark trousers, dress shoes, holding a blue ballpoint pen.'],
  'jin-woo':       ['14-sung-jin-woo.png', 'an existing anime character redrawn in this house style (do not copy the original line work)', 'Messy black hair, eyes with a faint purple glow. Long black hooded coat, black pants, black boots, dagger at the waist.'],
  'nami':          ['15-nami-league-of-legends.png', 'an existing game character redrawn in this house style (do not copy the original line work)', 'Mermaid: blue-green fish tail instead of legs (she floats just above the ground, tail tip touching the ground line), coral staff, fins on the arms, light blue skin.'],
};

const WAIT_MIN = 5;
const MAX_HOURS = 6;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function gerar(slug) {
  const c = CHARS[slug];
  if (!c) { console.log(`?? ${slug}`); return true; }
  const dest = path.join(OUT, slug, 'modelo.png');
  if (fs.existsSync(dest)) return true;
  fs.rmSync(path.join(OUT, slug, 'ERRO.txt'), { force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const [ref, kind, outfit] = c;
  const usePilot = slug !== 'bistecone' && fs.existsSync(PILOTO);
  const prompt = [
    `Gere uma imagem com a sua ferramenta nativa de geração de imagem (image generation). Não desenhe por código, SVG, HTML ou script.`,
    `Prompt para a imagem (em inglês, use como está):`,
    `"""`,
    `Using the first attached image only as identity reference (face, hair, skin tone, facial hair, glasses), create a character model sheet of ${kind} for a 2D fighting game. ${STYLE}`,
    `Landscape image 1536x1024. Show the same character four times side by side, all at the same height and fully visible from head to feet: 1) front view standing neutral, 2) three-quarter view, 3) side profile facing right, 4) fighting stance facing right. Outfit and body: ${outfit}`,
    `Ignore any cropping, other people, checkerboard pattern or logos in the reference. All four figures must be exactly the same design.`,
    usePilot ? `Match the art style, line weight, shading and proportions of the second attached image (style reference sheet) exactly, but NOT its character.` : '',
    `"""`,
    `Depois de gerar, copie o arquivo gerado para: ${dest}`,
    `Se a geração for RECUSADA por política de conteúdo, tente uma vez de novo sem usar a foto como base (só a descrição). Se o erro for de serviço (503, timeout, rede), NÃO tente de novo. Em qualquer falha, escreva o motivo em ${path.join(OUT, slug, 'ERRO.txt')}.`,
    `Não altere nenhum outro arquivo do repositório.`,
  ].filter(Boolean).join('\n');
  const args = ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', REPO, '-i', path.join(REFS, ref)];
  if (usePilot) args.push('-i', PILOTO);
  args.push('-');
  console.log(`>> ${slug} ${new Date().toISOString()}`);
  const r = spawnSync(process.execPath, [CODEX_JS, ...args], { input: prompt, encoding: 'utf8', timeout: 15 * 60 * 1000 });
  fs.writeFileSync(path.join(OUT, slug, 'codex.log'), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
  const ok = fs.existsSync(dest);
  console.log(`<< ${slug} ${ok ? 'OK' : 'SEM ARQUIVO'} (exit ${r.status})`);
  return ok;
}

const deadline = Date.now() + MAX_HOURS * 3600 * 1000;
let pending = process.argv.slice(2);
while (pending.length && Date.now() < deadline) {
  const failed = [];
  for (const slug of pending) {
    if (gerar(slug)) continue;
    failed.push(slug);
    console.log(`.. esperando ${WAIT_MIN} min (serviço instável)`);
    sleep(WAIT_MIN * 60 * 1000);
  }
  pending = failed;
}
console.log(pending.length ? `FIM com falha: ${pending.join(' ')}` : 'FIM: todos gerados');
