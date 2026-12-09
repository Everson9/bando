// Old installers out of the bucket: after a publish, every installer object (Bando-Setup*.exe,
// *.blockmap, Bando-Mac*.dmg / *.zip) that the current latest.yml / latest-mac.yml does not point at
// is deleted. latest*.yml, latest.json and the files /download and /update serve under fixed names
// always stay; nothing that isn't an installer is ever touched.
//   node scripts/limpar-instaladores.js --dry   -> only lists what would go
//   node scripts/limpar-instaladores.js         -> deletes it
// scripts/publicar.js runs it after a successful publish.
const { execFileSync } = require('child_process');
const path = require('path');

const BUCKET = 'bando-files';
// What the worker serves by name (web/src/worker.js /download, /update): never deleted, even if a
// yml forgot to mention it (the Mac build has no latest-mac.yml today).
const FIXED = new Set(['Bando-Setup.exe', 'Bando-Setup.exe.blockmap', 'Bando-Mac.dmg', 'Bando-Mac.zip']);
const YML = /^latest(-mac)?\.yml$/;
const INSTALLER = /^Bando-(Setup.*\.exe|Mac.*\.(dmg|zip))(\.blockmap)?$/;
const base = (key) => key.split('/').pop();

// File names a latest*.yml points at ("url:" entries and the top-level "path:").
function ymlRefs(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/^\s*(?:-\s*)?(?:url|path):\s*['"]?([^'"\s#]+)['"]?\s*$/gm)) out.add(base(decodeURIComponent(m[1])));
  return out;
}

// Pure decision: which keys go. `ymls` = { key: text } of every latest*.yml found.
function plan(keys, ymls) {
  const refs = new Set(FIXED);
  for (const text of Object.values(ymls)) for (const r of ymlRefs(text)) refs.add(r);
  const drop = [], keep = [];
  for (const key of keys) {
    const name = base(key);
    if (YML.test(name) || !INSTALLER.test(name)) continue; // not an installer: never touched
    const target = name.replace(/\.blockmap$/, '');
    (refs.has(name) || refs.has(target) ? keep : drop).push(key);
  }
  return { drop, keep, refs: [...refs] };
}

// bucket: { list() -> [key], getText(key) -> string | null, del(key) }
async function cleanup(bucket, { dry = false, log = console.log } = {}) {
  const keys = await bucket.list();
  const ymls = {};
  for (const key of keys.filter((k) => YML.test(base(k)))) {
    const text = await bucket.getText(key);
    if (text == null) throw new Error(`não li ${key}: nada apagado`);
    ymls[key] = text;
  }
  // Without the Windows feed there is no "current" to compare against: delete nothing.
  if (!Object.keys(ymls).some((k) => base(k) === 'latest.yml')) { log('limpeza: latest.yml não achado no bucket, nada apagado'); return { drop: [], keep: [], skipped: true }; }
  const p = plan(keys, ymls);
  for (const key of p.drop) {
    if (dry) { log(`limpeza (teste): apagaria ${key}`); continue; }
    await bucket.del(key);
    log(`limpeza: apagado ${key}`);
  }
  log(`limpeza: ${p.drop.length} instalador(es) velho(s) ${dry ? 'pra apagar' : 'apagado(s)'}, ${p.keep.length} mantido(s)`);
  return p;
}

// The real bucket through the Cloudflare API (wrangler has no "r2 object list"), with wrangler's own login.
function realBucket() {
  const web = path.join(__dirname, '..', 'web');
  const raw = execFileSync('npx', ['wrangler', 'auth', 'token', '--json'], { cwd: web, shell: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  let token;
  try { const j = JSON.parse(raw.slice(raw.indexOf('{'))); token = j.token || j.apiToken || j.value; } catch { token = raw.trim().split(/\s+/).pop(); }
  if (!token) throw new Error('sem token do wrangler (rode npx wrangler login)');
  const api = (p, init = {}) => fetch('https://api.cloudflare.com/client/v4' + p, { ...init, headers: { authorization: 'Bearer ' + token, ...(init.headers || {}) } });
  let account = process.env.CF_ACCOUNT_ID;
  const acc = async () => {
    if (account) return account;
    const j = await (await api('/accounts')).json();
    account = j.result?.[0]?.id;
    if (!account) throw new Error('conta Cloudflare não achada (defina CF_ACCOUNT_ID)');
    return account;
  };
  const obj = async (key) => `/accounts/${await acc()}/r2/buckets/${BUCKET}/objects/${key.split('/').map(encodeURIComponent).join('/')}`;
  return {
    async list() {
      const out = [];
      for (const prefix of ['release/', 'update/']) {
        let cursor = '';
        do {
          const j = await (await api(`/accounts/${await acc()}/r2/buckets/${BUCKET}/objects?prefix=${prefix}&per_page=1000${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`)).json();
          if (!j.success) throw new Error('listar o bucket falhou: ' + JSON.stringify(j.errors || j).slice(0, 200));
          for (const o of j.result || []) out.push(o.key);
          cursor = j.result_info?.is_truncated ? j.result_info.cursor : '';
        } while (cursor);
      }
      return out;
    },
    async getText(key) { const r = await api(await obj(key)); return r.ok ? r.text() : null; },
    async del(key) { const r = await api(await obj(key), { method: 'DELETE' }); if (!r.ok) throw new Error(`apagar ${key} falhou (${r.status})`); },
  };
}

module.exports = { plan, cleanup, ymlRefs, realBucket };

if (require.main === module) {
  cleanup(realBucket(), { dry: process.argv.includes('--dry') }).catch((e) => { console.error('limpeza falhou:', e.message); process.exit(1); });
}
