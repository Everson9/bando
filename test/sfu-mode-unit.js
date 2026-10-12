// Unit check of the SFU-call rule (no network, no Electron): targetMode() and the wire format that
// rides in the voice-state field 'sfu'. Run: node test/sfu-mode-unit.js
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

(async () => {
  // rtc.js imports browser-only modules at the top; give it just enough globals to load.
  globalThis.AudioWorkletNode = class {};
  const { targetMode, parseRtc, uid8, encodeHear, decodeHear, hearsUid, hearTok } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'rtc.js')).href);
  const cap = { rtc: { cap: true } };
  const room = (...xs) => xs.map((x, i) => ({ socketId: 's' + i, userId: 'u' + i, ...x }));

  ok(targetMode(room(cap)).mode === 'p2p' && targetMode(room(cap)).why === 'alone', '1 pessoa: p2p (sozinho)');
  ok(targetMode(room(cap, cap)).why === 'small', '2 pessoas: p2p');
  ok(targetMode(room(cap, cap, cap)).mode === 'sfu', '3 capazes: sfu');
  ok(targetMode(room(cap, cap, cap, cap, cap)).mode === 'sfu', '5 capazes: sfu');
  ok(targetMode(room(cap, cap, {})).why === 'norc', 'um sem rtc (cliente antigo): p2p norc');
  ok(targetMode(room(cap, cap, { rtc: null })).why === 'norc', 'rtc null: p2p norc');
  ok(targetMode(room(cap, cap, { rtc: { cap: false } })).why === 'nocap', 'um com cap false: p2p nocap');
  ok(targetMode(room(cap, cap, { rtc: { cap: false, fail: true } }, {})).why === 'nocap', 'nocap vence norc');

  ok(parseRtc(null) === null, 'sfu null: sem rtc');
  // direct voice inside an SFU call (plan voz-direta.md): the 'd' flag and the reserve list
  const pd = parseRtc({ session: 'x', video: 'v1;cmsd;;', audio: '', voz: 'abcdefgh,12345678' });
  ok(pd.d === true && pd.sfu === true && pd.vozSfu.join() === 'abcdefgh,12345678', "flag 'd' e lista 'voz' (reserva) lidas", JSON.stringify(pd.vozSfu));
  const pv = parseRtc({ session: 'x', video: 'v1;cms;;', audio: '' });
  ok(pv.d === false && Array.isArray(pv.vozSfu) && !pv.vozSfu.length, "app sem voz direta (sem 'd', sem 'voz'): nada muda");
  ok(parseRtc({ session: 'abc', video: 'scr-x-v', audio: null }) === null, 'formato antigo (live híbrida): sem rtc');
  const r = parseRtc({ session: 'SESS', video: 'v1;cfma;abcd1234;ef567890', audio: 'aaaaaaaa,bbbbbbbb' });
  ok(r.cap && r.fail && r.s === 'SESS' && r.mic === 'mic' && r.cam === 'cam-abcd1234' && r.scr === 'scr-ef567890-v' && r.scra === 'scr-ef567890-a', 'rtc completo', JSON.stringify(r));
  ok(r.hear.includes('aaaaaaaa') && r.hear.length === 2, 'lista hear');
  const n = parseRtc({ session: '', video: 'v1;c;;', audio: '' });
  ok(n.cap && !n.s && !n.mic && !n.cam && !n.scr && n.hear.length === 0, 'capaz sem nada publicado', JSON.stringify(n));
  const m = parseRtc({ session: '', video: 'v1;m;cam1;', audio: '' });
  ok(!m.cap && m.mic === null && m.cam === null, 'sem sessão: nomes ignorados');
  ok(uid8('0123456789abcdef') === '01234567', 'uid8');
  ok(r.sfu === false && r.over === false, "sem flag 's': fora do modo sfu");
  const rs = parseRtc({ session: 'S', video: 'v1;cmso;;', audio: '' });
  ok(rs.sfu && rs.over && rs.cap, "flags 's' (no modo sfu) e 'o' (lista estourou)");

  // Hear list: the real encoder/decoder, through the server's 100-char cut, for 1..40 friends.
  // userIds are hex(8) = 16 chars on the server.
  const hex = (i) => (i * 2654435761 >>> 0).toString(16).padStart(8, '0') + (i * 40503 >>> 0).toString(16).padStart(8, '0');
  const server = (str) => (typeof str === 'string' ? str.slice(0, 100) : null); // worker.js voice:state
  let allOk = true, detail = '';
  for (let n = 1; n <= 40; n++) {
    const ids = Array.from({ length: n }, (_, i) => hex(i + 1));
    const first = ids.slice(-3); // the 3 friends I still have a direct link to
    const h = encodeHear(ids, first);
    const got = parseRtc({ session: 'S', video: 'v1;cs' + (h.over ? 'o' : '') + ';;', audio: server(h.str) });
    const listed = ids.filter((u) => hearsUid(got, u));
    const want = n <= 19 ? n : 19;
    const good = h.str.length <= 100 && server(h.str) === h.str && listed.length === want && h.over === n > 19 && got.over === n > 19
      && first.every((u) => hearsUid(got, u)) // the ones waiting to retire their link always fit
      && decodeHear(h.str).every((t) => t.length === (h.str[0] === '~' ? 5 : 8)); // never a partial id
    if (!good) { allOk = false; detail += ` n=${n}:${h.str.length}/${listed.length}/${h.over}`; }
  }
  ok(allOk, 'hear de 1 a 40 amigos: cabe em 100, sem id cortado, 19 no máximo, vínculos diretos primeiro, over certo', detail);
  ok(encodeHear(Array.from({ length: 11 }, (_, i) => hex(i))).str.split(',').length === 11, 'até 11 amigos: formato curto (o que a primeira versão lê)');
  ok(encodeHear(Array.from({ length: 12 }, (_, i) => hex(i))).str[0] === '~', '12 amigos: formato longo');
  const strangers = Array.from({ length: 2000 }, (_, i) => hex(i + 5000));
  const g20 = parseRtc({ session: 'S', video: 'v1;cs;;', audio: encodeHear(Array.from({ length: 19 }, (_, i) => hex(i + 1))).str });
  ok(strangers.filter((u) => hearsUid(g20, u)).length === 0, 'formato longo: nenhum de 2000 ids de fora casa por engano');
  ok(!hearsUid(parseRtc({ session: 'S', video: 'v1;c;;', audio: 'abcdefgh,ab' }), 'ab00000000000000'), 'id cortado no formato curto não casa com ninguém');
  ok(hearTok('x') === hearTok('x') && hearTok('x').length === 5, 'hearTok estável, 5 chars');

  // Mic Opus on the SFU: only the mic's m-section of Cloudflare's answer changes, existing params stay.
  const { mungeOpusFmtp } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'sfu.js')).href);
  const { SFU_MIC_OPUS } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'rtc.js')).href);
  const ans = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 'a=group:BUNDLE 0 1 2',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=mid:0', 'a=recvonly', 'a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10;useinbandfec=1',
    'm=video 9 UDP/TLS/RTP/SAVPF 96', 'a=mid:1', 'a=rtpmap:96 VP8/90000',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=mid:2', 'a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10;useinbandfec=1;maxaveragebitrate=128000;stereo=1', ''].join('\r\n');
  const mm = mungeOpusFmtp(ans, '0', SFU_MIC_OPUS);
  const fm = (sdp, mid) => sdp.split('\r\nm=').find((s) => s.includes('a=mid:' + mid + '\r\n'))?.split('\r\n').find((l) => l.startsWith('a=fmtp:111 '));
  ok(fm(mm, '0') === 'a=fmtp:111 minptime=10;useinbandfec=1;maxaveragebitrate=64000;usedtx=0', 'opus do mic: 64 kbps + FEC, minptime mantido', fm(mm, '0'));
  ok(fm(mm, '2') === fm(ans, '2'), 'm-line do som da live intocada');
  ok(mm.split('\r\nm=')[2] === ans.split('\r\nm=')[2] && mm.split('\r\nm=')[0] === ans.split('\r\nm=')[0], 'vídeo e sessão intocados');
  const noF = ans.replace('a=fmtp:111 minptime=10;useinbandfec=1\r\n', '');
  ok(fm(mungeOpusFmtp(noF, '0', SFU_MIC_OPUS), '0') === 'a=fmtp:111 maxaveragebitrate=64000;useinbandfec=1;usedtx=0', 'sem a=fmtp: linha criada');
  ok(mungeOpusFmtp(ans, '9', SFU_MIC_OPUS) === ans, 'mid que não existe: nada muda');

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
