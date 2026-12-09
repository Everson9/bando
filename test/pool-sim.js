// Pool physics (app/renderer/games/pool-sim.js) and table (pool-table.js), plan .specs/planos/sinuca.md.
// Run: node test/pool-sim.js
const path = require('path');
const { pathToFileURL } = require('url');
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

(async () => {
  const root = path.join(__dirname, '..');
  const T = await import(pathToFileURL(path.join(root, 'app/renderer/games/pool-table.js')).href);
  const { simulatePool, trackAt, strokeOf } = await import(pathToFileURL(path.join(root, 'app/renderer/games/pool-sim.js')).href);
  const { R, L, W } = T;
  const deg = (d) => (d * Math.PI) / 180;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // Head-on (+x is angle 90°): the cue ball almost stops, the object ball takes the speed.
  let r = simulatePool({ 0: [-0.5, 0], 1: [-0.2, 0] }, 0, deg(90), 0.15);
  ok(r.firstHit === 1 && r.final[1][0] > r.final[0][0] + 0.3, 'choque de frente: a bola acertada sai e a branca fica para trás', JSON.stringify([r.final[0], r.final[1]]));
  // Stun vs follow: hit right away the cue ball is still sliding (stops dead); from far it already
  // rolls and follows the object ball forward.
  const near = simulatePool({ 0: [-0.32, 0], 1: [-0.2, 0] }, 0, deg(90), 0.3), far = simulatePool({ 0: [-1.0, 0], 1: [-0.2, 0] }, 0, deg(90), 0.3);
  // Where the cue ball is 10 frames (0.67 s) after the hit, from the contact point (later the object
  // ball comes back off the far rail and can push it).
  const after = (res) => { const f = res.tracks[1][0]; return trackAt(res.tracks[0], f + 10)[0] - trackAt(res.tracks[0], f)[0]; };
  const nearFollow = after(near), farFollow = after(far);
  ok(farFollow > nearFollow + 0.05, 'branca rolando "segue" depois do choque; deslizando, para mais', `perto ${nearFollow.toFixed(2)} m, longe ${farFollow.toFixed(2)} m`);
  // Cut shot: the two balls leave at about 90° from each other (the cue ball sliding, so not exactly).
  r = simulatePool({ 0: [-0.6, 0], 1: [0, 0.03] }, 0, deg(90), 0.25);
  const t0 = r.tracks[0], t1 = r.tracks[1];
  const p0a = trackAt(t0, 6 + 0), p1a = trackAt(t1, t1[0]), p1b = trackAt(t1, t1[0] + 3);
  const fh = r.pocketed.length;
  // direction of the object ball just after impact vs the cue ball just after impact
  const ci = t1[0], c0 = trackAt(t0, ci), c1 = trackAt(t0, ci + 3);
  const a1 = Math.atan2(p1b[1] - p1a[1], p1b[0] - p1a[0]), a0 = Math.atan2(c1[1] - c0[1], c1[0] - c0[0]);
  let sep = Math.abs(a1 - a0) * 180 / Math.PI; if (sep > 180) sep = 360 - sep;
  ok(sep > 60 && sep < 120, 'corte: as duas saem em ângulo (~90°)', sep.toFixed(0) + '°');
  // Cushion: straight into the long rail and back, slower.
  r = simulatePool({ 0: [0.6, 0] }, 0, deg(0), 0.2);
  ok(r.events.some((e) => e.k === 'rail') && r.final[0][1] < W / 2 - R, 'tabela: bate e volta', JSON.stringify(r.final[0]));
  // Pockets: slow into a corner drops; along the rail at an angle into the jaw bounces.
  r = simulatePool({ 0: [L / 2 - 0.3, W / 2 - 0.3] }, 0, deg(45), 0.12);
  ok(r.pocketed.length === 1 && r.pocketed[0].pocket === 3, 'bola mansa na caçapa do canto: cai', JSON.stringify(r.pocketed));
  r = simulatePool({ 0: [-0.6, W / 2 - 0.2] }, 0, deg(90 - 6), 0.5);
  ok(r.events.some((e) => e.k === 'pocket') || r.events.some((e) => e.k === 'rail'), 'na lateral: cai ou bate na boca (nunca atravessa)');
  // Break: 200 seeded breaks — nothing overlaps, nothing outside the table, slower than the budget.
  const R0 = rng(11);
  let bad = 0, worst = 0, worstKB = 0, again = true, worstArgs = null;
  for (let k = 0; k < 200; k++) {
    const balls = T.rackEight();
    balls[0] = [T.q(-L / 4 + (R0() - 0.5) * 0.3), T.q((R0() - 0.5) * 0.4)];
    const ang = deg(90 + (R0() - 0.5) * 6), pw = 0.7 + R0() * 0.3;
    const t = performance.now();
    const res = simulatePool(balls, 0, ang, pw);
    const ms = performance.now() - t;
    if (ms > worst) { worst = ms; worstArgs = [structuredClone(balls), 0, ang, pw]; }
    worstKB = Math.max(worstKB, JSON.stringify(res.tracks).length / 1024);
    const on = Object.entries(res.final).filter(([, p]) => p);
    for (const [, p] of on) if (Math.abs(p[0]) > L / 2 - R + 0.002 || Math.abs(p[1]) > W / 2 - R + 0.002) bad++;
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) if (dist(on[i][1], on[j][1]) < 2 * R - 0.002) bad++;
    if (k === 0) again = JSON.stringify(res) === JSON.stringify(simulatePool(balls, 0, ang, pw));
  }
  ok(bad === 0, '200 quebras: nenhuma bola sobreposta nem fora da mesa', String(bad));
  ok(again, 'mesma tacada, mesmo resultado (o PC e o servidor batem)');
  // The slowest break timed again, best of 5: the first call (cold JIT), a GC pause or a busy shared CI
  // machine (hosted Mac) can stretch one call; what matters is what the break itself costs.
  const once = worst;
  if (worstArgs) { worst = Infinity; for (let k = 0; k < 5; k++) { const t = performance.now(); simulatePool(structuredClone(worstArgs[0]), 0, worstArgs[2], worstArgs[3]); worst = Math.min(worst, performance.now() - t); } }
  ok(worst < 100, 'quebra mais pesada < 100 ms (roda no DO de física, separado da call)', worst.toFixed(1) + ' ms (primeira medida ' + once.toFixed(1) + ' ms)');
  ok(worstKB < 120, 'trajetória da quebra < 120 KB', worstKB.toFixed(1) + ' KB');
  // A break actually breaks: the rack spreads and something usually drops.
  const br = simulatePool(T.rackEight(), 0, deg(90), 1);
  const spread = Object.entries(br.final).filter(([id, p]) => p && id !== '0').reduce((a, [, p]) => a + Math.hypot(p[0] - T.FOOT[0], p[1]), 0) / 15;
  ok(spread > 0.25, 'a quebra espalha as bolas', spread.toFixed(2) + ' m em média do pé');
  // Respot and placement checks.
  const occupied = { 1: T.FOOT };
  const sp = T.respot(T.FOOT, occupied);
  ok(sp && T.spotFree(sp, occupied) && sp[0] < T.FOOT[0], 'reposição: ponto ocupado, vai pra trás no eixo (determinístico)', JSON.stringify(sp));
  ok(!T.spotFree([L, 0], {}) && !T.spotFree([NaN, 0], {}) && !T.spotFree(T.POCKETS[0].c, {}), 'posição inválida (fora, NaN, caçapa) é recusada');
  // A friend watching reads the stroke back from the white's track (to draw the cue).
  const so = simulatePool({ 0: [-0.6, 0.2], 1: [0.6, -0.3] }, 0, 1.1, 0.5), sk = strokeOf(so.tracks[0]);
  ok(sk && Math.abs(sk.angle - 1.1) < 0.02 && Math.abs(sk.power - 0.5) < 0.1, 'tacada lida de volta do rastro: ângulo e força', JSON.stringify(sk));
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
