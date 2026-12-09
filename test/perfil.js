// Profile card server side (plan .specs/planos/perfil.md), against a local "wrangler dev" this test
// starts on its own port and empty storage. No Electron: the real Net client in Node.
//   profile:update (bio, theme, banner owner check, old file deleted, 20/min limit), guild:nick (own,
//   admin on others, member refused, gone when leaving), activity:set (2 PCs of one account, closing
//   one, invisible clears and restores, bootstrap carries it, off-shape refused), games:add (sid
//   dedupe, sums, bad minutes refused).
// Run: node test/perfil.js        (PORT=8817 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8817;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const until = async (fn, ms = 8000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-perfil-'));
const sfx = Date.now().toString(36).slice(-5); // before the server: APP_OWNER below is Ana's username
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--var', 'ADMIN_KEY:perfil-test', '--var', `APP_OWNER:zzpf_ana${sfx}`, '--var', 'PIX_KEY:123e4567-e89b-12d3-a456-426614174000', '--var', 'PIX_NAME:Everson Teste', '--var', 'PIX_CITY:Recife'],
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

// 1x1 GIF, a different byte per call so each upload is its own file.
let gifN = 0;
const gif = () => Buffer.from(`R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==`, 'base64').fill(++gifN % 250, 13, 14);
const upload = async (token) => {
  const r = await fetch(BASE + '/upload', { method: 'POST', headers: { 'x-token': token, 'x-filename': 'f.gif', 'content-type': 'image/gif' }, body: gif() });
  return (await r.json()).url;
};

(async () => {
  const up = await until(async () => { try { const r = await fetch(BASE + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-600));
  if (!up) return finish(1);
  const { Net } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'net.js')).href);

  const watch = (n) => { n.events = []; for (const t of ['user:update', 'guild:update', 'activity']) n.on(t, (d) => n.events.push({ t, d })); };
  async function account(name) {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `zzpf_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    watch(n);
    return { net: n, me: r.me, token: r.token };
  }
  async function socketOf(X) {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:token', { token: X.token });
    watch(n);
    return { net: n, boot: r };
  }
  const last = (n, t, pred = () => true) => [...n.events].reverse().find((e) => e.t === t && pred(e.d))?.d;
  const A = await account('ana'), B = await account('beto'), C = await account('caio');
  const g = (await A.net.request('guild:create', { name: 'perfil' })).guild;
  for (const X of [B, C]) await X.net.request('guild:join', { code: g.invite });

  // ----- profile:update -----
  let r = await A.net.request('profile:update', { bio: '  oi, eu sou a ana  ', theme: ['#112233', '#AABBCC'] });
  ok(r.ok && r.me.bio === 'oi, eu sou a ana' && r.me.theme?.[1] === '#aabbcc', 'bio e cores salvas', JSON.stringify(r.me?.theme));
  ok(await until(() => last(B.net, 'user:update', (u) => u.id === A.me.id && u.bio === 'oi, eu sou a ana')), 'amigo recebe a bio nova');
  r = await A.net.request('profile:update', { bio: 'x'.repeat(500), theme: ['#zzz', '#000000'] });
  ok(r.me.bio.length === 190 && r.me.theme?.[0] === '#112233', 'bio cortada em 190, cor inválida ignorada');
  r = await A.net.request('profile:update', { theme: null });
  ok(r.ok && r.me.theme === null, 'cores voltam ao padrão');
  ok(r.me.created > 0 && Array.isArray(r.me.games), 'perfil público traz created e games');

  // Banner: only a file this account uploaded; the old one goes when it's replaced.
  const bOwn = await upload(A.token), bOther = await upload(B.token);
  r = await A.net.request('profile:update', { banner: bOther });
  ok(!r.ok && r.error === 'Arquivo inválido', 'faixa com arquivo de outra conta recusada', r.error);
  r = await A.net.request('profile:update', { banner: bOwn });
  ok(r.ok && r.me.banner === bOwn, 'faixa própria aceita');
  const bOwn2 = await upload(A.token);
  r = await A.net.request('profile:update', { banner: bOwn2 });
  ok(r.ok && r.me.banner === bOwn2, 'faixa trocada');
  ok((await fetch(BASE + bOwn)).status === 404, 'arquivo da faixa velha apagado');
  ok((await fetch(BASE + bOwn2)).status === 200, 'faixa nova no ar');
  // The orphan sweep must not take a banner in use.
  await fetch(BASE + '/api/admin', { method: 'POST', headers: { 'x-release-key': 'perfil-test', 'content-type': 'application/json' }, body: JSON.stringify({ op: 'orphans' }) });
  ok((await fetch(BASE + bOwn2)).status === 200, 'faixa em uso sobrevive à varredura');

  // ----- guild:nick -----
  r = await B.net.request('guild:nick', { guildId: g.id, userId: B.me.id, nick: 'Betão' });
  ok(r.ok && (await until(() => last(A.net, 'guild:update', (x) => x.nicks?.[B.me.id] === 'Betão'))), 'apelido próprio salvo e avisado');
  r = await B.net.request('guild:nick', { guildId: g.id, userId: C.me.id, nick: 'zoado' });
  ok(!r.ok, 'membro comum não muda apelido de outro', r.error);
  r = await A.net.request('guild:nick', { guildId: g.id, userId: C.me.id, nick: 'Caião' });
  ok(r.ok, 'dono muda apelido de membro');
  r = await C.net.request('guild:nick', { guildId: g.id, userId: A.me.id, nick: 'chefe' });
  ok(!r.ok, 'membro não muda apelido do dono');
  r = await C.net.request('guild:nick', { guildId: g.id, userId: C.me.id, nick: '' });
  ok(r.ok && (await until(() => last(A.net, 'guild:update', (x) => !x.nicks?.[C.me.id]))), 'apelido vazio tira o apelido');
  await B.net.request('guild:leave', { guildId: g.id });
  const rj = await B.net.request('guild:join', { code: g.invite });
  ok(rj.ok && !rj.guild.nicks?.[B.me.id], 'sair do bando leva o apelido junto');

  // ----- activity -----
  const t0 = Date.now();
  r = await A.net.request('activity:set', { game: { id: 's:730', name: 'Counter-Strike 2', since: t0 }, music: null });
  ok(r.ok && (await until(() => last(B.net, 'activity', (d) => d.userId === A.me.id && d.game?.name === 'Counter-Strike 2'))), 'amigo vê o jogo');
  r = await A.net.request('activity:set', { game: { id: 'x'.repeat(80), name: 'a', since: t0 } });
  ok(!r.ok, 'atividade fora do formato recusada');
  const A2 = await socketOf(A);
  ok(A2.boot?.activity?.[A.me.id]?.game?.id === 's:730', 'bootstrap traz a atividade de quem está online');
  r = await A2.net.request('activity:set', { game: null, music: { title: 'Quer Voar', artist: 'Matuê', since: t0 + 1000 } });
  ok(r.ok && (await until(() => last(B.net, 'activity', (d) => d.userId === A.me.id && d.game && d.music?.artist === 'Matuê'))), 'dois PCs: jogo de um + música do outro');
  A2.net.close();
  ok(await until(() => last(B.net, 'activity', (d) => d.userId === A.me.id && d.game && !d.music)), 'fechar um PC tira só a música dele');
  await A.net.request('presence:set', { invisible: true });
  ok(await until(() => last(B.net, 'activity', (d) => d.userId === A.me.id && !d.game && !d.music)), 'invisível limpa a atividade no amigo');
  await A.net.request('presence:set', { invisible: false });
  ok(await until(() => last(B.net, 'activity', (d) => d.userId === A.me.id && d.game?.id === 's:730')), 'voltar do invisível mostra de novo');
  const D = await account('davi');
  const rd = await D.net.request('guild:join', { code: g.invite });
  ok(rd.ok && (await until(() => last(D.net, 'activity', (d) => d.userId === A.me.id && d.game))), 'quem entra no bando recebe a atividade dos membros');

  // ----- games:add -----
  r = await A.net.request('games:add', { id: 's:730', name: 'Counter-Strike 2', min: 30, sid: 'p1' });
  const r2 = await A.net.request('games:add', { id: 's:730', name: 'Counter-Strike 2', min: 30, sid: 'p1' });
  ok(r.ok && r2.ok && r2.dup, 'mesma partida reenviada conta uma vez');
  await A.net.request('games:add', { id: 's:730', name: 'Counter-Strike 2', min: 15, sid: 'p2' });
  await A.net.request('games:add', { id: 's:570', name: 'Dota 2', min: 60, sid: 'p3' });
  ok(await until(() => { const u = last(B.net, 'user:update', (x) => x.id === A.me.id && x.games?.length === 2); return u && u.games[0].id === 's:570' && u.games[1].min === 45; }), 'minutos somados e ordenados', JSON.stringify(last(B.net, 'user:update', (x) => x.id === A.me.id)?.games));
  for (const bad of [{ min: -5 }, { min: 1.5 }, { min: '30' }, { min: 721 }, { sid: 'com espaço' }]) {
    r = await A.net.request('games:add', { id: 's:1', name: 'X', min: 10, sid: 'b' + Math.random().toString(36).slice(2, 6), ...bad });
    ok(!r.ok, 'partida inválida recusada ' + JSON.stringify(bad));
  }

  // ----- Apoiar o Bando (plan apoio.md) -----
  const bootA = await socketOf(A);
  ok(bootA.boot?.appOwner === true && bootA.boot?.pix?.key === '123e4567-e89b-12d3-a456-426614174000' && bootA.boot.pix.city === 'Recife', 'dono recebe appOwner e a chave Pix no bootstrap');
  const bootB = await socketOf(B);
  ok(bootB.boot?.appOwner === false && !!bootB.boot?.pix, 'outra conta: vê a chave, não é dono');
  r = await B.net.request('apoio:marcar', { userId: C.me.id });
  ok(!r.ok, 'quem não é dono não marca apoiador', r.error);
  const t1 = Date.now();
  r = await A.net.request('apoio:marcar', { userId: B.me.id });
  ok(r.ok && Math.abs(r.apoioAte - (t1 + 30 * 86400000)) < 5000, 'dono marca: 30 dias');
  // The server's write brake (refills a few per second per account) refuses a burst: a real owner
  // never clicks twice in the same instant, and the calls before this one already spent the bucket.
  await wait(1000);
  r = await A.net.request('apoio:marcar', { userId: B.me.id });
  ok(r.ok && Math.abs(r.apoioAte - (t1 + 60 * 86400000)) < 5000, 'segundo apoio soma: 60 dias', JSON.stringify({ ...r, diasAlem: r.apoioAte && (r.apoioAte - t1) / 86400000 }));
  ok(await until(() => last(C.net, 'user:update', (u) => u.id === B.me.id && u.apoioAte > t1 + 59 * 86400000)), 'amigos recebem o selo (apoioAte)');
  r = await A.net.request('apoio:tirar', { userId: B.me.id });
  ok(r.ok && (await until(() => last(C.net, 'user:update', (u) => u.id === B.me.id && !u.apoioAte))), 'tirar apoiador zera');

  // ----- write limit: 20 a minute for profile:update + games:add + guild:nick -----
  let refused = 0;
  for (let i = 0; i < 25; i++) { r = await C.net.request('profile:update', { status: 's' + i }); if (!r.ok) refused++; }
  ok(refused >= 5, 'mais de 20 salvamentos por minuto recusados', `${refused} recusados`);

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO VERDE');
  finish(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); fails++; finish(1); });
