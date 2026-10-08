// Three friends in a call while the server restarts (a deploy) or one of them loses the server
// link for longer than the 20 s grace: everyone must keep hearing everyone.
// Starts (and restarts) its own local "wrangler dev" on :8799. Windows and macOS.
// Run: npx electron test/call-restart.js
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen } = require('./_quiet');
const path = require('path');
const { spawn, execSync } = require('child_process');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
// Same as app/main.js: a window covered by others (three stacked on a small CI screen) must not be
// put to sleep, or its mic processing goes quiet (seen on macOS).
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const SPORT = +process.env.SIM_PORT || 8799; // own wrangler dev port (SIM_PORT to run beside another battery)
const SERVER = 'http://localhost:' + SPORT;
// A fresh store per run: sign-up caps persist in SQLite, and an old folder can still be locked.
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-call-restart-' + Date.now().toString(36));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

// The test owns a local "wrangler dev" on :8799 and restarts it (like a deploy). Windows and macOS.
const WIN = process.platform === 'win32';
function serverPids() {
  try {
    if (WIN) return [...new Set(execSync('netstat -ano').toString().split('\n').filter((l) => new RegExp(':' + SPORT + '\\s.*LISTENING').test(l)).map((l) => l.trim().split(/\s+/).pop()))];
    return execSync('lsof -ti tcp:' + SPORT + ' -sTCP:LISTEN').toString().split(/\s+/).filter(Boolean);
  } catch { return []; }
}
async function startServer() {
  spawn('npx', ['wrangler', 'dev', '--port', String(SPORT), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST], { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } }).unref();
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  for (const p of serverPids()) try { if (WIN) execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); else process.kill(+p, 'SIGKILL'); } catch {}
  // macOS: the wrangler parent restarts its runtime if only that dies; take both down.
  if (!WIN) for (const pat of ['wrangler.*dev --port ' + SPORT, 'workerd']) try { execSync("pkill -9 -f '" + pat + "'", { stdio: 'ignore' }); } catch {}
  // Windows: killing the listener leaves the npx/wrangler parents behind (one set per restart).
  if (WIN) {
    try {
      const ps = "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port " + SPORT + "' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }";
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) {
        try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  }
}

function mk(name, x) {
  const ses = session.fromPartition('restart-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// Per window: for each friend, the audio bytes received so far and the link state.
const PEERS = `const e = window.__bando.engine; const out = [];
  for (const p of e.peers.values()) { let inB = 0; (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') inB += s.bytesReceived; });
    out.push({ user: window.__bando.S.users.get(p.userId)?.name || p.userId, conn: p.pc.connectionState, inB }); }
  return { room: !!e.roomId, net: window.__bandoNet.connected, peers: out };`;
async function hearing(wins, label) {
  const before = await Promise.all(wins.map((w) => js(w, PEERS)));
  await wait(5000);
  const after = await Promise.all(wins.map((w) => js(w, PEERS)));
  const names = ['Ana', 'Beto', 'Caio'];
  wins.forEach((_, i) => {
    const others = names.filter((_, j) => j !== i);
    const got = others.map((n) => {
      const b = before[i].peers.find((p) => p.user === n), a = after[i].peers.filter((p) => p.user === n);
      const kb = a.length === 1 ? Math.round((a[0].inB - (b && b.conn === a[0].conn ? b.inB : 0)) / 1024) : -1;
      return { n, links: a.length, conn: a[0]?.conn, kb };
    });
    const good = got.every((g) => g.links === 1 && g.conn === 'connected' && g.kb > 5);
    ok(good && after[i].room, `${label}: ${names[i]} ouve os outros dois`, JSON.stringify(got));
  });
  if (fails && process.env.VERBOSE) for (let i = 0; i < wins.length; i++) console.log('DIAG', names[i], JSON.stringify(await js(wins[i], DIAG)));
}
// Each friend's camera: video frames decoded during 4 s, per link.
const VIDEO = `const e = window.__bando.engine; const out = {};
  for (const p of e.peers.values()) { let f = 0; (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') f += s.framesDecoded || 0; }); out[window.__bando.S.users.get(p.userId)?.name] = f; }
  return out;`;
async function seeing(wins, label) {
  const names = ['Ana', 'Beto', 'Caio'];
  const before = await Promise.all(wins.map((w) => js(w, VIDEO)));
  await wait(4000);
  const after = await Promise.all(wins.map((w) => js(w, VIDEO)));
  wins.forEach((_, i) => {
    const got = names.filter((_, j) => j !== i).map((n) => ({ n, frames: (after[i][n] || 0) - (before[i][n] || 0) }));
    ok(got.every((g) => g.frames > 20), `${label}: ${names[i]} vê a câmera dos outros dois`, JSON.stringify(got));
  });
  if (fails && process.env.VERBOSE) for (let i = 0; i < wins.length; i++) console.log('DIAG', names[i], JSON.stringify(await js(wins[i], DIAG)));
}
const DIAG = `const e = window.__bando.engine; const out = [];
  for (const p of e.peers.values()) { let outB = 0, inB = 0; const lc = [], rc = []; (await p.pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp' && s.kind === 'audio') outB += s.bytesSent; if (s.type === 'inbound-rtp' && s.kind === 'audio') inB += s.bytesReceived; if (s.type === 'local-candidate') lc.push(s.candidateType + ':' + (s.address || '').slice(0, 14)); if (s.type === 'remote-candidate') rc.push(s.candidateType + ':' + (s.address || '').slice(0, 14)); });
    out.push({ to: window.__bando.S.users.get(p.userId)?.name, polite: p.polite, sig: p.pc.signalingState, ice: p.pc.iceConnectionState, gather: p.pc.iceGatheringState, lc, rc, early: p.earlyCands?.length, outB, inB,
      tr: p.pc.getTransceivers().map((t) => [t.mid, t.direction, t.currentDirection, t.receiver.track.kind, !!t.sender.track]) }); }
  return out;`;

app.whenReady().then(async () => {
  stopServer();
  await startServer();
  const sfx = Date.now().toString(36).slice(-5);
  const W = [mk('Ana', 0), mk('Beto', 460), mk('Caio', 920)];
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  const names = ['Ana', 'Beto', 'Caio'];
  for (let i = 0; i < 3; i++) {
    await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(4000);
  const g = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'call' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); return 1`);
  const room = g.channels.find((c) => c.type === 'voice').id;
  // No AI denoise: DeepFilterNet3 scrubs the fake device's beep (not speech) and the gate then sends
  // nothing; the "hears" checks count audio bytes.
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bando.engine.join(${JSON.stringify(room)}); return 1`); await wait(1500); }
  await wait(25000); // room for the stuck-link watchdog (12 s) to rebuild
  await hearing(W, 'antes');

  if (process.env.CAM) {
    // Everyone turns the camera on at the same moment (renegotiations collide): each one must
    // receive the other two cameras, frames moving.
    for (let round = 1; round <= 2; round++) {
      await Promise.all(W.map((w) => js(w, `await window.__bando.engine.startCamera(); return 1`)));
      await wait(15000);
      await seeing(W, `câmeras ligadas juntas (vez ${round})`);
      await Promise.all(W.map((w) => js(w, `window.__bando.engine.stopCamera(); return 1`)));
      await wait(4000);
    }
  }
  if (process.env.QUICK || process.env.CAM) { stopServer(); console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK'); app.exit(fails ? 1 : 0); return; }

  console.log('-- servidor reinicia (como um deploy)');
  stopServer(); await wait(3000); await startServer();
  await wait(25000);
  await hearing(W, 'depois de reiniciar');

  console.log('-- Caio fica 35 s sem servidor (mais que os 20 s de tolerância), áudio direto segue');
  await W[2].webContents.session.enableNetworkEmulation({ offline: true });
  await js(W[2], `window.__bandoNet.ws.close(); return 1`);
  await wait(35000);
  await W[2].webContents.session.enableNetworkEmulation({ offline: false });
  await wait(20000);
  await hearing(W, 'depois do Caio voltar');

  console.log('-- servidor reinicia e o Caio demora 30 s pra voltar');
  await W[2].webContents.session.enableNetworkEmulation({ offline: true });
  stopServer(); await wait(3000); await startServer();
  await wait(30000);
  await W[2].webContents.session.enableNetworkEmulation({ offline: false });
  await wait(20000);
  await hearing(W, 'reinício + Caio atrasado');

  stopServer();
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); stopServer(); app.exit(1); });
