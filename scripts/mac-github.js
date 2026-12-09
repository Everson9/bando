// Mac installer through GitHub Actions (free macOS runners since the repo went public, 09/12/2026):
// waits for the "Build installers" run the v<version> tag started, downloads its `mac` artifact
// (Bando-Mac.dmg + Bando-Mac.zip) into dist/ and publishes it (scripts/publicar.js --only=mac).
// Needs the GitHub CLI logged in. Run: node scripts/mac-github.js 0.2.56
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('uso: node scripts/mac-github.js <versão>'); process.exit(1); }
const gh = (...args) => execFileSync('gh', args, { cwd: root, encoding: 'utf8' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let run;
  for (let i = 0; i < 20 && !run; i++) {
    const runs = JSON.parse(gh('run', 'list', '--workflow', 'build.yml', '--branch', 'v' + version, '--json', 'databaseId,status,conclusion', '--limit', '5'));
    run = runs[0];
    if (!run) await wait(15000);
  }
  if (!run) throw new Error(`nenhum build da tag v${version} (a tag foi enviada?)`);
  console.log('build', run.databaseId);
  // Blocks until the run ends; exits non-zero when it failed.
  execFileSync('gh', ['run', 'watch', String(run.databaseId), '--exit-status', '--interval', '30'], { cwd: root, stdio: 'inherit' });
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  for (const f of ['Bando-Mac.dmg', 'Bando-Mac.zip']) fs.rmSync(path.join(dist, f), { force: true });
  gh('run', 'download', String(run.databaseId), '--name', 'mac', '--dir', dist);
  if (!fs.existsSync(path.join(dist, 'Bando-Mac.dmg'))) throw new Error('sem Bando-Mac.dmg no artefato');
  execFileSync(process.execPath, [path.join(__dirname, 'publicar.js'), '--only=mac', '--version=' + version], { stdio: 'inherit', cwd: root });
})().catch((e) => { console.error(e.message); process.exit(1); });
