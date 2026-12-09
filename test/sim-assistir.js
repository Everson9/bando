// "Assistir junto" in the real app (plan .specs/planos/youtube-junto.md): Ana (owner) and Beto (member)
// in a call on a local wrangler. Ana puts a YouTube video on; both get the tile with the embed; only
// Ana gets the controls; pause and seek reach Beto's player; Beto leaves the video for himself (iframe
// gone) and comes back; skip ends it for both. Also the Rádio's source icon. Needs the internet (YouTube).
// Owns a local "wrangler dev" on :8804 (inspector :9304).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-assistir.js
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

const PORT = +process.env.SIM_PORT || 8804, INSPECTOR = PORT + 500;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-mod-mute-' + Date.now().toString(36));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const WIN = process.platform === 'win32';
let srv = null;
async function startServer() {
  srv = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: (({ ELECTRON_RUN_AS_NODE, ...e }) => e)(process.env) });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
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
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) {
        try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  } else try { execSync(`pkill -9 -f 'wrangler.*dev --port ${PORT}'`, { stdio: 'ignore' }); } catch {}
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}

function mk(name, x) {
  const ses = session.fromPartition('simassistir-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// Beto's side: app flags, engine state, mic track, and what the user-panel buttons show.
const BETO = `const B = window.__bando, e = B.engine, t = e.mic?.getAudioTracks()[0];
  const m = document.querySelector('#user-panel [data-mute]'), d = document.querySelector('#user-panel [data-deaf]');
  return { serverMuted: !!B.S.serverMuted, modForced: !!B.S.modForcedMute, muted: e.muted, deafened: e.deafened, track: t ? t.enabled : null,
    btnMute: !!m?.classList.contains('on'), btnDeaf: !!d?.classList.contains('on'), unmuteCalls: window.__simUnmute || 0, room: !!e.roomId };`;
// Ana's side: audio bytes and decoded energy received from Beto.
const FROM_BETO = `const e = window.__bando.engine; let inB = 0, en = 0, links = 0, conn = '';
  for (const p of e.peers.values()) { if (window.__bando.S.users.get(p.userId)?.name !== 'Beto') continue; links++; conn = p.pc.connectionState;
    (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') { inB += s.bytesReceived || 0; en += s.totalAudioEnergy || 0; } }); }
  return { links, conn, inB, en };`;
async function energy(ana, ms) {
  const b = await js(ana, FROM_BETO); await wait(ms); const a = await js(ana, FROM_BETO);
  return { links: a.links, conn: a.conn, kb: Math.round((a.inB - b.inB) / 1024 * 10) / 10, en: +(a.en - b.en).toFixed(5) };
}
async function waitFor(w, code, ms) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await js(w, code); if (last && last.ok) return last; await wait(200); }
  return last;
}
const until = (cond) => `const x = await (async () => { ${BETO} })(); x.ok = (${cond}); return x;`;
const click = (sel) => `document.querySelector('#user-panel ${sel}').click(); return 1`;
const brief = (s) => JSON.stringify({ sm: s?.serverMuted, forced: s?.modForced, muted: s?.muted, deaf: s?.deafened, track: s?.track, btnM: s?.btnMute, btnD: s?.btnDeaf });

async function main() {
  stopServer();
  await startServer();
  const sfx = Date.now().toString(36).slice(-5);
  const W = [mk('Ana', 0), mk('Beto', 460)];
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  const names = ['Ana', 'Beto'];
  for (let i = 0; i < 2; i++) {
    await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(4000);
  const [ana, beto] = W;
  const g = await js(ana, `const g = (await window.__bandoNet.request('guild:create', { name: 'assistir' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  await js(beto, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bandoJoinVoice(${JSON.stringify(room)}); return 1`); await wait(1500); }
  // Both look at the call stage.
  for (const w of W) await js(w, `window.__bandoGo ? window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}) : document.querySelector('[data-v="${room}"]')?.click(); return 1`);
  await wait(1500);
  const ST = `const w = window.__bando.watch, el = document.querySelector('.tile[data-key="watch"]'), off = document.querySelector('.tile[data-key="watch-off"]');
    return { cur: w.state?.current ? { key: w.state.current.key, paused: w.state.current.pausedAt != null, duration: w.state.current.duration } : null,
      tile: !!el, iframe: !!el?.querySelector('iframe'), off: !!off, ready: w.ready, yt: w.yt, t: w.t,
      pauseBtn: !!el?.querySelector('[data-act="wpause"],[data-act="wplay"]'), title: el?.querySelector('.watch-title')?.textContent || '' };`;
  const st = (w) => js(w, ST);
  const poll = async (w, f, ms = 20000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await st(w); if (f(s)) return s; await wait(400); } return s; };

  // The YouTube player's error codes, if any (101/150 = the uploader or YouTube refuses the embed here).
  await js(ana, `window.__ytErr = []; addEventListener('message', (e) => { if (e.data?.bandoPlayer && e.data.ev === 'error') window.__ytErr.push(e.data.code); }); return 1`);
  const r = await js(ana, `return await window.__bandoNet.request('watch:add', { roomId: ${JSON.stringify(room)}, url: 'https://youtu.be/jNQXAC9IVRw' })`);
  ok(r.ok, 'Ana pôs um vídeo', JSON.stringify(r));
  let a = await poll(ana, (s) => s.tile && s.iframe && s.ready);
  let b = await poll(beto, (s) => s.tile && s.iframe && s.ready);
  ok(a.tile && a.iframe && b.tile && b.iframe, 'os dois têm o quadrado do vídeo com o player', JSON.stringify({ a: [a.tile, a.iframe, a.ready], b: [b.tile, b.iframe, b.ready] }));
  ok(/zoo/i.test(a.title), 'título do vídeo na barra', a.title);
  a = await poll(ana, (s) => s.yt === 1, 25000);
  b = await poll(beto, (s) => s.yt === 1, 25000);
  ok(a.yt === 1 && b.yt === 1, 'o vídeo está tocando nos dois players', `ana ${a.yt} beto ${b.yt}`);
  // What YouTube shows when it doesn't play (a CI machine's IP can get the bot check): the player's text too.
  if (a.yt !== 1 || b.yt !== 1) {
    const f = ana.webContents.mainFrame.framesInSubtree.find((x) => /youtube/.test(x.url));
    console.log('  watch.stats:', JSON.stringify(await js(ana, 'return window.__bando.watch.stats')), 'códigos do YouTube:', JSON.stringify(await js(ana, 'return window.__ytErr')), 'toasts:', JSON.stringify(await js(ana, `return [...document.querySelectorAll('.toast')].map((t) => t.textContent)`)));
    console.log('  player:', f ? JSON.stringify((await f.executeJavaScript('document.body.innerText').catch((e) => String(e))).slice(0, 300)) : 'sem iframe do YouTube');
    if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS, 'assistir-nao-tocou.png'), (await ana.webContents.capturePage()).toPNG()); }
  }
  b = await poll(beto, (s) => s.cur?.duration > 0, 10000);
  ok(b.cur?.duration > 0, 'o player mandou a duração (meta) e o servidor repassou', String(b.cur?.duration));
  ok(a.pauseBtn && !b.pauseBtn, 'só a Ana (quem pôs) tem os controles; o Beto não', JSON.stringify({ ana: a.pauseBtn, beto: b.pauseBtn }));
  if (process.env.SHOTS) { await wait(1500); fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS, 'assistir-ana.png'), (await ana.webContents.capturePage()).toPNG()); await wait(5000); fs.writeFileSync(path.join(process.env.SHOTS, 'assistir-5s.png'), (await ana.webContents.capturePage()).toPNG()); }

  // The bar's buttons never overlap each other or the title, even in a narrow window (they wrap).
  const LAYOUT = `const bar = document.querySelector('.tile[data-key="watch"] .watch-bar'); if (!bar) return 'sem barra';
    const br = bar.getBoundingClientRect(), els = [...bar.querySelectorAll('button, .watch-info')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    const out = els.filter((r) => r.left < br.left - 1 || r.right > br.right + 1 || r.bottom > br.bottom + 1).length;
    let over = 0; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const p = els[i], q = els[j]; if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) over++; }
    const st = document.querySelector('.tile[data-key="watch"] [data-act="wstop"]'), fs = document.querySelector('.tile[data-key="watch"] [data-act="wfs"]');
    return { out, over, stop: !!st, fs: !!fs, w: Math.round(br.width) };`;
  const wide = await js(ana, LAYOUT);
  ok(wide.out === 0 && wide.over === 0 && wide.stop && wide.fs, 'barra larga: nada sobreposto, tem Encerrar e Tela cheia', JSON.stringify(wide));
  const [ow, oh] = ana.getSize();
  ana.setSize(760, 620); await wait(900);
  const narrow = await js(ana, LAYOUT);
  ok(narrow.out === 0 && narrow.over === 0, 'janela estreita: botões quebram de linha, nada sobreposto', JSON.stringify(narrow));
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'assistir-estreito.png'), (await ana.webContents.capturePage()).toPNG());
  ana.setSize(ow, oh); await wait(600);
  const bStop = await js(beto, `return !!document.querySelector('.tile[data-key="watch"] [data-act="wstop"]')`);
  ok(!bStop, 'Beto (sem controle) não vê o Encerrar');

  await js(ana, `document.querySelector('.tile[data-key="watch"] [data-act="wpause"]').click(); return 1`);
  b = await poll(beto, (s) => s.cur?.paused && s.yt === 2, 8000);
  ok(b.cur?.paused && b.yt === 2, 'Ana pausou: o player do Beto pausou', JSON.stringify(b));
  if (process.env.SHOTS) { await wait(800); fs.writeFileSync(path.join(process.env.SHOTS, 'assistir-pausado.png'), (await beto.webContents.capturePage()).toPNG()); }
  await js(ana, `await window.__bandoNet.request('watch:seek', { roomId: ${JSON.stringify(room)}, at: 10 }); await window.__bandoNet.request('watch:pause', { roomId: ${JSON.stringify(room)}, on: false }); return 1`);
  b = await poll(beto, (s) => !s.cur?.paused && s.yt === 1 && s.t >= 9 && s.t <= 14, 12000);
  ok(!b.cur?.paused && b.t >= 9 && b.t <= 14, 'Ana foi pra 0:10 e despausou: o Beto está em ~0:10', String(b.t));

  await js(beto, `document.querySelector('.tile[data-key="watch"] [data-act="wleave"]').click(); return 1`);
  b = await poll(beto, (s) => s.off && !s.tile, 5000);
  ok(b.off && !b.tile, 'Beto saiu do vídeo: o player sumiu dele (só o cartão de voltar)', JSON.stringify(b));
  a = await st(ana);
  ok(a.tile && a.yt === 1, 'a Ana continua assistindo', JSON.stringify({ tile: a.tile, yt: a.yt }));
  await js(beto, `document.querySelector('.tile[data-key="watch-off"] [data-act="wjoin"]').click(); return 1`);
  b = await poll(beto, (s) => s.tile && s.yt === 1, 25000);
  const exp = await js(ana, `return window.__bando.watch.t`);
  ok(b.tile && b.yt === 1 && Math.abs(b.t - exp) < 4, 'Beto voltou pro vídeo já sincronizado', `beto ${b.t} ana ${exp}`);

  await js(ana, `document.querySelector('.tile[data-key="watch"] [data-act="wstop"]').click(); return 1`);
  a = await poll(ana, (s) => !s.cur && !s.tile, 8000);
  b = await poll(beto, (s) => !s.cur && !s.tile, 8000);
  ok(!a.tile && !b.tile, 'Ana encerrou: o quadrado sumiu dos dois');

  // Rádio: the source icon next to "pedido por".
  await js(ana, `await window.__bandoNet.request('music:add', { roomId: ${JSON.stringify(room)}, url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' }); return 1`);
  await wait(2500);
  await js(ana, `if (!window.__bando.S.musicOpen) document.querySelector('[data-a="music"]')?.click(); return 1`);
  await wait(1200);
  const icon = await js(ana, `return !!document.querySelector('.music-now svg.brand')`);
  ok(icon, 'Rádio: ícone do YouTube no "tocando agora"');
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 170000);
app.whenReady().then(main).then(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); clearTimeout(hardStop); stopServer(); app.exit(1); });
