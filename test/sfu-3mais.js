// Calls with 3+ people go through the SFU (plan .specs/planos/sfu-3mais.md, step 2).
// Real server (only it has SFU keys) and ONLY the fixed test accounts zzsfu_ana/beto/caio, which the
// server lets use the SFU (SFU_TESTERS). Friends' calls are never touched. No keyboard input, windows
// on the 2nd monitor without focus, audio muted. Creates a throwaway bando and deletes it at the end.
// Run (alone): env -u ELECTRON_RUN_AS_NODE npx electron test/sfu-3mais.js
// Env: SKIP=cam,live,fault,push,livesw skips steps; HARD=seconds (hard stop, default 400).
const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen, screensFirst } = require('./_quiet');
const path = require('path');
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
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});
ipcMain.handle('screen:sources', async () => screensFirst(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 160, height: 90 } })).map((s) => ({ id: s.id, name: s.name, kind: 'screen', thumb: s.thumbnail.toDataURL(), icon: null })));
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const SKIP = new Set((process.env.SKIP || '').split(',').filter(Boolean));
const HARD = +(process.env.HARD || 400);
const T0 = Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t = () => `${((Date.now() - T0) / 1000).toFixed(0)}s`;
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const log = (...a) => console.log(`[${t()}]`, ...a);

function mk(name, x) {
  const ses = session.fromPartition('sfu3-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: ['screen'] }); cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) }); });
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 760, height: 560, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= 2 && /sfu|SFU|rebuild|signal/.test(msg)) console.log(`  [${name}]`, msg.slice(0, 300)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);

// What a window hears from each friend: path (sfu/p2p), cumulative energy and packets on it.
const PATHS = `const e = window.__bando.engine, S = window.__bando.S; const out = {};
  for (const a of e.audioPaths()) { const name = S.users.get(a.userId)?.name || a.userId; let en = 0, pk = 0;
    if (a.pc && a.track) (await a.pc.getStats(a.track).catch(() => new Map())).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') { en += s.totalAudioEnergy || 0; pk += s.packetsReceived || 0; } });
    out[name] = { via: a.via, en, pk }; }
  return out;`;
// The mic as it goes up to the SFU: payload kbps over 5 s (fake mic = constant beep, so always
// "talking"), the opus fmtp of its m-section in Cloudflare's answer, and the sender's maxBitrate.
// Measured 2026-10-07 on the beep: 64 kbps target -> ~48 kbps payload (Opus VBR spends less on a
// pure tone); before (no fmtp bitrate, maxBitrate 96k) -> ~70 kbps, FEC already in Cloudflare's answer.
const MIC_UP = `const e = window.__bando.engine; const m = e.sfuMine?.mic; if (!m) return null;
  let target = null;
  const get = async () => { let b = 0; (await m.sender.getStats()).forEach((x) => { if (x.type === 'outbound-rtp') { b = x.bytesSent; target = x.targetBitrate ?? null; } }); return b; };
  const b0 = await get(); await new Promise((r) => setTimeout(r, 5000)); const b1 = await get();
  const secs = (e.sfuPub?.pc?.remoteDescription?.sdp || '').split('\\r\\nm=');
  const fm = (s) => (s?.match(/a=fmtp:\\d+ (.*)/) || [])[1] || null;
  const live = secs.filter((s) => s.startsWith('audio') && !s.includes('a=mid:' + m.mid + '\\r\\n')).map(fm);
  return { kbps: Math.round((b1 - b0) * 8 / 5000), target, fmtp: fm(secs.find((s) => s.includes('a=mid:' + m.mid + '\\r\\n'))), otherAudio: live, maxBitrate: m.sender.getParameters().encodings?.[0]?.maxBitrate };`;
const micUpOk = (r) => !!r && r.kbps >= 25 && r.kbps <= 72 && r.maxBitrate === 64000 && (r.target == null || r.target <= 64000) && /maxaveragebitrate=64000/.test(r.fmtp || '') && /useinbandfec=1/.test(r.fmtp || '') && r.otherAudio.every((f) => !/maxaveragebitrate=64000/.test(f || ''));
const STATE = `const e = window.__bando.engine; return { mode: e.mode, phase: e.sfuPhase, peers: e.peers.size, mine: !!e.sfuMine, mic: !!e.sfuMine?.mic, sfuPeers: e.sfuPeers.size, cap: e.sfuCap, failed: !!e.sfuFailed, codec: e.screenCodec || null, scr: !!e.sfuMine?.scr, live: !!e.screen };`;
let W = [], NAMES = ['Ana', 'Beto', 'Caio'];

// Every listener hears every other one through `via` (energy grows; packets as backup).
async function hearAll(who, via, label, ms = 3000) {
  const a = await Promise.all(who.map((i) => js(W[i], PATHS)));
  await wait(ms);
  const b = await Promise.all(who.map((i) => js(W[i], PATHS)));
  const rows = [], bad = [];
  let good = true;
  who.forEach((i, k) => {
    for (const j of who) {
      if (j === i) continue;
      const n = NAMES[j], x = a[k][n], y = b[k][n];
      const dEn = y && x && y.via === x.via ? +(y.en - x.en).toFixed(4) : 0, dPk = y && x && y.via === x.via ? y.pk - x.pk : 0;
      const pass = !!y && y.via === via && dEn > 0 && dPk > 0;
      if (!pass) { good = false; bad.push([i, n]); }
      rows.push(`${NAMES[i][0]}<-${n[0]} ${y?.via || '-'} en+${dEn} pk+${dPk}`);
    }
  });
  // On a failure, what the listener's engine holds for that friend (to tell a real bug from timing).
  ok(good, label, rows.join(' | '));
  for (const [i, n] of bad) log(`  ${NAMES[i]}<-${n}:`, JSON.stringify(await js(W[i], `${DIAG}(${JSON.stringify(n)})`)));
  return good;
}
const DIAG = `return ((name) => { const e = window.__bando.engine, S = window.__bando.S; const uid = [...S.users.values()].find((u) => u.name === name)?.id;
  const sp = e.sfuPeers.get(uid), p = [...e.peers.values()].find((x) => x.userId === uid); const r = e.room.find((x) => x.userId === uid)?.rtc;
  return { mode: e.mode, phase: e.sfuPhase, sfuPc: e.sfu?.pc?.connectionState, rtc: r && { s: (r.s || '').slice(0, 6), mic: r.mic, cap: r.cap, hear: r.hear },
    sp: sp && { active: sp.active, s: (sp.session || '').slice(0, 6), mic: sp.mic && { rs: sp.mic.track.readyState, pk: sp.mic.pk, age: Date.now() - sp.mic.growAt }, pulling: [...sp.pulling], fails: sp.pullFails },
    link: p && { pc: p.pc.connectionState, meter: !!p.meterStream, retiring: !!p.retiring } }; })`;
async function waitAll(who, code, ms, label) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await Promise.all(who.map((i) => js(W[i], code)));
    if (last.every(Boolean)) return true;
    await wait(500);
  }
  if (label) ok(false, label, JSON.stringify(last));
  return false;
}
const states = async (who) => Object.fromEntries(await Promise.all(who.map(async (i) => [NAMES[i], await js(W[i], STATE)])));
// Samples, inside the listener's window, the packets of `from`'s voice every 250 ms on whichever
// path is active. Returns the longest stretch without new packets (the audible gap of a switch).
const GAP_START = (from) => `window.__gapDbg = ${!!process.env.GAPDBG}; window.__gap = []; window.__gapOn = true; (async () => { while (window.__gapOn) { const a = window.__bando.engine.audioPaths().find((x) => window.__bando.S.users.get(x.userId)?.name === ${JSON.stringify(from)}); let pk = 0; if (a?.pc && a.track) (await a.pc.getStats(a.track).catch(() => new Map())).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') pk += s.packetsReceived || 0; }); window.__gap.push({ t: Date.now(), via: a?.via || null, pk, id: a?.track?.id.slice(0, 4) }); await new Promise((r) => setTimeout(r, 250)); } })(); return 1`;
const GAP_STOP = `window.__gapOn = false; const g = window.__gap || []; let last = g[0]?.t || 0, worst = 0, switches = 0; for (let i = 1; i < g.length; i++) { if (g[i].via !== g[i - 1].via) { switches++; continue; } if (g[i].pk > g[i - 1].pk) { worst = Math.max(worst, g[i].t - last); last = g[i].t; } } worst = Math.max(worst, (g[g.length - 1]?.t || 0) - last); return { worst, switches, n: g.length, vias: [...new Set(g.map((x) => x.via))], dbg: window.__gapDbg ? g.map((x, i) => (x.t - g[0].t) + (x.via || '-')[0] + (i ? x.pk - g[i - 1].pk : 0) + (x.id || '')).join(' ') : undefined }`;
const TOASTS = `return (window.__toasts || []).slice()`;
// What is AUDIBLE per friend, past the packet counters: the active path's element plays (volume > 0,
// not muted unless deafened) and the standby one (the other path) is silent. Catches double audio.
const AUDIBLE = `const e = window.__bando.engine, S = window.__bando.S; const out = {};
  for (const a of e.audioPaths()) { const name = S.users.get(a.userId)?.name || a.userId;
    const sp = e.sfuPeers.get(a.userId), link = [...e.peers.values()].find((p) => p.userId === a.userId);
    const sfuEl = sp?.mic?.el ? { v: sp.mic.el.volume, m: sp.mic.el.muted } : null;
    const linkEls = link ? [...link.audioEls.entries()].filter(([id]) => !e.screenIds.has(id)).map(([, el]) => ({ v: el.volume, m: el.muted })) : [];
    out[name] = { via: a.via, sfuEl, linkEls }; }
  return out;`;
async function audible(who, label, deaf = false) {
  const r = await Promise.all(who.map((i) => js(W[i], AUDIBLE)));
  let good = true;
  const rows = [];
  who.forEach((i, k) => {
    for (const j of who) {
      if (j === i) continue;
      const x = r[k][NAMES[j]];
      if (!x) { good = false; rows.push(`${NAMES[i][0]}<-${NAMES[j][0]} ?`); continue; }
      const act = x.via === 'sfu' ? (x.sfuEl ? [x.sfuEl] : []) : x.linkEls;
      const standby = x.via === 'sfu' ? x.linkEls : (x.sfuEl ? [x.sfuEl] : []);
      const pass = deaf ? [...act, ...standby].every((el) => el.m) && act.length > 0
        : act.length > 0 && act.every((el) => el.v > 0 && !el.m) && standby.every((el) => el.v === 0 || el.m);
      if (!pass) good = false;
      rows.push(`${NAMES[i][0]}<-${NAMES[j][0]} ${x.via} ativo ${act.map((el) => el.v + (el.m ? 'm' : '')).join('/') || '-'} reserva ${standby.map((el) => el.v + (el.m ? 'm' : '')).join('/') || '-'}`);
    }
  });
  ok(good, label, rows.join(' | '));
}

// A hang or an aborted start is a failure, never a silent pass: both count, and exit 1.
const hard = setTimeout(() => { ok(false, `tempo esgotado (${HARD}s)`); finish(); }, HARD * 1000);
let guild = null, finishing = false;
async function finish() {
  if (finishing) return;
  finishing = true;
  clearTimeout(hard);
  // Cleanup itself can hang (a window that stopped answering): give it 30 s, then fail out.
  setTimeout(() => { console.log('FAIL limpeza travou'); app.exit(1); }, 30000);
  // Leave the call and delete the throwaway bando (the owner leaving deletes it).
  for (const w of W) await js(w, 'await window.__bando.engine.leave(); return 1').catch(() => {});
  if (guild) await js(W[0], `return (await window.__bandoNet.request('guild:leave', { guildId: ${JSON.stringify(guild.id)} }))?.ok ?? 'sem resposta'`).then((r) => log('bando de teste apagado:', r)).catch(() => {});
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}

app.whenReady().then(async () => {
  W = [mk('Ana', 0), mk('Beto', 380), mk('Caio', 760)];
  const pw = process.env.SFU_PW || 'senha-teste-1';
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3500);
  for (let i = 0; i < 3; i++) {
    // Fixed test accounts: sign in, register only if that fails (sign-ups are capped per IP).
    const u = 'zzsfu_' + NAMES[i].toLowerCase();
    const r = await js(W[i], `const auth = await window.__bandoE2E.authKey(${JSON.stringify(u)}, ${JSON.stringify(pw)}); let r = await window.__bandoNet.request('auth:login', { username: ${JSON.stringify(u)}, auth }); if (!r.ok) r = await window.__bandoNet.request('auth:register', { username: ${JSON.stringify(u)}, auth, name: ${JSON.stringify(NAMES[i])}, terms: true }); if (r.ok) { localStorage.setItem('bando.token', JSON.stringify(r.token)); localStorage.removeItem('bando.p2pViewers'); location.reload(); } return r.ok || r.error`);
    if (r !== true) throw new Error('entrar ' + u + ': ' + r);
    await wait(3000);
  }
  await wait(1500);
  try {
    guild = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'sfu 3+' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
    for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(guild.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
    const room = guild.channels.find((c) => c.type === 'voice').id;
    const join = (i) => js(W[i], `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(guild.id)}, ${JSON.stringify(room)}); return 1`);
    const leave = (i) => js(W[i], `await window.__bandoLeaveVoice?.() ?? await window.__bando.engine.leave(); return 1`);
    for (const w of W) {
      // Raw fake mic (beep) so energy shows; shorter backoff and no flap limit so one run fits the
      // time box (the production timers are covered by test/sfu-mode-clock.js, with a fake clock).
      // The voice through the SFU itself (calls over 8, older apps): direct voice off here, it has its own
      // test (test/voz-direta.js).
      await js(w, `const e = window.__bando.engine; e.settings.noise = 'off'; e.settings.gate = false; e.settings.vozDireta = false; e.sfuCfg.backoffS = [20, 20]; e.sfuCfg.flapN = 99;
        window.__toasts = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.textContent && window.__toasts.push(n.textContent)))).observe(document.querySelector('#toasts'), { childList: true });
        window.__bandoGo(${JSON.stringify(guild.id)}); return 1`);
    }
    if (process.env.GAPDBG) await js(W[1], 'window.__sfuDebug = true; return 1');
    ok(await js(W[0], 'return !!window.__bando.engine.sfuApi'), 'servidor de teste ligado', SERVER);

    // 1. Two people: P2P.
    await join(0); await wait(1500); await join(1);
    await waitAll([0, 1], 'const e = window.__bando.engine; return e.peers.size === 1 && [...e.peers.values()][0].pc.connectionState === "connected"', 15000, 'Ana e Beto conectados');
    await wait(2500);
    const s1 = await states([0, 1]);
    ok(s1.Ana.cap && s1.Beto.cap, 'contas de teste podem usar o servidor de voz', JSON.stringify(s1));
    ok(s1.Ana.mode === 'p2p' && s1.Beto.mode === 'p2p' && !s1.Ana.mine, '2 pessoas: direto (p2p), nada no servidor');
    await hearAll([0, 1], 'p2p', '2 pessoas: os dois se ouvem direto');

    // 2. Caio joins: everyone goes SFU, no gap for Beto hearing Ana.
    await js(W[1], GAP_START('Ana'));
    await join(2);
    const t2 = Date.now();
    const to3 = await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0 && !!e.sfuMine?.mic', 20000, '3 pessoas: todos no servidor de voz');
    if (to3) log(`troca pra sfu completa em ${((Date.now() - t2) / 1000).toFixed(1)}s`);
    await wait(1000);
    const g2 = await js(W[1], GAP_STOP);
    ok(g2.worst < 750 && g2.vias.includes('sfu'), 'troca p2p->sfu sem buraco no som (Beto ouvindo Ana)', JSON.stringify(g2));
    await hearAll([0, 1, 2], 'sfu', '3 pessoas: as 6 direções se ouvem pelo servidor');
    await audible([0, 1, 2], '3 pessoas: só o caminho do servidor toca (sem som dobrado)');
    // Speaking meter follows the SFU path (a retired direct link must not take it down).
    ok(await waitAll([0, 1, 2], 'const e = window.__bando.engine; return [...e.sfuPeers.values()].every((p) => e.meters.has(p.sid))', 3000), 'medidor de fala de cada amigo no caminho do servidor');
    const mic2 = await js(W[0], MIC_UP);
    ok(micUpOk(mic2), 'mic da Ana sobe pro servidor em Opus 96 kbps + FEC (só a m-line do mic)', JSON.stringify(mic2));
    await js(W[0], 'window.__bando.engine.setDeafened(true); return 1');
    await audible([0], 'Ana ensurdecida no servidor: tudo mudo pra ela', true);
    await js(W[0], 'window.__bando.engine.setDeafened(false); return 1');

    // 3. Camera through the SFU (VP8), ramp-up logged.
    if (!SKIP.has('cam')) {
      await js(W[1], 'await window.__bando.engine.startCamera(); return 1');
      const CAM = `const e = window.__bando.engine, S = window.__bando.S; const b = (S.voice[e.roomId] || []).find((p) => S.users.get(p.userId)?.name === 'Beto'); if (!b?.video) return { none: true };
        const st = e.remoteStream(b.socketId, b.video); const tr = st?.getVideoTracks()[0]; if (!tr) return { notrack: true };
        const viaSfu = e.sfuPeers.get(b.userId)?.cam?.track === tr; const pc = viaSfu ? e.sfu.pc : [...e.peers.values()].find((p) => p.userId === b.userId)?.pc;
        const stats = await pc.getStats(tr); const codecs = {}; let r = {}; stats.forEach((s) => { if (s.type === 'codec') codecs[s.id] = s.mimeType; });
        stats.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') r = { fd: s.framesDecoded || 0, w: s.frameWidth, h: s.frameHeight, fps: Math.round(s.framesPerSecond || 0), codec: codecs[s.codecId] }; });
        return { viaSfu, ...r };`;
      await wait(10000);
      const c10 = await Promise.all([0, 2].map((i) => js(W[i], CAM)));
      log('câmera do Beto aos 10s', JSON.stringify(c10));
      ok(c10.every((c) => c.viaSfu && c.fd > 0 && /VP8/i.test(c.codec || '')), 'câmera pelo servidor (VP8) chega pra Ana e Caio', JSON.stringify(c10));
      await wait(15000);
      log('câmera do Beto aos 25s', JSON.stringify(await Promise.all([0, 2].map((i) => js(W[i], CAM)))));
      // The camera push renegotiated Beto's link: his mic must still be at 64 kbps (fmtp re-applied).
      const mic3 = await js(W[1], MIC_UP);
      ok(micUpOk(mic3), 'mic do Beto continua em 96 kbps + FEC depois de subir a câmera (renegociação)', JSON.stringify(mic3));
      await js(W[1], 'window.__bando.engine.stopCamera(); return 1');
    }

    // 4. Live through the SFU: VP8, published only while watched, down 15 s after.
    if (!SKIP.has('live')) {
      await js(W[0], `document.querySelector('[data-screen]').click(); return 1`);
      await wait(1500);
      await js(W[0], `document.querySelector('[data-go]').click(); return 1`);
      await wait(4000);
      const sa = await js(W[0], STATE);
      ok(sa.live && sa.codec === 'VP8' && !sa.scr, 'live numa call pelo servidor: VP8 e nada sobe sem ninguém assistindo', JSON.stringify(sa));
      await js(W[1], `document.querySelector('[data-act="watch"]').click(); return 1`);
      await wait(9000);
      const VIEW = `const e = window.__bando.engine; const v = [...document.querySelectorAll('.tile video')].find((x) => e.sfuStreams.size && [...e.sfuStreams.values()].some((s) => s.stream === x.srcObject)); const q = v?.getVideoPlaybackQuality?.(); let codec = ''; const tr = v?.srcObject?.getVideoTracks()[0]; if (tr) { const st = await e.sfu.pc.getStats(tr); const c = {}; st.forEach((s) => { if (s.type === 'codec') c[s.id] = s.mimeType; }); st.forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') codec = c[s.codecId] || codec; }); } return { via: e.watchState.via, sfu: e.sfuStreams.size, frames: q?.totalVideoFrames || 0, w: v?.videoWidth || 0, codec };`;
      const bv = await js(W[1], VIEW);
      ok(bv.via === 'sfu' && bv.sfu === 1 && bv.frames > 30 && /VP8/i.test(bv.codec), 'Beto assiste a live pelo servidor (VP8)', JSON.stringify(bv));
      ok((await js(W[0], STATE)).scr, 'a live subiu quando o Beto assistiu');

      // 5 (meanwhile). Mute keeps packets (no fallback), unmute brings energy back, new mic still heard.
      await js(W[1], 'window.__bando.engine.setMuted(true); return 1');
      await wait(1500);
      const m1 = (await js(W[0], PATHS)).Beto; await wait(3000); const m2 = (await js(W[0], PATHS)).Beto;
      ok(m2.via === 'sfu' && m2.pk > m1.pk && m2.en - m1.en < 0.001, 'Beto mutado: sem som, pacotes seguem, sem queda', JSON.stringify({ en: +(m2.en - m1.en).toFixed(4), pk: m2.pk - m1.pk }));
      await js(W[1], 'window.__bando.engine.setMuted(false); return 1');
      await js(W[1], `document.querySelector('.tile [data-act="unwatch"]')?.click(); return 1`);
      await js(W[1], 'await window.__bando.engine.reloadMic(); return 1');
      await wait(1500);
      await hearAll([0, 1, 2], 'sfu', 'Beto desmutou e trocou de microfone: todos se ouvem');
      ok((await states([0, 1, 2])).Ana.mode === 'sfu', 'mute/troca de mic não derrubam o servidor de voz');
      await wait(13000);
      ok(!(await js(W[0], STATE)).scr, '15 s sem ninguém assistindo: a live desce do servidor');
      await js(W[0], `window.__bando.engine.stopScreen(); return 1`);
    }

    // 6. Caio leaves: 10 s at 2 still SFU, then back to P2P without a gap.
    await js(W[1], GAP_START('Ana'));
    const TRS = 'const e = window.__bando.engine; return { trs: e.sfu?.pc?.getTransceivers().map((t) => [t.mid, t.direction, t.currentDirection, t.receiver.track.kind].join(":")), mids: [...e.sfuPeers.values()].map((x) => x.userId.slice(0, 4) + "=" + x.mic?.mid), pc: e.sfu?.pc?.connectionState, bundle: (e.sfu?.pc?.localDescription?.sdp.match(/a=group:BUNDLE.*/) || [])[0] }';
    if (process.env.GAPDBG) log('  pull pc do Beto antes:', JSON.stringify(await js(W[1], TRS)));
    await leave(2);
    if (process.env.GAPDBG) { await wait(2500); log('  pull pc do Beto depois:', JSON.stringify(await js(W[1], TRS))); }
    await wait(5000);
    const s6 = await states([0, 1]);
    ok(s6.Ana.mode === 'sfu' && s6.Beto.mode === 'sfu', 'Caio saiu: nos primeiros 10 s segue no servidor', JSON.stringify(s6));
    await waitAll([0, 1], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 1 && !e.sfuMine && !e.sfu', 25000, '2 pessoas de novo: volta pro direto e fecha o servidor');
    const g6 = await js(W[1], GAP_STOP);
    ok(g6.worst < 750 && g6.vias.includes('p2p'), 'troca sfu->p2p sem buraco no som (Beto ouvindo Ana)', JSON.stringify(g6));
    await hearAll([0, 1], 'p2p', 'Ana e Beto se ouvem direto');
    await audible([0, 1], 'de volta ao direto: só o caminho direto toca');

    // 7. Caio back (SFU), then Beto's SFU mic goes silent: everyone falls back to P2P.
    if (!SKIP.has('fault')) {
      await join(2);
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0', 20000, 'Caio voltou: servidor de novo');
      await wait(2000);
      await js(W[1], `window.__bando.engine.sfuFault = 'silence'; return 1`);
      const t7 = Date.now();
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 2', 35000, 'mic do Beto mudo no servidor: todos voltam pro direto');
      log(`queda pro direto em ${((Date.now() - t7) / 1000).toFixed(1)}s`);
      // peers.size counts links still connecting: wait until each one carries a voice.
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return [...e.peers.values()].every((p) => p.pc.connectionState === "connected" && p.meterStream)', 15000, 'links diretos conectados depois da queda');
      await js(W[1], 'window.__bando.engine.sfuFault = null; return 1');
      const toasts = await Promise.all(W.map((w) => js(w, TOASTS)));
      const s7 = await states([0, 1, 2]);
      const failed = [0, 1, 2].filter((i) => s7[NAMES[i]].failed);
      ok(failed.length > 0 && failed.every((i) => toasts[i].some((x) => /Servidor de voz falhou/.test(x))), 'quem detectou a falha avisa "Servidor de voz falhou"', JSON.stringify({ failed: failed.map((i) => NAMES[i]), toasts }));
      ok([0, 1, 2].filter((i) => !failed.includes(i)).every((i) => toasts[i].some((x) => /voltou pro modo direto/.test(x))), 'os outros veem "A call voltou pro modo direto"');
      await wait(2000);
      await hearAll([0, 1, 2], 'p2p', 'depois da queda: as 6 direções se ouvem direto');
      ok(Object.values(await states([0, 1, 2])).every((s) => s.mode === 'p2p'), 'não volta pro servidor antes do fim da espera');

      // 8. Backoff over (20 s in this test): capability back, call goes SFU again.
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0', 40000, 'fim da espera: volta pro servidor');
      await wait(1500);
      await hearAll([0, 1, 2], 'sfu', 'de volta no servidor: todos se ouvem');
    }

    // 9. Push failure on join: Caio can't publish, the whole call ends up P2P.
    if (!SKIP.has('push')) {
      await leave(2);
      await wait(1500);
      await js(W[2], `window.__bando.engine.sfuFault = 'push'; return 1`);
      await join(2);
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 2', 30000, 'falha ao publicar na entrada: call no direto');
      await wait(2500);
      await hearAll([0, 1, 2], 'p2p', 'falha ao publicar: as 6 direções se ouvem direto');
    }

    // 10. A live being watched while the call switches: p2p -> sfu (Caio joins) and sfu -> p2p (Caio
    // leaves). The picture must never stop: the direct link to the sharer stays until the SFU copy
    // decodes, and back in P2P the SFU copy stays until the direct one decodes.
    if (!SKIP.has('livesw')) {
      await leave(2);
      await waitAll([0, 1], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 1 && !e.sfu && !e.sfuPub', 30000, 'live/troca: Ana e Beto no direto');
      await js(W[0], `document.querySelector('[data-screen]').click(); return 1`);
      await wait(1500);
      await js(W[0], `document.querySelector('[data-go]').click(); return 1`);
      await wait(3000);
      await js(W[1], `document.querySelector('[data-act="watch"]').click(); return 1`);
      // Every frame any live tile presents, in Beto's window (survives tiles being redrawn).
      await js(W[1], `window.__vf = []; window.__vfOn = true; const hook = () => { for (const v of document.querySelectorAll('.tile video')) { if (v.__vf) continue; v.__vf = true; const cb = () => { if (!window.__vfOn) return; window.__vf.push(Date.now()); (window.__vfs ||= []).push([Date.now(), (v.srcObject?.id || '-').slice(0, 4), v.isConnected ? 1 : 0]); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); } if (window.__vfOn) setTimeout(hook, 100); }; hook(); return 1`);
      const VF = (since) => `const f = window.__vf.filter((t) => t >= ${since}); let worst = 0; for (let i = 1; i < f.length; i++) worst = Math.max(worst, f[i] - f[i - 1]); if (f.length) worst = Math.max(worst, Date.now() - f[f.length - 1]); return { n: f.length, worst, via: window.__bando.engine.watchState.via, sfu: window.__bando.engine.sfuStreams.size }`;
      await wait(6000);
      const v0 = await js(W[1], VF(Date.now() - 4000));
      ok(v0.via === 'p2p' && v0.n > 30 && v0.worst < 1000, 'live/troca: Beto vê a live da Ana direto', JSON.stringify(v0));
      await waitAll([2], 'return window.__bando.engine.sfuCap', 30000);
      const ta = Date.now();
      await join(2);
      const up = await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0', 40000, 'live/troca: com o Caio, todos no servidor (links diretos aposentados)');
      await wait(2000);
      const v1 = await js(W[1], VF(ta));
      log('live durante p2p->sfu', JSON.stringify(v1));
      ok(up && v1.via === 'sfu' && v1.sfu === 1 && v1.worst < 1500, 'live/troca p2p->sfu: a imagem nunca parou (maior buraco < 1,5 s) e chega pelo servidor', JSON.stringify(v1));
      const tb = Date.now();
      await js(W[1], `window.__swlog = []; const e = window.__bando.engine; let last = ''; window.__swT = setInterval(() => { const s = [e.mode, e.peers.size, e.sfuStreams.size, e.watchState.via, [...e.sfuStreams.values()].map((x) => (x.pending ? 'p' : 'ok') + (x.ducked ? 'd' : '')).join(','), document.querySelectorAll('.tile video').length].join('/'); if (s !== last) { last = s; window.__swlog.push(Math.round((Date.now() - ${tb}) / 100) / 10 + 's ' + s); } }, 200); return 1`);
      await leave(2);
      const down = await waitAll([0, 1], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 1 && e.sfuStreams.size === 0', 40000, 'live/troca: Caio saiu, de volta ao direto');
      await wait(2000);
      const v2 = await js(W[1], VF(tb));
      // Where the picture stopped (on a failure): frames per second and which stream showed them.
      if (v2.worst >= 1500) log('  quadros por segundo (Beto):', await js(W[1], `const b = {}; for (const [t, id] of window.__vfs.filter((x) => x[0] >= ${tb})) { const k = Math.floor((t - ${tb}) / 1000); b[k] = (b[k] || '') + id[0]; } return Object.entries(b).map(([k, v]) => k + ':' + v.length + v[0]).join(' ')`), '| eventos:', JSON.stringify(await js(W[1], 'return window.__swlog')));
      log('live durante sfu->p2p', JSON.stringify(v2));
      ok(down && v2.via === 'p2p' && v2.worst < 1500, 'live/troca sfu->p2p: a imagem nunca parou (maior buraco < 1,5 s)', JSON.stringify(v2));
      await js(W[1], 'window.__vfOn = false; return 1');
      await js(W[0], `window.__bando.engine.stopScreen(); return 1`);
    }
  } catch (e) { ok(false, 'roteiro', String(e?.stack || e).slice(0, 300)); }
  await finish();
}).catch((e) => { ok(false, 'entrar', String(e).slice(0, 200)); finish(); });
