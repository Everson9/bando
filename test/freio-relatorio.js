// Usage brake + call reports, against a local "wrangler dev" this test starts on its own port (and its
// own empty storage), with fake SFU keys so the server's SFU gate can be exercised without calling
// Cloudflare. No Electron, no media: the real VoiceEngine runs in Node over the real Net client, with a
// do-nothing RTCPeerConnection (friends are listen-only, nothing is pulled).
//   Brake: readings injected with the admin op usage:put drive on / capped / off; /api/turn and
//   /api/sfu answer per level; a client in a call gets 'sfu:brake' and reacts (capped re-tunes the SFU
//   live sender, off leaves SFU mode quietly); the month reset; a stale reading; the client estimate.
//   Reports: a report made by the engine is stored, listed by the admin op, rate-limited, size-capped,
//   IP-stripped, purged after 30 days (backdated), and nobody without the admin key can read them.
// Run: node test/freio-relatorio.js        (PORT=8813 by default)
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8813;
const BASE = `http://localhost:${PORT}`;
const KEY = 'freio-test-key';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-freio-'));
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', persist,
  '--var', `ADMIN_KEY:${KEY}`, '--var', 'SFU_APP_ID:fake-app', '--var', 'SFU_APP_TOKEN:fake-token', '--var', 'SFU_ENABLED:1'],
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

// POSTs on a fresh connection each (no keep-alive): wrangler dev breaks the NEXT request on a reused
// connection when the server answered without reading the body (a 403/503 refusal).
const http = require('http');
const post = (pathname, headers, body) => new Promise((resolve) => {
  const data = JSON.stringify(body);
  const rq = http.request(BASE + pathname, { method: 'POST', agent: false, headers: { ...headers, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => {
    let txt = ''; res.on('data', (c) => { txt += c; }); res.on('end', () => { let j = {}; try { j = JSON.parse(txt); } catch {} resolve({ ...j, status: res.statusCode }); });
  });
  rq.on('error', (err) => resolve({ status: 0, error: String(err) }));
  rq.end(data);
});
const admin = (op, extra = {}, key = KEY) => post('/api/admin', key == null ? {} : { 'x-release-key': key }, { ...extra, op });
// reset: the owner saying "this number is right" (forgets the month's remembered maximum, which
// otherwise never lets a lower reading lift the brake).
const reading = (gb, at = new Date().toISOString(), reset = false) => admin('usage:put', { usage: { at, values: { realtimeGB: gb }, detail: {} }, from: 'teste', reset });
const turn = (token) => fetch(BASE + '/api/turn', { headers: { 'x-token': token } }).then((r) => r.json());
// /api/sfu with an op that never reaches Cloudflare: 503 'sfu off' when the brake is off, a 4xx of the
// proxy itself otherwise.
const sfuGate = (token) => post('/api/sfu', { 'x-token': token }, { op: 'nada' });
const until = async (fn, ms = 8000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

(async () => {
  // Server up?
  const up = await until(async () => { try { const r = await fetch(BASE + '/api/turn'); return r.status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-600));
  if (!up) return finish(1);

  // Browser-ish globals the engine module needs in Node.
  globalThis.window = globalThis;
  globalThis.bando = {};
  globalThis.AudioWorkletNode = class {};
  globalThis.RTCPeerConnection = class {
    constructor() { this.connectionState = 'new'; this.signalingState = 'stable'; this.iceConnectionState = 'new'; this.iceGatheringState = 'new'; }
    getSenders() { return []; } getReceivers() { return []; } getTransceivers() { return []; }
    addTransceiver() { return { sender: { replaceTrack: async () => {} }, receiver: { track: {} }, direction: 'sendrecv' }; }
    close() { this.connectionState = 'closed'; } restartIce() {} addEventListener() {} createDataChannel() { return { addEventListener() {}, close() {} }; }
    createOffer() { return new Promise(() => {}); } // never negotiates: links stay 'new'
    // Stats with addresses in them: the report must carry candidate TYPES only.
    getStats() {
      const m = new Map();
      const add = (o) => m.set(o.id, o);
      add({ id: 'T', type: 'transport', selectedCandidatePairId: 'CP' });
      add({ id: 'CP', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', state: 'succeeded', nominated: true, currentRoundTripTime: 0.042, bytesReceived: 123456 });
      add({ id: 'L', type: 'local-candidate', candidateType: 'srflx', address: '177.10.20.30', ip: '177.10.20.30', port: 50000 });
      add({ id: 'R', type: 'remote-candidate', candidateType: 'relay', address: '2804:14c:1:2::99', port: 3478 });
      add({ id: 'C1', type: 'codec', mimeType: 'audio/opus' });
      add({ id: 'IA', type: 'inbound-rtp', kind: 'audio', codecId: 'C1', packetsReceived: 880, packetsLost: 120, jitter: 0.031, timestamp: Date.now(), bytesReceived: 40000 + (Date.now() % 1000) * 10 });
      return Promise.resolve(m);
    }
  };
  const { VoiceEngine, statsSummary } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'rtc.js')).href);
  const { Net } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'net.js')).href);

  // Three accounts (zzsfu_*: the test-account prefix) in one bando's voice room.
  const sfx = Date.now().toString(36).slice(-5);
  async function account(name) {
    const n = new Net(BASE); nets.push(n);
    await until(() => n.connected, 10000);
    const r = await n.request('auth:register', { username: `zzsfu_${name}${sfx}`, name, password: 'senha-de-teste-123', terms: true });
    if (!r?.ok) throw new Error('registro: ' + r?.error);
    n.events = [];
    n.on('sfu:brake', (d) => n.events.push(d));
    return { net: n, me: r.me, token: r.token };
  }
  const A = await account('ana'), B = await account('beto'), C = await account('caio');
  const g = (await A.net.request('guild:create', { name: 'freio' })).guild;
  for (const X of [B, C]) await X.net.request('guild:join', { code: g.invite });
  const roomId = g.channels.find((c) => c.type === 'voice').id;

  // ---------- brake: on ----------
  let r = await reading(100);
  ok(r.ok && r.brake?.level === 'on' && r.brake.source === 'reading', 'leitura de 100 GB: freio normal (on), decidido pela leitura', JSON.stringify(r.brake));
  let t = await turn(A.token);
  ok(t.sfu === true && t.sfuCap === 'on', '/api/turn em on: sfu true, sfuCap on', JSON.stringify({ sfu: t.sfu, sfuCap: t.sfuCap }));
  let gate = await sfuGate(A.token);
  ok(gate.status !== 503, '/api/sfu em on: passa do freio (não é 503)', `${gate.status} ${gate.error}`);

  // Engine A joins over the real socket; B and C are raw clients advertising listen-only SFU capability.
  const e = new VoiceEngine(A.net);
  e.iceProvider = () => turn(A.token);
  e.sfuApi = async () => { throw new Error('não deve chamar o servidor de voz'); };
  e.userId = A.me.id;
  const modes = [];
  e.addEventListener('mode', (ev) => modes.push(ev.detail));
  A.net.on('voice:update', ({ roomId: rid, participants }) => { if (rid === roomId && e.roomId) { for (const p of participants) e.bindUser(p.socketId, p.userId); e.syncRoom(participants); } });
  e.sfuCfg.offerWait = 1e12;
  await e.join(roomId);
  ok(e.roomId === roomId && e.sfuAvailable && e.sfuBrake === 'on', 'cliente entrou na call com sfu liberado e freio on', `${e.sfuAvailable} ${e.sfuBrake}`);
  const capState = { muted: true, deafened: false, sfu: { session: '', video: 'v1;cn;;', audio: '' } };
  for (const X of [B, C]) { await X.net.request('voice:join', { roomId, state: { muted: true } }); X.net.emit('voice:state', capState); }
  ok(await until(() => e.mode === 'sfu', 8000), '3 pessoas capazes: a call foi pro servidor de voz (sfu)', e.mode);

  // ---------- SFU access: only people in the same call pull each other's tracks ----------
  // Dani has her own bando and voice room, where she advertises her SFU session; Eva joins her there.
  // Caio (in the other call, same server) holds Dani's session id but is not in her room.
  const D = await account('dani'), E = await account('eva');
  for (const [id, u] of [['sessB', B.me.id], ['sessC', C.me.id], ['sessD', D.me.id], ['sessE', E.me.id]]) await admin('sfu:own', { id, user: u });
  const pull = (X, own, from) => post('/api/sfu', { 'x-token': X.token }, { op: 'tracks', sessionId: own, body: { tracks: [{ location: 'remote', sessionId: from, trackName: 'mic' }] } });
  const g2 = (await D.net.request('guild:create', { name: 'outro' })).guild;
  await E.net.request('guild:join', { code: g2.invite });
  const room2 = g2.channels.find((c) => c.type === 'voice').id;
  let seen = null;
  D.net.on('voice:update', ({ roomId: rid, participants }) => { if (rid === room2) seen = participants.find((p) => p.userId === D.me.id)?.sfu; });
  await D.net.request('voice:join', { roomId: room2, state: { muted: true } });
  // voice:state only relays a session the sender created.
  D.net.emit('voice:state', { sfu: { session: 'sessB', video: 'v1;c;;', audio: '' } });
  ok(await until(() => seen && seen.session === ''), 'SFU: anunciar a sessão de outra pessoa é repassado como vazio', JSON.stringify(seen));
  D.net.emit('voice:state', { sfu: { session: 'sessD', video: 'v1;c;;', audio: '' } });
  ok(await until(() => seen && seen.session === 'sessD'), 'SFU: a própria sessão é repassada', JSON.stringify(seen));
  let px = await pull(E, 'sessE', 'sessD');
  ok(px.status === 403 && px.error === 'not in this call', 'SFU: quem está no bando mas fora da call não puxa o mic de quem está nela', `${px.status} ${px.error}`);
  await E.net.request('voice:join', { roomId: room2, state: { muted: true } });
  px = await pull(E, 'sessE', 'sessD');
  ok(px.error !== 'not in this call' && px.error !== 'not your session', 'SFU: quem está na mesma call passa da checagem', `${px.status} ${px.error}`);
  px = await pull(C, 'sessC', 'sessD');
  ok(px.status === 403 && px.error === 'not in this call', 'SFU: quem está em OUTRA call não puxa, mesmo sabendo o id da sessão', `${px.status} ${px.error}`);
  px = await pull(C, 'sessC', 'sessB');
  ok(px.status === 403, 'SFU: sessão que ninguém anuncia na sala (só registrada) não é puxada', `${px.status} ${px.error}`);
  px = await pull(E, 'sessE', 'sessQueNaoExiste');
  ok(px.status === 403, 'SFU: sessão desconhecida não é puxada', `${px.status} ${px.error}`);
  await E.net.request('voice:leave', {});
  await D.net.request('voice:leave', {});

  // A fake live on A's SFU leg (auto quality, CPU encoder): its sender records what it is tuned to.
  const tuned = [];
  const vtrack = { id: 'vt', kind: 'video', applyConstraints: async () => {}, getSettings: () => ({ height: 720 }), stop() {} };
  e.screen = { id: 'live1', getVideoTracks: () => [vtrack], getAudioTracks: () => [], getTracks: () => [vtrack] };
  Object.assign(e, { liveAuto: true, liveRung: 0, liveTop: 0, screenCodec: 'VP8' });
  e.sfuMine = { ...(e.sfuMine || {}), scr: { sender: { getParameters: () => ({ encodings: [{}] }), setParameters: async (p) => { tuned.push({ ...p.encodings[0] }); } }, track: vtrack } };

  // ---------- capped ----------
  B.net.events.length = 0;
  r = await reading(850);
  ok(r.brake?.level === 'capped', 'leitura de 850 GB (85%): freio limita (capped)', JSON.stringify(r.brake));
  ok(await until(() => e.sfuBrake === 'capped'), 'cliente na call recebeu capped (sfu:brake)', e.sfuBrake);
  ok(await until(() => B.net.events.some((x) => x.level === 'capped')), 'outro cliente na call também recebeu o aviso');
  ok(await until(() => tuned.length > 0), 'live pelo servidor foi re-sintonizada');
  const lastTune = tuned.at(-1) || {};
  ok(e.liveRung === 1 && lastTune.maxFramerate === 30 && lastTune.maxBitrate === Math.round(1_500_000 * 1.15), 'capped: escada da live no 720p30 e trecho do servidor a 1,5 Mbps', JSON.stringify({ rung: e.liveRung, ...lastTune }));
  t = await turn(A.token);
  ok(t.sfu === true && t.sfuCap === 'capped', '/api/turn em capped: sfu true, sfuCap capped', JSON.stringify({ sfu: t.sfu, sfuCap: t.sfuCap }));
  gate = await sfuGate(A.token);
  ok(gate.status !== 503, '/api/sfu em capped: ainda passa');
  ok(e.mode === 'sfu', 'capped não derruba a call do servidor de voz');

  // Back to on: the SFU leg gets its normal ceiling again.
  tuned.length = 0;
  r = await reading(300);
  ok(r.brake?.level === 'capped' && r.brake.source === 'memory', 'leitura menor (300) sem reset: continua capped (máximo do mês, o uso só cresce)', JSON.stringify(r.brake));
  await reading(300, undefined, true);
  ok(await until(() => e.sfuBrake === 'on' && tuned.length > 0), 'voltou pra on: cliente avisado e live re-sintonizada');
  ok(tuned.at(-1)?.maxBitrate === Math.round(2_500_000 * 1.15), 'on: trecho do servidor volta a 2,5 Mbps (720p30 do VP8)', JSON.stringify(tuned.at(-1)));
  e.screen = null; e.sfuMine = null;

  // ---------- off ----------
  modes.length = 0;
  r = await reading(960);
  ok(r.brake?.level === 'off', 'leitura de 960 GB (96%): freio desliga (off)', JSON.stringify(r.brake));
  ok(await until(() => e.mode === 'p2p' && !e.sfuAvailable && e.sfuBrake === 'off'), 'cliente na call saiu do servidor de voz e foi pro direto', `${e.mode} ${e.sfuAvailable} ${e.sfuBrake}`);
  ok(modes.length && modes.every((m) => m.mode === 'p2p' && !m.fail), 'saída do off é quieta (sem aviso de falha)', JSON.stringify(modes));
  t = await turn(A.token);
  ok(t.sfu === false && t.sfuCap === 'off', '/api/turn em off: sfu false (pra todo mundo), sfuCap off', JSON.stringify({ sfu: t.sfu, sfuCap: t.sfuCap }));
  gate = await sfuGate(A.token);
  ok(gate.status === 503 && gate.error === 'sfu off', "/api/sfu em off: 503 'sfu off'", `${gate.status} ${gate.error}`);
  const rejoin = await B.net.request('voice:join', { roomId, state: { muted: true } });
  ok(rejoin.sfuBrake === 'off', 'quem entra na call em off já recebe o nível no join', rejoin.sfuBrake);
  B.net.emit('voice:state', capState);

  // The month's maximum: a lower reading can't lift 'off', nor bring TURN back after the 98% cut.
  r = await reading(940);
  ok(r.brake?.level === 'off' && r.brake.source === 'memory', 'off + leitura menor (94%): continua off', JSON.stringify(r.brake));
  r = await reading(985);
  ok(r.brake?.relayOff === true, '98,5%: TURN cortado (relayOff)');
  r = await reading(960);
  ok(r.brake?.relayOff === true && r.brake.level === 'off', 'leitura menor (96%) depois do corte: TURN continua cortado');
  t = await turn(A.token);
  ok(t.relay === false && t.sfuCap === 'off', '/api/turn depois do corte: sem relay', JSON.stringify({ relay: t.relay, sfuCap: t.sfuCap }));

  // ---------- month reset ----------
  // (simulated with last month's reading; reset stands for the month turning, which clears the
  // remembered maximum by itself in production)
  const now = new Date();
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 12)).toISOString(); // last day of the previous month
  r = await reading(990, lastMonth, true);
  ok(r.brake?.level === 'on' && r.brake.readingGB === null, 'leitura de 990 GB do mês passado não vale: mês virou, on', JSON.stringify(r));
  ok(await until(() => e.sfuBrake === 'on' && e.sfuAvailable), 'mês virou: cliente na call pediu acesso de novo e voltou a poder usar o servidor', `${e.sfuBrake} ${e.sfuAvailable}`);
  r = await admin('usage:est', { gb: 990, month: lastMonth.slice(0, 7) });
  ok(r.brake?.level === 'on', 'estimativa do mês passado também não vale');

  // ---------- no reading this month: the client estimate decides ----------
  r = await admin('usage:est', { gb: 850 });
  ok(r.brake?.level === 'capped' && r.brake.source === 'estimate', 'sem leitura no mês: estimativa dos apps de 850 GB limita sozinha', JSON.stringify(r.brake));
  r = await admin('usage:est', { gb: 0 });
  ok(r.brake?.level === 'capped', 'estimativa zerada sem reset: continua capped (máximo do mês)');
  r = await admin('brake:reset');
  ok(r.ok && r.brake?.level === 'on', 'op brake:reset do dono: volta a seguir os números (on)', JSON.stringify(r.brake));

  // ---------- stale reading ----------
  const stale = new Date(Date.now() - 30 * 3600_000);
  if (stale.getUTCMonth() === now.getUTCMonth()) {
    r = await reading(850, stale.toISOString());
    ok(r.brake?.level === 'capped' && r.brake.stale === true, 'leitura de 30 h atrás (velha) segue valendo como piso: capped', JSON.stringify(r.brake));
  } else console.log('SKIP leitura velha (o mês começou há menos de 30 h)');

  // ---------- reading + what clients reported after it ----------
  await admin('brake:reset');
  const old3h = new Date(Date.now() - 3 * 3600_000);
  if (old3h.getUTCMonth() === now.getUTCMonth()) {
    await admin('usage:est', { gb: 10 });
    await reading(700, old3h.toISOString(), true); // 3 h old: not 'trusted'; the estimate now (10 GB) is the baseline
    r = await admin('usage:est', { gb: 160 });
    ok(r.brake?.level === 'capped' && r.brake.source === 'reading+estimate' && Math.round(r.brake.gb) === 850, 'leitura 700 (3 h) + 150 GB contados depois pelos apps = 850: capped', JSON.stringify(r.brake));
  } else console.log('SKIP leitura + estimativa (o mês começou há menos de 3 h)');
  // A fresh reading (< 2 h) caps what an inflated estimate can add: only the part since it, bounded.
  await admin('usage:est', { gb: 10 });
  await reading(300, undefined, true);
  r = await admin('usage:est', { gb: 990 });
  ok(r.brake?.level === 'on' && r.brake.trusted && r.brake.gb < 320, 'estimativa inflada (990) com leitura fresca de 300: só a parte depois dela, limitada; on', JSON.stringify(r.brake));
  await reading(100, undefined, true);
  await admin('usage:est', { gb: 0, reset: true });
  // A client's own count goes into the monthly estimate, up to 1.5 GB per count ('took' says how much:
  // the app keeps the rest for the next one); a second one within a minute is refused.
  let u1 = await C.net.request('sfu:usage', { b: 2_000_000_000 });
  let u2 = await C.net.request('sfu:usage', { b: 1_000_000 });
  r = await admin('brake');
  ok(u1.ok && u1.took === 1_500_000_000 && u1.counted === 1_500_000_000 && !u2.ok && Math.abs(r.brake.estimateGB - 1.5) < 0.01, 'contagem do app soma na estimativa do mês (teto de 1,5 GB por contagem, took); outra no mesmo minuto é recusada', JSON.stringify({ u1, u2, est: r.brake.estimateGB }));
  const out = await (async () => { const n = new Net(BASE); nets.push(n); await until(() => n.connected); const x = await n.request('auth:token', { token: A.token }); const y = await n.request('sfu:usage', { b: 5 }); n.close(); return { x: x.ok, y }; })();
  ok(out.y.ok === false, 'contagem de quem não está em call não vale', JSON.stringify(out));

  // ---------- call reports ----------
  // statsSummary keeps candidate types and RTT, never an address.
  const pc = new RTCPeerConnection();
  const s1 = await pc.getStats(); await wait(20); const s2 = await pc.getStats();
  const sum = statsSummary({ via: 'p2p', uid: B.me.id, pc }, s1, s2);
  const flat = JSON.stringify(sum);
  ok(sum.pair?.local === 'srflx' && sum.pair.remote === 'relay' && sum.pair.rtt === 42 && sum.pair.relay === true, 'resumo traz tipo do par ICE (srflx/relay) e RTT 42 ms', JSON.stringify(sum.pair));
  ok(!/177\.10|2804:|50000|address|"ip"/.test(flat), 'resumo sem endereço IP nem porta', flat.slice(0, 200));
  ok(sum.in?.[0]?.codec === 'opus' && sum.in[0].lossPct === 12 && sum.in[0].jitter === 31, 'resumo traz codec, perda (12%) e jitter (31 ms) do áudio que chega', JSON.stringify(sum.in?.[0]));

  // A report built by the engine (the real call: SFU mode left, P2P links to B and C).
  const rep = await e.callReport();
  rep.ver = '0.2.26-teste'; rep.os = 'win32'; rep.why = { uid: B.me.id, via: 'p2p' };
  rep.note = 'endereço vazado 192.168.0.10 e fe80:0:0:0:1:2:3:4'; // the server's own IP pass must catch these
  ok(['p2p', 'sfu'].includes(rep.mode) && rep.n === 3 && Array.isArray(rep.peers), 'relatório do engine: modo, tamanho da call e conexões', JSON.stringify({ mode: rep.mode, n: rep.n, peers: rep.peers?.length }));
  r = await A.net.request('call:report', { trigger: 'unheard', data: rep });
  ok(r.ok && typeof r.id === 'string', 'relatório forçado foi guardado', JSON.stringify(r));
  const firstId = r.id;
  r = await A.net.request('call:report', { trigger: 'manual', data: { v: 1 } });
  ok(!r.ok, 'segundo relatório em menos de 10 s: recusado (limite por conta)', r.error);
  r = await B.net.request('call:report', { trigger: 'manual', data: { v: 1, big: 'x'.repeat(17 * 1024) } });
  ok(!r.ok && /grande/.test(r.error || ''), 'relatório de mais de 16 KB: recusado', r.error);
  r = await B.net.request('call:report', { trigger: 'qualquer', data: { v: 1 } });
  ok(!r.ok, 'motivo desconhecido: recusado');
  r = await B.net.request('call:report', { trigger: 'live-freeze', data: { v: 1, mode: 'sfu', n: 3, why: { uid: C.me.id } } });
  ok(r.ok, 'relatório de outra conta passa (o limite é por conta)');
  r = await C.net.request('call:report', { trigger: 'mic-dead', data: { v: 1, micAgc: { gainDb: 6, speechDb: null, floorDb: -70, speechPct: 0 }, why: { reason: 'raw -20 dB, dfn, ctx running' } } });
  ok(r.ok, 'motivo novo mic-dead (0.2.33) é aceito', JSON.stringify(r));
  await new Promise((res) => setTimeout(res, 10_500)); // one report per account every 10 s
  r = await C.net.request('call:report', { trigger: 'voice-bad', data: { v: 1, why: { uid: A.me.id, via: 'p2p', reason: '12% inventado em 20 s' } } });
  ok(r.ok, 'motivo novo voice-bad (0.2.33) é aceito', JSON.stringify(r));
  // A string built around an escape ("\b" + ":ab:cd") used to come out of the IP pass as invalid JSON.
  await new Promise((res) => setTimeout(res, 10_500));
  r = await C.net.request('call:report', { trigger: 'manual', data: { v: 1, x: '\b:ab:cd' } });
  ok(!r.ok, 'relatório que viraria JSON inválido depois do filtro de IP: recusado', JSON.stringify(r));
  // A malformed shape (peers not a list) is stored, and must not take the owner's listing down.
  await new Promise((res) => setTimeout(res, 10_500));
  r = await C.net.request('call:report', { trigger: 'manual', data: { v: 1, peers: 5, why: { uid: 7 } } });
  const badId = r.id;
  let lst = await admin('reports', { limit: 50 });
  ok(r.ok && lst.ok && lst.reports.some((x) => x.id === badId), 'relatório com peers malformado não derruba a lista do painel', JSON.stringify({ r, ok: lst.ok }));
  await admin('reports:backdate', { ids: [badId], ms: 31 * 86400000 }); // out of the counts below

  let list = await admin('reports', { limit: 10 });
  const mine = list.reports?.find((x) => x.id === firstId);
  ok(list.ok && mine && mine.trigger === 'unheard' && mine.user.id === A.me.id && mine.names?.[B.me.id] === 'beto', 'op reports lista o relatório com quem mandou e o nome do amigo citado', JSON.stringify({ n: list.reports?.length, user: mine?.user, names: mine?.names }));
  ok(mine && !/192\.168\.0\.10|fe80:0/.test(JSON.stringify(mine.data)), 'endereços IP no texto foram apagados pelo servidor', mine?.data?.note);
  list = await admin('reports', { trigger: 'live-freeze' });
  ok(list.reports?.length === 1 && list.reports[0].user.id === B.me.id, 'filtro por motivo funciona');
  list = await admin('reports', { user: `zzsfu_ana${sfx}` });
  ok(list.reports?.length === 1 && list.reports[0].id === firstId, 'filtro por usuário funciona');

  // Nobody without the admin key reads reports: not over HTTP, not over the socket.
  const bad = await admin('reports', {}, 'chave-errada');
  ok(bad.status === 403 && !bad.reports, 'sem a chave de admin: 403 e nada de relatório', String(bad.status));
  const noKey = await admin('reports', {}, null);
  ok(noKey.status === 403, 'sem chave nenhuma: 403', String(noKey.status));
  for (const ev of ['reports', 'call:reports', 'admin']) {
    const x = await A.net.request(ev, { op: 'reports' });
    ok(!x.ok && !x.reports, `evento '${ev}' pelo socket não lê relatórios`, x.error);
  }

  // 30-day TTL: backdated 31 days, the data export leaves it out even before any purge, the hourly
  // cron op purges it, and the listing doesn't show it.
  await admin('reports:backdate', { ids: [firstId], ms: 31 * 86400000 });
  const exp = await fetch(BASE + '/api/export', { headers: { 'x-token': A.token } }).then((x) => x.json()).catch(() => ({}));
  ok(Array.isArray(exp.relatoriosDeCall) && exp.relatoriosDeCall.length === 0, 'exportar meus dados: relatório de mais de 30 dias não vai', JSON.stringify(exp.relatoriosDeCall?.length));
  r = await admin('cron');
  ok(r.ok, 'op cron (hora em hora) roda sem token e apaga relatórios vencidos', JSON.stringify(r).slice(0, 120));
  list = await admin('reports', { limit: 50 });
  ok(list.ok && !list.reports.some((x) => x.id === firstId) && list.reports.length === 3, 'relatório com mais de 30 dias foi apagado sozinho (sobram o de B e os 2 de C)', `${list.reports?.length} sobrou`);
  // Account deletion takes its reports along.
  await admin('delete', { ids: [B.me.id] });
  list = await admin('reports', { limit: 50 });
  ok(list.ok && list.reports.length === 2 && list.reports.every((x) => x.user.id === C.me.id), 'excluir a conta apaga os relatórios dela (só os 2 de C ficam)', `${list.reports?.length}`);
  const st = await admin('stats');
  ok(st.ok && st.brake?.level && typeof st.reports === 'number', 'stats do painel traz o freio e a contagem de relatórios', JSON.stringify({ level: st.brake?.level, reports: st.reports }));

  await e.leave();
  if (fails && process.env.LOG) console.log(wrLog.slice(-6000));
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  finish(fails ? 1 : 0);
})().catch((err) => { console.log('FAIL', err?.stack || err); fails++; finish(1); });
