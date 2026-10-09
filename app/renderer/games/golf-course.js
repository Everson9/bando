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
export const COURSES = [COURSE];
// Points for a hole: in the cup with fewer strokes = more (hole-in-one = 6); not in after the limit = 0.
export const holePoints = (strokes, holed) => (holed ? Math.max(1, MAX_STROKES + 1 - strokes) : 0);
