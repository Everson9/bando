// Less storage (plan .specs/planos/voz-e-storage.md): pictures to WebP before upload, sounds cut to
// 10 s and re-encoded, 15 MB attachment limit, old-installer cleanup, hourly orphan sweep.
// Starts its own local "wrangler dev" (own port, own empty storage, --test-scheduled) and two quiet
// windows (2nd monitor, no focus). Screenshots of the trim editor go to %TEMP%.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/storage.js      (PORT=8851 by default)
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const limpeza = require('../scripts/limpar-instaladores');

app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('asset:read', async () => new ArrayBuffer(0));
for (const ch of ['app:badge', 'perf:boost', 'app:attention']) ipcMain.on(ch, () => {});

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8851;
const INSPECT = +process.env.INSPECT || 9351;
const SERVER = `http://localhost:${PORT}`;
const KEY = 'storage-test-key';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

// ---------- 1. old-installer cleanup, against a fake bucket (no network) ----------
async function unitCleanup() {
  const make = (files) => {
    const store = new Map(Object.entries(files)), deleted = [];
    return { store, deleted, bucket: {
      list: async () => [...store.keys()],
      getText: async (k) => (store.has(k) ? store.get(k) : null),
      del: async (k) => { deleted.push(k); store.delete(k); },
    } };
  };
  const files = {
    'update/latest.yml': 'version: 0.2.27\nfiles:\n  - url: Bando-Setup-0.2.27.exe\n    sha512: abc\n    size: 1\npath: Bando-Setup-0.2.27.exe\nsha512: abc\nreleaseDate: "2026-10-08"\n',
    'update/latest-mac.yml': "version: 0.2.27\nfiles:\n  - url: 'Bando-Mac-0.2.27.zip'\n    sha512: x\n  - url: Bando-Mac-0.2.27.dmg\npath: Bando-Mac-0.2.27.zip\n",
    'release/Bando-Setup-0.2.27.exe': 'new', 'update/Bando-Setup-0.2.27.exe.blockmap': 'new',
    'release/Bando-Setup-0.2.26.exe': 'old', 'update/Bando-Setup-0.2.26.exe.blockmap': 'old', 'release/Bando-Setup-0.2.25.exe': 'old',
    'release/Bando-Setup.exe': 'fixed', 'update/Bando-Setup.exe.blockmap': 'fixed', 'release/Bando-Mac.dmg': 'fixed',
    'release/Bando-Mac-0.2.27.zip': 'new', 'release/Bando-Mac-0.2.27.dmg': 'new', 'release/Bando-Mac-0.2.20.dmg': 'old', 'release/Bando-Mac-0.2.20.zip': 'old', 'release/Bando-Mac-0.2.20.zip.blockmap': 'old',
    'release/latest.json': '{}', 'release/latest.yml': 'version: 0.1.0\npath: Bando-Setup-0.1.0.exe\n', 'release/notas.txt': 'x', 'u/abc123.exe': 'user file', 'release/Outro-Setup.exe': 'not ours',
  };
  const expected = ['release/Bando-Setup-0.2.26.exe', 'update/Bando-Setup-0.2.26.exe.blockmap', 'release/Bando-Setup-0.2.25.exe', 'release/Bando-Mac-0.2.20.dmg', 'release/Bando-Mac-0.2.20.zip', 'release/Bando-Mac-0.2.20.zip.blockmap'].sort();
  const logs = [];
  const dry = make(files);
  const p = await limpeza.cleanup(dry.bucket, { dry: true, log: (l) => logs.push(l) });
  ok(dry.deleted.length === 0 && JSON.stringify([...p.drop].sort()) === JSON.stringify(expected), 'limpeza --dry só lista (nada apagado) e lista os 6 velhos', p.drop.join(','));
  ok(logs.filter((l) => /apagaria/.test(l)).length === 6, 'limpeza --dry mostra cada um');
  const real = make(files);
  await limpeza.cleanup(real.bucket, { log: () => {} });
  ok(JSON.stringify([...real.deleted].sort()) === JSON.stringify(expected), 'limpeza apaga exatamente os instaladores que o latest*.yml não cita');
  const left = [...real.store.keys()];
  ok(['update/latest.yml', 'update/latest-mac.yml', 'release/latest.yml', 'release/latest.json', 'release/Bando-Setup.exe', 'release/Bando-Mac.dmg', 'release/notas.txt', 'u/abc123.exe', 'release/Outro-Setup.exe', 'release/Bando-Mac-0.2.27.dmg'].every((k) => left.includes(k)), 'yml, latest.json, nomes fixos e o que não é instalador ficam');
  const none = make({ 'release/Bando-Setup-0.2.1.exe': 'x', 'update/latest-mac.yml': 'path: Bando-Mac.zip\n' });
  const r = await limpeza.cleanup(none.bucket, { log: () => {} });
  ok(r.skipped && none.deleted.length === 0, 'sem latest.yml no bucket: não apaga nada');
  const bad = make({ 'update/latest.yml': 'x', 'release/Bando-Setup-0.2.1.exe': 'x' });
  bad.bucket.getText = async () => null;
  let threw = false; try { await limpeza.cleanup(bad.bucket, { log: () => {} }); } catch { threw = true; }
  ok(threw && bad.deleted.length === 0, 'yml ilegível: para sem apagar nada');
}

// ---------- local server ----------
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-storage-'));
let wr, wrLog = '';
function startServer() {
  wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECT), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--test-scheduled',
    '--var', `ADMIN_KEY:${KEY}`, '--var', 'TEST_HOOKS:1'],
  { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  wr.stdout.on('data', (b) => { wrLog += b; });
  wr.stderr.on('data', (b) => { wrLog += b; });
}
let finished = false;
function finish() {
  if (finished) return; finished = true;
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  // The wrangler tree only, by PID (never by process name: the owner's own apps share the PC).
  if (process.platform === 'win32' && wr?.pid) spawnSync('taskkill', ['/PID', String(wr.pid), '/T', '/F'], { stdio: 'ignore' });
  try { wr?.kill('SIGKILL'); } catch {}
  setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} app.exit(fails ? 1 : 0); }, 800);
}
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); fails++; finish(); });

const post = (pathname, headers, body) => new Promise((resolve) => {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const rq = http.request(SERVER + pathname, { method: 'POST', agent: false, headers: { 'content-type': 'application/json', ...headers, 'content-length': Buffer.byteLength(data) } }, (res) => {
    let txt = ''; res.on('data', (c) => { txt += c; }); res.on('end', () => { let j = {}; try { j = JSON.parse(txt); } catch {} resolve({ ...j, status: res.statusCode }); });
  });
  rq.on('error', (err) => resolve({ status: 0, error: String(err) }));
  rq.end(data);
});
const admin = (op, extra = {}) => post('/api/admin', { 'x-release-key': KEY }, { ...extra, op });
const until = async (fn, ms = 8000, step = 150) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

// ---------- windows ----------
function mk(name, x, show = true) {
  const ses = session.fromPartition('storage-' + name + Date.now());
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 1100, height: 760, show, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(root, 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log(`[${name}]`, String(e.message).slice(0, 300)); });
  return w;
}
async function boot(w) {
  await w.loadFile(path.join(root, 'app', 'renderer', 'index.html'));
  await w.webContents.executeJavaScript(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  await wait(2500);
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;
async function signUp(w, user, pass, name) {
  await js(w, `document.querySelector('.auth-tabs [data-mode="register"]').click();`);
  await js(w, `${type('[name=name]', name)} ${type('[name=username]', user)} ${type('[name=password]', pass)} document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit();`);
  await until(() => js(w, `return !!window.__bando?.S?.me`), 15000);
}
// Renderer helpers, defined once per window.
const HELPERS = `
  window.T = {
    // Busy picture (noise + gradients) so encoders have real work, like a photo.
    async picture(w, h, type = 'image/png', q) {
      const c = new OffscreenCanvas(w, h), x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a6'); g.addColorStop(0.5, '#e83'); g.addColorStop(1, '#36c');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) { x.fillStyle = 'hsla(' + (i * 37 % 360) + ',70%,' + (30 + i % 50) + '%,0.5)'; x.beginPath(); x.arc((i * 7919) % w, (i * 104729) % h, 4 + (i % 40), 0, 7); x.fill(); }
      const id = x.getImageData(0, 0, w, Math.min(h, 400)); for (let i = 0; i < id.data.length; i += 4) id.data[i] ^= (Math.random() * 40) | 0; x.putImageData(id, 0, 0);
      return c.convertToBlob({ type, quality: q });
    },
    async dims(blob) { const b = await createImageBitmap(blob, { imageOrientation: 'from-image' }); const r = [b.width, b.height]; b.close(); return r; },
    async head(blob, n = 16) { return [...new Uint8Array(await blob.slice(0, n).arrayBuffer())]; },
    // Uncompressed 32-bit BMP (huge on disk, tiny once WebP).
    bmp(w, h) {
      const size = 54 + w * h * 4, b = new ArrayBuffer(size), v = new DataView(b);
      v.setUint8(0, 0x42); v.setUint8(1, 0x4d); v.setUint32(2, size, true); v.setUint32(10, 54, true);
      v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 32, true); v.setUint32(34, w * h * 4, true);
      const px = new Uint8Array(b, 54);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; px[i] = x & 255; px[i + 1] = y & 255; px[i + 2] = (x ^ y) & 255; px[i + 3] = 255; }
      return new File([b], 'grande.bmp', { type: 'image/bmp' });
    },
    // JPEG with an EXIF orientation 6 (rotate 90°) segment spliced in after SOI.
    async jpegRotated(w, h) {
      const jpg = new Uint8Array(await (await this.picture(w, h, 'image/jpeg', 0.9)).arrayBuffer());
      const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
      const out = new Uint8Array(jpg.length + exif.length); out.set(jpg.subarray(0, 2)); out.set(exif, 2); out.set(jpg.subarray(2), 2 + exif.length);
      return new File([out], 'girada.jpg', { type: 'image/jpeg' });
    },
    // Mono WAV: 440 Hz for the first 'split' seconds, then 1000 Hz.
    wav(seconds, split, rate = 44100) {
      const n = Math.round(seconds * rate), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) { const t = i / rate, f = t < split ? 440 : 1000; v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * f * t) * 12000), true); }
      return new File([b], seconds + 's.wav', { type: 'audio/wav' });
    },
    // Zero crossings per second of a decoded clip, over [a, b) seconds: ~2x the frequency.
    zcr(buf, a, b) { const d = buf.getChannelData(0), r = buf.sampleRate; let n = 0; for (let i = Math.floor(a * r) + 1; i < Math.floor(b * r); i++) if ((d[i - 1] < 0) !== (d[i] < 0)) n++; return n / (b - a) / 2; },
  };`;

app.whenReady().then(async () => {
  await unitCleanup();

  startServer();
  const up = await until(async () => { try { const r = await fetch(SERVER + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-600));
  if (!up) return finish();

  const sfx = Date.now().toString(36).slice(-5);
  const A = mk('A', 0), B = mk('B', 300, false);
  await Promise.all([boot(A), boot(B)]);
  await signUp(A, 'ana_' + sfx, 'senha-da-ana', 'Ana');
  await signUp(B, 'beto_' + sfx, 'senha-do-beto', 'Beto');
  for (const w of [A, B]) await js(w, HELPERS);
  const a = await js(A, `return window.__bando.S.me`), b = await js(B, `return window.__bando.S.me`);
  const token = await js(A, `return window.__bando.S.token`);
  ok(a?.id && b?.id, 'duas contas criadas');

  // ---------- 2. pictures -> WebP ----------
  const pic = await js(A, `
    const M = await import('./media.js');
    const out = {};
    const png = new File([await T.picture(3000, 2000)], 'foto.png', { type: 'image/png' });
    const w1 = await window.__bandoShrink(png, { max: M.IMAGE_SIZES.attachment });
    out.png = { before: png.size, after: w1.size, type: w1.type, dims: await T.dims(w1), name: w1.name };
    const jpg = new File([await T.picture(4000, 3000, 'image/jpeg', 0.92)], 'foto.jpg', { type: 'image/jpeg' });
    const w2 = await window.__bandoShrink(jpg, { max: M.IMAGE_SIZES.attachment });
    out.jpg = { before: jpg.size, after: w2.size, type: w2.type, dims: await T.dims(w2) };
    // Already small WebP at its size: re-encoding would not shrink it, so the original goes.
    const tiny = new File([await T.picture(300, 200, 'image/webp', 0.5)], 'pequena.webp', { type: 'image/webp' });
    const w3 = await window.__bandoShrink(tiny, { max: 1920 });
    out.small = { same: w3 === tiny };
    const rot = await T.jpegRotated(400, 200);
    const w4 = await window.__bandoShrink(rot, { max: 1920 });
    out.rot = { dims: await T.dims(w4), type: w4.type };
    const big = T.bmp(2600, 1700);
    out.bmp = { before: big.size };
    const w5 = await window.__bandoShrink(big, { max: 1920 });
    out.bmp.after = w5.size; out.bmp.dims = await T.dims(w5); out.bmp.type = w5.type;
    // Animated files: detected and never touched.
    const animWebp = new Uint8Array(40); animWebp.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0); animWebp.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8); animWebp[16] = 10; animWebp[20] = 0x02;
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const chunk = (t, len) => [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...[...t].map((c) => c.charCodeAt(0)), ...new Array(len + 4).fill(0)];
    const apng = new Uint8Array([...pngSig, ...chunk('IHDR', 13), ...chunk('acTL', 8), ...chunk('IDAT', 4)]);
    const gif = new Uint8Array([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(new Array(20).fill(0)));
    const fw = new File([animWebp], 'a.webp', { type: 'image/webp' }), fa = new File([apng], 'a.png', { type: 'image/png' }), fg = new File([gif], 'a.gif', { type: 'image/gif' });
    out.anim = { webp: await M.isAnimated(fw), apng: await M.isAnimated(fa), gif: await M.isAnimated(fg), still: await M.isAnimated(png), stillWebp: await M.isAnimated(w1) };
    out.pass = { webp: (await window.__bandoShrink(fw, {})) === fw, apng: (await window.__bandoShrink(fa, {})) === fa, gif: (await window.__bandoShrink(fg, {})) === fg };
    return out;`);
  console.log('  amostras:', `PNG 3000x2000 ${kb(pic.png.before)} -> ${kb(pic.png.after)} (${pic.png.dims.join('x')})`, `| JPEG 4000x3000 ${kb(pic.jpg.before)} -> ${kb(pic.jpg.after)} (${pic.jpg.dims.join('x')})`, `| BMP 2600x1700 ${kb(pic.bmp.before)} -> ${kb(pic.bmp.after)} (${pic.bmp.dims.join('x')})`);
  ok(pic.png.type === 'image/webp' && pic.png.dims.join() === '1920,1280' && pic.png.after < pic.png.before && /\.webp$/.test(pic.png.name), 'PNG grande vira WebP 1920x1280 e menor');
  ok(pic.jpg.type === 'image/webp' && pic.jpg.dims.join() === '1920,1440' && pic.jpg.after < pic.jpg.before, 'JPEG 4000x3000 vira WebP 1920x1440 e menor');
  ok(pic.small.same, 'WebP pequena que não encolheria vai original');
  ok(pic.rot.type === 'image/webp' && pic.rot.dims.join() === '200,400', 'orientação EXIF respeitada (400x200 girada vira 200x400)', pic.rot.dims.join('x'));
  ok(pic.bmp.type === 'image/webp' && pic.bmp.after < pic.bmp.before / 20, 'BMP de 17 MB vira WebP pequeno');
  ok(pic.anim.webp && pic.anim.apng && pic.anim.gif && !pic.anim.still && !pic.anim.stillWebp, 'detecta WebP animada, APNG e GIF; parada não');
  ok(pic.pass.webp && pic.pass.apng && pic.pass.gif, 'animadas passam sem mexer');

  // ---------- 3. avatar 256, 15 MB limit ----------
  const av = await js(A, `
    const f = new File([await T.picture(1200, 900)], 'eu.png', { type: 'image/png' });
    const r = await window.__bandoUpload(f, { square: 256 });
    const got = await (await fetch(window.__bando.S.server + r.url)).blob();
    return { url: r.url, ctype: got.type, dims: await T.dims(got), head: await T.head(got, 12), size: got.size };`);
  ok(/\.webp$/.test(av.url) && av.dims.join() === '256,256' && String.fromCharCode(...av.head.slice(8, 12)) === 'WEBP', 'avatar sobe WebP 256x256', `${av.dims.join('x')} ${kb(av.size)}`);
  const bigBin = Buffer.alloc(15 * 1024 * 1024 + 10, 7);
  const srv = await post('/upload', { 'x-token': token, 'x-filename': 'grande.bin', 'content-type': 'application/octet-stream' }, bigBin);
  ok(srv.status === 413 && /15 MB/.test(srv.error || ''), 'servidor recusa anexo > 15 MB', `${srv.status} ${srv.error}`);
  const appSide = await js(A, `try { await window.__bandoUpload(new File([new Uint8Array(15 * 1024 * 1024 + 10)], 'x.bin', { type: 'application/octet-stream' })); return 'subiu'; } catch (e) { return e.message; }`);
  ok(/passa de 15 MB/.test(appSide), 'app barra arquivo > 15 MB antes de subir', appSide);
  const bmpUp = await js(A, `try { const r = await window.__bandoUpload(T.bmp(2600, 1700)); return r.url + ' ' + r.size; } catch (e) { return 'erro ' + e.message; }`);
  ok(/\.webp \d+$/.test(bmpUp), 'imagem de 17 MB passa porque vira WebP antes do limite', bmpUp);

  // ---------- 4. protected DM: picture compressed before sealing, still opens ----------
  const code = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'storage' })).guild; window.__bando.S.guilds.set(g.id, g); return g.invite`);
  await js(B, `return window.__bandoNet.request('guild:join', { code: ${JSON.stringify(code)} })`);
  await wait(800);
  await js(A, `await window.__bandoOpenDM(${JSON.stringify(b.id)});`);
  await wait(1200);
  await js(A, `
    window.__bandoAddFiles([new File([await T.picture(2400, 1600)], 'segredo.png', { type: 'image/png' })]);
    for (let i = 0; i < 100 && window.__bando.S.pending.some((p) => p.status !== 'done'); i++) await new Promise((r) => setTimeout(r, 100));
    document.querySelector('[data-send]').click();`);
  await wait(1500);
  const dmId = await js(A, `return window.__bando.S.view.c`);
  const raw = await js(A, `return window.__bandoNet.request('msg:history', { channelId: ${JSON.stringify(dmId)} })`);
  const sealed = raw.messages?.at(-1)?.attachments?.[0];
  ok(sealed && /\.bin$/.test(sealed.url) && sealed.size < 400 * 1024, 'na DM protegida sobe só o embaralhado, já comprimido', sealed ? kb(sealed.size) : 'sem anexo');
  await js(B, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  const opened = await until(() => js(B, `const img = document.querySelector('#messages .attachments img'); return !!img && img.dataset.ready === '1'`), 10000);
  // The page's CSP blocks fetch(blob:), so the file is opened again here the same way the app does.
  const dmImg = opened && await js(B, `
    const img = document.querySelector('#messages .attachments img');
    const { sealedUrl, iv, mime, k } = img.dataset; const [dm, pub] = k.split('|');
    const e2e = await import('./e2e.js');
    const pt = await e2e.openFile(dm, pub, iv, await (await fetch(window.__bando.S.server + sealedUrl)).arrayBuffer());
    const blob = new Blob([pt], { type: mime });
    return { type: mime, head: await T.head(blob, 12), dims: await T.dims(blob), shown: [img.naturalWidth, img.naturalHeight] };`);
  ok(dmImg && dmImg.type === 'image/webp' && String.fromCharCode(...dmImg.head.slice(8, 12)) === 'WEBP' && dmImg.dims.join() === '1920,1280', 'Beto abre a foto da DM protegida e ela é WebP 1920x1280', dmImg ? `${dmImg.type} ${dmImg.dims.join('x')}` : 'não abriu');

  // ---------- 5. soundboard: server rules ----------
  const gid = await js(A, `return [...window.__bando.S.guilds.values()].find((g) => g.name === 'storage').id`);
  const sv = await js(A, `
    const net = window.__bandoNet;
    const small = await window.__bandoUpload(new File([new Uint8Array(30 * 1024)], 'curto.ogg', { type: 'audio/ogg' }), false);
    const heavy = await window.__bandoUpload(new File([new Uint8Array(260 * 1024)], 'pesado.ogg', { type: 'audio/ogg' }), false);
    return {
      long: await net.request('media:add', { guildId: ${JSON.stringify(gid)}, kind: 'sound', url: small.url, name: 'longo', dur: 12 }),
      nodur: await net.request('media:add', { guildId: ${JSON.stringify(gid)}, kind: 'sound', url: small.url, name: 'semdur' }),
      heavy: await net.request('media:add', { guildId: ${JSON.stringify(gid)}, kind: 'sound', url: heavy.url, name: 'pesado', dur: 8 }),
      fine: await net.request('media:add', { guildId: ${JSON.stringify(gid)}, kind: 'sound', url: small.url, name: 'ok', dur: 9.9 }),
    };`);
  ok(sv.long.ok === false && /10 s/.test(sv.long.error), 'servidor recusa som de 12 s', sv.long.error);
  ok(sv.nodur.ok === false, 'servidor recusa som sem duração', sv.nodur.error);
  ok(sv.heavy.ok === false && /200 KB/.test(sv.heavy.error), 'servidor recusa som > 200 KB', sv.heavy.error);
  ok(sv.fine.ok === true, 'som de 9,9 s e 30 KB entra');

  // ---------- 6. trim editor: 25 s sound, pick the last 10 s ----------
  await js(A, `document.querySelectorAll('.modal').length && document.querySelector('#layer .overlay')?.remove();`);
  await js(A, `window.__trimModal = await window.__bandoMediaForm(window.__bando.S.guilds.get(${JSON.stringify(gid)}), 'sound', T.wav(25, 15));`);
  await wait(500);
  const ed = await js(A, `const w = document.querySelector('.modal [data-win]'); return { win: !!w, role: w?.getAttribute('role'), width: w?.style.width, time: document.querySelector('.modal [data-time]')?.textContent, canvas: (() => { const c = document.querySelector('.modal .trim-wave canvas'); return c ? [c.width, c.height] : null; })() }`);
  ok(ed.win && ed.role === 'slider' && Math.abs(parseFloat(ed.width) - 40) < 0.5, 'som de 25 s abre o editor com janela de 10 s (40%)', JSON.stringify(ed));
  // Keyboard: End moves the window to the last 10 s; ArrowLeft steps back 0.1 s; ArrowRight returns.
  const kbd = await js(A, `
    const w = document.querySelector('.modal [data-win]'); w.focus();
    const key = (k, o = {}) => w.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
    key('End'); const end = w.getAttribute('aria-valuenow');
    key('ArrowLeft'); const left = w.getAttribute('aria-valuenow');
    key('ArrowLeft', { shiftKey: true }); const shift = w.getAttribute('aria-valuenow');
    key('Home'); const home = w.getAttribute('aria-valuenow');
    key('End');
    return { end, left, shift, home, time: document.querySelector('.modal [data-time]').textContent };`);
  ok(kbd.end === '15.0' && kbd.left === '14.9' && kbd.shift === '13.9' && kbd.home === '0.0', 'teclado move a janela (End, ←, Shift+←, Home)', JSON.stringify(kbd));
  // Mouse drag over the waveform.
  const drag = await js(A, `
    const wave = document.querySelector('.modal [data-wave]'), w = document.querySelector('.modal [data-win]'), r = wave.getBoundingClientRect();
    const ev = (t, x) => wave.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: r.top + 20, bubbles: true, pointerId: 1, button: 0, isPrimary: true }));
    ev('pointerdown', r.left + r.width * 0.2); const atClick = w.getAttribute('aria-valuenow');
    ev('pointermove', r.left + r.width * 0.3); ev('pointerup', r.left + r.width * 0.3); const afterDrag = w.getAttribute('aria-valuenow');
    return { atClick, afterDrag };`);
  ok(Math.abs(+drag.atClick - 0) < 0.05 && Math.abs(+drag.afterDrag - 2.5) < 0.2, 'clique centra e arrastar move a janela', JSON.stringify(drag));
  const preview = await js(A, `
    const btn = document.querySelector('.modal [data-play]'); btn.click(); await new Promise((r) => setTimeout(r, 400));
    const playing = /Parar/.test(btn.textContent), head = !document.querySelector('.modal [data-head]').hidden;
    btn.click(); return { playing, head, back: /Ouvir/.test(btn.textContent) };`);
  ok(preview.playing && preview.head && preview.back, 'Ouvir trecho toca (com cursor) e Parar volta');
  // Back to the last 10 s for the screenshots and the upload.
  await js(A, `const w = document.querySelector('.modal [data-win]'); w.focus(); w.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));`);
  await wait(300);
  const shots = [];
  for (const [label, wd, ht] of [['normal', 1100, 760], ['pequena', 540, 480]]) {
    A.setSize(wd, ht);
    await wait(700);
    const img = await A.webContents.capturePage();
    const file = path.join(os.tmpdir(), `bando-trim-${label}.png`);
    fs.writeFileSync(file, img.toPNG());
    shots.push(file);
    // The modal, its Salvar button and the waveform stay inside the window (the body scrolls).
    const fit = await js(A, `const m = document.querySelector('.modal').getBoundingClientRect(), f = document.querySelector('.modal .btn.primary').getBoundingClientRect(), w = document.querySelector('.modal [data-wave]').getBoundingClientRect();
      return { ok: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && f.bottom <= innerHeight && f.right <= innerWidth && w.width > 200, m: [m.left, m.top, m.right, m.bottom].map(Math.round), f: [f.right, f.bottom].map(Math.round), vw: [innerWidth, innerHeight] }`);
    ok(fit.ok, `editor cabe na janela ${label} (${wd}x${ht})`, JSON.stringify(fit));
  }
  console.log('  prints:', shots.join(' | '));
  A.setSize(1100, 760);
  await wait(300);
  await js(A, `document.querySelector('.modal [name=name]').value = 'fim do som'; document.querySelector('.modal form').requestSubmit();`);
  const added = await until(() => js(A, `return (window.__bando.S.guilds.get(${JSON.stringify(gid)})?.media?.sound || []).some((x) => x.name === 'fim do som')`), 15000);
  ok(added, 'som cortado foi salvo no bando');
  const snd = added && await js(A, `
    const it = window.__bando.S.guilds.get(${JSON.stringify(gid)}).media.sound.find((x) => x.name === 'fim do som');
    const bytes = await (await fetch(window.__bando.S.server + it.url)).arrayBuffer();
    const ctx = new AudioContext();
    const buf = await ctx.decodeAudioData(bytes.slice(0));
    const el = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' })));
    const elDur = await new Promise((r) => { el.onloadedmetadata = () => r(el.duration); el.onerror = () => r(-1); setTimeout(() => r(-2), 5000); });
    let played = false; try { await el.play(); played = true; el.pause(); } catch {}
    const out = { url: it.url, dur: it.dur, size: bytes.byteLength, decoded: buf.duration, elDur, played, hz: T.zcr(buf, 1, 9) };
    ctx.close(); return out;`);
  if (snd) console.log(`  som: WAV 25 s ${kb(25 * 44100 * 2 + 44)} -> ${snd.url.split('.').pop()} ${kb(snd.size)}, ${snd.decoded.toFixed(2)} s, cabeçalho diz ${snd.elDur.toFixed(2)} s, ~${Math.round(snd.hz)} Hz`);
  ok(snd && /\.ogg$/.test(snd.url) && snd.size < 120 * 1024, 'sobe Ogg Opus pequeno (o original não sobe)', snd && kb(snd.size));
  ok(snd && Math.abs(snd.dur - 10) < 0.05 && Math.abs(snd.decoded - 10) < 0.06, 'som tem 10 s (declarado e decodificado)', snd && `${snd.dur} / ${snd.decoded}`);
  ok(snd && Math.abs(snd.elDur - 10) < 0.06, 'o arquivo diz a própria duração certa (<audio>)', snd && String(snd.elDur));
  ok(snd && snd.played, 'o som toca');
  ok(snd && Math.abs(snd.hz - 1000) < 30, 'o trecho é o escolhido (últimos 10 s, 1000 Hz)', snd && String(Math.round(snd.hz)));
  // Short sound: no editor, still re-encoded.
  await js(A, `window.__bandoMediaForm(window.__bando.S.guilds.get(${JSON.stringify(gid)}), 'sound', T.wav(4, 10));`);
  await wait(500);
  const short = await js(A, `return { win: !!document.querySelector('.modal [data-win]'), info: document.querySelector('.modal .trim-info')?.textContent }`);
  ok(!short.win && /Cabe inteiro/.test(short.info || ''), 'som de 4 s não abre o editor');
  await js(A, `document.querySelector('.modal [name=name]').value = 'curtinho'; document.querySelector('.modal form').requestSubmit();`);
  const shortOk = await until(() => js(A, `return (window.__bando.S.guilds.get(${JSON.stringify(gid)})?.media?.sound || []).some((x) => x.name === 'curtinho')`), 10000);
  const shortSnd = shortOk && await js(A, `const it = window.__bando.S.guilds.get(${JSON.stringify(gid)}).media.sound.find((x) => x.name === 'curtinho'); const r = await fetch(window.__bando.S.server + it.url); return { url: it.url, dur: it.dur, size: (await r.arrayBuffer()).byteLength }`);
  ok(shortSnd && /\.ogg$/.test(shortSnd.url) && Math.abs(shortSnd.dur - 4) < 0.05, 'som curto sobe recomprimido com a duração inteira', shortSnd && `WAV ${kb(4 * 44100 * 2 + 44)} -> ${kb(shortSnd.size)}, ${shortSnd.dur} s`);

  // ---------- 7. orphan sweep in the hourly cron, capped, never a referenced file ----------
  const N = 203;
  const urls = await js(A, `const out = []; for (let i = 0; i < ${N}; i++) out.push((await window.__bandoUpload(new File([new Uint8Array(64)], 'o' + i + '.bin', { type: 'application/octet-stream' }), false)).url); return out;`);
  // One more file, attached to a message: marked as orphan too, it must survive every sweep.
  const kept = await js(A, `
    const r = await window.__bandoUpload(new File([new Uint8Array(64)], 'anexo.bin', { type: 'application/octet-stream' }), false);
    const g = window.__bando.S.guilds.get(${JSON.stringify(gid)}); const ch = g.channels.find((c) => c.type === 'text');
    await window.__bandoNet.request('msg:send', { channelId: ch.id, content: 'anexo', attachments: [r] });
    return r.url;`);
  const toKey = (u) => 'u/' + u.slice(3);
  const marked = await admin('orphans:mark', { items: [...urls, kept].map((u) => ({ key: toKey(u), owner: a.id })).concat([{ key: 'u/naoexiste.bin', owner: a.id }]) });
  ok(marked.n === N + 2, 'órfãos marcados', String(marked.n));
  const sched = await fetch(`${SERVER}/__scheduled?cron=0+*+*+*+*`).then((r) => r.status).catch(() => 0);
  const swept = await until(async () => (await admin('orphans:mark', { items: [] })).n < N + 2, 15000, 300);
  const after = (await admin('orphans:mark', { items: [] })).n;
  ok(sched === 200 && swept && after === N + 2 - 200, 'cron de hora em hora varre no máximo 200 por vez', `scheduled ${sched}, sobraram ${after}`);
  const logged = await until(() => /cron orphans/.test(wrLog), 5000);
  ok(logged, 'cron registra as contagens no log', logged ? (/cron orphans[^\n]*/.exec(wrLog) || [''])[0].trim() : wrLog.slice(-800));
  const rest = await admin('orphans');
  ok(rest.ok && (await admin('orphans:mark', { items: [] })).n === 0, 'op orphans termina o resto', JSON.stringify(rest));
  const st = async (u) => (await fetch(SERVER + u)).status;
  const keptStatus = await st(kept);
  const goneStatus = await Promise.all([urls[0], urls[100], urls[N - 1]].map(st));
  ok(keptStatus === 200, 'arquivo ainda usado numa mensagem NÃO foi apagado', String(keptStatus));
  ok(goneStatus.every((s) => s === 404), 'órfãos de verdade foram apagados', goneStatus.join(','));

  finish();
}).catch((e) => { console.log('FAIL', e?.stack || e); fails++; finish(); });
