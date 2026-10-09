// Minigolf physics (web/src/golf-sim.js) on the 9 holes (app/renderer/games/golf-course.js):
//   - every hole can be finished: a beam search over (angle, power) finds a way into the cup;
//   - 1000 seeded random shots at full power never leave the course (no tunnelling through walls);
//   - the trajectory stays small (bytes) and fast (ms per stroke).
// Run: node test/golf-sim.js
const path = require('path');
const { pathToFileURL } = require('url');
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
// Seeded PRNG (mulberry32): the same shots on every run.
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

(async () => {
  const root = path.join(__dirname, '..');
  const { COURSE, heightAt, CUP_R, BOWL_R } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-course.js')).href);
  const { simulate } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-sim.js')).href);
  const dist = (h, p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]);
  let worstMs = 0, worstBytes = 0;
  for (const [i, hole] of COURSE.holes.entries()) {
    // Beam search: keep the 6 positions closest to the cup after each stroke.
    let beam = [{ pos: hole.tee, strokes: 0 }], done = null;
    for (let s = 0; s < hole.par + 3 && !done; s++) {
      const next = [];
      for (const node of beam) {
        for (let a = 0; a < 360 && !done; a += 3) for (let p = 0.08; p <= 1 && !done; p += 0.06) {
          const t0 = performance.now();
          const r = simulate(hole, node.pos, (a * Math.PI) / 180, p, 1000 * (s + 1));
          worstMs = Math.max(worstMs, performance.now() - t0);
          worstBytes = Math.max(worstBytes, JSON.stringify(r.traj).length);
          if (r.result === 'cup') done = node.strokes + 1;
          else if (r.result === 'stop') next.push({ pos: r.end, strokes: node.strokes + 1 });
        }
      }
      next.sort((x, y) => dist(hole, x.pos) - dist(hole, y.pos));
      beam = next.filter((n, k) => k === 0 || dist(hole, n.pos) - dist(hole, next[k - 1].pos) > 0.15).slice(0, 6);
    }
    ok(!!done, `buraco ${i + 1} (${hole.name}, par ${hole.par}) dá pra acertar`, done ? `em ${done}` : 'sem caminho');
  }
  // ---- Física: força, rampa, parede, buraco ----
  const flat = { floor: [{ r: [-20, -20, 20, 60], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [100, 100] };
  const roll = (p) => simulate(flat, [0, 0], 0, p, 0).end[1];
  const d1 = roll(1), d5 = roll(0.5), d2 = roll(0.2), d05 = roll(0.05);
  ok(d1 > 15 && d1 < 24, 'tacada cheia anda 15-24 m no plano (buracos têm 12-18 m)', d1.toFixed(1) + ' m');
  ok(d5 > 3 && d5 < 9, 'meia força anda 3-9 m', d5.toFixed(1) + ' m');
  ok(d2 > 0.3 && d2 < 2.5, 'toque (20%) anda 0,3-2,5 m: dá pra fazer putt curto', d2.toFixed(2) + ' m');
  ok(d05 < 0.3, 'força mínima quase não mexe', d05.toFixed(2) + ' m');
  const powers = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(roll);
  ok(powers.every((d, k) => k === 0 || d > powers[k - 1]), 'mais força = mais longe, sempre');
  const ramp = { floor: [{ r: [-5, 0, 5, 10], h0: 0, h1: 2, axis: 'z' }], walls: [], bumpers: [], spinners: [], cup: [100, 100] };
  const up = simulate(ramp, [0, 1], 0, 0.3, 0);
  ok(up.end[1] < 1.5, 'tacada fraca rampa acima: a bola volta descendo', up.end[1].toFixed(2));
  const box1 = { floor: [{ r: [-5, -5, 5, 5], h: 0 }], walls: [[-5, 3, 5, 3]], bumpers: [], spinners: [], cup: [100, 100] };
  const wb = simulate(box1, [0, 0], 0, 0.5, 0);
  ok(wb.hits > 0 && wb.end[1] < 3, 'bate na parede e volta', `bateu ${wb.hits}, parou em z=${wb.end[1].toFixed(2)}`);
  const ang = simulate(box1, [-2, 0], Math.PI / 4, 0.7, 0);
  ok(ang.end[0] > 1 && ang.end[1] < 3 && ang.hits > 0, 'parede rebate no ângulo (entra na diagonal, sai pro outro lado)', ang.end.map((x) => x.toFixed(2)).join(', '));
  const cupH = { floor: [{ r: [-3, -1, 3, 20], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 3] };
  ok(simulate(cupH, [0, 0], 0, 0.46, 0).result === 'cup', 'bola devagar na direção do buraco: cai');
  ok(simulate(cupH, [0, 0], 0, 1, 0).result !== 'cup', 'bola rápida demais: passa por cima do buraco');
  // Owner (09/10): slow balls rolled over the cup. Arriving at up to ~2.5 m/s, centred or 12 cm off: in.
  let miss = [];
  for (const off of [0, 0.06, 0.12]) for (const p of [0.4, 0.45, 0.5, 0.55]) if (simulate(cupH, [off, 0], 0, p, 0).result !== 'cup') miss.push(off + '/' + p);
  ok(!miss.length, 'bola devagar (até ~2,5 m/s) no buraco, no meio ou até 12 cm de lado: cai', miss.join(' '));
  const fast = simulate(cupH, [0, 0], 0, 0.62, 0);
  ok(fast.result !== 'cup' && fast.events.some((e) => e.k === 'rim'), 'rápida demais: bate na borda (som) e não cai', JSON.stringify(fast.events.map((e) => e.k)));
  const slow2 = simulate(cupH, [0, 0], 0.03, 0.43, 0);
  ok(slow2.result === 'cup', 'devagar e meio torta: a rampinha puxa pro buraco');
  const drop = simulate(cupH, [0, 0], 0, 0.46, 0);
  ok(drop.traj.length > 9 && drop.traj[drop.traj.length - 1][1] < drop.traj[drop.traj.length - 10][1], 'caiu: a trajetória termina com a bola descendo no buraco');
  const spin = { floor: [{ r: [-3, -3, 3, 8], h: 0 }], walls: [], bumpers: [], spinners: [{ c: [0, 3], len: 1.5, w: 2 }], cup: [100, 100] };
  let deflected = 0;
  for (let t = 0; t < 20; t++) { const r2 = simulate(spin, [0.9, 0], 0, 0.6, t * 157); if (Math.abs(r2.end[0] - 0.9) > 0.05 || r2.end[1] < 3) deflected++; }
  ok(deflected >= 2 && deflected < 20, 'moinho: passando de lado, às vezes pega a bola, às vezes deixa passar (depende da hora)', `${deflected}/20 desviadas`);

  // ---- Pistas: obstáculo não fica em rampa, moinho não encosta em nada ----
  const segDist = (px, pz, w) => { const dx = w[2] - w[0], dz = w[3] - w[1], L = dx * dx + dz * dz || 1e-9; let t = ((px - w[0]) * dx + (pz - w[1]) * dz) / L; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (w[0] + dx * t), pz - (w[1] + dz * t)); };
  const flatAround = (h, c, r) => { const y = heightAt(h, c[0], c[1]); for (let a = 0; a < 16; a++) { const y2 = heightAt(h, c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r); if (y2 != null && Math.abs(y2 - y) > 0.01) return false; } return y != null; };
  const bad = [];
  // Room for the ball (14 cm) to get through with margin: 45 cm between any two things.
  const GAP = 0.45;
  for (const [i, h] of COURSE.holes.entries()) {
    const wd = (c) => Math.min(...h.walls.map((w) => segDist(c[0], c[1], w)));
    for (const s of h.spinners) {
      if (!flatAround(h, s.c, s.len)) bad.push(`buraco ${i + 1}: moinho em chão inclinado`);
      if (wd(s.c) < s.len + GAP) bad.push(`buraco ${i + 1}: pá do moinho a ${(wd(s.c) - s.len).toFixed(2)} m da parede`);
      for (const o of h.spinners) if (o !== s && Math.hypot(o.c[0] - s.c[0], o.c[1] - s.c[1]) < o.len + s.len + GAP) bad.push(`buraco ${i + 1}: moinhos colados`);
      for (const b of h.bumpers) if (Math.hypot(b.c[0] - s.c[0], b.c[1] - s.c[1]) < b.r + s.len + GAP) bad.push(`buraco ${i + 1}: moinho colado num pino`);
      if (Math.hypot(h.cup[0] - s.c[0], h.cup[1] - s.c[1]) < s.len + BOWL_R) bad.push(`buraco ${i + 1}: moinho em cima do buraco`);
    }
    for (const b of h.bumpers) {
      if (!flatAround(h, b.c, b.r)) bad.push(`buraco ${i + 1}: pino em chão inclinado`);
      if (wd(b.c) < b.r + GAP) bad.push(`buraco ${i + 1}: pino colado na parede (${(wd(b.c) - b.r).toFixed(2)} m)`);
      for (const o of h.bumpers) if (o !== b && Math.hypot(o.c[0] - b.c[0], o.c[1] - b.c[1]) < o.r + b.r + GAP) bad.push(`buraco ${i + 1}: pinos colados`);
      if (Math.hypot(h.cup[0] - b.c[0], h.cup[1] - b.c[1]) < b.r + BOWL_R) bad.push(`buraco ${i + 1}: pino em cima da rampinha do buraco`);
    }
    for (const p of [h.tee, h.cup]) if (heightAt(h, p[0], p[1]) == null) bad.push(`buraco ${i + 1}: saída/buraco fora da pista`);
    if (wd(h.cup) < BOWL_R) bad.push(`buraco ${i + 1}: buraco colado na parede (${wd(h.cup).toFixed(2)} m)`);
    if (wd(h.tee) < 0.3) bad.push(`buraco ${i + 1}: saída colada na parede`);
  }
  ok(!bad.length, 'pistas: tudo com folga (45 cm) pra bola passar, nada em rampa, buraco livre', bad.join('; '));

  const R = rng(42);
  let out = 0, outside = 0;
  for (let k = 0; k < 1000; k++) {
    const hole = COURSE.holes[k % 9];
    const r = simulate(hole, hole.tee, R() * Math.PI * 2, 1, Math.floor(R() * 1e6));
    if (r.result === 'out') out++;
    if (heightAt(hole, r.end[0], r.end[1]) == null) outside++;
  }
  ok(out === 0 && outside === 0, '1000 tacadas fortes aleatórias: nenhuma atravessa parede', `out ${out}, fora ${outside}`);
  ok(worstMs < 20, 'tacada mais cara < 20 ms', worstMs.toFixed(1) + ' ms');
  ok(worstBytes < 12000, 'trajetória < 12 KB', worstBytes + ' B');
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
