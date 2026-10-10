// Rádio: repeat mode (music:loop 'off' | 'all' | 'one'), server side, against a local "wrangler dev"
// this test starts (own port, empty storage). Net clients in Node; no YouTube lookups (ids given).
// Run: node test/radio-repetir.js        (PORT=8817 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8817;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-loop-'));
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', persist],
  { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let wrLog = '';
wr.stdout.on('data', (b) => { wrLog += b; });
wr.stderr.on('data', (b) => { wrLog += b; });
const nets = [];
let finished = false;
function finish(code) {
  if (finished) return; finished = true;
  for (const n of nets) try { n.close(); } catch {}
  if (process.platform === 'win32' && wr.pid) spawnSync('taskkill', ['/PID', String(wr.pid), '/T', '/F'], { stdio: 'ignore' });
  try { wr.kill('SIGKILL'); } catch {}
  setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} process.exit(code); }, 800);
}
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); fails++; finish(1); });
const until = async (fn, ms = 8000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

(async () => {
  const up = await until(async () => { try { const r = await fetch(BASE + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-600));
  if (!up) return finish(1);
  const { Net } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'net.js')).href);
  const sfx = Date.now().toString(36).slice(-5);
  async function account(name) {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `rl_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true, v: '0.2.35' });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    const X = { net: n, me: r.me, watch: [], music: [] };
    n.on('watch:update', (d) => X.watch.push(d));
    n.on('music:update', (d) => X.music.push(d));
    return X;
  }
  const A = await account('ana'), B = await account('beto'), F = await account('fabio');
  const g = (await A.net.request('guild:create', { name: 'repetir' })).guild;
  for (const X of [B, F]) await X.net.request('guild:join', { code: g.invite });
  const r1 = g.channels.find((c) => c.type === 'voice').id;
  for (const X of [A, B]) await X.net.request('voice:join', { roomId: r1, state: { muted: true } });
  const M = (X, ev, extra = {}) => X.net.request(ev, { roomId: r1, ...extra });
  const st = async () => (await M(A, 'music:get')).state;

  let r = await M(A, 'music:loop', { mode: 'one' });
  ok(!r.ok, 'sem música: repetir recusado', r.error);
  r = await M(A, 'music:add', { items: [{ id: 'dQw4w9WgXcQ', title: 'um' }, { id: 'jNQXAC9IVRw', title: 'dois' }], label: 'lista' });
  ok(r.ok, 'duas músicas na Rádio', JSON.stringify(r).slice(0, 100));
  let s = await st();
  ok(s.current?.title === 'um' && s.queue.length === 1, 'toca "um", "dois" na fila');
  r = await M(F, 'music:loop', { mode: 'one' });
  ok(!r.ok, 'quem não está na call não mexe no repetir', r.error);
  r = await M(A, 'music:loop', { mode: 'xyz' });
  ok(!r.ok, 'modo inválido recusado');

  // 'one': the song starts over under a new key; the queue stays.
  r = await M(B, 'music:loop', { mode: 'one' });
  s = await st();
  ok(r.ok && s.loop === 'one' && B.music.pop()?.state?.loop === 'one', 'Beto liga "repetir esta" e todo mundo recebe');
  const k1 = s.current.key;
  await wait(7000);
  await M(A, 'music:ended', { key: k1 });
  await M(B, 'music:ended', { key: k1 });
  s = await st();
  ok(s.current?.title === 'um' && s.current.key !== k1 && s.queue.length === 1 && s.current.startedAt > Date.now(), '"um" acabou: recomeça com chave nova, fila igual (dois avisos = um recomeço só)', JSON.stringify(s.current).slice(0, 120));
  // An error, or an "ended" right after the start (old app), moves on instead of looping.
  await M(A, 'music:ended', { key: s.current.key });
  s = await st();
  ok(s.current?.title === 'dois' && !s.queue.length && s.loop === 'one', '"acabou" logo no começo (música que não toca): passa pra próxima mesmo repetindo');
  await wait(7000);
  await M(A, 'music:ended', { key: s.current.key, error: true });
  s = await st();
  ok(!s.current && !s.queue.length, 'erro de reprodução: não repete, fila acaba');

  // 'all': the queue goes round.
  await M(A, 'music:add', { items: [{ id: 'dQw4w9WgXcQ', title: 'um' }, { id: 'jNQXAC9IVRw', title: 'dois' }], label: 'lista' });
  r = await M(A, 'music:loop', { mode: 'all' });
  s = await st();
  ok(r.ok && s.loop === 'all' && s.current?.title === 'um', 'repetir a fila ligado');
  await wait(7000);
  await M(A, 'music:ended', { key: s.current.key });
  s = await st();
  ok(s.current?.title === 'dois' && s.queue.length === 1 && s.queue[0].title === 'um' && s.queue[0].startedAt === undefined, '"um" acabou: "dois" toca, "um" volta pro fim da fila (sem hora de início)', JSON.stringify(s.queue[0]).slice(0, 120));
  r = await M(B, 'music:skip');
  s = await st();
  ok(s.current?.title === 'um' && s.queue[0]?.title === 'dois', 'pular também devolve a música pro fim');
  await M(A, 'music:remove', { key: s.queue[0].key });
  const k2 = (await st()).current.key;
  await wait(7000);
  await M(A, 'music:ended', { key: k2 });
  s = await st();
  ok(s.current?.title === 'um' && s.current.key !== k2 && !s.queue.length, 'fila de uma música só: ela volta com chave nova (todo mundo recarrega)');

  r = await M(A, 'music:loop', { mode: 'off' });
  s = await st();
  ok(r.ok && s.loop === undefined, 'repetir desligado');
  await wait(7000);
  await M(A, 'music:ended', { key: s.current.key });
  s = await st();
  ok(!s.current && !s.queue.length, 'desligado: acabou, parou');
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  finish(fails ? 1 : 0);
})();
