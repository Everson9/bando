// Mac installer through Bitrise, start to finish: starts the 'mac' workflow on the release tag, waits,
// downloads Bando-Mac.dmg into dist/ and publishes it (scripts/publicar.js --only=mac).
// Bitrise's free macOS machines started in seconds on 09/10 while Codemagic's free queue sat for hours.
// Needs scripts/.bitrise-token (a Bitrise personal access token, git-ignored). The app's config is
// bitrise.yml (sent to Bitrise with --sync-config).
// Run: node scripts/mac-bitrise.js 0.2.45 [--sync-config]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = '5db69b76-2261-40f1-b977-4578d3ed9215';
const API = `https://api.bitrise.io/v0.1/apps/${APP}`;
const root = path.join(__dirname, '..');
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('uso: node scripts/mac-bitrise.js <versão> [--sync-config]'); process.exit(1); }
const token = fs.readFileSync(path.join(__dirname, '.bitrise-token'), 'utf8').trim();
const H = { Authorization: token, 'Content-Type': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (process.argv.includes('--sync-config')) {
    const r = await fetch(`${API}/bitrise.yml`, { method: 'POST', headers: H, body: JSON.stringify({ app_config_datastore_yaml: fs.readFileSync(path.join(root, 'bitrise.yml'), 'utf8') }) });
    console.log('config enviada:', r.status);
  }
  const start = await (await fetch(`${API}/builds`, { method: 'POST', headers: H, body: JSON.stringify({ hook_info: { type: 'bitrise' }, build_params: { tag: 'v' + version, workflow_id: 'mac' } }) })).json();
  const slug = start.build_slug;
  if (!slug) throw new Error('Bitrise não aceitou: ' + JSON.stringify(start).slice(0, 300));
  console.log('build', start.results?.[0]?.build_url || slug);
  let status;
  for (let i = 0; i < 120; i++) {
    status = (await (await fetch(`${API}/builds/${slug}`, { headers: H })).json()).data?.status_text;
    if (['success', 'error', 'aborted', 'aborted-with-success', 'aborted-with-failure'].includes(status)) break;
    await wait(30000);
  }
  if (status !== 'success') throw new Error('build terminou com: ' + status);
  const list = (await (await fetch(`${API}/builds/${slug}/artifacts`, { headers: H })).json()).data || [];
  const art = list.find((a) => a.title === 'Bando-Mac.dmg');
  if (!art) throw new Error('sem Bando-Mac.dmg nos artefatos');
  const url = (await (await fetch(`${API}/builds/${slug}/artifacts/${art.slug}`, { headers: H })).json()).data.expiring_download_url;
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (buf.length !== art.file_size_bytes) throw new Error(`download incompleto: ${buf.length} de ${art.file_size_bytes}`);
  fs.writeFileSync(path.join(root, 'dist', 'Bando-Mac.dmg'), buf);
  console.log('baixado', (buf.length / 1e6).toFixed(1), 'MB');
  // The zip feeds the in-app Mac update; a build without it still publishes the dmg.
  const zart = list.find((a) => a.title === 'Bando-Mac.zip');
  const zipPath = path.join(root, 'dist', 'Bando-Mac.zip');
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  if (zart) {
    const zurl = (await (await fetch(`${API}/builds/${slug}/artifacts/${zart.slug}`, { headers: H })).json()).data.expiring_download_url;
    const zbuf = Buffer.from(await (await fetch(zurl)).arrayBuffer());
    if (zbuf.length !== zart.file_size_bytes) throw new Error(`zip incompleto: ${zbuf.length} de ${zart.file_size_bytes}`);
    fs.writeFileSync(zipPath, zbuf);
  }
  execFileSync(process.execPath, [path.join(__dirname, 'publicar.js'), '--only=mac', '--version=' + version], { stdio: 'inherit', cwd: root });
})().catch((e) => { console.error(e.message); process.exit(1); });
