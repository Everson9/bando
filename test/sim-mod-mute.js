// "Moderador libera o mute enquanto a pessoa está ensurdecida": Ana (dona do bando) silencia o
// Beto na call. Caso A: Beto se ensurdece, Ana libera, Beto volta a ouvir -> tem que voltar a
// falar (mic aberto, Ana recebe o áudio). Caso B (controle): silencia e libera sem ensurdecer.
// Caso C: Beto já tinha se mutado antes do moderador -> depois da liberação continua mutado.
// Também roda o caso A com o comportamento antigo simulado (flag apagada na liberação) e mostra
// que o teste pegaria a falha.
// Owns a local "wrangler dev" on :8802 (inspector :9302). Windows and macOS.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-mod-mute.js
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

const PORT = +process.env.SIM_PORT || 8802, INSPECTOR = PORT + 500;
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
  const ses = session.fromPartition('simmodmute-' + name + Date.now());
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
  stopServer(); // a wrangler left on this port by an aborted run would answer instead of ours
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
  const g = await js(ana, `const g = (await window.__bandoNet.request('guild:create', { name: 'modmute' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  await js(beto, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); return 1`);
  const betoId = await js(beto, `return window.__bando.S.me.id`);
  const room = g.channels.find((c) => c.type === 'voice').id;
  // The app's own joinVoice (resets the moderator flags, renders the user panel).
  // No AI denoise: DeepFilterNet3 scrubs the fake device's beep (not speech); the energy checks need it.
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bandoJoinVoice(${JSON.stringify(room)}); return 1`); await wait(1500); }
  for (let i = 0; i < 40; i++) { const s = await js(ana, FROM_BETO); if (s.links === 1 && s.conn === 'connected') break; await wait(500); }
  // Count setMuted(false) on Beto's engine: proves who opened the mic (app path, not the test).
  await js(beto, `const e = window.__bando.engine; const orig = e.setMuted.bind(e); window.__simUnmute = 0; e.setMuted = (v) => { if (!v) window.__simUnmute++; return orig(v); }; return 1`);
  await wait(2500);

  const s0 = await js(beto, BETO);
  ok(s0.room && !s0.muted && !s0.deafened && s0.track === true && !s0.serverMuted, 'Beto na call, mic aberto', brief(s0));
  const h0 = await energy(ana, 3000);
  ok(h0.links === 1 && h0.conn === 'connected' && h0.kb > 5 && h0.en > 0, 'antes: Ana recebe o áudio do Beto', JSON.stringify(h0));

  // Call report log (0.2.44): per friend, the voice invented minute by minute and the route it takes.
  let vl = null;
  for (let i = 0; i < 20; i++) { vl = await js(ana, `return window.__bando.voiceLog()?.[${JSON.stringify(betoId)}] || null`); if (vl?.pct?.some((x) => typeof x === 'number')) break; await wait(1000); }
  ok(vl && vl.pct.some((x) => typeof x === 'number' && x >= 0 && x <= 100) && /^p2p:(direct|relay|\?)$/.test(vl.route) && vl.reconnects === 0, 'relatório: voz do Beto minuto a minuto, rota e reconexões', JSON.stringify(vl));
  const modMute = (on) => js(ana, `const r = await window.__bandoNet.request('voice:mute', { guildId: ${JSON.stringify(g.id)}, userId: ${JSON.stringify(betoId)}, on: ${on} }); return r || {}`);

  // ---------- Caso A: ensurdecido quando o moderador libera ----------
  console.log('-- caso A: mod silencia, Beto ensurdece, mod libera, Beto volta a ouvir');
  const rA = await modMute(true);
  ok(rA.ok !== false, 'A: servidor aceitou voice:mute on', JSON.stringify(rA));
  let s = await waitFor(beto, until('x.serverMuted && x.muted && x.btnMute'), 5000);
  ok(s?.ok && s.modForced && s.track === false && s.btnMute, 'A: Beto silenciado pelo moderador (serverMuted, muted, modForcedMute)', brief(s));
  const hm = await energy(ana, 3000);
  ok(hm.en < h0.en / 20, 'A: Ana não recebe energia do Beto silenciado', JSON.stringify(hm));
  await js(beto, click('[data-deaf]'));
  s = await waitFor(beto, until('x.deafened && x.btnDeaf'), 3000);
  ok(s?.ok && s.muted && s.modForced, 'A: Beto ensurdecido pelo botão, flag do moderador mantida', brief(s));
  await modMute(false);
  s = await waitFor(beto, until('!x.serverMuted'), 5000);
  await wait(400);
  s = await js(beto, BETO);
  ok(!s.serverMuted && s.deafened && s.muted && s.modForced && s.track === false, 'A: liberação chega com ele surdo: continua surdo, flag guardada pro undeafen', brief(s));
  const callsA = s.unmuteCalls;
  await js(beto, click('[data-deaf]'));
  s = await waitFor(beto, until('!x.deafened && !x.muted && !x.btnMute && !x.btnDeaf'), 3000);
  ok(s?.ok && s.track === true && !s.modForced && !s.btnMute && !s.btnDeaf, 'A: ao voltar a ouvir, Beto volta a falar (mic aberto)', brief(s));
  ok(s && s.unmuteCalls === callsA + 1, 'A: foi o toggleDeafen -> releaseModMute que abriu o mic (setMuted(false) 1x)', `antes=${callsA} depois=${s?.unmuteCalls}`);
  await wait(1000);
  const hA = await energy(ana, 3000);
  ok(hA.kb > 5 && hA.en > h0.en / 4, 'A: Ana volta a receber o áudio do Beto', JSON.stringify(hA));

  // ---------- Caso A com o comportamento antigo simulado ----------
  // The old releaseModMute cleared S.modForcedMute while deafened without opening the mic.
  // Reproduce that state by clearing the flag right after the lift; the undeafen then has nothing
  // to release and Beto stays mute. Proves the checks above catch the old bug.
  console.log('-- caso A (antigo simulado): flag apagada na liberação enquanto surdo');
  await modMute(true);
  s = await waitFor(beto, until('x.serverMuted && x.muted && x.modForced'), 5000);
  await js(beto, click('[data-deaf]'));
  await waitFor(beto, until('x.deafened'), 3000);
  await modMute(false);
  await waitFor(beto, until('!x.serverMuted'), 5000);
  await js(beto, `window.__bando.S.modForcedMute = false; return 1`); // what the old code did here
  await js(beto, click('[data-deaf]'));
  await wait(500);
  s = await js(beto, BETO);
  ok(!s.deafened && s.muted && s.track === false, 'A antigo: Beto ficaria mudo depois de voltar a ouvir (o teste pega o bug)', brief(s));
  // Back to normal for the next case: Beto opens his own mic.
  await js(beto, click('[data-mute]'));
  s = await waitFor(beto, until('!x.muted && x.track === true'), 3000);
  ok(s?.ok, 'A antigo: Beto desmuta na mão pra seguir', brief(s));

  // ---------- Caso B (controle): sem ensurdecer ----------
  console.log('-- caso B: mod silencia e libera, sem ensurdecer');
  await modMute(true);
  s = await waitFor(beto, until('x.serverMuted && x.muted && x.modForced'), 5000);
  ok(s?.ok && s.track === false, 'B: silenciado pelo moderador', brief(s));
  // While silenced, his own mute button refuses to open the mic.
  await js(beto, click('[data-mute]'));
  await wait(400);
  s = await js(beto, BETO);
  ok(s.muted && s.track === false, 'B: botão de mute não fura o silêncio do moderador', brief(s));
  const callsB = s.unmuteCalls;
  await modMute(false);
  s = await waitFor(beto, until('!x.serverMuted && !x.muted'), 5000);
  ok(s?.ok && s.track === true && !s.modForced && !s.deafened, 'B: liberado, mic volta a abrir', brief(s));
  ok(s && s.unmuteCalls === callsB + 1, 'B: aberto pelo releaseModMute (setMuted(false) 1x)', `antes=${callsB} depois=${s?.unmuteCalls}`);

  // ---------- Caso C: já estava mutado por conta própria ----------
  console.log('-- caso C: Beto se muta antes, mod silencia e libera');
  await js(beto, click('[data-mute]'));
  s = await waitFor(beto, until('x.muted && x.track === false && x.btnMute'), 3000);
  ok(s?.ok && !s.serverMuted, 'C: Beto se mutou sozinho', brief(s));
  await modMute(true);
  s = await waitFor(beto, until('x.serverMuted'), 5000);
  ok(s?.ok && s.muted && !s.modForced, 'C: silenciado pelo mod, mas modForcedMute não marcado (ele já estava mudo)', brief(s));
  const callsC = s.unmuteCalls;
  await modMute(false);
  s = await waitFor(beto, until('!x.serverMuted'), 5000);
  await wait(500);
  s = await js(beto, BETO);
  ok(!s.serverMuted && s.muted && s.track === false && s.btnMute && s.unmuteCalls === callsC, 'C: depois da liberação continua mutado (a escolha dele)', brief(s) + ` calls=${s.unmuteCalls - callsC}`);
  // And deafen/undeafen afterwards doesn't open it either.
  await js(beto, click('[data-deaf]'));
  await waitFor(beto, until('x.deafened'), 3000);
  await js(beto, click('[data-deaf]'));
  await wait(400);
  s = await js(beto, BETO);
  ok(!s.deafened && s.muted && s.track === false, 'C: ensurdecer e voltar não abre o mic dele', brief(s));

  // ---------- Caso D: mover de sala (plan mover-call.md) ----------
  console.log('-- caso D: Ana (dona) move o Beto pra Sala 2');
  const room2 = await js(ana, `const r = await window.__bandoNet.request('channel:create', { guildId: ${JSON.stringify(g.id)}, name: 'Sala 2', type: 'voice' }); return r.channel?.id || null`);
  ok(!!room2, 'D: Sala 2 criada');
  await wait(800);
  await js(beto, `window.__simToasts = []; const orig = window.__bando.toast || null; return 1`);
  const rD = await js(ana, `const r = await window.__bandoNet.request('voice:move', { guildId: ${JSON.stringify(g.id)}, userId: ${JSON.stringify(betoId)}, roomId: ${JSON.stringify(room2)}, fromRoomId: ${JSON.stringify(room)} }); return r || {}`);
  ok(rD.ok === true, 'D: servidor respondeu ok depois do app do Beto confirmar', JSON.stringify(rD));
  const inRoom2 = await js(beto, `return window.__bando.engine.roomId`);
  ok(inRoom2 === room2, 'D: o app do Beto trocou de sala sozinho', String(inRoom2));
  const anaSees = await js(ana, `return (window.__bando.S.voice[${JSON.stringify(room2)}] || []).some((p) => p.userId === ${JSON.stringify(betoId)})`);
  ok(anaSees, 'D: a Ana vê o Beto na Sala 2');
  const toastTxt = await js(beto, `return [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')`);
  ok(/te moveu pra Sala 2/.test(toastTxt), 'D: o Beto viu "Ana te moveu pra Sala 2"', toastTxt.slice(0, 120));
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 170000);
app.whenReady().then(main).then(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); clearTimeout(hardStop); stopServer(); app.exit(1); });
