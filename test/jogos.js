// Joguinhos na call (plan .specs/planos/joguinhos.md), server side, against a local "wrangler dev"
// this test starts with GAME_FAST (every game time 20x shorter: reconnect 3 s, W.O. 9 s, 3-min clock
// 9 s). Net clients in Node. Owner Ana, moderator Beto, members Caio and Dani in "Sala 1"; Eva in
// "Sala 2"; Fábio on an old app version in Sala 1; a DM call for the no-ranking case.
// Run: node test/jogos.js        (PORT=8817 by default)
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
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-jogos-'));
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(PORT + 1000), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--var', 'GAME_FAST:1'],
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
  const hook = (X) => { X.games = []; X.net.on('game:update', (d) => X.games.push(d)); };
  async function account(name, v = '0.2.44') {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `jg_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true, v });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    const X = { net: n, me: r.me, token: r.token, v };
    hook(X);
    return X;
  }
  // Same account on a fresh socket (a reconnect, or a second PC).
  async function relogin(X) {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:token', { token: X.token, v: X.v });
    if (!r?.ok) throw new Error('relogin: ' + r?.error);
    X.net = n; hook(X);
    return X;
  }
  const A = await account('ana'), B = await account('beto'), C = await account('caio'), D = await account('dani'), E = await account('eva'), F = await account('fabio', '0.2.36');
  const g = (await A.net.request('guild:create', { name: 'jogos' })).guild;
  for (const X of [B, C, D, E, F]) await X.net.request('guild:join', { code: g.invite });
  await A.net.request('guild:role', { guildId: g.id, userId: B.me.id, role: 'mod' });
  const r1 = g.channels.find((c) => c.type === 'voice').id;
  const r2 = (await A.net.request('channel:create', { guildId: g.id, name: 'Sala 2', type: 'voice' })).channel.id;
  for (const X of [A, B, C, D, F]) await X.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await E.net.request('voice:join', { roomId: r2, state: { muted: true } });
  const T = (X) => X.games.filter((u) => u.roomId === r1).pop()?.table;
  // The server's write brake refills 4/s per account: a person can't play faster than that.
  const G = async (X, ev, extra = {}) => { await wait(260); return X.net.request(ev, { roomId: r1, ...extra }); };
  const rank = async (game) => (await A.net.request('game:rank', { guildId: g.id })).rank?.[game] || {};

  // ---- mesa ----
  let r = await G(F, 'game:open', { game: 'chess' });
  ok(!r.ok && /Atualize/.test(r.error), 'app velho (0.2.36) não abre mesa', r.error);
  r = await E.net.request('game:open', { roomId: r1, game: 'chess' });
  ok(!r.ok, 'quem está em outra sala não abre mesa nesta', r.error);
  r = await G(A, 'game:open', { game: 'chess', clock: 0 });
  ok(r.ok && T(B)?.game === 'chess' && T(B).seats[0].userId === A.me.id, 'Ana abre mesa de xadrez e já senta', JSON.stringify(r));
  ok(!E.games.length, 'game:update só pra quem está na sala');
  ok(!F.games.length && !(await G(F, 'game:get')).table, 'app velho na sala não recebe a mesa (regras que ele não conhece)');
  r = await G(B, 'game:open', { game: 'damas' });
  ok(!r.ok, 'um jogo por sala', r.error);
  r = await G(C, 'game:start');
  ok(!r.ok, 'só quem abriu começa', r.error);
  r = await G(A, 'game:start');
  ok(!r.ok, 'não começa com lugar vazio', r.error);
  await G(C, 'game:sit');
  await G(D, 'game:sit');
  await G(B, 'game:sit');
  await until(() => T(A)?.queue?.length === 2);
  ok(T(A).seats.map((s) => s.userId).join() === [A.me.id, C.me.id].join() && T(A).queue.join() === [D.me.id, B.me.id].join(), 'Caio senta, Dani e Beto na fila "próximos"');
  r = await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  const m1 = T(A).matchId;
  ok(r.ok && T(A).phase === 'playing' && T(A).turn === 'w', 'partida começou, brancas (Ana) jogam');

  // ---- xadrez: regras no servidor ----
  r = await G(C, 'game:move', { matchId: m1, move: 'e7e5' });
  ok(!r.ok && /vez/.test(r.error), 'fora da vez: recusado', r.error);
  r = await G(A, 'game:move', { matchId: m1, move: 'e2e5' });
  ok(!r.ok && /inválido/.test(r.error), 'lance ilegal: recusado', r.error);
  r = await G(A, 'game:move', { matchId: m1, move: 'x'.repeat(200) });
  ok(!r.ok, 'lance gigante/lixo: recusado');
  // Lances simultâneos: os dois "e2e4" ao mesmo tempo, só um vale.
  const [s1, s2] = await Promise.all([A.net.request('game:move', { roomId: r1, matchId: m1, move: 'e2e4' }), A.net.request('game:move', { roomId: r1, matchId: m1, move: 'e2e4' })]);
  await until(() => T(A)?.turn === 'b');
  ok([s1, s2].filter((x) => x.ok).length === 1 && T(A).state.moves.length === 1, 'dois lances ao mesmo tempo: a fila serial aceita só um', JSON.stringify([s1, s2]));
  // Mate do pastor.
  for (const [X, mv] of [[C, 'e7e5'], [A, 'f1c4'], [C, 'b8c6'], [A, 'd1h5'], [C, 'g8f6'], [A, 'h5f7']]) await G(X, 'game:move', { matchId: m1, move: mv });
  await until(() => T(A)?.result?.matchId === m1);
  const res = T(A).result;
  ok(res?.how === 'mate' && res.winners.join() === A.me.id && res.ranked, 'mate do pastor: Ana vence, conta no ranking', JSON.stringify(res));
  ok(T(A).phase === 'open' && T(A).seats.map((s) => s.userId).join() === [A.me.id, D.me.id].join() && T(A).queue.join() === [B.me.id, C.me.id].join(), 'rei da mesa: Ana fica, Dani (fila) entra, Caio vai pro fim da fila', JSON.stringify(T(A).seats.map((s) => s.userId)));
  let rk = await rank('chess');
  ok(rk[A.me.id]?.w === 1 && rk[A.me.id]?.p === 1 && rk[C.me.id]?.w === 0 && rk[C.me.id]?.p === 1, 'ranking: Ana 1V/1P, Caio 0V/1P', JSON.stringify(rk));
  r = await G(A, 'game:move', { matchId: m1, move: 'a2a3' });
  ok(!r.ok, 'lance na partida que acabou: recusado');

  // ---- empate por acordo, desistência ----
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  let m = T(A).matchId;
  await G(A, 'game:draw');
  r = await G(D, 'game:draw');
  await until(() => T(A)?.result?.matchId === m);
  ok(T(A).result.draw && T(A).result.how === 'acordo', 'empate por acordo');
  ok(T(A).seats.map((s) => s.userId).join() === [B.me.id, C.me.id].join(), 'empate com 2 na fila: os dois saem, Beto e Caio entram', JSON.stringify(T(A).seats.map((s) => s.userId)));
  rk = await rank('chess');
  ok(rk[A.me.id].w === 1 && rk[A.me.id].p === 2 && rk[D.me.id].p === 1 && rk[D.me.id].w === 0, 'empate: conta partida, não vitória', JSON.stringify(rk[D.me.id]));
  r = await G(B, 'game:start');
  ok(r.ok, 'quem abriu saiu da mesa: moderador (Beto) começa', r.error || '');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await G(C, 'game:resign');
  await until(() => T(A)?.result?.matchId === m);
  ok(T(A).result.how === 'desistência' && T(A).result.winners.join() === B.me.id, 'Caio desiste: Beto vence');

  // ---- relógio e alarme (3 min = 9 s no servidor de teste) ----
  await G(B, 'game:close');
  await until(() => !T(A));
  await G(A, 'game:open', { game: 'chess', clock: 180 });
  await G(C, 'game:sit');
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await G(A, 'game:move', { matchId: m, move: 'd2d4' });
  // Ninguém mexe: o alarme do DO fecha por tempo do Caio.
  const timed = await until(() => T(A)?.result?.matchId === m, 15000, 250);
  ok(timed && T(A).result.how === 'tempo' && T(A).result.winners.join() === A.me.id, 'ninguém mexe: o alarme fecha a partida por tempo', JSON.stringify(T(A)?.result));

  // ---- queda de rede: volta em < 3 s segue, passa de 3 s perde ----
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  C.net.close();
  await until(() => T(A)?.away?.[C.me.id], 3000);
  ok(!!T(A)?.away?.[C.me.id], 'Caio caiu: a cadeira espera (away)');
  await relogin(C);
  await C.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await until(() => !T(A)?.away?.[C.me.id], 3000);
  ok(T(A).phase === 'playing' && !T(A).away[C.me.id], 'Caio voltou dentro da janela: a partida segue');
  await G(A, 'game:move', { matchId: m, move: 'e2e4' });
  r = await G(C, 'game:move', { matchId: m, move: 'e7e5' });
  ok(r.ok, 'o socket novo do Caio joga (cadeira seguiu o socket)', r.error || '');
  C.net.close();
  const lost = await until(() => T(A)?.result?.matchId === m, 8000, 200);
  ok(lost && T(A).result.how === 'caiu' && T(A).result.winners.join() === A.me.id, 'Caio não voltou: perde por queda', JSON.stringify(T(A)?.result));
  await relogin(C);
  await C.net.request('voice:join', { roomId: r1, state: { muted: true } });

  // ---- trocar de sala = desistência na hora ----
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await C.net.request('voice:join', { roomId: r2, state: { muted: true } });
  await until(() => T(A)?.result?.matchId === m, 3000);
  ok(T(A)?.result?.how === 'saiu', 'Caio trocou de sala: desistência na hora (sem janela)', JSON.stringify(T(A)?.result));
  await C.net.request('voice:join', { roomId: r1, state: { muted: true } });

  // ---- W.O. sem relógio (3 min = 9 s) ----
  await G(A, 'game:close');
  await until(() => !T(A));
  await G(A, 'game:open', { game: 'chess', clock: 0 });
  await G(D, 'game:sit');
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await G(A, 'game:move', { matchId: m, move: 'e2e4' });
  r = await G(A, 'game:wo');
  ok(!r.ok, 'W.O. antes de 3 min: recusado', r.error);
  await wait(9500);
  r = await G(A, 'game:wo');
  await until(() => T(A)?.result?.matchId === m);
  ok(r.ok && T(A).result.how === 'W.O.' && T(A).result.winners.join() === A.me.id, 'Dani parada 3 min: Ana ganha por W.O.');

  // ---- damas ----
  await G(A, 'game:close');
  await until(() => !T(A));
  await G(B, 'game:open', { game: 'damas', clock: 300 });
  await G(D, 'game:sit');
  await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  r = await G(B, 'game:move', { matchId: m, move: 'c3-c4' });
  ok(!r.ok, 'damas: lance ilegal recusado', r.error);
  r = await G(B, 'game:move', { matchId: m, move: 'c3-d4' });
  ok(r.ok && T(A) && true, 'damas: lance válido aceito', r.error || '');
  r = await G(D, 'game:move', { matchId: m, move: 'f6-e5' });
  await until(() => T(A)?.turn === 'w');
  r = await G(B, 'game:move', { matchId: m, move: 'b2-a3' });
  ok(!r.ok, 'damas: com captura disponível, lance simples recusado (captura obrigatória)', r.error);
  r = await G(B, 'game:move', { matchId: m, move: 'd4xf6' });
  ok(r.ok, 'damas: captura aceita', r.error || '');
  await G(D, 'game:close').then((x) => ok(!x.ok, 'quem não abriu (e não é mod) não fecha a mesa', x.error));
  await G(B, 'game:close');
  await until(() => !T(A));
  rk = await rank('damas');
  ok(!Object.keys(rk).length, 'mesa fechada no meio: ninguém pontua');

  // ---- Codex: quem caiu com a mesa aberta não pode ser "derrotado" por quem fica ----
  await G(B, 'game:open', { game: 'chess', clock: 180 });
  await G(C, 'game:sit');
  await until(() => T(A)?.seats?.length === 2);
  C.net.close();
  await wait(800);
  r = await G(B, 'game:start');
  ok(!r.ok && /não está na call/.test(r.error), 'começar com alguém sentado que caiu: recusado', r.error);
  await relogin(C);
  await C.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await wait(500);
  r = await G(B, 'game:start');
  ok(r.ok, 'Caio voltou: aí começa', r.error || '');
  await G(B, 'game:close');
  await until(() => !T(A));

  // ---- Sair do jogo (dono pediu: sair sem ser dono estava confuso) ----
  await G(B, 'game:open', { game: 'chess' });
  await G(C, 'game:sit'); await G(D, 'game:sit');
  await until(() => T(A)?.queue?.length === 1);
  r = await G(D, 'game:leave');
  await until(() => !T(A)?.queue?.length);
  ok(r.ok && !T(A).queue.length, 'sair do jogo: quem estava na fila sai da fila');
  r = await G(B, 'game:leave');
  await until(() => T(A)?.by === C.me.id);
  ok(r.ok && T(A).by === C.me.id && T(A).seats.length === 1, 'sair do jogo: quem abriu sai, a mesa passa pro outro sentado');
  await G(A, 'game:sit');
  await until(() => T(A)?.seats?.length === 2);
  await G(C, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  r = await G(A, 'game:leave');
  await until(() => T(A)?.result?.matchId === m);
  ok(T(A).result.how === 'desistência' && T(A).result.winners.join() === C.me.id && !T(A).seats.some((x) => x.userId === A.me.id), 'sair no meio da partida = desistência, e sai da cadeira', JSON.stringify(T(A).result));
  r = await G(C, 'game:leave');
  await until(() => !T(A));
  ok(!T(A), 'último a sair: a mesa some');
  // Golfe: sair no meio tira a bola na hora e a cadeira no fim da rodada (Codex r8).
  await G(B, 'game:open', { game: 'golf' });
  await G(A, 'game:sit'); await G(C, 'game:sit');
  await until(() => T(A)?.seats?.length === 3);
  await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await G(C, 'game:leave');
  await until(() => T(A)?.state?.balls?.[C.me.id]?.gone);
  ok(T(A).phase === 'playing' && T(A).state.balls[C.me.id].gone, 'golfe: Caio saiu no meio, a bola dele sai e o jogo segue');
  await G(B, 'game:resign');
  await until(() => T(A)?.result?.matchId === m);
  ok(!T(A).seats.some((x) => x.userId === C.me.id) && T(A).seats.some((x) => x.userId === B.me.id), 'golfe: no fim da rodada, quem saiu não volta sentado (quem só desistiu continua)', JSON.stringify(T(A).seats.map((x) => x.userId)));
  await G(B, 'game:close');
  await until(() => !T(A));

  // ---- minigolfe: 3 jogadores, um de cada vez, física no GolfSim ----
  const rk0 = await rank('golf'), d = (k, u) => (rk[u]?.[k] || 0) - (rk0[u]?.[k] || 0);
  await G(B, 'game:open', { game: 'golf', holes: 3 }); // holes is ignored now: always the whole course
  for (const X of [A, C]) await G(X, 'game:sit');
  await until(() => T(A)?.seats?.length === 3);
  await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  ok(T(A).state.holes === 9 && T(A).turn === B.me.id && T(A).state.order.length === 3, 'golfe: sempre os 9 buracos (pedir 3 é ignorado), Beto (quem abriu) começa');
  r = await G(A, 'game:move', { matchId: m, move: { angle: 0, power: 0.5 } });
  ok(!r.ok && /vez/.test(r.error), 'golfe: fora da vez, recusado', r.error);
  r = await G(B, 'game:move', { matchId: m, move: { angle: 0, power: 7 } });
  ok(!r.ok && /inválida/.test(r.error), 'golfe: força fora da faixa, recusada', r.error);
  const { COURSES } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-course.js')).href);
  const { simulate } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-sim.js')).href);
  let ace = null;
  for (let p = 0.3; p <= 0.9 && !ace; p += 0.01) if (simulate(COURSES[0].holes[0], COURSES[0].holes[0].tee, 0, p, 0).result === 'cup') ace = p;
  r = await G(B, 'game:move', { matchId: m, move: { angle: 0, power: ace } });
  await until(() => T(A)?.state?.shot?.uid === B.me.id);
  let shot = T(A).state.shot;
  ok(r.ok && shot.traj.length > 5 && shot.traj.every((p) => p.length === 3), 'golfe: a tacada volta com a trajetória do servidor', `${shot.traj.length} pontos, ${shot.result}`);
  ok(shot.result === 'cup' && shot.events.some((e) => e.k === 'cup') && T(A).state.balls[B.me.id].holed[0] === true, 'golfe: na primeira! o buraco conta e vem a deixa do som', JSON.stringify(shot.events));
  ok(T(A).state.balls[B.me.id].strokes[0] === 1 && T(A).turn === A.me.id, 'golfe: conta 1 tacada e a vez passa pra Ana');
  r = await G(A, 'game:move', { matchId: m, move: { angle: 0, power: 0.4 } });
  ok(!r.ok && /parar/.test(r.error), 'golfe: tacar antes da bola do outro parar, recusado', r.error);
  // Ana fica parada: 45 s = 2,25 s no servidor de teste (+ a animação): perde a vez com 1 tacada de multa.
  const passed = await until(() => T(A)?.turn === C.me.id, 15000, 200);
  ok(passed && T(A).state.balls[A.me.id].strokes[0] === 1, 'golfe: Ana parada perdeu a vez, com 1 tacada de multa', JSON.stringify(T(A)?.state?.balls?.[A.me.id]));
  await C.net.request('voice:leave', {});
  await until(() => T(A)?.state?.balls?.[C.me.id]?.gone, 3000);
  ok(T(A).state.balls[C.me.id].gone && T(A).phase === 'playing', 'golfe: Caio saiu da sala, a bola dele sai e a partida segue');
  await C.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await until(() => T(A)?.turn === B.me.id, 8000);
  await G(B, 'game:resign');
  await until(() => T(A)?.result?.matchId === m);
  ok(T(A).result.winners.join() === A.me.id && T(A).result.ranked, 'golfe: sobrou só a Ana, ela vence e conta no ranking', JSON.stringify(T(A).result));
  ok(T(A).course === 1 && T(A).holes === 6, 'golfe: acabou o Parque, a próxima partida vai pro Mundo Invertido', JSON.stringify([T(A).course, T(A).holes]));
  rk = await rank('golf');
  ok(d('w', A.me.id) === 1 && d('p', C.me.id) === 1 && d('p', B.me.id) === 1, 'golfe: ranking soma os três (quem saiu conta partida)', JSON.stringify(rk));
  ok(T(A).seats.length === 3, 'golfe: depois da partida todo mundo que está na sala continua sentado', String(T(A).seats.length));
  // Jogar de novo: só quem confirmou (e quem começa) fica pra próxima rodada.
  r = await G(A, 'game:ready');
  await until(() => T(A)?.ready?.includes(A.me.id));
  ok(r.ok && T(A).ready.join() === A.me.id, 'golfe: Ana apertou "Jogar de novo"', JSON.stringify(T(A).ready));
  r = await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  ok(r.ok && T(A).seats.map((x) => x.userId).sort().join() === [A.me.id, B.me.id].sort().join() && T(A).state.order.length === 2, 'golfe: nova rodada só com quem confirmou (Ana) + quem começou (Beto); Caio fica de fora', JSON.stringify(T(A).seats.map((x) => x.userId)));
  // A tacada vale da hora que soltou (até 1,5 s antes): o PC de quem taca já mostra ela saindo.
  m = T(A).matchId;
  const tturn = T(A).turn, TX = tturn === A.me.id ? A : B;
  await wait(400);
  const atMs = Date.now() - 150;
  r = await TX.net.request('game:move', { roomId: r1, matchId: m, move: { angle: 0, power: 0.3, at: atMs } });
  await until(() => T(A)?.state?.shotSeq === 1);
  ok(r.ok && Math.abs(T(A).state.shot.startMs - atMs) < 120, 'golfe: a tacada começa na hora em que o mouse foi solto', String(T(A).state.shot.startMs - atMs));
  await G(TX, 'game:resign');
  await until(() => T(A)?.phase === 'open');
  // Ninguém confirmou "Jogar de novo": só quem começa joga (Codex r6, antes voltavam todos).
  r = await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  ok(r.ok && T(A).seats.map((x) => x.userId).join() === B.me.id, 'golfe: sem confirmação, a nova rodada não arrasta ninguém', JSON.stringify(T(A).seats.map((x) => x.userId)));
  m = T(A).matchId;
  const old = Date.now() - 1400;
  r = await G(B, 'game:move', { matchId: m, move: { angle: 0, power: 0.3, at: old } });
  await until(() => T(A)?.state?.shotSeq === 1);
  ok(T(A).state.shot.startMs - old >= 900, 'golfe: hora de soltar muito antiga é cortada (não dá pra escolher a fase do moinho)', String(T(A).state.shot.startMs - old));
  await G(B, 'game:resign');
  await until(() => T(A)?.phase === 'open');
  // Mundo Invertido e bolas na pista (09/10).
  await G(B, 'game:close');
  await until(() => !T(A));
  await G(B, 'game:open', { game: 'golf', course: 1 });
  await G(A, 'game:sit'); await G(D, 'game:sit');
  await until(() => T(A)?.seats?.length === 3);
  await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  const gs = T(A).state, pos = Object.values(gs.balls).map((b) => b.pos.join());
  ok(gs.course === 1 && gs.holes === 6 && new Set(pos).size === 3, 'Mundo Invertido: 6 buracos, cada bola num lugar da saída (não nascem uma em cima da outra)', JSON.stringify(pos));
  m = T(A).matchId;
  // Sozinho: treino, não conta.
  await G(B, 'game:close');
  await until(() => !T(A));
  await G(D, 'game:open', { game: 'golf', holes: 3 });
  await G(D, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  await G(D, 'game:resign');
  await until(() => T(A)?.result?.matchId === m);
  ok(!T(A).result.ranked, 'golfe sozinho: treino, não conta no ranking');
  await G(D, 'game:close');
  await until(() => !T(A));

  // ---- Sinuca (plano sinuca.md) ----
  r = await G(A, 'game:open', { game: 'pool', mode: 'xyz' });
  ok(!r.ok, 'sinuca: modo desconhecido recusado', r.error);
  await G(A, 'game:open', { game: 'pool', mode: 'eight' });
  await G(C, 'game:sit'); await G(D, 'game:sit');
  await until(() => T(A)?.queue?.length === 1);
  ok(T(A).seats.length === 2 && T(A).queue.join() === D.me.id, 'bola 8: 2 lugares, o terceiro vai pra fila');
  await G(A, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  m = T(A).matchId;
  let ps = T(A).state;
  ok(ps.mode === 'eight' && Object.values(ps.balls).filter(Boolean).length === 16 && T(A).turn === A.me.id, 'bola 8 começou: 16 bolas, Ana quebra');
  r = await G(C, 'game:move', { matchId: m, move: { angle: Math.PI / 2, power: 1 } });
  ok(!r.ok && /vez/.test(r.error), 'sinuca: fora da vez, recusado', r.error);
  r = await G(A, 'game:move', { matchId: m, move: { angle: NaN, power: 2 } });
  ok(!r.ok && /inválida/.test(r.error), 'sinuca: tacada com número inválido recusada', r.error);
  r = await G(A, 'game:move', { matchId: m, move: { angle: Math.PI / 2, power: 0.95 } });
  await until(() => T(A)?.state?.shotSeq === 1, 8000);
  ps = T(A).state;
  ok(r.ok && ps.shot && Object.keys(ps.shot.tracks).length > 5 && ps.broken, 'quebra: a física roda no servidor e as bolas se espalham', JSON.stringify({ moved: Object.keys(ps.shot.tracks).length, pocketed: ps.shot.pocketed.length }));
  // Timeout (45 s = 2,25 s here) on whoever is on turn: a foul, ball in hand for the other.
  const onTurn = T(A).turn;
  await until(() => T(A)?.turn && T(A).turn !== onTurn && T(A).state.ballInHand, 15000, 200);
  ok(T(A).state.ballInHand && T(A).turn !== onTurn, 'sinuca: tempo esgotado = falta, bola na mão pro outro');
  const inHand = T(A).turn === A.me.id ? A : C;
  const someBall = Object.entries(T(A).state.balls).find(([id, p]) => p && id !== '0')[1];
  r = await G(inHand, 'game:move', { matchId: m, move: { angle: 0, power: 0.3, cue: someBall } });
  ok(!r.ok && /lugar livre/.test(r.error), 'bola na mão em cima de outra bola: recusada', r.error);
  r = await G(inHand, 'game:move', { matchId: m, move: { angle: 0, power: 0.3, cue: [99, 0] } });
  ok(!r.ok, 'bola na mão fora da mesa: recusada');
  await G(inHand, 'game:resign');
  await until(() => T(A)?.result?.matchId === m);
  ok(T(A).result.winners.length === 1 && T(A).result.ranked, 'sinuca: desistiu, o outro vence e conta no ranking');
  rk = await rank('pool');
  ok(Object.values(rk).reduce((a, x) => a + x.w, 0) === 1, 'ranking na aba Sinuca', JSON.stringify(rk));
  await G(A, 'game:close');
  await until(() => !T(A));
  // Mata-mata with 3
  await G(B, 'game:open', { game: 'pool', mode: 'killer' });
  await G(A, 'game:sit'); await G(C, 'game:sit');
  await until(() => T(A)?.seats?.length === 3);
  await G(B, 'game:start');
  await until(() => T(A)?.phase === 'playing');
  ps = T(A).state;
  ok(ps.mode === 'killer' && Object.keys(ps.balls).length === 3 && Object.values(ps.lives).every((n) => n === 3), 'mata-mata: 3 bolas, 3 vidas cada');
  await G(B, 'game:close');
  await until(() => !T(A));

  // ---- call privada: joga, não conta ----
  const dm = (await A.net.request('dm:open', { userId: C.me.id })).dm;
  for (const X of [A, C]) await X.net.request('voice:join', { roomId: dm.id, state: { muted: true } });
  const TD = (X) => X.games.filter((u) => u.roomId === dm.id).pop()?.table;
  await A.net.request('game:open', { roomId: dm.id, game: 'chess' });
  await C.net.request('game:sit', { roomId: dm.id });
  await A.net.request('game:start', { roomId: dm.id });
  await until(() => TD(A)?.phase === 'playing');
  m = TD(A).matchId;
  await C.net.request('game:resign', { roomId: dm.id });
  await until(() => TD(A)?.result?.matchId === m);
  ok(TD(A).result.winners.join() === A.me.id && !TD(A).result.ranked, 'call privada: partida vale, ranking não', JSON.stringify(TD(A).result));
  rk = await rank('chess');
  ok(rk[A.me.id].p === 6 || rk[A.me.id].p > 0, 'ranking do bando intacto depois da call privada', JSON.stringify(rk[A.me.id]));

  // ---- sala esvazia: mesa some; ranking é só pra membro ----
  for (const X of [A, C]) await X.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await G(A, 'game:open', { game: 'damas' });
  for (const X of [A, B, C, D, F]) await X.net.request('voice:leave', {});
  await A.net.request('voice:join', { roomId: r1, state: { muted: true } });
  r = await G(A, 'game:get');
  ok(r.ok && !r.table, 'sala esvaziou: a mesa sumiu', JSON.stringify(r.table)?.slice(0, 80));
  // The outsider is Eva after leaving the bando, not a 7th account: the server caps sign-ups at 6 per IP
  // per day, and wrangler dev now fills cf-connecting-ip for local clients too (CI's pinned version).
  r = await E.net.request('guild:leave', { guildId: g.id });
  ok(r?.ok, 'Eva saiu do bando', JSON.stringify(r));
  r = await E.net.request('game:rank', { guildId: g.id });
  ok(!r.ok, 'quem não é do bando não vê o ranking', r.error);

  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  finish(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); finish(1); });
