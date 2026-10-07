// Unit check of the "what others may see" rules (no network, no wrangler): web/src/privacy.js.
// Invisible mode (presence, online list, typing) and the server's IP strip on call reports.
// The Hub wiring (presence:set, login/disconnect, guild:join, dm:open, summon) is covered by
// test/invisivel.js, which needs a local wrangler dev.
// Run: node test/invisivel-unit.js
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

(async () => {
  const { shownOnline, onlineFor, presenceTargets, typingShown, stripIps } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'src', 'privacy.js')).href);
  const ana = { id: 'ana' }, beto = { id: 'beto', invisible: true }, caio = { id: 'caio' };
  const users = { ana, beto, caio };

  ok(shownOnline(true, ana, 'caio') === true, 'online normal: os outros veem online');
  ok(shownOnline(true, beto, 'ana') === false, 'invisível: os outros veem offline');
  ok(shownOnline(true, beto, 'beto') === true, 'invisível: ele mesmo se vê online');
  ok(shownOnline(false, ana, 'caio') === false, 'offline é offline');
  ok(shownOnline(true, undefined, 'caio') === false, 'usuário inexistente: offline');

  const rel = new Set(['ana', 'beto', 'caio']);
  ok(JSON.stringify(onlineFor(['ana', 'beto', 'caio'], users, 'ana', rel)) === '["ana","caio"]', 'lista de online da Ana não tem o Beto invisível');
  ok(JSON.stringify(onlineFor(['ana', 'beto'], users, 'beto', rel)) === '["ana","beto"]', 'lista do próprio Beto tem ele mesmo');
  ok(JSON.stringify(onlineFor(['ana', 'zeca'], users, 'caio', new Set(['ana', 'caio']))) === '["ana"]', 'quem não tem bando em comum continua fora da lista');

  ok(JSON.stringify(presenceTargets(new Set(['ana', 'beto', 'caio']), beto)) === '["beto"]', 'evento de presença do Beto invisível só vai pros PCs dele');
  ok(JSON.stringify(presenceTargets(['ana', 'caio'], caio)) === '["ana","caio"]', 'evento de presença normal vai pra todo mundo relacionado');
  ok(typingShown(beto) === false && typingShown(ana) === true, '"digitando…" some só pro invisível');
  ok(typingShown({ id: 'x' }) === true, 'conta de app antigo (sem o campo): digitando normal');

  // Call reports: IPs out, everything else intact.
  const raw = JSON.stringify({ a: '192.168.0.10', b: 'fe80:0:0:0:1:2:3:4', c: '2804:14c::1', d: 'fe80::1', e: '::ffff:10.0.0.1', ver: '0.2.26', codec: 'VP8', t: 'srflx', m: 'video/VP8' });
  const out = stripIps(raw);
  const j = JSON.parse(out);
  ok(j.a === 'x.x.x.x', 'IPv4 apagado', j.a);
  ok(j.b === 'x::x' && j.c === 'x::x' && j.d === 'x::x', 'IPv6 completo e comprimido apagados', `${j.b} ${j.c} ${j.d}`);
  ok(!/10\.0\.0\.1/.test(j.e), 'IPv4 mapeado em IPv6 apagado (sobra só o prefixo ::ffff:)', j.e);
  ok(j.ver === '0.2.26' && j.codec === 'VP8' && j.t === 'srflx' && j.m === 'video/VP8', 'versão, codec e tipos de candidato intactos');
  ok(stripIps('{"x":{"y":1},"z":"a:b"}') === '{"x":{"y":1},"z":"a:b"}', 'JSON comum (dois-pontos de chave) não é mexido');

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); process.exit(1); });
