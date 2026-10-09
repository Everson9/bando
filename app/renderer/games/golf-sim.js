// Minigolf physics (plan .specs/planos/joguinhos.md), shared: the server (GolfSim Durable Object)
// has the final word, and the shooter's PC runs the same code the moment the mouse is let go so the
// ball leaves at once (owner, 08/10: the wait for the server spoiled the windmill timing). If the two
// ever differ, the server's trajectory replaces the local one.
// The ball rolls on the course surface (2.5D: x/z motion, y from heightAt): gravity along the slope
// (the cup sits in a small funnel), rolling friction, bounces off walls, posts and the turning windmill
// blades, and a fast ball over the cup hits the rim and spins out. Fixed step 1/120 s, 15 s at most.
// 09/10 (owner): the other players' balls stay on the green and get knocked around (ball-ball hits),
// and the "Mundo Invertido" course adds portals, lava, boost pads and sliding blocks.
import { heightAt, spinnerAngle, sliderOffset, demonAt, DEMON_R, BALL_R, CUP_R, MAX_SPEED } from './golf-course.js';

const DT = 1 / 120, MAX_STEPS = 120 * 15, SAMPLE = 4; // 30 Hz samples
const G = 9.8, ROLL = 1.1, WALL_E = 0.7, POST_E = 0.85, BALL_E = 0.9;
const DEMON_KICK = 4; // m/s: a demon throws the ball away at least this fast
// The ball drops once its edge hangs over the cup (centre within CUP_R + 3 cm), when slower than
// this; off-centre it must be slower (it only clips the cup). Owner, 09/10: slow balls rolled over.
const CATCH_R = CUP_R + 0.03;
const catchSpeed = (off) => 2.8 * (1 - 0.43 * Math.min(1, off / CATCH_R));

// Pushes the ball out of a segment and reflects its velocity (moving segment: relative velocity).
// Returns the impact speed (0 = no contact).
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
// Two balls (equal mass): separate them and exchange the normal part of the velocity.
function hitBall(a, b) {
  let nx = b.x - a.x, nz = b.z - a.z;
  const d = Math.sqrt(nx * nx + nz * nz), min = 2 * BALL_R;
  if (d >= min) return 0;
  if (d === 0) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
  const push = (min - d) / 2;
  a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vn >= 0) return 1e-6;
  const j = (-(1 + BALL_E) * vn) / 2;
  a.vx -= j * nx; a.vz -= j * nz; b.vx += j * nx; b.vz += j * nz;
  return -vn;
}
// Surface slope by central differences (the course is continuous where the ball can roll).
function slope(hole, x, z) {
  const e = 0.02;
  const hx0 = heightAt(hole, x - e, z), hx1 = heightAt(hole, x + e, z), hz0 = heightAt(hole, x, z - e), hz1 = heightAt(hole, x, z + e);
  return [hx0 == null || hx1 == null ? 0 : (hx1 - hx0) / (2 * e), hz0 == null || hz1 == null ? 0 : (hz1 - hz0) / (2 * e)];
}
const inRect = (r, x, z) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

// One stroke. from = [x, z]; angle in radians (0 = +z, growing towards +x); power 0..1;
// startMs = server time the stroke starts (windmill and sliding-block phase); others = the other
// players' balls on this hole [{ id, pos: [x, z] }], which get knocked around.
// Returns the shooter's trajectory as 30 Hz [x, y, z] in millimetres, sound cues, where it ended and
// cup / out / lava / stop; plus, for every other ball that moved, the same (others[id]).
export function simulate(hole, from, angle, power, startMs, others = []) {
  const sp = Math.max(0.05, Math.min(1, +power || 0)) * MAX_SPEED; // distance grows with power squared: soft strokes are short
  const mk = (id, pos, vx, vz) => ({ id, x: pos[0], z: pos[1], vx, vz, start: [pos[0], pos[1]], traj: [], result: 'stop', live: true, overCup: false, moved: false, portalAt: -1 });
  const balls = [mk(null, from, Math.sin(angle) * sp, Math.cos(angle) * sp)];
  for (const o of others) if (o && Array.isArray(o.pos)) balls.push(mk(o.id, o.pos, 0, 0));
  const me = balls[0];
  me.moved = true;
  const events = [], hits = [];
  // Sound cues for the app: { f: trajectory frame, k: wall | post | spin | ball | rim | cup | portal | lava | boost | demon, v }.
  const last = {};
  const cue = (k, v, step, frame) => {
    if (!v) return;
    hits.push(step);
    if (v > 0.25 && !(last[k] > step - 8)) { last[k] = step; events.push({ f: frame, k, v: Math.round(v * 100) / 100 }); }
  };
  const mm = (v) => Math.round(v * 1000);
  const sample = () => { for (const b of balls) if (b.live) b.traj.push([mm(b.x), mm((heightAt(hole, b.x, b.z) ?? 0) + BALL_R), mm(b.z)]); };
  sample();
  let still = 0, step = 0;
  const portals = hole.portals || [], lava = hole.lava || [], boosts = hole.boosts || [], sliders = hole.sliders || [], demons = hole.demons || [];
  for (; step < MAX_STEPS; step++) {
    const frame = me.traj.length;
    let vmax = 0;
    for (const b of balls) {
      if (!b.live) continue;
      const [gx, gz] = slope(hole, b.x, b.z);
      b.vx -= G * gx * DT; b.vz -= G * gz * DT;
      const v = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      if (v > 0) { const nv = Math.max(0, v - ROLL * DT); b.vx *= nv / v; b.vz *= nv / v; }
      vmax = Math.max(vmax, Math.sqrt(b.vx * b.vx + b.vz * b.vz));
    }
    // Sub-steps so a fast ball never jumps through a thin wall or another ball (max 2 cm per sub-step).
    const n = Math.max(1, Math.ceil((vmax * DT) / 0.02));
    for (let i = 0; i < n; i++) {
      const ms = startMs + (step * DT + (i / n) * DT) * 1000;
      for (const b of balls) {
        if (!b.live) continue;
        b.x += (b.vx * DT) / n; b.z += (b.vz * DT) / n;
        const k = b === me ? (x) => x : (x) => x; // every ball makes the same sounds
        for (const w of hole.walls) cue('wall', k(hitSegment(b, w[0], w[1], w[2], w[3], WALL_E)), step, frame);
        for (const p of hole.bumpers) cue('post', hitPost(b, p.c[0], p.c[1], p.r), step, frame);
        for (const s of hole.spinners) {
          const a = spinnerAngle(s, ms), ca = Math.cos(a) * s.len, sa = Math.sin(a) * s.len;
          // Blade velocity at the contact point ~ w x r (perpendicular to the blade).
          const rx = b.x - s.c[0], rz = b.z - s.c[1];
          cue('spin', hitSegment(b, s.c[0] - ca, s.c[1] - sa, s.c[0] + ca, s.c[1] + sa, WALL_E, -s.w * rz, s.w * rx), step, frame);
        }
        for (const sl of sliders) {
          // A block sliding back and forth: its 4 sides are moving walls.
          const [ox, oz, vx, vz] = sliderOffset(sl, ms), [x0, z0, x1, z1] = sl.r;
          const X0 = x0 + ox, Z0 = z0 + oz, X1 = x1 + ox, Z1 = z1 + oz;
          for (const w of [[X0, Z0, X1, Z0], [X1, Z0, X1, Z1], [X1, Z1, X0, Z1], [X0, Z1, X0, Z0]]) cue('wall', hitSegment(b, w[0], w[1], w[2], w[3], WALL_E, vx, vz), step, frame);
        }
        for (const d of demons) {
          // Touching a demon: out of its body and thrown straight away from it, hard.
          const [dx, dz, dvx, dvz] = demonAt(d, ms);
          let nx = b.x - dx, nz = b.z - dz;
          const dist = Math.sqrt(nx * nx + nz * nz), min = DEMON_R + BALL_R;
          if (dist >= min) continue;
          if (dist === 0) { nx = 0; nz = -1; } else { nx /= dist; nz /= dist; }
          b.x = dx + nx * min; b.z = dz + nz * min;
          const v = Math.max(DEMON_KICK, Math.sqrt(b.vx * b.vx + b.vz * b.vz));
          b.vx = nx * v + dvx; b.vz = nz * v + dvz;
          cue('demon', 1, step, frame);
        }
      }
      // Ball-ball, in a fixed order (same result on every PC).
      for (let p = 0; p < balls.length; p++) for (let q = p + 1; q < balls.length; q++) {
        const A = balls[p], B = balls[q];
        if (!A.live || !B.live) continue;
        const v = hitBall(A, B);
        if (v > 1e-5) { A.moved = B.moved = true; cue('ball', v, step, frame); }
      }
    }
    let moving = false;
    for (const b of balls) {
      if (!b.live) continue;
      const speed0 = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      if (speed0 > 0.001) b.moved = true;
      // Boost pad: pushes the ball along its arrow, up to the pad's speed.
      for (const bo of boosts) if (inRect(bo.r, b.x, b.z)) {
        const dx = Math.sin(bo.dir), dz = Math.cos(bo.dir), along = b.vx * dx + b.vz * dz;
        if (along < bo.speed) { const add = Math.min(bo.speed - along, 14 * DT * bo.speed); b.vx += dx * add; b.vz += dz * add; if (along < bo.speed * 0.6) cue('boost', 1, step, frame); }
      }
      // Portal: in through the mouth, out at the exit with the same speed (along the exit's direction).
      for (const [pi, po] of portals.entries()) {
        if (b.portalAt === pi && step - b.portalStep < 30) continue;
        if (Math.hypot(b.x - po.a[0], b.z - po.a[1]) < po.r) {
          const v = Math.max(0.6, Math.sqrt(b.vx * b.vx + b.vz * b.vz));
          b.x = po.b[0]; b.z = po.b[1];
          b.vx = Math.sin(po.dir) * v; b.vz = Math.cos(po.dir) * v;
          b.portalAt = pi; b.portalStep = step;
          b.traj.push([mm(b.x), mm((heightAt(hole, b.x, b.z) ?? 0) + BALL_R), mm(b.z), 1]); // 4th value: a jump, don't interpolate
          cue('portal', 1, step, frame);
        }
      }
      if (heightAt(hole, b.x, b.z) == null) { b.result = 'out'; b.live = false; continue; }
      if (lava.some((r) => inRect(r, b.x, b.z))) { b.result = 'lava'; b.live = false; cue('lava', 1, step, frame); continue; }
      const cx = b.x - hole.cup[0], cz = b.z - hole.cup[1], off = Math.sqrt(cx * cx + cz * cz), speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      if (off < CATCH_R) {
        if (speed < catchSpeed(off)) { b.result = 'cup'; b.live = false; b.cupFrom = [b.x, b.z]; continue; }
        // Too fast: it clips the rim once per pass, loses a third of its speed and is turned aside
        // (more the further from the centre it crossed).
        if (!b.overCup) {
          b.overCup = true;
          const side = Math.sign(cx * b.vz - cz * b.vx) || 1, turn = side * 0.15 + side * 0.55 * (off / CATCH_R);
          const c = Math.cos(turn), s = Math.sin(turn);
          [b.vx, b.vz] = [(b.vx * c - b.vz * s) * 0.66, (b.vx * s + b.vz * c) * 0.66];
          cue('rim', speed, step, frame);
        }
      } else b.overCup = false;
      const [sx, sz] = slope(hole, b.x, b.z);
      const onBoost = boosts.some((bo) => inRect(bo.r, b.x, b.z));
      if (speed < 0.04 && !onBoost && Math.sqrt(sx * sx + sz * sz) * G < ROLL) { b.vx = 0; b.vz = 0; } else moving = true;
    }
    // Stopped: every ball slow and the slopes can't get them going again.
    if (!moving) { if (++still > 6) break; } else still = 0;
    if (step % SAMPLE === 0) sample();
  }
  sample();
  const finish = (b) => {
    if (b.result === 'cup') {
      // The drop: a quick spiral from where it went in to the centre, sinking below the green.
      const [sx, sz] = b.cupFrom, top = heightAt(hole, hole.cup[0], hole.cup[1]) ?? 0, a0 = Math.atan2(sz - hole.cup[1], sx - hole.cup[0]);
      const r0 = Math.hypot(sx - hole.cup[0], sz - hole.cup[1]);
      b.traj.push([mm(sx), mm((heightAt(hole, sx, sz) ?? 0) + BALL_R), mm(sz)]);
      if (b === me) events.push({ f: b.traj.length, k: 'cup', v: 1 });
      for (let k = 1; k <= 9; k++) {
        const t = k / 9, a = a0 + t * 2.4, r = r0 * (1 - t);
        b.traj.push([mm(hole.cup[0] + Math.cos(a) * r), mm(top + BALL_R - t * t * (BALL_R * 2.6)), mm(hole.cup[1] + Math.sin(a) * r)]);
      }
      b.end = [hole.cup[0], hole.cup[1]];
    } else if (b.result === 'out' || b.result === 'lava') b.end = b.start; // back where it was
    else b.end = [b.x, b.z];
  };
  for (const b of balls) finish(b);
  const out = {};
  for (const b of balls.slice(1)) if (b.moved || b.result !== 'stop') out[b.id] = { traj: b.traj, end: b.end, result: b.result };
  return { traj: me.traj, events, end: me.end, result: me.result, hits: hits.length, steps: step, others: out };
}
