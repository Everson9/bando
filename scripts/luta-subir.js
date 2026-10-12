// Fighting game assets -> R2 (plan .specs/planos/jogo-luta.md). Builds assets/jogo-luta/final/manifest.json
// (every file the game loads, with a content hash for cache busting) and, with --remote, uploads the changed
// files to the bando-files bucket under luta/ (the Worker serves them at /luta/*). Production upload: only
// as part of a release.
// Usage: node scripts/luta-subir.js              (manifest only)
//        node scripts/luta-subir.js --remote     (manifest + upload what changed since the last upload)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// (child processes are spawned in the --remote branch)

const FINAL = path.join(__dirname, '..', 'assets', 'jogo-luta', 'final');
const SOM = path.join(__dirname, '..', 'assets', 'jogo-luta', 'som');
const remoto = process.argv.includes('--remote');

// Sounds live next to the art in the bucket: som/sfx, som/musica, som/vozes (only the .ogg).
function copiarSons() {
  for (const sub of ['sfx', 'musica', 'vozes']) {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const f of walk(path.join(SOM, sub)).filter((f) => f.endsWith('.ogg'))) {
      const dst = path.join(FINAL, 'som', path.relative(SOM, f));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(f).mtimeMs) fs.copyFileSync(f, dst);
    }
  }
}

function listar(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listar(p) : /\.(webp|ogg|json)$/.test(e.name) && e.name !== 'manifest.json' ? [p] : [];
  });
}

copiarSons();
const arquivos = {};
let total = 0;
for (const f of listar(FINAL)) {
  const rel = path.relative(FINAL, f).split(path.sep).join('/');
  const buf = fs.readFileSync(f);
  arquivos[rel] = { h: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12), b: buf.length };
  total += buf.length;
}
const manifest = { gerado: new Date().toISOString(), arquivos };
fs.writeFileSync(path.join(FINAL, 'manifest.json'), JSON.stringify(manifest));
console.log(`manifest: ${Object.keys(arquivos).length} arquivos, ${(total / 1e6).toFixed(1)} MB`);

if (remoto) {
  const marca = path.join(FINAL, '.subido.json');
  const antes = fs.existsSync(marca) ? JSON.parse(fs.readFileSync(marca, 'utf8')) : {};
  const mudou = Object.entries(arquivos).filter(([rel, a]) => antes[rel] !== a.h);
  console.log(`subindo ${mudou.length} arquivo(s) + manifest`);
  const { spawn } = require('child_process');
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const put = (rel) => new Promise((res) => {
    const c = spawn(npx, ['wrangler', 'r2', 'object', 'put', `bando-files/luta/${rel}`, '--file', (process.platform === 'win32' ? `"${path.join(FINAL, rel)}"` : path.join(FINAL, rel)), '--remote'],
      { cwd: path.join(__dirname, '..', 'web'), stdio: 'pipe', shell: process.platform === 'win32' });
    let err = '';
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => res({ code, err }));
  });
  // 6 uploads at a time; the manifest goes last, so the app never sees a file list it can't download yet
  (async () => {
    let i = 0, feitos = 0, falhou = null;
    const trabalhador = async () => {
      while (i < mudou.length && !falhou) {
        const [rel, a] = mudou[i++];
        const r = await put(rel);
        if (r.code !== 0) { falhou = `${rel}\n${r.err}`; return; }
        antes[rel] = a.h; feitos++;
        if (feitos % 25 === 0) { fs.writeFileSync(marca, JSON.stringify(antes)); console.log(`  ${feitos}/${mudou.length}`); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, trabalhador));
    fs.writeFileSync(marca, JSON.stringify(antes));
    if (falhou) { console.log(`falhou: ${falhou}`); process.exit(1); }
    const r = await put('manifest.json');
    if (r.code !== 0) { console.log(`falhou: manifest\n${r.err}`); process.exit(1); }
    console.log('ok');
  })();
}
