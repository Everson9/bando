// Invisible mode against a local "wrangler dev" this test starts on its own port (and its own empty
// storage). No Electron, no media: the real Net client runs in Node, one socket per "PC".
//   Ana and Beto share a bando. Beto goes invisible: Ana gets an ordinary "offline", Beto's own PCs keep
//   seeing him online (bootstrap me.invisible, 'me:invisible' to his other PC). While invisible his
//   logins/logouts reach nobody, Ana's online list leaves him out, his "digitando…" is dropped, his
//   messages still arrive, "Chamar a galera" still rings him but doesn't count him, and joining a call
//   shows him in that room's participants. It survives reconnects (kept on the account). Going back
//   online is an ordinary "online" for Ana. Bad input and the 10-a-minute limit are refused.
// Run: node test/invisivel.js        (PORT=8814 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8814;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-invisivel-'));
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
  globalThis.window = globalThis;
  const { Net } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'net.js')).href);

  // One "PC": a socket that records every event it gets.
  async function pc() {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    n.events = [];
    for (const t of ['presence', 'typing', 'msg:new', 'voice:update', 'voice:summon', 'me:invisible']) n.on(t, (d) => n.events.push({ t, d }));
    return n;
  }
  const got = (n, t, f = () => true) => n.events.filter((e) => e.t === t && f(e.d));
  const sfx = Date.now().toString(36).slice(-5);
  async function account(name) {
    const n = await pc();
    const r = await n.request('auth:register', { username: `zzinv_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    return { net: n, me: r.me, token: r.token, boot: r };
  }
  async function signIn(token) { const n = await pc(); const r = await n.request('auth:token', { token }); return { net: n, boot: r }; }

  const A = await account('ana'), B = await account('beto');
  ok(B.boot.me.invisible === false, 'conta nova começa online (me.invisible false no bootstrap)', JSON.stringify(B.boot.me));
  const g = (await A.net.request('guild:create', { name: 'invisivel' })).guild;
  await B.net.request('guild:join', { code: g.invite });
  const text = g.channels.find((c) => c.type === 'text').id;
  const voice = g.channels.find((c) => c.type === 'voice').id;
  ok(await until(() => got(A.net, 'presence', (d) => d.userId === B.me.id && d.online).length > 0), 'Ana vê o Beto online ao entrar no bando');

  // Bad input (an app that sends something else) is refused and changes nothing.
  let r = await B.net.request('presence:set', { invisible: 'sim' });
  ok(!r.ok, 'presence:set sem booleano: recusado', r.error);

  // ---------- Beto goes invisible ----------
  const B2 = await signIn(B.token); // Beto's second PC
  A.net.events.length = 0;
  r = await B.net.request('presence:set', { invisible: true });
  ok(r.ok && r.invisible === true, 'Beto ficou invisível', JSON.stringify(r));
  ok(await until(() => got(A.net, 'presence', (d) => d.userId === B.me.id && d.online === false).length === 1), 'Ana recebeu um "offline" comum do Beto');
  ok(await until(() => got(B2.net, 'me:invisible', (d) => d.invisible === true).length === 1), 'o outro PC do Beto foi avisado (me:invisible)');
  ok(got(B.net, 'presence', (d) => d.userId === B.me.id && d.online === false).length === 0, 'os PCs do Beto não recebem "offline" dele mesmo');

  // His third PC connecting reaches nobody; its bootstrap says he is invisible and online for himself.
  A.net.events.length = 0;
  const B3 = await signIn(B.token);
  ok(B3.boot.me.invisible === true && B3.boot.online.includes(B.me.id), 'bootstrap do Beto: me.invisible true e ele na própria lista de online', JSON.stringify({ inv: B3.boot.me.invisible, online: B3.boot.online }));
  B3.net.close();
  await wait(1500);
  ok(got(A.net, 'presence', (d) => d.userId === B.me.id).length === 0, 'PC do Beto entrando e saindo: Ana não recebe nada');

  // Ana reconnecting: her online list leaves him out.
  const A2 = await signIn(A.token);
  ok(A2.boot.online.includes(A.me.id) && !A2.boot.online.includes(B.me.id), 'lista de online da Ana (reconexão) sem o Beto', JSON.stringify(A2.boot.online));
  ok(!JSON.stringify(A2.boot.users).includes('invisible'), 'perfil público do Beto não diz que ele está invisível');
  A2.net.close();

  // Typing is dropped, messages still go through.
  B.net.emit('typing', { channelId: text });
  r = await B.net.request('msg:send', { channelId: text, content: 'oi, tô aqui sem aparecer' });
  ok(r.ok !== false, 'Beto invisível manda mensagem normalmente', JSON.stringify(r).slice(0, 120));
  ok(await until(() => got(A.net, 'msg:new', (m) => m.authorId === B.me.id).length === 1), 'Ana recebeu a mensagem do Beto');
  ok(got(A.net, 'typing', (d) => d.userId === B.me.id).length === 0, 'Ana não recebeu "digitando…" do Beto invisível');

  // "Chamar a galera": Beto gets the call, Ana's count doesn't include him.
  await A.net.request('voice:join', { roomId: voice, state: { muted: true } });
  r = await A.net.request('voice:summon', {});
  ok(r.ok && r.n === 0, 'chamar a galera: contagem da Ana não conta o Beto invisível', JSON.stringify(r));
  ok(await until(() => got(B.net, 'voice:summon').length > 0), 'mas o Beto recebeu o chamado');

  // Joining the call shows him in it (the people in the call see who is talking).
  A.net.events.length = 0;
  r = await B.net.request('voice:join', { roomId: voice, state: { muted: true } });
  ok(r.ok, 'Beto invisível entra na call');
  ok(await until(() => got(A.net, 'voice:update', (d) => d.roomId === voice && d.participants.some((p) => p.userId === B.me.id)).length > 0), 'Ana vê o Beto na lista da call');
  ok(got(A.net, 'presence', (d) => d.userId === B.me.id).length === 0, 'entrar na call não manda "online" do Beto');
  // Outside the room the rest of the bando doesn't see him in it (0.2.33).
  A.net.events.length = 0;
  await A.net.request('voice:leave', {});
  const lastFor = (n) => got(n, 'voice:update', (d) => d.roomId === voice).pop()?.d;
  await until(() => lastFor(A.net));
  ok(lastFor(A.net) && !lastFor(A.net).participants.some((p) => p.userId === B.me.id), 'Ana fora da call: a sala aparece sem o Beto invisível', JSON.stringify(lastFor(A.net)?.participants?.map((p) => p.userId === B.me.id ? 'beto' : 'outro')));
  A.net.events.length = 0;
  r = await B.net.request('presence:set', { invisible: false });
  ok(r.ok && await until(() => lastFor(A.net)?.participants?.some((p) => p.userId === B.me.id)), 'Beto fica visível na call: a Ana passa a ver ele na sala');
  A.net.events.length = 0;
  r = await B.net.request('presence:set', { invisible: true });
  ok(r.ok && await until(() => lastFor(A.net) && !lastFor(A.net).participants?.some((p) => p.userId === B.me.id)), 'Beto volta a invisível: some da sala pra Ana');
  await B.net.request('voice:leave', {});

  // All of Beto's PCs drop: Ana gets nothing. He comes back: still invisible, Ana still gets nothing.
  A.net.events.length = 0;
  B.net.close(); B2.net.close();
  await wait(1500);
  ok(got(A.net, 'presence', (d) => d.userId === B.me.id).length === 0, 'Beto desconectou de todos os PCs: Ana não recebe "offline"');
  const B4 = await signIn(B.token);
  ok(B4.boot.me.invisible === true, 'reconectou: continua invisível (fica na conta)');
  await wait(800);
  ok(got(A.net, 'presence', (d) => d.userId === B.me.id).length === 0, 'reconexão do Beto invisível: Ana não recebe "online"');

  // ---------- back online ----------
  r = await B4.net.request('presence:set', { invisible: false });
  ok(r.ok && r.invisible === false, 'Beto voltou pro online');
  ok(await until(() => got(A.net, 'presence', (d) => d.userId === B.me.id && d.online === true).length === 1), 'Ana recebeu um "online" comum do Beto');
  B4.net.emit('typing', { channelId: text });
  ok(await until(() => got(A.net, 'typing', (d) => d.userId === B.me.id).length === 1), 'online de novo: "digitando…" volta');

  // Flipping too fast: 10 a minute at most (2 already used above, so 8 more pass, then refused).
  let refused = null;
  for (let i = 0; i < 10 && !refused; i++) { const x = await B4.net.request('presence:set', { invisible: i % 2 === 0 }); if (!x.ok) refused = x; }
  ok(refused && /demais/.test(refused.error || ''), 'trocar de status mais de 10 vezes no minuto: recusado', JSON.stringify(refused));

  if (fails && process.env.LOG) console.log(wrLog.slice(-6000));
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  finish(fails ? 1 : 0);
})().catch((err) => { console.log('FAIL', err?.stack || err); fails++; finish(1); });
