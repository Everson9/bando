// "Live em rede ruim desce abaixo de 1 Mbps" (fix a2: the global field trial
// WebRTC-Video-MinVideoBitrate br:1000kbps is gone from app/main.js). Ana goes live at the default
// (automatic) quality, Beto watches directly. Ana's uplink is "bad": before she joins the call,
// RTCPeerConnection.prototype.setRemoteDescription is wrapped so every m=video section of every
// remote description carries b=AS:600 / b=TIAS:600000, capping her send-side estimate at 600 kbps.
// Over ~50 s we read Ana's outbound-rtp for the screen track every second (bytesSent delta, fps,
// qualityLimitationReason, frameWidth, targetBitrate) and Beto's framesDecoded.
// Expect: median send bitrate of the last 15 s < 850 kbps, Beto keeps decoding, and the auto ladder
// (engine.liveRung, 'livequality' events) steps down on the 'net' limitation.
// Modes (env): OLDFLOOR=1 adds the old global field trial in this test's main process (control: does
// the old floor keep the live above the cap?). NOCAP=1 skips the b=AS munge (control: the moving
// content really wants more than 1 Mbps, so the low reading is not just a cheap screen). Measured
// 2026-10-07: normal 597 kbps median, 13 fps, ladder 720p30 -> 540p30 at ~22 s; OLDFLOOR 1015 kbps
// (the old floor holds the encoder at ~1 Mbps on a 600 kbps link); NOCAP 1839 kbps. The shared screen
// is a simulated canvas (see HEAVY); the ladder also steps down in NOCAP (random blocks want more
// than any rung), so the step alone is not proof of the cap, the bitrate is.
// No keyboard input. Owns a local "wrangler dev" on :8801 (inspector :9301).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-live-rede.js
const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen, screensFirst, secondDisplay } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync, execSync } = require('child_process');
const OLDFLOOR = !!process.env.OLDFLOOR, NOCAP = !!process.env.NOCAP;
// The product's own Chromium flags (app/switches.js, the same apply() app/main.js calls), so what is
// measured is the app's encoder setup; then only the test's fake-device/mute switches on top.
require('../app/switches').apply(app);
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('mute-audio');
// Only in the control run: the floor app/main.js used to set for the whole app, on top of the product flags.
if (OLDFLOOR) app.commandLine.appendSwitch('force-fieldtrials', 'WebRTC-Video-MinVideoBitrate/Enabled,br:1000kbps/');
// Guard: the global min-bitrate trial must not come back into the product's startup.
const FLOOR_RE = /force-fieldtrials[^\n]*MinVideoBitrate/;
const floorIn = ['main.js', 'switches.js'].filter((f) => FLOOR_RE.test(fs.readFileSync(path.join(__dirname, '..', 'app', f), 'utf8')));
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
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-live-rede-' + Date.now().toString(36));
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
  const ses = session.fromPartition('simrede-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: ['screen'] }); cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) }); });
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
// What Ana "shares": --use-fake-device-for-media-stream also fakes screen capture with a cheap
// green test card (~650 kbps whatever the cap, measured), which would make the bitrate check vacuous.
// So in Ana's renderer getDisplayMedia returns a 1280x720 30 fps canvas of random colour blocks
// redrawn every frame: big low-frequency changes that survive any quantizer, so the encoder always
// wants far more than 1 Mbps (checked by the NOCAP run). Nothing is drawn on the owner's screens.
const HEAVY = `const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const x = c.getContext("2d");
  window.__heavyT = setInterval(() => { for (let i = 0; i < 80; i++) for (let j = 0; j < 45; j++) { x.fillStyle = "hsl(" + (Math.random() * 360 | 0) + ",90%," + (Math.random() * 80 + 10 | 0) + "%)"; x.fillRect(i * 16, j * 16, 16, 16); } }, 33);
  window.__gdm = 0;
  navigator.mediaDevices.getDisplayMedia = async () => { window.__gdm++; return c.captureStream(30); };
  return 1`;
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

// Ana, before joining: cap every remote m=video section at 600 kbps (b=AS + b=TIAS after c=).
const CAP = `window.__capCalls = 0; window.__capSections = 0;
  const orig = RTCPeerConnection.prototype.setRemoteDescription;
  RTCPeerConnection.prototype.setRemoteDescription = function (desc, ...rest) {
    if (desc && desc.sdp) {
      window.__capCalls++;
      const NL = String.fromCharCode(13, 10);
      const parts = desc.sdp.split(NL + 'm=');
      const out = parts.map((sec, i) => {
        if (i === 0 || !sec.startsWith('video')) return sec;
        const lines = sec.split(NL).filter((l) => !l.startsWith('b='));
        const at = lines.findIndex((l) => l.startsWith('c='));
        if (at < 0) return sec;
        lines.splice(at + 1, 0, 'b=AS:600', 'b=TIAS:600000');
        window.__capSections++;
        return lines.join(NL);
      });
      desc = { type: desc.type, sdp: out.join(NL + 'm=') };
    }
    return orig.call(this, desc, ...rest);
  };
  return 1`;
// Ana: rung changes and livequality events.
const SPY = `const e = window.__bando.engine; window.__lq = []; window.__rungs = [];
  e.addEventListener('livequality', (ev) => window.__lq.push({ ...ev.detail, t: Date.now() }));
  window.__rungT = setInterval(() => { const r = e.liveRung; const l = window.__rungs; if (!l.length || l[l.length - 1].r !== r) l.push({ r, t: Date.now() }); }, 250);
  return 1`;
// Ana's screen outbound-rtp (towards Beto) + Beto's inbound video decode counters.
const OUT = `const e = window.__bando.engine; const vt = e.screen?.getVideoTracks()[0]; let o = null;
  for (const p of e.peers.values()) for (const s of p.pc.getSenders()) if (vt && s.track === vt) {
    const st = await s.getStats(); let codec = {}; st.forEach((r) => { if (r.type === 'codec') codec[r.id] = r.mimeType; });
    st.forEach((r) => { if (r.type === 'outbound-rtp' && r.kind === 'video') o = { bytes: r.bytesSent, fps: r.framesPerSecond || 0, lim: r.qualityLimitationReason, w: r.frameWidth || 0, h: r.frameHeight || 0, tgt: r.targetBitrate || 0, enc: r.framesEncoded || 0, impl: r.encoderImplementation, codec: codec[r.codecId], maxBr: s.getParameters().encodings?.[0]?.maxBitrate }; });
    const rd = p.pc.remoteDescription?.sdp || ''; o && (o.remoteCapped = rd.split("m=video").slice(1).map((x) => /b=(AS:600|TIAS:600000)/.test(x)), o.remoteB = (rd.match(/b=[A-Z]+:[0-9]+/g) || []).join(","));
  }
  return { o, rung: e.liveRung, auto: e.liveAuto, top: e.liveTop, codecName: e.screenCodec, t: Date.now() };`;
const IN = `const e = window.__bando.engine; let f = 0, b = 0;
  for (const p of e.peers.values()) (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') { f += s.framesDecoded || 0; b += s.bytesReceived || 0; } });
  return { f, b, watching: [...window.__bando.S.watching].length, via: [...window.__bando.S.watchVia.values()][0] };`;
async function until(w, code, test, ms) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await js(w, code); if (test(v)) return v; await wait(500); }
  return v;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

async function main() {
  ok(!floorIn.length, 'app/main.js e app/switches.js sem o field trial global WebRTC-Video-MinVideoBitrate', floorIn.join(', '));
  console.log(`modo: ${OLDFLOOR ? 'OLDFLOOR (piso antigo de 1 Mbps ligado)' : 'normal (sem piso global)'}${NOCAP ? ' + NOCAP (rede sem limite)' : ' + rede limitada a 600 kbps'}`);
  stopServer();
  await startServer();
  log('servidor de pé; segundo monitor: ' + (secondDisplay() ? 'sim' : 'não'));
  const sfx = Date.now().toString(36).slice(-5);
  const names = ['Ana', 'Beto'];
  const W = [mk('Ana', 0), mk('Beto', 460)];
  const [A, B] = W;
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  for (let i = 0; i < 2; i++) {
    await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(4000);
  const g = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'rede' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  await js(B, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  for (const w of W) await js(w, `window.__bando.S.users = new Map([...window.__bando.S.users]); return 1`);
  const room = g.channels.find((c) => c.type === 'voice').id;
  await js(A, HEAVY);
  if (!NOCAP) await js(A, CAP); // before joining: every link Ana makes is capped
  for (const w of W) await js(w, `window.__bando.engine.settings.noise = 'off'; window.__bandoGo(${JSON.stringify(g.id)}); return 1`);
  for (const w of W) { await js(w, `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`); await wait(2000); }
  const conn = await until(A, `return [...window.__bando.engine.peers.values()].filter((p) => p.pc.connectionState === 'connected').length`, (n) => n === 1, 30000);
  ok(conn === 1, 'Ana e Beto na call', 'links conectados da Ana: ' + conn);

  await js(A, `document.querySelector('[data-screen]').click(); return 1`);
  await wait(1500);
  const q = await js(A, `return document.querySelector('[data-q].on')?.dataset.q || null`);
  await js(A, `document.querySelector('[data-go]').click(); return 1`);
  const live = await until(A, `return !!window.__bando.engine.screen`, (v) => v, 15000);
  await js(A, SPY);
  const gdm = await js(A, 'return window.__gdm');
  ok(live && q === 'auto' && gdm >= 1, 'Ana ao vivo na qualidade automática (tela simulada pesada)', `escolha no seletor: ${q}, getDisplayMedia simulado: ${gdm}`);
  await wait(2000);
  await js(B, `document.querySelector('[data-act="watch"]').click(); return 1`);
  log('Beto clicou em assistir');
  const first = await until(A, OUT, (v) => v.o && v.o.bytes > 0, 20000);
  ok(!!first.o, 'envio da tela da Ana pro Beto existe', JSON.stringify({ codec: first.codecName, auto: first.auto, top: first.top, rung: first.rung }));
  if (!NOCAP) {
    const capCalls = await js(A, `return { calls: window.__capCalls, sections: window.__capSections }`);
    ok(capCalls.sections > 0 && first.o?.remoteCapped?.some(Boolean), 'rede ruim simulada: descrição remota da Ana com b=AS:600 no vídeo', JSON.stringify({ ...capCalls, remoteCapped: first.o?.remoteCapped, b: first.o?.remoteB }));
  }

  // ~50 s of one sample per second.
  const samples = [];
  let prev = first, prevIn = await js(B, IN);
  const inStart = prevIn;
  const inMarks = [];
  for (let i = 0; i < 50; i++) {
    await wait(1000);
    const cur = await js(A, OUT);
    const inn = await js(B, IN);
    if (cur.o && prev.o) {
      const dt = (cur.t - prev.t) / 1000;
      const kbps = Math.max(0, ((cur.o.bytes - prev.o.bytes) * 8) / 1000 / dt);
      samples.push({ s: i + 1, kbps: Math.round(kbps), fps: Math.round(cur.o.fps), lim: cur.o.lim, w: cur.o.w, tgt: Math.round(cur.o.tgt / 1000), rung: cur.rung, dec: inn.f - prevIn.f });
    }
    inMarks.push(inn.f);
    prev = cur; prevIn = inn;
    if ((i + 1) % 5 === 0) { const s = samples[samples.length - 1]; if (s) log(`t+${s.s}s ${s.kbps} kbps alvo ${s.tgt} · ${s.fps} fps · ${s.w}px · lim ${s.lim} · degrau ${s.rung} · Beto +${s.dec} quadros/s`); }
  }
  if (process.env.SHOT) { const img = await B.webContents.capturePage(); fs.writeFileSync(process.env.SHOT, img.toPNG()); const src = (await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 640, height: 360 } })).map((x) => x.name + "|" + x.display_id); console.log("SHOT", pending, JSON.stringify(src)); }
  const last15 = samples.slice(-15);
  const med = median(last15.map((s) => s.kbps));
  const medAll = median(samples.slice(5).map((s) => s.kbps));
  const peak = Math.max(...samples.map((s) => s.kbps));
  const lims = last15.reduce((m, s) => ((m[s.lim] = (m[s.lim] || 0) + 1), m), {});
  const fpsMed = median(last15.map((s) => s.fps));
  const wLast = last15[last15.length - 1]?.w;
  console.log('RESULTADO ' + JSON.stringify({ mode: OLDFLOOR ? 'OLDFLOOR' : 'normal', cap: !NOCAP, codec: first.codecName, impl: prev.o?.impl, medLast15: med, medAll, peak, fpsMed, wFirst: samples[0]?.w, wLast, lims, maxBitrate: prev.o?.maxBr }));

  if (NOCAP) {
    ok(med > 1000, 'controle NOCAP: sem limite de rede, o conteúdo em movimento passa de 1 Mbps', `mediana ${med} kbps`);
  } else {
    ok(med < 850, 'rede a 600 kbps: envio da tela desce abaixo de 1 Mbps (mediana dos últimos 15 s < 850)', `mediana ${med} kbps, pico ${peak}`);
  }
  const decLast = inMarks[inMarks.length - 1] - inMarks[inMarks.length - 16];
  const end = await js(B, IN);
  ok(end.f - inStart.f > 100 && decLast > 30 && end.via === 'p2p', 'Beto segue decodificando a live direto (quadros subindo)', `${inStart.f}→${end.f}, últimos 15 s +${decLast}, via ${end.via}`);
  const lq = await js(A, `clearInterval(window.__rungT); return { lq: window.__lq.map((x) => ({ state: x.state, rung: x.rung, dt: x.t })), rungs: window.__rungs, top: window.__bando.engine.liveTop, now: Date.now() }`);
  const rungs = lq.rungs.map((r) => r.r);
  const stepped = rungs.length > 1 && Math.max(...rungs) > lq.top;
  console.log('ESCADA ' + JSON.stringify({ top: lq.top, rungs: lq.rungs.map((r) => ({ r: r.r, s: Math.round((r.t - lq.rungs[0].t) / 1000) })), eventos: lq.lq.map((x) => `${x.state}/${x.rung}@${Math.round((x.dt - lq.rungs[0].t) / 1000)}s`) }));
  if (NOCAP) console.log('INFO escada sem limite de rede: ' + (stepped ? 'desceu' : 'não desceu'));
  else ok(stepped && lq.lq.some((x) => x.state === 'net'), 'qualidade automática desceu de degrau por falta de banda (net)', `degraus ${JSON.stringify(rungs)}, topo ${lq.top}`);
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 150000);
app.whenReady().then(main).catch((e) => ok(false, 'roteiro', String(e).slice(0, 300))).finally(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
});
