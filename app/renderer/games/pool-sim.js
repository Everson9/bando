// Pool physics (plan .specs/planos/sinuca.md), shared like the golf one: the shooter's PC plays it at
// once, the server has the final word. Deterministic: fixed steps, balls handled in id order, no clock,
// no randomness — the same input gives the same output everywhere.
// Each ball has a velocity v and a "roll velocity" r (the speed its spin gives the contact point).
// Sliding (v ≠ r): cloth friction pulls v and r together (solid sphere: v loses μs·g, r gains 5/2 of it)
// until it rolls; rolling (v = r): a little rolling friction. Ball-ball (equal masses): only the normal
// part of v is exchanged and each keeps its r — the cue ball keeps its forward roll and follows, the
// struck ball leaves sliding. Cushion: normal part of v reversed (×0.75), same part of r halved.
import { CUSHIONS, POCKETS, R, L, W, q } from './pool-table.js';
const NEAR_X = L / 2 - R - 0.05, NEAR_Z = W / 2 - R - 0.05; // closer than this to a rail: check cushions and pockets

const G = 9.8, MU_S = 0.2, MU_R = 0.012, E_BALL = 0.95, E_CUSH = 0.75;
const DT = 1 / 240, MAX_T = 15, FPS = 15, FRAME = Math.round(1 / FPS / DT); // a frame every 16 steps
export const MAX_V = 7; // m/s at full power

function cushion(b, s) {
  const [ax, az, bx, bz] = s, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  let t = ((b.x - ax) * dx + (b.z - az) * dz) / L2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + dx * t, pz = az + dz * t;
  let nx = b.x - px, nz = b.z - pz;
  const d = Math.sqrt(nx * nx + nz * nz);
  if (d >= R || d === 0) return 0;
  nx /= d; nz /= d;
  b.x = px + nx * R; b.z = pz + nz * R;
  const vn = b.vx * nx + b.vz * nz;
  if (vn >= 0) return 1e-6;
  b.vx -= (1 + E_CUSH) * vn * nx; b.vz -= (1 + E_CUSH) * vn * nz;
  const rn = b.rx * nx + b.rz * nz;
  b.rx -= 1.5 * rn * nx; b.rz -= 1.5 * rn * nz; // the spin into the cushion: reversed and halved
  return -vn;
}
function collide(a, b) {
  let nx = b.x - a.x, nz = b.z - a.z;
  if (nx >= 2 * R || nx <= -2 * R || nz >= 2 * R || nz <= -2 * R) return 0; // far apart: cheap reject
  const d = Math.sqrt(nx * nx + nz * nz);
  if (d >= 2 * R) return 0;
  if (d === 0) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
  const push = (2 * R - d) / 2;
  a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vn >= 0) return 1e-6;
  const j = (-(1 + E_BALL) * vn) / 2;
  a.vx -= j * nx; a.vz -= j * nz; b.vx += j * nx; b.vz += j * nz;
  return -vn;
}
// Cloth friction for one sub-step of length h.
function friction(b, h) {
  const ux = b.vx - b.rx, uz = b.vz - b.rz, u = Math.sqrt(ux * ux + uz * uz);
  if (u > 0.001) {
    // Sliding. If it would stop sliding inside this sub-step, it rolls at the solid-sphere speed.
    if (u <= 3.5 * MU_S * G * h) {
      const vx = (5 * b.vx + 2 * b.rx) / 7, vz = (5 * b.vz + 2 * b.rz) / 7;
      b.vx = b.rx = vx; b.vz = b.rz = vz;
    } else {
      const k = (MU_S * G * h) / u;
      b.vx -= k * ux; b.vz -= k * uz; b.rx += 2.5 * k * ux; b.rz += 2.5 * k * uz;
    }
    return;
  }
  const v = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  if (v === 0) return;
  const nv = Math.max(0, v - MU_R * G * h);
  b.vx *= nv / v; b.vz *= nv / v; b.rx = b.vx; b.rz = b.vz;
}

// One stroke. balls = { id: [x, z] } (on the table); cueId = the ball struck; angle (0 = +z, growing
// towards +x) and power 0..1. Returns:
//   tracks:   { id: [startFrame, x0, z0, dx1, dz1, ...] } in mm, only for balls that moved (15 per second)
//   final:    { id: [x, z] | null }  where every ball ended (null = pocketed), in 0.1 mm
//   pocketed: [{ id, f, pocket }] in the order they dropped
//   firstHit: the id of the first ball the struck ball touched (null = none)
//   events:   [{ f, k: 'cue' | 'ball' | 'rail' | 'pocket', v }] for sounds
//   frames:   how many frames the shot lasts
export function simulatePool(balls, cueId, angle, power) {
  const ids = Object.keys(balls).map(Number).sort((a, b) => a - b);
  const B = ids.map((id) => ({ id, x: balls[id][0], z: balls[id][1], vx: 0, vz: 0, rx: 0, rz: 0, on: true, moved: false, track: null }));
  const cue = B.find((b) => b.id === Number(cueId));
  const v0 = Math.max(0, Math.min(1, +power || 0)) * MAX_V;
  cue.vx = Math.sin(angle) * v0; cue.vz = Math.cos(angle) * v0; cue.moved = true;
  const pocketed = [], events = [{ f: 0, k: 'cue', v: v0 }];
  let firstHit = null, frame = 0;
  const mm = (v) => Math.round(v * 1000);
  const record = () => {
    for (const b of B) {
      if (!b.moved || (!b.on && b.track && b.done)) continue;
      if (!b.track) b.track = [frame, mm(b.x), mm(b.z)], b.lx = mm(b.x), b.lz = mm(b.z);
      else { const x = mm(b.x), z = mm(b.z); b.track.push(x - b.lx, z - b.lz); b.lx = x; b.lz = z; }
      if (!b.on) b.done = true;
    }
  };
  record();
  const lastSound = {};
  const sound = (k, v, step) => { if (v > 0.15 && !(lastSound[k] > step - 6)) { lastSound[k] = step; events.push({ f: frame, k, v: Math.round(v * 100) / 100 }); } };
  const steps = Math.round(MAX_T / DT);
  let step = 0;
  for (; step < steps; step++) {
    let vmax = 0, moving = false;
    // A ball at rest (no speed, no spin) is skipped until something hits it.
    for (const b of B) { if (!b.on) continue; b.rest = b.vx === 0 && b.vz === 0 && b.rx === 0 && b.rz === 0; if (!b.rest) { const v = Math.hypot(b.vx, b.vz); if (v > vmax) vmax = v; } }
    // Sub-steps: no ball moves more than 5 mm in one (two balls closing head-on can't pass through).
    const n = Math.max(1, Math.ceil((vmax * DT) / 0.005)), h = DT / n;
    for (let s = 0; s < n; s++) {
      for (const b of B) { if (!b.on || b.rest) continue; friction(b, h); b.x += b.vx * h; b.z += b.vz * h; }
      for (let it = 0; it < 2; it++) {
        let any = false;
        for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
          const a = B[i], c = B[j];
          if (!a.on || !c.on || (a.rest && c.rest)) continue;
          const v = collide(a, c);
          if (v > 0) any = true;
          if (v > 1e-5) {
            a.rest = c.rest = false;
            a.moved = c.moved = true;
            if (firstHit == null && (a === cue || c === cue)) firstHit = a === cue ? c.id : a.id;
            sound('ball', v, step);
          }
        }
        if (!any) break; // nothing touching: no second pass
      }
      for (const b of B) {
        if (!b.on || b.rest || (Math.abs(b.x) < NEAR_X && Math.abs(b.z) < NEAR_Z)) continue;
        for (const seg of CUSHIONS) sound('rail', cushion(b, seg), step);
        for (const [pi, p] of POCKETS.entries()) {
          if (Math.hypot(b.x - p.c[0], b.z - p.c[1]) < p.r) {
            b.on = false; b.vx = b.vz = b.rx = b.rz = 0;
            pocketed.push({ id: b.id, f: frame, pocket: pi });
            events.push({ f: frame, k: 'pocket', v: 1 });
            break;
          }
        }
      }
    }
    for (const b of B) {
      if (!b.on) continue;
      const v = Math.hypot(b.vx, b.vz);
      if (v < 0.005 && Math.hypot(b.vx - b.rx, b.vz - b.rz) < 0.005) { b.vx = b.vz = b.rx = b.rz = 0; } else moving = true;
    }
    if ((step + 1) % FRAME === 0) { frame++; record(); }
    if (!moving) break;
  }
  // Out of time (15 s): whatever still moves stops where it is (plan, Codex r2).
  frame++; record();
  const tracks = {}, final = {};
  for (const b of B) {
    if (b.track) tracks[b.id] = b.track;
    final[b.id] = b.on ? [q(b.x), q(b.z)] : null;
  }
  return { tracks, final, pocketed, firstHit, events, frames: frame, steps: step };
}
// Rebuilds one ball's position at a (fractional) frame from its compact track.
export function trackAt(track, f) {
  const f0 = track[0];
  let x = track[1], z = track[2], k = 3, fr = f0;
  const want = Math.max(f0, f);
  while (k + 1 < track.length && fr + 1 <= want) { x += track[k]; z += track[k + 1]; k += 2; fr++; }
  if (k + 1 < track.length && want > fr) { const u = want - fr; return [(x + track[k] * u) / 1000, (z + track[k + 1] * u) / 1000]; }
  return [x / 1000, z / 1000];
}
// The direction and power a stroke was played with, read back from the struck ball's first move (a
// friend watching draws the cue with it: the shot sent by the server carries only the tracks).
export function strokeOf(track) {
  for (let k = 3; k + 1 < (track?.length || 0); k += 2) {
    const dx = track[k], dz = track[k + 1];
    if (dx || dz) return { angle: Math.atan2(dx, dz), power: Math.min(1, ((Math.hypot(dx, dz) / 1000) * 15) / MAX_V) };
  }
  return null;
}
