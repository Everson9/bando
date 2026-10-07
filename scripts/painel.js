// Reads the Cloudflare account's usage with this PC's wrangler login and sends it to the owner
// panel (/painel). Needed until the server has its own read-only token (CF_API_TOKEN), after
// which the hourly cron does this by itself.
//   node scripts/painel.js            -> read + send, prints the numbers
// SERVER=http://localhost:8799 points it at a local "wrangler dev".
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const web = path.join(__dirname, '..', 'web');
const key = (process.env.ADMIN_KEY || process.env.RELEASE_KEY || fs.readFileSync(path.join(__dirname, '.release-key'), 'utf8')).trim();

(async () => {
  // "whoami" refreshes the OAuth token when it expired and tells the account id.
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const who = execSync('npx wrangler whoami', { cwd: web, env, encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const account = (who.match(/\b[0-9a-f]{32}\b/) || [])[0];
  if (!account) throw new Error('wrangler sem login (rode: npx wrangler login)');
  const cfg = [path.join(process.env.APPDATA || '', 'xdg.config', '.wrangler', 'config', 'default.toml'), path.join(os.homedir(), '.wrangler', 'config', 'default.toml'), path.join(os.homedir(), '.config', '.wrangler', 'config', 'default.toml')].find((f) => fs.existsSync(f));
  const token = cfg && (/oauth_token = "([^"]+)"/.exec(fs.readFileSync(cfg, 'utf8')) || [])[1];
  if (!token) throw new Error('token do wrangler não encontrado');
  const { cloudUsage, LIMITS } = await import('../web/src/usage.js');
  const usage = await cloudUsage(token, account);
  usage.detail.account = account;
  for (const [k, v] of Object.entries(usage.values)) {
    const L = LIMITS[k];
    console.log(`${L.label.padEnd(44)} ${String(+v.toFixed(L.unit ? 2 : 0)).padStart(12)} ${L.unit || ''} de ${L.max} ${L.unit || ''} por ${L.per}  (${((v / L.max) * 100).toFixed(1)}%)`);
  }
  const r = await fetch(SERVER + '/api/admin', { method: 'POST', headers: { 'x-release-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ op: 'usage:put', usage, from: 'pc' }) });
  console.log(r.ok ? '\nenviado pro painel: ' + SERVER + '/painel' : '\nservidor recusou: ' + r.status);
})().catch((e) => { console.error(e.message); process.exit(1); });
