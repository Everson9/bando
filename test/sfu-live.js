// A live with two viewers in a 3-person call. Default: the SFU switched off on the three clients
// (settings.sfu = false), so the call is P2P and both viewers watch directly. EXPECT_SFU=1: the
// call is in SFU mode (3+ people, rtc.js), so both viewers pull the live from the SFU, published
// only while someone watches. No keyboard input at all — safe to run while the owner's Bando is open in a call.
// Needs the real server (only it has SFU keys). Run: npx electron test/sfu-live.js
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
app.commandLine.appendSwitch('enable-features', ['MediaFoundationH264Encoding', 'MediaFoundationH264CbpEncoding', 'UseMediaFoundationVideoEncodeAcceleratorForH264',
  'RtcHardwareVideoEncoding', 'MediaFoundationVideoEncodeAccelerator', 'PlatformH264Encoder', 'AllowWgcScreenCapturer'].join(','));
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = require('fs').readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});
const KIND = process.env.WINDOW ? 'window' : 'screen';
let animWin = null, testGuild = null;
ipcMain.handle('screen:sources', async () => screensFirst(await desktopCapturer.getSources({ types: [KIND], thumbnailSize: { width: 160, height: 90 } })).filter((s) => KIND === 'screen' || s.name === 'janela-teste-live').map((s) => ({ id: s.id, name: s.name, kind: KIND, thumb: s.thumbnail.toDataURL(), icon: null })));
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

function mk(name, x) {
  const ses = session.fromPartition('sfulive-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => { const s = await desktopCapturer.getSources({ types: [KIND] }); cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) }); });
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.EXPECT_SFU ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, process.env.EXPECT_SFU ? 1600 : 200)); });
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
    const r = await js(W[i], `const auth = await window.__bandoE2E.authKey(${JSON.stringify(u)}, ${JSON.stringify(pw)}); let r = await window.__bandoNet.request('auth:login', { username: ${JSON.stringify(u)}, auth }); if (!r.ok) r = await window.__bandoNet.request('auth:register', { username: ${JSON.stringify(u)}, auth, name: ${JSON.stringify(names[i])}, terms: true }); if (r.ok) { localStorage.setItem('bando.token', JSON.stringify(r.token)); localStorage.removeItem('bando.p2pViewers'); location.reload(); } return r.ok || r.error`);
    if (r !== true) throw new Error('entrar ' + u + ': ' + r);
    await wait(3500);
  }
  await wait(2000);
  try {
    const g = (testGuild = await js(W[0], `const g = (await window.__bandoNet.request('guild:create', { name: 'sfu live' })).guild; window.__bando.S.guilds.set(g.id, g); return g`));
    for (const w of W.slice(1)) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
    const room = g.channels.find((c) => c.type === 'voice').id;
    // Join through the app (same path as clicking the room), so its voice:update handlers run.
    for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; window.__bando.engine.settings.sfu = ${process.env.EXPECT_SFU ? 'true' : 'false'}; window.__bandoGo(${JSON.stringify(g.id)}); return 1`); }
    for (const w of W) { await js(w, `await window.__bandoJoinVoice(${JSON.stringify(room)}); window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`); await wait(2500); }
    await wait(4000);
    if (process.env.EXPECT_SFU) {
      for (let i = 0; i < 30 && !(await js(W[0], `const e = window.__bando.engine; return e.mode === 'sfu' && e.peers.size === 0`)); i++) await wait(500);
      ok(await js(W[0], `const e = window.__bando.engine; return !!e.roomId && e.mode === 'sfu' && e.peers.size === 0`), 'os três na call, pelo servidor de voz');
    } else ok(await js(W[0], `const e = window.__bando.engine; return !!e.roomId && e.mode === 'p2p' && e.peers.size === 2`), 'os três na call, direto');

    // The badges checked below are the technical ones ("Mostrar detalhes da live").
    for (const w of W) await js(w, "localStorage.setItem('bando.liveDetails', 'true'); return 1");
    if (process.env.GPU === '0') await js(W[0], 'window.__bando.engine.settings.liveGpu = false; return 1');
    if (process.env.WINDOW) {
      // The window to share runs in its own process (an app can't capture its own windows).
      animWin = require('child_process').spawn(process.execPath, [path.join(__dirname, '_anim-window.js')], { stdio: ['pipe', 'pipe', 'ignore'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'ELECTRON_RUN_AS_NODE')) });
      await new Promise((r) => { animWin.stdout.on('data', (d) => { if (String(d).includes('ready')) r(); }); setTimeout(r, 8000); });
      animWin.cmd = (c) => animWin.stdin.write(c + String.fromCharCode(10));
      await wait(1500);
      console.log('DBG windows', JSON.stringify((await desktopCapturer.getSources({ types: ['window'] })).map((s) => s.name).slice(0, 12)));
    }
    // EXPECT_SFU: log the raw SFU push/pull answers (sfu.js) to find why viewers decode 0 frames.
    if (process.env.EXPECT_SFU) for (const w of W) await js(w, 'window.__sfuDebug = true; return 1');
    // Ana goes live at the default quality.
    await js(W[0], `document.querySelector('[data-screen]').click(); return 1`);
    await wait(1500);
    if (process.env.WINDOW) { await js(W[0], "document.querySelector('[data-k=window]')?.click(); return 1"); await wait(600); await js(W[0], "document.querySelector('[data-s]')?.click(); return 1"); await wait(400); }
    await js(W[0], `document.querySelector('[data-go]').click(); return 1`);
    await wait(5000);
    ok(await js(W[0], `return !!window.__bando.engine.screen`), 'Ana está ao vivo');
    ok(await js(W[0], `return !window.__bando.engine.sfuMine?.scr`), 'sem ninguém assistindo, nada sobe pro servidor de live');

    await js(W[1], `document.querySelector('[data-act="watch"]').click(); return 1`);
    await wait(8000);
    const beto = await js(W[1], VIEW);
    if (process.env.WINDOW && animWin) {
      // Resize the shared window twice mid-live, then minimize and restore it.
      const size0 = beto.w;
      animWin.cmd('size 1400 820'); await wait(3000);
      animWin.cmd('size 700 900'); await wait(3000);
      const a = await js(W[1], VIEW); await wait(2000); const b = await js(W[1], VIEW);
      ok(b.frames > a.frames && b.w === size0, 'janela redimensionada: Beto segue recebendo, mesma resolução', `${a.frames}→${b.frames}, ${size0}→${b.w}`);
      animWin.cmd('min'); await wait(4000);
      animWin.cmd('restore'); await wait(4000);
      const c = await js(W[1], VIEW); await wait(2000); const d = await js(W[1], VIEW);
      ok(d.frames > c.frames && d.w === size0, 'janela minimizada e restaurada: imagem volta', `${c.frames}→${d.frames}, w ${d.w}`);
    }
    if (process.env.EXPECT_SFU) {
      ok(beto.via === 'sfu' && beto.sfu === 1 && beto.frames > 30, 'Beto (1º) assiste pelo servidor', JSON.stringify(beto));
      ok(await js(W[0], `return !!window.__bando.engine.sfuMine?.scr`), 'a live subiu pro servidor quando o Beto assistiu');
    } else {
      ok(beto.via === 'p2p' && beto.frames > 30, 'Beto (1º) assiste direto', JSON.stringify(beto));
      ok(await js(W[0], `return !window.__bando.engine.sfuMine?.scr`), 'call direta: nada sobe pro servidor');
    }

    await js(W[2], `document.querySelector('[data-act="watch"]').click(); return 1`);
    await wait(14000);
    const caio = await js(W[2], VIEW);
    if (!process.env.EXPECT_SFU) {
      // P2P call: the 2nd viewer also watches directly.
      ok(caio.via === 'p2p' && caio.frames > 30, 'Caio (2º) também assiste direto', JSON.stringify(caio));
      ok(await js(W[0], 'return !window.__bando.engine.sfuMine?.scr'), 'nada sobe pro servidor de live');
      throw 'done';
    }

    ok(caio.via === 'sfu' && caio.sfu === 1 && caio.frames > 30, 'Caio (2º) assiste pelo servidor de live', JSON.stringify(caio));
    ok(await js(W[0], `return !!window.__bando.engine.sfuMine?.scr`), 'a live segue no servidor com dois assistindo');
    const SDP_LINES = "const NL = String.fromCharCode(10); const sec = (sdp) => (sdp || '').split('m=').find((m) => m.startsWith('video')) || ''; const keep = (s) => s.split(NL).map((l) => l.trim()).filter((l) => /^a=(rtpmap|fmtp|mid)/.test(l)).slice(0, 12);";
    console.log('CODEC Caio', JSON.stringify(await js(W[2], SDP_LINES + " const pc = window.__bando.engine.sfu.pc; const c = []; (await pc.getStats()).forEach((s) => { if (s.type === 'codec') c.push(s.payloadType + ' ' + s.mimeType + ' ' + (s.sdpFmtpLine || '')); if (s.type === 'inbound-rtp' && s.kind === 'video') c.push('IN codecId=' + s.codecId); }); return { c, remote: keep(sec(pc.remoteDescription?.sdp)), local: keep(sec(pc.localDescription?.sdp)) };")));
    console.log('CODEC Ana', JSON.stringify(await js(W[0], SDP_LINES + " const pc = window.__bando.engine.sfuPub.pc; const c = []; (await pc.getStats()).forEach((s) => { if (s.type === 'codec') c.push(s.payloadType + ' ' + s.mimeType + ' ' + (s.sdpFmtpLine || '')); if (s.type === 'outbound-rtp' && s.kind === 'video') c.push('OUT codecId=' + s.codecId); }); return { c, local: keep(sec(pc.localDescription?.sdp)), remote: keep(sec(pc.remoteDescription?.sdp)) };")));
    console.log('DIAG Caio', JSON.stringify(await js(W[2], `const e = window.__bando.engine; const vids = [...document.querySelectorAll('.tile video')].map((v) => ({ src: !!v.srcObject, tracks: v.srcObject?.getTracks().map((t) => t.kind + ':' + t.readyState + ':muted=' + t.muted), rs: v.readyState, paused: v.paused, w: v.videoWidth })); const st = []; (await e.sfu.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'video') st.push({ bytes: s.bytesReceived, pkts: s.packetsReceived, lost: s.packetsLost, fr: s.framesReceived, fd: s.framesDecoded, kf: s.keyFramesDecoded, pli: s.pliCount, fir: s.firCount, nack: s.nackCount, dec: s.decoderImplementation, codec: s.codecId }); }); const ent = [...e.sfuStreams.values()].map((x) => ({ pending: x.pending, tracks: x.stream?.getTracks().map((t) => t.kind + ':' + t.readyState + ':' + t.muted) })); return { vids, st, ent, tiles: [...document.querySelectorAll('.tile')].map((t) => t.dataset.stats + '|' + (t.querySelector('.tile-body')?.dataset.kind || '')) }`)));
    console.log('DIAG Ana sfu', JSON.stringify(await js(W[0], `const e = window.__bando.engine; const o = []; for (const s of e.sfuPub?.pc?.getSenders() || []) { (await s.getStats()).forEach((x) => { if (x.type === 'outbound-rtp') o.push({ kind: x.kind, bytes: x.bytesSent, fe: x.framesEncoded, kf: x.keyFramesEncoded, pli: x.pliCount, impl: x.encoderImplementation, w: x.frameWidth, lim: x.qualityLimitationReason }); }); } return { o, pc: e.sfuPub?.pc?.connectionState }`)));
    await wait(2500);
    const sharerBadge = await js(W[0], `return document.querySelector('.tile .stats')?.textContent || ''`);
    const caioBadge = (await js(W[2], VIEW)).badge;
    ok(/\d+×\d+ · \d+fps/.test(sharerBadge) && !/(^|\D)0fps/.test(sharerBadge), 'selo de quem transmite mostra fps', sharerBadge);
    ok(/via servidor/.test(caioBadge) && !/\?×\?/.test(caioBadge), 'selo de quem assiste pelo servidor completo', caioBadge);

    // Caio stops watching: Beto still watches, so the live stays up and keeps reaching him.
    await js(W[2], `document.querySelector('.tile [data-act="unwatch"]')?.click(); return 1`);
    await wait(18000);
    ok(await js(W[0], `return !!window.__bando.engine.sfuMine?.scr`), 'Caio parou, Beto segue: a live continua no servidor');
    const beto2 = await js(W[1], VIEW);
    await wait(3000);
    const beto3 = await js(W[1], VIEW);
    ok(beto3.frames > beto2.frames, 'Beto continua assistindo pelo servidor', `${beto2.frames} → ${beto3.frames}`);
  } catch (e) { if (e !== 'done') ok(false, 'roteiro', String(e).slice(0, 200)); }

  try { animWin?.cmd?.('quit'); animWin?.kill?.(); } catch {}
  // Don't pile test bandos up on the real server: the owner leaving deletes it.
  for (const w of W) await js(w, 'await window.__bando.engine.leave(); return 1').catch(() => {});
  if (testGuild) await js(W[0], `return (await window.__bandoNet.request('guild:leave', { guildId: ${JSON.stringify(testGuild.id)} }))?.ok`).catch(() => {});
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.log('FAIL entrar ' + String(e).slice(0, 200)); app.exit(1); });
