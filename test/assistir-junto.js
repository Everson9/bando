// "Assistir junto" (plan .specs/planos/youtube-junto.md), server side, against a local "wrangler dev"
// this test starts (own port, empty storage). Net clients in Node; the YouTube lookups (oEmbed) are real.
//   Owner Ana, moderator Beto, members Caio and Dani in "Sala 1"; Eva in "Sala 2"; Fábio outside calls.
// Run: node test/assistir-junto.js        (PORT=8816 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8816;
const BASE = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-watch-'));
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
    const r = await n.request('auth:register', { username: `aj_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true, v: '0.2.35' });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    const X = { net: n, me: r.me, watch: [], music: [] };
    n.on('watch:update', (d) => X.watch.push(d));
    n.on('music:update', (d) => X.music.push(d));
    return X;
  }
  const A = await account('ana'), B = await account('beto'), C = await account('caio'), D = await account('dani'), E = await account('eva'), F = await account('fabio');
  const g = (await A.net.request('guild:create', { name: 'assistir' })).guild;
  for (const X of [B, C, D, E, F]) await X.net.request('guild:join', { code: g.invite });
  await A.net.request('guild:role', { guildId: g.id, userId: B.me.id, role: 'mod' });
  const r1 = g.channels.find((c) => c.type === 'voice').id;
  const r2 = (await A.net.request('channel:create', { guildId: g.id, name: 'Sala 2', type: 'voice' })).channel.id;
  for (const X of [A, B, C, D]) await X.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await E.net.request('voice:join', { roomId: r2, state: { muted: true } });
  const last = (X) => X.watch.filter((u) => u.roomId === r1).pop()?.state;
  const W = (X, ev, extra = {}) => X.net.request(ev, { roomId: r1, ...extra });

  // Rádio playing first: the watch pauses it, and brings it back after.
  let r = await A.net.request('music:add', { roomId: r1, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  ok(r.ok, 'Rádio tocando uma música', JSON.stringify(r).slice(0, 100));
  const vid = 'https://youtu.be/jNQXAC9IVRw?t=1m5s';
  r = await W(F, 'watch:add', { url: vid });
  ok(!r.ok, 'quem não está na call não põe vídeo', r.error);
  r = await W(C, 'watch:add', { url: 'https://vimeo.com/123' });
  ok(!r.ok && /YouTube/.test(r.error), 'link que não é do YouTube: recusado', r.error);
  r = await W(C, 'watch:add', { url: vid });
  ok(r.ok, 'Caio põe um vídeo', JSON.stringify(r));
  await until(() => last(A)?.current);
  const cur = last(A)?.current;
  ok(cur && cur.id === 'jNQXAC9IVRw' && cur.byUserId === C.me.id && cur.start === 65 && cur.src === 'yt', 'estado: id, quem pôs (id da conta), começo em 1:05 (t=1m5s), origem yt', JSON.stringify(cur).slice(0, 160));
  ok(last(D)?.current?.key === cur.key && !E.watch.length && !F.watch.length, 'watch:update só pra quem está na sala (Eva em outra sala e Fábio fora não recebem)');
  const mu = A.music.filter((u) => u.roomId === r1).pop()?.state;
  ok(mu?.current && mu.current.pausedAt != null, 'a Rádio pausou sozinha', JSON.stringify(mu?.current?.pausedAt));

  r = await W(D, 'watch:pause', { on: true });
  ok(!r.ok, 'outro membro (não pôs, não é moderador) não pausa', r.error);
  r = await W(C, 'watch:pause', { on: true });
  ok(r.ok && last(A)?.current?.pausedAt != null, 'quem pôs pausa');
  r = await W(B, 'watch:pause', { on: false });
  ok(r.ok && last(A)?.current?.pausedAt == null, 'moderador despausa');
  r = await W(C, 'watch:seek', { at: 30 });
  await wait(200);
  const pos = (Date.now() - last(A).current.startedAt) / 1000;
  ok(r.ok && pos > 29 && pos < 32, 'avançar/voltar: posição vai pra ~0:30', pos.toFixed(1));
  r = await W(D, 'watch:ended', { key: cur.key });
  await wait(300);
  ok(last(A)?.current?.key === cur.key, '"acabou" de quem não controla, antes do fim: ignorado');

  // A queued video, a Shorts link and a live link.
  r = await W(D, 'watch:add', { url: 'https://www.youtube.com/shorts/jNQXAC9IVRw' });
  ok(r.ok && r.queued === 1, 'Shorts entra na fila', JSON.stringify(r));
  r = await W(D, 'watch:add', { url: 'https://www.youtube.com/live/jNQXAC9IVRw' });
  ok(r.ok && last(A)?.queue?.[1]?.live === true, 'link de live marcado como live', JSON.stringify(last(A)?.queue?.[1]).slice(0, 120));
  r = await W(C, 'watch:remove', { key: last(A).queue[0].key });
  ok(!r.ok, 'quem pôs outro vídeo não tira o da Dani da fila', r.error);
  r = await W(D, 'watch:remove', { key: last(A).queue[0].key });
  ok(r.ok && last(A).queue.length === 1, 'a Dani tira o próprio da fila');

  // Caio leaves: anyone in the room may control his video.
  await C.net.request('voice:leave', {});
  r = await W(D, 'watch:pause', { on: true });
  ok(r.ok, 'quem pôs saiu da sala: qualquer um controla', r.error || '');
  await W(D, 'watch:pause', { on: false });
  r = await W(D, 'watch:skip');
  await until(() => last(A)?.current?.key !== cur.key);
  const live = last(A)?.current;
  ok(r.ok && live?.live === true && live.byUserId === D.me.id, 'pulou: a live da Dani começou');
  r = await W(D, 'watch:seek', { at: 10 });
  ok(!r.ok && /Live/.test(r.error), 'live não avança', r.error);
  await W(D, 'watch:meta', { key: live.key, duration: 0, live: true });
  r = await W(D, 'watch:skip');
  await until(() => !last(A)?.current);
  ok(!last(A)?.current, 'fila acabou: sem vídeo');
  await until(() => A.music.filter((u) => u.roomId === r1).pop()?.state?.current?.pausedAt == null);
  ok(A.music.filter((u) => u.roomId === r1).pop()?.state?.current?.pausedAt == null, 'a Rádio voltou sozinha de onde parou');

  // Codex r9: a forged short duration from one non-controller is ignored; two agreeing people set it.
  await W(B, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  await until(() => last(A)?.current);
  const v3 = last(A).current;
  await W(D, 'watch:meta', { key: v3.key, duration: 1 });
  await W(D, 'watch:ended', { key: v3.key });
  await wait(400);
  ok(last(A)?.current?.key === v3.key && last(A).current.duration == null, 'duração falsa de uma pessoa só (sem controle) é ignorada, e o "acabou" dela também');
  // The Rádio can't come back while the video plays; a song added meanwhile waits.
  r = await A.net.request('music:pause', { roomId: r1, on: false });
  ok(!r?.ok && /Assistir junto/.test(r?.error || ''), 'Rádio não despausa com vídeo rolando', r?.error);
  r = await A.net.request('music:skip', { roomId: r1 });
  ok(!r?.ok && /Assistir junto/.test(r?.error || ''), 'Rádio não pula com vídeo rolando', r?.error);
  // Two people agree on the length: it counts, and then anyone's "ended" counts once the clock agrees.
  await W(A, 'watch:meta', { key: v3.key, duration: 4 }); // Ana is the owner (controls): taken at once
  await until(() => last(A)?.current?.duration === 4, 3000);
  ok(last(A)?.current?.duration === 4, 'duração de quem controla vale na hora');
  await wait(5600);
  await W(D, 'watch:ended', { key: v3.key });
  await until(() => !last(A)?.current, 3000);
  ok(!last(A)?.current, '"acabou" de qualquer um conta quando o relógio do servidor confirma o fim');
  await W(B, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  await until(() => last(A)?.current);
  const v4 = last(A).current;
  await W(D, 'watch:meta', { key: v4.key, duration: 6 });
  await W(E, 'watch:meta', { key: v4.key, duration: 6 }).catch(() => {}); // Eva is in another room: ignored
  await wait(300);
  ok(last(A)?.current?.duration == null, 'voto de quem está em outra sala não conta');
  await W(A, 'watch:pause', { on: false }).catch(() => {});
  const Cn = C; await Cn.net.request('voice:join', { roomId: r1, state: { muted: true } });
  await W(Cn, 'watch:meta', { key: v4.key, duration: 6.5 });
  await until(() => last(A)?.current?.duration > 0, 3000);
  ok(Math.abs((last(A)?.current?.duration || 0) - 6.5) < 1, 'duas pessoas (sem controle) concordando (±2 s): a duração vale', String(last(A)?.current?.duration));
  await W(B, 'watch:skip');
  await until(() => !last(A)?.current, 3000);

  // "Encerrar" (watch:stop): ends the video and drops the queued ones the caller could remove.
  await W(D, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  await until(() => last(A)?.current);
  await W(D, 'watch:add', { url: 'https://www.youtube.com/shorts/jNQXAC9IVRw' });
  await W(Cn, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  await until(() => last(A)?.queue?.length === 2, 3000);
  r = await W(Cn, 'watch:stop');
  ok(!r.ok, 'quem não controla não encerra', r.error);
  r = await W(D, 'watch:stop');
  await until(() => last(A)?.current?.byUserId === Cn.me.id, 3000);
  ok(r.ok && last(A)?.current?.byUserId === Cn.me.id && !last(A).queue.length, 'Dani encerra: os dela saem, o do Caio (dele) toca em seguida', JSON.stringify(last(A)?.queue));
  await W(D, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  await until(() => last(A)?.queue?.length === 1, 3000);
  r = await W(B, 'watch:stop');
  await until(() => !last(A)?.current, 3000);
  ok(r.ok && !last(A)?.current && !last(A).queue.length, 'moderador encerra: vídeo e fila inteira saem');

  // Everyone leaves: the room's watch state goes.
  await W(B, 'watch:add', { url: 'https://youtu.be/jNQXAC9IVRw' });
  for (const X of [A, B, C, D]) await X.net.request('voice:leave', {});
  await A.net.request('voice:join', { roomId: r1, state: { muted: true } });
  r = await W(A, 'watch:get');
  ok(r.ok && !r.state.current && !r.state.queue.length, 'sala esvaziou: o vídeo não volta quando alguém entra depois', JSON.stringify(r.state).slice(0, 80));

  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  finish(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); finish(1); });
