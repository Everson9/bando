// Call report carries the PC's load and whether my voice leaves the PC whole (13/10, WDOBLIZ's
// voice arriving 25-30% concealed with ~0 packets lost). Two REAL apps (`electron .`, test profiles,
// fake mic, muted) in one voice room against a local "wrangler dev" this test starts.
//   report.pc: whole-PC processor %, the app's share, cores, model, memory;
//   report.pcAudio.mic: device frames dropped (MediaStreamTrack stats) and latency;
//   report.pcAudio.out: seconds of voice handed to WebRTC per second (1.0 = whole), last 1 s and
//   since the previous report.
// Run: node test/relatorio-pc.mjs        (PORT=8819)
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8819;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const until = async (fn, ms = 8000, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-relpc-'));
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--var', 'ADMIN_KEY:relpc-test'],
  { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const apps = [];
const kill = (p) => { if (!p?.pid) return; if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); try { p.kill('SIGKILL'); } catch {} };
// By PID only (never by process name: the owner's own Bando shares the PC).
const done = (code) => { apps.forEach(kill); kill(wr); setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} process.exit(code); }, 800); };
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); done(1); });

async function openApp(tag) {
  const dbg = 9500 + Math.floor(Math.random() * 400);
  const env = { ...process.env, BANDO_QUIET: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  const p = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['electron', '.', '--perfil=' + tag, `--remote-debugging-port=${dbg}`, '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    { cwd: root, env, stdio: 'ignore', shell: process.platform === 'win32' });
  apps.push(p);
  let page;
  for (let i = 0; i < 60 && !page; i++) { await wait(1000); try { page = (await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch {} }
  if (!page) throw new Error('app não abriu');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval failed');
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await run(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(BASE)})); localStorage.setItem('bando.actGames', 'false'); localStorage.setItem('bando.actMusic', 'false'); location.reload(); return 1`).catch(() => {});
  await wait(4000);
  await run(`const t = (s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    t('[name=name]', ${JSON.stringify(tag)}); t('[name=username]', ${JSON.stringify('zzrp_' + tag)}); t('[name=password]', 'senha-de-teste-123');
    document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit(); return 1`);
  if (!(await until(() => run(`return !!window.__bando?.S?.me`), 15000))) throw new Error('conta de ' + tag);
  return { run };
}

try {
  const up = await until(async () => { try { return (await fetch(BASE + '/api/turn')).status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu');
  if (!up) done(1);
  const sfx = Date.now().toString(36).slice(-5);
  const A = await openApp('a' + sfx), B = await openApp('b' + sfx);
  const g = await A.run(`return (await window.__bandoNet.request('guild:create', { name: 'relpc' })).guild`);
  await B.run(`return (await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} })).ok`);
  for (const X of [A, B]) await X.run(`location.reload(); return 1`).catch(() => {});
  for (const X of [A, B]) await until(() => X.run(`return !!document.querySelector('[data-g="${g.id}"]')`), 15000);
  for (const X of [A, B]) {
    await X.run(`document.querySelector('[data-g="${g.id}"]').click(); return 1`);
    await wait(800);
    await X.run(`[...document.querySelectorAll('[data-v]')][0].click(); return 1`);
  }
  ok(await until(() => A.run(`return window.__bando.engine.peers.size > 0 || window.__bando.engine.vozes?.size > 0`), 20000), 'os dois na call');
  await wait(6000);
  // A first report sets the "since" mark; the second measures 8 s of voice.
  await A.run(`return !!(await window.__bando.engine.callReport())`);
  await wait(8000);
  const rep = await A.run(`const d = await window.__bando.engine.callReport(); const m = await window.bando.metrics(); return { pcAudio: d.pcAudio, m, inA: (d.peers || []).flatMap((p) => p.in || []).find((x) => x.kind === 'audio') }`);
  console.log('INFO', JSON.stringify(rep));
  const pa = rep?.pcAudio;
  ok(typeof rep?.m?.sysCpu === 'number' && rep.m.sysCpu >= 0 && rep.m.sysCpu <= 100 && rep.m.cores > 0, 'CPU do PC inteiro lida', `${rep?.m?.sysCpu}% de ${rep?.m?.cores} núcleos`);
  ok(typeof pa?.mic?.dropPct === 'number' && pa.mic.dropPct >= 0 && pa.mic.dropPct <= 100, 'quadros do mic perdidos medidos', JSON.stringify(pa?.mic));
  ok(typeof pa?.out?.r1s === 'number' && pa.out.r1s > 0.8 && pa.out.r1s < 1.2, 'voz sai em tempo real (último 1 s)', JSON.stringify(pa?.out));
  ok(typeof pa?.out?.since === 'number' && pa.out.since > 0.8 && pa.out.since < 1.2 && pa.out.sinceS >= 8, 'voz sai em tempo real (desde o último relatório)', JSON.stringify(pa?.out));
  ok(typeof rep?.inA?.bufMs === 'number' && typeof rep?.inA?.speechConcealPct === 'number', 'voz recebida: atraso do buffer e inventado sem silêncio', JSON.stringify(rep?.inA));
  // B hears A badly -> the server asks A's app, which reports its own side of that minute.
  const aId = await A.run(`return window.__bando.S.me.id`);
  const vb = await B.run(`return (await window.__bandoNet.request('call:report', { trigger: 'voice-bad', data: { v: 1, why: { uid: ${JSON.stringify(aId)}, reason: 'teste' } } })).ok`);
  ok(vb, 'B manda voice-bad sobre o A');
  const admin = (body) => fetch(BASE + '/api/admin', { method: 'POST', headers: { 'x-release-key': 'relpc-test', 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  let asked = null;
  await until(async () => { const r = await admin({ op: 'reports', trigger: 'asked' }); asked = r.reports?.[0]; return !!asked; }, 20000, 1000);
  ok(asked?.user?.id === aId && !!asked?.data?.pc && !!asked?.data?.pcAudio, 'A manda o próprio relatório na hora (com pc e pcAudio)', JSON.stringify({ who: asked?.user?.id === aId, pc: !!asked?.data?.pc, pcAudio: asked?.data?.pcAudio }));
  // A second complaint within 3 min doesn't ask again.
  await B.run(`return (await window.__bandoNet.request('call:report', { trigger: 'voice-bad', data: { v: 1, why: { uid: ${JSON.stringify(aId)} } } })).ok`).catch(() => {});
  await wait(4000);
  const n = (await admin({ op: 'reports', trigger: 'asked' })).reports?.length;
  ok(n === 1, 'segundo pedido em menos de 3 min não repete', String(n));
  // The app adds data.pc in sendCallReport: the manual "reportar problema" path.
  await wait(11000); // the server takes one report per account every 10 s
  // My PC too busy to make my voice: the real reading is ~1.0; then the reading is faked at 0.6 and the
  // app must switch to the light filter (browser's own), say so, report it, and the voice keep flowing.
  // (the app reads it every 5 s too: a read right after the app's own comes back null, so read again)
  const lerVoz = async () => { let v = null; for (let k = 0; k < 6 && typeof v !== 'number'; k++) { await wait(2500); v = await A.run(`return await window.__bando.engine.vozSaindo()`); } return v; };
  const real = await lerVoz();
  ok(typeof real === 'number' && real > 0.9 && real < 1.1, 'voz saindo medida em ~1,0 numa call normal', String(real));
  const den0 = await A.run(`return window.__bando.engine.denoiserKind`);
  await A.run(`localStorage.removeItem('bando.reports'); return 1`); // the app's own 2 min gap between auto reports
  await A.run(`window.__bando.engine.vozSaindo = async () => 0.6; return 1`);
  const leve = await until(() => A.run(`return window.__bando.engine.denoiserKind === 'browser' && window.__bando.engine.micLeve === true`), 20000, 500);
  ok(den0 === 'rnnoise' && leve, 'PC sem fôlego: troca sozinho pro filtro leve', den0 + ' -> ' + (await A.run(`return window.__bando.engine.denoiserKind`)));
  ok(await A.run(`return [...document.querySelectorAll('.toast')].some((t) => /filtro leve/.test(t.textContent))`), 'avisa a pessoa na tela');
  ok(await until(async () => (await admin({ op: 'reports', trigger: 'mic-leve' })).reports?.length === 1, 15000, 1000), 'relatório mic-leve guardado');
  await A.run(`delete window.__bando.engine.vozSaindo; return 1`);
  const depois = await lerVoz();
  ok(typeof depois === 'number' && depois > 0.9, 'voz segue saindo inteira com o filtro leve', String(depois));
  await wait(11000);
  const sent = await A.run(`const r = await window.__bandoNet.request('call:report', { trigger: 'manual', data: { v: 1, pc: { cpu: 1 } } }); return r.ok`);
  ok(sent, 'servidor aceita relatório com pc');
} catch (e) { ok(false, 'exceção', e?.stack || String(e)); }
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO VERDE');
done(fails ? 1 : 0);
