// Repaints the background of an animation sheet to flat magenta through Codex, keeping the drawings.
// For sheets that keep coming back with a dark/glow background no matter the prompt.
// Usage: node scripts/arte-repintar.js <slug> <acao>
//   source: folhas/<acao>.png, or logs/<acao>.sem-magenta.png when the sheet was discarded
//   result: folhas/<acao>.png (the original is kept in logs/<acao>.antes-repintar.png)
// The sheet goes as a 1024 px JPG: large attachments make the image service answer 503.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = require('path').resolve(__dirname, '..');
const CODEX_JS = process.env.CODEX_JS || require('path').join(process.env.APPDATA || '', 'npm/node_modules/@openai/codex/bin/codex.js');

const [slug, acao] = process.argv.slice(2);
if (!slug || !acao) { console.log('uso: node scripts/arte-repintar.js <slug> <acao>'); process.exit(1); }
const dir = path.join(REPO, 'assets/personagens', slug);
const logs = path.join(dir, 'logs');
fs.mkdirSync(logs, { recursive: true });
const dest = path.join(dir, 'folhas', acao + '.png');
const src = [dest, path.join(logs, acao + '.sem-magenta.png')].find((f) => fs.existsSync(f));
if (!src) { console.log(`sem folha para ${slug}/${acao}`); process.exit(1); }

const small = path.join(logs, acao + '.repintar.jpg');
spawnSync('python', ['-I', '-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert("RGB"); im.thumbnail((1024, 1024)); im.save(sys.argv[2], quality=90)', src, small]);
const out = path.join(logs, acao + '.repintada.png');
fs.rmSync(out, { force: true });

const prompt = [
  `Edite a imagem anexada com a sua ferramenta nativa de geração de imagem (image generation). Prompt (use como está):`,
  `"Keep the six character drawings exactly as they are (same poses, same positions, same outlines and colors). Replace the entire background, including every glow, shadow and gradient, with one solid flat magenta color #FF00FF filling the whole canvas edge to edge. Landscape 1536x1024."`,
  `Faça UMA chamada, sem retoques. Copie o arquivo gerado, como saiu, para: ${out}`,
  `Se falhar, diga só o erro. Não altere nenhum outro arquivo.`,
].join('\n');
const r = spawnSync(process.execPath, [CODEX_JS, 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', REPO, '-i', small, '-'],
  { input: prompt, encoding: 'utf8', timeout: 15 * 60 * 1000 });
fs.writeFileSync(path.join(logs, acao + '.repintar.log'), (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
if (!fs.existsSync(out)) { console.log(`${slug}/${acao}: repintura falhou (ver logs/${acao}.repintar.log)`); process.exit(1); }
if (fs.existsSync(dest)) fs.renameSync(dest, path.join(logs, acao + '.antes-repintar.png'));
fs.copyFileSync(out, dest);
console.log(`${slug}/${acao}: repintada`);
