// Pool in 3D (plan .specs/planos/sinuca.md): table, numbered balls that roll, a real cue that pulls
// back and strikes, the ball in hand, and the shot played from the server's tracks (or, for the
// shooter, from the same physics run locally the moment the mouse is let go).
// Aim where the camera looks. One drag does ONE thing, decided by how it starts (13/10: aiming
// sideways with the hand drifting down struck the ball by accident): sideways first = only aim (let
// go never strikes); down first = pull the cue back (how far = power, sideways fine-tunes slowly,
// Shift = finer still), let go to strike. Back to the top, Esc or the right button cancel the pull.
// The camera sits behind the ball you strike and starts facing a ball you may hit; the mouse wheel,
// the arrow keys (Shift = fine) or a right-button drag turn it, up/down raise and lower it, and a click
// on a ball faces that one.
// While the balls roll, with the ball in hand and whenever it's a friend's turn it looks over the
// whole table; a friend's stroke shows their cue pulling back and striking before the balls move.
import * as THREE from '../vendor/three.module.min.js';
import { L, W, R, POCKETS, CUSHIONS, q } from './pool-table.js';
import { simulatePool, trackAt, strokeOf } from './pool-sim.js';
import { cueOf, placementOk, aimBall } from './pool-rules.js';
import { sfx } from './sfx.js';

const FPS = 15;
const WINDUP = 650; // ms of a friend's cue pulling back and striking before their balls move
const BALL = { 1: '#F2C21B', 2: '#1F4FC9', 3: '#D7262B', 4: '#5B2A86', 5: '#F07A12', 6: '#1E8A3E', 7: '#7A1F1F', 8: '#141414' };
export const KILLER_COLORS = ['#FFFFFF', '#FFD23F', '#5BC0EB', '#FF7AB6', '#9BE15D'];
const ballColor = (id) => (id === 0 ? '#F5F2E8' : id >= 21 ? KILLER_COLORS[id - 21] : BALL[id > 8 ? id - 8 : id]);

// A ball's skin: solid, stripe (white with a band) or the white; a number in a white circle.
function ballTexture(id) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d'), col = ballColor(id);
  const stripe = id >= 9 && id <= 15;
  g.fillStyle = stripe || id === 0 ? '#F5F2E8' : col; g.fillRect(0, 0, 256, 128);
  if (stripe) { g.fillStyle = col; g.fillRect(0, 36, 256, 56); }
  if (id !== 0) {
    const label = id >= 21 ? String(id - 20) : String(id);
    for (const cx of [64, 192]) {
      g.fillStyle = '#F5F2E8'; g.beginPath(); g.ellipse(cx, 64, 22, 26, 0, 0, 7); g.fill();
      g.fillStyle = '#141414'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, cx, 66);
    }
  } else { g.fillStyle = '#C8352E'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function clothTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#1C6B57'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 5000; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,20,10'},0.04)`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 3); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PoolView {
  constructor(host, { onShot, now, onGone, nameOf = (u) => u, volume = () => 0.6, once = () => true }) {
    Object.assign(this, { host, onShot, now, onGone, nameOf, volume, once });
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.append(this.renderer.domElement);
    this.bannerEl = document.createElement('div'); this.bannerEl.className = 'golf-banner'; host.append(this.bannerEl);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.02, 40);
    this.scene.add(new THREE.HemisphereLight('#FFF4E0', '#20140C', 0.9));
    // A pool-hall lamp over the table.
    const lamp = new THREE.SpotLight('#FFE9C4', 26, 6, 0.85, 0.5, 1.4);
    lamp.position.set(0, 2.2, 0); lamp.target.position.set(0, 0, 0); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024);
    this.scene.add(lamp, lamp.target);
    this.#buildTable();
    this.balls = new Map(); // id -> mesh
    this.cue = this.#makeCue(); this.scene.add(this.cue);
    this.guide = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.002, 1), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.55 }));
    this.guide.visible = false; this.scene.add(this.guide);
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshBasicMaterial({ color: '#FF5C61', transparent: true, opacity: 0.6 }));
    this.ghost.visible = false; this.scene.add(this.ghost);
    this.table = null; this.me = null; this.anim = null; this.lastSeq = null; this.aim = null; this.place = null; this.placed = null;
    this.seen = false; this.faced = null; this.orbit = null; this.keys = new Set(); this.fine = false; this.lastTs = 0; this.lift = 0.2;
    this.viewYaw = Math.PI / 2; this.camPos = new THREE.Vector3(-2.2, 1.2, 0); this.camLook = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.#bindInput();
    this.ro = new ResizeObserver(() => this.#resize()); this.ro.observe(host); this.#resize();
    this.dirty = true;
    this.raf = requestAnimationFrame((t) => this.#loop(t));
  }

  update(table, me) {
    const prevTurn = this.table?.turn;
    this.table = table; this.me = me;
    const st = this.#state();
    if (!st) return;
    const shot = st.shot, key = shot && table.matchId + ':' + shot.seq;
    const seen = this.seen; this.seen = true;
    if (shot && key !== this.lastSeq) {
      this.lastSeq = key;
      const mine = this.anim?.local && this.anim.seq === shot.seq, end = shot.startMs + (shot.frames / FPS) * 1000;
      const same = mine && JSON.stringify(this.anim.tracks) === JSON.stringify(shot.tracks);
      if (same) this.anim.local = false;
      else if (mine) this.anim = this.now() < end + 500 ? { ...shot, played: this.anim.played } : null;
      else if (this.now() < end + (seen && shot.uid !== this.me ? 10000 : 500)) {
        // A friend's stroke reaches here a little after it began on their PC: it plays from when it
        // arrives, after their cue pulls back and strikes, so whoever watches sees it whole. (A view
        // that just opened, or my own stroke echoed late, only catches up with what still rolls.)
        const s = seen && shot.uid !== this.me && strokeOf(shot.tracks?.[shot.cueId]);
        this.anim = s ? { ...shot, played: 0, startMs: Math.max(shot.startMs, this.now()) + WINDUP, strike: s } : { ...shot, played: 0 };
      }
    }
    // Notices for what just happened (once per session; not when the view is rebuilt).
    if (table.phase === 'playing' && table.turn !== prevTurn && (table.turnAt || 0) > this.now() - 5000 && this.once(`pturn:${table.matchId}:${st.shotSeq}:${table.turn}`)) {
      const at = Math.max(this.now(), table.turnAt || 0);
      if (st.shot?.foul) this.#queue(at - 400, `Falta: ${st.shot.foul}`, 'pass', 'pass');
      if (st.notice === 'tempo') this.#queue(at - 400, 'Tempo esgotado: falta', 'pass', 'pass');
      this.#queue(at, table.turn === me ? (st.ballInHand ? 'Sua vez: bola na mão' : 'Sua vez!') : `Vez de ${this.nameOf(table.turn)}`, table.turn === me ? 'mine' : 'turn', table.turn === me ? 'myTurn' : 'turn');
    }
    if (table.phase !== 'playing' && table.result && (table.result.at || 0) > this.now() - 10000 && this.once('pend:' + table.result.matchId)) {
      const w = table.result.winners.map((u) => this.nameOf(u)).join(' e ');
      this.#queue(this.now() + 1500, w ? `${w} venceu!` : 'Empate', 'win', 'win');
    }
    if (!this.#myTurn()) { this.placed = null; this.place = null; }
    // Each of my strokes starts facing the nearest ball I may hit (a sensible first aim).
    const turnKey = `${table.matchId}:${st.shotSeq}:${table.turn}`;
    if (table.phase === 'playing' && table.turn === me && turnKey !== this.faced) { this.faced = turnKey; this.#face(aimBall(st, me)); }
    this.dirty = true;
  }
  destroy() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); clearTimeout(this.bannerT); this.bannerEl.remove();
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey); window.removeEventListener('keyup', this.onKey); window.removeEventListener('blur', this.onBlur);
    this.scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
    this.renderer.dispose(); this.renderer.domElement.remove();
  }

  // Turns the camera (and the aim) towards a ball, from where the ball I strike is.
  #face(id) {
    const st = this.#state(), c = st && this.#cuePos(), p = st?.balls[id];
    if (!c || !p) return;
    this.viewYaw = this.aimAngle = Math.atan2(p[0] - c[0], p[1] - c[1]); this.dirty = true;
  }
  #ballAt(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = this.ray.intersectObjects([...this.balls.values()].filter((m) => m.visible), false)[0];
    return hit ? hit.object.userData.id : null;
  }
  #state() { const t = this.table; return t && (t.phase === 'playing' ? t.state : t.lastState); }
  #myTurn() { const t = this.table; return t?.phase === 'playing' && t.turn === this.me && !this.anim && this.now() >= (t.turnAt || 0) - 50; }
  #inHand() { const st = this.#state(); return this.#myTurn() && st.ballInHand && st.mode !== 'killer' && !this.placed; }
  #cuePos() {
    const st = this.#state(), id = cueOf(st, this.me);
    return this.placed && id === 0 ? this.placed : st.balls[id];
  }
  #queue(at, text, kind, sound) { (this.banners ||= []).push({ at, text, kind, sound }); this.banners.sort((a, b) => a.at - b.at); this.dirty = true; }
  #banner(text, kind) {
    const el = this.bannerEl; el.textContent = text; el.className = `golf-banner show ${kind}`;
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => { el.className = `golf-banner ${kind}`; }, kind === 'win' ? 4000 : 1600);
  }
  #resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }
  #mat(color, o = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o }); }
  #buildTable() {
    const g = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.12, W + 0.12), new THREE.MeshStandardMaterial({ map: clothTexture(), roughness: 0.95 }));
    cloth.rotation.x = -Math.PI / 2; cloth.receiveShadow = true; g.add(cloth);
    // Cushions: green rubber noses along the segments.
    const rubber = this.#mat('#165846', { roughness: 0.9 });
    for (const [ax, az, bx, bz] of CUSHIONS) {
      const len = Math.hypot(bx - ax, bz - az);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.05), rubber);
      const nx = -(bz - az) / len, nz = (bx - ax) / len; // push the box outwards from the cloth
      const out = Math.sign(((ax + bx) / 2) * nx + ((az + bz) / 2) * nz) || 1;
      m.position.set((ax + bx) / 2 + nx * out * 0.025, 0.02, (az + bz) / 2 + nz * out * 0.025);
      m.rotation.y = -Math.atan2(bz - az, bx - ax); m.castShadow = true; g.add(m);
    }
    // Wooden frame around.
    const wood = this.#mat('#6B3B1E', { roughness: 0.45, metalness: 0.05 }), FW = 0.14, FH = 0.07;
    for (const [w, d, x, z] of [[L + 2 * FW + 0.1, FW, 0, W / 2 + 0.05 + FW / 2], [L + 2 * FW + 0.1, FW, 0, -W / 2 - 0.05 - FW / 2], [FW, W + 0.1, L / 2 + 0.05 + FW / 2, 0], [FW, W + 0.1, -L / 2 - 0.05 - FW / 2, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, FH, d), wood); m.position.set(x, FH / 2 - 0.01, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    // Diamonds on the rails.
    const dia = new THREE.MeshBasicMaterial({ color: '#F2E6C8' });
    for (let k = 1; k < 8; k++) if (k !== 4) for (const zs of [1, -1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.008, 12), dia); d.rotation.x = -Math.PI / 2; d.position.set(-L / 2 + (k * L) / 8, FH - 0.009, zs * (W / 2 + 0.05 + FW / 2)); g.add(d); }
    for (let k = 1; k < 4; k++) for (const xs of [1, -1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.008, 12), dia); d.rotation.x = -Math.PI / 2; d.position.set(xs * (L / 2 + 0.05 + FW / 2), FH - 0.009, -W / 2 + (k * W) / 4); g.add(d); }
    // Pockets: dark holes with a leather rim.
    for (const p of POCKETS) {
      const hole = new THREE.Mesh(new THREE.CircleGeometry(p.r + 0.006, 28), new THREE.MeshBasicMaterial({ color: '#050505' }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(p.c[0], 0.002, p.c[1]); g.add(hole);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.01, 0.01, 8, 28), this.#mat('#2A1A10'));
      rim.rotation.x = -Math.PI / 2; rim.position.set(p.c[0], 0.012, p.c[1]); g.add(rim);
    }
    // Floor far below, dark, so the table floats in a pool hall.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), this.#mat('#1A1410', { roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.8; floor.receiveShadow = true; g.add(floor);
    this.scene.add(g);
  }
  #ball(id) {
    let m = this.balls.get(id);
    if (!m) {
      m = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshStandardMaterial({ map: ballTexture(id), roughness: 0.18, metalness: 0.05 }));
      m.castShadow = true; m.userData.last = null; m.userData.id = id;
      this.scene.add(m); this.balls.set(id, m);
    }
    return m;
  }
  // Moves a ball and turns it as if it rolled there.
  #placeBall(m, x, z, y = R) {
    const last = m.userData.last;
    if (last) {
      const dx = x - last[0], dz = z - last[1], d = Math.hypot(dx, dz);
      if (d > 1e-5 && d < 0.5) m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / R));
    }
    m.position.set(x, y, z); m.userData.last = [x, z];
  }
  #makeCue() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.014, 1.45, 16), this.#mat('#D9B07A', { roughness: 0.4 }));
    shaft.rotation.x = Math.PI / 2; shaft.position.z = -0.725; // the tip sits at the group's origin, the cue runs back along -z
    const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0142, 0.016, 0.45, 16), this.#mat('#2B1A12', { roughness: 0.35 }));
    butt.rotation.x = Math.PI / 2; butt.position.z = -1.25;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0065, 0.012, 12), this.#mat('#3A5BA8'));
    tip.rotation.x = Math.PI / 2; tip.position.z = -0.006;
    g.add(shaft, butt, tip); g.visible = false;
    return g;
  }
  #pointerOnTable(e, y = R) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }
  #bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.#myTurn()) return;
      e.stopPropagation(); el.setPointerCapture(e.pointerId);
      if (e.button === 2) {
        if (this.aim) { this.#cancelAim(); return; } // right button while pulling: no shot
        if (!this.#inHand()) this.orbit = { x: e.clientX };
        return;
      }
      if (this.#inHand()) { this.place = { ok: false }; this.#placeAt(e); return; }
      this.aim = { power: 0, angle: this.aimAngle ?? this.viewYaw, x: e.clientX, y: e.clientY, lx: e.clientX };
      this.#aimAt(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (this.orbit) { this.#turn(-(e.clientX - this.orbit.x) * 0.005); this.orbit.x = e.clientX; return; }
      if (this.place) return this.#placeAt(e);
      if (this.aim) this.#aimAt(e);
    });
    const release = (e) => {
      if (this.orbit) { this.orbit = null; return; }
      if (this.place) {
        const p = this.place; this.place = null;
        if (p.ok) { this.placed = p.pos; this.ghost.visible = false; this.#face(aimBall(this.#state(), this.me, p.pos)); } // the white is down: now aim
        this.dirty = true; return;
      }
      if (!this.aim) return;
      const { angle, power, moved, mode } = this.aim;
      this.aim = null; this.dirty = true;
      if (mode === 'shoot' && power >= 0.04 && this.#myTurn()) return this.#shoot(angle, power);
      this.cue.visible = !!this.#myTurn();
      // A click on a ball without dragging: face it.
      const id = !moved && e?.clientX != null ? this.#ballAt(e) : null;
      if (id != null && id !== cueOf(this.#state(), this.me)) this.#face(id);
    };
    el.addEventListener('pointerup', release);
    this.onUp = (e) => release(e); window.addEventListener('pointerup', this.onUp);
    el.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.aim) return; this.#turn(Math.max(-0.12, Math.min(0.12, e.deltaY * 0.0015))); }, { passive: false });
    // Arrow keys while held: left/right turn the camera (Shift = slowly, for the fine aim), up/down
    // raise and lower it; never while typing.
    this.onKey = (e) => {
      if (e.key === 'Escape' && e.type === 'keydown' && this.aim) { e.preventDefault(); e.stopImmediatePropagation(); this.#cancelAim(); return; }
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      if (e.type === 'keyup') { this.keys.delete(e.key); return; }
      const tg = e.target;
      if (tg?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg?.tagName || '')) return;
      if (!this.host.offsetParent || !this.#myTurn() || this.#inHand() || this.aim) return;
      e.preventDefault(); this.keys.add(e.key); this.fine = e.shiftKey; this.dirty = true;
    };
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKey); window.addEventListener('keyup', this.onKey); window.addEventListener('blur', this.onBlur);
  }
  #turn(d) { this.viewYaw += d; this.aimAngle = this.viewYaw; this.dirty = true; }
  // Ball in hand: the white follows the pointer over the cloth; red where it can't go.
  #placeAt(e) {
    const p = this.#pointerOnTable(e);
    if (!p) return;
    const pos = [q(p.x), q(p.z)], st = this.#state();
    const ok = placementOk(st, pos);
    this.place = { ok, pos };
    this.ghost.visible = true; this.ghost.position.set(pos[0], R, pos[1]);
    this.ghost.material.color.set(ok ? '#FFFFFF' : '#FF5C61'); this.ghost.material.opacity = ok ? 0.85 : 0.6;
    this.dirty = true;
  }
  // The first 10 px decide the drag: mostly down = 'shoot' (power from there on), otherwise 'aim'.
  // Aim: sideways turns it, about 9 degrees per 100 px, power stays 0. Shoot: down = power, sideways
  // fine-tunes at a quarter of that (Shift a quarter again).
  #aimAt(e) {
    const a = this.aim, dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (Math.hypot(dx, dy) > 6) a.moved = true;
    if (!a.mode && Math.hypot(dx, dy) > 10) a.mode = dy > Math.abs(dx) ? 'shoot' : 'aim';
    if (!a.mode) return;
    a.angle -= (e.clientX - a.lx) * (a.mode === 'shoot' ? 0.0004 : 0.0015) * (e.shiftKey ? 0.25 : 1); a.lx = e.clientX;
    a.power = a.mode === 'shoot' ? Math.min(1, Math.max(0, dy) / (this.host.clientHeight * 0.4)) : 0;
    this.viewYaw = this.aimAngle = a.angle;
    this.dirty = true;
  }
  // Pull given up (Esc, right button): the cue goes back to rest, the aim stays where it was.
  #cancelAim() {
    if (!this.aim) return;
    this.aimAngle = this.viewYaw = this.aim.angle;
    this.aim = null; this.dirty = true;
  }
  #shoot(angle, power) {
    const st = this.#state(), id = cueOf(st, this.me), pos = this.#cuePos();
    if (!pos) return;
    const at = Math.round(this.now());
    const balls = Object.fromEntries(Object.entries(st.balls).filter(([, p]) => p));
    balls[id] = pos;
    const r = simulatePool(balls, id, angle, power);
    this.anim = { local: true, uid: this.me, cueId: id, seq: st.shotSeq + 1, startMs: at, tracks: r.tracks, events: r.events, frames: r.frames, from: balls, pocketed: r.pocketed, played: 0, strike: { angle, power, at } };
    const cue = id === 0 && st.ballInHand ? pos : undefined;
    this.placed = null;
    Promise.resolve(this.onShot(angle, power, at, cue)).then((ok) => { if (ok === false && this.anim?.local && this.anim.startMs === at) { this.anim = null; this.dirty = true; } });
    this.dirty = true;
  }
  #loop(ts) {
    this.raf = requestAnimationFrame((t) => this.#loop(t));
    if (!this.host.isConnected) { this.destroy(); this.onGone?.(this); return; }
    const dt = Math.min(0.05, (ts - (this.lastTs || ts)) / 1000); this.lastTs = ts;
    if (document.hidden) return;
    if (this.keys.size) {
      if (!this.#myTurn() || this.aim) this.keys.clear();
      else {
        const k = (a) => (this.keys.has(a) ? 1 : 0), turn = k('ArrowLeft') - k('ArrowRight'), up = k('ArrowUp') - k('ArrowDown');
        if (turn) this.#turn(turn * (this.fine ? 0.25 : 1.4) * dt);
        if (up) { this.lift = Math.max(0, Math.min(1, this.lift + up * 0.9 * dt)); this.dirty = true; }
      }
    }
    while (this.banners?.length && this.banners[0].at <= this.now()) {
      const b = this.banners.shift();
      if (this.now() - b.at > 3000) continue;
      this.#banner(b.text, b.kind); if (b.sound) sfx(b.sound, this.volume);
    }
    const busy = !!this.anim || !!this.aim || !!this.place || this.camMoving || this.keys.size > 0 || (this.banners?.length > 0);
    if (!busy && !this.dirty) return;
    this.dirty = false;
    this.#frame();
  }
  #frame() {
    const st = this.#state(), t = this.table;
    if (!st || !t) return;
    const now = this.now(), seen = new Set();
    const f = this.anim ? ((now - this.anim.startMs) / 1000) * FPS : 0;
    if (this.anim && f > this.anim.frames + 8) { this.anim = null; this.camMoving = true; }
    // Sounds of the shot as it plays.
    if (this.anim) {
      const evs = this.anim.events || [];
      while (this.anim.played < evs.length && evs[this.anim.played].f <= f) {
        const e = evs[this.anim.played++];
        sfx(e.k === 'cue' ? 'stroke' : e.k === 'ball' ? 'post' : e.k === 'rail' ? 'wall' : 'cup', this.volume, e.v / 4);
      }
    }
    const pocketedAt = {};
    for (const p of this.anim?.pocketed || []) pocketedAt[p.id] = p.f;
    const from = this.anim?.from || {};
    const ids = new Set([...Object.keys(st.balls), ...Object.keys(from)]);
    for (const k of ids) {
      const id = Number(k), m = this.#ball(id); seen.add(id);
      let p = null, y = R;
      if (this.anim) {
        const tr = this.anim.tracks[id];
        if (tr) { p = trackAt(tr, f); if (pocketedAt[id] != null && f >= pocketedAt[id]) { y = R - Math.min(1, (f - pocketedAt[id]) / 4) * 3 * R; } }
        else p = from[id] || st.balls[id];
        if (pocketedAt[id] != null && f > pocketedAt[id] + 5) p = null;
      } else {
        p = st.balls[id];
        if (id === cueOf(st, this.me) && this.placed) p = this.placed;
        if (id === 0 && !p && this.place) p = null;
      }
      m.visible = !!p;
      if (p) this.#placeBall(m, p[0], p[1], y);
    }
    for (const [id, m] of this.balls) if (!seen.has(id)) { this.scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); this.balls.delete(id); }
    // The cue: behind the ball you strike, pulled back by the power; forward at the strike.
    const mine = this.#myTurn() && !this.#inHand();
    const cp = this.anim?.strike && f < 2 ? this.anim.from[this.anim.cueId] : mine ? this.#cuePos() : null;
    if (cp) {
      const ang = this.anim?.strike ? this.anim.strike.angle : this.aim ? this.aim.angle : this.aimAngle ?? this.viewYaw;
      let pull = this.aim ? 0.03 + this.aim.power * 0.28 : 0.03;
      if (this.anim?.strike) {
        // A friend's wind-up (f < 0): pulls back to their power, then strikes; then the follow-through.
        const u = 1 + ((f / FPS) * 1000) / WINDUP, back = 0.28 * this.anim.strike.power;
        pull = f >= 0 ? Math.max(0, 0.02 - (f / 2) * 0.03) : 0.03 + back * (u < 0.75 ? 1 - (1 - u / 0.75) ** 2 : 1 - (u - 0.75) / 0.25);
      }
      this.cue.visible = true;
      this.cue.position.set(cp[0] - Math.sin(ang) * (R + pull), R + 0.012, cp[1] - Math.cos(ang) * (R + pull));
      this.cue.rotation.set(0, ang, 0); this.cue.rotateX(-0.08); // a little raised at the butt
      this.guide.visible = !this.anim || f < 0; const gl = 0.55;
      this.guide.position.set(cp[0] + Math.sin(ang) * (R + gl / 2), 0.002, cp[1] + Math.cos(ang) * (R + gl / 2));
      this.guide.rotation.set(0, ang, 0); this.guide.scale.z = gl;
    } else { this.cue.visible = false; this.guide.visible = false; }
    // Camera: behind the ball I strike on my turn (and through my strike); over the whole table
    // while balls roll, with the white in hand and while a friend plays.
    let want, look;
    const striking = this.anim && this.anim.uid === this.me && f <= 3;
    if (this.anim ? !striking : this.#inHand() || this.place || t.phase !== 'playing' || t.turn !== this.me) {
      // Over the whole table, a little tilted (straight down the view turns sideways), far enough
      // for the table's length to fit the tile's width.
      const hf = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect, vf = Math.tan((this.camera.fov * Math.PI) / 360);
      const d = Math.max((L / 2 + 0.25) / hf, (W / 2 + 0.3) / vf) * 1.02;
      want = new THREE.Vector3(0, d * 0.93, -d * 0.36); look = new THREE.Vector3(0, 0, 0.04);
    } else {
      const c = (striking ? this.anim.from[this.anim.cueId] : this.#cuePos()) || [0, 0];
      const ang = this.aim ? this.aim.angle : this.aimAngle ?? this.viewYaw;
      const back = 0.75 + this.lift * 0.85, up = 0.18 + this.lift * 1.2; // lift 0.2 = the old 0.92 back, 0.42 up
      want = new THREE.Vector3(c[0] - Math.sin(ang) * back, up, c[1] - Math.cos(ang) * back);
      look = new THREE.Vector3(c[0] + Math.sin(ang) * 0.6, 0, c[1] + Math.cos(ang) * 0.6);
    }
    // The camera follows the cue while aiming too (the aim no longer depends on where it looks from).
    const k = this.aim ? 0.25 : 0.12; this.camPos.lerp(want, k); this.camLook.lerp(look, k); this.camMoving = this.camPos.distanceToSquared(want) > 0.00002;
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }
}
