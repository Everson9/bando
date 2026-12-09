// Repaints the background of every image from arte-assets.json that is still missing but has a discarded
// take (wrong background) in assets/jogo-luta/_logs: Codex keeps the drawing and replaces the background
// with flat magenta (or pure black for light effects). The generator keeps putting effects on dark
// backgrounds no matter the prompt (10/10), and repainting a take works where regenerating does not.
// Usage: node scripts/arte-repintar-lote.js [<id prefix>...]
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = require('path').resolve(__dirname, '..');
const CODEX_JS = process.env.CODEX_JS || require('path').join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js');
const LOGS = path.join(REPO, 'assets/jogo-luta/_logs');
const MAX_TRIES = 2;
const abs = (p) => path.join(REPO, p);

function fundoCerto(file, preto) {
  const test = preto ? '(lambda r, g, b: r < 28 and g < 28 and b < 28)' : '(lambda r, g, b: r > 200 and b > 200 and g < 80)';
  const code = 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size; ' +
    'pts = [(x, y) for x in range(0, w, 16) for y in (2, h - 3)] + [(x, y) for y in range(0, h, 16) for x in (2, w - 3)]; ' +
    `ok = sum(1 for p in pts if ${test}(*im.getpixel(p))); print(ok / len(pts))`;
  const share = parseFloat(spawnSync('python', ['-I', '-c', code, file], { encoding: 'utf8' }).stdout);
  return share > 0.6;
}

function repintar(it) {
  const preto = it.fundo === 'preto';
  const src = [`${it.id}.fundo-errado.png`, `${it.id}.sem-magenta.png`].map((f) => path.join(LOGS, f)).find((f) => fs.existsSync(f));
  if (!src) return false;
  const small = path.join(LOGS, `${it.id}.repintar.jpg`);
  spawnSync('python', ['-I', '-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((1024, 1024)); im.save(sys.argv[2], quality=90)', src, small]);
  const out = path.join(LOGS, `${it.id}.repintada.png`);
  fs.rmSync(out, { force: true });
  const cor = preto ? 'one solid flat pure black color #000000' : 'one solid flat magenta color #FF00FF';
  const prompt = [
    `Edite a imagem anexada com a sua ferramenta nativa de geração de imagem (image generation). Prompt (use como está):`,
    `"Keep every drawing in this image exactly as it is (same shapes, same positions, same outlines and colors, same layout in a 3x2 grid if there is one). Replace the entire background, including every dark area, glow, haze, shadow and gradient behind the drawings, with ${cor} filling the whole canvas edge to edge. Landscape 1536x1024."`,
    `Faça UMA chamada, sem retoques. Copie o arquivo gerado, como saiu, para: ${out}`,
    `Se falhar, diga só o erro. Não altere nenhum outro arquivo.`,
  ].join('\n');
  console.log(`>> ${it.id} (${preto ? 'preto' : 'magenta'}) ${new Date().toISOString()}`);
  const r = spawnSync(process.execPath, [CODEX_JS, 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', REPO, '-i', small, '-'],
    { input: prompt, encoding: 'utf8', timeout: 15 * 60 * 1000 });
  fs.writeFileSync(path.join(LOGS, `${it.id}.repintar.log`), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
  if (!fs.existsSync(out)) { console.log(`<< ${it.id} SEM ARQUIVO`); return false; }
  if (!fundoCerto(out, preto)) { console.log(`<< ${it.id} repintada mas fundo ainda errado`); return false; }
  fs.mkdirSync(path.dirname(abs(it.dest)), { recursive: true });
  fs.copyFileSync(out, abs(it.dest));
  console.log(`<< ${it.id} OK`);
  return true;
}

const want = process.argv.slice(2);
const items = JSON.parse(fs.readFileSync(path.join(__dirname, 'arte-assets.json'), 'utf8'))
  .filter((it) => it.kind !== 'bg' && !fs.existsSync(abs(it.dest)) && (!want.length || want.some((w) => it.id.startsWith(w))));
console.log(`${items.length} para repintar`);
for (const it of items) for (let t = 0; t < MAX_TRIES && !repintar(it); t++);
const left = items.filter((it) => !fs.existsSync(abs(it.dest))).map((it) => it.id);
console.log(left.length ? `FIM com falha (${left.length}): ${left.join(' ')}` : 'FIM: todas repintadas');
