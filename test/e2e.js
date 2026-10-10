// Dev-only smoke run: two windows (separate sessions) register, create/join a bando, chat,
// join voice with fake devices, turn on camera, and save screenshots. Run: npx electron test/e2e.js <outDir>
const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen, screensFirst } = require('./_quiet');
const path = require('path');
const fs = require('fs');

const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) || path.join(__dirname, 'shots');
fs.mkdirSync(out, { recursive: true });
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
// Same media switches as app/main.js (app/switches.js), so the live takes the same encoder path as
// the real app. FEAT=<Feature> adds one more feature on top (the last --enable-features wins).
require('./../app/switches').apply(app);
if (process.env.FEAT) app.commandLine.appendSwitch('enable-features', app.commandLine.getSwitchValue('enable-features') + ',' + process.env.FEAT);

ipcMain.handle('screen:sources', async () => {
  const s = screensFirst(await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } }));
  return s.map((x) => ({ id: x.id, name: x.name, kind: x.id.startsWith('screen') ? 'screen' : 'window', thumb: x.thumbnail.toDataURL(), icon: null }));
});
let pending = null;
ipcMain.handle('screen:select', (_, sel) => { pending = sel; });
ipcMain.handle('app:metrics', () => {
  const m = app.getAppMetrics();
  return { ramMB: Math.round(m.reduce((a, x) => a + x.memory.workingSetSize, 0) / 1024), cpu: Math.round(m.reduce((a, x) => a + x.cpu.percentCPUUsage, 0) * 10) / 10, processes: m.length };
});
const attentions = [];
ipcMain.on('app:attention', (e, d) => attentions.push({ who: e.sender === global.__A?.webContents ? 'A' : 'B', ...d }));
ipcMain.handle('update:state', () => ({ status: 'manual' }));
ipcMain.handle('update:check', () => ({ status: 'manual' }));
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
ipcMain.on('app:badge', () => {});
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.on('perf:boost', () => {});
// Real shortcut module (app/hotkeys.js) with a fake system listener; only window A talks to it.
const onlyA = (fn) => (e, ...a) => (e.sender === global.__A?.webContents ? fn(e, ...a) : null);
const hotkeys = require('../app/hotkeys').createHotkeys({
  ipcMain: { on: (ch, fn) => ipcMain.on(ch, onlyA(fn)), handle: (ch, fn) => ipcMain.handle(ch, onlyA(fn)) },
  globalShortcut: require('electron').globalShortcut, systemPreferences: null, platform: 'win32',
  send: (ev) => global.__A?.webContents.send('hotkey', ev),
  loadHook: () => ({ uIOhook: { on() {}, start() {}, stop() {} }, UiohookKey: require('uiohook-napi').UiohookKey }),
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Verdict: every check prints PASS/FAIL (WARN for soft ones that depend on outside services, like
// YouTube for the radio); the run exits 1 when a hard check fails, the flow throws or it hangs.
const results = [];
function check(name, ok, detail, soft = false) {
  results.push({ name, ok: !!ok, soft });
  console.log(`${ok ? 'PASS' : soft ? 'WARN' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
}
process.on('unhandledRejection', (e) => { console.log('FAIL flow aborted:', e?.stack || e); app.exit(1); });
setTimeout(() => { console.log('FAIL flow timed out'); app.exit(1); }, +(process.env.E2E_TIMEOUT_MS || 12 * 60 * 1000)).unref?.();
// Real overlay module, attached to window A.
let overlay = null;
app.whenReady().then(() => {
  overlay = require('../app/overlay').createOverlay({
    BrowserWindow, screen: require('electron').screen, getMain: () => global.__A,
    ipcMain: { on: (ch, fn) => ipcMain.on(ch, onlyA(fn)) },
    onPos: (p) => global.__A?.webContents.send('overlay:pos', p),
  });
});
function mk(name, x) {
  const ses = session.fromPartition('e2e-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  ses.setDisplayMediaRequestHandler(async (_, cb) => {
    const s = await desktopCapturer.getSources({ types: ['screen'] });
    cb({ video: s.find((x) => x.id === pending?.id) || pickScreen(s) });
  });
  const w = quietShow(new BrowserWindow(quiet({
    x, y: 20, width: 1280, height: 780, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] },
  })));
  w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= 2) console.log(`[${name}]`, msg); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`).catch((e) => { console.log('JS FAIL on', w === global.__A ? 'A' : 'B', ':', code.slice(0, 120).replace(/\s+/g, ' ')); throw e; });
async function shot(w, file) {
  await wait(400);
  const img = await w.webContents.capturePage();
  fs.writeFileSync(path.join(out, file), img.toPNG());
  console.log('shot', file);
}
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;
const click = (sel) => `document.querySelector(${JSON.stringify(sel)}).click();`;

app.whenReady().then(async () => {
  const sfx = Date.now().toString(36).slice(-5);
  const A = mk('A', 0), B = mk('B', 640); global.__A = A;
  await wait(2500);
  // SERVER=http://localhost:8799 runs the whole flow against a local "wrangler dev" hub.
  if (process.env.SERVER) {
    for (const w of [A, B]) await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(process.env.SERVER)})); location.reload();`).catch(() => {});
    await wait(3000);
  }
  await shot(A, '01-auth.png');

  for (const [w, u, n] of [[A, 'ana_' + sfx, 'Ana'], [B, 'beto_' + sfx, 'Beto']]) {
    await js(w, `${type('[name=name]', n)} ${type('[name=username]', u)} ${type('[name=password]', 'senha123')} document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(2500);
  await shot(A, '02-home-empty.png');

  await js(A, `${click('[data-create]')}`);
  await wait(400);
  await js(A, `${type('.modal [name=name]', 'Os Brabos')} document.querySelector('.modal form').requestSubmit();`);
  await wait(1500);
  await shot(A, '03-invite.png');
  const code = await js(A, `return document.querySelector('.invite-code code').textContent`);
  check('register + create bando (invite code)', !!code, code);
  await js(A, `document.querySelector('.overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);

  await js(B, `${click('[data-join]')}`);
  await wait(400);
  await js(B, `${type('.modal [name=code]', code)} document.querySelector('.modal form').requestSubmit();`);
  await wait(1500);

  await js(A, `${type('#composer', 'Fala galera! **Bem-vindos** ao bando 🔥 olha isso: https://example.com')} document.querySelector('[data-send]').click();`);
  await wait(600);
  await js(B, `${type('#composer', 'Chegueeei. Bora jogar hoje?')} document.querySelector('[data-send]').click();`);
  await wait(600);
  await js(A, `${type('#composer', 'Bora! Entra na Resenha que vou abrir a live')} document.querySelector('[data-send]').click();`);
  await wait(500);
  await js(B, `${type('#composer', 'digitando...')} `);
  await wait(800);
  await shot(A, '04-chat.png');
  // Tall 300x600 photo as avatar: must go up as a 256x256 WebP and render as a circle of the avatar's size.
  const avatar = await js(A, `
    const c = document.createElement('canvas'); c.width = 300; c.height = 600; const x = c.getContext('2d');
    x.fillStyle = '#5AD7F2'; x.fillRect(0, 0, 300, 600); x.fillStyle = '#F25AA8'; x.fillRect(0, 150, 300, 300);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    document.querySelector('[data-settings]').click(); await new Promise((r) => setTimeout(r, 400));
    const up = await (async () => { const inp = window.__bando; return null; })();
    const file = new File([blob], 'alta.png', { type: 'image/png' });
    const res = await window.__bandoUpload(file, { square: 256 });
    await window.__bandoNet.request('profile:update', { avatar: res.url });
    const img = new Image(); img.src = window.__bando.S.server + res.url; await img.decode();
    document.querySelector('.overlay')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 800));
    const av = document.querySelector('.user-panel .avatar'), im = av.querySelector('img');
    const a = av.getBoundingClientRect(), b = im?.getBoundingClientRect();
    return { url: res.url, type: res.type, size: res.size, w: img.naturalWidth, h: img.naturalHeight, avatarBox: [Math.round(a.width), Math.round(a.height)], imgBox: b && [Math.round(b.width), Math.round(b.height)] };`);
  check('avatar 256x256 webp, round at avatar size', avatar.type === 'image/webp' && avatar.w === 256 && avatar.h === 256 && avatar.imgBox && avatar.imgBox[0] === avatar.avatarBox[0] && avatar.imgBox[1] === avatar.avatarBox[1], avatar);
  // Rename a channel (admin A) and silence it on B: B gets the new name, and no popup from it.
  const renamed = await js(A, `const g = [...window.__bando.S.guilds.values()][0]; const ch = g.channels.find((c) => c.name === 'memes'); return await window.__bandoNet.request('channel:rename', { guildId: g.id, channelId: ch.id, name: 'Zoeira Total' });`);
  await wait(600);
  const bSees = await js(B, `return [...document.querySelectorAll('[data-c] .name')].map((x) => x.textContent).join(',')`);
  check('channel rename reaches B', renamed?.ok !== false && /zoeira/i.test(bSees), { renamed, bSees });
  await js(B, `const g = [...window.__bando.S.guilds.values()][0]; const ch = g.channels.find((c) => c.name === 'zoeira-total'); localStorage.setItem('bando.mutedChannels', JSON.stringify([ch.id])); return 1;`);
  attentions.length = 0;
  await js(A, `const g = [...window.__bando.S.guilds.values()][0]; const z = g.channels.find((c) => c.name === 'zoeira-total'); const geral = g.channels.find((c) => c.name === 'geral'); await window.__bandoNet.request('msg:send', { channelId: z.id, content: 'silenciado?' }); await window.__bandoNet.request('msg:send', { channelId: geral.id, content: 'oi geral' }); return 1;`);
  await wait(800);
  const attB = attentions.filter((x) => x.who === 'B').map((x) => x.body);
  check('silenced channel sends no popup to B', !attB.some((b) => String(b).includes('silenciado')), attB);
  await shot(B, '04c-silenced.png');

  if (process.env.SFU) { // force B to watch through the SFU
    await js(B, `localStorage.setItem('bando.p2pViewers', '0'); location.reload();`).catch(() => {});
    await wait(4000);
    await js(B, `window.__sfuDebug = true;`);
  }
  // The live stats lines below are the technical ones ("Mostrar detalhes da live").
  for (const w of [A, B]) await js(w, `localStorage.setItem('bando.liveDetails', 'true');`);
  if (process.env.GPU === '0') await js(A, `window.__bando.engine.settings.liveGpu = false;`);
  if (process.env.GPU === '1') await js(A, `window.__bando.engine.settings.liveGpu = true;`);
  // voice: both join "Resenha" (A without AI denoise so the fake beep isn't scrubbed; gate stays on)
  await js(A, `window.__bando.engine.settings.noise = 'off'; window.__bando.engine.settings.gate = true;`);
  await js(A, `[...document.querySelectorAll('[data-v]')][0].click();`);
  await wait(2500);
  // "Chamar a galera": A (in the call) pings; B is online but outside the call, so B gets a modal.
  const summon = await js(A, `return await new Promise((r) => window.__bandoNet.emit('voice:summon', {}, r))`);
  console.log('SUMMON from A:', JSON.stringify(summon));
  await wait(800);
  await shot(B, '04b-summon.png');
  const summonModal = await js(B, `const m = [...document.querySelectorAll('.ring-card h2')].map((x) => x.textContent); document.querySelector('.ring-card [data-no]')?.click(); return JSON.stringify(m);`);
  check('summon: B (outside the call) gets the modal', JSON.parse(summonModal).length > 0, { summon, summonModal });
  await js(B, `[...document.querySelectorAll('[data-v]')][0].click();`);
  await wait(5000);
  await shot(A, '05-call-avatars.png');
  const audioDiag = `const out=[]; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); let inA=0, outA=0; st.forEach(s => { if (s.type==='inbound-rtp' && s.kind==='audio') inA += s.bytesReceived; if (s.type==='outbound-rtp' && s.kind==='audio') outA += s.bytesSent; }); out.push({ conn: p.pc.connectionState, sig: p.pc.signalingState, inAudioKB: Math.round(inA/1024), outAudioKB: Math.round(outA/1024), els: p.audioEls.size, paused: [...p.audioEls.values()].map(e=>e.paused), muted: [...p.audioEls.values()].map(e=>e.muted) }); } return out;`;
  const lr = `const p = [...window.__bando.engine.peers.values()][0]; const st = [...p.streams.values()].find(x => x.getAudioTracks().length); const ctx = new AudioContext(); const src = ctx.createMediaStreamSource(st); const sp = ctx.createChannelSplitter(2); src.connect(sp); const an = [0,1].map(i => { const a = ctx.createAnalyser(); a.fftSize = 2048; sp.connect(a, i); return a; }); const tot=[0,0]; for (let k=0;k<20;k++){ await new Promise(r=>setTimeout(r,100)); an.forEach((a,i)=>{ const b=new Float32Array(2048); a.getFloatTimeDomainData(b); let s=0; for (const v of b) s+=v*v; tot[i]+=Math.sqrt(s/2048); }); } ctx.close(); return { left: +(tot[0]/20).toFixed(4), right: +(tot[1]/20).toFixed(4), channels: st.getAudioTracks()[0].getSettings().channelCount };`;
  // Default Ctrl+Shift+M through the shortcut module (auto-repeat ignored, plain M ignored)
  for (const down of [true, true, false]) hotkeys.inject('key', { keycode: 50, ctrlKey: true, shiftKey: true, down });
  hotkeys.inject('key', { keycode: 50, down: true }); hotkeys.inject('key', { keycode: 50, down: false });
  await wait(300);
  const hkMuted = await js(A, 'return window.__bando.engine.muted');
  check('global hotkey Ctrl+Shift+M mutes (repeat and plain M ignored)', hkMuted === true, hkMuted);
  hotkeys.inject('key', { keycode: 50, ctrlKey: true, shiftKey: true, down: true }); hotkeys.inject('key', { keycode: 50, down: false });
  await wait(300);
  // Record push-to-talk = Mouse 4 through the real Atalhos tab, then use it
  await js(A, `document.querySelector('[data-settings]').click()`); await wait(300);
  await js(A, `document.querySelector('[data-tab=atalhos]').click()`); await wait(500);
  await js(A, `document.querySelector('[data-rec=ptt]').click()`); await wait(400);
  await shot(A, '10b-keys-recording.png');
  hotkeys.inject('mouse', { button: 4, down: true }); await wait(400);
  await shot(A, '10c-keys.png');
  const pttRec = await js(A, `return JSON.parse(localStorage.getItem('bando.hotkeys') || '{}').ptt`);
  check('Atalhos tab records push-to-talk = Mouse 4', !!pttRec, pttRec);
  // same button for another action is refused
  await js(A, `document.querySelector('[data-rec=leave]').click()`); await wait(300);
  hotkeys.inject('mouse', { button: 4, down: true }); await wait(400);
  const clash = await js(A, `return !JSON.parse(localStorage.getItem('bando.hotkeys') || '{}').leave && [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('já é o atalho'))`);
  check('same key for another action is refused', clash === true, clash);
  await js(A, `document.querySelector('.overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await js(A, `window.__bando.engine.setInputMode('ptt'); return 1`);
  const micOn = `return window.__bando.engine.mic.getAudioTracks()[0].enabled`;
  const ptt = [await js(A, micOn)];
  hotkeys.inject('mouse', { button: 4, down: true }); await wait(100); ptt.push(await js(A, micOn));
  hotkeys.inject('mouse', { button: 4, down: false }); await wait(80); ptt.push(await js(A, micOn));
  await wait(300); ptt.push(await js(A, micOn));
  await js(A, `window.__bando.engine.setMuted(true); return 1`);
  hotkeys.inject('mouse', { button: 4, down: true }); await wait(100); ptt.push(await js(A, micOn));
  hotkeys.inject('mouse', { button: 4, down: false });
  await js(A, `window.__bando.engine.setMuted(false); window.__bando.engine.setInputMode('voice'); return 1`);
  check('push-to-talk mic [idle, held, released+80ms, released+380ms, held-but-muted]', JSON.stringify(ptt) === '[false,true,true,false,false]', ptt);
  // Bando window focused: the system listener may miss keys, the window's own key events must work.
  const key = (type, code, mods = {}) => `document.dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', bubbles: true, cancelable: true, ...${JSON.stringify(mods)} }));`;
  await js(A, `localStorage.setItem('bando.hotkeys', JSON.stringify({ ...JSON.parse(localStorage.getItem('bando.hotkeys') || '{}'), mute: { k: 3640, label: 'Alt Gr' } })); return 1`);
  const m0 = await js(A, 'return window.__bando.engine.muted');
  await js(A, key('keydown', 'ControlLeft', { ctrlKey: true }) + key('keydown', 'AltRight', { ctrlKey: true, altKey: true }) + key('keyup', 'ControlLeft', { altKey: true }) + key('keyup', 'AltRight') + ' return 1');
  hotkeys.inject('key', { keycode: 3640, ctrlKey: true, altKey: true, down: true }); hotkeys.inject('key', { keycode: 3640, down: false }); // same press seen by the listener too
  await wait(300);
  const m1 = await js(A, 'return window.__bando.engine.muted');
  await wait(300);
  const m2 = await js(A, 'return window.__bando.engine.muted');
  check('AltGr in the focused window toggles mute once (listener echo ignored)', m1 === !m0 && m2 === m1, { before: m0, after: m1, later: m2 });
  await js(A, `if (window.__bando.engine.muted) window.__bando.engine.setMuted(false); return 1`);
  // record from the window: Gravar -> press V in the window
  await js(A, `document.querySelector('[data-settings]').click()`); await wait(300);
  await js(A, `document.querySelector('[data-tab=atalhos]').click()`); await wait(500);
  await js(A, `document.querySelector('[data-rec=leave]').click()`); await wait(300);
  await js(A, key('keydown', 'KeyV') + key('keyup', 'KeyV') + ' return 1');
  await wait(500);
  const recLeave = await js(A, `return JSON.stringify(JSON.parse(localStorage.getItem('bando.hotkeys') || '{}').leave)`);
  check('record a shortcut from a key in the window (V)', !!JSON.parse(recLeave || 'null'), recLeave);
  await js(A, `localStorage.setItem('bando.hotkeys', JSON.stringify({ ...JSON.parse(localStorage.getItem('bando.hotkeys')), leave: null })); document.querySelector('.overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return 1`);
  // Overlay: A in the call, another window in front -> list shows; A in front -> hidden.
  B.focus(); await wait(200); overlay.onMainFocus(); await wait(1200);
  const ow = overlay.window();
  const ovA = ow && !ow.isDestroyed() ? { visible: ow.isVisible(), rows: await ow.webContents.executeJavaScript('document.querySelectorAll(".p").length'), names: await ow.webContents.executeJavaScript('[...document.querySelectorAll(".name")].map((x) => x.textContent).join(",")'), bounds: ow.getBounds() } : null;
  if (ow?.isVisible()) fs.writeFileSync(path.join(out, '05z-overlay.png'), (await ow.webContents.capturePage()).toPNG());
  A.focus(); await wait(200); overlay.onMainFocus(); await wait(300);
  await js(A, `localStorage.setItem('bando.hotkeys', JSON.stringify({ ...JSON.parse(localStorage.getItem('bando.hotkeys') || '{}'), overlay: { k: 67, label: 'F9' } })); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F9', bubbles: true })); document.dispatchEvent(new KeyboardEvent('keyup', { code: 'F9', bubbles: true })); return 1`);
  await wait(200);
  const ovToggle = await js(A, `return localStorage.getItem('bando.overlay')`);
  check('overlay toggle shortcut turns the overlay off', ovToggle === 'false', ovToggle);
  await js(A, `localStorage.setItem('bando.overlay', 'true'); return 1`);
  const ovFront = !!overlay.window()?.isVisible();
  check('overlay shows the call with another window in front', !!ovA?.visible && ovA.rows >= 1, ovA);
  check('overlay hidden with Bando in front', !ovFront, ovFront);
  // Sobreposição tab: preview with Bando in front, bigger size, drag-to-position (Pronto saves it)
  await js(A, "document.querySelector('[data-settings]').click()"); await wait(300);
  await js(A, "document.querySelector('[data-tab=sobreposicao]').click()"); await wait(400);
  await shot(A, '10d-overlay-tab.png');
  await js(A, "const r = document.querySelector('[data-r=overlayScale]'); r.value = 150; r.dispatchEvent(new Event('input')); document.querySelector('[data-preview]').click(); return 1");
  await wait(800);
  const pv = overlay.window();
  check('overlay preview shows with Bando in front', !!pv?.isVisible(), { bounds: pv?.getBounds() });
  await js(A, "document.querySelector('[data-arrange]').click(); return 1");
  await wait(1000);
  const aw = overlay.window();
  const arr = { visible: !!aw?.isVisible(), mode: await aw.webContents.executeJavaScript("document.body.classList.contains('arrange')") };
  aw.setPosition(400, 300); await wait(200);
  await js(A, "window.__bando.engine.speaking.add('me'); window.__bando.engine.dispatchEvent(new Event('speaking')); return 1"); await wait(300); // redraw request mid-drag
  const midDrag = aw.getBounds();
  fs.writeFileSync(path.join(out, '10e-overlay-arrange.png'), (await aw.webContents.capturePage()).toPNG());
  await aw.webContents.executeJavaScript("document.getElementById('done').click()");
  await wait(600);
  const afterDone = overlay.window()?.getBounds();
  check('overlay arrange: drag survives a redraw and Pronto keeps 400,300', arr.visible && arr.mode && midDrag.x === 400 && midDrag.y === 300 && afterDone?.x === 400 && afterDone?.y === 300, { arr, midDrag, afterDone });
  console.log('OVERLAY saved:', await js(A, "return localStorage.getItem('bando.overlayCorner') + ' ' + localStorage.getItem('bando.overlayPos')"));
  await js(A, "localStorage.setItem('bando.overlayScale', '100'); localStorage.setItem('bando.overlayCorner', JSON.stringify('tl')); localStorage.removeItem('bando.overlayPos'); document.querySelector('.overlay')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return 1");
  await wait(5500);
  const hears = await js(B, lr);
  check('B hears A', hears.left > 0.001 || hears.right > 0.001, hears);
  const vol = `const e = window.__bando.engine; const p = [...e.peers.values()][0]; e.setUserVolume(p.userId, 0); const at0 = [...p.audioEls.values()].map(x => x.volume); e.setUserVolume(p.userId, 1.6); const el = [...p.audioEls.values()][0]; const boost = { muted: el.muted, gain: el.boost?.gain.gain.value, ctx: e.playCtx?.state }; e.setUserVolume(p.userId, 1); return { userId: !!p.userId, volumesAt0: at0, boost, back: { muted: el.muted, vol: el.volume, boosted: !!el.boost } };`;
  console.log('VOLUME B->A:', JSON.stringify(await js(B, vol)), 'A->B:', JSON.stringify(await js(A, vol)));
  console.log('AUDIO A:', JSON.stringify(await js(A, audioDiag)));
  console.log('AUDIO B:', JSON.stringify(await js(B, audioDiag)));
  // server link drops (deploy/blip): the call must keep going on the same peer connection
  await js(B, `window.__pcRef = [...window.__bando.engine.peers.values()][0].pc; window.__inBefore = 0; (await window.__pcRef.getStats()).forEach(s => { if (s.type === 'inbound-rtp' && s.kind === 'audio') window.__inBefore = s.bytesReceived; }); return 1;`);
  await js(B, `window.__raw = []; const ws = window.__bandoNet.ws; const orig = ws.onmessage; ws.onmessage = (e) => { window.__raw.push(String(e.data).slice(0, 70)); orig(e); }; return 1;`);
  await js(A, `window.__rawA = []; return 1;`);
  await js(B, `window.__vu = []; window.__bandoNet.on('voice:update', (d) => window.__vu.push(d.participants.length + '@' + (Date.now() % 100000))); window.__bandoNet.on('voice:peer-joined', () => window.__vu.push('joined@' + (Date.now() % 100000))); return 1;`);
  await js(A, `window.__bandoNet.ws.close(); return 1;`);
  await wait(6000);
  const reconn = await js(B, `const e = window.__bando.engine; const p = [...e.peers.values()]; let inNow = 0; (await p[0].pc.getStats()).forEach(s => { if (s.type === 'inbound-rtp' && s.kind === 'audio') inNow = s.bytesReceived; }); return { peers: p.length, samePc: p[0].pc === window.__pcRef, conn: p[0].pc.connectionState, audioKBsince: Math.round((inNow - window.__inBefore) / 1024), inRoom: (window.__bando.S.voice[e.roomId] || []).length };`);
  check('server link drop: call keeps the same peer connection with audio', reconn.peers === 1 && reconn.samePc && reconn.conn === 'connected' && reconn.audioKBsince > 0, reconn);
  console.log('RECONNECT B raw:', JSON.stringify(await js(B, `return window.__raw.filter(x => !x.includes('"ack"'))`)), 'B ws state:', await js(B, `return window.__bandoNet.ws.readyState + ' connected=' + window.__bandoNet.connected`), 'B list:', JSON.stringify(await js(B, `const e = window.__bando.engine; return (window.__bando.S.voice[e.roomId] || []).map(p => p.socketId)`)), 'A:', JSON.stringify(await js(A, `const e = window.__bando.engine; return { room: !!e.roomId, net: window.__bandoNet.connected, me: window.__bandoNet.id, list: (window.__bando.S.voice[e.roomId] || []).map(p => p.socketId), peers: [...e.peers.keys()] }`)));
  // The reconnecting side used to keep a 20 s 'orphan' timer on friends whose socket never changed and drop them.
  await js(A, `window.__pcA = [...window.__bando.engine.peers.values()][0]?.pc; return 1;`);
  await wait(23000);
  const after23 = await js(A, `const p = [...window.__bando.engine.peers.values()]; return { peers: p.length, samePc: p[0]?.pc === window.__pcA, conn: p[0]?.pc.connectionState };`);
  check('23 s after reconnect the friend is still there (no orphan drop)', after23.peers === 1 && after23.samePc && after23.conn === 'connected', after23);
  console.log('mic chain:', JSON.stringify(await js(A, `const e = window.__bando.engine; return { processed: !!e.mic?.release && e.mic.getAudioTracks()[0]?.label === '', wasmKB: Math.round((e.rnnoiseWasm?.byteLength || 0) / 1024), ctx: e.procCtx?.state, rate: e.procCtx?.sampleRate, noise: e.settings.noise, gate: e.settings.gate }`)));

  // Rádio: A queues a video; both should be playing it in sync
  await js(A, `document.querySelector('[data-a="music"]').click()`);
  await wait(500);
  await js(A, `document.querySelector('[data-url]').value = 'billie jean'; document.querySelector('[data-madd]').requestSubmit();`);
  await wait(7000);
  await js(A, `document.querySelector('[data-url]').value = 'bohemian rhapsody'; document.querySelector('[data-madd]').requestSubmit();`);
  await wait(400);
  await shot(A, '05a-music-busy.png');
  await wait(2200);
  await js(A, `document.querySelector('[data-url]').value = 'evidencias chitaozinho'; document.querySelector('[data-madd]').requestSubmit();`);
  await wait(2500);
  await js(A, `document.querySelector('.music-q').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
  await shot(A, '05b-music.png');
  const queue = await js(A, `return (window.__bando.music.state?.queue || []).map(q => q.title)`);
  check('radio: songs queued (YouTube search)', queue.length >= 1, queue, true);
  await js(A, `document.querySelectorAll('[data-mdown]')[0]?.click()`);
  await wait(1200);
  console.log('QUEUE after move:', JSON.stringify(await js(A, `return (window.__bando.music.state?.queue || []).map(q => q.title)`)));
  const mus = `const m = window.__bando.music; return { title: m.state?.current?.title, ready: m.ready, t: Math.round(m.t * 10) / 10, d: Math.round(m.d) };`;
  const musA = await js(A, mus), musB = await js(B, mus);
  check('radio: A and B on the same song, in sync', !!musA.title && musA.title === musB.title && Math.abs(musA.t - musB.t) < 3, { A: musA, B: musB }, true);
  // Repeat button: off -> queue -> this song; B sees the mode too.
  await js(A, `document.querySelector('[data-mloop]')?.click()`);
  await wait(1000);
  const loopA = await js(A, `const b = document.querySelector('[data-mloop]'); return { loop: window.__bando.music.state?.loop, active: b?.classList.contains('active'), title: b?.title }`);
  const loopB = await js(B, `return window.__bando.music.state?.loop`);
  check('radio: repeat button turns on "repeat the queue" for everyone', loopA.loop === 'all' && loopA.active && loopB === 'all', { loopA, loopB });
  await js(A, `document.querySelector('[data-mloop]')?.click()`);
  await wait(1000);
  await shot(A, '05c-music-repeat-one.png');
  check('radio: second click repeats this song', (await js(A, `return window.__bando.music.state?.loop`)) === 'one');
  await js(A, `document.querySelector('[data-mstop]')?.click(); document.querySelector('[data-a="music"]').click();`);
  // bando media: A uploads an emote, a sticker and a 1s sound through the real API
  const media = await js(A, `
    const S = window.__bando.S; const g = [...S.guilds.values()][0];
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#C8F25A'; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill(); x.fillStyle = '#101208'; x.font = 'bold 30px sans-serif'; x.fillText('B', 22, 43);
    const png = await new Promise((r) => c.toBlob(r, 'image/png'));
    const up = async (blob, name, type) => (await fetch(S.server + '/upload', { method: 'POST', headers: { 'x-token': S.token, 'x-filename': name, 'content-type': type }, body: blob })).json();
    const sr = 22050, n = sr; const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf); const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / sr * 2 * Math.PI * 440) * 8000, true);
    const net = (t, d) => new Promise((r) => window.__bandoNet.emit(t, d, r));
    const e = await net('media:add', { guildId: g.id, kind: 'emote', name: 'bandinho', url: (await up(png, 'b.png', 'image/png')).url });
    const st = await net('media:add', { guildId: g.id, kind: 'sticker', name: 'Bandinho', url: (await up(png, 's.png', 'image/png')).url });
    const so = await net('media:add', { guildId: g.id, kind: 'sound', name: 'bip', emoji: '📢', dur: 1, url: (await up(new Blob([buf], { type: 'audio/wav' }), 'bip.wav', 'audio/wav')).url });
    return { emote: e.ok, sticker: st.ok, sound: so.ok, stickerId: st.item?.id, soundId: so.item?.id, err: [e.error, st.error, so.error].filter(Boolean) };`);
  check('bando media: emote, sticker and sound uploaded', media.emote && media.sticker && media.sound, media);
  await js(A, `document.querySelector('[data-board]')?.click()`);
  await wait(600);
  await shot(A, '05e-soundboard.png');
  await js(A, `document.querySelector('.board-btn')?.click()`);
  await wait(1200);
  await shot(B, '05f-sound-bubble.png');
  check('soundboard: B sees the sound', await js(B, `return !!document.querySelector('.sound-bubble') || [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('bip'))`));
  await js(A, `document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  // chat commands: B goes to #geral (still in the call), types "/" then "/tocar ..."
  await js(B, `document.querySelector('[data-c]').click()`);
  await wait(1200);
  await js(B, `${type('#composer', '/')}`);
  await wait(400);
  await shot(B, '05c-commands.png');
  await js(B, `${type('#composer', '/tocar never gonna give you up')} document.querySelector('#composer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
  await wait(5000);
  await shot(B, '05d-command-reply.png');
  const cmdMusic = await js(A, `return window.__bando.music.state?.current?.title || null`);
  check('chat command /tocar plays on A', !!cmdMusic, cmdMusic, true);
  await js(B, `${type('#composer', '/parar')} document.querySelector('#composer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
  await wait(600);
  await js(B, `${type('#composer', 'olha o :bandinho: kkk')} document.querySelector('#composer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
  await wait(500);
  await js(B, `${type('#composer', ':bandinho:')} document.querySelector('#composer').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
  await wait(500);
  await js(B, `document.querySelector('[data-emoji]').click()`);
  await wait(400);
  await js(B, `document.querySelector('.picker [data-tab="sticker"]').click()`);
  await wait(400);
  await shot(B, '05g-picker-stickers.png');
  await js(B, `document.querySelector('.picker [data-st]').click()`);
  await wait(1000);
  await shot(B, '05h-chat-media.png');
  const chatMedia = await js(B, `const box = document.querySelector('#messages'); return box ? { emotes: box.querySelectorAll('img.emote').length, jumbo: box.querySelectorAll('.body.jumbo').length, stickers: box.querySelectorAll('img.sticker').length } : 'B not in chat'`);
  check('chat: emote, jumbo emote and sticker render (B, in #geral; A is on the call stage)', chatMedia.emotes >= 1 && chatMedia.jumbo >= 1 && chatMedia.stickers >= 1, chatMedia);
  await wait(800);
  await js(B, `[...document.querySelectorAll('[data-v]')][0].click()`);
  await wait(1500);
  await js(B, `${click('[data-cam]')}`);
  await wait(2500);
  await shot(B, '06a-cam-picker.png');
  await js(B, `document.querySelector('.modal [data-go]').click()`);
  await wait(3000);
  console.log('AUDIO after cam B:', JSON.stringify(await js(B, audioDiag)));
  await wait(4000);
  await shot(A, '06-call-camera.png');

  // screen share from A at the default preset
  await js(A, `${click('[data-screen]')}`);
  await wait(1500);
  await shot(A, '07-picker.png');
  await js(A, `document.querySelector('[data-p="${process.env.PRESET || '720p60'}"]').click(); document.querySelector('[data-go]').click();`);
  await wait(5000);
  await shot(B, '08a-viewer-card.png');
  const outBefore = await js(A, `let n=0; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type==='outbound-rtp' && s.kind==='video' && s.frameWidth >= 1280) n += s.framesEncoded || 0; }); } return n;`);
  await js(B, `document.querySelector('[data-act="watch"]').click()`);
  await wait(8000);
  await shot(B, '08-viewer-live.png');
  // focus switching: click each tile in turn, then check nothing spills outside the stage
  for (let k = 0; k < 3; k++) { await js(B, `const t = [...document.querySelectorAll('#stage .tile')]; t[${k} % t.length]?.click();`); await wait(500); }
  check('focus switching keeps tiles inside the stage', !await js(B, `const st = document.querySelector('#stage').getBoundingClientRect(); return [...document.querySelectorAll('#stage .tile')].some((t) => { const r = t.getBoundingClientRect(); return r.left < st.left - 1 || r.right > st.right + 1; });`));
  await shot(B, '08z-focus-switch.png');
  if (process.env.GPU === '1') {
    console.log('GPU A:', JSON.stringify(await js(A, `const e = window.__bando.engine; const t = e.screen?.getVideoTracks()[0]; const out = []; for (const p of e.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type === 'outbound-rtp' && s.kind === 'video') out.push({ enc: s.encoderImplementation, fe: s.framesEncoded, fs: s.framesSent, w: s.frameWidth, lim: s.qualityLimitationReason }); if (s.type === 'media-source' && s.kind === 'video') out.push({ src: true, frames: s.frames, w: s.width, fps: s.framesPerSecond }); }); for (const tr of p.pc.getTransceivers()) out.push({ mid: tr.mid, dir: tr.direction, cur: tr.currentDirection, kind: tr.sender.track?.kind, sendTrack: tr.sender.track === t }); } return { track: t && { ctor: t.constructor.name, state: t.readyState, muted: t.muted, settings: t.getSettings() }, out };`)));
    console.log('GPU B:', JSON.stringify(await js(B, `const e = window.__bando.engine; const out = []; for (const p of e.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type === 'inbound-rtp' && s.kind === 'video') out.push({ fr: s.framesReceived, fd: s.framesDecoded, w: s.frameWidth, kb: Math.round(s.bytesReceived / 1024), dec: s.decoderImplementation }); }); } return out;`)));
  }
  const viewer = await js(B, `const e = window.__bando.engine; const v = document.querySelector('.tile video'); const q = v?.getVideoPlaybackQuality?.(); return { sfuStreams: [...e.sfuStreams.values()].map(x => ({ pending: x.pending, tracks: x.stream?.getTracks().map(t => t.kind + ':' + t.readyState) })), watchState: e.watchState, video: v ? { w: v.videoWidth, h: v.videoHeight, frames: q?.totalVideoFrames } : null }`);
  check('viewer B gets the live video', viewer.video?.w > 0 && viewer.video.frames > 0, viewer);
  if (process.env.SFU) { await wait(10000); console.log('VIEWER +10s:', JSON.stringify(await js(B, `const e = window.__bando.engine; const v = document.querySelector('.tile video'); const q = v?.getVideoPlaybackQuality?.(); return { sfu: [...e.sfuStreams.values()].map(x => ({ pending: x.pending, tracks: x.stream?.getTracks().map(t => t.kind + ':' + t.readyState + ':' + t.muted) })), pc: e.sfu?.pc?.connectionState, ice: e.sfu?.pc?.iceConnectionState, video: v ? { w: v.videoWidth, h: v.videoHeight, frames: q?.totalVideoFrames, src: !!v.srcObject } : null }`))); await shot(B, '08c-viewer-sfu.png'); }
  if (process.env.SFU) console.log('SFU inbound raw:', JSON.stringify(await js(B, `const e = window.__bando.engine; const out = []; (await e.sfu.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp') out.push({ kind: s.kind, bytes: s.bytesReceived, fd: s.framesDecoded, fps: s.framesPerSecond, w: s.frameWidth, mid: s.mid, trackId: s.trackIdentifier }); }); const st = [...e.sfuStreams.values()][0]?.stream?.getVideoTracks()[0]; let sel = []; if (st) (await e.sfu.pc.getStats(st)).forEach((s) => { if (s.type === 'inbound-rtp') sel.push({ kind: s.kind, bytes: s.bytesReceived, fd: s.framesDecoded, w: s.frameWidth }); }); return { all: out, selected: sel, trackSettings: st?.getSettings(), trackId: st?.id }`)));
  console.log('SHARER sfu:', JSON.stringify(await js(A, `const e = window.__bando.engine; return e.sfuScreen ? { session: e.sfuScreen.session.slice(0, 8), video: e.sfuScreen.video } : null`)));
  const outAfter = await js(A, `let n=0; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type==='outbound-rtp' && s.kind==='video' && s.frameWidth >= 1280) n += s.framesEncoded || 0; }); } return n;`);
  check('sharer encodes the live once B watches', outAfter > outBefore, { before: outBefore, after: outAfter });
  await shot(A, '09-sharer.png');
  const stats = await js(B, `return [...document.querySelectorAll('.stats')].map(e => e.textContent)`);
  console.log('viewer stats:', JSON.stringify(stats));
  const myStats = await js(A, `return [...document.querySelectorAll('.stats')].map(e => e.textContent)`);
  console.log('sharer stats:', JSON.stringify(myStats));
  console.log('VIEWERS badge A:', JSON.stringify(await js(A, `const v = document.querySelector('#stage .viewers'); return v ? { n: v.textContent, who: v.title } : null`)));
  // live panel: clicking the screen button while live opens settings instead of stopping
  await js(A, `document.querySelector('[data-a="screen"]').click()`);
  await wait(1500);
  await shot(A, '09b-live-panel.png');
  const livePanel = await js(A, `return { stillLive: !!window.__bando.engine.screen, hasStop: !!document.querySelector('[data-stop]') }`);
  check('screen button while live opens the panel (does not stop)', livePanel.stillLive && livePanel.hasStop, livePanel);
  await js(A, `document.querySelector('[data-p="720p30"]').click(); document.querySelector('[data-go]').click();`);
  await wait(2500);
  const retune = await js(A, `const s = window.__bando.engine.screen?.getVideoTracks()[0]?.getSettings(); return { live: !!window.__bando.engine.screen, h: s?.height, preset: window.__bando.engine.screenPreset.key }`);
  check('live retune to 720p30 without dropping', retune.live && retune.preset === '720p30', retune);
  const sw = await js(A, `const e = window.__bando.engine; await e.switchScreen(e.screenSourceId, false); await new Promise((r) => setTimeout(r, 2500)); let fe = 0; for (const p of e.peers.values()) (await p.pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp' && s.kind === 'video' && s.frameWidth >= 1000) fe = s.framesEncoded; }); return { live: !!e.screen, framesEncoded: fe };`);
  check('live switches source and keeps encoding', sw.live && sw.framesEncoded > 0, sw);
  const still = await js(B, `const v = document.querySelector('#stage .tile video'); return v ? v.videoWidth + 'x' + v.videoHeight : null`);
  check('viewer still watching after retune + switch', !!still && !still.startsWith('0x'), still);
  const encs = `const out=[]; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type==='outbound-rtp' && s.kind==='video') out.push(s.encoderImplementation + ' ' + s.frameWidth + 'x' + s.frameHeight + '@' + s.framesPerSecond + ' ' + (s.powerEfficientEncoder ? 'HW' : 'SW') + ' target=' + Math.round((s.targetBitrate||0)/1e5)/10 + 'Mbps limit=' + s.qualityLimitationReason); }); } return out;`;
  console.log('A encoders:', JSON.stringify(await js(A, encs)), 'B encoders:', JSON.stringify(await js(B, encs)));
  const encNow = `let o = {}; for (const p of window.__bando.engine.peers.values()) (await p.pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp' && s.kind === 'video' && s.frameWidth >= 1000) o = { impl: s.encoderImplementation, fps: Math.round(s.framesPerSecond || 0), res: s.frameWidth + 'x' + s.frameHeight }; }); return o;`;
  console.log('LIVE codec:', JSON.stringify(await js(A, `return window.__bando.engine.screenCodec`)), 'normal:', JSON.stringify(await js(A, encNow)));
  A.minimize(); await wait(5000);
  console.log('LIVE minimized:', JSON.stringify(await js(A, encNow)));
  A.restore(); await wait(1000);
  console.log('raw outbound:', JSON.stringify(await js(A, `return await window.__bando.engine.outboundStats()`)));

  await js(B, `const t = document.querySelector('.tile [data-act="unwatch"]'); t.click();`);
  await wait(4000);
  const encA = await js(A, `let n=0; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type==='outbound-rtp' && s.kind==='video' && s.frameWidth >= 1280) n += s.framesEncoded || 0; }); } return n;`);
  await wait(3000);
  const encB = await js(A, `let n=0; for (const p of window.__bando.engine.peers.values()) { const st = await p.pc.getStats(); st.forEach(s => { if (s.type==='outbound-rtp' && s.kind==='video' && s.frameWidth >= 1280) n += s.framesEncoded || 0; }); } return n;`);
  check('after unwatch the sharer stops encoding for B', encB - encA <= 0, encB - encA); // negative: the 1280-wide outbound report went away (nothing sent)
  await shot(B, '08b-unwatched.png');
  await js(A, `document.querySelector('[data-settings]').click()`);
  await wait(400);
  await js(A, `document.querySelector('[data-tab=desempenho]').click()`);
  await js(A, `const d = document.querySelector('details[data-adv="perf"]'); if (d && !d.open) d.open = true; return 1`); // metrics only poll with "Opções avançadas" open
  await wait(2500);
  await shot(A, '10-perf.png');
  const ram = await js(A, `return document.querySelector('[data-ram]').textContent`);
  check('Versao e desempenho shows RAM', /\d/.test(ram), ram);

  // cleanup the test bando
  await js(A, `document.querySelector('.overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  const gid = await js(A, `return JSON.parse(localStorage.getItem('bando.view')).g`);
  // Leave through the same server the run used (SERVER=local hub or the default one).
  await js(A, `return new Promise(r => { setTimeout(r, 5000); const ws = new WebSocket(window.__bando.S.server.replace(/^http/, 'ws') + '/ws'); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'hello') ws.send(JSON.stringify({ t: 'auth:token', d: { token: JSON.parse(localStorage.getItem('bando.token')) }, a: 1 })); if (m.t === 'ack' && m.d.a === 1) ws.send(JSON.stringify({ t: 'guild:leave', d: { guildId: ${JSON.stringify(gid)} }, a: 2 })); if (m.t === 'ack' && m.d.a === 2) r(); }; })`);
  const failed = results.filter((x) => !x.ok && !x.soft), warned = results.filter((x) => !x.ok && x.soft);
  console.log(`E2E RESULT: ${results.length - failed.length - warned.length} pass, ${warned.length} warn, ${failed.length} fail${failed.length ? ' -> ' + failed.map((x) => x.name).join(' | ') : ''}`);
  app.exit(failed.length ? 1 : 0);
});
