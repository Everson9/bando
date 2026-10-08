// Moving someone between voice rooms (plan .specs/planos/mover-call.md), against a local "wrangler dev"
// this test starts on its own port and empty storage. No Electron, no media: Net clients in Node play
// the app's part (on 'voice:moved' they join the new room and confirm with 'voice:moved:ack').
//   Owner Ana, admin Edu, moderator Beto, members Caio and Dani; rooms "Sala 1" and "Sala 2".
// Run: node test/mover-call.js        (PORT=8815 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8815;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-mover-'));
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
  // The wrangler tree only, by PID (never by process name: the owner's own apps share the PC).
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
  // behaviour: 'ok' joins and confirms, 'silent' never answers, 'fail' answers with an error.
  async function account(name, v = '0.2.35') {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `mv_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true, v });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    const X = { net: n, me: r.me, moved: [], behaviour: 'ok', room: null };
    n.on('voice:moved', async (d) => {
      X.moved.push(d);
      if (X.behaviour === 'silent') return;
      if (X.behaviour === 'fail') return n.emit('voice:moved:ack', { moveId: d.moveId, ok: false, error: 'falhou de propósito' });
      const j = await n.request('voice:join', { roomId: d.roomId, state: { muted: true } });
      if (j?.ok) X.room = d.roomId;
      n.emit('voice:moved:ack', { moveId: d.moveId, ok: !!j?.ok });
    });
    return X;
  }
  const A = await account('ana'), E = await account('edu'), B = await account('beto'), C = await account('caio'), D = await account('dani'), O = await account('velho', '0.2.34');
  const g = (await A.net.request('guild:create', { name: 'mover' })).guild;
  for (const X of [E, B, C, D, O]) await X.net.request('guild:join', { code: g.invite });
  const r1 = g.channels.find((c) => c.type === 'voice').id;
  const r2 = (await A.net.request('channel:create', { guildId: g.id, name: 'Sala 2', type: 'voice' })).channel?.id;
  const text = g.channels.find((c) => c.type === 'text').id;
  ok(!!r2, 'segunda sala criada');
  await A.net.request('guild:role', { guildId: g.id, userId: E.me.id, role: 'admin' });
  await A.net.request('guild:role', { guildId: g.id, userId: B.me.id, role: 'mod' });
  const join = async (X, room) => { const j = await X.net.request('voice:join', { roomId: room, state: { muted: true } }); X.room = j?.ok ? room : X.room; return j; };
  for (const X of [B, C, D, O, E]) await join(X, r1);
  const move = (by, X, to, from = X.room) => by.net.request('voice:move', { guildId: g.id, userId: X.me.id, roomId: to, fromRoomId: from });

  // A second socket of Caio's account, not in a call: must not get the move.
  const C2 = new Net(BASE); nets.push(C2); await until(() => C2.connected, 10000);
  const c2moved = []; C2.on('voice:moved', (d) => c2moved.push(d));

  let r = await move(B, C, r2);
  ok(r.ok, 'moderador move membro: ok só depois do app dele confirmar', JSON.stringify(r));
  ok(C.room === r2 && C.moved.length === 1 && C.moved[0].room === 'Sala 2' && C.moved[0].by?.id === B.me.id, 'o membro recebeu voice:moved com a sala e quem moveu, e entrou na Sala 2', JSON.stringify(C.moved[0]));
  ok(c2moved.length === 0, 'o outro PC da mesma conta (fora da call) não recebeu nada');

  r = await move(C, D, r2);
  ok(!r.ok && /permissão/i.test(r.error), 'membro não move ninguém', r.error);
  r = await move(B, E, r2);
  ok(!r.ok && /permissão/i.test(r.error), 'moderador não move admin (cargo maior)', r.error);
  r = await move(B, D, text);
  ok(!r.ok && /inválida/i.test(r.error), 'sala de destino que é canal de texto: recusado', r.error);
  r = await move(B, D, r1, r2);
  ok(!r.ok && /mudou de sala/i.test(r.error), 'sala de origem desatualizada: recusado', r.error);
  r = await move(B, D, r1);
  ok(!r.ok && /nessa sala/i.test(r.error), 'mover pra sala onde a pessoa já está: recusado', r.error);
  r = await move(B, O, r2);
  ok(!r.ok && /versão antiga/i.test(r.error) && O.moved.length === 0, 'app antigo (0.2.34): quem moveu é avisado e nada é mandado', r.error);
  await D.net.request('voice:leave', {}); D.room = null;
  r = await move(B, D, r2, r1);
  ok(!r.ok && /não está em nenhuma sala/i.test(r.error), 'quem não está em call não é puxado', r.error);
  await join(D, r1);

  D.behaviour = 'fail';
  r = await move(B, D, r2);
  ok(!r.ok && /falhou de propósito/.test(r.error), 'o join na sala nova falhou: o erro chega pra quem moveu', r.error);
  D.behaviour = 'silent';
  const t0 = Date.now();
  r = await move(B, D, r2);
  ok(!r.ok && /não respondeu/.test(r.error) && Date.now() - t0 >= 9500, 'o app não confirma: depois de 10 s "não respondeu"', `${r.error} ${Date.now() - t0} ms`);

  // Two moderators at once: the newer move wins, the older one gets an error.
  D.behaviour = 'silent';
  const first = move(B, D, r2);
  await wait(300);
  D.behaviour = 'ok';
  const second = move(E, D, r2);
  // Dani's app answers only the move it is processing now (the second): emulate by acking the latest.
  const [a1, a2] = await Promise.all([first, second]);
  ok(!a1.ok && /outro moderador/i.test(a1.error), 'dois moderadores juntos: o primeiro recebe "outro moderador moveu"', a1.error);
  ok(a2.ok && D.room === r2, 'o segundo movimento vale e a pessoa vai pra sala', JSON.stringify(a2));

  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  finish(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); finish(1); });
