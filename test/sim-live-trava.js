// "Live travada se recupera": the decode watchdog in app.js (setInterval every 2 s, reads
// engine.p2pDecodeProgress). Ana goes live; Beto and Caio watch directly. On Ana's side the screen
// sender towards each of them carries NO track from the moment it is added (replaceTrack(null)),
// so their watch connects but never decodes a frame.
//  1. Beto (recovery): the watchdog toggles stop/watch. Ana's page gives Beto's track back ONLY when
//     that toggle's renegotiation reaches her: her held transceiver towards Beto goes inactive, then
//     back to sending (checked after each setRemoteDescription/setLocalDescription on that link,
//     armed once Beto is watching). The test timeline never restores it, so only the watchdog can
//     clear this stall. Then Beto decodes (frames rising, video width > 0); real progress resets the
//     retry budget.
//     Control NOWATCHDOG=1: Beto's engine.p2pDecodeProgress is stubbed to null (the watchdog then
//     never acts): Beto must stay at 0 frames for 25 s, no toggle, track never given back.
//  2. Beto (no false positive): with frames flowing, Ana's sender goes silent again (bytes stop):
//     over ~18 s the watchdog must NOT toggle. A naive "no new frames for 10 s" shadow watchdog run
//     on the same numbers would have toggled (shows the check is not vacuous).
//  3. Caio (give up): never restored: exactly 2 toggles, then a toast "não está chegando", no 3rd.
// No keyboard input. Owns a local "wrangler dev" on :8801 (inspector :9301).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-live-trava.js   (control: NOWATCHDOG=1)
const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen, screensFirst, secondDisplay } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync, execSync } = require('child_process');
const NOWATCHDOG = !!process.env.NOWATCHDOG;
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
ipcMain.handle('screen:sources', async () => screensFirst(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 160, height: 90 } })).map((s) => ({ id: s.id, name: s.name, kind: 'screen', thumb: s.thumbnail.toDataURL(), icon: null })));
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });

const PORT = +process.env.SIM_PORT || 8801, INSPECTOR = process.env.SIM_PORT ? PORT + 500 : 9301;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-live-trava-' + Date.now().toString(36));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const t0 = Date.now();
const log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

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
  const ses = session.fromPartition('simtrava-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: ['screen'] }); cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) }); });
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
// Something always moving on the captured screen, so the live never goes quiet on its own.
function animWindow() {
  const w = quietShow(new BrowserWindow(quiet({ x: 1380, y: 20, width: 300, height: 200, show: true, frame: false, webPreferences: { backgroundThrottling: false } })));
  w.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;background:#123;overflow:hidden"><canvas id=c width=300 height=200></canvas><script>const x=c.getContext("2d");let t=0;(function f(){t++;x.fillStyle="hsl("+(t*5%360)+",80%,50%)";x.fillRect(0,0,300,200);x.fillStyle="#fff";x.font="bold 60px sans-serif";x.fillText(t,40,120);requestAnimationFrame(f)})()</script></body>'));
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// Ana's side: every video transceiver added on the link to a viewer while she is live gets its
// track swapped for null right away (the watch connects, nothing ever decodes). window.__held keeps
// the sender and the real track per viewer, to restore later.
const HOLD = `const e = window.__bando.engine, S = window.__bando.S; window.__held = {}; window.__holdCount = 0;
  for (const p of e.peers.values()) {
    const who = S.users.get(p.userId)?.name; const orig = p.pc.addTransceiver.bind(p.pc);
    p.pc.addTransceiver = (track, init) => {
      const tr = orig(track, init);
      if (track?.kind === 'video' && e.screen && e.screen.getVideoTracks()[0] === track) { window.__held[who] = { sender: tr.sender, track, tr, pc: p.pc }; window.__holdCount++; tr.sender.replaceTrack(null); }
      return tr;
    };
  }
  return e.peers.size;`;
// Ana's side, for one viewer: give the track back only when a renegotiation of that link (the
// viewer's stop/watch toggle) reaches her: once armed, after each SRD/SLD on that pc, the held
// transceiver's currentDirection must go 'inactive' and then back to sending. window.__rest logs it.
const RESTORE_ON_TOGGLE = (who) => `const h = window.__held[${JSON.stringify(who)}]; const r = window.__rest = { armed: false, off: null, at: null, dirs: [] };
  const check = () => {
    const d = h.tr.currentDirection; r.dirs.push(d + (r.armed ? '' : '(antes)'));
    if (!r.armed || r.at) return;
    if (d === 'inactive') { if (!r.off) r.off = Date.now(); return; }
    if (r.off && /send/.test(d || '')) { r.at = Date.now(); h.sender.replaceTrack(h.track); }
  };
  for (const m of ['setRemoteDescription', 'setLocalDescription']) { const o = h.pc[m].bind(h.pc); h.pc[m] = (...a) => o(...a).then((v) => { check(); return v; }); }
  return h.tr.currentDirection`;
const ARM = `window.__rest.armed = true; return window.__held.Beto.tr.currentDirection`;
const silence = (who) => `const h = window.__held[${JSON.stringify(who)}]; await h.sender.replaceTrack(null); return !h.sender.track`;

// Viewer side: count setWatching calls (the watchdog's are "false while S.watching still has the
// live"; the user's unwatch removes it from S.watching first), and record every toast shown.
const SPY = `const e = window.__bando.engine, S = window.__bando.S; window.__tg = []; window.__toasts = [];
  const orig = e.setWatching.bind(e);
  e.setWatching = (id, on) => { window.__tg.push({ on, has: S.watching.has(id), t: Date.now() }); return orig(id, on); };
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) window.__toasts.push({ text: n.textContent, cls: n.className, t: Date.now() }); }).observe(document.querySelector('#toasts'), { childList: true });
  return 1`;
// Viewer state: watchdog toggles so far, toasts, decode progress, video size, watchdog entry.
// (window.__realProg: the unstubbed reader, in the NOWATCHDOG control.)
const VIEW = `const e = window.__bando.engine, S = window.__bando.S, net = window.__bandoNet;
  const sharer = (S.voice[e.roomId] || []).find((p) => p.socketId !== net.id && p.screen);
  const rd = window.__realProg || e.p2pDecodeProgress.bind(e);
  const id = sharer?.screen; const prog = id ? await rd(sharer.socketId, id).catch(() => null) : null;
  const vids = [...document.querySelectorAll('.tile video')].map((v) => v.videoWidth);
  const w = id && S.decodeWatch.get(id);
  return { id, via: id && S.watchVia.get(id), watching: !!id && S.watching.has(id), offs: window.__tg.filter((x) => !x.on && x.has).length, ons: window.__tg.filter((x) => x.on).length,
    toasts: window.__toasts.map((x) => x.text), prog, vw: Math.max(0, ...vids), dw: w ? { tries: w.tries, seen: w.seen, frames: w.frames } : null };`;
// Naive shadow watchdog (the behaviour the fix replaced): any 10 s without new decoded frames = stall.
const SHADOW = `const e = window.__bando.engine, S = window.__bando.S, net = window.__bandoNet;
  const sharer = (S.voice[e.roomId] || []).find((p) => p.socketId !== net.id && p.screen);
  window.__shadow = { would: 0, last: null, since: Date.now(), bytes: [] };
  window.__shadowT = setInterval(async () => {
    const prog = await (window.__realProg || e.p2pDecodeProgress.bind(e))(sharer.socketId, sharer.screen).catch(() => null); if (!prog) return;
    const s = window.__shadow; s.bytes.push(prog.bytes);
    if (s.last === null || prog.frames !== s.last) { s.last = prog.frames; s.since = Date.now(); return; }
    if (Date.now() - s.since >= 10000) { s.would++; s.since = Date.now(); }
  }, 2000);
  return 1`;
async function until(w, code, test, ms) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await js(w, code); if (test(v)) return v; await wait(500); }
  return v;
}

async function main() {
  stopServer();
  await startServer();
  log('servidor de pé; segundo monitor: ' + (secondDisplay() ? 'sim' : 'não'));
  const anim = animWindow();
  const sfx = Date.now().toString(36).slice(-5);
  const names = ['Ana', 'Beto', 'Caio'];
  const W = [mk('Ana', 0), mk('Beto', 460), mk('Caio', 920)];
  const [A, B, C] = W;
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  for (let i = 0; i < 3; i++) {
    await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(4000);
  const g = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'trava' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  for (const w of [B, C]) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); return 1`);
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) await js(w, `window.__bando.engine.settings.noise = 'off'; window.__bandoGo(${JSON.stringify(g.id)}); return 1`);
  for (const w of W) { await js(w, `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`); await wait(2000); }
  const conn = await until(A, `const e = window.__bando.engine; return [...e.peers.values()].filter((p) => p.pc.connectionState === 'connected').length`, (n) => n === 2, 30000);
  ok(conn === 2, 'os três na call', 'links conectados da Ana: ' + conn);
  // Sharer-side names resolve once users are known (S.users on Ana).
  const peerNames = await js(A, `return [...window.__bando.engine.peers.values()].map((p) => window.__bando.S.users.get(p.userId)?.name)`);
  if (!peerNames.includes('Beto') || !peerNames.includes('Caio')) throw new Error('Ana não sabe quem é quem: ' + JSON.stringify(peerNames));

  await js(A, HOLD);
  for (const w of [B, C]) await js(w, SPY);
  // Control: Beto's watchdog sees no decode reading (it skips: "no track yet"), so it never toggles.
  if (NOWATCHDOG) await js(B, `const e = window.__bando.engine; window.__realProg = e.p2pDecodeProgress.bind(e); e.p2pDecodeProgress = async () => null; return 1`);
  await js(A, `document.querySelector('[data-screen]').click(); return 1`);
  await wait(1500);
  await js(A, `document.querySelector('[data-go]').click(); return 1`);
  const live = await until(A, `return { on: !!window.__bando.engine.screen, held: Object.keys(window.__held), nul: Object.values(window.__held).every((h) => !h.sender.track) }`, (v) => v.on && v.held.length === 2, 15000);
  ok(live.on && live.held.length === 2 && live.nul, 'Ana ao vivo, envio da tela pro Beto e pro Caio sem faixa', JSON.stringify(live));
  await js(A, RESTORE_ON_TOGGLE('Beto'));
  await wait(2500);
  for (const w of [B, C]) await js(w, `document.querySelector('[data-act="watch"]').click(); return 1`);
  log('Beto e Caio clicaram em assistir');
  const watchStart = Date.now();

  // --- 1 + 2: Beto
  const beto = (async () => {
    const pre = await js(B, VIEW);
    if (!(pre.via === 'p2p' && pre.watching)) throw new Error('Beto não está assistindo direto: ' + JSON.stringify(pre));
    // Arm Ana's trigger once Beto's watch has been negotiated (her side sending to him), so the
    // first watch itself never counts; only a later inactive -> sending round (the toggle) does.
    const armDir = await until(A, `return window.__held.Beto.tr.currentDirection`, (d) => /send/.test(d || ''), 10000);
    const armed = await js(A, ARM);
    ok(/send/.test(armDir || ''), '1: Ana manda pro Beto (link negociado), gatilho armado', 'direção ' + armed);
    if (NOWATCHDOG) {
      await wait(25000);
      const c = await js(B, VIEW);
      const rest = await js(A, `return window.__rest`);
      ok(c.offs === 0, '1 controle NOWATCHDOG: sem vigia, ninguém fez parar/assistir em 25 s', 'toggles ' + c.offs);
      ok((c.prog?.frames || 0) === 0 && c.vw === 0, '1 controle NOWATCHDOG: Beto fica em 0 quadros por 25 s', JSON.stringify({ prog: c.prog, vw: c.vw }));
      ok(!rest.at && !rest.off, '1 controle NOWATCHDOG: a faixa da Ana nunca voltou (nada renegociou o link)', JSON.stringify(rest));
      return;
    }
    const first = await until(B, VIEW, (v) => v.offs >= 1, 25000);
    log('Beto: 1º toggle do vigia ' + JSON.stringify({ offs: first.offs, prog: first.prog, dw: first.dw }));
    ok(first.offs >= 1 && (first.prog?.frames || 0) === 0, '1: sem nada decodificado, o vigia fez parar/assistir sozinho', `em ${((Date.now() - watchStart) / 1000).toFixed(1)}s, ${JSON.stringify(first.prog)}`);
    await wait(2000);
    const back = await until(B, VIEW, (v) => v.ons >= 1 && v.watching, 3000);
    ok(back.watching && back.via === 'p2p', '1: ...e voltou a assistir (setWatching true depois do false)', JSON.stringify({ ons: back.ons, offs: back.offs }));
    // No restore from here: it must come from the toggle's renegotiation reaching Ana.
    const rest = await until(A, `return { ...window.__rest, has: !!window.__held.Beto.sender.track }`, (r) => !!r.at && r.has, 10000);
    const firstOff = await js(B, `return (window.__tg.find((x) => !x.on && x.has) || {}).t || null`);
    ok(!!rest.at && rest.has && firstOff && rest.off >= firstOff, '1: a faixa da Ana voltou só quando a renegociação do toggle chegou nela (inativo -> enviando)', JSON.stringify({ off: rest.off && rest.off - firstOff, at: rest.at && rest.at - firstOff, dirs: rest.dirs }));
    const rec = await until(B, VIEW, (v) => (v.prog?.frames || 0) > 20 && v.vw > 0, 20000);
    await wait(2500);
    const rec2 = await js(B, VIEW);
    ok(rec.prog?.frames > 20 && rec2.prog?.frames > rec.prog.frames && rec2.vw > 0, '1: Beto decodifica a live (frames subindo, vídeo com largura)', `${rec.prog?.frames}→${rec2.prog?.frames}, w ${rec2.vw}`);
    ok(rec2.dw && rec2.dw.tries === 0 && rec2.dw.seen === true, '1: progresso real zerou as tentativas do vigia', JSON.stringify(rec2.dw));
    const offsBefore = rec2.offs;

    // --- 2: frames were flowing; now the sender goes silent (bytes stop). Not a stall.
    await js(B, SHADOW);
    ok(await js(A, silence('Beto')), '2: Ana para de mandar (envio fica sem faixa, bytes param)');
    await wait(18000);
    const quiet2 = await js(B, VIEW);
    const sh = await js(B, `clearInterval(window.__shadowT); return window.__shadow`);
    const tail = sh.bytes.slice(-5); // last ~10 s
    // Electron 44 (Chromium 152) sometimes delivers one ~20 KB burst a few seconds after the track
    // is removed, with no new frame (bandwidth-probe padding; Electron 33 never did, 3/3 vs 4/6).
    // Still a silent sender: at most one small isolated burst in the window. (The app's watchdog
    // needs 10 s of bytes WITHOUT frames to act, so one burst can't trigger it; checked below.)
    const bursts = tail.slice(1).filter((b, i) => b - tail[i] >= 2000).length;
    const stopped = tail.length >= 4 && tail[tail.length - 1] - tail[0] < 64000 && bursts <= 1;
    ok(stopped, '2: bytes realmente pararam de chegar no Beto', JSON.stringify(sh.bytes));
    ok(quiet2.dw && quiet2.dw.seen === true && quiet2.watching, '2: vigia acompanhando a live (entrada com frames já vistos)', JSON.stringify(quiet2.dw));
    ok(quiet2.offs === offsBefore, '2: transmissor quieto NÃO dispara parar/assistir em 18 s', `toggles ${offsBefore}→${quiet2.offs}`);
    ok(sh.would >= 1, '2: (controle) o vigia ingênuo "10 s sem frame novo" teria disparado', 'vezes: ' + sh.would);
    ok(!quiet2.toasts.some((t) => /não está chegando/.test(t)), '2: nenhum aviso de live travada pro Beto', JSON.stringify(quiet2.toasts));
  })().catch((e) => ok(false, 'roteiro do Beto', String(e).slice(0, 300)));

  // --- 3: Caio, never restored
  const caio = (async () => {
    const pre = await js(C, VIEW);
    if (!(pre.via === 'p2p' && pre.watching)) throw new Error('Caio não está assistindo direto: ' + JSON.stringify(pre));
    const two = await until(C, VIEW, (v) => v.offs >= 2, 35000);
    log('Caio: toggles ' + two.offs);
    ok(two.offs === 2, '3: Caio, nunca decodifica: vigia tentou parar/assistir 2 vezes', 'toggles ' + two.offs);
    const t = await until(C, VIEW, (v) => v.toasts.some((x) => /não está chegando/.test(x)), 16000);
    const msg = t.toasts.find((x) => /não está chegando/.test(x));
    ok(!!msg && /Ana/.test(msg), '3: depois das 2 tentativas, aviso "não está chegando" na tela', JSON.stringify(msg || t.toasts));
    await wait(12000);
    const end = await js(C, VIEW);
    ok(end.offs === 2 && end.toasts.filter((x) => /não está chegando/.test(x)).length === 1, '3: sem 3ª tentativa nem aviso repetido', JSON.stringify({ offs: end.offs, toasts: end.toasts, dw: end.dw }));
    ok((end.prog?.frames || 0) === 0 && end.watching, '3: (controle) Caio de fato nunca decodificou e segue assistindo', JSON.stringify(end.prog));
  })().catch((e) => ok(false, 'roteiro do Caio', String(e).slice(0, 300)));

  await Promise.all([beto, caio]);
  log('fim');
  try { anim.destroy(); } catch {}
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 150000);
app.whenReady().then(main).catch((e) => ok(false, 'roteiro', String(e).slice(0, 300))).finally(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
});
