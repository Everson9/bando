// Unit check of the usage brake rule (no network, no wrangler): brakeOf() and estAdd() in
// web/src/usage.js. Levels, month reset, stale reading, reading + estimate, the month's remembered
// maximum (a lower reading never lifts 'off' or brings TURN back), trusted fresh readings vs. an
// inflated estimate, a broken token reading 0, the TURN cut and credential lifetime, and the
// per-account / server-wide ceilings of the client estimate.
// Run: node test/freio-unit.js
const path = require('path');
const { pathToFileURL } = require('url');

let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

(async () => {
  const { brakeOf, estAdd, BRAKE, EST } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'src', 'usage.js')).href);
  const now = Date.UTC(2026, 9, 15, 12); // 15/10/2026 12:00 UTC
  const month = '2026-10';
  const H = 3600_000;
  const rd = (gb, at = now - H, extra = {}) => ({ at: new Date(at).toISOString(), values: { realtimeGB: gb }, ...extra });
  const est = (gb, m = month) => ({ month: m, bytes: gb * 1e9 });
  const mem = (maxPct, m = month, level = 'on') => ({ level, month: m, maxPct });

  // ---------- levels ----------
  let b = brakeOf({ reading: rd(100), now });
  ok(b.level === 'on' && b.source === 'reading' && !b.relayOff && b.trusted, '100 GB (leitura de 1 h): on, leitura confiável', JSON.stringify(b));
  ok(brakeOf({ reading: rd(800), now }).level === 'capped', '800 GB (80%): capped');
  ok(brakeOf({ reading: rd(950), now }).level === 'off', '950 GB (95%): off');
  b = brakeOf({ reading: rd(979), now });
  ok(b.level === 'off' && !b.relayOff, '979 GB: off, TURN ainda liberado');
  b = brakeOf({ reading: rd(980), now });
  ok(b.level === 'off' && b.relayOff === true, '980 GB (98%): TURN cortado (relayOff)');
  ok(BRAKE.capPct < BRAKE.offPct && BRAKE.offPct < BRAKE.relayOffPct, 'ordem das linhas: 80 < 95 < 98');
  ok(BRAKE.offTurnTtlS <= 2 * 3600 && BRAKE.turnTtlS === 86400, 'credencial do TURN: 24 h normal, no máximo 2 h a partir do off');

  // ---------- month ----------
  b = brakeOf({ reading: rd(990, Date.UTC(2026, 8, 30, 23)), estimate: est(990, '2026-09'), prev: mem(99, '2026-09', 'off'), now });
  ok(b.level === 'on' && b.readingGB === null && b.estimateGB === 0 && !b.relayOff, 'mês virou: leitura, estimativa e máximo do mês passado não valem');
  b = brakeOf({ reading: rd(990, Date.UTC(2026, 9, 31, 23, 59)), now: Date.UTC(2026, 10, 1, 0, 0, 0) });
  ok(b.level === 'on' && b.month === '2026-11', 'dia 1 0h UTC: mês novo, on');

  // ---------- stale / no reading ----------
  b = brakeOf({ reading: rd(850, now - 30 * H), now });
  ok(b.level === 'capped' && b.stale === true && !b.trusted, 'leitura de 30 h: velha mas vale como piso (capped)');
  b = brakeOf({ estimate: est(850), now });
  ok(b.level === 'capped' && b.source === 'estimate', 'sem leitura: estimativa de 850 GB limita');
  ok(brakeOf({ now }).source === 'none', 'sem nada: on (none)');

  // ---------- reading + estimate ----------
  // (a reading 3 h old: not 'trusted', so the since-part isn't rate-bounded)
  b = brakeOf({ reading: rd(700, now - 3 * H, { estAtReading: 10e9, estMonth: month }), estimate: est(160), now });
  ok(b.level === 'capped' && Math.round(b.gb) === 850 && b.source === 'reading+estimate', 'leitura 700 + 150 depois = 850 (capped)', JSON.stringify(b));

  // ---------- item 3: inflated estimate vs. a fresh reading ----------
  // A modified client pushed the month's estimate to 990 GB; a 1 h old Cloudflare reading says 300.
  b = brakeOf({ reading: rd(300, now - H, { estAtReading: 985e9, estMonth: month }), estimate: est(990), now });
  ok(b.level === 'on' && Math.round(b.gb) === 305 && b.trusted, 'estimativa inflada (990) com leitura fresca de 300: só conta o que veio depois dela (305), on', JSON.stringify(b));
  // The part since the reading is bounded by the server-wide rate (150 GB/day -> ~12.5 GB for 1 h).
  b = brakeOf({ reading: rd(300, now - H, { estAtReading: 0, estMonth: month }), estimate: est(900), now });
  ok(b.level === 'on' && b.gb < 300 + 13, 'parte depois da leitura limitada pelo ritmo do servidor (no máx ~12,5 GB em 1 h)', String(b.gb));
  // Reading older than 2 h: not trusted, the higher one wins (fails safe).
  b = brakeOf({ reading: rd(300, now - 3 * H, { estAtReading: 0, estMonth: month }), estimate: est(990), now });
  ok(b.level === 'off' && !b.trusted, 'leitura de 3 h (não confiável): estimativa alta ainda puxa o freio', JSON.stringify(b));
  // Broken token: a reading of 0 is never trusted, the estimate keeps the brake.
  b = brakeOf({ reading: rd(0, now - 60_000, { estAtReading: 960e9, estMonth: month }), estimate: est(960), now });
  ok(b.level === 'off' && !b.trusted && b.source === 'estimate', 'leitura 0 (token quebrado) não esconde estimativa de 960 GB: off');

  // ---------- item 1: the month's maximum ----------
  b = brakeOf({ reading: rd(940), prev: mem(96, month, 'off'), now });
  ok(b.level === 'off' && b.source === 'memory' && Math.round(b.rawPct) === 94, 'off com máximo de 96% + leitura nova de 94%: continua off (o uso só cresce)', JSON.stringify(b));
  b = brakeOf({ reading: rd(960), prev: mem(98.5, month, 'off'), now });
  ok(b.relayOff === true && b.level === 'off', 'TURN cortado a 98,5% + leitura nova de 96%: TURN continua cortado');
  b = brakeOf({ reading: rd(500), prev: mem(85, month, 'capped'), now });
  ok(b.level === 'capped', 'capped com máximo de 85% + leitura de 50%: continua capped');
  b = brakeOf({ reading: rd(500), prev: mem(85, '2026-09', 'capped'), now });
  ok(b.level === 'on', 'máximo do mês passado não vale');
  b = brakeOf({ reading: rd(500), prev: { level: 'off', month }, now });
  ok(b.level === 'on', 'nível salvo sem maxPct (versão anterior): segue os números');
  b = brakeOf({ reading: rd(960), prev: mem(90, month, 'capped'), now });
  ok(b.level === 'off' && Math.round(b.pct) === 96, 'número novo maior que o máximo: vale o novo (96%)');
  // Owner reset = the Hub passes prev null: the numbers alone decide again.
  ok(brakeOf({ reading: rd(500), prev: null, now }).level === 'on', 'reset do dono (sem máximo): volta a seguir os números');

  // ---------- item 3: estimate ceilings ----------
  let a = estAdd({ b: 2e9 });
  ok(a.take === EST.perCount && a.counted === EST.perCount, 'contagem acima do teto por envio: aceita 1,5 GB, o resto fica pendente no app', JSON.stringify(a));
  a = estAdd({ b: 1e9, accountToday: EST.accountDay - 0.2e9 });
  ok(a.take === 1e9 && Math.round(a.counted) === 0.2e9, 'perto do teto diário da conta: só o que cabe (0,2 GB) entra', JSON.stringify(a));
  a = estAdd({ b: 1e9, accountToday: EST.accountDay });
  ok(a.take === 1e9 && a.counted === 0, 'conta no teto do dia: nada entra (e o app descarta)');
  a = estAdd({ b: 1e9, totalToday: EST.dayBytes });
  ok(a.counted === 0, 'servidor no teto do dia: nada entra');
  ok(estAdd({ b: -5 }).take === 0 && estAdd({ b: 'x' }).take === 0, 'valor negativo ou lixo: zero');
  // One modified client, every 50 s, all day: never more than the account ceiling.
  let acct = 0, total = 0;
  for (let i = 0; i < 1728; i++) { const r = estAdd({ b: 9e12, accountToday: acct, totalToday: total }); acct += r.counted; total += r.counted; }
  ok(acct === EST.accountDay, `um cliente adulterado por 24 h soma no máximo ${EST.accountDay / 1e9} GB no dia`, String(acct / 1e9));
  ok((980e9 / EST.accountDay) >= 24, 'um só cliente adulterado leva 24+ dias pra empurrar um mês sem token até 98%');
  ok((980e9 / EST.dayBytes) >= 6, 'nem várias contas juntas passam de 150 GB/dia (6+ dias até 98%)');

  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e?.stack || e); process.exit(1); });
