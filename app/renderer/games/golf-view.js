// Minigolf in 3D (plan .specs/planos/joguinhos.md): draws the course with three.js and animates
// the trajectories the server returns; the app has no physics. Loaded only when a golf table opens.
// The player on turn aims by pulling back from the ball and letting go (slingshot): onShot(angle, power).
import * as THREE from '../vendor/three.module.min.js';
import { COURSE, heightAt, spinnerAngle, BALL_R, CUP_R } from './golf-course.js';

export const BALL_COLORS = ['#FFFFFF', '#FFD23F', '#5BC0EB', '#FF7AB6'];
const C = { grass: '#46B85C', grass2: '#3FA853', dirt: '#2A2F3A', wall: '#C98A4B', wallTop: '#E3A866', post: '#FF5C61', blade: '#F4F5F7', flag: '#C8F25A', cup: '#07080A', tee: '#DDE6D8', sky: '#151922' };

export class GolfView {
  constructor(host, { onShot, now, onGone }) {
    this.host = host; this.onShot = onShot; this.now = now; this.onGone = onGone; // now(): server time in ms
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(C.sky);
    this.scene.fog = new THREE.Fog(C.sky, 22, 45);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
    this.scene.add(new THREE.HemisphereLight('#DDEBFF', '#3A3020', 1.1));
    const sun = new THREE.DirectionalLight('#FFF4DD', 1.6);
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
    if (shot && key !== this.lastSeq) {
      this.lastSeq = key;
      if (this.now() < shot.startMs + (shot.traj.length / 30) * 1000 + 400) this.anim = { ...shot };
    }
    this.dirty = true;
  }
  destroy() {
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
    this.renderer.dispose(); this.renderer.domElement.remove();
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
    for (const o of [...this.course.children]) { this.course.remove(o); o.traverse((x) => { x.geometry?.dispose(); x.material?.dispose?.(); }); }
    this.spinners = [];
    const hole = COURSE.holes[i];
    this.holeIdx = i;
    // Floor: each piece as a slab whose top follows the surface (ramps are tilted quads).
    for (const [k, f] of hole.floor.entries()) {
      const [x0, z0, x1, z1] = f.r;
      const hAt = (x, z) => heightAt({ floor: [f] }, Math.min(x1, Math.max(x0, x)), Math.min(z1, Math.max(z0, z)));
      const top = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, hAt(x, z), z]);
      const pos = [], bot = -0.35;
      const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const [a, b, c, d] = top;
      quad(a, d, c, b); // top, facing up
      const lo = (p) => [p[0], bot, p[2]];
      quad(a, b, lo(b), lo(a)); quad(b, c, lo(c), lo(b)); quad(c, d, lo(d), lo(c)); quad(d, a, lo(a), lo(d));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.#mat(k % 2 ? C.grass2 : C.grass));
      m.material.side = THREE.DoubleSide;
      m.receiveShadow = true;
      this.course.add(m);
    }
    // Walls: wooden rails standing on the surface.
    for (const w of hole.walls) {
      const [ax, az, bx, bz] = w, len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const base = Math.max(heightAt(hole, ax, az) ?? 0, heightAt(hole, bx, bz) ?? 0, heightAt(hole, mx, mz) ?? 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len + 0.12, 0.22, 0.12), [this.#mat(C.wall), this.#mat(C.wall), this.#mat(C.wallTop), this.#mat(C.wall), this.#mat(C.wall), this.#mat(C.wall)]);
      m.position.set(mx, base + 0.11, mz);
      m.rotation.y = -Math.atan2(bz - az, bx - ax);
      m.castShadow = true; m.receiveShadow = true;
      this.course.add(m);
    }
    for (const p of hole.bumpers) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.3, 24), this.#mat(C.post));
      m.position.set(p.c[0], (heightAt(hole, p.c[0], p.c[1]) ?? 0) + 0.15, p.c[1]);
      m.castShadow = true;
      this.course.add(m);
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
    for (const t of hole.tunnels || []) {
      const [x0, z0, x1, z1] = t.r;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.2, 0.08, z1 - z0), this.#mat(C.wall));
      roof.position.set((x0 + x1) / 2, (heightAt(hole, (x0 + x1) / 2, (z0 + z1) / 2) ?? 0) + 0.45, (z0 + z1) / 2);
      roof.castShadow = true;
      this.course.add(roof);
    }
    const cy = heightAt(hole, hole.cup[0], hole.cup[1]) ?? 0;
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshBasicMaterial({ color: C.cup }));
    cup.rotation.x = -Math.PI / 2; cup.position.set(hole.cup[0], cy + 0.004, hole.cup[1]);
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
    // Camera starts behind the tee looking at the cup.
    this.camPos.set(hole.tee[0], ty + 4, hole.tee[1] - 4);
    this.camLook.set(hole.tee[0], ty, hole.tee[1] + 3);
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
      if (power >= 0.05 && this.#myTurn()) this.onShot(angle, power);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', () => { this.aim = null; this.arrow.visible = false; this.dirty = true; });
    el.addEventListener('click', (e) => e.stopPropagation()); // a click on the course never toggles the tile focus
  }
  #aimAt(e) {
    const st = this.#state(), ball = st?.balls[this.me];
    if (!ball) return;
    const hole = COURSE.holes[st.hole];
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
    const busy = !!this.anim || !!this.aim || this.spinners.length > 0 || this.camMoving;
    // Idle with nothing moving: draw only when something changed. Spinners alone: 30 fps.
    if (!busy && !this.dirty) return;
    if (!this.anim && !this.aim && !this.camMoving && this.spinners.length && ts - (this.lastDraw || 0) < 33) return;
    this.lastDraw = ts;
    this.dirty = false;
    this.#frame();
  }
  #frame() {
    const st = this.#state(), t = this.table;
    if (!st || !t) return;
    const holeI = this.#shownHole();
    if (holeI !== this.holeIdx) this.#buildHole(holeI);
    const hole = COURSE.holes[holeI], now = this.now();
    for (const { s, blade } of this.spinners) blade.rotation.y = -spinnerAngle(s, now);
    // Balls: everyone still on this hole at their spot; the stroke in flight follows its trajectory.
    const seen = new Set();
    let focus = null;
    st.order.forEach((uid, i) => {
      const b = st.balls[uid];
      const m = this.#ball(uid, BALL_COLORS[i % BALL_COLORS.length]);
      seen.add(uid);
      if (this.anim && this.anim.uid === uid) {
        const tr = this.anim.traj, f = Math.max(0, ((now - this.anim.startMs) / 1000) * 30);
        const k = Math.min(tr.length - 1, Math.floor(f)), k2 = Math.min(tr.length - 1, k + 1), u = f - Math.floor(f);
        const p = tr[k], q = tr[k2];
        m.position.set((p[0] + (q[0] - p[0]) * u) / 1000, (p[1] + (q[1] - p[1]) * u) / 1000, (p[2] + (q[2] - p[2]) * u) / 1000);
        m.visible = true; focus = m.position;
        if (f >= tr.length + 12) this.anim = null; // a beat at the end, then the next turn shows
        return;
      }
      const onHole = !this.anim || this.anim.hole === st.hole;
      m.visible = !b.gone && !(b.done && b.strokes[st.hole] != null && onHole && this.#inCup(b, hole)) && onHole;
      m.position.set(b.pos[0], (heightAt(hole, b.pos[0], b.pos[1]) ?? 0) + BALL_R, b.pos[1]);
      if (uid === t.turn && !focus) focus = m.position;
    });
    for (const [uid, m] of this.balls) if (!seen.has(uid)) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); this.balls.delete(uid); }
    // Camera: behind the ball in play, looking towards the cup, eased.
    if (focus) {
      const dir = new THREE.Vector3(hole.cup[0] - focus.x, 0, hole.cup[1] - focus.z);
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
      dir.normalize();
      const want = new THREE.Vector3(focus.x - dir.x * 3.2, focus.y + 2.4, focus.z - dir.z * 3.2);
      const look = new THREE.Vector3(focus.x + dir.x * 1.6, focus.y, focus.z + dir.z * 1.6);
      const k = this.anim ? 0.12 : 0.08;
      this.camPos.lerp(want, k); this.camLook.lerp(look, k);
      this.camMoving = this.camPos.distanceToSquared(want) > 0.0004;
    } else this.camMoving = false;
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.sun.position.set(this.camLook.x - 6, 12, this.camLook.z - 4); this.sun.target.position.copy(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }
  #inCup(b, hole) { return Math.hypot(b.pos[0] - hole.cup[0], b.pos[1] - hole.cup[1]) < 0.01 || b.done; }
}
