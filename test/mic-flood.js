// Mic that dies right after opening (macOS with mic permission pending/denied, a device that keeps
// failing) must not be reopened forever: each reopen is a getUserMedia, and on a Mac each one showed
// the system permission prompt again (09/12: ~200 prompts on joining a call). The fake device's track
// is made to end ~100 ms after every open; getUserMedia calls are counted for 20 s (before the fix:
// one every ~0.8 s, ~25; now: the first + at most 3 reopens). Then the device "heals" and the mic must
// come back by itself within ~15 s (one retry when the 30 s window ends), not stay dead.
// Starts its own local "wrangler dev". Windows and macOS.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/mic-flood.js      (PORT=8871 by default)
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const { spawn, execSync } = require('child_process');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
// Same answer the real main gives off macOS / with access granted.
ipcMain.handle('mic:access', () => true);
ipcMain.handle('mic:openSettings', () => {});
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PORT = +process.env.PORT || 8871;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-mic-flood-' + Date.now().toString(36));
const WIN = process.platform === 'win32';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

let server = null;
async function startServer() {
  server = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST], { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } });
  for (let i = 0; i < 180; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  if (!server) return;
  try {
    if (WIN) execSync(`taskkill /PID ${server.pid} /T /F`, { stdio: 'ignore' });
    else process.kill(-server.pid, 'SIGKILL');
  } catch {}
  if (!WIN) try { execSync("pkill -9 -f 'wrangler.*dev --port " + PORT + "'", { stdio: 'ignore' }); } catch {}
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

app.whenReady().then(async () => {
  await startServer();
  const ses = session.fromPartition('mic-flood-' + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { if (process.env.VERBOSE || e.level === 'error') console.log('[app]', String(e.message).slice(0, 200)); });
  await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
  await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  await wait(3000);
  const sfx = Date.now().toString(36).slice(-5);
  await js(w, `${type('[name=name]', 'Mic')} ${type('[name=username]', 'mic_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  await wait(4000);
  const g = await js(w, `const g = (await window.__bandoNet.request('guild:create', { name: 'mic' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  const room = g.channels.find((c) => c.type === 'voice').id;

  // Every mic the app opens "dies" 100 ms later (readyState 'ended' + the 'ended' event), like a Mac
  // with the permission pending; window.__kill turns that off (the device heals).
  await js(w, `
    window.__gum = 0; window.__kill = true;
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await orig(c);
      if (c && c.audio) {
        window.__gum++;
        const t = s.getAudioTracks()[0];
        if (window.__kill && t) setTimeout(() => { Object.defineProperty(t, 'readyState', { get: () => 'ended', configurable: true }); t.dispatchEvent(new Event('ended')); }, 100);
      }
      return s;
    };
    return 1`);
  await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bando.engine.join(${JSON.stringify(room)}); return 1`);
  await wait(20000);
  const calls = await js(w, `return window.__gum`);
  ok(calls >= 1 && calls <= 5, 'mic que morre não reabre sem parar (20 s)', `${calls} getUserMedia (antes do conserto: ~25)`);
  await wait(10000);
  const calls30 = await js(w, `return window.__gum`);
  ok(calls30 - calls <= 2, 'segue contido depois de 30 s', `${calls30} no total`);

  // The device heals: the retry when the window ends must bring the mic back, live.
  await js(w, `window.__kill = false; return 1`);
  let live = false;
  for (let i = 0; i < 40 && !live; i++) {
    await wait(1000);
    live = await js(w, `const t = window.__bando.engine.mic?.rawTrack; return !!t && t.readyState === 'live'`);
  }
  ok(live, 'mic volta sozinho quando o aparelho volta', `${await js(w, `return window.__gum`)} getUserMedia no total`);

  stopServer();
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); stopServer(); app.exit(1); });
