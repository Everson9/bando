// Opens the REAL app (dev `electron .` or a packaged build) with a test profile, drives it over the
// Chrome DevTools Protocol and checks it works end to end against a local "wrangler dev":
// window loads, sign-up, DM key made, shortcuts module, no page errors.
// Run (Node 22+): SERVER=http://localhost:8799 node test/smoke-app.mjs [path to app binary]
// Without a binary it runs `electron .` from the repo.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = process.env.SERVER || 'http://localhost:8799';
const PORT = +process.env.SMOKE_PORT || 9333 + Math.floor(Math.random() * 500); // SMOKE_PORT: fixed debug port
const bin = process.argv[2];
const args = ['--perfil=smoke' + Date.now().toString(36), `--remote-debugging-port=${PORT}`];
const env = { ...process.env, BANDO_QUIET: '1' }; // 2nd monitor, no focus (app/main.js)
delete env.ELECTRON_RUN_AS_NODE;
const child = bin
  ? spawn(bin, args, { env, stdio: 'ignore' })
  : spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['electron', '.', ...args], { cwd: root, env, stdio: 'ignore', shell: process.platform === 'win32' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
// Windows: take the tree down BEFORE killing the shell, or its electron children are orphaned and stay open.
const done = (code) => { if (process.platform === 'win32' && child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); try { child.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(code), 500); };

let page;
for (let i = 0; i < 60 && !page; i++) {
  await wait(1000);
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch {}
}
ok(!!page, 'o app abriu a janela principal');
if (!page) done(1);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval failed');
  return r.result?.result?.value;
};
await send('Runtime.enable');

try {
  ok(await run(`return !!document.querySelector('#auth-form')`), 'tela de entrada carregou');
  const info = await run(`return { platform: window.bando.platform, version: window.bando.version }`);
  console.log('INFO', JSON.stringify(info));
  await run(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload(); return 1`).catch(() => {});
  await wait(4000);
  const user = 'smk_' + Date.now().toString(36).slice(-6);
  await run(`const t = (s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    t('[name=name]', 'Smoke'); t('[name=username]', '${user}'); t('[name=password]', 'senha-smoke-1');
    document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit(); return 1`);
  await wait(5000);
  const me = await run(`return window.__bando?.S?.me || null`);
  ok(me?.username === user, 'criou a conta e entrou');
  ok(!!me?.pub, 'gerou a chave das conversas protegidas');
  const hk = await run(`try { return await window.bando.hotkeys.status(); } catch (e) { return { error: String(e) }; }`);
  ok(hk && !hk.error, 'módulo de atalhos (nativo) respondeu', JSON.stringify(hk).slice(0, 160));
  const devs = await run(`const d = await navigator.mediaDevices.enumerateDevices(); return d.length`);
  ok(typeof devs === 'number', 'consegue listar microfone/câmera', String(devs));
  ok(await run(`return !!document.querySelector('#rail') && !document.querySelector('#app').hidden`), 'tela principal aberta');
  // Windows: the live capture through the REAL main process (app/capture.js handler) with PC sound,
  // the way rtc.js starts a live (app/renderer/live-audio.js). Hosted Macs can't capture the screen.
  if (process.platform === 'win32') {
    const cap = await run(`const srcs = (await window.bando.screenSources()).filter((s) => s.kind === 'screen');
      if (!srcs.length) return { error: 'no screen' };
      const { captureScreen, preloadNativeOpener } = await import('./live-audio.js');
      const excludable = await window.bando.audioExcludable();
      const native = (await window.bando.nativeAudio?.supported?.()) ? preloadNativeOpener() : null;
      const r = await captureScreen({ sourceId: srcs[srcs.length - 1].id, audio: true, excludable, native, select: (sel) => window.bando.selectScreen(sel),
        video: { width: { max: 640 }, height: { max: 360 }, frameRate: { max: 5 } } });
      const a = r.stream.getAudioTracks()[0], v = r.stream.getVideoTracks()[0];
      const chunks = a?.nativeStats ? (await new Promise((res) => setTimeout(res, 1500)), (await a.nativeStats())?.chunks) : null;
      const out = { excludable, native: !!native, chunks, mode: r.audioMode, fellBack: r.fellBack, video: v?.readyState, audio: a?.readyState, device: a?.getSettings().deviceId, tried: r.tried };
      r.stream.getTracks().forEach((t) => t.stop());
      return out;`);
    ok(cap?.video === 'live' && cap?.audio === 'live' && cap?.mode === (cap?.excludable ? 'exclude' : cap?.native ? 'native' : 'loopback') && !cap?.fellBack,
      'live com som do PC pelo main real', JSON.stringify(cap).slice(0, 300));
  }
  // SHOTS=<dir>: screenshot every settings tab, closed and with "Opções avançadas" open (no keys).
  if (process.env.SHOTS) {
    const fs = await import('node:fs');
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    const snap = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Page.enable');
    await run(`document.querySelector('[data-settings]').click(); return 1`);
    await wait(800);
    for (const tab of ['conta', 'voz', 'atalhos', 'notif', 'sobreposicao', 'desempenho']) {
      const okTab = await run(`const b = document.querySelector('[data-tab="${tab}"]'); if (!b) return false; b.click(); return true`);
      await wait(700);
      if (!okTab) { ok(false, 'aba ' + tab + ' existe'); continue; }
      await snap('set-' + tab);
      const adv = await run(`const d = [...document.querySelectorAll('#settings-body details.advanced')]; d.forEach((x) => (x.open = true)); return d.length`);
      await wait(400);
      if (adv) await snap('set-' + tab + '-avancado');
      const errs = await run(`return document.querySelector('#settings-body')?.textContent.trim().length || 0`);
      ok(errs > 20, 'aba ' + tab + ' desenhou', adv ? 'com avançadas' : 'sem avançadas');
      await run(`document.querySelectorAll('#settings-body details.advanced').forEach((x) => (x.open = false)); return 1`);
    }
  }
  // EXPECT_UPDATE=1: the server says a newer version exists (fake release info put in local R2).
  // An app that can't update itself (Mac, or not packaged) must show the "download" notice.
  if (process.env.EXPECT_UPDATE) {
    let note = null;
    for (let i = 0; i < 20 && !note; i++) {
      await wait(1000);
      note = await run(`const a = document.querySelector('#conn-status a.update-btn'); const pop = [...document.querySelectorAll('.modal')].find((m) => /vers[aã]o/i.test(m.textContent)); return a ? { text: a.textContent, href: a.getAttribute('href'), popup: !!pop } : null`);
    }
    ok(!!note && /dispon/i.test(note.text), 'aviso de versão nova aparece', JSON.stringify(note));
    ok(!!note && /\/download\/mac$/.test(note.href), 'aviso leva pro download do Mac', note?.href || '');
  }
} catch (e) {
  ok(false, 'roteiro do teste', String(e).slice(0, 200));
}
const real = errors.filter((e) => e && !/hotkeys:status|favicon|ERR_CONNECTION_REFUSED/.test(e));
ok(real.length === 0, 'sem erros na página', real.slice(0, 3).join(' | ').slice(0, 300));
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
done(fails ? 1 : 0);
