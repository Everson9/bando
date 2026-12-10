// Voice straight between friends inside an SFU call (plan .specs/planos/voz-direta.md). Real server (only
// it has SFU keys) and ONLY the fixed test accounts zzsfu_ana/beto/caio (SFU_TESTERS). Audio muted, windows
// without focus. Creates a throwaway bando and deletes it at the end.
//   1. 3 people: the call goes SFU, every voice comes over its own audio-only link with RED, the old
//      combined links retire, nobody's mic goes up to the SFU, only the direct voice plays.
//   2. Ana's link to Beto dies: that pair's voice comes from the SFU (reserve), Caio's stays direct; after
//      the retry time the pair goes back to direct.
//   1b. A live inside the call with direct voice on (no mic on the SFU: the live's push opens the pc
//      from scratch): Beto watches it through the SFU, stops, watches again after it came down, and
//      the call never leaves the SFU (13/10: one live failing to load dropped everyone to P2P).
//   3. Caio leaves: back to the plain P2P link. 4. Direct voice off (settings): the voice goes through
//      the SFU as before.
// Run (alone): env -u ELECTRON_RUN_AS_NODE npx electron test/voz-direta.js       HARD=seconds (default 300)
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
ipcMain.handle('screen:sources', async () => screensFirst(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 160, height: 90 } })).map((s) => ({ id: s.id, name: s.name, kind: 'screen', thumb: s.thumbnail.toDataURL(), icon: null })));
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const HARD = +(process.env.HARD || 300);
const T0 = Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);
const NAMES = ['Ana', 'Beto', 'Caio'];
let W = [];

function mk(name, x) {
  const ses = session.fromPartition('vozd-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: ['screen'] }); cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) }); });
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 760, height: 560, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= 2 && /voz|sfu|SFU|signal/.test(msg)) console.log(`  [${name}]`, msg.slice(0, 300)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);

// What a window hears from each friend: path, cumulative energy and packets on it.
const PATHS = `const e = window.__bando.engine, S = window.__bando.S; const out = {};
  for (const a of e.audioPaths()) { const name = S.users.get(a.userId)?.name || a.userId; let en = 0, pk = 0;
    if (a.pc && a.track) (await a.pc.getStats(a.track).catch(() => new Map())).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') { en += s.totalAudioEnergy || 0; pk += s.packetsReceived || 0; } });
    out[name] = { via: a.via, en, pk }; }
  return out;`;
// Each listener hears each friend through the path `via(i, j)` says (energy and packets grow).
async function hearAll(who, via, label, ms = 3000) {
  const a = await Promise.all(who.map((i) => js(W[i], PATHS)));
  await wait(ms);
  const b = await Promise.all(who.map((i) => js(W[i], PATHS)));
  const rows = [];
  let good = true;
  who.forEach((i, k) => {
    for (const j of who) {
      if (j === i) continue;
      const n = NAMES[j], x = a[k][n], y = b[k][n], want = typeof via === 'function' ? via(i, j) : via;
      const dEn = y && x && y.via === x.via ? +(y.en - x.en).toFixed(4) : 0, dPk = y && x && y.via === x.via ? y.pk - x.pk : 0;
      if (!(y && y.via === want && dEn > 0 && dPk > 0)) good = false;
      rows.push(`${NAMES[i][0]}<-${n[0]} ${y?.via || '-'} en+${dEn} pk+${dPk}`);
    }
  });
  ok(good, label, rows.join(' | '));
  return good;
}
// What is AUDIBLE per friend: only the active path's element plays; the others are silent (no double voice).
const AUDIBLE = `const e = window.__bando.engine, S = window.__bando.S; const out = {};
  for (const a of e.audioPaths()) { const name = S.users.get(a.userId)?.name || a.userId;
    const sp = e.sfuPeers.get(a.userId), v = e.vozes.get(a.userId), link = [...e.peers.values()].find((p) => p.userId === a.userId);
    const el = (x) => x ? { v: x.volume, m: x.muted } : null;
    const els = { sfu: sp?.mic?.el ? [el(sp.mic.el)] : [], voz: v?.el ? [el(v.el)] : [], p2p: link ? [...link.audioEls.entries()].filter(([id]) => !e.screenIds.has(id)).map(([, x]) => el(x)) : [] };
    out[name] = { via: a.via, els }; }
  return out;`;
async function audible(who, label) {
  const r = await Promise.all(who.map((i) => js(W[i], AUDIBLE)));
  let good = true;
  const rows = [];
  who.forEach((i, k) => {
    for (const j of who) {
      if (j === i) continue;
      const x = r[k][NAMES[j]];
      if (!x) { good = false; continue; }
      const act = x.els[x.via] || [], rest = Object.entries(x.els).filter(([k2]) => k2 !== x.via).flatMap(([, v]) => v);
      const pass = act.length > 0 && act.every((e) => e.v > 0 && !e.m) && rest.every((e) => e.v === 0 || e.m);
      if (!pass) good = false;
      rows.push(`${NAMES[i][0]}<-${NAMES[j][0]} ${x.via} ativo ${act.map((e) => e.v).join('/') || '-'} outros ${rest.map((e) => e.v + (e.m ? 'm' : '')).join('/') || '-'}`);
    }
  });
  ok(good, label, rows.join(' | '));
}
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
// RED on the direct voice links: the first codec of the audio section in the answer (the stats
// name the Opus inside RED, so they can't tell; test/voz-red.js proves the size), plus bytes/packet.
const RED = `const e = window.__bando.engine; const out = [];
  for (const v of e.vozes.values()) {
    const d = [v.pc.currentLocalDescription, v.pc.currentRemoteDescription].find((x) => x?.type === 'answer');
    const sec = (d?.sdp || '').split('\\r\\nm=').find((x) => x.startsWith('audio')) || '';
    const pt = sec.split('\\r\\n')[0].split(' ')[3];
    const mime = (new RegExp('a=rtpmap:' + pt + ' ([^/]+)/').exec(sec) || [])[1] || null;
    let pk = 0, by = 0; (await v.pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp' && s.kind === 'audio') { pk = s.packetsSent; by = s.bytesSent; } });
    out.push(mime + ' ' + (pk ? Math.round(by / pk) : 0) + 'B');
  }
  return out;`;
const STATE = `const e = window.__bando.engine; return { mode: e.mode, peers: e.peers.size, vozes: e.vozes.size, micSfu: !!e.sfuMine?.mic, reservas: e.vozStats.reservas, ok: e.vozDiretaOk };`;
const SIGNALS = `window.__sig = 0; if (!window.__sigHook) { window.__sigHook = true; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"rtc:signal"')) window.__sig++; return o.call(this, d); }; } return 1`;

const hard = setTimeout(() => { ok(false, `tempo esgotado (${HARD}s)`); finish(); }, HARD * 1000);
let guild = null, finishing = false;
async function finish() {
  if (finishing) return;
  finishing = true;
  clearTimeout(hard);
  setTimeout(() => { console.log('FAIL limpeza travou'); app.exit(1); }, 30000);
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
    const u = 'zzsfu_' + NAMES[i].toLowerCase();
    const r = await js(W[i], `const auth = await window.__bandoE2E.authKey(${JSON.stringify(u)}, ${JSON.stringify(pw)}); let r = await window.__bandoNet.request('auth:login', { username: ${JSON.stringify(u)}, auth }); if (!r.ok) r = await window.__bandoNet.request('auth:register', { username: ${JSON.stringify(u)}, auth, name: ${JSON.stringify(NAMES[i])}, terms: true }); if (r.ok) { localStorage.setItem('bando.token', JSON.stringify(r.token)); localStorage.removeItem('bando.p2pViewers'); location.reload(); } return r.ok || r.error`);
    if (r !== true) throw new Error('entrar ' + u + ': ' + r);
    await wait(3000);
  }
  await wait(1500);
  try {
    guild = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'voz direta' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
    for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(guild.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
    const room = guild.channels.find((c) => c.type === 'voice').id;
    const join = (i) => js(W[i], `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(guild.id)}, ${JSON.stringify(room)}); return 1`);
    const leave = (i) => js(W[i], `await window.__bandoLeaveVoice?.() ?? await window.__bando.engine.leave(); return 1`);
    for (const w of W) await js(w, `const e = window.__bando.engine; e.settings.noise = 'off'; e.settings.gate = false; e.sfuCfg.flapN = 99; e.vozCfg.repete = 25000; e.settings.vozDireta = true; window.__bandoGo(${JSON.stringify(guild.id)}); return 1`);
    ok(await js(W[0], 'return !!window.__bando.engine.sfuApi'), 'servidor de teste ligado', SERVER);

    // 1. 3 people: SFU call, voice straight.
    await join(0); await wait(1500); await join(1);
    await waitAll([0, 1], 'const e = window.__bando.engine; return e.peers.size === 1 && [...e.peers.values()][0].pc.connectionState === "connected"', 15000, 'Ana e Beto conectados');
    await wait(2000);
    for (const w of W) await js(w, SIGNALS);
    await join(2);
    const up = await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0 && e.vozes.size === 2 && [...e.sfuPeers.values()].every((p) => p.active === "voz")', 30000, '3 pessoas: call no SFU, voz de cada amigo pela ligação de voz, links antigos aposentados');
    const st1 = Object.fromEntries(await Promise.all([0, 1, 2].map(async (i) => [NAMES[i], await js(W[i], STATE)])));
    log('estado', JSON.stringify(st1));
    ok(up && Object.values(st1).every((s) => !s.micSfu), 'ninguém sobe o mic pro SFU (todos têm voz direta)', JSON.stringify(st1));
    await wait(1500);
    await hearAll([0, 1, 2], 'voz', '3 pessoas: as 6 direções se ouvem pela voz direta');
    await audible([0, 1, 2], '3 pessoas: só a voz direta toca (sem som dobrado)');
    const red = await Promise.all(W.map((w) => js(w, RED)));
    ok(red.every((r) => r.length === 2 && r.every((m) => /red/i.test(m || ''))), 'voz direta sai em RED nas duas ligações de cada um', JSON.stringify(red));
    ok(await waitAll([0, 1, 2], 'const e = window.__bando.engine; return [...e.sfuPeers.values()].every((p) => e.meters.has(p.sid))', 3000), 'medidor de fala de cada amigo na voz direta');
    const sig = await Promise.all(W.map((w) => js(w, 'return window.__sig')));
    ok(sig.reduce((a, b) => a + b, 0) < 120, `sinalização da entrada no SFU: ${sig.reduce((a, b) => a + b, 0)} mensagens ao servidor (3 pessoas)`, JSON.stringify(sig));

    // 1b. Live with direct voice on: watch, stop, watch again after it came down; the call stays SFU.
    if (!process.env.SEM_LIVE) {
      const LIVE = `const e = window.__bando.engine; return { mode: e.mode, failed: !!e.sfuFailed, scr: !!e.sfuMine?.scr, mic: !!e.sfuMine?.mic, live: !!e.screen };`;
      const VIEW = `const e = window.__bando.engine; const v = [...document.querySelectorAll('.tile video')].find((x) => [...e.sfuStreams.values()].some((s) => s.stream === x.srcObject)); const q = v?.getVideoPlaybackQuality?.(); return { via: e.watchState.via, sfu: e.sfuStreams.size, frames: q?.totalVideoFrames || 0, mode: e.mode };`;
      await js(W[0], `document.querySelector('[data-screen]').click(); return 1`);
      await wait(1500);
      await js(W[0], `document.querySelector('[data-go]').click(); return 1`);
      await wait(4000);
      const la = await js(W[0], LIVE);
      ok(la.live && !la.scr && !la.mic && la.mode === 'sfu', 'live com voz direta: nada no servidor antes de alguém assistir (nem o mic)', JSON.stringify(la));
      const watch = async (label) => {
        await js(W[1], `document.querySelector('[data-act="watch"]').click(); return 1`);
        const got = await waitAll([1], `const r = await (async () => { ${VIEW} })(); return r.via === 'sfu' && r.sfu === 1 && r.frames > 30`, 25000);
        const bv = await js(W[1], VIEW);
        ok(got, label, JSON.stringify(bv));
      };
      await watch('Beto assiste a live pelo servidor (push abriu do zero)');
      await js(W[1], `document.querySelector('.tile [data-act="unwatch"]')?.click(); return 1`);
      ok(await waitAll([0], 'return !window.__bando.engine.sfuMine?.scr', 30000), 'ninguém assistindo: a live desce do servidor');
      await watch('Beto assiste de novo depois que a live desceu');
      const all = Object.fromEntries(await Promise.all([0, 1, 2].map(async (i) => [NAMES[i], await js(W[i], STATE)])));
      ok(Object.values(all).every((s) => s.mode === 'sfu') && !(await js(W[0], LIVE)).failed, 'a call nunca saiu do servidor por causa da live', JSON.stringify(all));
      await hearAll([0, 1, 2], 'voz', 'com a live: as 6 direções seguem na voz direta');
      await js(W[1], `document.querySelector('.tile [data-act="unwatch"]')?.click(); return 1`);
      await js(W[0], 'window.__bando.engine.stopScreen(); return 1');
      await wait(1500);
    }

    // 1c. Camera with direct voice on: it comes from the SFU and shows on the tile (14/10: the icon showed,
    // the video never did, because the tile only took the SFU camera while the voice was on the SFU too).
    if (!process.env.SEM_CAM) {
      await js(W[1], 'await window.__bando.engine.startCamera(); return 1');
      const CAMV = `const e = window.__bando.engine, S = window.__bando.S; const b = (S.voice[e.roomId] || []).find((p) => S.users.get(p.userId)?.name === 'Beto'); if (!b?.video) return { none: true };
        const sp = e.sfuPeers.get(b.userId); const st = e.remoteStream(b.socketId, b.video);
        const v = [...document.querySelectorAll('.tile video')].find((x) => st && x.srcObject === st); const q = v?.getVideoPlaybackQuality?.();
        return { active: sp?.active, pulled: !!sp?.cam, shown: !!st, tile: !!v, frames: q?.totalVideoFrames || 0 };`;
      const seen = await waitAll([0, 2], `const r = await (async () => { ${CAMV} })(); return r.tile && r.frames > 30`, 25000);
      const cv = await Promise.all([0, 2].map((i) => js(W[i], CAMV)));
      ok(seen, 'câmera do Beto aparece pra Ana e Caio com voz direta ligada', JSON.stringify(cv));
      await hearAll([0, 1, 2], 'voz', 'com a câmera: as 6 direções seguem na voz direta');
      // 1d. Ana's pull pc drops (15/10 18:45, WDANAMI) while every voice is direct: only that pc reopens,
      // nobody leaves the SFU, and Beto's camera comes back on a fresh pull.
      ok(await js(W[0], `const c = window.__bando.engine.sfu; if (!c?.onClosed) return false; c.onClosed('disconnected'); return true`), 'a ligação de receber da Ana cai');
      const volta = await waitAll([0], `const r = await (async () => { ${CAMV} })(); return !!(r.tile && r.frames > 30 && window.__bando.engine.sfu)`, 25000);
      const st1d = Object.fromEntries(await Promise.all([0, 1, 2].map(async (i) => [NAMES[i], await js(W[i], STATE)])));
      ok(Object.values(st1d).every((s) => s.mode === 'sfu') && volta, 'só aquela ligação reabre: a call fica no servidor e a câmera do Beto volta pra Ana', JSON.stringify(st1d));
      await hearAll([0, 1, 2], 'voz', 'depois da queda: as 6 direções seguem na voz direta');
      await js(W[1], 'window.__bando.engine.stopCamera(); return 1');
      await wait(1500);
    }

    // 2. Ana's link to Beto dies: that pair goes through the SFU, Caio stays direct.
    const ids = await Promise.all(W.map((w) => js(w, 'return window.__bando.S.me.id')));
    ok(await js(W[0], `return window.__bando.engine.vozDerrubar(${JSON.stringify(ids[1])})`), 'derruba a ligação de voz Ana-Beto');
    const viaRes = (i, j) => ((i === 0 && j === 1) || (i === 1 && j === 0) ? 'sfu' : 'voz');
    const reserva = await waitAll([0, 1], `const e = window.__bando.engine, other = ${JSON.stringify(ids)}.filter((u) => u !== window.__bando.S.me.id && u !== ${JSON.stringify(ids[2])})[0]; return e.sfuPeers.get(other)?.active === 'sfu'`, 30000, 'Ana e Beto passam a se ouvir pelo SFU (reserva)');
    if (reserva) {
      await wait(1500);
      await hearAll([0, 1, 2], viaRes, 'reserva: Ana-Beto pelo SFU, o resto direto');
      await audible([0, 1, 2], 'reserva: um caminho tocando por amigo');
      // 3. retry time over (25 s here): the pair goes back to direct
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return [...e.sfuPeers.values()].every((p) => p.active === "voz")', 60000, 'fim da reserva: Ana e Beto voltam pra voz direta');
      await wait(1500);
      await hearAll([0, 1, 2], 'voz', 'depois da reserva: as 6 direções direto de novo');
    }

    // 3b. Upload brake (19/10): Ana's upload is slow, her voice goes up once, to the SFU; Beto and Caio stay
    // direct between them. Brake off: everyone direct again.
    await js(W[0], 'window.__bando.engine.vozFrear(120000); return 1');
    const freou = await waitAll([1, 2], `const e = window.__bando.engine; return e.sfuPeers.get(${JSON.stringify(ids[0])})?.active === 'sfu'`, 30000, 'freio: Beto e Caio passam a ouvir a Ana pelo SFU');
    if (freou) {
      await wait(2500);
      const viaFreio = (i, j) => (i === 0 || j === 0 ? 'sfu' : 'voz');
      await hearAll([0, 1, 2], viaFreio, 'freio: a voz da Ana sobe uma vez (SFU), Beto-Caio seguem direto');
      // Up to 10 s more (a hosted Mac is slower to tear the links down), then what is left, if anything.
      let left = null;
      for (let k = 0; k < 20; k++) { left = await js(W[0], 'const e = window.__bando.engine; return e.vozes.size ? [...e.vozes.entries()].map(([k, v]) => k.slice(0, 8) + ":" + (v?.pc?.connectionState || v?.estado || "?")) : null'); if (!left) break; await wait(500); }
      ok(!left, 'freio: a Ana não manda mais cópia direta pra ninguém', left ? JSON.stringify(left) : '');
      await js(W[0], 'window.__bando.engine.vozFrear(0); return 1');
      await waitAll([0, 1, 2], 'const e = window.__bando.engine; return [...e.sfuPeers.values()].every((p) => p.active === "voz")', 60000, 'freio desligado: todo mundo direto de novo');
      await wait(1500);
      await hearAll([0, 1, 2], 'voz', 'depois do freio: as 6 direções direto de novo');
      ok(await waitAll([0], 'return !window.__bando.engine.sfuMine?.mic', 30000), 'depois do freio: a cópia da Ana no servidor fecha (upload volta ao de antes)');
      await hearAll([0, 1, 2], 'voz', 'com a cópia do servidor fechada: as 6 direções seguem direto');
    }

    // 4. Caio leaves: back to the plain direct link.
    await leave(2);
    await waitAll([0, 1], 'const e = window.__bando.engine; return e.mode === "p2p" && e.peers.size === 1 && e.vozes.size === 0 && !e.sfu', 30000, 'Caio saiu: Ana e Beto no direto de sempre, ligações de voz fechadas');
    await wait(1500);
    await hearAll([0, 1], 'p2p', 'Ana e Beto se ouvem direto');
    await audible([0, 1], 'de volta ao direto: só um caminho toca');

    // 5. Direct voice off (the server key does the same on the next join): voice through the SFU as before.
    for (const w of W) await js(w, `window.__bando.engine.settings.vozDireta = false; return 1`);
    await join(2);
    await waitAll([0, 1, 2], 'const e = window.__bando.engine; return e.mode === "sfu" && e.peers.size === 0 && e.vozes.size === 0 && !!e.sfuMine?.mic', 30000, 'voz direta desligada: voz pelo SFU, mic sobe');
    await wait(1500);
    await hearAll([0, 1, 2], 'sfu', 'voz direta desligada: as 6 direções pelo SFU');
  } catch (e) { ok(false, 'roteiro', String(e?.stack || e).slice(0, 300)); }
  await finish();
}).catch((e) => { ok(false, 'entrar', String(e).slice(0, 200)); finish(); });
