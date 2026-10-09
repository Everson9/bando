// Minigolf physics (plan .specs/planos/joguinhos.md), shared: the server (GolfSim Durable Object)
// has the final word, and the shooter's PC runs the same code the moment the mouse is let go so the
// ball leaves at once (owner, 08/10: the wait for the server spoiled the windmill timing). If the two
// ever differ, the server's trajectory replaces the local one.
// The ball rolls on the course surface (2.5D: x/z motion, y from heightAt): gravity along the slope
// (the cup sits in a small funnel), rolling friction, bounces off walls, posts and the turning windmill
// blades, and a fast ball over the cup hits the rim and spins out. Fixed step 1/120 s, 15 s at most.
import { heightAt, spinnerAngle, BALL_R, CUP_R, MAX_SPEED } from './golf-course.js';

const DT = 1 / 120, MAX_STEPS = 120 * 15, SAMPLE = 4; // 30 Hz samples
const G = 9.8, ROLL = 1.1, WALL_E = 0.7, POST_E = 0.85;
// The ball drops once its edge hangs over the cup (centre within CUP_R + 3 cm), when slower than
// this; off-centre it must be slower (it only clips the cup). Owner, 09/10: slow balls rolled over.
const CATCH_R = CUP_R + 0.03;
const catchSpeed = (off) => 2.8 * (1 - 0.43 * Math.min(1, off / CATCH_R));

// Pushes the ball out of a segment and reflects its velocity (moving segment: relative velocity).
function hitSegment(b, ax, az, bx, bz, e, svx = 0, svz = 0) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
  let t = ((b.x - ax) * dx + (b.z - az) * dz) / L2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + dx * t, pz = az + dz * t;
  let nx = b.x - px, nz = b.z - pz;
  const d = Math.sqrt(nx * nx + nz * nz);
  if (d >= BALL_R || d === 0) return 0;
  nx /= d; nz /= d;
  b.x = px + nx * BALL_R; b.z = pz + nz * BALL_R;
  const rvx = b.vx - svx, rvz = b.vz - svz, vn = rvx * nx + rvz * nz;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vz -= (1 + e) * vn * nz; return -vn; }
  return 1e-6; // touching, no impact
}
function hitPost(b, cx, cz, r) {
  let nx = b.x - cx, nz = b.z - cz;
  const d = Math.sqrt(nx * nx + nz * nz), min = r + BALL_R;
  if (d >= min || d === 0) return 0;
  nx /= d; nz /= d;
  b.x = cx + nx * min; b.z = cz + nz * min;
  const vn = b.vx * nx + b.vz * nz;
  if (vn < 0) { b.vx -= (1 + POST_E) * vn * nx; b.vz -= (1 + POST_E) * vn * nz; return -vn; }
  return 1e-6;
}
// Surface slope by central differences (the course is continuous where the ball can roll).
function slope(hole, x, z) {
  const e = 0.02;
  const hx0 = heightAt(hole, x - e, z), hx1 = heightAt(hole, x + e, z), hz0 = heightAt(hole, x, z - e), hz1 = heightAt(hole, x, z + e);
  return [hx0 == null || hx1 == null ? 0 : (hx1 - hx0) / (2 * e), hz0 == null || hz1 == null ? 0 : (hz1 - hz0) / (2 * e)];
}

// One stroke. from = [x, z]; angle in radians (0 = +z, growing towards +x); power 0..1;
// startMs = server time the stroke starts (windmill phase). Returns the trajectory as 30 Hz
// [x, y, z] in millimetres, sound cues, where the ball ended, and cup / out / stop.
export function simulate(hole, from, angle, power, startMs) {
  const sp = Math.max(0.05, Math.min(1, +power || 0)) * MAX_SPEED; // distance grows with power squared: soft strokes are short
  const b = { x: from[0], z: from[1], vx: Math.sin(angle) * sp, vz: Math.cos(angle) * sp };
  const traj = [], hits = [], events = [];
  // Sound cues for the app: { f: trajectory frame, k: wall | post | spin | rim | cup, v: impact m/s }.
  const last = {};
  const hit = (k, v, step) => {
    if (!v) return;
    hits.push(step);
    if (v > 0.25 && !(last[k] > step - 8)) { last[k] = step; events.push({ f: traj.length, k, v: Math.round(v * 100) / 100 }); }
  };
  const mm = (v) => Math.round(v * 1000);
  const push = () => traj.push([mm(b.x), mm((heightAt(hole, b.x, b.z) ?? 0) + BALL_R), mm(b.z)]);
  push();
  let result = 'stop', still = 0, step = 0, overCup = false;
  for (; step < MAX_STEPS; step++) {
    const [gx, gz] = slope(hole, b.x, b.z);
    b.vx -= G * gx * DT; b.vz -= G * gz * DT;
    const v = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
    if (v > 0) { const nv = Math.max(0, v - ROLL * DT); b.vx *= nv / v; b.vz *= nv / v; }
    // Sub-steps so a fast ball never jumps through a thin wall (max 2 cm per sub-step).
    const n = Math.max(1, Math.ceil((v * DT) / 0.02));
    for (let i = 0; i < n; i++) {
      b.x += (b.vx * DT) / n; b.z += (b.vz * DT) / n;
      for (const w of hole.walls) hit('wall', hitSegment(b, w[0], w[1], w[2], w[3], WALL_E), step);
      for (const p of hole.bumpers) hit('post', hitPost(b, p.c[0], p.c[1], p.r), step);
      const ms = startMs + (step * DT + (i / n) * DT) * 1000;
      for (const s of hole.spinners) {
        const a = spinnerAngle(s, ms), ca = Math.cos(a) * s.len, sa = Math.sin(a) * s.len;
        // Blade velocity at the contact point ~ w x r (perpendicular to the blade).
        const rx = b.x - s.c[0], rz = b.z - s.c[1];
        hit('spin', hitSegment(b, s.c[0] - ca, s.c[1] - sa, s.c[0] + ca, s.c[1] + sa, WALL_E, -s.w * rz, s.w * rx), step);
      }
    }
    if (heightAt(hole, b.x, b.z) == null) { result = 'out'; break; }
    const cx = b.x - hole.cup[0], cz = b.z - hole.cup[1], off = Math.sqrt(cx * cx + cz * cz), speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
    if (off < CATCH_R) {
      if (speed < catchSpeed(off)) { result = 'cup'; break; }
      // Too fast: it clips the rim once per pass, loses a third of its speed and is turned aside
      // (more the further from the centre it crossed).
      if (!overCup) {
        overCup = true;
        const side = Math.sign(cx * b.vz - cz * b.vx) || 1, turn = side * 0.15 + side * 0.55 * (off / CATCH_R);
        const c = Math.cos(turn), s = Math.sin(turn);
        [b.vx, b.vz] = [(b.vx * c - b.vz * s) * 0.66, (b.vx * s + b.vz * c) * 0.66];
        hit('rim', speed, step);
      }
    } else overCup = false;
    // Stopped: slow, and the slope can't get it going again.
    const [sx, sz] = slope(hole, b.x, b.z);
    if (speed < 0.04 && Math.sqrt(sx * sx + sz * sz) * G < ROLL) { if (++still > 6) break; } else still = 0;
    if (step % SAMPLE === 0) push();
  }
  push();
  if (result === 'cup') {
    // The drop: a quick spiral from where it went in to the centre, sinking below the green.
    const sx = b.x, sz = b.z, top = heightAt(hole, hole.cup[0], hole.cup[1]) ?? 0, a0 = Math.atan2(sz - hole.cup[1], sx - hole.cup[0]);
    const r0 = Math.hypot(sx - hole.cup[0], sz - hole.cup[1]);
    events.push({ f: traj.length, k: 'cup', v: 1 });
    for (let k = 1; k <= 9; k++) {
      const t = k / 9, a = a0 + t * 2.4, r = r0 * (1 - t);
      traj.push([mm(hole.cup[0] + Math.cos(a) * r), mm(top + BALL_R - t * t * (BALL_R * 2.6)), mm(hole.cup[1] + Math.sin(a) * r)]);
    }
    b.x = hole.cup[0]; b.z = hole.cup[1];
  }
  return { traj, events, end: [b.x, b.z], result, hits: hits.length, steps: step };
}
