// Generates every image listed in scripts/arte-assets.json (built by arte-manifesto.js) through Codex,
// one image per call. Same recipe as arte-folhas.js: small JPG references (large attachments -> 503),
// one generation without retouches, service errors wait and retry, sprites/sheets without the magenta
// background are thrown away and redone (MAX_TRIES per image, MAX_HOURS total).
// Usage: node scripts/arte-gerar.js [<id prefix>...]     e.g. node scripts/arte-gerar.js cenario- retrato-keanu
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = require('path').resolve(__dirname, '..');
const CODEX_JS = process.env.CODEX_JS || require('path').join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js');
const LOGS = path.join(REPO, 'assets/jogo-luta/_logs');
const WAIT_MIN = 5;
const MAX_TRIES = 4;
const MAX_HOURS = 12;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const abs = (p) => path.join(REPO, p);

function refPequena(p) {
  const src = abs(p);
  const ref = src.replace(/\.png$/i, '-ref.jpg');
  if (!fs.existsSync(ref)) {
    spawnSync('python', ['-I', '-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((1024, 1024)); im.save(sys.argv[2], quality=88)', src, ref]);
  }
  return fs.existsSync(ref) ? ref : src;
}

// Share of border pixels matching the expected flat background: magenta, or near-black for light effects.
function fundoCerto(file, preto) {
  const test = preto ? '(lambda r, g, b: r < 28 and g < 28 and b < 28)' : '(lambda r, g, b: r > 200 and b > 200 and g < 80)';
  const code = 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size; ' +
    'pts = [(x, y) for x in range(0, w, 16) for y in (2, h - 3)] + [(x, y) for y in range(0, h, 16) for x in (2, w - 3)]; ' +
    `ok = sum(1 for p in pts if ${test}(*im.getpixel(p))); print(ok / len(pts))`;
  const share = parseFloat(spawnSync('python', ['-I', '-c', code, file], { encoding: 'utf8' }).stdout);
  return isNaN(share) || share > 0.6;
}

const erroFile = (it) => path.join(LOGS, it.id + '.ERRO.txt');

function gerar(it) {
  const dest = abs(it.dest);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(erroFile(it), { force: true });
  const refs = (it.refs || []).map(refPequena);
  const prompt = [
    `Gere UMA imagem com a sua ferramenta nativa de geração de imagem (image generation). Não desenhe por código, SVG, HTML ou script.`,
    refs.length ? `As imagens anexadas são folhas-modelo de personagens: use como referência exata de rosto, roupa e cores.` : '',
    `Prompt para a imagem (em inglês, use como está):`,
    `"""`, it.prompt, `"""`,
    it.kind === 'bg' ? '' : it.fundo === 'preto' ? `O fundo tem que ser PRETO chapado #000000 na imagem inteira (o efeito entra por mistura aditiva no jogo). Degradê ou névoa colorida no fundo estragam a imagem.` : `O fundo tem que ser magenta chapado #FF00FF na imagem inteira (é recortado por script depois). Fundo escuro, degradê ou brilho estragam a imagem.`,
    `Faça UMA única chamada de geração. Depois, copie o arquivo gerado, como saiu, para: ${dest}`,
    `Não faça retoques, edições nem novas tentativas: a conferência é feita depois.`,
    `Se a geração for recusada ou falhar, escreva o motivo em ${erroFile(it)} e pare.`,
    `Não altere nenhum outro arquivo do repositório.`,
  ].filter(Boolean).join('\n');
  const args = ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', REPO];
  for (const r of refs) args.push('-i', r);
  args.push('-');
  console.log(`>> ${it.id} ${new Date().toISOString()}`);
  const r = spawnSync(process.execPath, [CODEX_JS, ...args], { input: prompt, encoding: 'utf8', timeout: 15 * 60 * 1000 });
  fs.writeFileSync(path.join(LOGS, it.id + '.log'), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
  let ok = fs.existsSync(dest);
  if (ok && it.kind !== 'bg' && !fundoCerto(dest, it.fundo === 'preto')) {
    fs.renameSync(dest, path.join(LOGS, it.id + '.fundo-errado.png'));
    console.log(`!! ${it.id} fundo errado, descartada`);
    ok = false;
  }
  console.log(`<< ${it.id} ${ok ? 'OK' : 'SEM ARQUIVO'} (exit ${r.status})`);
  return ok;
}

function servico(it) {
  const f = erroFile(it);
  const txt = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  return /50[234]|timeout|timed out|network|connection|unavailable/i.test(txt) && !/moderation/i.test(txt);
}

fs.mkdirSync(LOGS, { recursive: true });
const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'arte-assets.json'), 'utf8'));
const want = process.argv.slice(2);
const items = all.filter((it) => !want.length || want.some((w) => it.id.startsWith(w)));
const tries = new Map();
const deadline = Date.now() + MAX_HOURS * 3600 * 1000;
console.log(`${items.length} imagens no lote, ${items.filter((it) => fs.existsSync(abs(it.dest))).length} já existem`);

while (Date.now() < deadline) {
  let pending = 0;
  for (const it of items) {
    while (!fs.existsSync(abs(it.dest)) && (tries.get(it.id) || 0) < MAX_TRIES && Date.now() < deadline) {
      if (gerar(it)) break;
      if (servico(it)) { console.log(`.. serviço fora, esperando ${WAIT_MIN} min`); sleep(WAIT_MIN * 60 * 1000); continue; }
      tries.set(it.id, (tries.get(it.id) || 0) + 1);
      break;
    }
    if (!fs.existsSync(abs(it.dest)) && (tries.get(it.id) || 0) < MAX_TRIES) pending++;
  }
  if (!pending) break;
}

const left = items.filter((it) => !fs.existsSync(abs(it.dest))).map((it) => it.id);
console.log(left.length ? `FIM com falha (${left.length}): ${left.join(' ')}` : 'FIM: todas geradas');
