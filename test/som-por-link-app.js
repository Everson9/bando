// Soundboard sound by link in the real app (plan .specs/planos/som-por-link.md): two quiet windows
// against a local "wrangler dev" (own port, own empty storage), both in a call. A opens Sons ›
// Adicionar som, pastes a Myinstants link (fetched for real, through the same app/sound-link.js the
// main process uses), saves it and plays it; B gets it. Also: bad link, local-network link, the
// clipboard pre-fill and the "Escolher arquivo do PC" path (file dialog intercepted, never opened).
// The owner's clipboard is never read or written: sound:clipLink is a stub here.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/som-por-link-app.js      (PORT=8861 by default)
const { app, BrowserWindow, session, ipcMain, clipboard } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const os = require('os');
const fs = require('fs');
const dns = require('dns');
const { spawn, spawnSync } = require('child_process');
const soundLink = require('../app/sound-link');

app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('activity:scan', () => null);
ipcMain.handle('activity:covers', () => ({}));
ipcMain.handle('activity:windows', () => []);
ipcMain.handle('app:idle', () => 0);
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});
// Same handler as app/main.js.
const lookup = (host, opts) => dns.promises.lookup(host, opts);
const fetchImpl = soundLink.pinnedFetch(lookup);
ipcMain.handle('sound:fromLink', (_, url) => soundLink.fetchSoundFromLink(String(url ?? '').slice(0, 1000), { fetchImpl, lookup }));
const CLIP = 'https://www.myinstants.com/pt/instant/faaah-63455/';
ipcMain.handle('sound:clipLink', async () => soundLink.linkFromClipboard(await CLIP));

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8861;
const INSPECT = +process.env.INSPECT || 9361;
const SERVER = `http://localhost:${PORT}`;
const SHOTS = process.env.SHOTS || os.tmpdir();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const until = async (fn, ms = 8000, step = 150) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-somlink-'));
let wr, wrLog = '';
function startServer() {
  wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECT), '--compatibility-date', '2026-06-24', '--persist-to', persist],
    { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  wr.stdout.on('data', (b) => { wrLog += b; });
  wr.stderr.on('data', (b) => { wrLog += b; });
}
let finished = false;
function finish() {
  if (finished) return; finished = true;
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  // The wrangler tree only, by PID (never by process name: the owner's own apps share the PC).
  if (process.platform === 'win32' && wr?.pid) spawnSync('taskkill', ['/PID', String(wr.pid), '/T', '/F'], { stdio: 'ignore' });
  try { wr?.kill('SIGKILL'); } catch {}
  setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} app.exit(fails ? 1 : 0); }, 800);
}
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); fails++; finish(); });

function mk(name, x) {
  const ses = session.fromPartition('somlink-' + name + Date.now());
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 1100, height: 760, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(root, 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { if (e.level === 'error') console.log(`[${name}]`, String(e.message).slice(0, 300)); });
  return w;
}
async function boot(w) {
  await w.loadFile(path.join(root, 'app', 'renderer', 'index.html'));
  await w.webContents.executeJavaScript(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  await wait(2500);
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;
async function signUp(w, user, pass, name) {
  await js(w, `document.querySelector('.auth-tabs [data-mode="register"]').click();`);
  await js(w, `${type('[name=name]', name)} ${type('[name=username]', user)} ${type('[name=password]', pass)} document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit();`);
  await until(() => js(w, `return !!window.__bando?.S?.me`), 15000);
}
async function shot(w, name) {
  const file = path.join(SHOTS, name);
  fs.writeFileSync(file, (await w.webContents.capturePage()).toPNG());
  return file;
}
// State of the "Novo som" source step.
const SRC = `const m = document.querySelector('.modal .sound-src'); return m ? { open: true, value: m.querySelector('[name=link]').value, err: m.querySelector('.form-error').textContent, btn: m.querySelector('[data-fetch]').textContent, busy: m.querySelector('[data-fetch]').disabled, modals: document.querySelectorAll('.modal').length } : { open: false, modals: document.querySelectorAll('.modal').length };`;
const submitLink = (w, link) => js(w, `const m = document.querySelector('.modal .sound-src'); m.querySelector('[name=link]').value = ${JSON.stringify(link)}; m.requestSubmit();`);
const openAdd = (w) => js(w, `document.querySelector('[data-board]').click(); await new Promise((r) => setTimeout(r, 300)); document.querySelector('.picker.board [data-add]').click();`);

app.whenReady().then(async () => {
  const rt = clipboard.readText();
  console.log(`  Electron ${process.versions.electron}: clipboard.readText() devolve ${rt && typeof rt.then === 'function' ? 'Promise' : typeof rt}`);

  startServer();
  const up = await until(async () => { try { const r = await fetch(SERVER + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-600));
  if (!up) return finish();

  const sfx = Date.now().toString(36).slice(-5);
  const A = mk('A', 0), B = mk('B', 300);
  await Promise.all([boot(A), boot(B)]);
  await signUp(A, 'ana_' + sfx, 'senha-da-ana', 'Ana');
  await signUp(B, 'beto_' + sfx, 'senha-do-beto', 'Beto');
  ok(await js(A, `return !!window.__bando.S.me`) && await js(B, `return !!window.__bando.S.me`), 'duas contas de teste criadas');

  const code = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'sons' })).guild; window.__bando.S.guilds.set(g.id, g); return g.invite`);
  await js(B, `return window.__bandoNet.request('guild:join', { code: ${JSON.stringify(code)} })`);
  await wait(1000);
  const gid = await js(A, `return [...window.__bando.S.guilds.values()].find((g) => g.name === 'sons').id`);
  const room = await js(A, `return window.__bando.S.guilds.get(${JSON.stringify(gid)}).channels.find((c) => c.type === 'voice').id`);
  for (const w of [A, B]) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bando.engine.join(${JSON.stringify(room)}); return 1`); await wait(1500); }
  const inCall = await until(() => js(A, `return !!document.querySelector('[data-board]')`), 10000);
  ok(inCall, 'os dois na call, botão Sons aparece');
  if (!inCall) return finish();

  // ---------- 1. "Adicionar som" opens the source step, pre-filled from the clipboard ----------
  await openAdd(A);
  await until(() => js(A, `return !!document.querySelector('.modal .sound-src')`), 3000);
  await wait(300);
  let s = await js(A, SRC);
  ok(s.open && s.value === CLIP, '"Adicionar som" abre o passo Novo som com o link copiado já colado', JSON.stringify(s));
  const shots = [await shot(A, 'som-link-1-passo.png')];

  // ---------- 2. a link that is not a sound: error in the step, link kept ----------
  await submitLink(A, 'https://www.myinstants.com/pt/index/br/');
  await until(async () => (await js(A, SRC)).err, 20000);
  s = await js(A, SRC);
  ok(s.open && s.err === soundLink.ERR.notAudio && s.value === 'https://www.myinstants.com/pt/index/br/' && !s.busy && s.btn === 'Buscar som', 'link que não é som: erro no passo, link continua, botão volta', JSON.stringify(s));
  shots.push(await shot(A, 'som-link-2-erro.png'));

  // ---------- 3. local network: refused before any request ----------
  await submitLink(A, 'http://192.168.0.1/som.mp3');
  await until(async () => (await js(A, SRC)).err === soundLink.ERR.local, 5000);
  s = await js(A, SRC);
  ok(s.err === soundLink.ERR.local, 'link da rede local recusado', s.err);

  // ---------- 4. the Myinstants link becomes the usual "Novo som" form, named ----------
  await submitLink(A, 'myinstants.com/pt/instant/faaah-63455/');
  const busy = await js(A, SRC);
  const formUp = await until(() => js(A, `return !!document.querySelector('.modal [name=emoji]')`), 25000);
  await wait(400);
  const form = await js(A, `return { name: document.querySelector('.modal [name=name]')?.value, info: document.querySelector('.modal .trim-info')?.textContent, srcOpen: !!document.querySelector('.modal .sound-src'), modals: document.querySelectorAll('.modal').length }`);
  ok(busy.busy && /Buscando|Abrindo/.test(busy.btn), 'botão trava e mostra "Buscando…" enquanto baixa', busy.btn);
  ok(formUp && form.name === 'FAAAH' && !form.srcOpen && form.modals === 1, 'abre o Novo som de sempre com o nome FAAAH, e o passo do link fecha', JSON.stringify(form));
  shots.push(await shot(A, 'som-link-3-novo-som.png'));

  // ---------- 5. save, then it plays for the call ----------
  await js(A, `document.querySelector('.modal [name=emoji]').value = '😱'; document.querySelector('.modal form').requestSubmit();`);
  const added = await until(() => js(A, `return (window.__bando.S.guilds.get(${JSON.stringify(gid)})?.media?.sound || []).some((x) => x.name === 'FAAAH')`), 20000);
  const it = added && await js(A, `return window.__bando.S.guilds.get(${JSON.stringify(gid)}).media.sound.find((x) => x.name === 'FAAAH')`);
  ok(added && /\.ogg$/.test(it.url) && it.dur > 0.3 && it.dur <= 10.05 && it.emoji === '😱', 'som FAAAH salvo no bando (Ogg, duração, emoji)', it ? `${it.url} ${it.dur} s` : 'não salvou');
  await js(A, `document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await wait(300);
  await js(A, `document.querySelector('[data-board]').click();`);
  await wait(500);
  shots.push(await shot(A, 'som-link-4-grade.png'));
  await js(B, `window.__heard = null; window.__bandoNet.on('sound:play', (d) => { window.__heard = d; });`);
  await js(A, `[...document.querySelectorAll('.board-btn')].find((b) => b.title === 'FAAAH')?.click();`);
  const heard = await until(() => js(B, `return !!window.__heard`), 8000);
  const hd = heard && await js(B, `return window.__heard`);
  ok(heard && hd.name === 'FAAAH', 'clicar no botão da grade toca pra quem está na call (Beto recebe)', hd ? JSON.stringify({ name: hd.name, emoji: hd.emoji }) : 'nada');

  // ---------- 6. "Escolher arquivo do PC" still works (dialog intercepted, never opened) ----------
  await js(A, `document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await wait(300);
  await js(A, `window.__fileAccept = null; const orig = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') { window.__fileAccept = this.accept; return; } return orig.call(this); };`);
  await openAdd(A);
  await until(() => js(A, `return !!document.querySelector('.modal .sound-src')`), 3000);
  await js(A, `document.querySelector('.modal .sound-src [data-file]').click();`);
  await wait(300);
  const pick = await js(A, `return { accept: window.__fileAccept, srcOpen: !!document.querySelector('.modal .sound-src') }`);
  ok(pick.accept && /audio/.test(pick.accept) && !pick.srcOpen, '"Escolher arquivo do PC" fecha o passo e abre o seletor de áudio', JSON.stringify(pick));
  console.log('  prints:', shots.join(' | '));
  finish();
}).catch((e) => { ok(false, String(e?.stack || e)); finish(); });
