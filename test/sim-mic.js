// "Mic volta sozinho": three friends in a call, Beto's USB mic dies mid-call (its device track
// ends). The engine must notice (rawTrack 'ended' -> #devicesSoon -> #onDevicesChanged -> setInput),
// open a new mic, put it on every link's 'mic' sender and keep Beto's mute state as it was.
// Round 1: Beto unmuted -> new mic, friends hear him again. Round 2: Beto muted himself -> new mic,
// still muted, friends get no audio energy from him.
// Owns a local "wrangler dev" on :8801 (inspector :9301). Windows and macOS.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-mic.js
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

const PORT = +process.env.SIM_PORT || 8801, INSPECTOR = process.env.SIM_PORT ? PORT + 500 : 9301;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-mic-' + Date.now().toString(36));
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
  const ses = session.fromPartition('simmic-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// What one window receives from Beto: audio bytes and decoded audio energy, on Beto's link.
const FROM_BETO = `const e = window.__bando.engine; let inB = 0, en = 0, links = 0, conn = '';
  for (const p of e.peers.values()) { if (window.__bando.S.users.get(p.userId)?.name !== 'Beto') continue; links++; conn = p.pc.connectionState;
    (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') { inB += s.bytesReceived || 0; en += s.totalAudioEnergy || 0; } }); }
  return { links, conn, inB, en };`;
// Beto's side: his mic, its raw device track, mute state and what each link's 'mic' sender carries.
const BETO = `const e = window.__bando.engine; const t = e.mic?.getAudioTracks()[0];
  const senders = [...e.peers.values()].map((p) => { const s = p.pc.getSenders().find((x) => p.senderStreams.get(x) === 'mic');
    return { to: window.__bando.S.users.get(p.userId)?.name, has: !!s, isMic: !!s && s.track === t, live: s?.track?.readyState, enabled: s?.track?.enabled }; });
  return { micId: e.mic?.id, raw: e.mic?.rawTrack?.readyState, rawId: e.mic?.rawTrack?.id, muted: e.muted, enabled: t?.enabled, setInputCalls: window.__simSetInput || 0, senders };`;

// Bytes and energy Ana and Caio got from Beto during ms.
async function fromBeto(listeners, ms) {
  const b = await Promise.all(listeners.map((w) => js(w, FROM_BETO)));
  await wait(ms);
  const a = await Promise.all(listeners.map((w) => js(w, FROM_BETO)));
  return a.map((x, i) => ({ links: x.links, conn: x.conn, kb: Math.round((x.inB - b[i].inB) / 1024 * 10) / 10, en: +(x.en - b[i].en).toFixed(5) }));
}
async function waitFor(w, code, ms) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await js(w, code); if (last && last.ok) return last; await wait(250); }
  return last;
}

async function main() {
  stopServer(); // a wrangler left on this port by an aborted run would answer instead of ours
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
  const g = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'mic' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); return 1`);
  const room = g.channels.find((c) => c.type === 'voice').id;
  // No AI denoise: DeepFilterNet3 scrubs the fake device's beep (it isn't speech), and the energy
  // checks below need it. The gate stays on (same as test/e2e.js).
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bando.engine.join(${JSON.stringify(room)}); return 1`); await wait(1500); }
  const [ana, beto, caio] = W;
  const listeners = [ana, caio];
  // Count the engine's setInput calls (instance property shadows the prototype method that
  // #onDevicesChanged calls as this.setInput): proves the swap went through the device path.
  await js(beto, `const e = window.__bando.engine; const orig = e.setInput.bind(e); window.__simSetInput = 0; e.setInput = (...a) => { window.__simSetInput++; return orig(...a); }; return 1`);
  // Links up: everyone connected to Beto.
  for (let i = 0; i < 40; i++) { const s = await Promise.all(listeners.map((w) => js(w, FROM_BETO))); if (s.every((x) => x.links === 1 && x.conn === 'connected')) break; await wait(500); }
  await wait(3000);

  const s0 = await js(beto, BETO);
  ok(s0.raw === 'live' && !s0.muted && s0.senders.length === 2 && s0.senders.every((x) => x.isMic), 'Beto na call com mic vivo e sem mute', JSON.stringify(s0));
  const h0 = await fromBeto(listeners, 4000);
  ['Ana', 'Caio'].forEach((n, i) => ok(h0[i].links === 1 && h0[i].conn === 'connected' && h0[i].kb > 5 && h0[i].en > 0, `antes: ${n} recebe o áudio do Beto`, JSON.stringify(h0[i])));

  // Negative control: our own stop() fires no 'ended', so nothing is noticed. Proves the swap
  // below comes from the 'ended' listener, not from some timer that would fix it anyway.
  console.log('-- controle: track parado sem evento ended');
  await js(beto, `window.__simOld = window.__bando.engine.mic; window.__bando.engine.mic.rawTrack.stop(); return 1`);
  await wait(3000);
  const c1 = await js(beto, BETO);
  ok(c1.micId === s0.micId && c1.raw === 'ended' && c1.setInputCalls === 0, 'controle: sem ended nada troca (o teste pegaria a falta do listener)', JSON.stringify({ same: c1.micId === s0.micId, raw: c1.raw, calls: c1.setInputCalls }));
  const hc = await fromBeto(listeners, 3000);
  ok(hc.every((x) => x.en < h0[0].en / 20), 'controle: mic morto não manda energia', JSON.stringify(hc));

  for (const round of [1, 2]) {
    const wantMuted = round === 2;
    console.log(`-- rodada ${round}: mic USB do Beto morre (${wantMuted ? 'Beto mutado' : 'Beto sem mute'})`);
    if (round === 2) {
      await js(beto, `window.__bando.engine.setMuted(true); return 1`);
      await wait(1500);
    }
    const b = await js(beto, BETO);
    const callsBefore = b.setInputCalls;
    const t0 = Date.now();
    // Round 1 the raw track was already stopped by the control; dispatching 'ended' is what the
    // OS does when the USB mic goes away.
    await js(beto, `const t = window.__bando.engine.mic.rawTrack; window.__simOld = window.__bando.engine.mic; t.stop(); t.dispatchEvent(new Event('ended')); return 1`);
    const r = await waitFor(beto, `const x = await (async () => { ${BETO} })(); x.ok = x.micId && x.micId !== ${JSON.stringify(b.micId)} && x.raw === 'live' && x.senders.every((s) => s.isMic); return x;`, 5000);
    const dt = Date.now() - t0;
    ok(r && r.ok, `rodada ${round}: mic novo e vivo em ${dt} ms (<5 s)`, JSON.stringify({ newMic: r?.micId !== b.micId, raw: r?.raw, rawChanged: r?.rawId !== b.rawId }));
    ok(r && r.setInputCalls === callsBefore + 1, `rodada ${round}: setInput chamado 1x pelo caminho de device`, `antes=${callsBefore} depois=${r?.setInputCalls}`);
    ok(r && r.muted === wantMuted && r.enabled === !wantMuted, `rodada ${round}: mute preservado (${wantMuted ? 'mutado' : 'sem mute'})`, JSON.stringify({ muted: r?.muted, enabled: r?.enabled }));
    ok(r && r.senders.length === 2 && r.senders.every((s) => s.has && s.isMic && s.live === 'live'), `rodada ${round}: sender 'mic' de cada link leva o track novo`, JSON.stringify(r?.senders));
    const oldReleased = await js(beto, `return window.__simOld.getAudioTracks().every((t) => t.readyState === 'ended')`);
    ok(oldReleased, `rodada ${round}: mic antigo liberado`);
    await wait(1500);
    const h = await fromBeto(listeners, 4000);
    ['Ana', 'Caio'].forEach((n, i) => {
      if (!wantMuted) ok(h[i].links === 1 && h[i].conn === 'connected' && h[i].kb > 5 && h[i].en > h0[i].en / 4, `rodada ${round}: ${n} volta a receber o áudio do Beto`, JSON.stringify({ antes: h0[i], depois: h[i] }));
      else ok(h[i].links === 1 && h[i].conn === 'connected' && h[i].en < h0[i].en / 20, `rodada ${round}: ${n} não recebe energia do Beto mutado`, JSON.stringify({ antes: h0[i], depois: h[i] }));
    });
    if (wantMuted) {
      // And unmuting afterwards puts the new mic on the air (the sender isn't stuck on a dead track).
      await js(beto, `window.__bando.engine.setMuted(false); return 1`);
      await wait(1500);
      const h2 = await fromBeto(listeners, 4000);
      ['Ana', 'Caio'].forEach((n, i) => ok(h2[i].kb > 5 && h2[i].en > h0[i].en / 4, `rodada ${round}: depois de desmutar ${n} ouve o mic novo`, JSON.stringify(h2[i])));
    }
  }
  // 0.2.42 voice gate: with RNNoise on ("IA", the default) the mic chain uses the voice-keyed gate.
  // (The fake device's beep is a pure tone RNNoise may take for a voice, so it can't judge the gate;
  // test/vadgate-electron.js does, with real speech + keyboard. Here: wired, and the audio still flows.)
  await js(beto, `const e = window.__bando.engine; e.settings.noise = 'ai'; e.settings.gate = true; await e.reloadMic(); return 1`);
  await wait(2500);
  const vg = await js(beto, `const e = window.__bando.engine; return { vad: !!e.vadGate, node: e.gateNode?.constructor?.name, ai: e.denoiserKind }`);
  ok(vg.vad && vg.node === 'AudioWorkletNode' && vg.ai === 'rnnoise', 'modo IA: o corte por voz (bando-vad-gate) está na cadeia do mic', JSON.stringify(vg));
  const hv = await fromBeto(listeners, 4000);
  ['Ana', 'Caio'].forEach((n, i) => ok(hv[i].links === 1 && hv[i].conn === 'connected' && hv[i].kb > 5, `modo IA: o áudio do Beto continua chegando pra ${n} (cadeia nova não emudece)`, JSON.stringify(hv[i])));
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 170000);
app.whenReady().then(main).then(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); clearTimeout(hardStop); stopServer(); app.exit(1); });
