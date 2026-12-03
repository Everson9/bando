// Soundboard sound from a link (plan .specs/planos/som-por-link.md), without the app or the network:
// link rules, Myinstants page reading and the download with a fake fetch.
// Usage: node test/sound-link-unit.js
const S = require('../app/sound-link.js');

let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };

// ---------- link rules ----------
ok(S.normalizeLink('myinstants.com/pt/instant/faaah-63455/')?.href === 'https://myinstants.com/pt/instant/faaah-63455/', 'link sem https:// ganha https://');
ok(S.normalizeLink('  https://www.myinstants.com/media/sounds/faaah.mp3 ')?.hostname === 'www.myinstants.com', 'espaço em volta não atrapalha');
ok(S.normalizeLink('ftp://x.com/a.mp3') === null, 'ftp recusado');
ok(S.normalizeLink('file:///C:/Windows/win.ini') === null, 'file:// recusado');
ok(S.normalizeLink('javascript:alert(1)') === null, 'javascript: recusado');
ok(S.normalizeLink('https://user:senha@x.com/a.mp3') === null, 'usuário/senha na URL recusado');
ok(S.normalizeLink('https://x.com:8080/a.mp3') === null, 'porta fora da padrão recusada');
ok(S.normalizeLink('https://x.com/' + 'a'.repeat(600)) === null, 'link enorme recusado');
ok(S.normalizeLink('') === null && S.normalizeLink(null) === null, 'vazio recusado');

for (const h of ['localhost', 'app.localhost', 'roteador', 'nas.local', 'pc.lan', '127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '172.31.255.255', '169.254.169.254', '100.64.0.1', '0.0.0.0', '[::1]', '[fe80::1]', '[fd00::1]', '[::ffff:7f00:1]', '2130706433', '0x7f.1']) {
  ok(S.isLocalHost(h), `rede local recusada: ${h}`);
}
for (const h of ['www.myinstants.com', 'cdn.exemplo.com.br', '8.8.8.8', '172.32.0.1', '[2606:4700::1111]']) {
  ok(!S.isLocalHost(h), `internet aceita: ${h}`);
}
for (const a of ['::7f00:1', '::127.0.0.1', '::ffff:0:7f00:1', '::ffff:0:10.0.0.1', 'fec0::1', '64:ff9b::a00:1', '2002:c0a8:101::1']) {
  ok(S.isPrivateAddress(a, 6), `IPv6 que embute IP local recusado: ${a}`);
}
ok(!S.isPrivateAddress('192.0.78.9', 4) && S.isPrivateAddress('192.0.2.5', 4) && S.isPrivateAddress('192.0.0.8', 4), 'só 192.0.0/24 e 192.0.2/24 são reservados (WordPress em 192.0.7x passa)');
ok(S.isPrivateAddress('192.168.0.10', 4) && S.isPrivateAddress('::1', 6) && S.isPrivateAddress('::ffff:10.1.2.3', 6), 'endereço resolvido privado é pego');
ok(!S.isPrivateAddress('104.21.3.4', 4) && !S.isPrivateAddress('2606:4700::6810:1', 6), 'endereço resolvido público passa');

ok(S.isMyinstantsPage(new URL('https://www.myinstants.com/pt/instant/faaah-63455/')), 'página /pt/instant/ é do Myinstants');
ok(S.isMyinstantsPage(new URL('https://myinstants.com/instant/faaah-63455')), 'página sem idioma e sem barra no fim');
ok(S.isMyinstantsPage(new URL('https://www.myinstants.com/pt-br/instant/x/')), 'idioma com região');
ok(!S.isMyinstantsPage(new URL('https://www.myinstants.com/media/sounds/faaah.mp3')), 'o .mp3 deles é link direto, não página');
ok(!S.isMyinstantsPage(new URL('https://myinstants.com.golpe.net/pt/instant/x/')), 'domínio parecido não conta');

// ---------- Myinstants page ----------
const PAGE = `<html><head>
<meta property="og:title" content="Ogro N&#227;o Ciclope &amp; cia - Botão sonoro"/>
<meta property="og:audio" content="https://www.myinstants.com/media/sounds/ogro.mp3"/>
</head><body><button onclick="play('/media/sounds/outro.mp3', 'x')"></button></body></html>`;
let p = S.parseMyinstantsPage(PAGE, 'https://www.myinstants.com/pt/instant/ogro-1/');
ok(p?.audio === 'https://www.myinstants.com/media/sounds/ogro.mp3', 'lê o og:audio');
ok(p?.name === 'Ogro Não Ciclope & cia', `nome sem " - Botão sonoro" e com acento (${p?.name})`);
p = S.parseMyinstantsPage(`<meta property="og:title" content="FAAAH - Instant Sound Button"><button onclick="play('/media/sounds/faaah.mp3')">`, 'https://www.myinstants.com/en/instant/faaah/');
ok(p?.audio === 'https://www.myinstants.com/media/sounds/faaah.mp3' && p.name === 'FAAAH', 'sem og:audio usa o botão play da página; nome em inglês limpo');
ok(S.parseMyinstantsPage('<meta property="og:audio" content="https://golpe.net/media/sounds/x.mp3">', 'https://www.myinstants.com/pt/instant/x/') === null, 'og:audio fora do Myinstants recusado');
ok(S.parseMyinstantsPage('<html>nada aqui</html>', 'https://www.myinstants.com/pt/instant/x/') === null, 'página sem som: null');

ok(S.audioExt('audio/mpeg', new URL('https://x.com/a')) === 'mp3', 'audio/mpeg = mp3');
ok(S.audioExt('application/octet-stream', new URL('https://x.com/a.ogg')) === 'ogg', 'binário genérico com .ogg aceito');
ok(S.audioExt('application/octet-stream', new URL('https://x.com/a.exe')) === null, 'binário genérico sem extensão de áudio recusado');
ok(S.audioExt('text/html', new URL('https://x.com/a.mp3')) === null, 'página html com nome .mp3 recusada');
ok(S.audioExt('video/mp4', new URL('https://x.com/a')) === 'mp4' && S.audioExt('video/webm', new URL('https://x.com/a')) === 'webm', 'áudio servido como vídeo (mp4/webm) aceito');
ok(S.nameFromPath(new URL('https://x.com/sons/risada_do%20kiko-2.mp3')) === 'risada do kiko 2', 'nome do arquivo do link direto');

ok(S.linkFromClipboard(' https://www.myinstants.com/pt/instant/x/ ') === 'https://www.myinstants.com/pt/instant/x/', 'área de transferência com link: usa');
ok(S.linkFromClipboard('minha senha 123') === '' && S.linkFromClipboard('https://a.com/x y') === '', 'área de transferência sem link: ignora');

// ---------- download with a fake network ----------
const DNS = { 'www.myinstants.com': '104.21.1.1', 'myinstants.com': '104.21.1.1', 'cdn.ok.com': '1.2.3.4', 'rebind.com': '192.168.0.1', 'grande.com': '5.6.7.8' };
const lookup = async (host) => { if (!DNS[host]) throw new Error('ENOTFOUND'); return [{ address: DNS[host], family: 4 }]; };
const audio = new Uint8Array([0xff, 0xfb, 0x90, 0x44, 1, 2, 3]);
const pedidos = [];
const fetchImpl = async (url, init) => {
  pedidos.push(url);
  if (init.redirect !== 'manual') throw new Error('redirect tem que ser manual');
  const u = new URL(url);
  const res = (body, status, headers) => new Response(body, { status, headers });
  if (u.href === 'https://www.myinstants.com/pt/instant/ogro-1/' || u.href === 'https://myinstants.com/pt/instant/ogro-1/') return res(PAGE, 200, { 'content-type': 'text/html' });
  if (u.href === 'https://www.myinstants.com/media/sounds/ogro.mp3') return res(audio, 200, { 'content-type': 'audio/mpeg' });
  if (u.href === 'http://cdn.ok.com/a.mp3') return res(null, 301, { location: 'https://cdn.ok.com/a.mp3' });
  if (u.href === 'https://cdn.ok.com/a.mp3') return res(audio, 200, { 'content-type': 'audio/mpeg' });
  if (u.href === 'https://cdn.ok.com/pro-roteador') return res(null, 302, { location: 'http://192.168.0.1/admin' });
  if (u.href === 'https://cdn.ok.com/loop') return res(null, 302, { location: '/loop' });
  if (u.href === 'https://cdn.ok.com/pagina') return res('<html></html>', 200, { 'content-type': 'text/html' });
  if (u.href === 'https://cdn.ok.com/sumiu.mp3') return res('x', 404, {});
  if (u.href === 'https://grande.com/a.mp3') return res(new Uint8Array(41 * 1024 * 1024), 200, { 'content-type': 'audio/mpeg' });
  if (u.href === 'https://grande.com/semtamanho.mp3') {
    const parte = new Uint8Array(4 * 1024 * 1024);
    let n = 0;
    return res(new ReadableStream({ pull(c) { if (n++ < 12) c.enqueue(parte); else c.close(); } }), 200, { 'content-type': 'audio/mpeg' });
  }
  if (u.href === 'https://cdn.ok.com/lento.mp3') return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))));
  return res('?', 500, {});
};
const baixar = (link, extra = {}) => S.fetchSoundFromLink(link, { fetchImpl, lookup, ...extra });

(async () => {
  let r = await baixar('myinstants.com/pt/instant/ogro-1/');
  ok(r.ok && r.name === 'Ogro Não Ciclope & cia', `link copiado sem https:// e sem www (${r.error || r.name})`);
  r = await baixar('https://www.myinstants.com/pt/instant/ogro-1/');
  ok(r.ok && r.name === 'Ogro Não Ciclope & cia' && r.ext === 'mp3' && r.bytes.byteLength === audio.length, `página do Myinstants vira som com nome (${r.error || r.name})`);
  r = await baixar('http://cdn.ok.com/a.mp3');
  ok(r.ok && r.name === 'a' && r.ext === 'mp3', `link direto com redirecionamento pra https (${r.error || r.name})`);
  pedidos.length = 0;
  r = await baixar('https://cdn.ok.com/pro-roteador');
  ok(!r.ok && r.error === S.ERR.local && !pedidos.some((u) => u.includes('192.168')), 'redirecionamento pra rede local: recusa sem bater lá');
  r = await baixar('https://rebind.com/a.mp3');
  ok(!r.ok && r.error === S.ERR.local, 'domínio que resolve pra IP local: recusa');
  r = await baixar('http://192.168.0.1/a.mp3');
  ok(!r.ok && r.error === S.ERR.local, 'IP local direto: recusa');
  r = await baixar('https://cdn.ok.com/loop');
  ok(!r.ok && r.error === S.ERR.notFound, 'redirecionamento infinito para em 3');
  r = await baixar('https://cdn.ok.com/pagina');
  ok(!r.ok && r.error === S.ERR.notAudio, 'página que não é áudio');
  r = await baixar('https://cdn.ok.com/sumiu.mp3');
  ok(!r.ok && r.error === S.ERR.notFound, '404 = não achei som');
  r = await baixar('https://grande.com/a.mp3');
  ok(!r.ok && r.error === S.ERR.big, 'content-length acima de 40 MB: recusa antes de baixar');
  r = await baixar('https://grande.com/semtamanho.mp3');
  ok(!r.ok && r.error === S.ERR.big, 'sem content-length: corta ao passar de 40 MB');
  r = await baixar('https://cdn.ok.com/lento.mp3', { idleMs: 200 });
  ok(!r.ok && r.error === S.ERR.down, 'site que não responde: desiste no prazo');
  r = await baixar('https://nao-existe.com/a.mp3');
  ok(!r.ok && r.error === S.ERR.down, 'domínio que não existe: "o site não respondeu"');
  r = await baixar('isso não é link');
  ok(!r.ok, 'texto qualquer: erro');
  let resolveu = 0;
  r = await baixar('https://[2606:4700::1111]/a.mp3', { lookup: async () => { resolveu++; throw new Error('sem DNS'); } });
  ok(resolveu === 0 && r.error !== S.ERR.local && pedidos.includes('https://[2606:4700::1111]/a.mp3'), `IP público literal vai direto, sem DNS (${r.error || 'ok'})`);

  // DNS rebinding: the name answers public to the first check and private to the connection.
  // pinnedFetch resolves again at connect time and refuses before any socket opens.
  let vez = 0;
  const vira = async () => [{ address: vez++ === 0 ? '93.184.216.34' : '127.0.0.1', family: 4 }];
  r = await S.fetchSoundFromLink('https://vira-casaca.com/a.mp3', { fetchImpl: S.pinnedFetch(vira), lookup: vira, idleMs: 3000 });
  ok(!r.ok && r.error === S.ERR.local && vez === 2, `nome que troca pra IP local na hora de conectar: recusa (${r.error || 'baixou!'})`);

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo OK');
  process.exit(falhas ? 1 : 0);
})();
