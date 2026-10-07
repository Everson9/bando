// Encrypted DM pictures don't stay held in memory, and they load lazily (round-3 fix + b8).
// Two accounts, a protected DM with 6 pictures spaced by long text. The receiver opens it:
//  - sealedObs is an IntersectionObserver rooted at #messages;
//  - the picture on screen gets a blob: src, one far above has NO src until the box is scrolled to it;
//  - leaving the DM (home) disconnects THAT observer instance and drops it (sealedObs === null);
//  - coming back (regression checks, these passed before the fix too): cached pictures show again
//    and a NEW observer is rooted at the new #messages;
//  - leaving to a bando channel: the DM's observer is not left stuck on a detached box;
//  - a fresh PC opening the DM with every picture in view downloads at most 3 at once.
// Control BROKEN=1: renderMain's "let go of the observer" microtask is dropped (the old code); the
// leave checks must FAIL, and the run fails loudly if no such microtask was ever dropped.
// Starts its own local "wrangler dev" on :8802 (or SIM_PORT). Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-imagens-dm.js
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync, execSync } = require('child_process');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async () => new ArrayBuffer(0));
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PORT = +process.env.SIM_PORT || 8802, INSPECTOR = PORT + 500;
const BROKEN = !!process.env.BROKEN;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-imagens-dm-' + Date.now().toString(36));
const WIN = process.platform === 'win32';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const pageErrors = [];

let serverProc = null;
async function startServer() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  serverProc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  if (serverProc?.pid) {
    if (WIN) spawnSync('taskkill', ['/PID', String(serverProc.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-serverProc.pid, 'SIGKILL'); } catch {}
  }
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) {
        try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  } else try { execSync(`pkill -9 -f 'wrangler.*dev --port ${PORT}'`, { stdio: 'ignore' }); } catch {}
  serverProc = null;
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}

function mk(name, x) {
  const ses = session.fromPartition('simimg-' + name + Date.now());
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 1000, height: 700, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message;
    if (level >= 3) { pageErrors.push(`[${name}] ${msg}`); console.log(`[${name}]`, String(msg).slice(0, 200)); }
  });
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
  for (let i = 0; i < 40; i++) { await wait(250); if (await js(w, `return !!window.__bando.S.me && (window.__bandoE2E.ready ? window.__bandoE2E.ready() : true)`)) break; }
  await wait(500);
}

// In the receiver: count observers made / disconnected, and fetches of /f/ files (with max in flight;
// each one held 400 ms so parallel downloads really overlap).
const INSTRUMENT = `
  if (${BROKEN} && !window.__broken) {
    // Negative control (BROKEN=1): drop renderMain's "let go of the observer" microtask = the old code.
    window.__broken = true; window.__dropped = 0; const q = window.queueMicrotask;
    window.queueMicrotask = (fn) => (String(fn).includes('sealedObs') ? void window.__dropped++ : q(fn));
  }
  if (!window.__t) {
    const t = window.__t = { made: [], disc: 0, inflight: 0, max: 0, files: 0 };
    const IO = window.IntersectionObserver;
    window.IntersectionObserver = class extends IO { constructor(...a) { super(...a); this.__disc = false; t.made.push(this); } disconnect() { this.__disc = true; t.disc++; return super.disconnect(); } };
    const f = window.fetch;
    window.fetch = async (...a) => {
      if (!String(a[0]).includes('/f/')) return f(...a);
      t.files++; t.inflight++; t.max = Math.max(t.max, t.inflight);
      try { const r = await f(...a); await new Promise((z) => setTimeout(z, 400)); return r; } finally { t.inflight--; }
    };
  }`;
// State of the 6 pictures in the open DM, oldest first.
const IMGS = `const box = document.querySelector('#messages'); const br = box.getBoundingClientRect();
  return [...box.querySelectorAll('.attachments img')].map((n) => { const r = n.getBoundingClientRect();
    return { url: n.dataset.sealedUrl || n.dataset.sealed || '', src: n.getAttribute('src') || '', top: Math.round(r.top - br.top), dist: Math.round(Math.max(br.top - r.bottom, r.top - br.bottom)) }; });`;
const imgs = (w) => js(w, IMGS);
const waitFor = async (w, cond, ms = 6000) => { for (let i = 0; i < ms / 150; i++) { if (await js(w, `return !!(${cond})`)) return true; await wait(150); } return false; };

const filler = (i) => Array.from({ length: 240 }, (_, k) => `linha ${i}.${k} texto de enchimento`).join(' ').slice(0, 2600);

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 150000);
app.whenReady().then(async () => {
  const t0 = Date.now();
  stopServer();
  await startServer();
  console.log('server up in', Math.round((Date.now() - t0) / 1000), 's');
  const sfx = Date.now().toString(36).slice(-5);
  const A = mk('A', 0), B = mk('B', 520);
  await Promise.all([boot(A), boot(B)]);
  await signIn(A, 'register', 'ana_' + sfx, 'senha-da-ana', 'Ana');
  await signIn(B, 'register', 'beto_' + sfx, 'senha-do-beto', 'Beto');
  const a = await js(A, `return window.__bando.S.me`), b = await js(B, `return window.__bando.S.me`);
  ok(a?.pub && b?.pub, 'as duas contas têm chave');
  const code = await js(A, `const g = (await window.__bandoNet.request('guild:create', { name: 'img test' })).guild; window.__bando.S.guilds.set(g.id, g); return g.invite`);
  const gB = await js(B, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(code)} }); if (r.guild) window.__bando.S.guilds.set(r.guild.id, r.guild); return r.guild?.id || null`);
  await wait(800);
  await js(A, `await window.__bandoOpenDM(${JSON.stringify(b.id)});`);
  await wait(1200);
  ok(await js(A, `return !!document.querySelector('.main-head .e2e-tag.on')`), 'DM protegida');

  // 6 pictures, each after 2 long texts (so they sit far apart in the scroll).
  const colors = ['#F25AA8', '#3BA4F2', '#55D17A', '#F2C53B', '#9B5AF2', '#F2763B'];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      await js(A, `${type('#composer', filler(i * 2 + j))} document.querySelector('[data-send]').click();`);
      await wait(350);
    }
    const sent = await js(A, `
      const c = document.createElement('canvas'); c.width = 200; c.height = 120; const x = c.getContext('2d'); x.fillStyle = ${JSON.stringify(colors[i])}; x.fillRect(0, 0, 200, 120);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      window.__bandoAddFiles([new File([blob], 'foto${i}.png', { type: 'image/png' })]);
      for (let k = 0; k < 80 && (!window.__bando.S.pending.length || window.__bando.S.pending.some((p) => p.status !== 'done')); k++) await new Promise((r) => setTimeout(r, 100));
      const n0 = window.__bando.S.msgs.get(window.__bando.S.view.c).list.length;
      document.querySelector('[data-send]').click();
      for (let k = 0; k < 50 && window.__bando.S.msgs.get(window.__bando.S.view.c).list.length === n0; k++) await new Promise((r) => setTimeout(r, 100));
      return window.__bando.S.msgs.get(window.__bando.S.view.c).list.length > n0;`);
    if (!sent) console.log('  (imagem', i, 'não confirmou)');
  }
  await wait(1000);
  const dmId = await js(A, `return window.__bando.S.view.c`);
  const raw = await js(A, `return window.__bandoNet.request('msg:history', { channelId: ${JSON.stringify(dmId)} })`);
  const withImg = raw.messages.filter((m) => m.attachments?.length);
  ok(raw.messages.length === 18 && withImg.length === 6 && raw.messages.every((m) => m.enc), 'servidor tem 18 mensagens cifradas, 6 com foto', `msgs=${raw.messages.length} fotos=${withImg.length}`);

  // ---- Receiver opens the DM.
  await js(B, INSTRUMENT);
  await js(B, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await waitFor(B, `document.querySelectorAll('#messages .attachments img').length === 6`);
  await waitFor(B, `[...document.querySelectorAll('#messages .attachments img')].some((n) => (n.getAttribute('src') || '').startsWith('blob:'))`);
  await wait(1200);
  // The very instance made for this open: the leave check looks at it, not at "the last one made".
  const obs1 = await js(B, `const o = window.__dmObs1 = window.__bando.sealedObs; return { io: o instanceof IntersectionObserver, root: !!o && o.root === document.querySelector('#messages'), made: window.__t.made.length, same: o === window.__t.made.at(-1) }`);
  ok(obs1.io && obs1.root && obs1.same, 'sealedObs é um IntersectionObserver com root = #messages', JSON.stringify(obs1));
  let st = await imgs(B);
  console.log('  fotos:', st.map((s) => `${s.top}px:${s.src ? 'src' : '-'}`).join(' '));
  const visible = st.filter((s) => s.dist <= 0);
  ok(visible.length >= 1 && visible.every((s) => s.src.startsWith('blob:')), 'foto na tela ganhou src blob:', `visiveis=${visible.length}`);
  const far = st.filter((s) => s.dist > 600);
  ok(far.length >= 3 && far.every((s) => !s.src), 'fotos fora da tela (> 400px de margem) estão SEM src', `longe=${far.length}`);
  const filesAfterOpen = await js(B, `return window.__t.files`);
  ok(filesAfterOpen < 6 && filesAfterOpen >= 1, 'abrir a DM não baixou o histórico inteiro', `baixou=${filesAfterOpen}/6`);

  // Scroll to the oldest picture: it loads then.
  const oldest = st[0];
  ok(!oldest.src, 'foto mais antiga começa sem src');
  const box0 = await js(B, `const box = document.querySelector('#messages'); const img = box.querySelectorAll('.attachments img')[0];
    const before = box.scrollTop; box.scrollTop += img.getBoundingClientRect().top - box.getBoundingClientRect().top - 100; return { before, after: box.scrollTop }`);
  console.log('  rolou #messages', box0.before, '->', box0.after);
  const loaded0 = await waitFor(B, `(document.querySelectorAll('#messages .attachments img')[0].getAttribute('src') || '').startsWith('blob:')`, 6000);
  ok(loaded0, 'ao rolar até ela, a foto mais antiga ganha src blob:');
  await wait(800);
  st = await imgs(B);
  console.log('  fotos:', st.map((s) => `${s.top}px:${s.src ? 'src' : '-'}`).join(' '));
  const still = st.map((s, i) => (!s.src ? i : -1)).filter((i) => i >= 0);
  ok(still.length >= 1, 'ainda sobra foto do meio sem carregar (pra testar a volta)', `sem src: ${still.join(',')}`);
  const nat = await js(B, `return document.querySelectorAll('#messages .attachments img')[0].naturalWidth`);
  ok(nat === 200, 'a foto aberta é a imagem certa (200px)', 'w=' + nat);

  // ---- Leave the DM: the observer goes.
  const disc0 = await js(B, `return window.__t.disc`);
  await js(B, `window.__bandoGo('home');`);
  await wait(50);
  await waitFor(B, `!document.querySelector('#messages')`, 3000);
  await wait(100);
  const gone = await js(B, `const o = window.__dmObs1; return { obs: window.__bando.sealedObs === null ? null : (window.__bando.sealedObs === o ? 'o mesmo' : 'outro'), box: !!document.querySelector('#messages'), disc: window.__t.disc, mine: !!o && o.__disc === true, oldRootConnected: !!o?.root?.isConnected }`);
  ok(!gone.box, 'saiu da DM (sem #messages na tela)');
  ok(gone.obs === null, 'depois de sair, sealedObs === null', 'sealedObs: ' + gone.obs);
  ok(gone.mine && !gone.oldRootConnected, 'o observer DESTA abertura foi desconectado (e o root dele está solto)', JSON.stringify({ mine: gone.mine, total: `${disc0}->${gone.disc}` }));

  // ---- Back to the DM.
  const made0 = await js(B, `return window.__t.made.length`);
  await js(B, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await waitFor(B, `document.querySelectorAll('#messages .attachments img').length === 6`);
  await wait(800);
  const obs2 = await js(B, `const o = window.__bando.sealedObs; return { io: o instanceof IntersectionObserver, root: !!o && o.root === document.querySelector('#messages'), rootConnected: !!o?.root?.isConnected, isNew: !!o && o !== window.__t.made[${made0 - 1}], made: window.__t.made.length }`);
  ok(obs2.io && obs2.root && obs2.rootConnected && obs2.isNew && obs2.made > made0, '(regressão) na volta, sealedObs é um observer NOVO no #messages novo', JSON.stringify(obs2));
  await js(B, `window.__dmObs2 = window.__bando.sealedObs; return 1`);
  st = await imgs(B);
  console.log('  fotos:', st.map((s) => `${s.top}px:${s.src ? 'src' : '-'}`).join(' '));
  const vis2 = st.filter((s) => s.dist <= 0);
  ok(vis2.length >= 1 && vis2.every((s) => s.src.startsWith('blob:')), '(regressão) na volta, a foto na tela aparece de novo');
  const filesBack = await js(B, `return window.__t.files`);
  const target = still.find((i) => !st[i].src);
  ok(target != null, '(regressão) a foto do meio ainda está sem src na volta', 'idx=' + target);
  if (target != null) {
    await js(B, `document.querySelectorAll('#messages .attachments img')[${target}].scrollIntoView({ block: 'center' });`);
    ok(await waitFor(B, `(document.querySelectorAll('#messages .attachments img')[${target}].getAttribute('src') || '').startsWith('blob:')`), '(regressão) o observer novo carrega a foto do meio ao rolar até ela');
    const filesAfter = await js(B, `return window.__t.files`);
    ok(filesAfter > filesBack, '(regressão) e baixou de verdade (fetch novo)', `${filesBack}->${filesAfter}`);
  }
  // Leave again via a guild channel instead of home.
  await js(B, `window.__bandoGo(${JSON.stringify(gB)});`);
  await wait(300);
  // Not stuck = either the DM's own observer was disconnected and dropped (sealedObs is null or a
  // different one rooted at the live #messages), or it is still the current one AND its root is
  // the live, connected #messages. An observer left on a detached root fails both.
  const gone2 = await js(B, `const o = window.__dmObs2, cur = window.__bando.sealedObs, box = document.querySelector('#messages');
    return { box: !!box, same: cur === o, cur: cur === null ? null : 'set', dmDisc: !!o?.__disc, dmRootConnected: !!o?.root?.isConnected, dmRootIsBox: !!box && o?.root === box, curOk: cur === null || (cur.root === box && !!box?.isConnected) }`);
  console.log('  canal do bando:', JSON.stringify(gone2));
  const freed = gone2.dmDisc && !gone2.same && gone2.curOk;
  const live2 = gone2.same && !gone2.dmDisc && gone2.dmRootIsBox && gone2.dmRootConnected;
  ok(freed || live2, 'indo pra um canal do bando, o observer da DM não fica preso num root solto', JSON.stringify(gone2));

  // ---- Fresh PC (sign-in with the password): every picture in view at once, max 3 downloads in flight.
  const C = mk('C', 260);
  await boot(C);
  await js(C, INSTRUMENT);
  await signIn(C, 'login', 'beto_' + sfx, 'senha-do-beto');
  await js(C, INSTRUMENT + `; const s = document.createElement('style'); s.textContent = '#messages { height: 30000px !important; max-height: none !important; flex: none !important; overflow: visible !important; }'; document.head.append(s);`);
  await js(C, `await window.__bandoOpenDM(${JSON.stringify(a.id)});`);
  await waitFor(C, `document.querySelectorAll('#messages .attachments img').length === 6`);
  const allLoaded = await waitFor(C, `[...document.querySelectorAll('#messages .attachments img')].every((n) => (n.getAttribute('src') || '').startsWith('blob:'))`, 15000);
  const tC = await js(C, `return { files: window.__t.files, max: window.__t.max }`);
  ok(allLoaded && tC.files === 6, 'PC novo com tudo à vista: as 6 fotos carregam', JSON.stringify(tC));
  ok(tC.max === 3, 'no máximo 3 downloads ao mesmo tempo (e chegou a 3)', 'max=' + tC.max);

  ok(pageErrors.length === 0, 'sem erro de página (console nível 3)', pageErrors.slice(0, 3).join(' | '));
  if (BROKEN) {
    const dropped = await js(B, `return window.__dropped || 0`);
    ok(dropped > 0, 'controle BROKEN: derrubou a microtask "solta o observer" do renderMain (senão o controle não testou nada)', 'derrubadas: ' + dropped);
    console.log('  (BROKEN: as checagens de saída acima DEVEM falhar)');
  }
  console.log('tempo:', Math.round((Date.now() - t0) / 1000), 's');
  clearTimeout(hardStop);
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  stopServer();
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); clearTimeout(hardStop); stopServer(); app.exit(1); });
