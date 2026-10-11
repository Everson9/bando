// Preview of the whole Bando with the fighting game, on a local server (the production one does not have the
// fight yet): your window is already signed in, in a test bando and inside the call; a minimized bot window
// ("Beto") joins the call, sits at the fight table when you open one, picks a fighter, votes the stage and
// fights you with the CPU. Close your window to end everything (server and bot included).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/luta-preview.js
const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn, spawnSync, execSync } = require('child_process');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PORT = 8846, SERVER = 'http://localhost:' + PORT;
const ASSETS = pathToFileURL(path.join(__dirname, '..', 'assets', 'jogo-luta', 'final')).href;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-preview-luta-' + Date.now().toString(36));
const WIN = process.platform === 'win32';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null, fim = false;

async function startServer() {
  srv = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(PORT + 500), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: (({ ELECTRON_RUN_AS_NODE, ...e }) => e)(process.env) });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('o servidor local não subiu');
}
function stopServer() {
  if (srv?.pid) { if (WIN) spawnSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' }); else try { process.kill(-srv.pid, 'SIGKILL'); } catch {} }
  srv = null;
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) { try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {} }
    } catch {}
  }
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}
function janela(nome, opts) {
  const ses = session.fromPartition('preview-' + nome + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  return new BrowserWindow({ backgroundColor: '#0E0F12', title: `Bando (preview) · ${nome}`, ...opts,
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=0.2.46'] } });
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

function encerrar() {
  if (fim) return; fim = true;
  for (const w of BrowserWindow.getAllWindows()) try { w.destroy(); } catch {}
  stopServer();
  app.exit(0);
}

app.whenReady().then(async () => {
  stopServer();
  console.log('subindo o servidor local...');
  await startServer();
  const sfx = Date.now().toString(36).slice(-4);
  const voce = janela('você', { width: 1400, height: 900, show: true });
  const bot = janela('Beto (bot)', { width: 900, height: 640, x: 20, y: 20, show: true });
  voce.on('closed', encerrar);
  for (const [w, lsBot] of [[voce, false], [bot, true]]) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); localStorage.setItem('bando.lutaAssets', JSON.stringify(${JSON.stringify(ASSETS)})); ${lsBot ? "localStorage.setItem('bando.lutaBot', 'true');" : ''} location.reload();`).catch(() => {});
  }
  await wait(3000);
  const contas = [[voce, 'Você', 'voce'], [bot, 'Beto', 'beto']];
  for (const [w, nome, user] of contas) await js(w, `${type('[name=name]', nome)} ${type('[name=username]', user + '_' + sfx)} ${type('[name=password]', 'senha-preview-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  await wait(4000);
  const g = await js(voce, `const g = (await window.__bandoNet.request('guild:create', { name: 'Preview da luta' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  await js(bot, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of [voce, bot]) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bandoJoinVoice(${JSON.stringify(room)}); return 1`); await wait(1500); }
  for (const w of [voce, bot]) await js(w, `window.__bandoGo ? window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}) : document.querySelector('[data-v="${room}"]')?.click(); return 1`);
  await js(bot, `window.__bando.engine.setMuted?.(true); return 1`).catch(() => {});
  bot.minimize();
  voce.focus();
  console.log('pronto: na sua janela, clique no botão de jogos (controle) na barra da call e escolha "Luta".');

  // the bot: sits at a fight table, picks a fighter, votes for a random stage (the CPU fights in mesa.js)
  const { SLUGS } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'games', 'luta', 'elenco.js')).href);
  while (!fim) {
    await wait(700);
    try {
      await js(bot, `
        const t = window.__bando.game.table, me = window.__bando.S.me.id, net = window.__bandoNet, roomId = window.__bando.engine.roomId;
        if (!t || t.game !== 'luta') return;
        const sentado = t.seats.some((s) => s.userId === me), naFila = t.queue.includes(me);
        if (!sentado && !naFila) return net.request('game:sit', { roomId });
        const L = t.luta, e = L?.escolha?.[me];
        if (t.phase === 'playing' && L?.etapa === 'boneco' && e && !e.ok) {
          const slugs = ${JSON.stringify(SLUGS)};
          return net.request('game:move', { roomId, matchId: t.matchId, move: { tipo: 'boneco', slug: slugs[Math.floor(Math.random() * slugs.length)], ok: true } });
        }
        if (t.phase === 'playing' && L?.etapa === 'mapa' && e && !e.mapaOk) return net.request('game:move', { roomId, matchId: t.matchId, move: { tipo: 'mapa', mapa: 'aleatorio', ok: true } });
      `);
    } catch {}
  }
});
app.on('window-all-closed', encerrar);
