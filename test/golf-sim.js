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
  const { COURSE, heightAt } = await import(pathToFileURL(path.join(root, 'app/renderer/games/golf-course.js')).href);
  const { simulate } = await import(pathToFileURL(path.join(root, 'web/src/golf-sim.js')).href);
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
