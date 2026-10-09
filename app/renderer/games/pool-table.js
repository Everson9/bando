// Pool table (plan .specs/planos/sinuca.md): the playing surface, rails, pocket jaws and the starting
// layouts of the three modes. Shared by the server (rules + physics) and the app (drawing).
// Units: metres. Origin at the centre of the cloth; x along the length (head at -x, foot at +x), z across.
export const L = 2.54, W = 1.27, R = 0.028575, POCKET_CORNER = 0.06, POCKET_SIDE = 0.064;
const CM = 0.075, MW = 0.062; // corner mouth offset along each rail; half the side pocket's mouth
// Pocket centres sit a little outside the cloth; a ball whose centre gets within the radius drops.
export const POCKETS = [
  { c: [-L / 2 - 0.015, -W / 2 - 0.015], r: POCKET_CORNER }, { c: [L / 2 + 0.015, -W / 2 - 0.015], r: POCKET_CORNER },
  { c: [-L / 2 - 0.015, W / 2 + 0.015], r: POCKET_CORNER }, { c: [L / 2 + 0.015, W / 2 + 0.015], r: POCKET_CORNER },
  { c: [0, -W / 2 - 0.03], r: POCKET_SIDE }, { c: [0, W / 2 + 0.03], r: POCKET_SIDE },
];
// Cushion noses (the line the ball's edge touches) and the angled jaws leading into each pocket.
const hx = L / 2, hz = W / 2, J = 0.045;
export const CUSHIONS = [
  // long rails (z = ±hz), split by the side pockets
  [-hx + CM, -hz, -MW, -hz], [MW, -hz, hx - CM, -hz], [-hx + CM, hz, -MW, hz], [MW, hz, hx - CM, hz],
  // short rails (x = ±hx)
  [-hx, -hz + CM, -hx, hz - CM], [hx, -hz + CM, hx, hz - CM],
  // corner jaws (45°)
  [-hx + CM, -hz, -hx + CM - J, -hz - J], [-hx, -hz + CM, -hx - J, -hz + CM - J],
  [hx - CM, -hz, hx - CM + J, -hz - J], [hx, -hz + CM, hx + J, -hz + CM - J],
  [-hx + CM, hz, -hx + CM - J, hz + J], [-hx, hz - CM, -hx - J, hz - CM + J],
  [hx - CM, hz, hx - CM + J, hz + J], [hx, hz - CM, hx + J, hz - CM + J],
  // side jaws (steeper)
  [-MW, -hz, -MW + 0.012, -hz - J], [MW, -hz, MW - 0.012, -hz - J], [-MW, hz, -MW + 0.012, hz + J], [MW, hz, MW - 0.012, hz + J],
];
export const HEAD = [-L / 4, 0], FOOT = [L / 4, 0];
// Positions are kept in 0.1 mm steps everywhere (server state and the PC's prediction start equal).
export const q = (v) => Math.round(v * 10000) / 10000;

// Triangle rack with the apex on the foot spot, rows towards +x; order = ball ids row by row.
function rack(order, rows) {
  const d = 2 * R + 0.0001, out = {};
  let k = 0;
  for (let row = 0; row < rows.length; row++) {
    const n = rows[row];
    for (let i = 0; i < n; i++) {
      const id = order[k++];
      if (id == null) continue;
      out[id] = [q(FOOT[0] + row * d * Math.sqrt(3) / 2), q((i - (n - 1) / 2) * d)];
    }
  }
  return out;
}
// Bola 8: apex 1, 8 in the middle of the third row, back corners one solid (2) and one stripe (9).
export const rackEight = () => ({ 0: [q(HEAD[0]), 0], ...rack([1, 10, 3, 4, 8, 11, 12, 5, 13, 6, 9, 7, 14, 15, 2], [1, 2, 3, 4, 5]) });
// Sinuquinha: balls 1-7, rows 1-2-3, the 7 behind the middle of the last row.
export function rackRotation() {
  const b = rack([1, 2, 3, 4, 5, 6], [1, 2, 3]);
  b[7] = [q(FOOT[0] + 3 * (2 * R + 0.0001) * Math.sqrt(3) / 2), 0];
  return { 0: [q(HEAD[0]), 0], ...b };
}
// Mata-mata: one ball per player (ids 21..25), each on its own start spot.
export const KILLER_SPOTS = [[-L / 4, 0], [L / 4, 0], [0, -W / 4], [0, W / 4], [0, 0]];
export const rackKiller = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [21 + i, KILLER_SPOTS[i].map(q)]));

// A spot is free if it's on the cloth (a radius from the cushions), not over a pocket, and clear of
// every other ball by 1 mm.
export function spotFree(pos, balls, ignore = null) {
  const [x, z] = pos;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > hx - R || Math.abs(z) > hz - R) return false;
  for (const p of POCKETS) if (Math.hypot(x - p.c[0], z - p.c[1]) < p.r + R) return false;
  for (const [id, b] of Object.entries(balls)) if (b && String(id) !== String(ignore) && Math.hypot(x - b[0], z - b[1]) < 2 * R + 0.001) return false;
  return true;
}
// Respot (plan, Codex r2): the spot; else back along x towards the head in steps of a diameter + 2 mm;
// off the cloth, the same again 1, 2... diameters to +z, then -z. First free one wins.
export function respot(want, balls, ignore = null) {
  const step = 2 * R + 0.002;
  for (let lane = 0; lane < 20; lane++) {
    const dz = lane === 0 ? 0 : (lane % 2 ? 1 : -1) * Math.ceil(lane / 2) * step;
    for (let k = 0; k < 60; k++) {
      const p = [q(want[0] - k * step), q(want[1] + dz)];
      if (Math.abs(p[0]) > hx - R) break;
      if (spotFree(p, balls, ignore)) return p;
    }
  }
  return null;
}
