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
  const { COURSES, heightAt, CUP_R, BOWL_R, sliderOffset, demonAt, DEMON_R, worldOf, areaOf } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-course.js')).href);
  const { simulate } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-sim.js')).href);
  const dist = (h, p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]);
  let worstMs = 0, worstBytes = 0, worstArgs = null;
  const ALL = COURSES.flatMap((c, ci) => c.holes.map((h, i) => ({ h, tag: `${c.name} ${i + 1}` })));
  for (const { h: hole, tag } of ALL) {
    // Beam search: keep the 6 positions closest to the cup after each stroke.
    let beam = [{ pos: hole.tee, strokes: 0 }], done = null;
    for (let s = 0; s < hole.par + 3 && !done; s++) {
      const next = [];
      for (const node of beam) {
        for (let a = 0; a < 360 && !done; a += 3) for (let p = 0.08; p <= 1 && !done; p += 0.06) {
          const t0 = performance.now();
          const r = simulate(hole, node.pos, (a * Math.PI) / 180, p, 1000 * (s + 1));
          const ms = performance.now() - t0;
          if (ms > worstMs) { worstMs = ms; worstArgs = [hole, node.pos, (a * Math.PI) / 180, p, 1000 * (s + 1)]; }
          worstBytes = Math.max(worstBytes, JSON.stringify(r.traj).length);
          if (r.result === 'cup') done = node.strokes + 1;
          else if (r.result === 'stop') next.push({ pos: r.end, strokes: node.strokes + 1 });
        }
      }
      next.sort((x, y) => dist(hole, x.pos) - dist(hole, y.pos));
      beam = next.filter((n, k) => k === 0 || dist(hole, n.pos) - dist(hole, next[k - 1].pos) > 0.15).slice(0, 6);
    }
    ok(!!done, `${tag} (${hole.name}, par ${hole.par}) dá pra acertar`, done ? `em ${done}` : 'sem caminho');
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
  for (const { h, tag } of ALL) {
    const i = tag;
    const wd = (c) => Math.min(...h.walls.map((w) => segDist(c[0], c[1], w)));
    for (const s of h.spinners) {
      if (!flatAround(h, s.c, s.len)) bad.push(`${i}: moinho em chão inclinado`);
      if (wd(s.c) < s.len + GAP) bad.push(`${i}: pá do moinho a ${(wd(s.c) - s.len).toFixed(2)} m da parede`);
      for (const o of h.spinners) if (o !== s && Math.hypot(o.c[0] - s.c[0], o.c[1] - s.c[1]) < o.len + s.len + GAP) bad.push(`${i}: moinhos colados`);
      for (const b of h.bumpers) if (Math.hypot(b.c[0] - s.c[0], b.c[1] - s.c[1]) < b.r + s.len + GAP) bad.push(`${i}: moinho colado num pino`);
      if (Math.hypot(h.cup[0] - s.c[0], h.cup[1] - s.c[1]) < s.len + BOWL_R) bad.push(`${i}: moinho em cima do buraco`);
    }
    for (const b of h.bumpers) {
      if (!flatAround(h, b.c, b.r)) bad.push(`${i}: pino em chão inclinado`);
      if (wd(b.c) < b.r + GAP) bad.push(`${i}: pino colado na parede (${(wd(b.c) - b.r).toFixed(2)} m)`);
      for (const o of h.bumpers) if (o !== b && Math.hypot(o.c[0] - b.c[0], o.c[1] - b.c[1]) < o.r + b.r + GAP) bad.push(`${i}: pinos colados`);
      if (Math.hypot(h.cup[0] - b.c[0], h.cup[1] - b.c[1]) < b.r + BOWL_R) bad.push(`${i}: pino em cima da rampinha do buraco`);
    }
    for (const p of [h.tee, h.cup]) if (heightAt(h, p[0], p[1]) == null) bad.push(`${i}: saída/buraco fora da pista`);
    if (wd(h.cup) < BOWL_R) bad.push(`${i}: buraco colado na parede (${wd(h.cup).toFixed(2)} m)`);
    if (wd(h.tee) < 0.3) bad.push(`${i}: saída colada na parede`);
  }
  // Mundo Invertido: lava never on the tee, the cup, a portal or a portal's exit; portal exits on the
  // green; sliding blocks never closer than the gap to a side wall at the ends of their run.
  for (const { h, tag } of ALL) {
    const lavaAt = (p, pad = 0.2) => (h.lava || []).some((r) => p[0] > r[0] - pad && p[0] < r[2] + pad && p[1] > r[1] - pad && p[1] < r[3] + pad);
    if (lavaAt(h.tee) || lavaAt(h.cup, BOWL_R)) bad.push(`${tag}: lava na saída ou no buraco`);
    for (const po of h.portals || []) {
      if (heightAt(h, po.b[0], po.b[1]) == null || heightAt(h, po.a[0], po.a[1]) == null) bad.push(`${tag}: portal fora da pista`);
      if (lavaAt(po.a, po.r) || lavaAt(po.b, 0.3)) bad.push(`${tag}: lava no portal`);
    }
    for (const sl of h.sliders || []) for (const ms of [0, 250, 500, 750, 1000, 1500, 2000, 2500]) {
      const [ox, oz] = sliderOffset(sl, ms * sl.period), r = [sl.r[0] + ox, sl.r[1] + oz, sl.r[2] + ox, sl.r[3] + oz];
      const corners = [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]];
      if (Math.min(...corners.map((c) => Math.min(...h.walls.map((w) => segDist(c[0], c[1], w))))) < 0.4) { bad.push(`${tag}: bloco encosta na parede`); break; }
    }
    // Demons walk on their floor, never over the cup, a portal's mouth or exit, and leave room at the walls.
    for (const d of h.demons || []) for (let ms = 0; ms < 60000; ms += 250) {
      const [x, z] = demonAt(d, ms);
      if (heightAt(h, x, z) == null) { bad.push(`${tag}: demônio fora da pista`); break; }
      if (Math.hypot(x - h.cup[0], z - h.cup[1]) < DEMON_R + BOWL_R + 0.2) { bad.push(`${tag}: demônio em cima do buraco`); break; }
      if ((h.portals || []).some((po) => Math.hypot(x - po.b[0], z - po.b[1]) < DEMON_R + 0.6 || Math.hypot(x - po.a[0], z - po.a[1]) < DEMON_R + po.r + 0.2)) { bad.push(`${tag}: demônio em cima de portal`); break; }
      if (Math.min(...h.walls.map((w) => segDist(x, z, w))) < DEMON_R + 0.15) { bad.push(`${tag}: demônio raspando a parede`); break; }
    }
  }
  // Mundo Invertido (owner, 09/10): the two worlds never share a lane; every hole starts on the green
  // and its portals go from one world to the other.
  for (const { h, tag } of ALL.filter((x) => x.tag.startsWith('Mundo'))) {
    if (worldOf(h.tee[0]) !== 'green') bad.push(`${tag}: começa fora do verde`);
    for (const f of h.floor) if ((f.theme === 'fire') !== (worldOf(f.r[0]) === 'fire') || worldOf(f.r[0]) !== worldOf(f.r[2])) bad.push(`${tag}: pedaço de pista no mundo errado`);
    for (const po of h.portals || []) if (worldOf(po.a[0]) === worldOf(po.b[0]) && areaOf(h, po.a[0], po.a[1]) === areaOf(h, po.b[0], po.b[1])) bad.push(`${tag}: portal que não leva a lugar nenhum`);
  }
  ok(!bad.length, 'pistas: tudo com folga (45 cm) pra bola passar, nada em rampa, buraco livre', bad.join('; '));

  // ---- Bolas dos outros na pista (09/10): batem, são empurradas, podem cair ----
  const lane = { floor: [{ r: [-3, -1, 3, 20], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 6] };
  const hitOther = simulate(lane, [0, 0], 0, 0.5, 0, [{ id: 'beto', pos: [0, 2] }]);
  ok(hitOther.others.beto && hitOther.others.beto.end[1] > 2.5 && hitOther.events.some((e) => e.k === 'ball'), 'minha bola bate na do amigo e empurra ela (som de batida)', JSON.stringify(hitOther.others.beto?.end));
  ok(hitOther.end[1] < 2.2, 'e a minha quase para na batida (choque quase elástico)', hitOther.end[1].toFixed(2));
  let knockP = null;
  for (let p = 0.45; p <= 0.8 && knockP == null; p += 0.01) if (simulate(lane, [0, 0], 0, p, 0, [{ id: 'caio', pos: [0, 4.5] }]).others.caio?.result === 'cup') knockP = p;
  ok(knockP != null, 'dá pra derrubar a bola do amigo no buraco', 'força ' + knockP?.toFixed(2));
  const still = simulate(lane, [0, 0], 1.2, 0.3, 0, [{ id: 'dani', pos: [0, 5] }]);
  ok(!still.others.dani, 'bola que ninguém tocou não aparece como mexida');
  const twice = JSON.stringify(simulate(lane, [0.1, 0], 0.05, 0.6, 1234, [{ id: 'a', pos: [0, 2] }, { id: 'b', pos: [0.2, 3] }]));
  ok(twice === JSON.stringify(simulate(lane, [0.1, 0], 0.05, 0.6, 1234, [{ id: 'a', pos: [0, 2] }, { id: 'b', pos: [0.2, 3] }])), 'mesma tacada, mesmo resultado (o PC e o servidor batem)');
  // ---- Peças do Mundo Invertido ----
  const portalH = { floor: [{ r: [-2, 0, 2, 5], h: 0 }, { r: [8, 0, 12, 12], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [10, 50], portals: [{ a: [0, 4], b: [10, 1], r: 0.35, dir: 0 }] };
  const tp = simulate(portalH, [0, 1], 0, 0.5, 0);
  ok(tp.end[0] > 9 && tp.events.some((e) => e.k === 'portal') && tp.traj.some((p) => p[3] === 1), 'portal: entra num lado, sai no outro com a mesma direção', JSON.stringify(tp.end));
  const lavaH = { floor: [{ r: [-2, 0, 2, 10], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 50], lava: [[-2, 4, 2, 5]] };
  const burn = simulate(lavaH, [0, 1], 0, 0.6, 0);
  ok(burn.result === 'lava' && burn.end[1] === 1, 'lava: a bola queima e volta pra onde estava', JSON.stringify([burn.result, burn.end]));
  const boostH = { floor: [{ r: [-2, 0, 2, 30], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 50], boosts: [{ r: [-1, 2, 1, 3], dir: 0, speed: 5 }] };
  const plain = simulate({ ...boostH, boosts: [] }, [0, 1], 0, 0.25, 0), fastb = simulate(boostH, [0, 1], 0, 0.25, 0);
  ok(fastb.end[1] > plain.end[1] + 5, 'impulso: a placa joga a bola bem mais longe', `${plain.end[1].toFixed(1)} -> ${fastb.end[1].toFixed(1)} m`);
  const slH = { floor: [{ r: [-2, 0, 2, 10], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 50], sliders: [{ r: [-2, 4, 2, 4.6], axis: 'x', amp: 0.01, period: 3, phase: 0 }] };
  const blocked = simulate(slH, [0, 1], 0, 0.6, 0);
  ok(blocked.end[1] < 4, 'bloco: a bola bate no bloco e não passa', blocked.end[1].toFixed(2));
  const demonH = { floor: [{ r: [-2, 0, 2, 10], h: 0 }], walls: [], bumpers: [], spinners: [], cup: [0, 50], demons: [{ path: [[0, 4], [0, 4.01]], speed: 0.001 }] };
  const kicked = simulate(demonH, [0, 1], 0, 0.45, 0);
  ok(kicked.events.some((e) => e.k === 'demon') && kicked.end[1] < 2, 'demônio: a bola chega perto e ele joga ela de volta, com força', JSON.stringify([kicked.result, kicked.end]));
  const passBy = simulate(demonH, [1.5, 1], 0, 0.45, 0);
  ok(!passBy.events.some((e) => e.k === 'demon'), 'longe do demônio a bola passa');
  const walker = { path: [[0, 0], [2, 0]], speed: 1 };
  ok(Math.abs(demonAt(walker, 1000)[0] - 1) < 1e-9 && Math.abs(demonAt(walker, 3000)[0] - 1) < 1e-9 && demonAt(walker, 3000)[2] < 0, 'demônio anda até o fim do caminho e volta');
  const R = rng(42);
  let out = 0, outside = 0;
  for (let k = 0; k < 1000; k++) {
    const hole = ALL[k % ALL.length].h;
    const r = simulate(hole, hole.tee, R() * Math.PI * 2, 1, Math.floor(R() * 1e6));
    if (r.result === 'out') out++;
    if (heightAt(hole, r.end[0], r.end[1]) == null) outside++;
  }
  ok(out === 0 && outside === 0, '1000 tacadas fortes aleatórias: nenhuma atravessa parede', `out ${out}, fora ${outside}`);
  // The slowest shot timed again, best of 5: one GC pause or a busy shared CI machine (hosted Mac)
  // can stretch a single call 4x; what matters is what the shot itself costs.
  const once = worstMs;
  if (worstArgs) { worstMs = Infinity; for (let k = 0; k < 5; k++) { const t0 = performance.now(); simulate(...worstArgs); worstMs = Math.min(worstMs, performance.now() - t0); } }
  ok(worstMs < 20, 'tacada mais cara < 20 ms', worstMs.toFixed(1) + ' ms (primeira medida ' + once.toFixed(1) + ' ms)');
  ok(worstBytes < 12000, 'trajetória < 12 KB', worstBytes + ' B');
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
