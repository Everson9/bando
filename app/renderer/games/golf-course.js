// Minigolf course (plan .specs/planos/joguinhos.md): 9 cartoon holes as plain data, shared by the
// server (web/src/golf-sim.js simulates on it) and the app (three.js draws it). Units are metres,
// the ground is the x/z plane, y is up.
//   floor:    { r: [x0, z0, x1, z1], h }                      flat slab at height h
//             { r: [...], h0, h1, axis: 'x' | 'z' }            ramp: height h0 at the low edge of the axis, h1 at the high edge
//   walls:    [x0, z0, x1, z1]                                 wall segments (the ball bounces)
//   bumpers:  { c: [x, z], r }                                 round posts
//   spinners: { c: [x, z], len, w }                            windmill blade turning at w rad/s around c
// A point outside every floor piece is out of bounds (the ball goes back, one stroke of penalty).
// Later pieces win where they overlap, so a ramp placed after a floor slab replaces it there.

// Walls around a rectangle, with optional gaps: gaps = { n|s|e|w: [from, to] } along that side.
function box(x0, z0, x1, z1, gaps = {}) {
  const out = [];
  const side = (key, a, b, mk) => {
    const g = gaps[key];
    if (!g) return out.push(mk(a, b));
    if (g[0] > a) out.push(mk(a, g[0]));
    if (g[1] < b) out.push(mk(g[1], b));
  };
  side('s', x0, x1, (a, b) => [a, z0, b, z0]);
  side('n', x0, x1, (a, b) => [a, z1, b, z1]);
  side('w', z0, z1, (a, b) => [x0, a, x0, b]);
  side('e', z0, z1, (a, b) => [x1, a, x1, b]);
  return out;
}

export const COURSE = {
  name: 'Parque do Bando',
  holes: [
    { // 1: a straight lane to warm up
      name: 'Aquecimento', par: 2, tee: [0, 1], cup: [0, 11],
      floor: [{ r: [-1.2, 0, 1.2, 12], h: 0 }],
      walls: box(-1.2, 0, 1.2, 12), bumpers: [], spinners: [],
    },
    { // 2: dogleg left
      name: 'Curva', par: 3, tee: [0, 1], cup: [-7, 9],
      floor: [{ r: [-1.2, 0, 1.2, 10.2], h: 0 }, { r: [-8.2, 7.8, 1.2, 10.2], h: 0 }],
      walls: [[-1.2, 0, 1.2, 0], [1.2, 0, 1.2, 10.2], [-1.2, 0, -1.2, 7.8], [-8.2, 10.2, 1.2, 10.2], [-8.2, 7.8, -1.2, 7.8], [-8.2, 7.8, -8.2, 10.2], [0.4, 8.6, 1.2, 9.4]],
      bumpers: [], spinners: [],
    },
    { // 3: up a ramp to the plateau
      name: 'Subida', par: 3, tee: [0, 1], cup: [0, 12.5],
      floor: [{ r: [-1.4, 0, 1.4, 5], h: 0 }, { r: [-1.4, 5, 1.4, 9], h0: 0, h1: 0.6, axis: 'z' }, { r: [-1.4, 9, 1.4, 14], h: 0.6 }],
      walls: box(-1.4, 0, 1.4, 14), bumpers: [{ c: [0, 10.5], r: 0.25 }], spinners: [],
    },
    { // 4: the windmill guards the gap
      name: 'Moinho', par: 3, tee: [0, 1], cup: [0, 12],
      floor: [{ r: [-1.6, 0, 1.6, 13.5], h: 0 }],
      walls: [...box(-1.6, 0, 1.6, 13.5), [-1.6, 7, -0.45, 7], [0.45, 7, 1.6, 7]],
      bumpers: [], spinners: [{ c: [0, 9.0], len: 1.0, w: 1.6 }],
    },
    { // 5: pinball posts
      name: 'Fliperama', par: 3, tee: [0, 1], cup: [0.8, 12],
      floor: [{ r: [-2.2, 0, 2.2, 13.5], h: 0 }],
      walls: box(-2.2, 0, 2.2, 13.5),
      bumpers: [{ c: [0, 5], r: 0.35 }, { c: [-1.2, 7], r: 0.3 }, { c: [1.2, 7], r: 0.3 }, { c: [0, 9], r: 0.35 }, { c: [-0.9, 10.8], r: 0.25 }, { c: [1.5, 10.6], r: 0.25 }],
      spinners: [],
    },
    { // 6: zigzag with angled walls
      name: 'Zigue-zague', par: 3, tee: [-1.4, 1], cup: [1.3, 13],
      floor: [{ r: [-2.2, 0, 2.2, 14.5], h: 0 }],
      walls: [...box(-2.2, 0, 2.2, 14.5), [-2.2, 4.5, 0.8, 5.6], [2.2, 8.3, -0.8, 9.4], [1.7, 11.2, 2.2, 11.9]],
      bumpers: [], spinners: [],
    },
    { // 7: down into the valley and up again
      name: 'Vale', par: 3, tee: [0, 1], cup: [0, 15],
      floor: [{ r: [-1.4, 0, 1.4, 3], h: 0.5 }, { r: [-1.4, 3, 1.4, 6.5], h0: 0, h1: 0.5, axis: 'z', down: true }, { r: [-1.4, 6.5, 1.4, 9], h: 0 },
        { r: [-1.4, 9, 1.4, 12.5], h0: 0, h1: 0.5, axis: 'z' }, { r: [-1.4, 12.5, 1.4, 16.5], h: 0.5 }],
      walls: box(-1.4, 0, 1.4, 16.5), bumpers: [{ c: [-0.6, 7.7], r: 0.2 }, { c: [0.6, 7.9], r: 0.2 }], spinners: [],
    },
    { // 8: two windmills and a straight tunnel
      name: 'Dois moinhos', par: 4, tee: [0, 1], cup: [0, 17],
      floor: [{ r: [-1.8, 0, 1.8, 18.5], h: 0 }],
      walls: [...box(-1.8, 0, 1.8, 18.5), [-1.8, 4, -0.5, 4], [0.5, 4, 1.8, 4], [-1.8, 12, -0.5, 12], [0.5, 12, 1.8, 12], [-0.7, 13, -0.7, 15.5], [0.7, 13, 0.7, 15.5]],
      bumpers: [], spinners: [{ c: [0, 6.0], len: 1.1, w: 1.3 }, { c: [0, 10.0], len: 1.1, w: -1.9 }],
      tunnels: [{ r: [-0.7, 13, 0.7, 15.5] }],
    },
    { // 9: the plateau with posts around the cup
      name: 'Final', par: 4, tee: [-2.2, 1], cup: [2, 15],
      floor: [{ r: [-3, 0, 3, 8], h: 0 }, { r: [-3, 8, 3, 11], h0: 0, h1: 0.7, axis: 'z' }, { r: [-3, 11, 3, 17.5], h: 0.7 }],
      walls: [...box(-3, 0, 3, 17.5), [-3, 4, 0.8, 4], [-0.8, 6.5, 3, 6.5], [1, 12.5, 1, 17.5]],
      bumpers: [{ c: [2.0, 13.4], r: 0.2 }, { c: [2.0, 16.6], r: 0.2 }, { c: [-2, 13.2], r: 0.35 }],
      spinners: [{ c: [-1.0, 15.3], len: 0.9, w: 1.1 }],
    },
  ],
};

// Surface height at (x, z), or null when out of bounds.
export function heightAt(hole, x, z) {
  let h = null;
  for (const f of hole.floor) {
    const [x0, z0, x1, z1] = f.r;
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    if (f.h != null) h = f.h;
    else {
      const t = f.axis === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
      // down: the ramp falls along the axis (h1 at the low edge, h0 at the high edge).
      h = f.down ? f.h1 + (f.h0 - f.h1) * t : f.h0 + (f.h1 - f.h0) * t;
    }
  }
  // The cup sits in a shallow funnel (4.5 cm deep, 45 cm wide): a slow ball near it rolls in.
  if (h != null && hole.cup) {
    const d = Math.hypot(x - hole.cup[0], z - hole.cup[1]);
    if (d < BOWL_R) h -= BOWL_D * (1 - d / BOWL_R) ** 2;
  }
  return h;
}
export const BOWL_R = 0.45, BOWL_D = 0.045;
// Spinner blade angle at a server time (ms): the same clock on every PC and on the server.
export const spinnerAngle = (s, ms) => (s.w * (ms % 600000)) / 1000;
// MAX_SPEED with ROLL 1.1 m/s2 in golf-sim.js: a full stroke rolls ~19 m on the flat (the holes are 12-18 m).
export const BALL_R = 0.07, CUP_R = 0.16, MAX_SPEED = 6.5, MAX_STROKES = 6;
// Every course the tables can play; a new match goes to the next one (owner, 08/10). One for now.
// "Mundo Invertido" (owner, 09/10: "um mapa com uns bagulhos mais divertidos"; same day: "verde junto
// com o invertido não faz sentido... vários portais pra ficar entrando/saindo do mundo"). Two worlds
// that never share the screen: the normal green near x = 0 and the burning world from x = FIRE_X on
// (60 m away, drawn one at a time). Every hole starts on the green and goes back and forth through portals.
//   portals: { a: [x, z], b: [x, z], r, dir }   in at a (centre within r), out at b heading dir (rad, 0 = +z)
//   lava:    [x0, z0, x1, z1]                    rectangles; the ball's centre in one = lava
//   boosts:  { r: [x0, z0, x1, z1], dir, speed } pushes the ball along dir up to speed (m/s)
//   sliders: { r: [x0, z0, x1, z1], axis, amp, period, phase }  a block sliding back and forth
//   floor theme 'fire': the burning ground (only past FIRE_X)
//   demons:  { path: [[x, z], ...], speed }       a demon walking the path back and forth (owner, 09/10: "um
//            demônio que jogue a bola de volta se chegar perto"): touching it throws the ball away hard
export const FIRE_X = 40;
export const worldOf = (x) => (x >= FIRE_X ? 'fire' : 'green');
const F = 'fire', W = 60; // W: where the burning world starts
const PR = 0.5; // portal mouth radius
export const COURSE2 = {
  name: 'Mundo Invertido',
  holes: [
    { // 1: the lane ends in a portal; the cup is on the other side
      name: 'Portal', par: 3, tee: [0, 1], cup: [W, 10.5],
      floor: [{ r: [-1.2, 0, 1.2, 9], h: 0 }, { r: [W - 1.2, 0, W + 1.2, 12], h: 0, theme: F }],
      walls: [...box(-1.2, 0, 1.2, 9), ...box(W - 1.2, 0, W + 1.2, 12)],
      bumpers: [], spinners: [],
      portals: [{ a: [0, 8.2], b: [W, 1], r: PR, dir: 0 }],
      lava: [[W - 1.2, 4.5, W - 0.5, 6.5], [W + 0.5, 7, W + 1.2, 9]],
      demons: [{ path: [[W - 0.6, 3.2], [W + 0.6, 3.2]], speed: 0.7 }],
    },
    { // 2: into the fire, over the lava river, and back to the green for the cup
      name: 'Ida e Volta', par: 4, tee: [0, 1], cup: [10, 7.6],
      floor: [{ r: [-1.2, 0, 1.2, 8], h: 0 }, { r: [W - 1.6, 0, W + 1.6, 10], h: 0, theme: F }, { r: [8.8, 0, 11.2, 9], h: 0 }],
      walls: [...box(-1.2, 0, 1.2, 8), ...box(W - 1.6, 0, W + 1.6, 10), ...box(8.8, 0, 11.2, 9)],
      bumpers: [{ c: [-0.45, 4.2], r: 0.2 }], spinners: [],
      portals: [{ a: [0, 7.2], b: [W, 1], r: PR, dir: 0 }, { a: [W, 9.2], b: [10, 1], r: PR, dir: 0 }],
      lava: [[W - 1.6, 4.4, W - 0.45, 5.6], [W + 0.45, 4.4, W + 1.6, 5.6]],
      demons: [{ path: [[W - 1, 7.4], [W + 1, 7.4]], speed: 0.9 }],
    },
    { // 3: the boost pad throws you up the ramp into the portal on the plateau
      name: 'Impulso', par: 3, tee: [0, 1], cup: [W, 10.5],
      floor: [{ r: [-1.4, 0, 1.4, 6], h: 0 }, { r: [-1.4, 6, 1.4, 9], h0: 0, h1: 0.9, axis: 'z' }, { r: [-1.4, 9, 1.4, 12], h: 0.9 },
        { r: [W - 1.4, 0, W + 1.4, 12], h: 0, theme: F }],
      walls: [...box(-1.4, 0, 1.4, 12), ...box(W - 1.4, 0, W + 1.4, 12)],
      bumpers: [{ c: [W - 0.7, 7.4], r: 0.2 }], spinners: [],
      boosts: [{ r: [-0.6, 2.4, 0.6, 4.4], dir: 0, speed: 5.5 }],
      portals: [{ a: [0, 10.8], b: [W, 1], r: PR, dir: 0 }],
      lava: [[W + 0.6, 5.2, W + 1.4, 6.4], [W - 1.4, 9, W - 0.8, 10]],
      demons: [{ path: [[W - 0.8, 3], [W + 0.8, 3], [W + 0.4, 8.6], [W - 0.4, 8.6]], speed: 0.8 }],
    },
    { // 4: a sliding block on the green, two in the fire, back to the green
      name: 'Blocos', par: 4, tee: [0, 1], cup: [10, 6],
      floor: [{ r: [-1.6, 0, 1.6, 9], h: 0 }, { r: [W - 1.8, 0, W + 1.8, 12], h: 0, theme: F }, { r: [8.8, 0, 11.2, 7.5], h: 0 }],
      walls: [...box(-1.6, 0, 1.6, 9), ...box(W - 1.8, 0, W + 1.8, 12), ...box(8.8, 0, 11.2, 7.5)],
      bumpers: [], spinners: [],
      sliders: [{ r: [-0.4, 4.4, 0.4, 5], axis: 'x', amp: 0.7, period: 2.6, phase: 0 },
        { r: [W - 0.4, 4, W + 0.4, 4.6], axis: 'x', amp: 0.9, period: 3, phase: 0.8 }, { r: [W - 0.4, 7.6, W + 0.4, 8.2], axis: 'x', amp: 0.9, period: 2.2, phase: 2.2 }],
      portals: [{ a: [0, 8.2], b: [W, 1], r: PR, dir: 0 }, { a: [W, 11.2], b: [10, 1], r: PR, dir: 0 }],
      lava: [[W - 1.8, 5.8, W - 1.2, 6.8], [W + 1.2, 5.8, W + 1.8, 6.8]],
    },
    { // 5: two portals — left is short but full of lava, right is long and safe; a trap sends you back to the start
      name: 'Dois Portais', par: 4, tee: [0, 1], cup: [W + 4, 9],
      floor: [{ r: [-2.5, 0, 2.5, 6], h: 0 }, { r: [W, 0, W + 8, 11], h: 0, theme: F }],
      walls: [...box(-2.5, 0, 2.5, 6), ...box(W, 0, W + 8, 11), [W + 4, 0, W + 4, 6.5]],
      bumpers: [{ c: [W + 6, 7.4], r: 0.25 }], spinners: [],
      portals: [{ a: [-1.5, 5], b: [W + 1, 1], r: 0.4, dir: 0 }, { a: [1.5, 5], b: [W + 7, 1], r: 0.4, dir: 0 }, { a: [W + 0.7, 10.3], b: [0, 1.6], r: 0.4, dir: 0 }],
      lava: [[W, 3, W + 1.6, 4.2], [W + 2.4, 4.8, W + 4, 6], [W + 2.2, 7.6, W + 3.4, 8.4]],
      demons: [{ path: [[W + 5, 3.4], [W + 7.2, 3.4]], speed: 0.8 }, { path: [[W + 5.4, 10.3], [W + 2, 10.3]], speed: 0.6 }],
    },
    { // 6: three crossings: green, fire (windmill), green (posts), fire (sliding block and the cup)
      name: 'Inferno', par: 5, tee: [0, 1], cup: [W + 10, 8.8],
      floor: [{ r: [-1.2, 0, 1.2, 8], h: 0 }, { r: [W - 2, 0, W + 2, 9], h: 0, theme: F }, { r: [8.6, 0, 11.4, 9], h: 0 }, { r: [W + 8, 0, W + 12, 10.5], h: 0, theme: F }],
      walls: [...box(-1.2, 0, 1.2, 8), ...box(W - 2, 0, W + 2, 9), ...box(8.6, 0, 11.4, 9), ...box(W + 8, 0, W + 12, 10.5)],
      bumpers: [{ c: [9.6, 4.4], r: 0.22 }, { c: [10.6, 6.2], r: 0.22 }], spinners: [{ c: [W, 4.4], len: 1.0, w: 1.4 }],
      boosts: [{ r: [-0.5, 2.2, 0.5, 3.6], dir: 0, speed: 4.5 }],
      portals: [{ a: [0, 7.2], b: [W, 1], r: PR, dir: 0 }, { a: [W, 8.2], b: [10, 1], r: PR, dir: 0 }, { a: [10, 8.2], b: [W + 10, 1], r: PR, dir: 0 }],
      sliders: [{ r: [W + 9.6, 5.2, W + 10.4, 5.8], axis: 'x', amp: 1.1, period: 2.6, phase: 0.5 }],
      lava: [[W - 2, 2, W - 1.4, 3], [W + 1.4, 2, W + 2, 3], [W + 8, 7.6, W + 8.8, 8.6], [W + 11.2, 7.6, W + 12, 8.6]],
      demons: [{ path: [[W + 8.7, 3], [W + 11.3, 3]], speed: 1 }],
    },
  ],
};
// A demon's spot at a server time, walking its path to the end and back: [x, z, velX, velZ].
export const DEMON_R = 0.3;
export function demonAt(d, ms) {
  const segs = [];
  for (let i = 0; i + 1 < d.path.length; i++) segs.push([d.path[i], d.path[i + 1]]);
  for (let i = d.path.length - 1; i > 0; i--) segs.push([d.path[i], d.path[i - 1]]);
  const lens = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])), total = lens.reduce((x, y) => x + y, 0);
  let s = ((d.speed * ms) / 1000) % total;
  for (let i = 0; i < segs.length; i++) {
    if (s <= lens[i] || i === segs.length - 1) {
      const [a, b] = segs[i], u = lens[i] ? Math.min(1, s / lens[i]) : 0, ux = (b[0] - a[0]) / (lens[i] || 1), uz = (b[1] - a[1]) / (lens[i] || 1);
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, ux * d.speed, uz * d.speed];
    }
    s -= lens[i];
  }
  return [d.path[0][0], d.path[0][1], 0, 0];
}
// Which part of the hole a point is in: floor pieces that touch make one area (the lanes the portals
// join are separate areas). -1 = off the course.
export function areaOf(hole, x, z) {
  const fl = hole.floor, n = fl.length, root = [...Array(n).keys()];
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const touch = (a, b) => a.r[0] <= b.r[2] + 1e-6 && b.r[0] <= a.r[2] + 1e-6 && a.r[1] <= b.r[3] + 1e-6 && b.r[1] <= a.r[3] + 1e-6;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (touch(fl[i], fl[j])) root[find(i)] = find(j);
  for (let i = n - 1; i >= 0; i--) { const r = fl[i].r; if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return find(i); }
  return -1;
}
// Sliding block position and velocity at a server time: [offsetX, offsetZ, velX, velZ].
export function sliderOffset(sl, ms) {
  const w = (2 * Math.PI) / sl.period, t = ms / 1000;
  const o = sl.amp * Math.sin(w * t + (sl.phase || 0)), v = sl.amp * w * Math.cos(w * t + (sl.phase || 0));
  return sl.axis === 'x' ? [o, 0, v, 0] : [0, o, 0, v];
}
export const COURSES = [COURSE, COURSE2];
// Where player i's ball starts on a hole: side by side around the tee (the balls collide now, so they
// can't share one spot), skipping spots off the green.
export function teeSpot(hole, i) {
  const offs = [0, -0.3, 0.3, -0.6, 0.6], [tx, tz] = hole.tee;
  for (let k = i; k < i + offs.length; k++) {
    const x = tx + offs[k % offs.length];
    if (heightAt(hole, x, tz) != null && !(hole.lava || []).some((r) => x >= r[0] && x <= r[2] && tz >= r[1] && tz <= r[3])) return [x, tz];
  }
  return [tx, tz];
}
// Points for a hole: in the cup with fewer strokes = more (hole-in-one = 6); not in after the limit = 0.
export const holePoints = (strokes, holed) => (holed ? Math.max(1, MAX_STROKES + 1 - strokes) : 0);
