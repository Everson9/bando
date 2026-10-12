// Fighting game table on the server (plan .specs/planos/jogo-luta.md), against a local "wrangler dev" with
// GAME_FAST (table deadlines 20x shorter; the fight itself runs at real 60 Hz). Net clients in Node run the
// real rollback session: Ana and Beto fight through the Hub, Caio watches and waits in the queue, Fábio is on
// an app without the fight.
// Run: node test/luta-servidor.js        (PORT=8827 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8827;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-luta-'));
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(PORT + 1000), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--var', 'GAME_FAST:1'],
  { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ELECTRON_RUN_AS_NODE: '' } });
let wrLog = '';
wr.stdout.on('data', (b) => { wrLog += b; });
wr.stderr.on('data', (b) => { wrLog += b; });
const nets = [];
const timers = [];
let finished = false;
function finish(code) {
  if (finished) return; finished = true;
  for (const t of timers) clearInterval(t);
  for (const n of nets) try { n.close(); } catch {}
  if (process.platform === 'win32' && wr.pid) spawnSync('taskkill', ['/PID', String(wr.pid), '/T', '/F'], { stdio: 'ignore' });
  try { wr.kill('SIGKILL'); } catch {}
  setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} process.exit(code); }, 800);
}
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); fails++; finish(1); });
const until = async (fn, ms = 8000, step = 50) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

(async () => {
  const up = await until(async () => { try { const r = await fetch(BASE + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-800));
  if (!up) return finish(1);
  const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
  const { Net } = await imp('app/renderer/net.js');
  const { SessaoRollback, Espectador } = await imp('app/renderer/games/luta/rollback.js');
  const { novoEstado, checksum, G, PH, fb, F, RIGHT, LEFT, HP } = await imp('app/renderer/games/luta/sim.js');
  const { contexto } = await imp('app/renderer/games/luta/apurar.js');
  const { SIM_VER } = await imp('app/renderer/games/luta/versao.js');
  const { MAPAS } = await imp('app/renderer/games/luta/elenco.js');
  const sfx = Date.now().toString(36).slice(-5);
  const hook = (X) => { X.games = []; X.frames = []; X.net.on('game:update', (d) => X.games.push(d)); X.net.on('luta:frames', (d) => { X.frames.push(d); X.onFrames?.(d); }); };
  async function account(name, v = '0.2.47') {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `lt_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true, v });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    const X = { net: n, me: r.me, token: r.token, v, name };
    hook(X);
    return X;
  }
  const A = await account('ana'), B = await account('beto'), C = await account('caio'), Fa = await account('fabio', '0.2.45');
  const g = (await A.net.request('guild:create', { name: 'luta' })).guild;
  for (const X of [B, C, Fa]) await X.net.request('guild:join', { code: g.invite });
  const r1 = g.channels.find((c) => c.type === 'voice').id;
  for (const X of [A, B, C, Fa]) await X.net.request('voice:join', { roomId: r1, state: { muted: true } });
  const T = (X) => X.games.filter((u) => u.roomId === r1).pop()?.table;
  const G2 = async (X, ev, extra = {}) => { await wait(260); return X.net.request(ev, { roomId: r1, ...extra }); };
  const rank = async () => (await A.net.request('game:rank', { guildId: g.id })).rank?.luta || {};
  const mover = (X, mv) => G2(X, 'game:move', { matchId: T(X).matchId, move: mv });

  // ---- mesa e versão ----
  let r = await G2(Fa, 'game:open', { game: 'luta' });
  ok(!r.ok && /Atualize/.test(r.error), 'app sem a luta (0.2.45) não abre mesa de luta', r.error);
  r = await G2(A, 'game:open', { game: 'luta' });
  ok(r.ok && T(B)?.game === 'luta', 'Ana abre a mesa de luta', JSON.stringify(r));
  await wait(300);
  ok(!Fa.games.some((u) => u.table?.game === 'luta') && !(await G2(Fa, 'game:get')).table, 'app sem a luta não recebe a mesa');
  await G2(B, 'game:sit'); await G2(C, 'game:sit');
  await until(() => T(A)?.queue?.length === 1);
  ok(T(A).seats.length === 2 && T(A).queue[0] === C.me.id, 'Beto senta, Caio vai pra fila');

  // ---- sair antes da luta cancela sem ranking ----
  await G2(A, 'game:start');
  await until(() => T(A)?.luta?.etapa === 'boneco');
  ok(T(A).phase === 'playing' && T(A).luta.etapa === 'boneco', 'começou: escolha de lutador');
  await G2(B, 'game:leave');
  await until(() => T(A)?.phase === 'open');
  ok(T(A).phase === 'open' && !T(A).luta && /saiu|desistiu/.test(T(A).aviso || '') && T(A).seats.some((s) => s.userId === C.me.id), 'Beto sai na escolha: cancela sem ranking e Caio (fila) senta', T(A).aviso);
  ok(!Object.keys(await rank()).length, 'nada no ranking');
  await G2(C, 'game:leave'); await G2(B, 'game:sit'); await G2(C, 'game:sit');
  await until(() => T(A)?.seats?.length === 2 && T(A).queue.length === 1);

  // ---- escolha e mapa ----
  await G2(A, 'game:start');
  await until(() => T(A)?.luta?.etapa === 'boneco');
  r = await mover(C, { tipo: 'boneco', slug: 'joao-gomes', ok: true });
  ok(!r.ok, 'quem está na fila não escolhe', r.error);
  r = await mover(A, { tipo: 'boneco', slug: 'bob-esponja', ok: true });
  ok(!r.ok, 'lutador que não existe: recusado', r.error);
  await mover(A, { tipo: 'boneco', slug: 'joao-gomes', ok: true });
  await mover(B, { tipo: 'boneco', slug: 'chico-science', ok: true });
  await until(() => T(A)?.luta?.etapa === 'mapa');
  ok(T(A).luta.etapa === 'mapa', 'os dois escolheram: votação de mapa');
  await mover(A, { tipo: 'mapa', mapa: 'academia', ok: true });
  await mover(B, { tipo: 'mapa', mapa: 'floresta', ok: true });
  await until(() => T(A)?.luta?.etapa === 'carregando');
  const L1 = T(A).luta;
  ok(L1.etapa === 'carregando' && MAPAS.includes(L1.mapa) && L1.bonecos.join() === 'joao-gomes,chico-science' && L1.semente > 0, `votos diferentes: sorteio (${L1.mapa})`);
  r = await mover(A, { tipo: 'pronto', simVer: 'outra' });
  ok(!r.ok && /versão/.test(r.error), 'versão da simulação diferente não senta', r.error);

  // ---- a luta, com rollback de verdade pelo Hub ----
  const quem = (uid) => [A, B, C].find((X) => X.me.id === uid);
  const P = () => T(A).seats.map((st) => quem(st.userId));
  const plateia = () => [A, B, C].find((X) => !T(A).seats.some((st) => st.userId === X.me.id));
  async function lutar(roteiro, { pararB = null, fimFalso = null } = {}) {
    const t = T(A), L = t.luta, matchId = t.matchId;
    const [P0, P1] = P(), V = plateia();
    await mover(P0, { tipo: 'pronto', simVer: SIM_VER });
    await mover(P1, { tipo: 'pronto', simVer: SIM_VER });
    await until(() => T(A)?.luta?.etapa === 'luta');
    const inicio = T(A).luta.inicio;
    const ctx = contexto(L.bonecos);
    const inicial = novoEstado(ctx, L.semente);
    const recusas = [];
    const sessoes = [P0, P1].map((X, assento) => {
      const s = new SessaoRollback({ ctx, estado: inicial, eu: assento, atraso: 2,
        onEnviar: (lote) => X.net.request('game:input', { roomId: r1, matchId, ...lote }).then((res) => { if (!res.ok) recusas.push(`${X.name}: ${res.error}`); }) });
      X.onFrames = (d) => { if (d.matchId === matchId && d.assento !== assento) s.receber(d); };
      return s;
    });
    const esp = new Espectador(ctx, inicial);
    V.onFrames = (d) => { if (d.matchId === matchId) esp.receber(d.assento, d.de, d.bytes); };
    while (Date.now() < inicio) await wait(5);
    const fins = [false, false];
    let n = 0;
    const tick = () => {
      const alvo = Math.floor(((Date.now() - inicio) * 60) / 1000);
      while (n < alvo) {
        n++;
        for (const a of [0, 1]) {
          const s = sessoes[a];
          if (a === 1 && pararB && s.atual >= pararB) continue;          // Beto "cai": para de mandar
          if (s.s[G.PHASE] === PH.END) { if (!fins[a]) { fins[a] = true; mover([P0, P1][a], { tipo: 'fim', quadro: s.atual, metricas: s.stats }); } continue; }
          if (fimFalso && s.atual >= fimFalso && !fins[a]) { fins[a] = true; mover([P0, P1][a], { tipo: 'fim', quadro: s.atual }); }
          if (fimFalso && fins[a]) continue;                   // after the false claim both go silent
          s.tick(roteiro(a, s));
        }
        esp.avancar([]);
      }
    };
    const iv = setInterval(tick, 8); timers.push(iv);
    // the result is kept from the moment the table reopens: the next match (queue) may start right after and clear it
    let result = null;
    const acabou = await until(() => { const t = T(A); if (t?.phase === 'open' && t.result?.matchId === matchId) result = t.result; return !!result; }, 90000, 100);
    clearInterval(iv);
    await wait(400);
    esp.avancar([], true);           // the spectator runs ~18 ticks behind on purpose: let it catch up
    return { acabou, sessoes, esp, recusas, matchId, result };
  }
  // Ana walks in and throws heavy punches; Beto stands still.
  const roteiroAna = (a, s) => {
    if (a === 1) return 0;
    const st = s.s, dx = Math.abs(st[fb(1) + F.X] - st[fb(0) + F.X]) / 100;
    const dir = st[fb(0) + F.FACE] > 0 ? RIGHT : LEFT;
    if (dx > 230) return dir;
    return s.atual % 24 < 3 ? HP : 0;
  };
  const m1 = await lutar(roteiroAna);
  ok(m1.acabou, 'luta terminou e a mesa voltou', JSON.stringify(m1.result));
  const [sa, sb] = m1.sessoes;
  ok(sa.dessincronias === 0 && sb.dessincronias === 0, 'nenhuma dessincronia entre os dois pelo Hub');
  ok(sa.s[G.WINNER] === 0 && sb.s[G.WINNER] === 0, 'os dois PCs viram a Ana vencer');
  ok(m1.result.winners.join() === A.me.id && m1.result.ranked, `servidor apurou pela re-simulação: Ana venceu (${m1.result.how})`);
  ok(!m1.recusas.length, 'nenhum lote legítimo recusado', m1.recusas.slice(0, 3).join(' | '));
  ok(m1.esp.atual > 0 && m1.esp.s[G.WINNER] === 0, `espectador (Caio) acompanhou até o fim (quadro ${m1.esp.atual})`);
  console.log('   métricas Ana:', JSON.stringify(sa.stats));
  const rk = await rank();
  ok(rk[A.me.id]?.w === 1 && rk[B.me.id]?.p === 1, 'ranking da Luta: vitória da Ana, partida do Beto');
  ok(T(A).seats.map((s) => s.userId).includes(C.me.id) && T(A).queue.includes(B.me.id), 'rei da mesa: Ana fica, Caio entra, Beto vai pra fila');

  // ---- revanche automática + validações de lote ----
  const auto = await until(() => T(A)?.luta?.etapa === 'boneco', 5000);
  ok(auto, 'a próxima luta começa sozinha depois do resultado');
  const [Q0, Q1] = P();
  ok(Q0 === A && Q1 === C, 'segunda luta: Ana x Caio');
  await mover(Q0, { tipo: 'boneco', slug: 'joao-gomes', ok: true });
  await mover(Q1, { tipo: 'boneco', slug: 'joao-gomes', ok: true });
  await until(() => T(A)?.luta?.etapa === 'mapa');
  await mover(Q0, { tipo: 'mapa', mapa: 'palco-show', ok: true });
  await mover(Q1, { tipo: 'mapa', mapa: 'palco-show', ok: true });
  await until(() => T(A)?.luta?.etapa === 'carregando');
  ok(T(A).luta.mapa === 'palco-show' && T(A).luta.bonecos.join() === 'joao-gomes,joao-gomes', 'votos iguais: vai esse mapa; espelho permitido');
  await mover(Q0, { tipo: 'pronto', simVer: SIM_VER }); await mover(Q1, { tipo: 'pronto', simVer: SIM_VER });
  await until(() => T(A)?.luta?.etapa === 'luta');
  const mid = T(A).matchId, ini = T(A).luta.inicio;
  while (Date.now() < ini + 400) await wait(10);
  const inp = (X, extra) => X.net.request('game:input', { roomId: r1, matchId: mid, atual: 0, ...extra });
  r = await inp(B, { de: 0, bytes: [1] });
  ok(!r.ok, 'quem assiste (Beto, na fila) não manda botão', r.error);
  r = await inp(A, { de: 0, bytes: [300] });
  ok(!r.ok && /inválido/.test(r.error), 'byte fora de 0-255: recusado', r.error);
  r = await inp(A, { de: 5, bytes: [1] });
  ok(!r.ok && /buraco/.test(r.error) && r.ate === -1, 'lote com buraco: recusado e diz de onde reenviar', JSON.stringify(r));
  r = await inp(A, { de: 0, bytes: [1, 2, 3, 4] });
  ok(r.ok && r.ate === 3, 'lote certo: aceito, ack até o quadro 3');
  r = await inp(A, { de: 2, bytes: [3, 4, 5] });
  ok(r.ok && r.ate === 4, 'reenvio com sobreposição igual: aceita só o novo');
  r = await inp(A, { de: 3, bytes: [9] });
  ok(!r.ok && /diferente/.test(r.error), 'sobreposição com botão diferente: recusado', r.error);
  r = await inp(A, { de: 5, bytes: [0, 0, 0, 0, 0, 0, 0, 0] });
  ok(r.ok, 'segue normal');
  r = await inp(A, { de: 13, bytes: Array(8).fill(0) }); r = await inp(A, { de: 21, bytes: Array(8).fill(0) });
  let futuro = null;
  for (let de = 29; de < 400 && !futuro; de += 8) { const x = await inp(A, { de, bytes: Array(8).fill(0) }); if (!x.ok) futuro = x; }
  ok(futuro && /futuro/.test(futuro.error), 'botão de quadro muito à frente do relógio do servidor: recusado', futuro?.error);
  const lg = await B.net.request('luta:log', { roomId: r1, matchId: mid });
  ok(lg.ok && lg.ultimo[0] >= 28 && lg.ultimo[1] === -1, 'luta:log devolve o que o servidor tem (pra quem entra no meio)', JSON.stringify(lg.ultimo));
  // Caio never sends a single input: W.O. after the timeout
  const wo = await until(() => T(A)?.phase === 'open' && T(A).result?.matchId === mid, 8000, 100);
  ok(wo && T(A).result.how === 'W.O.' && T(A).result.winners.join() === A.me.id, 'quem para de mandar botão perde por W.O. (decidido pelo Hub)', JSON.stringify(T(A).result));

  // ---- mentira sobre o fim: os dois dizem que acabou cedo -> sem ranking ----
  await until(() => T(A)?.luta?.etapa === 'boneco', 5000);
  if (T(A)?.luta?.etapa === 'boneco') {
    const [R0, R1] = P();
    ok(R0 === A && R1 === B, 'terceira luta: Ana x Beto (Caio perdeu por W.O. e foi pra fila)');
    await mover(R0, { tipo: 'boneco', slug: 'chico-science', ok: true });
    await mover(R1, { tipo: 'boneco', slug: 'joao-gomes', ok: true });
    await until(() => T(A)?.luta?.etapa === 'mapa');
    await mover(R0, { tipo: 'mapa', mapa: 'aleatorio', ok: true }); await mover(R1, { tipo: 'mapa', mapa: 'aleatorio', ok: true });
    await until(() => T(A)?.luta?.etapa === 'carregando');
    const antes = JSON.stringify(await rank());
    const m3 = await lutar(() => 0, { fimFalso: 120 });
    const voltou = A.games.some((u) => u.table?.matchId === m3.matchId && u.table?.luta?.falsos >= 1 && u.table.luta.etapa === 'luta');
    ok(voltou, 'os dois dizem que acabou no quadro 120: a re-simulação não confirma e a luta continua (ninguém anula a partida assim)');
    ok(m3.acabou && !m3.result.ranked && !m3.result.winners.length, `depois os dois param de mandar botão: sem ranking (${m3.result.how})`, JSON.stringify(m3.result));
    ok(JSON.stringify(await rank()) === antes, 'ranking não mudou');
  } else ok(false, 'terceira luta não começou');

  finish(fails ? 1 : 0);
  console.log(fails ? `\n${fails} falha(s)` : '\ntudo OK');
})().catch((e) => { console.log('FAIL', e?.stack || e); finish(1); });
