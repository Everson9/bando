// Runs Codex once per animation sheet (phase 2), reading prompts from .specs/arte/prompts-animacao.md.
// Usage: node scripts/arte-folhas.js [<slug>...]   (no slugs = every character in the file except bob-esponja)
// Skips sheets that already exist. Service errors (503/timeout) wait WAIT_MIN and retry the same sheet;
// other failures count toward MAX_TRIES and come back next pass (MAX_HOURS total).
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = require('path').resolve(__dirname, '..');
const PROMPTS = path.join(REPO, process.env.FOLHAS_MD || '.specs/arte/prompts-animacao.md');
const CODEX_JS = process.env.CODEX_JS || require('path').join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js');
const SKIP = new Set(['bob-esponja']);

const WAIT_MIN = 5;
const MAX_TRIES = 5;
const MAX_HOURS = 12;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const winToPosix = (p) => p.replace(/\\/g, '/');

// Parse: "## NN — Name", "Anexar: `...modelo.png`", "### acao", "Salvar em: `...`", ```text ... ```
function parse() {
  const md = fs.readFileSync(PROMPTS, 'utf8');
  const chars = [];
  let cur = null, sheet = null, inBlock = false, buf = [];
  for (const line of md.split(/\r?\n/)) {
    if (inBlock) {
      if (line.startsWith('```')) { sheet.prompt = buf.join('\n').trim(); inBlock = false; buf = []; }
      else buf.push(line);
      continue;
    }
    let m;
    if (/^## \d+/.test(line)) { cur = { name: line.replace(/^## /, ''), sheets: [] }; chars.push(cur); }
    else if (cur && (m = line.match(/^Anexar: `(.+)`/))) {
      cur.modelo = winToPosix(m[1]);
      cur.slug = path.basename(path.dirname(cur.modelo));
    }
    else if (cur && (m = line.match(/^### (\S+)/))) { sheet = { acao: m[1] }; cur.sheets.push(sheet); }
    else if (sheet && (m = line.match(/^Salvar em: `(.+)`/))) sheet.dest = winToPosix(m[1]);
    else if (sheet && line.startsWith('```')) inBlock = true;
  }
  return chars.filter((c) => c.slug && !SKIP.has(c.slug));
}

// The image service answers 503 when the attached image is large (the 1.7 MB modelo.png, or a generated
// sheet sent back for a retouch), so attach a 1024 px JPG copy and never ask for retouches.
function refPequena(c) {
  const ref = path.join(path.dirname(c.modelo), 'modelo-ref.jpg');
  if (!fs.existsSync(ref)) {
    spawnSync('python', ['-I', '-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((1024, 1024)); im.save(sys.argv[2], quality=88)', c.modelo, ref]);
  }
  return fs.existsSync(ref) ? ref : c.modelo;
}

// Share of border pixels that are close to #FF00FF.
function fundoMagenta(file) {
  const code = 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size; ' +
    'pts = [(x, y) for x in range(0, w, 16) for y in (2, h - 3)] + [(x, y) for y in range(0, h, 16) for x in (2, w - 3)]; ' +
    'ok = sum(1 for p in pts if (lambda r, g, b: r > 200 and b > 200 and g < 80)(*im.getpixel(p))); print(ok / len(pts))';
  const r = spawnSync('python', ['-I', '-c', code, file], { encoding: 'utf8' });
  const share = parseFloat(r.stdout);
  return isNaN(share) || share > 0.6;
}

function gerar(c, s) {
  fs.mkdirSync(path.dirname(s.dest), { recursive: true });
  const logDir = path.join(REPO, 'assets/personagens', c.slug, 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const prompt = [
    `Gere UMA imagem com a sua ferramenta nativa de geração de imagem (image generation). Não desenhe por código, SVG, HTML ou script.`,
    `A imagem anexada é a folha-modelo do personagem: use como referência exata de rosto, roupa e cores.`,
    `Prompt para a imagem (em inglês, use como está):`,
    `"""`,
    s.prompt + ' The background MUST be one solid flat magenta color #FF00FF filling the whole canvas edge to edge: no dark background, no gradient, no glow, no vignette, no lighting effects behind the character.',
    `"""`,
    `O fundo tem que ser magenta chapado #FF00FF na imagem inteira (é recortado por script depois). Fundo escuro, degradê ou brilho estragam a folha.`,
    `Faça UMA única chamada de geração. Depois, copie o arquivo gerado, como saiu, para: ${s.dest}`,
    `Não faça retoques, edições nem novas tentativas, mesmo que algo no resultado não esteja perfeito: a conferência é feita depois.`,
    `Se a geração for recusada ou falhar, escreva o motivo em ${path.join(logDir, s.acao + '.ERRO.txt')} e pare.`,
    `Não altere nenhum outro arquivo do repositório.`,
  ].join('\n');
  const args = ['exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', REPO, '-i', refPequena(c), '-'];
  console.log(`>> ${c.slug}/${s.acao} ${new Date().toISOString()}`);
  const r = spawnSync(process.execPath, [CODEX_JS, ...args], { input: prompt, encoding: 'utf8', timeout: 15 * 60 * 1000 });
  fs.writeFileSync(path.join(logDir, s.acao + '.log'), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
  let ok = fs.existsSync(s.dest);
  if (ok && !fundoMagenta(s.dest)) {
    // The cutter needs the flat magenta background; a sheet without it is thrown away and redone.
    fs.renameSync(s.dest, path.join(logDir, s.acao + '.sem-magenta.png'));
    console.log(`!! ${c.slug}/${s.acao} sem fundo magenta, descartada`);
    ok = false;
  }
  console.log(`<< ${c.slug}/${s.acao} ${ok ? 'OK' : 'SEM ARQUIVO'} (exit ${r.status})`);
  return ok;
}

function recortar(c) {
  console.log(`== recortando ${c.slug}`);
  const r = spawnSync('python', ['scripts/arte-recortar.py', c.slug], { cwd: REPO, encoding: 'utf8' });
  console.log((r.stdout || '').trim().split('\n').slice(-2).join('\n'), r.status ? `(exit ${r.status}) ${r.stderr}` : '');
}

const want = process.argv.slice(2);
const chars = parse().filter((c) => !want.length || want.includes(c.slug));
const tries = new Map();
const cut = new Set();
const touched = new Set();
const deadline = Date.now() + MAX_HOURS * 3600 * 1000;

// Service errors (503, timeout, network) wait and retry the same sheet without using up its tries;
// anything else (refusal, no file) counts a try and moves on, coming back in the next pass.
function servico(c, s) {
  const f = path.join(REPO, 'assets/personagens', c.slug, 'logs', s.acao + '.ERRO.txt');
  const txt = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  return /50[234]|timeout|timed out|network|connection|unavailable/i.test(txt);
}

for (let pass = 0; Date.now() < deadline; pass++) {
  let pending = 0;
  for (const c of chars) {
    for (const s of c.sheets) {
      while (!fs.existsSync(s.dest) && (tries.get(s.dest) || 0) < MAX_TRIES && Date.now() < deadline) {
        fs.rmSync(path.join(REPO, 'assets/personagens', c.slug, 'logs', s.acao + '.ERRO.txt'), { force: true });
        if (gerar(c, s)) { touched.add(c.slug); cut.delete(c.slug); break; }
        if (servico(c, s)) { console.log(`.. serviço fora, esperando ${WAIT_MIN} min`); sleep(WAIT_MIN * 60 * 1000); continue; }
        tries.set(s.dest, (tries.get(s.dest) || 0) + 1);
        break;
      }
      if (!fs.existsSync(s.dest) && (tries.get(s.dest) || 0) < MAX_TRIES) pending++;
    }
    const done = c.sheets.every((s) => fs.existsSync(s.dest));
    if (done && touched.has(c.slug) && !cut.has(c.slug)) { recortar(c); cut.add(c.slug); }
  }
  if (!pending) break;
}

const left = chars.flatMap((c) => c.sheets.filter((s) => !fs.existsSync(s.dest)).map((s) => `${c.slug}/${s.acao}`));
console.log(left.length ? `FIM com falha (${left.length}): ${left.join(' ')}` : 'FIM: todas geradas');
