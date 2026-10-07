// Protected DMs end to end, against a local "wrangler dev" (SERVER=http://localhost:8799):
// two apps sign up, talk in a DM with text and a picture, and we check the server only ever holds
// ciphertext; then the receiver reloads (key from this PC) and signs in on a "new PC" (key from
// the password). Run: SERVER=http://localhost:8799 npx electron test/e2e-dm.js
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow, pickScreen } = require('./_quiet');
const path = require('path');
app.commandLine.appendSwitch('mute-audio');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.handle('asset:read', async () => new ArrayBuffer(0));
for (const ch of ['app:badge', 'perf:boost', 'app:attention']) ipcMain.on(ch, () => {});

const SERVER = process.env.SERVER || 'http://localhost:8799';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label) => { console.log((c ? 'PASS ' : 'FAIL ') + label); if (!c) fails++; };

function mk(name, x) {
  const ses = session.fromPartition('e2edm-' + name + Date.now());
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 1100, height: 760, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= 2) console.log(`[${name}]`, msg); });
  return w;
}
async function boot(w) {
  await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
  await w.webContents.executeJavaScript(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  await wait(2500);
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;
async function signIn(w, mode, user, pass, name) {
  await js(w, `document.querySelector('.auth-tabs [data-mode="${mode}"]').click();`);
  await js(w, `${mode === 'register' ? type('[name=name]', name) : ''} ${type('[name=username]', user)} ${type('[name=password]', pass)} ${mode === 'register' ? "document.querySelector('[name=terms]').checked = true;" : ''} document.querySelector('#auth-form').requestSubmit();`);
  await wait(3500);
}

app.whenReady().then(async () => {
  const sfx = Date.now().toString(36).slice(-5);
  const A = mk('A', 0), B = mk('B', 560);
  await Promise.all([boot(A), boot(B)]);
  await signIn(A, 'register', 'ana_' + sfx, 'senha-da-ana', 'Ana');
  await signIn(B, 'register', 'beto_' + sfx, 'senha-do-beto', 'Beto');
  const me = (w) => js(w, `return window.__bando.S.me`);
  const a = await me(A), b = await me(B);
  ok(a?.pub && b?.pub, 'as duas contas ganharam chave ao criar a conta');

  // Related through a bando, so each knows the other's public key.
  const code = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'dm test' })).guild; window.__bando.S.guilds.set(g.id, g); return g.invite`);
  await js(B, `return window.__bandoNet.request('guild:join', { code: ${JSON.stringify(code)} })`);
  await wait(800);
  await js(A, `await window.__bandoOpenDM(${JSON.stringify(b.id)}); `);
  await wait(1200);
  ok(await js(A, `return !!document.querySelector('.main-head .e2e-tag.on')`), 'topo da DM mostra "Protegida"');
  await js(A, `${type('#composer', 'segredo 123 da Ana')} document.querySelector('[data-send]').click();`);
  await wait(1200);
  // A picture through the protected upload.
  await js(A, `
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#F25AA8'; x.fillRect(0, 0, 64, 64);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    window.__bandoAddFiles([new File([blob], 'foto.png', { type: 'image/png' })]);
    for (let i = 0; i < 50 && window.__bando.S.pending.some((p) => p.status !== 'done'); i++) await new Promise((r) => setTimeout(r, 100));
    document.querySelector('[data-send]').click();`);
  await wait(1500);

  // What the server holds.
  const dmId = await js(A, `return window.__bando.S.view.c`);
  const raw = await js(A, `return window.__bandoNet.request('msg:history', { channelId: ${JSON.stringify(dmId)} })`);
  const rawText = JSON.stringify(raw.messages);
  ok(raw.messages.length === 2 && raw.messages.every((m) => m.enc && /protegida/i.test(m.content)), 'servidor guarda só o embaralhado (2 mensagens)');
  ok(!rawText.includes('segredo') && !rawText.includes('foto.png'), 'texto e nome do arquivo não aparecem no servidor');
  const fileUrl = raw.messages[1].attachments[0]?.url;
  const fileHead = await js(A, `const r = await fetch(${JSON.stringify(SERVER)} + ${JSON.stringify(fileUrl || '/f/x')}); const b = new Uint8Array(await r.arrayBuffer()); return [...b.slice(0, 8)]`);
  ok(fileUrl && fileHead.slice(0, 4).join() !== [0x89, 0x50, 0x4e, 0x47].join() && fileHead.slice(0, 4).join() !== 'R,I,F,F' && !(fileHead[0] === 0x52 && fileHead[1] === 0x49), 'arquivo no servidor não é imagem legível');

  // The other side reads it.
  await js(B, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await wait(2000);
  ok(await js(B, `return document.querySelector('#messages').textContent.includes('segredo 123 da Ana')`), 'Beto lê o texto');
  ok(await js(B, `const img = document.querySelector('#messages .attachments img'); return !!img && img.src.startsWith('blob:') && img.naturalWidth === 64`), 'Beto vê a foto (aberta no PC)');
  await js(B, `${type('#composer', 'resposta do beto')} document.querySelector('[data-send]').click();`);
  await wait(1200);
  ok(await js(A, `return document.querySelector('#messages').textContent.includes('resposta do beto')`), 'Ana lê a resposta ao vivo');

  // Reload: token sign-in, key from this PC, no password asked.
  await js(B, `location.reload()`);
  await wait(4000);
  await js(B, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await wait(2000);
  ok(await js(B, `return document.querySelector('#messages').textContent.includes('segredo 123 da Ana') && !document.querySelector('.modal')`), 'depois de reabrir o app, lê sem pedir senha');

  // "New PC": empty session, sign in with the password: key comes from the server, wrapped.
  const C = mk('C', 280);
  await boot(C);
  await signIn(C, 'login', 'beto_' + sfx, 'senha-do-beto');
  await js(C, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await wait(2000);
  ok(await js(C, `return document.querySelector('#messages').textContent.includes('segredo 123 da Ana')`), 'PC novo lê o histórico só com a senha');

  // Password change re-wraps the key: a third PC with the NEW password still reads.
  await js(C, `
    document.querySelector('[data-settings]').click(); await new Promise((r) => setTimeout(r, 500));
    document.querySelector('[data-cur]').value = 'senha-do-beto'; document.querySelector('[data-next]').value = 'senha-nova-beto';
    document.querySelector('[data-pw]').click();`);
  await wait(3000);
  const D = mk('D', 420);
  await boot(D);
  await signIn(D, 'login', 'beto_' + sfx, 'senha-nova-beto');
  ok(await js(D, `return !!window.__bando.S.me`), 'entra com a senha nova');
  await js(D, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await wait(2000);
  ok(await js(D, `return document.querySelector('#messages').textContent.includes('segredo 123 da Ana')`), 'depois de trocar a senha, histórico continua legível');

  // Signed in by token on a PC without the key: asks for the password, wrong one is refused.
  const E = mk('E', 700);
  await boot(E);
  const token = await js(D, `return window.__bando.S.token`);
  await js(E, `localStorage.setItem('bando.token', JSON.stringify(${JSON.stringify(token)})); location.reload();`);
  await wait(5000);
  ok(await js(E, `return !!document.querySelector('.modal [data-pw]')`), 'login por token sem chave pede a senha');
  await js(E, `document.querySelector('.modal [data-pw]').value = 'errada-errada'; document.querySelector('.modal [data-ok]').click();`);
  await wait(2500);
  ok(await js(E, `return /errada/i.test(document.querySelector('.modal [data-err]')?.textContent || '')`), 'senha errada é recusada');
  await js(E, `document.querySelector('.modal [data-pw]').value = 'senha-nova-beto'; document.querySelector('.modal [data-ok]').click();`);
  await wait(3000);
  await js(E, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await wait(2000);
  ok(await js(E, `return document.querySelector('#messages').textContent.includes('segredo 123 da Ana')`), 'com a senha certa, lê');

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
