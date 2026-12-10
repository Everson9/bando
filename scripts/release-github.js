// Installers built by GitHub Actions (free runners since the repo went public, 09/12/2026): waits
// for the "Build installers" run the v<version> tag started, downloads its artifacts (windows:
// Bando-Setup.exe + blockmap + latest.yml; mac: Bando-Mac.dmg + Bando-Mac.zip) into a folder (default
// D:/bando-release/v<version>, outside the repo's disk) and publishes them (scripts/publicar.js --dist).
// Needs the GitHub CLI logged in and wrangler logged in (publicar.js).
// Run: node scripts/release-github.js 0.2.56 [--only=win|mac] [--dir=D:/somewhere] [--no-publish]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const version = process.argv[2];
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('uso: node scripts/release-github.js <versão> [--only=win|mac] [--dir=<pasta>] [--no-publish]'); process.exit(1); }
const only = arg('only');
const dir = path.resolve(arg('dir') || `D:/bando-release/v${version}`);
const gh = (...args) => execFileSync('gh', args, { cwd: root, encoding: 'utf8' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let run;
  for (let i = 0; i < 20 && !run; i++) {
    const runs = JSON.parse(gh('run', 'list', '--workflow', 'build.yml', '--branch', 'v' + version, '--json', 'databaseId', '--limit', '5'));
    run = runs[0];
    if (!run) await wait(15000);
  }
  if (!run) throw new Error(`nenhum build da tag v${version} (a tag foi enviada?)`);
  console.log('build', run.databaseId);
  // Blocks until the run ends; exits non-zero when it failed.
  execFileSync('gh', ['run', 'watch', String(run.databaseId), '--exit-status', '--interval', '30'], { cwd: root, stdio: 'inherit' });
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // From the GitHub Release the "Release assets" workflow fills after the build (CDN, fast); the
  // Actions artifact itself downloaded at ~150 KB/s from here (09/12/2026).
  const want = { win: ['Bando-Setup.exe', 'Bando-Setup.exe.blockmap', 'latest.yml'], mac: ['Bando-Mac.dmg', 'Bando-Mac.zip'] };
  const names = only ? want[only] : [...want.win, ...want.mac];
  for (let i = 0; i < 40; i++) {
    let have = [];
    try { have = JSON.parse(gh('release', 'view', 'v' + version, '--json', 'assets')).assets.map((a) => a.name); } catch {}
    if (names.every((n) => have.includes(n))) break;
    if (i === 39) throw new Error('a release v' + version + ' não ficou com os instaladores (workflow "Release assets")');
    await wait(15000);
  }
  for (const n of names) gh('release', 'download', 'v' + version, '--pattern', n, '--dir', dir, '--clobber');
  console.log('baixado em', dir, fs.readdirSync(dir).join(', '));
  if (process.argv.includes('--no-publish')) return;
  execFileSync(process.execPath, [path.join(__dirname, 'publicar.js'), '--dist=' + dir, ...(only ? ['--only=' + only, '--version=' + version] : [])], { stdio: 'inherit', cwd: root });
})().catch((e) => { console.error(e.message); process.exit(1); });
