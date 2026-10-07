// Fake-clock check of the SFU-call timers in the real VoiceEngine (no network, no Electron, no media):
// hysteresis (1.5 s up, 10 s down at 2, 3 s without rtc, at once on cap false), backoff escalation
// (30 s, 2, 5, 15 min), healthy reset, the flap limit (4 switches in 2 min -> 5 min off) and the
// reconnect hold (a server restart doesn't drop the call to P2P). Also, on the same engine code: SFU
// access read from /api/turn on every join (sfu:false = sends sfu:null, never SFU mode), 'sfu off' from
// /api/sfu = quietly P2P (no toast, no backoff), the 's' flag gating dropped signals and link
// retirement, and the hear list of a big call fitting the server's 100 chars.
// Friends are listen-only ('n' flag, no session) so nothing is pulled and no RTCPeerConnection is made.
// Run: node test/sfu-mode-clock.js
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

// ---- fake clock: Date.now and timers ----
const real = { setImmediate, now: Date.now };
let NOW = 1_000_000, seq = 0;
const timers = new Map();
globalThis.setTimeout = (fn, ms = 0) => { const id = ++seq; timers.set(id, { at: NOW + Math.max(0, +ms || 0), fn }); return id; };
globalThis.clearTimeout = (id) => { timers.delete(id); };
globalThis.setInterval = (fn, ms = 0) => { const id = ++seq; const t = { at: NOW + ms, fn, every: Math.max(1, ms) }; timers.set(id, t); return id; };
globalThis.clearInterval = (id) => { timers.delete(id); };
Date.now = () => NOW;
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => real.setImmediate(r)); };
async function advance(ms) {
  const end = NOW + ms;
  for (;;) {
    let next = null;
    for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
    if (!next) break;
    const [id, t] = next;
    NOW = Math.max(NOW, t.at);
    if (t.every) t.at = NOW + t.every; else timers.delete(id);
    t.fn();
    await flush();
  }
  NOW = end;
  await flush();
}

(async () => {
  globalThis.AudioWorkletNode = class {};
  globalThis.window = globalThis;
  // A self-inflicted fallback dials every friend at once: a do-nothing link is enough here.
  globalThis.RTCPeerConnection = class {
    constructor() { this.connectionState = 'new'; this.signalingState = 'stable'; this.iceConnectionState = 'new'; this.iceGatheringState = 'new'; }
    getSenders() { return []; } getReceivers() { return []; } getTransceivers() { return []; }
    addTransceiver() { return { sender: { replaceTrack: async () => {} }, receiver: { track: {} }, direction: 'sendrecv' }; }
    close() { this.connectionState = 'closed'; } restartIce() {} addEventListener() {} getStats() { return Promise.resolve(new Map()); }
    createDataChannel() { return { addEventListener() {}, close() {} }; }
  };
  const { VoiceEngine } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'rtc.js')).href);
  let resumeReply = null;
  const on = {};
  const sent = [];
  const mkSocket = (id, log, onMap) => ({ id, connected: true, on(ev, fn) { onMap[ev] = fn; }, emit(ev, d, cb) { if (ev === 'voice:state') log.push(d); if (ev === 'voice:join' && cb) cb(resumeReply); if (ev === 'voice:leave' && cb) cb({ ok: true }); } });
  const socket = mkSocket('zz-me', sent, on);
  const e = new VoiceEngine(socket);
  // SFU access comes from /api/turn through the real join path (never set by hand here).
  e.iceProvider = async () => ({ iceServers: [{ urls: 'stun:x' }], relay: false, sfu: true });
  e.sfuApi = async () => { throw new Error('não deve chamar o servidor'); };
  e.userId = 'u-me';
  resumeReply = { ok: true, peers: [] };
  await e.join('room');
  ok(e.roomId === 'room' && e.sfuAvailable === true, '/api/turn sfu:true: o engine pode usar o servidor de voz');
  e.sfuCfg.offerWait = 1e12; // the slow side never dials (only a self-inflicted fallback does)
  e.gone = new Set(['s1', 's2', 's3']);
  const modes = [];
  e.addEventListener('mode', (ev) => modes.push(ev.detail.mode + (ev.detail.fail ? '!' : '')));
  const cap = { session: '', video: 'v1;cn;;', audio: 'u-me' }, nocap = { session: '', video: 'v1;n;;', audio: '' };
  const me = () => ({ socketId: 'zz-me', userId: 'u-me' });
  const f = (n, sfu = cap) => ({ socketId: 's' + n, userId: 'u' + n, sfu });
  const sync = (...xs) => { for (const x of xs) e.bindUser(x.socketId, x.userId); e.syncRoom([me(), ...xs]); };
  // A real departure: the server's peer-left ('leave') plus the room without them.
  const leave = (n, ...rest) => { on['voice:peer-left']({ socketId: 's' + n, reason: 'leave' }); sync(...rest); };

  // Hysteresis up.
  sync(f(1));
  await advance(5000);
  ok(e.mode === 'p2p', '2 pessoas: fica p2p');
  sync(f(1), f(2));
  await advance(1000);
  ok(e.mode === 'p2p', '3 pessoas: ainda p2p antes de 1,5 s');
  await advance(800);
  ok(e.mode === 'sfu', '3 pessoas: sfu depois de 1,5 s');
  ok(/^v1;[a-z]*s/.test(sent.at(-1)?.sfu?.video || ''), "no modo sfu o estado leva a flag 's'", sent.at(-1)?.sfu?.video);
  // 's' gating: a friend NOT in SFU mode gets its direct link accepted and never retired; one in SFU
  // mode has its late signals dropped, and its link retired once it hears me.
  const capS = { session: '', video: 'v1;cns;;', audio: '' };
  sync(f(1, capS), f(2));
  on['rtc:signal']({ from: 's1', data: { candidate: { candidate: 'x' } } });
  on['rtc:signal']({ from: 's2', data: { candidate: { candidate: 'x' } } });
  await advance(50);
  ok(!e.peers.has('s1') && e.peers.has('s2'), "sinal de amigo no modo sfu ('s') ignorado; de amigo fora dele aceito", JSON.stringify([...e.peers.keys()]));
  await advance(3000);
  ok(e.peers.has('s2') && e.mode === 'sfu', "link direto de amigo sem 's' fica, mesmo ele me ouvindo pelo servidor");
  sync(f(1, capS), f(2, { session: '', video: 'v1;cns;;', audio: 'u-me' }));
  await advance(1500);
  ok(!e.peers.has('s2') && e.mode === 'sfu', "amigo entrou no modo sfu ('s') e me ouve: o link direto é aposentado");
  sync(f(1), f(2));
  await advance(500);

  // Hysteresis down at 2: 10 s.
  leave(2, f(1));
  await advance(9000);
  ok(e.mode === 'sfu', 'voltou a 2 (saída real): segue sfu por 10 s');
  sync(f(1), f(2));
  await advance(15000);
  ok(e.mode === 'sfu', 'terceiro voltou antes dos 10 s: nem saiu do sfu');
  // Someone without rtc: 3 s. Someone with cap false: at once.
  sync(f(1), f(2, null));
  await advance(2500);
  ok(e.mode === 'sfu', 'estado sem rtc: espera 3 s');
  await advance(700);
  ok(e.mode === 'p2p', 'estado sem rtc: p2p depois de 3 s');
  sync(f(1), f(2));
  await advance(2000);
  ok(e.mode === 'sfu', 'rtc voltou: sfu de novo');
  sync(f(1), f(2, nocap));
  await advance(50);
  ok(e.mode === 'p2p', 'alguém sem cap: p2p na hora');

  // Backoff escalation: 30 s, 120 s, 300 s, 900 s.
  e.modeLog = []; e.sfuFlapUntil = 0; // switches above (4 of them: a flap hold) are not what this part is about
  sync(f(1), f(2));
  await advance(2000);
  const waits = [];
  for (let i = 0; i < 4; i++) {
    if (e.mode !== 'sfu') { ok(false, 'backoff: devia estar no sfu', `rodada ${i}`); break; }
    e.sfuLiveFailed();
    const t0 = NOW;
    ok(e.mode === 'p2p' && !e.sfuCap, `falha ${i + 1}: p2p e sem cap`);
    while (!e.sfuCap && NOW - t0 < 2_000_000) await advance(1000);
    waits.push(Math.round((NOW - t0) / 1000));
    e.modeLog = [];
    await advance(2000);
  }
  ok(waits.join(',') === '30,120,300,900', 'backoff 30 s, 2, 5, 15 min', waits.join(','));
  // Healthy reset: 10 min stable in SFU clears the count (next failure is 30 s again).
  ok(e.mode === 'sfu', 'de volta ao sfu depois da espera');
  // Friends in SFU mode that hear me: the direct links the fallback dialled retire, phase 'stable'.
  const capSH = { session: '', video: 'v1;cns;;', audio: 'u-me' };
  sync(f(1, capSH), f(2, capSH));
  await advance(601_000);
  ok(e.sfuPhase === 'stable' && e.peers.size === 0, 'links da queda aposentados: fase estável', JSON.stringify({ phase: e.sfuPhase, peers: e.peers.size }));
  e.sfuLiveFailed();
  const tr = NOW;
  while (!e.sfuCap && NOW - tr < 2_000_000) await advance(1000);
  ok(Math.round((NOW - tr) / 1000) === 30, '10 min estável: a contagem zera (30 s de novo)', `${Math.round((NOW - tr) / 1000)}s`);
  await advance(2000);

  // Flap limit: 4 normal switches within 2 min -> SFU off locally for 5 min.
  e.modeLog = [];
  await advance(200_000);
  ok(e.mode === 'sfu', 'flap: começa no sfu');
  leave(2, f(1)); await advance(10_100);  // 1: sfu -> p2p
  sync(f(1), f(2)); await advance(1600); // 2: p2p -> sfu
  leave(2, f(1)); await advance(10_100);  // 3: sfu -> p2p
  ok(e.mode === 'p2p' && e.sfuCap, 'flap: 3 trocas, ainda pode');
  sync(f(1), f(2)); await advance(1600); // 4th: blocked
  ok(e.mode === 'p2p' && !e.sfuCap, 'flap: 4ª troca em 2 min trava o sfu', JSON.stringify({ mode: e.mode, cap: e.sfuCap }));
  await advance(290_000);
  ok(e.mode === 'p2p', 'flap: segue p2p durante os 5 min');
  await advance(15_000);
  ok(e.mode === 'sfu' && e.sfuCap, 'flap: passados 5 min volta pro sfu');

  // Reconnect hold: server restart, I come back first and see nobody (res.peers = []).
  e.modeLog = [];
  ok(e.mode === 'sfu', 'reinício: começa no sfu');
  resumeReply = { ok: true, peers: [] };
  await e.resume();
  await advance(5000);
  ok(e.mode === 'sfu', 'reinício do servidor, voltei sozinho: segue no sfu (amigos contam por 20 s)');
  // Friends come back, first without rtc (their state isn't pushed yet), then with it.
  sync(f(1, null), f(2, null));
  await advance(5000);
  ok(e.mode === 'sfu', 'amigos voltaram sem rtc: segue no sfu durante a espera');
  sync(f(1), f(2));
  await advance(30_000);
  ok(e.mode === 'sfu', 'amigos mandaram o rtc: segue no sfu, sem troca', modes.slice(-3).join(' '));
  // Real departure after a restart: the ghost grace ends and the normal 10 s applies.
  resumeReply = { ok: true, peers: [f(1)] };
  await e.resume();
  sync(f(1));
  await advance(15_000);
  ok(e.mode === 'sfu', 'reconectou e um sumiu: espera a carência (20 s)');
  await advance(25_000);
  ok(e.mode === 'p2p', 'sumido de verdade: volta pro p2p depois da carência + 10 s');

  ok(!/^v1;[a-z]*s/.test(sent.at(-1)?.sfu?.video || ''), "fora do modo sfu o estado não leva a flag 's'", sent.at(-1)?.sfu?.video);

  // ---- a second client: SFU access off / withdrawn ----
  let sfuGrant = false;
  const sent2 = [], on2 = {}, modes2 = [], fails2 = [];
  const e2 = new VoiceEngine(mkSocket('zz-two', sent2, on2));
  e2.userId = 'u-two';
  e2.iceProvider = async () => ({ iceServers: [{ urls: 'stun:x' }], relay: false, sfu: sfuGrant });
  e2.sfuApi = async () => ({ ok: false, error: 'sfu off' }); // what the server answers without access (503)
  e2.addEventListener('mode', (ev) => modes2.push(ev.detail));
  e2.addEventListener('sfufail', (ev) => fails2.push(ev.detail));
  e2.sfuCfg.offerWait = 1e12;
  e2.gone = new Set(['s1', 's2', 's3']);
  const sync2 = (...xs) => e2.syncRoom([{ socketId: 'zz-two', userId: 'u-two' }, ...xs]);
  resumeReply = { ok: true, peers: [] };
  await e2.join('room2');
  sync2(f(1), f(2), f(3));
  await advance(20_000);
  e2.setMuted(true); e2.setMuted(false); // state pushes (mute, unmute) carry the sfu field
  ok(e2.sfuAvailable === false && e2.mode === 'p2p' && !modes2.length, '/api/turn sfu:false: 4 pessoas capazes e o engine nunca entra no sfu', JSON.stringify({ av: e2.sfuAvailable, mode: e2.mode, modes2 }));
  ok(sent2.length > 0 && sent2.every((x) => x.sfu === null), 'sem acesso: todo estado manda sfu:null (igual à 0.2.24)', JSON.stringify(sent2.map((x) => x.sfu)));
  // Access granted later: a client told 'no' re-asks in the background on a join after 30 min
  // (never before, never blocking the join), and the yes is there for the join after that.
  sfuGrant = true;
  await e2.leave(); await advance(121_000);
  await e2.join('room2');
  await advance(1_000);
  ok(e2.sfuAvailable === false, 'sem acesso: não pergunta de novo antes de 30 min');
  await e2.leave(); await advance(30 * 60_000);
  await e2.join('room2');
  await advance(1_000);
  ok(e2.sfuAvailable === true, '/api/turn relido (em segundo plano) depois de 30 min: acesso liberado aparece');
  // ...and withdrawn on the server meanwhile: /api/sfu says 'sfu off' on the first push.
  const track = { kind: 'audio', enabled: true, id: 'fake', readyState: 'live', stop() {}, addEventListener() {} };
  e2.mic = { id: 'm', getAudioTracks: () => [track], getTracks: () => [track] };
  sync2(f(1), f(2), f(3));
  await advance(3000);
  ok(e2.mode === 'p2p' && e2.sfuAvailable === false, "'sfu off' do servidor: volta pro direto e para de anunciar", JSON.stringify({ mode: e2.mode, av: e2.sfuAvailable, modes2 }));
  ok(!fails2.length && !(e2.sfuBackoffUntil > 0) && !e2.sfuFailed && modes2.every((m) => !m.fail), "'sfu off': sem aviso de falha, sem espera de backoff", JSON.stringify({ fails2, until: e2.sfuBackoffUntil, modes2 }));
  ok(sent2.at(-1)?.sfu === null, "'sfu off': o último estado manda sfu:null");
  await advance(60_000);
  ok(e2.mode === 'p2p', "'sfu off': segue no direto");
  // A big call: the hear list the engine sends fits the server's 100 chars, no partial id.
  e2.sfuAvailable = true;
  const big = Array.from({ length: 25 }, (_, i) => 'f' + String(i).padStart(15, '0'));
  for (const u of big) e2.sfuPeers.set(u, { userId: u, sid: 'x' + u, active: 'sfu', pulling: new Set() });
  e2.setMuted(false);
  const w = sent2.at(-1)?.sfu;
  ok(w && w.audio.length <= 100 && w.audio[0] === '~' && (w.audio.length - 1) % 5 === 0 && /^v1;[a-z]*o/.test(w.video), 'call grande: lista hear do engine cabe em 100, sem id cortado, flag o', JSON.stringify(w));
  e2.sfuPeers.clear();
  await e2.leave();

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.log('FAIL ' + (err?.stack || err)); process.exit(1); });
