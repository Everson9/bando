// Minigolf in 3D (plan .specs/planos/joguinhos.md): draws the course with three.js and animates
// the trajectories the server returns; the app has no physics. Loaded only when a golf table opens.
// The player on turn aims by pulling back from the ball and letting go (slingshot): onShot(angle, power).
import * as THREE from '../vendor/three.module.min.js';
import { COURSES, heightAt, spinnerAngle, sliderOffset, demonAt, worldOf, areaOf, DEMON_R, BALL_R, CUP_R, BOWL_R, holePoints } from './golf-course.js';
import { sfx } from './sfx.js';
import { simulate } from './golf-sim.js';
const courseOf = (st) => COURSES[st?.course || 0] || COURSES[0];

export const BALL_COLORS = ['#FFFFFF', '#FFD23F', '#5BC0EB', '#FF7AB6'];
const C = { grass: '#5CC86A', grass2: '#4DB85C', island: '#21582B', wall: '#C98A4B', wallTop: '#EDB574', post: '#FF5C61', blade: '#F4F5F7', flag: '#C8F25A', cup: '#07080A', tee: '#E8EFE4', fog: '#6B5A86', trunk: '#7A5233', leaves: ['#2F9E4B', '#3DB35A', '#27874A'], rock: '#8A90A0' };
// Mowed-lawn stripes, drawn once: two greens in bands with a little grain.
// The burning world ("Mundo Invertido"): charred ground with glowing cracks, lava, boost arrows.
const canvasTex = (w, h, draw, repeat = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
let fireTex = null;
function fireGround() {
  if (fireTex) return fireTex;
  return (fireTex = Object.assign(canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2A1416'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '70,20,18' : '20,8,10'},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    // glowing cracks
    g.lineCap = 'round';
    for (let k = 0; k < 14; k++) {
      let x = Math.random() * w, y = Math.random() * h;
      g.strokeStyle = `rgba(255,${90 + Math.random() * 80},20,${0.55 + Math.random() * 0.4})`; g.lineWidth = 1 + Math.random() * 1.6;
      g.beginPath(); g.moveTo(x, y);
      for (let q = 0; q < 6; q++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); }
      g.stroke();
    }
  }), { userData: { shared: true } }));
}
const lavaTexture = () => canvasTex(128, 128, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#FF4A00'); grd.addColorStop(0.5, '#FFB200'); grd.addColorStop(1, '#FF3300');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '120,10,0' : '255,240,120'},${0.25 + Math.random() * 0.35})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 12, 0, 7); g.fill(); }
});
const arrowTexture = () => canvasTex(64, 128, (g, w, h) => {
  g.fillStyle = 'rgba(10,30,40,0.85)'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#5BF3FF';
  for (const y0 of [8, 72]) { g.beginPath(); g.moveTo(8, y0 + 40); g.lineTo(32, y0 + 10); g.lineTo(56, y0 + 40); g.lineTo(56, y0 + 54); g.lineTo(32, y0 + 24); g.lineTo(8, y0 + 54); g.fill(); }
});
const swirlTexture = (hue) => canvasTex(128, 128, (g, w, h) => {
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64); grd.addColorStop(0, '#FFFFFF'); grd.addColorStop(0.35, hue); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3;
  for (let a = 0; a < 4; a++) { g.beginPath(); for (let t = 0; t < 1; t += 0.02) { const r = 6 + t * 56, an = a * Math.PI / 2 + t * 5; g.lineTo(64 + Math.cos(an) * r, 64 + Math.sin(an) * r); } g.stroke(); }
}, false);
let grassTex = null;
function grassTexture() {
  if (grassTex) return grassTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? C.grass2 : C.grass; g.fillRect(0, i * 64, 256, 64); }
  for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,40,0'},${0.04 + Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  grassTex = new THREE.CanvasTexture(c);
  grassTex.userData.shared = true;
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.anisotropy = 4;
  return grassTex;
}
// Same scenery every time for a hole: a tiny seeded random.
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

export class GolfView {
  constructor(host, { onShot, now, onGone, nameOf = (u) => u, volume = () => 0.6, once = () => true }) {
    this.host = host; this.onShot = onShot; this.now = now; this.onGone = onGone; // now(): server time in ms
    this.nameOf = nameOf; this.volume = volume; this.once = once; // once(key): false if already done in this app session
    this.walls = []; this.camYaw = 0; this.banners = []; this.lastTurn = null;
    // Big centred notices: "Sua vez!", "Buraco!", the next hole.
    this.bannerEl = document.createElement('div'); this.bannerEl.className = 'golf-banner'; host.append(this.bannerEl);
    // Crossing a portal: a short flash of the destination world's colour over the view.
    this.flashEl = document.createElement('div'); this.flashEl.className = 'golf-flash'; host.append(this.flashEl);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    // Sky: a dusk gradient behind the (transparent) canvas, see .golf-host in styles.css.
    this.scene.fog = new THREE.Fog(C.fog, 26, 60);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
    this.scene.add(new THREE.HemisphereLight('#E8EEFF', '#4A3A2A', 1.25));
    const sun = new THREE.DirectionalLight('#FFE2C2', 2.2);
    sun.position.set(-6, 12, -4); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
    this.sun = sun; this.scene.add(sun, sun.target);
    this.course = new THREE.Group(); this.scene.add(this.course);
    this.balls = new Map(); // userId -> mesh
    this.spinners = [];
    this.holeIdx = -1; this.table = null; this.me = null;
    this.anim = null; // { seq, uid, traj, startMs }
    this.lastSeq = null;
    this.camPos = new THREE.Vector3(0, 4, -4); this.camLook = new THREE.Vector3();
    this.aim = null; // { point } while dragging
    this.arrow = this.#makeArrow(); this.scene.add(this.arrow);
    // Ring under the ball in play.
    this.marker = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2.2, 32), new THREE.MeshBasicMaterial({ color: C.flag, transparent: true, opacity: 0.85, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.visible = false; this.scene.add(this.marker);
    this.ray = new THREE.Raycaster();
    this.#bindInput();
    this.ro = new ResizeObserver(() => this.#resize()); this.ro.observe(host);
    this.#resize();
    this.dirty = true;
    this.raf = requestAnimationFrame((t) => this.#loop(t));
  }

  // New table state from the server. me = my userId; colors by seat order.
  update(table, me) {
    this.table = table; this.me = me;
    const st = table.phase === 'playing' ? table.state : table.lastState;
    if (!st) return;
    const shot = st.shot;
    // A new stroke: play it on the hole it was made on, then move on.
    // Keyed by match too: a rematch starts counting strokes from 1 again.
    const key = shot && table.matchId + ':' + shot.seq;
    const newShot = shot && key !== this.lastSeq;
    if (newShot) {
      this.lastSeq = key;
      const mine = this.anim?.local && this.anim.uid === shot.uid && this.anim.hole === shot.hole;
      const sameEnd = mine && String(this.anim.traj[this.anim.traj.length - 1]) === String(shot.traj[shot.traj.length - 1]) && Math.abs(this.anim.startMs - shot.startMs) < 5;
      if (sameEnd) Object.assign(this.anim, { local: false, strokes: shot.strokes });
      else if (this.now() < shot.startMs + (shot.traj.length / 30) * 1000 + 400) {
        // Someone else's stroke, or mine came out different: the server's trajectory wins.
        const keep = mine ? { played: this.anim.played, sounded: true } : { played: 0, sounded: false };
        this.anim = { ...shot, ...keep }; this.camYaw = 0;
      } else if (mine) this.anim = null;
    }
    // Turn notices, shown when the ball in flight has stopped (turnAt is in the future meanwhile).
    const turnKey = table.matchId + ':' + table.turn + ':' + (st.shotSeq || 0) + ':' + st.hole;
    // Only for a turn that is happening now and wasn't announced yet in this app session: a 3D view made
    // again (joining the call, coming back to the stage) must not replay old notices and sounds (owner, 09/10).
    const fresh = (table.turnAt || 0) > this.now() - 5000;
    if (table.phase === 'playing' && turnKey !== this.lastTurn && !fresh) { this.lastTurn = turnKey; this.lastTurnInfo = { turn: table.turn, seq: st.shotSeq || 0, hole: st.hole, match: table.matchId }; }
    if (table.phase === 'playing' && turnKey !== this.lastTurn && this.once('turn:' + turnKey)) {
      const prev = this.lastTurnInfo;
      this.lastTurn = turnKey;
      this.lastTurnInfo = { turn: table.turn, seq: st.shotSeq || 0, hole: st.hole, match: table.matchId };
      const at = Math.max(this.now(), table.turnAt || 0);
      if (prev && prev.match === table.matchId) {
        if (prev.seq === (st.shotSeq || 0) && prev.turn !== table.turn && prev.hole === st.hole) this.#queue(at - 200, `${this.nameOf(prev.turn)} passou a vez`, 'pass', 'pass');
        if (prev.hole !== st.hole) { const h = courseOf(st).holes[st.hole]; this.#queue(at, `Buraco ${st.hole + 1} · ${h.name} · par ${h.par}`, 'hole', 'turn'); }
      } else if (!prev) { const h = courseOf(st).holes[st.hole]; this.#queue(at, `Buraco ${st.hole + 1} · ${h.name} · par ${h.par}`, 'hole', null); }
      this.#queue(at + 300, table.turn === this.me ? 'Sua vez!' : `Vez de ${this.nameOf(table.turn)}`, table.turn === this.me ? 'mine' : 'turn', table.turn === this.me ? 'myTurn' : 'turn');
    }
    if (table.phase !== 'playing' && table.result && table.result.matchId !== this.shownResult && (table.result.at || 0) > this.now() - 10000 && this.once('end:' + table.result.matchId)) {
      this.shownResult = table.result.matchId;
      const r = table.result, w = r.winners.map((u) => this.nameOf(u)).join(' e ');
      this.#queue(this.now() + 1500, w ? `${w} venceu!` : 'Fim de jogo', 'win', 'win');
    }
    this.dirty = true;
  }
  destroy() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); window.removeEventListener('pointerup', this.onUp); window.removeEventListener('mouseup', this.onUp); clearTimeout(this.bannerT); this.bannerEl.remove();
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    this.renderer.dispose(); this.renderer.domElement.remove();
  }

  #flash(world) {
    const el = this.flashEl;
    el.className = 'golf-flash'; void el.offsetWidth; // restart the animation
    el.className = `golf-flash go ${world}`;
  }
  #queue(at, text, kind, sound) { this.banners.push({ at, text, kind, sound }); this.banners.sort((a, b) => a.at - b.at); this.dirty = true; }
  #banner(text, kind) {
    const el = this.bannerEl;
    el.textContent = text; el.className = `golf-banner show ${kind}`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { el.className = `golf-banner ${kind}`; }, kind === 'win' ? 4000 : 1600);
  }
  #state() { const t = this.table; return t && (t.phase === 'playing' ? t.state : t.lastState); }
  #shownHole() { const st = this.#state(); return this.anim ? this.anim.hole : st ? st.hole : 0; }
  #resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.dirty = true;
  }
  #mat(color) { return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 }); }
  #buildHole(i) {
    // Free the old hole: geometry, materials and their own textures (lava, arrows, portals); the shared
    // grass and burnt-ground textures stay (Codex r9: rebuilding holes leaked GPU memory).
    for (const o of [...this.course.children]) { this.course.remove(o); o.traverse((x) => { x.geometry?.dispose(); for (const m of [].concat(x.material || [])) { if (m.map && !m.map.userData.shared) m.map.dispose(); m.dispose(); } }); }
    this.spinners = []; this.walls = [];
    const hole = courseOf(this.#state()).holes[i];
    this.holeIdx = i;
    // Floor: each piece as a slab whose top follows the surface (ramps are tilted quads).
    for (const [k, f] of hole.floor.entries()) {
      const [x0, z0, x1, z1] = f.r;
      // The cup's funnel is part of the green: this piece's surface, with the dip, on a grid that is
      // fine (4 cm) around the cup and coarse (25 cm) elsewhere. (Drawn flat, the cup sat 3 cm under
      // the grass and vanished — owner, 09/10.)
      const hAt = (x, z) => heightAt({ floor: [f], cup: hole.cup }, Math.min(x1, Math.max(x0, x)), Math.min(z1, Math.max(z0, z)));
      const axis = (lo, hi, c) => {
        const v = new Set([lo, hi]);
        for (let t = lo; t < hi; t += 0.25) v.add(+t.toFixed(4));
        for (let t = c - BOWL_R - 0.04; t <= c + BOWL_R + 0.04; t += 0.04) if (t > lo && t < hi) v.add(+t.toFixed(4));
        return [...v].sort((p, q) => p - q);
      };
      const xs = axis(x0, x1, hole.cup[0]), zs = axis(z0, z1, hole.cup[1]);
      const pos = [], uv = [], col = [], bot = -0.35;
      // UVs from world x/z (2 m per texture tile) so the stripes line up across pieces. The funnel is
      // shaded darker as it goes down, so it reads as a slope towards the cup.
      const shade = (p) => { const d = Math.hypot(p[0] - hole.cup[0], p[2] - hole.cup[1]); return d < BOWL_R ? 1 - 0.6 * (1 - d / BOWL_R) : 1; };
      const quad = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (const p of [a, b, c, a, c, d]) { uv.push(p[0] / 2, p[2] / 2 + p[1]); const k = shade(p); col.push(k, k, k); } };
      const P = (x, z) => [x, hAt(x, z), z];
      for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
        quad(P(xs[i], zs[j]), P(xs[i], zs[j + 1]), P(xs[i + 1], zs[j + 1]), P(xs[i + 1], zs[j])); // top, facing up
      }
      const [a, b, c, d] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => P(x, z));
      const lo = (p) => [p[0], bot, p[2]];
      quad(a, b, lo(b), lo(a)); quad(b, c, lo(c), lo(b)); quad(c, d, lo(d), lo(c)); quad(d, a, lo(a), lo(d));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, f.theme === 'fire'
        ? new THREE.MeshStandardMaterial({ map: fireGround(), emissive: '#FF5A1A', emissiveMap: fireGround(), emissiveIntensity: 0.55, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ map: grassTexture(), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
      m.receiveShadow = true;
      this.course.add(m);
    }
    // Walls: wooden rails standing on the surface.
    for (const w of hole.walls) {
      const [ax, az, bx, bz] = w, len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      // A rail that follows the ground under it (ramps included), sampled every 25 cm.
      const ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz * 0.06, nz = ux * 0.06, ext = 0.06;
      const n = Math.max(1, Math.ceil(len / 0.25)), pos = [];
      const ground = (x, z) => { let h = heightAt(hole, x, z); if (h == null) h = heightAt(hole, x + nx * 2, z + nz * 2) ?? heightAt(hole, x - nx * 2, z - nz * 2) ?? 0; return h; };
      const P = [];
      for (let k = 0; k <= n; k++) {
        const t = -ext + ((len + 2 * ext) * k) / n, x = ax + ux * t, z = az + uz * t, h = ground(x, z);
        P.push({ x, z, lo: h - 0.06, hi: h + 0.22 });
      }
      const v = (p, s, y) => [p.x + nx * s, y, p.z + nz * s];
      const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let k = 0; k < n; k++) {
        const p = P[k], q = P[k + 1];
        quad(v(p, 1, p.lo), v(q, 1, q.lo), v(q, 1, q.hi), v(p, 1, p.hi)); // one side
        quad(v(q, -1, q.lo), v(p, -1, p.lo), v(p, -1, p.hi), v(q, -1, q.hi)); // other side
        quad(v(p, 1, p.hi), v(q, 1, q.hi), v(q, -1, q.hi), v(p, -1, p.hi)); // top
      }
      const ends = [P[0], P[n]];
      quad(v(ends[0], -1, ends[0].lo), v(ends[0], 1, ends[0].lo), v(ends[0], 1, ends[0].hi), v(ends[0], -1, ends[0].hi));
      quad(v(ends[1], 1, ends[1].lo), v(ends[1], -1, ends[1].lo), v(ends[1], -1, ends[1].hi), v(ends[1], 1, ends[1].hi));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const fire = hole.floor.some((f) => f.theme === 'fire' && (ax + bx) / 2 >= f.r[0] - 0.1 && (ax + bx) / 2 <= f.r[2] + 0.1 && (az + bz) / 2 >= f.r[1] - 0.1 && (az + bz) / 2 <= f.r[3] + 0.1);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: fire ? '#2B2024' : C.wall, emissive: fire ? '#3A0A00' : '#000000', roughness: fire ? 0.45 : 0.75, side: THREE.DoubleSide, transparent: true }));
      m.castShadow = true; m.receiveShadow = true;
      this.course.add(m); this.walls.push(m);
    }
    for (const p of hole.bumpers) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.3, 24), this.#mat(C.post));
      m.position.set(p.c[0], (heightAt(hole, p.c[0], p.c[1]) ?? 0) + 0.15, p.c[1]);
      m.castShadow = true;
      const band = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.005, 0.03, 8, 32), this.#mat('#F4F5F7'));
      band.rotation.x = Math.PI / 2; band.position.copy(m.position);
      this.course.add(m, band);
    }
    for (const s of hole.spinners) {
      const y = heightAt(hole, s.c[0], s.c[1]) ?? 0;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 12), this.#mat(C.wall));
      post.position.set(s.c[0], y + 0.45, s.c[1]); post.castShadow = true;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(s.len * 2, 0.16, 0.08), this.#mat(C.blade));
      blade.position.set(s.c[0], y + 0.1, s.c[1]); blade.castShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 12), this.#mat(C.post));
      cap.position.set(s.c[0], y + 1.05, s.c[1]);
      this.course.add(post, blade, cap);
      this.spinners.push({ s, blade });
    }
    // Mundo Invertido pieces. Animated ones live in this.fx and move in #frame.
    this.fx = { lava: [], boosts: [], portals: [], sliders: [], flames: [], demons: [], embers: null, fireBox: null };
    const surf = (x, z) => heightAt({ floor: hole.floor }, x, z) ?? 0;
    for (const r of hole.lava || []) {
      const [x0, z0, x1, z1] = r, tex = lavaTexture();
      tex.repeat.set((x1 - x0) / 0.8, (z1 - z0) / 0.8);
      const lava = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ map: tex }));
      lava.rotation.x = -Math.PI / 2; lava.position.set((x0 + x1) / 2, surf((x0 + x1) / 2, (z0 + z1) / 2) + 0.006, (z0 + z1) / 2);
      this.course.add(lava); this.fx.lava.push(tex);
    }
    if ((hole.lava || []).length) {
      const [x0, z0, x1, z1] = hole.lava[0], glow = new THREE.PointLight('#FF6A1A', 2.2, 4, 1.6);
      glow.position.set((x0 + x1) / 2, surf((x0 + x1) / 2, (z0 + z1) / 2) + 0.5, (z0 + z1) / 2);
      this.course.add(glow);
    }
    for (const bo of hole.boosts || []) {
      const [x0, z0, x1, z1] = bo.r, tex = arrowTexture();
      tex.repeat.set(1, (z1 - z0) / 0.6);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      pad.rotation.order = 'YXZ'; pad.rotation.y = bo.dir; pad.rotation.x = -Math.PI / 2;
      pad.position.set((x0 + x1) / 2, surf((x0 + x1) / 2, (z0 + z1) / 2) + 0.007, (z0 + z1) / 2);
      this.course.add(pad); this.fx.boosts.push(tex);
    }
    // Portals: the mouth swirls (purple on the green = into the fire; cyan in the fire = back to the
    // green); the exit on the other side is just a glowing ring.
    for (const po of hole.portals || []) {
      const hue = worldOf(po.a[0]) === 'fire' ? '#3BE0FF' : '#B05CFF';
      for (const [end, mouth] of [[po.a, true], [po.b, false]]) {
        const y = surf(end[0], end[1]), r = mouth ? po.r : 0.32;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, mouth ? 0.05 : 0.03, 10, 40), new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: mouth ? 1.6 : 0.9 }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(end[0], y + 0.03, end[1]);
        this.course.add(ring);
        if (!mouth) continue;
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 40), new THREE.MeshBasicMaterial({ map: swirlTexture(hue), transparent: true, depthWrite: false }));
        disc.rotation.x = -Math.PI / 2; disc.position.set(end[0], y + 0.012, end[1]);
        const light = new THREE.PointLight(hue, 1.4, 2.2, 1.6); light.position.set(end[0], y + 0.4, end[1]);
        this.course.add(disc, light); this.fx.portals.push(disc);
      }
    }
    // Demons walking their paths (moved in #frame).
    for (const d of hole.demons || []) { const g = this.#demon(); g.position.set(d.path[0][0], 0, d.path[0][1]); this.course.add(g); this.fx.demons.push({ d, g, y: surf(d.path[0][0], d.path[0][1]) }); }
    for (const sl of hole.sliders || []) {
      const [x0, z0, x1, z1] = sl.r;
      const block = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.28, z1 - z0), new THREE.MeshStandardMaterial({ color: '#3B2F38', emissive: '#FF4A1A', emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.3 }));
      // Placed now, not only in #frame: the world split below goes by where things are (a block left
      // at the origin went into the green world and slid invisible in the fire, owner 09/10).
      block.castShadow = true; block.position.set((x0 + x1) / 2, surf((x0 + x1) / 2, (z0 + z1) / 2) + 0.14, (z0 + z1) / 2);
      this.course.add(block); this.fx.sliders.push({ sl, block, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, y: surf((x0 + x1) / 2, (z0 + z1) / 2) + 0.14 });
    }
    // Embers rising out of the burning ground ("invertido": they fall upwards), and the fire area box.
    const fires = hole.floor.filter((f) => f.theme === 'fire');
    if (fires.length) {
      const bx0 = Math.min(...fires.map((f) => f.r[0])), bz0 = Math.min(...fires.map((f) => f.r[1])), bx1 = Math.max(...fires.map((f) => f.r[2])), bz1 = Math.max(...fires.map((f) => f.r[3]));
      this.fx.fireBox = [bx0, bz0, bx1, bz1];
      const n = 220, pos = new Float32Array(n * 3), rnd = seeded(7 + i);
      for (let k = 0; k < n; k++) { pos[k * 3] = bx0 - 1 + rnd() * (bx1 - bx0 + 2); pos[k * 3 + 1] = rnd() * 3; pos[k * 3 + 2] = bz0 - 1 + rnd() * (bz1 - bz0 + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const embers = new THREE.Points(g, new THREE.PointsMaterial({ color: '#FF8A2A', size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
      this.course.add(embers); this.fx.embers = embers;
      // Flames along the edges of the burning ground.
      for (let k = 0; k < 10; k++) {
        const side = k % 4, t = rnd();
        const x = side === 0 ? bx0 - 0.5 : side === 1 ? bx1 + 0.5 : bx0 + t * (bx1 - bx0), z = side === 2 ? bz0 - 0.5 : side === 3 ? bz1 + 0.5 : bz0 + t * (bz1 - bz0);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 8), new THREE.MeshBasicMaterial({ color: k % 2 ? '#FF7A1A' : '#FFB21A', transparent: true, opacity: 0.85 }));
        flame.position.set(x, -0.36 + 0.4, z);
        this.course.add(flame); this.fx.flames.push({ flame, ph: rnd() * 6 });
      }
    }
    for (const t of hole.tunnels || []) {
      const [x0, z0, x1, z1] = t.r;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.2, 0.08, z1 - z0), this.#mat(C.wall));
      roof.position.set((x0 + x1) / 2, (heightAt(hole, (x0 + x1) / 2, (z0 + z1) / 2) ?? 0) + 0.45, (z0 + z1) / 2);
      roof.castShadow = true;
      this.course.add(roof);
    }
    // The cup sits at the height of the funnel at its edge: the opening covers the grass that keeps
    // sloping down inside it (at the funnel's bottom it was hidden under the edge of the grass).
    const cy = heightAt(hole, hole.cup[0] + CUP_R, hole.cup[1]) ?? heightAt(hole, hole.cup[0], hole.cup[1]) ?? 0;
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 40), new THREE.MeshBasicMaterial({ color: C.cup }));
    cup.rotation.x = -Math.PI / 2; cup.position.set(hole.cup[0], cy + 0.003, hole.cup[1]);
    const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.035, 40), new THREE.MeshBasicMaterial({ color: '#F4F5F7' }));
    rim.rotation.x = -Math.PI / 2; rim.position.set(hole.cup[0], cy + 0.004, hole.cup[1]);
    this.course.add(rim);
    // The funnel shows as a soft shadow that follows the dip, darkest at the cup's edge.
    {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      const sh = worldOf(hole.cup[0]) === 'fire' ? '20,4,4' : '6,40,14';
      grad.addColorStop(0, `rgba(${sh},0.75)`); grad.addColorStop(CUP_R / BOWL_R, `rgba(${sh},0.62)`); grad.addColorStop(1, `rgba(${sh},0)`);
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      const ringG = new THREE.RingGeometry(0.001, BOWL_R, 48, 12);
      ringG.rotateX(-Math.PI / 2);
      const pp = ringG.attributes.position;
      for (let k = 0; k < pp.count; k++) { const x = hole.cup[0] + pp.getX(k), z = hole.cup[1] + pp.getZ(k); pp.setY(k, (heightAt(hole, x, z) ?? cy) + 0.002); }
      const funnel = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      funnel.position.set(hole.cup[0], 0, hole.cup[1]);
      funnel.renderOrder = 1; cup.renderOrder = 2; rim.renderOrder = 2;
      this.course.add(funnel);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 8), this.#mat('#EEF0F3'));
    pole.position.set(hole.cup[0], cy + 0.45, hole.cup[1]);
    const flagG = new THREE.BufferGeometry();
    flagG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.32, -0.1, 0, 0, -0.2, 0], 3));
    flagG.computeVertexNormals();
    const flag = new THREE.Mesh(flagG, new THREE.MeshStandardMaterial({ color: C.flag, side: THREE.DoubleSide }));
    flag.position.set(hole.cup[0], cy + 0.9, hole.cup[1]);
    const ty = heightAt(hole, hole.tee[0], hole.tee[1]) ?? 0;
    const tee = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ color: C.tee }));
    tee.rotation.x = -Math.PI / 2; tee.position.set(hole.tee[0], ty + 0.003, hole.tee[1]);
    tee.receiveShadow = true;
    this.course.add(cup, pole, flag, tee);
    this.#scenery(hole, i);
    // The two worlds never share the screen (owner, 09/10: "verde junto com o invertido não faz
    // sentido", and the other world showed in the distance): each goes in its own group and only the
    // one the camera is in is drawn.
    this.worlds = { green: new THREE.Group(), fire: new THREE.Group() };
    const box = new THREE.Box3(), mid = new THREE.Vector3();
    for (const o of [...this.course.children]) {
      box.setFromObject(o);
      const x = box.isEmpty() ? o.position.x : box.getCenter(mid).x;
      this.worlds[worldOf(x)].add(o);
    }
    this.course.add(this.worlds.green, this.worlds.fire);
    this.shownWorld = null;
    // Camera starts behind the tee looking at the cup.
    this.camPos.set(hole.tee[0], ty + 4, hole.tee[1] - 4);
    this.camLook.set(hole.tee[0], ty, hole.tee[1] + 3);
  }
  // The course sits on a little island with trees and rocks around it (seeded per hole).
  // Where the camera looks from a ball: the cup, unless the ball is outside the burning world and the
  // cup is in it — then the nearest portal's mouth (it's the way there).
  #target(hole, x, z) {
    const here = areaOf(hole, x, z);
    if (here === areaOf(hole, hole.cup[0], hole.cup[1])) return hole.cup;
    let best = null;
    for (const p of hole.portals || []) if (areaOf(hole, p.a[0], p.a[1]) === here && (!best || Math.hypot(p.a[0] - x, p.a[1] - z) < Math.hypot(best.a[0] - x, best.a[1] - z))) best = p;
    return best ? best.a : hole.cup;
  }
  // A cartoon demon: red body, belly, horns, glowing eyes, arms (they swing when a ball comes near) and
  // a pitchfork. Faces +z; #frame turns it along its walk.
  #demon() {
    const g = new THREE.Group(), red = this.#mat('#C21A22'), dark = this.#mat('#5A0A10'), bone = this.#mat('#F2E6C8');
    const body = new THREE.Mesh(new THREE.SphereGeometry(DEMON_R, 20, 14), red); body.scale.set(1, 1.15, 0.9); body.position.y = DEMON_R * 1.1; body.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(DEMON_R * 0.62, 16, 10), this.#mat('#E8584A')); belly.position.set(0, DEMON_R * 1.0, DEMON_R * 0.45); belly.scale.set(1, 1.1, 0.5);
    const head = new THREE.Mesh(new THREE.SphereGeometry(DEMON_R * 0.62, 18, 12), red); head.position.y = DEMON_R * 2.45; head.castShadow = true;
    const eyeM = new THREE.MeshBasicMaterial({ color: '#FFE14A' });
    const eyes = [-1, 1].map((sx) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeM); e.position.set(sx * 0.09, DEMON_R * 2.55, DEMON_R * 0.5); return e; });
    const horns = [-1, 1].map((sx) => { const h = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 10), bone); h.position.set(sx * 0.13, DEMON_R * 3.05, 0); h.rotation.z = -sx * 0.5; return h; });
    const arms = [-1, 1].map((sx) => {
      const pivot = new THREE.Group(); pivot.position.set(sx * DEMON_R * 0.95, DEMON_R * 1.55, 0);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.24, 4, 8), red); arm.position.y = -0.14; pivot.add(arm);
      return pivot;
    });
    // Pitchfork in the right hand.
    const fork = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.75, 6), dark); fork.add(shaft);
    for (const dx of [-0.05, 0, 0.05]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.12, 6), this.#mat('#9AA0A8')); t.position.set(dx, 0.42, 0); fork.add(t); }
    fork.position.set(0, -0.28, 0.06); arms[1].add(fork);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.3, 8), dark); tail.position.set(0, DEMON_R * 0.7, -DEMON_R * 0.95); tail.rotation.x = -2.2;
    const glow = new THREE.PointLight('#FF3A1A', 0.9, 1.6, 1.6); glow.position.y = DEMON_R * 1.6;
    g.add(body, belly, head, ...eyes, ...horns, ...arms, tail, glow);
    g.userData = { arms, body, head };
    return g;
  }
  #scenery(hole, i) {
    // One island per world: green with trees, or charred rock over a sea of lava.
    for (const world of ['green', 'fire']) {
      const fl = hole.floor.filter((f) => worldOf(f.r[0]) === world);
      if (!fl.length) continue;
      const x0 = Math.min(...fl.map((f) => f.r[0])), z0 = Math.min(...fl.map((f) => f.r[1])), x1 = Math.max(...fl.map((f) => f.r[2])), z1 = Math.max(...fl.map((f) => f.r[3]));
      const onCourse = (x, z) => fl.some((f) => x > f.r[0] - 1.2 && x < f.r[2] + 1.2 && z > f.r[1] - 1.2 && z < f.r[3] + 1.2);
      this.#island(x0, z0, x1, z1, world === 'fire', onCourse, seeded(97 + i * 131 + (world === 'fire' ? 7 : 0)));
    }
  }
  #island(x0, z0, x1, z1, fire, onCourse, rnd) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2 + 7;
    const island = new THREE.Mesh(new THREE.CircleGeometry(R, 48), this.#mat(fire ? '#1E0C0C' : C.island));
    island.rotation.x = -Math.PI / 2; island.position.set(cx, -0.36, cz); island.receiveShadow = true;
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.92, 1.4, 48, 1, true), this.#mat(fire ? '#3A1210' : '#5B4636'));
    cliff.position.set(cx, -1.06, cz);
    this.course.add(island, cliff);
    if (fire) {
      const sea = new THREE.Mesh(new THREE.CircleGeometry(R + 30, 48), new THREE.MeshBasicMaterial({ color: '#FF4A0A' }));
      sea.rotation.x = -Math.PI / 2; sea.position.set(cx, -1.8, cz);
      this.course.add(sea);
    }
    for (let k = 0; k < 34; k++) {
      const a = rnd() * Math.PI * 2, d = R * (0.55 + rnd() * 0.4);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (onCourse(x, z)) continue; // keep off the course
      if (fire) {
        // Black rock spikes with a faint glow.
        const h = 0.5 + rnd() * 1.2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18 + rnd() * 0.2, h, 6), new THREE.MeshStandardMaterial({ color: '#1A0E10', emissive: '#FF3A0A', emissiveIntensity: 0.15, roughness: 0.6 }));
        spike.position.set(x, -0.36 + h / 2, z); spike.rotation.z = (rnd() - 0.5) * 0.4; spike.castShadow = true;
        this.course.add(spike);
        continue;
      }
      if (rnd() < 0.75) {
        const s = 0.7 + rnd() * 0.8;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.12 * s, 0.6 * s, 8), this.#mat(C.trunk));
        trunk.position.set(x, -0.36 + 0.3 * s, z); trunk.castShadow = true;
        const col = C.leaves[Math.floor(rnd() * C.leaves.length)];
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.55 * s, 1.2 * s, 9), this.#mat(col));
        top.position.set(x, -0.36 + 1.1 * s, z); top.castShadow = true;
        const top2 = new THREE.Mesh(new THREE.ConeGeometry(0.4 * s, 0.9 * s, 9), this.#mat(col));
        top2.position.set(x, -0.36 + 1.6 * s, z); top2.castShadow = true;
        this.course.add(trunk, top, top2);
      } else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2 + rnd() * 0.25), this.#mat(C.rock));
        rock.position.set(x, -0.3, z); rock.rotation.set(rnd() * 3, rnd() * 3, 0); rock.castShadow = true;
        this.course.add(rock);
      }
    }
  }
  #ball(uid, color) {
    let m = this.balls.get(uid);
    if (!m) {
      m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.35 }));
      m.castShadow = true;
      this.scene.add(m); this.balls.set(uid, m);
    }
    return m;
  }
  #makeArrow() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 1), new THREE.MeshBasicMaterial({ color: C.flag }));
    shaft.position.z = 0.5;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 12), new THREE.MeshBasicMaterial({ color: C.flag }));
    head.rotation.x = Math.PI / 2;
    g.add(shaft, head); g.visible = false; g.userData = { shaft, head };
    return g;
  }
  #myTurn() {
    const t = this.table;
    return t?.phase === 'playing' && t.turn === this.me && !this.anim && this.now() >= t.turnAt - 50;
  }
  // Ball position on screen plane y: where the pointer touches the course.
  #pointerOnGround(e, y) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }
  #bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      if (!this.#myTurn()) return;
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      this.aim = { power: 0, angle: 0, x: e.clientX, y: e.clientY };
      this.#aimAt(e);
    });
    el.addEventListener('pointermove', (e) => { if (this.aim) this.#aimAt(e); });
    const release = (e) => {
      if (!this.aim) return;
      const { angle, power } = this.aim;
      this.aim = null; this.arrow.visible = false; this.dirty = true;
      if (power >= 0.05 && this.#myTurn()) this.#shoot(angle, power);
    };
    el.addEventListener('pointerup', release);
    // Let go anywhere (outside the course, over the controls): the window hears it too.
    this.onUp = (e) => release(e); window.addEventListener('pointerup', this.onUp); window.addEventListener('mouseup', this.onUp);
    el.addEventListener('pointercancel', () => { this.aim = null; this.arrow.visible = false; this.dirty = true; });
    el.addEventListener('click', (e) => e.stopPropagation()); // a click on the course never toggles the tile focus
    // Mouse wheel: turn the camera around the ball (to look past a wall or around a bend).
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.aim) return; this.camYaw += Math.max(-0.12, Math.min(0.12, e.deltaY * 0.0015)); this.dirty = true; }, { passive: false }); // gentle: a touchpad sends many small steps
  }
  // My stroke leaves now: the same physics as the server, from the moment the mouse was let go.
  #shoot(angle, power) {
    const st = this.#state(), ball = st?.balls[this.me];
    if (!ball) return;
    const at = Math.round(this.now());
    const others = st.order.filter((u) => u !== this.me && !st.balls[u].gone && !st.balls[u].done).map((u) => ({ id: u, pos: st.balls[u].pos }));
    const r = simulate(courseOf(st).holes[st.hole], ball.pos, angle, power, at, others);
    this.anim = { uid: this.me, hole: st.hole, traj: r.traj, events: r.events, others: r.others, startMs: at, strokes: (ball.strokes[st.hole] || 0) + 1, result: r.result, played: 0, sounded: false, local: true };
    this.camYaw = 0; this.dirty = true;
    Promise.resolve(this.onShot(angle, power, at)).then((ok) => {
      if (ok === false && this.anim?.local && this.anim.startMs === at) { this.anim = null; this.dirty = true; this.camMoving = true; }
    });
  }
  #aimAt(e) {
    const st = this.#state(), ball = st?.balls[this.me];
    if (!ball) return;
    const hole = courseOf(st).holes[st.hole];
    const by = (heightAt(hole, ball.pos[0], ball.pos[1]) ?? 0) + BALL_R;
    // Slingshot: drag anywhere, the shot goes opposite to the drag. Direction from the drag on the
    // course plane, strength from the drag on screen (40% of the view height = full power).
    const p0 = this.#pointerOnGround({ clientX: this.aim.x, clientY: this.aim.y }, by), p = this.#pointerOnGround(e, by);
    if (!p || !p0) return;
    const dx = p0.x - p.x, dz = p0.z - p.z;
    const px = Math.hypot(e.clientX - this.aim.x, e.clientY - this.aim.y);
    this.aim.power = Math.min(1, px / (this.host.clientHeight * 0.4));
    if (Math.hypot(dx, dz) > 0.001) this.aim.angle = Math.atan2(dx, dz);
    const a = this.arrow;
    a.visible = this.aim.power >= 0.05;
    a.position.set(ball.pos[0], by, ball.pos[1]);
    a.rotation.y = this.aim.angle;
    const len = 0.4 + this.aim.power * 2.2;
    a.userData.shaft.scale.z = len; a.userData.shaft.position.z = len / 2;
    a.userData.head.position.z = len;
    const col = new THREE.Color(C.flag).lerp(new THREE.Color('#FF5C61'), this.aim.power);
    a.userData.shaft.material.color = col; a.userData.head.material.color = col;
    this.dirty = true;
  }
  #loop(ts) {
    this.raf = requestAnimationFrame((t) => this.#loop(t));
    // Off the page (the user went to a text channel): free the WebGL context; the stage makes a new one.
    if (!this.host.isConnected) { this.destroy(); this.onGone?.(this); return; }
    if (document.hidden) return;
    while (this.banners.length && this.banners[0].at <= this.now()) {
      const b = this.banners.shift();
      if (this.now() - b.at > 3000) continue; // stale (the window was hidden): never a burst of old sounds
      this.#banner(b.text, b.kind);
      if (b.sound) sfx(b.sound, this.volume);
    }
    const alive = this.spinners.length > 0 || !!(this.fx && (this.fx.lava.length || this.fx.portals.length || this.fx.sliders.length || this.fx.embers));
    const busy = !!this.anim || !!this.aim || alive || this.camMoving || this.banners.length > 0;
    // Idle with nothing moving: draw only when something changed. Spinners alone: 30 fps.
    if (!busy && !this.dirty) return;
    if (!this.anim && !this.aim && !this.camMoving && alive && ts - (this.lastDraw || 0) < 33) return;
    this.lastDraw = ts;
    this.dirty = false;
    this.#frame();
  }
  #frame() {
    const st = this.#state(), t = this.table;
    if (!st || !t) return;
    const holeI = this.#shownHole();
    if (holeI !== this.holeIdx) this.#buildHole(holeI);
    const hole = courseOf(st).holes[holeI], now = this.now();
    for (const { s, blade } of this.spinners) blade.rotation.y = -spinnerAngle(s, now);
    const fx = this.fx || {};
    const sec = now / 1000;
    for (const tex of fx.lava || []) { tex.offset.set(sec * 0.05, sec * 0.03); }
    for (const tex of fx.boosts || []) tex.offset.y = -sec * 1.2;
    for (const d of fx.portals || []) d.rotation.z = -sec * 2.4;
    for (const o of fx.sliders || []) { const [ox, oz] = sliderOffset(o.sl, now); o.block.position.set(o.cx + ox, o.y, o.cz + oz); }
    for (const o of fx.demons || []) {
      const [x, z, vx, vz] = demonAt(o.d, now), u = o.g.userData;
      o.g.position.set(x, o.y + Math.abs(Math.sin(sec * 6)) * 0.03, z);
      if (vx || vz) o.g.rotation.y = Math.atan2(vx, vz);
      // Arms up when a ball comes near (it's about to swat it); a lazy swing while walking.
      const near = [...this.balls.values()].some((m) => m.visible && Math.hypot(m.position.x - x, m.position.z - z) < 0.9);
      const lift = near ? -2.2 : 0;
      u.arms.forEach((a, k) => { a.rotation.x += ((lift + Math.sin(sec * 6 + k * Math.PI) * 0.35) - a.rotation.x) * 0.3; });
      u.head.rotation.z = Math.sin(sec * 3) * 0.12;
    }
    for (const o of fx.flames || []) { const k = 0.85 + 0.25 * Math.sin(sec * 9 + o.ph) + 0.1 * Math.sin(sec * 23 + o.ph); o.flame.scale.set(1, k, 1); }
    if (fx.embers) {
      const a = fx.embers.geometry.attributes.position, dt = Math.min(0.1, (now - (this.lastFx || now)) / 1000);
      for (let k = 0; k < a.count; k++) { let y = a.getY(k) + dt * (0.35 + (k % 7) * 0.08); if (y > 3) y = 0; a.setY(k, y); }
      a.needsUpdate = true;
    }
    this.lastFx = now;
    // Balls: everyone still on this hole at their spot; the stroke in flight follows its trajectory.
    const seen = new Set();
    let focus = null;
    this.marker.visible = false;
    // A trajectory frame at time f (30 per second): interpolated, except across a portal jump (4th value).
    const at = (tr, f) => {
      const k = Math.min(tr.length - 1, Math.floor(f)), k2 = Math.min(tr.length - 1, k + 1), u = f - Math.floor(f);
      const p = tr[k], q = tr[k2], w = q[3] ? 0 : u;
      return [(p[0] + (q[0] - p[0]) * w) / 1000, (p[1] + (q[1] - p[1]) * w) / 1000, (p[2] + (q[2] - p[2]) * w) / 1000];
    };
    const animF = this.anim ? Math.max(0, ((now - this.anim.startMs) / 1000) * 30) : 0;
    if (this.anim) {
      const lens = [this.anim.traj.length, ...Object.values(this.anim.others || {}).map((o) => o.traj.length)];
      if (animF >= Math.max(...lens) + 12) { this.anim = null; this.dirty = true; this.camMoving = true; } // a beat at the end, then the camera goes to the next ball
    }
    st.order.forEach((uid, i) => {
      const b = st.balls[uid];
      const m = this.#ball(uid, BALL_COLORS[i % BALL_COLORS.length]);
      seen.add(uid);
      const knocked = this.anim?.others?.[uid];
      if (knocked && this.anim.hole === holeI) {
        // Hit by the stroke in flight: follows its own trajectory (into the cup, or back if it burned).
        const [x, y, z] = at(knocked.traj, animF);
        m.position.set(x, y, z); m.visible = !b.gone;
        return;
      }
      if (this.anim && this.anim.uid === uid) {
        const tr = this.anim.traj, f = animF;
        if (!this.anim.sounded && now >= this.anim.startMs) { this.anim.sounded = true; sfx('stroke', this.volume, 0.5 + (Math.hypot(tr[1]?.[0] - tr[0][0], tr[1]?.[2] - tr[0][2]) || 0) / 400); }
        const evs = this.anim.events || [];
        while (this.anim.played < evs.length && evs[this.anim.played].f <= f) {
          const e = evs[this.anim.played++];
          if (e.k === 'cup') {
            const ace = this.anim.strokes === 1;
            sfx(ace ? 'ace' : 'cup', this.volume);
            const pts = holePoints(this.anim.strokes || 1, true);
            this.#banner(ace ? `Na primeira! +${pts}` : `Buraco! +${pts}`, 'cup');
          } else {
            if (e.k === 'demon') this.#banner('O demônio rebateu!', 'demon');
            sfx(e.k, this.volume, e.v / 4);
          }
        }
        const [x, y, z] = at(tr, f);
        m.position.set(x, y, z);
        m.visible = true; focus = m.position;
        return;
      }
      // Every ball still on this hole stays on the green (owner, 09/10: so they can be hit); a ball that
      // holed out or left the match goes. During a stroke on the previous hole, the next hole's balls wait.
      const onHole = !this.anim || this.anim.hole === st.hole;
      m.visible = t.phase === 'playing' && !b.gone && !b.done && onHole;
      m.position.set(b.pos[0], (heightAt(hole, b.pos[0], b.pos[1]) ?? 0) + BALL_R, b.pos[1]);
      if (m.visible && uid === t.turn && !this.anim) { this.marker.visible = true; this.marker.position.set(m.position.x, m.position.y - BALL_R + 0.006, m.position.z); }
      if (uid === t.turn && !focus) focus = m.position;
    });
    for (const [uid, m] of this.balls) if (!seen.has(uid)) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); this.balls.delete(uid); }
    // Camera: behind the ball in play, looking towards the cup, eased.
    // While aiming the camera holds still: turning it with the aim changed the aim itself and spun
    // round and round (owner, 08/10). Only the arrow moves; the camera follows the ball afterwards.
    if (focus && !this.aim) {
      let dir;
      if (this.anim) {
        const tr = this.anim.traj, k = Math.min(tr.length - 1, Math.floor(animF));
        let j = Math.max(0, k - 8);
        for (let q = k; q > j; q--) if (tr[q][3]) { j = q; break; } // not across a portal
        dir = new THREE.Vector3(tr[k][0] - tr[j][0], 0, tr[k][2] - tr[j][2]);
        if (dir.lengthSq() < 4) dir = this.lastDir ? this.lastDir.clone() : new THREE.Vector3(hole.cup[0] - focus.x, 0, hole.cup[1] - focus.z);
      }
      else { const tg = this.#target(hole, focus.x, focus.z); dir = new THREE.Vector3(tg[0] - focus.x, 0, tg[1] - focus.z); }
      if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
      this.lastDir = dir.clone();
      dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.camYaw);
      const want = new THREE.Vector3(focus.x - dir.x * 2.9, focus.y + 2.7, focus.z - dir.z * 2.9);
      const look = new THREE.Vector3(focus.x + dir.x * 1.2, focus.y, focus.z + dir.z * 1.2);
      const k = this.anim ? 0.2 : 0.1;
      // Through a portal (another world or far away): cut to the ball, don't fly across the void.
      if (worldOf(focus.x) !== worldOf(this.camLook.x) || this.camLook.distanceTo(look) > 12) {
        this.camPos.copy(want); this.camLook.copy(look);
        if (this.shownWorld) this.#flash(worldOf(focus.x));
      }
      this.camPos.lerp(want, k); this.camLook.lerp(look, k);
      this.camMoving = this.camPos.distanceToSquared(want) > 0.0004;
    } else if (!this.aim) this.camMoving = false;
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    // Only the world the camera is in is drawn, with its own sky and fog; balls in the other world hide.
    const world = worldOf(this.camLook.x);
    if (world !== this.shownWorld) {
      this.shownWorld = world;
      if (this.worlds) { this.worlds.green.visible = world === 'green'; this.worlds.fire.visible = world === 'fire'; }
      const inFire = world === 'fire';
      this.host.classList.toggle('fire', inFire); this.scene.fog.color.set(inFire ? '#3A0E10' : C.fog);
    }
    for (const m of this.balls.values()) if (m.visible && worldOf(m.position.x) !== world) m.visible = false;
    if (this.marker.visible && worldOf(this.marker.position.x) !== world) this.marker.visible = false;
    // A wall between the camera and the ball goes see-through.
    if (focus) {
      const to = new THREE.Vector3().subVectors(focus, this.camPos), dist = to.length();
      this.ray.set(this.camPos, to.normalize()); this.ray.far = dist - 0.05;
      const hit = new Set(this.ray.intersectObjects(this.walls, false).map((x) => x.object));
      for (const w of this.walls) w.material.opacity = hit.has(w) ? 0.28 : 1;
      this.ray.far = Infinity;
    }
    this.sun.position.set(this.camLook.x - 6, 12, this.camLook.z - 4); this.sun.target.position.copy(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }
}
