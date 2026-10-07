// A live with two viewers: the 1st watches directly, the 2nd too (or through the SFU with EXPECT_SFU=1, published only when
// asked). No keyboard input at all — safe to run while the owner's Bando is open in a call.
// Needs the real server (only it has SFU keys). Run: npx electron test/sfu-live.js
const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron');
const path = require('path');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('enable-features', ['MediaFoundationH264Encoding', 'MediaFoundationH264CbpEncoding', 'UseMediaFoundationVideoEncodeAcceleratorForH264',
  'RtcHardwareVideoEncoding', 'MediaFoundationVideoEncodeAccelerator', 'PlatformH264Encoder', 'AllowWgcScreenCapturer'].join(','));
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});
ipcMain.handle('screen:sources', async () => (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 160, height: 90 } })).map((s) => ({ id: s.id, name: s.name, kind: 'screen', thumb: s.thumbnail.toDataURL(), icon: null })));
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

function mk(name, x) {
  const ses = session.fromPartition('sfulive-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: ['screen'] }); cb({ video: s.find((x) => x.id === pending?.id) || s[0] }); });
  const w = new BrowserWindow({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } });
  w.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;
const VIEW = `const e = window.__bando.engine; const v = document.querySelector('.tile video'); const q = v?.getVideoPlaybackQuality?.();
  return { via: e.watchState.via, sfu: e.sfuStreams.size, frames: q?.totalVideoFrames || 0, w: v?.videoWidth || 0, badge: document.querySelector('.tile .stats')?.textContent || '' };`;

app.whenReady().then(async () => {
  const sfx = Date.now().toString(36).slice(-5);
  const names = ['Ana', 'Beto', 'Caio'];
  const W = [mk('Ana', 0), mk('Beto', 460), mk('Caio', 920)];
  const pw = process.env.SFU_PW || 'senha-teste-1';
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3500);
  for (let i = 0; i < 3; i++) {
    // Fixed test accounts (zzsfu_*): sign in, create only the first time (sign-ups are capped per IP).
    // SFU_USERS=a,b,c SFU_PW=...: reuse existing test accounts instead of creating new ones.
    const u = process.env.SFU_USERS ? process.env.SFU_USERS.split(',')[i] : 'zzsfu_' + names[i].toLowerCase();
    const r = await js(W[i], `const auth = await window.__bandoE2E.authKey(${JSON.stringify(u)}, ${JSON.stringify(pw)}); let r = await window.__bandoNet.request('auth:login', { username: ${JSON.stringify(u)}, auth }); if (!r.ok) r = await window.__bandoNet.request('auth:register', { username: ${JSON.stringify(u)}, auth, name: ${JSON.stringify(names[i])}, terms: true }); if (r.ok) { localStorage.setItem('bando.token', JSON.stringify(r.token)); location.reload(); } return r.ok || r.error`);
    if (r !== true) throw new Error('entrar ' + u + ': ' + r);
    await wait(3500);
  }
  await wait(2000);
  try {
    const g = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'sfu live' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
    for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
    const room = g.channels.find((c) => c.type === 'voice').id;
    // Join through the app (same path as clicking the room), so its voice:update handlers run.
    for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; window.__bandoGo(${JSON.stringify(g.id)}); return 1`); }
    for (const w of W) { await js(w, `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`); await wait(2500); }
    await wait(4000);
    ok(await js(W[0], `return !!window.__bando.engine.roomId && window.__bando.engine.peers.size === 2`), 'os três na call');

    // The badges checked below are the technical ones ("Mostrar detalhes da live").
    for (const w of W) await js(w, "localStorage.setItem('bando.liveDetails', 'true'); return 1");
    if (process.env.GPU === '0') await js(W[0], 'window.__bando.engine.settings.liveGpu = false; return 1');
    // Ana goes live at the default quality.
    await js(W[0], `document.querySelector('[data-screen]').click(); return 1`);
    await wait(1500);
    await js(W[0], `document.querySelector('[data-go]').click(); return 1`);
    await wait(5000);
    ok(await js(W[0], `return !!window.__bando.engine.screen`), 'Ana está ao vivo');
    ok(await js(W[0], `return !window.__bando.engine.sfuScreen`), 'sem ninguém assistindo, nada sobe pro servidor de live');

    await js(W[1], `document.querySelector('[data-act="watch"]').click(); return 1`);
    await wait(8000);
    const beto = await js(W[1], VIEW);
    ok(beto.via === 'p2p' && beto.frames > 30, 'Beto (1º) assiste direto', JSON.stringify(beto));
    ok(await js(W[0], `return !window.__bando.engine.sfuScreen`), 'com 1 assistindo direto, ainda não sobe cópia pro servidor');

    await js(W[2], `document.querySelector('[data-act="watch"]').click(); return 1`);
    await wait(14000);
    const caio = await js(W[2], VIEW);
    if (!process.env.EXPECT_SFU) {
      // SFU is off (P2P_VIEWERS 99, SFU viewers got 0 frames): the 2nd viewer also watches directly.
      ok(caio.via === 'p2p' && caio.frames > 30, 'Caio (2º) também assiste direto', JSON.stringify(caio));
      ok(await js(W[0], 'return !window.__bando.engine.sfuScreen'), 'nada sobe pro servidor de live');
      throw 'done';
    }

    ok(caio.via === 'sfu' && caio.sfu === 1 && caio.frames > 30, 'Caio (2º) assiste pelo servidor de live', JSON.stringify(caio));
    ok(await js(W[0], `return !!window.__bando.engine.sfuScreen`), 'a cópia pro servidor subiu quando o Caio pediu');
    const SDP_LINES = "const NL = String.fromCharCode(10); const sec = (sdp) => (sdp || '').split('m=').find((m) => m.startsWith('video')) || ''; const keep = (s) => s.split(NL).map((l) => l.trim()).filter((l) => /^a=(rtpmap|fmtp|mid)/.test(l)).slice(0, 12);";
    console.log('CODEC Caio', JSON.stringify(await js(W[2], SDP_LINES + " const pc = window.__bando.engine.sfu.pc; const c = []; (await pc.getStats()).forEach((s) => { if (s.type === 'codec') c.push(s.payloadType + ' ' + s.mimeType + ' ' + (s.sdpFmtpLine || '')); if (s.type === 'inbound-rtp' && s.kind === 'video') c.push('IN codecId=' + s.codecId); }); return { c, remote: keep(sec(pc.remoteDescription?.sdp)), local: keep(sec(pc.localDescription?.sdp)) };")));
    console.log('CODEC Ana', JSON.stringify(await js(W[0], SDP_LINES + " const pc = window.__bando.engine.sfu.pc; const c = []; (await pc.getStats()).forEach((s) => { if (s.type === 'codec') c.push(s.payloadType + ' ' + s.mimeType + ' ' + (s.sdpFmtpLine || '')); if (s.type === 'outbound-rtp' && s.kind === 'video') c.push('OUT codecId=' + s.codecId); }); return { c, local: keep(sec(pc.localDescription?.sdp)), remote: keep(sec(pc.remoteDescription?.sdp)) };")));
    console.log('DIAG Caio', JSON.stringify(await js(W[2], `const e = window.__bando.engine; const vids = [...document.querySelectorAll('.tile video')].map((v) => ({ src: !!v.srcObject, tracks: v.srcObject?.getTracks().map((t) => t.kind + ':' + t.readyState + ':muted=' + t.muted), rs: v.readyState, paused: v.paused, w: v.videoWidth })); const st = []; (await e.sfu.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') st.push({ bytes: s.bytesReceived, pkts: s.packetsReceived, lost: s.packetsLost, fr: s.framesReceived, fd: s.framesDecoded, kf: s.keyFramesDecoded, pli: s.pliCount, fir: s.firCount, nack: s.nackCount, dec: s.decoderImplementation, codec: s.codecId }); }); const ent = [...e.sfuStreams.values()].map((x) => ({ pending: x.pending, tracks: x.stream?.getTracks().map((t) => t.kind + ':' + t.readyState + ':' + t.muted) })); return { vids, st, ent, tiles: [...document.querySelectorAll('.tile')].map((t) => t.dataset.stats + '|' + (t.querySelector('.tile-body')?.dataset.kind || '')) }`)));
    console.log('DIAG Ana sfu', JSON.stringify(await js(W[0], `const e = window.__bando.engine; const o = []; for (const s of e.sfu?.pc?.getSenders() || []) { (await s.getStats()).forEach((x) => { if (x.type === 'outbound-rtp') o.push({ kind: x.kind, bytes: x.bytesSent, fe: x.framesEncoded, kf: x.keyFramesEncoded, pli: x.pliCount, impl: x.encoderImplementation, w: x.frameWidth, lim: x.qualityLimitationReason }); }); } return { o, pc: e.sfu?.pc?.connectionState }`)));
    await wait(2500);
    const sharerBadge = await js(W[0], `return document.querySelector('.tile .stats')?.textContent || ''`);
    const caioBadge = (await js(W[2], VIEW)).badge;
    ok(/\d+×\d+ · \d+fps/.test(sharerBadge) && !/0fps/.test(sharerBadge), 'selo de quem transmite mostra fps', sharerBadge);
    ok(/via servidor/.test(caioBadge) && !/\?×\?/.test(caioBadge), 'selo de quem assiste pelo servidor completo', caioBadge);

    // Caio stops watching: after 15 s the server copy comes down.
    await js(W[2], `document.querySelector('.tile [data-act="unwatch"]')?.click(); return 1`);
    await wait(20000);
    ok(await js(W[0], `return !window.__bando.engine.sfuScreen`), 'sem ninguém pelo servidor por 15 s, a cópia desce');
    const beto2 = await js(W[1], VIEW);
    await wait(3000);
    const beto3 = await js(W[1], VIEW);
    ok(beto3.frames > beto2.frames, 'Beto continua assistindo direto', `${beto2.frames} → ${beto3.frames}`);
  } catch (e) { if (e !== 'done') ok(false, 'roteiro', String(e).slice(0, 200)); }

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.log('FAIL entrar ' + String(e).slice(0, 200)); app.exit(1); });
