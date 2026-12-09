// Upload the installers in dist/ + release/latest.json to R2, so /download serves the new version
// and installed apps show "Versão X disponível". Run after building (npm run instalador, or the
// Mac build from GitHub Actions dropped into dist/).
//   node scripts/publicar.js            -> publishes whatever exists in dist/, then deletes old
//                                          installers from the bucket (scripts/limpar-instaladores.js)
//   node scripts/publicar.js --dist=D:/x  -> same, from installers in another folder
//   node scripts/publicar.js --dry      -> publishes nothing, only lists which installers would go
const { execFileSync } = require('child_process');
const limpeza = require('./limpar-instaladores');
if (process.argv.includes('--dry')) {
  Promise.resolve().then(() => limpeza.cleanup(limpeza.realBucket(), { dry: true })).catch((e) => { console.error('limpeza falhou:', e.message); process.exitCode = 1; });
  return;
}
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const web = path.join(root, 'web');
// --only=mac --version=0.1.5 publishes just that platform with an explicit version (CI builds
// can finish after package.json was bumped again; never label a build with the wrong version).
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1];
const version = arg('version') || require(path.join(root, 'package.json')).version;
const only = arg('only');
// --dist=<dir>: installers somewhere else (CI artifacts downloaded to another disk).
const dist = arg('dist') ? path.resolve(arg('dist')) : path.join(root, 'dist');
const files = { win: 'Bando-Setup.exe', mac: 'Bando-Mac.dmg' };

// Keep what's already published for platforms we're not uploading now.
let meta = { updated: new Date().toISOString() };
try {
  const prev = JSON.parse(execFileSync('npx', ['wrangler', 'r2', 'object', 'get', 'bando-files/release/latest.json', '--pipe', '--remote'], { cwd: web, shell: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  meta = { ...prev, ...meta };
} catch {}

const put = (key, file, type) => execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `bando-files/${key}`, '--file', path.relative(web, file).replace(/\\/g, '/'), '--content-type', type, '--remote'], { cwd: web, stdio: 'inherit', shell: true });

// A stale Windows build left in dist/ must never go out under the new version's label: the
// installer's own latest.yml says which version it is.
if (only !== 'mac' && fs.existsSync(path.join(dist, files.win))) {
  const yml = path.join(dist, 'latest.yml');
  const built = fs.existsSync(yml) && (/^version:\s*(\S+)/m.exec(fs.readFileSync(yml, 'utf8')) || [])[1];
  if (built !== version) { console.error(`dist/latest.yml é da versão ${built || '?'}, não ${version}: instalador do Windows velho em dist/. Nada publicado.`); process.exit(1); }
}

let any = false;
for (const [platform, name] of Object.entries(files)) {
  if (only && platform !== only) continue;
  const file = path.join(dist, name);
  if (!fs.existsSync(file)) continue;
  any = true;
  put('release/' + name, file, 'application/octet-stream');
  meta[platform] = { version, size: fs.statSync(file).size };
  // Mac self-update (app/main.js update:macInstall) downloads the zip and checks its size + sha256.
  const zip = platform === 'mac' && path.join(dist, 'Bando-Mac.zip');
  if (zip && fs.existsSync(zip) && fs.statSync(zip).mtimeMs + 3600e3 < fs.statSync(file).mtimeMs) {
    console.error('dist/Bando-Mac.zip é mais velho que o dmg: zip de outro build. Nada publicado.'); process.exit(1);
  }
  if (zip && fs.existsSync(zip)) {
    const buf = fs.readFileSync(zip);
    put('release/Bando-Mac.zip', zip, 'application/zip');
    meta.mac.zip = { size: buf.length, sha256: require('crypto').createHash('sha256').update(buf).digest('hex') };
  }
  console.log(`${platform}: v${version} (${(meta[platform].size / 1048576).toFixed(1)} MB)`);
}
if (!any) { console.error('Nada em dist/ — rode npm run instalador'); process.exit(1); }
// Windows auto-update feed (electron-updater): latest.yml points at Bando-Setup.exe.
for (const [name, type] of only === 'mac' ? [] : [['Bando-Setup.exe.blockmap', 'application/octet-stream'], ['latest.yml', 'text/yaml']]) {
  const file = path.join(dist, name);
  if (fs.existsSync(file)) put('update/' + name, file, type);
}
meta.version = [meta.win?.version, meta.mac?.version].filter(Boolean).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0] || version;
const metaFile = path.join(dist, 'latest.json');
fs.writeFileSync(metaFile, JSON.stringify(meta));
put('release/latest.json', metaFile, 'application/json');
console.log('Publicado:', JSON.stringify(meta));
// Installers the new latest*.yml no longer points at leave the bucket. A failure here never undoes
// the publish: it only says so (run node scripts/limpar-instaladores.js later).
Promise.resolve().then(() => limpeza.cleanup(limpeza.realBucket())).catch((e) => console.log('limpeza de instaladores velhos falhou (publicação ok):', e.message));
// Tell every open app right now (popup "atualização pronta"), instead of waiting for their timer.
const keyFile = path.join(root, 'scripts', '.release-key');
if (fs.existsSync(keyFile)) {
  for (const platform of only ? [only] : Object.keys(files).filter((p) => meta[p]?.version === version)) {
    fetch('https://bando.ej061222.workers.dev/api/release', {
      method: 'POST',
      headers: { 'x-release-key': fs.readFileSync(keyFile, 'utf8').trim(), 'content-type': 'application/json' },
      body: JSON.stringify({ version, platform }),
    }).then((r) => r.json()).then((j) => console.log(`aviso ${platform}: ${j.notified ?? '?'} pessoa(s) online avisada(s)`)).catch(() => console.log('aviso falhou (o timer de 20 min cobre)'));
  }
}
