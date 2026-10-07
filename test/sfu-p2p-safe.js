// P2P safety of the SFU-call code: a client WITHOUT SFU access (every friend today) must behave
// exactly like 0.2.24 — sfu:null in every state it sends, never SFU mode, direct links, everyone hears
// everyone — even inside a call where the others could use the SFU.
//   Part 1 (local): own "wrangler dev" on :8803 (no SFU keys -> /api/turn sfu:false). Three people.
//   Part 2 (production, only zzsfu_ana/beto/caio): Caio's /api/turn answer is stubbed to sfu:false
//   before he joins. Ana and Beto can do SFU, but the call must stay P2P the whole time.
// Windows on the 2nd monitor without focus, audio muted. Part 2 deletes its throwaway bando.
// Run (alone): env -u ELECTRON_RUN_AS_NODE npx electron test/sfu-p2p-safe.js
// Env: PART=local|prod (default both); HARD=seconds (hard stop, default 300).
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync, execSync } = require('child_process');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PROD = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const PORT = +process.env.SIM_PORT || 8803, INSPECTOR = process.env.SIM_PORT ? PORT + 500 : 9303;
const LOCAL = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sfu-p2p-' + Date.now().toString(36));
const PART = process.env.PART || 'both';
const HARD = +(process.env.HARD || 300);
const NAMES = ['Ana', 'Beto', 'Caio'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const WIN = process.platform === 'win32';
let srv = null;
async function startServer() {
  srv = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: (({ ELECTRON_RUN_AS_NODE, ...e }) => e)(process.env) });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(LOCAL + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  if (srv?.pid) {
    if (WIN) spawnSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-srv.pid, 'SIGKILL'); } catch {}
  }
  srv = null;
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).map((x) => x.replace(/\r/g, '')).filter(Boolean)) {
        try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  } else try { execSync(`pkill -9 -f 'wrangler.*dev --port ${PORT}'`, { stdio: 'ignore' }); } catch {}
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}

let ALL = [];
function mk(tag, name, x) {
  const ses = session.fromPartition('sfup2p-' + tag + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 760, height: 560, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= 2 && /sfu|SFU|rebuild|signal/.test(msg)) console.log(`  [${tag}:${name}]`, msg.slice(0, 300)); });
  ALL.push(w);
  return w;
}
const js = async (w, code) => { if (w.isDestroyed()) throw new Error('janela fechada'); return w.webContents.executeJavaScript(`(async () => { ${code} })()`); };
// Part 1 closes its windows before part 2 opens new ones: that must not quit the app.
app.on('window-all-closed', () => {});
// Mute + unmute: two voice:state pushes, so the 'sfu' field each client sends is on record.
const TOGGLE = 'const e = window.__bando.engine; e.setMuted(true); await new Promise((r) => setTimeout(r, 300)); e.setMuted(false); return 1';
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// Records every voice:join / voice:state this window sends (the 'sfu' field is what friends read).
const SPY = `const s = window.__bando.engine.socket; if (!s.__spied) { s.__spied = true; window.__sent = []; const o = s.emit.bind(s);
  s.emit = (ev, d, cb) => { if (ev === 'voice:state') window.__sent.push({ ev, sfu: d?.sfu === undefined ? 'absent' : d.sfu }); if (ev === 'voice:join') window.__sent.push({ ev, sfu: d?.state?.sfu === undefined ? 'absent' : d.state.sfu }); return o(ev, d, cb); }; } return 1`;
const STATE = `const e = window.__bando.engine; return { mode: e.mode, av: e.sfuAvailable, cap: e.sfuCap, peers: e.peers.size, conn: [...e.peers.values()].filter((p) => p.pc.connectionState === 'connected').length,
  sfu: !!e.sfu, pub: !!e.sfuPub, mine: !!e.sfuMine, sfuPeers: e.sfuPeers.size, roomRtc: e.room.map((p) => (p.rtc ? (p.rtc.cap ? 'cap' : 'nocap') : 'null')) };`;
const PATHS = `const e = window.__bando.engine, S = window.__bando.S; const out = {};
  for (const a of e.audioPaths()) { const name = S.users.get(a.userId)?.name || a.userId; let en = 0, pk = 0;
    if (a.pc && a.track) (await a.pc.getStats(a.track).catch(() => new Map())).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') { en += s.totalAudioEnergy || 0; pk += s.packetsReceived || 0; } });
    out[name] = { via: a.via, en, pk }; }
  return out;`;
async function hearAll(W, label) {
  const a = await Promise.all(W.map((w) => js(w, PATHS)));
  await wait(3000);
  const b = await Promise.all(W.map((w) => js(w, PATHS)));
  let good = true;
  const rows = [];
  W.forEach((_, i) => {
    for (let j = 0; j < W.length; j++) {
      if (j === i) continue;
      const n = NAMES[j], x = a[i][n], y = b[i][n];
      const dEn = x && y ? +(y.en - x.en).toFixed(4) : 0, dPk = x && y ? y.pk - x.pk : 0;
      if (!(y?.via === 'p2p' && dEn > 0 && dPk > 0)) good = false;
      rows.push(`${NAMES[i][0]}<-${n[0]} ${y?.via || '-'} en+${dEn} pk+${dPk}`);
    }
  });
  ok(good, label, rows.join(' | '));
}
async function waitAll(W, code, ms) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await Promise.all(W.map((w) => js(w, code))); if (last.every(Boolean)) return true; await wait(500); }
  return false;
}
// Samples every window's mode for ms: true when none ever left P2P nor opened an SFU session.
async function staysP2p(W, ms) {
  const end = Date.now() + ms, seen = [];
  while (Date.now() < end) {
    const s = await Promise.all(W.map((w) => js(w, STATE)));
    s.forEach((x, i) => { if (x.mode !== 'p2p' || x.sfu || x.pub || x.mine) seen.push(`${NAMES[i]}:${x.mode}${x.sfu || x.pub ? '+sessão' : ''}`); });
    await wait(1000);
  }
  return seen;
}
async function setup(W, server) {
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(server)})); location.reload();`).catch(() => {});
  }
  await wait(3500);
}
async function makeGuild(W, name) {
  const g = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: ${JSON.stringify(name)} })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); const e = window.__bando.engine; e.settings.noise = 'off'; e.settings.gate = false; return 1`);
  return g;
}
const joinCode = (g, room) => `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`;

// ---- Part 1: local server, nobody has SFU access ----
async function partLocal() {
  console.log('-- parte 1: servidor local (sem chaves de SFU), 3 pessoas com o código novo');
  stopServer(); // a wrangler left on this port by an aborted run would answer instead of ours
  await startServer();
  const W = [mk('L', 'Ana', 0), mk('L', 'Beto', 380), mk('L', 'Caio', 760)];
  await setup(W, LOCAL);
  const sfx = Date.now().toString(36).slice(-5);
  for (let i = 0; i < 3; i++) await js(W[i], `${type('[name=name]', NAMES[i])} ${type('[name=username]', NAMES[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  await wait(4000);
  const g = await makeGuild(W, 'p2p');
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) await js(w, SPY);
  for (const w of W) { await js(w, joinCode(g, room)); await wait(1500); }
  const linked = await waitAll(W, 'const e = window.__bando.engine; return e.peers.size === 2 && [...e.peers.values()].every((p) => p.pc.connectionState === "connected" && p.meterStream)', 20000);
  ok(linked, 'local: cada um com 2 links diretos conectados', JSON.stringify(await Promise.all(W.map((w) => js(w, STATE)))));
  const bad = await staysP2p(W, 12000);
  ok(!bad.length, 'local: 12 s amostrando, ninguém entra no sfu nem abre sessão', bad.slice(0, 6).join(' '));
  const st = await Promise.all(W.map((w) => js(w, STATE)));
  ok(st.every((x) => x.av === false && x.cap === false && x.roomRtc.every((r) => r === 'null')), 'local: /api/turn sfu:false, ninguém anuncia rtc', JSON.stringify(st));
  for (const w of W) await js(w, TOGGLE);
  await wait(1000);
  const sent = await Promise.all(W.map((w) => js(w, 'return window.__sent')));
  ok(sent.every((l) => l.length > 0 && l.every((x) => x.sfu === null || x.sfu === 'absent')) && sent.every((l) => l.some((x) => x.ev === 'voice:state' && x.sfu === null)),
    'local: todo estado mandado leva sfu:null (como a 0.2.24)', JSON.stringify(sent.map((l) => l.map((x) => x.ev[6] + ':' + JSON.stringify(x.sfu)).join(' '))));
  await hearAll(W, 'local: as 6 direções se ouvem direto');
  for (const w of W) await js(w, 'await window.__bando.engine.leave(); return 1').catch(() => {});
  for (const w of W) { try { w.destroy(); } catch {} }
  ALL = ALL.filter((w) => !W.includes(w));
  stopServer();
}

// ---- Part 2: production, Caio without SFU access in a call of SFU-capable testers ----
let prodGuild = null, prodOwner = null;
async function partProd() {
  console.log('-- parte 2: produção, Caio sem acesso ao SFU numa call de contas zzsfu');
  const W = [mk('P', 'Ana', 0), mk('P', 'Beto', 380), mk('P', 'Caio', 760)];
  await setup(W, PROD);
  const pw = process.env.SFU_PW || 'senha-teste-1';
  for (let i = 0; i < 3; i++) {
    const u = 'zzsfu_' + NAMES[i].toLowerCase();
    const r = await js(W[i], `const auth = await window.__bandoE2E.authKey(${JSON.stringify(u)}, ${JSON.stringify(pw)}); let r = await window.__bandoNet.request('auth:login', { username: ${JSON.stringify(u)}, auth }); if (!r.ok) r = await window.__bandoNet.request('auth:register', { username: ${JSON.stringify(u)}, auth, name: ${JSON.stringify(NAMES[i])}, terms: true }); if (r.ok) { localStorage.setItem('bando.token', JSON.stringify(r.token)); location.reload(); } return r.ok || r.error`);
    if (r !== true) throw new Error('entrar ' + u + ': ' + r);
    await wait(3000);
  }
  await wait(1500);
  prodOwner = W[0];
  const g = (prodGuild = await makeGuild(W, 'sfu p2p'));
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) await js(w, SPY);
  // Caio: what a friend without access gets from /api/turn.
  await js(W[2], `const e = window.__bando.engine; const ip = e.iceProvider; e.iceProvider = async () => ({ ...(await ip()), sfu: false }); return 1`);
  for (const w of W) { await js(w, joinCode(g, room)); await wait(1500); }
  const linked = await waitAll(W, 'const e = window.__bando.engine; return e.peers.size === 2 && [...e.peers.values()].every((p) => p.pc.connectionState === "connected" && p.meterStream)', 25000);
  ok(linked, 'produção: cada um com 2 links diretos conectados', JSON.stringify(await Promise.all(W.map((w) => js(w, STATE)))));
  const st = await Promise.all(W.map((w) => js(w, STATE)));
  ok(st[0].av && st[1].av && st[0].cap && st[1].cap && st[2].av === false && st[2].cap === false, 'produção: Ana e Beto podem usar o SFU, Caio não', JSON.stringify(st.map((x) => ({ av: x.av, cap: x.cap, room: x.roomRtc }))));
  const bad = await staysP2p(W, 20000);
  ok(!bad.length, 'produção: 20 s amostrando, a call inteira fica no direto (ninguém abre sessão no SFU)', bad.slice(0, 6).join(' '));
  await js(W[2], TOGGLE);
  await wait(1000);
  const sent = await js(W[2], 'return window.__sent');
  ok(sent.length > 0 && sent.some((x) => x.ev === 'voice:state') && sent.every((x) => x.sfu === null || x.sfu === 'absent'), 'produção: Caio só manda sfu:null', JSON.stringify(sent.map((x) => x.ev[6] + ':' + JSON.stringify(x.sfu))));
  const seenCaio = await js(W[0], `const e = window.__bando.engine, S = window.__bando.S; const c = (S.voice[e.roomId] || []).find((p) => S.users.get(p.userId)?.name === 'Caio'); return c ? { sfu: c.sfu ?? null, rtc: c.rtc ?? null } : null`);
  ok(seenCaio && seenCaio.sfu === null && seenCaio.rtc === null, 'produção: Ana vê o Caio sem rtc (como um cliente antigo)', JSON.stringify(seenCaio));
  await hearAll(W, 'produção: as 6 direções se ouvem direto');
  for (const w of W) await js(w, 'await window.__bando.engine.leave(); return 1').catch(() => {});
}

let finishing = false;
async function finish() {
  if (finishing) return;
  finishing = true;
  clearTimeout(hard);
  setTimeout(() => { console.log('FAIL limpeza travou'); stopServer(); app.exit(1); }, 30000);
  for (const w of ALL) await js(w, 'await window.__bando.engine.leave(); return 1').catch(() => {});
  if (prodGuild && prodOwner) await js(prodOwner, `return (await window.__bandoNet.request('guild:leave', { guildId: ${JSON.stringify(prodGuild.id)} }))?.ok ?? 'sem resposta'`).then((r) => console.log('bando de teste apagado:', r)).catch(() => {});
  stopServer();
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}
const hard = setTimeout(() => { ok(false, `tempo esgotado (${HARD}s)`); finish(); }, HARD * 1000);

app.whenReady().then(async () => {
  try {
    if (PART !== 'prod') await partLocal();
    if (PART !== 'local') await partProd();
  } catch (e) { ok(false, 'roteiro', String(e?.stack || e).slice(0, 300)); }
  await finish();
}).catch((e) => { ok(false, 'início', String(e).slice(0, 200)); finish(); });
