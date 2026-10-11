// Fighting game drawing (plan .specs/planos/jogo-luta.md): Canvas 2D at a fixed 1280x720, scaled to the
// element. Only reads the sim state; sounds and effects come from the sim's events, played once per
// (tick, event) so a rollback that replays a tick does not play them twice. Art comes from AssetsLuta
// (atlases, stage, generated texts and effect sheets).
import { fb, F, G, PH, ST, FP, STAGE_W, CAM_W, arte, pj, PJ, PJ_N } from './sim.js';
import { MOVES } from './golpes.js';

export const W = 1280, H = 720;
const ESCALA = W / CAM_W;              // world px -> screen px
const CHAO = 650;                      // floor line on screen
const FX_TICKS = 3;                    // effect sheets: 6 cells, 3 ticks each

const TEXTO_IMG = { 'SUPER!': 'super', 'LUTE!': 'lute', 'K.O.': 'ko', 'TEMPO!': 'tempo', 'ROUND 1': 'round-1', 'ROUND 2': 'round-2', 'ROUND FINAL': 'round-final', 'EMPATE': 'empate', 'PERFEITO!': 'perfeito' };

export class Tela {
  // assets: AssetsLuta already loaded for these fighters; mapa: stage id
  constructor(canvas, assets, slugs, nomes, mapa) {
    this.c = canvas; this.g = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    this.a = assets; this.slugs = slugs; this.nomes = nomes || slugs; this.mapa = mapa;
    this.camX = STAGE_W / 2;
    this.efeitos = [];
    this.vistos = new Set();
    this.caixas = false;
    this.texto = null;
    this.tremor = 0;
  }

  // events from the sim; `f` (tick) dedupes replays
  eventos(lista, som) {
    if (som) this.somFn = som;
    for (const e of lista) {
      const k = `${e.f}:${e.t}:${e.p ?? ''}:${e.m ?? ''}`;
      if (this.vistos.has(k)) continue;
      this.vistos.add(k);
      if (this.vistos.size > 600) this.vistos = new Set([...this.vistos].slice(-300));
      if (e.t === 'acerto') {
        const forte = e.dano > 60 || e.ko;
        const proprio = MOVES[e.m]?.proj?.impacto;          // a special's own splash (water, chemicals, mud)
        if (proprio) this.efeitos.push({ fx: proprio, x: e.x / FP, y: e.y / FP, t: 0, k: 0.6, luz: proprio.includes('explosao') });
        this.efeitos.push({ fx: forte ? 'comum/impacto-forte' : 'comum/impacto-leve', x: e.x / FP, y: e.y / FP, t: 0, k: forte ? 0.75 : 0.55, luz: true });
        if (forte) this.tremor = 8;
      }
      if (e.t === 'acerto' && e.combo >= 2) this.combo = { n: e.combo, p: e.p, ate: e.f + 70 };
      if (e.t === 'perfeito') this.perfeitoEm = e.f + 50;
      if (e.t === 'sem-mana') (this.semMana ||= [0, 0])[e.p] = e.f + 24;
      if (e.t === 'bloqueio') this.efeitos.push({ fx: 'comum/bloqueio', x: e.x / FP, y: e.y / FP, t: 0, k: 0.5, luz: true });
      if (e.t === 'chao' || e.t === 'pousou') this.efeitos.push({ fx: 'comum/poeira', x: (this.ultimoX?.[e.p] ?? 0), y: -40, t: 0, k: e.t === 'chao' ? 0.7 : 0.45, luz: false });
      if (e.t === 'super') { this.superAte = e.f + 40; this.efeitos.push({ fx: 'comum/super-ativacao', x: this.ultimoX?.[e.p] ?? 0, y: -200, t: 0, k: 0.9, luz: true }); }
      if (e.t === 'cine') { this.cineDe = e.f; this.superAte = 0; }
      if (e.t === 'choque') this.efeitos.push({ fx: 'comum/impacto-forte', x: e.x / FP, y: e.y / FP, t: 0, k: 0.6, luz: true });
      if (e.t === 'lute') this.mostrar('LUTE!', 50, e.f);
      if (e.t === 'ko') this.mostrar('K.O.', 110, e.f);
      if (e.t === 'tempo') this.mostrar('TEMPO!', 110, e.f);
      if (e.t === 'round') this.mostrar(e.n >= 3 ? 'ROUND FINAL' : `ROUND ${e.n}`, 80, e.f);
      if (som) som(e);
    }
  }
  // centered text, timed in sim ticks (a hidden window draws nothing, so drawn frames can't be the clock)
  mostrar(t, dur, desde) { this.texto = { t, dur, desde }; }

  desenhar(s) {
    const g = this.g;
    this.ultimoX = [s[fb(0) + F.X] / FP, s[fb(1) + F.X] / FP];
    const mid = (this.ultimoX[0] + this.ultimoX[1]) / 2;
    const alvo = Math.max(CAM_W / 2, Math.min(STAGE_W - CAM_W / 2, mid));
    this.camX += (alvo - this.camX) * 0.25;
    const ox = this.camX - CAM_W / 2;
    const sx = (x) => (x - ox) * ESCALA;
    g.save();
    if (this.tremor > 0) { g.translate((Math.random() - 0.5) * this.tremor, (Math.random() - 0.5) * this.tremor); this.tremor--; }
    // camera zoom: closer fighters, a bit closer camera (up to 22%), eased; zooming in around a point on screen
    // only shows less of what was already on screen, so the stage edges never show
    const dist = Math.abs(this.ultimoX[1] - this.ultimoX[0]);
    const cine = s[G.CINE] ? MOVES[s[G.CINE]].cine : null;
    const zAlvo = cine ? 1.32 : 1 + 0.22 * Math.max(0, Math.min(1, (700 - dist) / 450));
    this.zoom = (this.zoom ?? 1) + (zAlvo - (this.zoom ?? 1)) * 0.08;
    if (this.zoom > 1.001) { const px = sx(mid), py = CHAO - 160; g.translate(px, py); g.scale(this.zoom, this.zoom); g.translate(-px, -py); }

    // stage: art drawn over STAGE_W world px, floor line at 88% of the art height
    g.fillStyle = '#16121f'; g.fillRect(-20, -20, W + 40, H + 40);
    // a super with its own scene replaces the stage while it lasts
    let fundo = this.a.imgs[`cenarios/${this.mapa}.webp`];
    for (let p = 0; p < 2; p++) { const id = s[fb(p) + F.MOVE], m = id && s[fb(p) + F.ST] === ST.ATTACK ? MOVES[id] : null; if (m?.fundo && this.a.imgs[m.fundo]) fundo = this.a.imgs[m.fundo]; }
    if (cine?.cena.fundo && this.a.imgs[cine.cena.fundo]) fundo = this.a.imgs[cine.cena.fundo];
    if (fundo) {
      const k = (STAGE_W / fundo.width) * ESCALA;
      g.drawImage(fundo, -ox * ESCALA, CHAO - fundo.height * 0.88 * k, STAGE_W * ESCALA, fundo.height * k);
    }

    // super: the screen darkens for a moment
    if (this.superAte && s[G.FRAME] <= this.superAte) { g.fillStyle = 'rgba(10, 4, 20, 0.55)'; g.fillRect(-20, -20, W + 40, H + 40); }
    if (cine) this.cena(s, sx, cine);
    else {
      const ordem = s[fb(0) + F.ST] === ST.ATTACK ? [1, 0] : [0, 1];
      for (const p of ordem) { this.acessorio(s, p, sx, true); this.lutador(s, p, sx); this.acessorio(s, p, sx, false); }
    }
    this.projeteis(s, sx);
    if (this.caixas) this.desenharCaixas(s, sx);

    // effects (sheets of 6 cells, 512 px each, centered on the hit point)
    this.efeitos = this.efeitos.filter((e) => e.t < 6 * FX_TICKS);
    for (const e of this.efeitos) {
      const i = Math.min(5, (e.t / FX_TICKS) | 0) + 1;
      const im = this.fx(e.fx, i);
      if (im) {
        const t = 512 * e.k * ESCALA;
        g.save(); if (e.luz) g.globalCompositeOperation = 'lighter';
        g.drawImage(im, sx(e.x) - t / 2, CHAO + e.y * ESCALA - t / 2, t, t);
        g.restore();
      }
      e.t++;
    }
    g.restore();
    if (cine) this.cenaTela(s, cine);
    this.hud(s);
  }

  // ---- cinematic super: the scene of MOVES[id].cine.cena at its tick (drawing and sound only; the sim decides) ----
  cena(s, sx, c) {
    const g = this.g, f = s[G.CINEF], pa = s[G.CINEP], pv = 1 - pa, cn = c.cena;
    const a = fb(pa), v = fb(pv), face = s[a + F.FACE];
    const xa = s[a + F.X] / FP, xv = s[v + F.X] / FP;
    const ate = (lst, padrao) => { let r = padrao, t0 = 0; for (const [t, x, y] of lst || []) { if (t <= f) { r = y === undefined ? x : [x, y]; t0 = t; } else break; } return [r, f - t0]; };
    // scene sounds, once per scene start and beat
    for (const [t, nome] of cn.sons || []) {
      const k = `${this.cineDe}:${t}`;
      if (t <= f && f - t < 6 && !this.vistos.has(k)) { this.vistos.add(k); this.somFn?.({ t: 'cena-som', nome, p: pa, f: s[G.FRAME] }); }
    }
    g.fillStyle = 'rgba(8, 4, 18, 0.35)'; g.fillRect(-20, -20, W + 40, H + 40);
    const objetos = (cn.objetos || []).filter((o) => f >= o.de && f < o.ate);
    for (const o of objetos) if (o.atras) this.objetoCena(o, f, sx, xa, xv, face);
    const [tinta] = ate(cn.tinta, null);
    const desenhar = (p, mx, my, rot, clip) => {
      const b = fb(p), [acao, i] = arte(s, p);
      const x = sx(s[b + F.X] / FP) + mx * ESCALA, y = CHAO + my * ESCALA;
      g.save();
      if (clip) { g.beginPath(); g.rect(-20, -20, W + 40, CHAO + 26); g.clip(); }
      g.translate(x, y); if (rot) g.rotate(rot); if (s[b + F.FACE] < 0) g.scale(-1, 1);
      if (p === 1 && this.slugs[0] === this.slugs[1]) g.filter = 'hue-rotate(160deg) saturate(1.2)';
      if (p === pv && tinta && tinta[1] > 0) this.comTinta(g, s, p, acao, i, tinta[0], tinta[1]);
      else this.quadro(g, s, p, acao, i);
      g.restore();
    };
    // the victim moved by the scene's mode
    const [modo, tm] = ate(cn.vitima, 'normal');
    let mx = 0, my = 0, rot = 0, clip = false, esconde = false;
    if (modo === 'balanca') mx = Math.sin(tm * 0.22) * 110;
    else if (modo === 'gira') { my = -60; rot = tm * 0.45; }
    else if (modo === 'voa') { const u = Math.min(1, tm / 30); my = -Math.sin(u * Math.PI * 0.85) * 240; mx = face * u * 140; rot = face * tm * 0.3; }
    else if (modo === 'sobe') { const u = Math.min(1, tm / 50); my = -Math.sin(u * Math.PI) * 300; rot = face * u * Math.PI * 2; }
    else if (modo === 'afunda') { my = Math.min(150, tm * 4); clip = true; }
    else if (modo === 'escondido') esconde = true;
    else if (modo === 'acima' || modo === 'arremesso') {
      // held overhead like a barbell, bobbing with the reps; then thrown back to its place
      const [, ai] = arte(s, pa), sobe = ai % 2 === 0 ? 0 : 50;
      const ax = xa - xv, ay = -360 + sobe;
      if (modo === 'acima') { mx = ax; my = ay; rot = -face * Math.PI / 2; }
      else { const u = Math.min(1, tm / 25); mx = ax * (1 - u); my = ay * (1 - u) - Math.sin(u * Math.PI) * 160; rot = -face * (Math.PI / 2 + u * Math.PI * 3); }
    }
    const [escondeA] = ate(cn.esconderAtacante, 0);
    if (!escondeA) desenhar(pa, 0, -s[a + F.Y] / FP, 0, false);
    if (!esconde) desenhar(pv, mx, my, rot, clip);
    for (const o of objetos) if (!o.atras) this.objetoCena(o, f, sx, xa, xv, face);
  }

  objetoCena(o, f, sx, xa, xv, face) {
    const g = this.g, t = f - o.de, dur = o.ate - o.de;
    const prop = o.fx.endsWith('.webp');
    const im = prop ? this.a.imgs[`fx/${o.fx}`] : o.uma ? this.fx(o.fx, 1 + Math.min(5, (t / 4) | 0)) : this.arteFx(o.fx, t);
    if (!im) return;
    g.save(); if (o.luz) g.globalCompositeOperation = 'lighter';
    if (o.alvo === 'tela') {
      const k = Math.max(W / im.width, H / im.height) * (o.k || 1);
      g.globalAlpha = Math.max(0, Math.min(1, t / 8, (dur - t) / 8)) * (o.alfa ?? 1);
      g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
      g.restore(); return;
    }
    const base = o.alvo === 'a' ? xa : o.alvo === 'entre' ? (xa + xv) / 2 : xv;
    let x = sx(base) + (o.dx || 0) * face * ESCALA, y = CHAO + (o.dy || 0) * ESCALA;
    const ease = (u) => 1 - (1 - u) ** 3;
    if (o.anim === 'cai') { const u = Math.min(1, t / 12); y -= (1 - ease(u)) * 500 * ESCALA; }
    else if (o.anim === 'entra') { const u = Math.min(1, t / 15); x += (1 - ease(u)) * 700 * face * ESCALA; }
    else if (o.anim === 'atravessa') { const u = t / dur; x += (-500 + 1500 * u) * face * ESCALA; }
    else if (o.anim === 'arco') { const u = Math.min(1, t / dur); x = sx(xa + (xv - xa) * u); y -= Math.sin(u * Math.PI) * 220 * ESCALA; }
    const w = (prop ? im.width : 512) * o.k * ESCALA, h = (prop ? im.height : 512) * o.k * ESCALA;
    g.globalAlpha = o.alfa ?? 1;
    g.translate(x, y); if (face < 0) g.scale(-1, 1);
    if (o.anim === 'arco') g.rotate(t * 0.4);
    g.drawImage(im, -w / 2, -h / 2, w, h);
    g.restore();
  }

  // the victim tinted (ink, mud, make-up): drawn on a scratch canvas, colored over its own pixels only
  comTinta(g, s, p, acao, i, cor, alfa) {
    const c = (this.tintaC ||= document.createElement('canvas'));
    c.width = 900; c.height = 900;
    const t = c.getContext('2d');
    t.setTransform(1, 0, 0, 1, 450, 700);
    this.quadro(t, s, p, acao, i);
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-atop'; t.globalAlpha = alfa; t.fillStyle = cor; t.fillRect(0, 0, 900, 900);
    t.globalCompositeOperation = 'source-over'; t.globalAlpha = 1;
    g.drawImage(c, -450, -700);
  }

  // over the world: letterbox bars, the captions and the system window
  cenaTela(s, c) {
    const g = this.g, f = s[G.CINEF], cn = c.cena;
    const barra = Math.max(0, Math.min(1, f / 10, (c.dur - f) / 10)) * 54;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, barra); g.fillRect(0, H - barra, W, barra);
    const ultimo = (lst, dur) => { let r = null; for (const it of lst || []) if (it[0] <= f && f - it[0] < dur) r = it; return r; };
    const fala = ultimo(cn.falas, 60);
    if (fala) {
      const t = f - fala[0], esc = t < 8 ? 0.85 + 0.15 * (1 - (1 - t / 8) ** 3) : 1, alfa = Math.max(0, Math.min(1, (60 - t) / 10));
      const tam = fala[1].length > 18 ? 58 : 76;
      g.save(); g.globalAlpha = alfa; g.translate(W / 2, 236); g.scale(esc, esc); g.rotate(-0.03);
      g.font = `800 ${tam}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#140a1e'; g.strokeText(fala[1], 0, 0);
      g.fillStyle = '#ffd23f'; g.fillText(fala[1], 0, 0); g.restore();
    }
    const jan = ultimo(cn.janela, 70);
    if (jan) {
      const t = f - jan[0], alfa = Math.max(0, Math.min(1, t / 6, (70 - t) / 10));
      g.save(); g.globalAlpha = alfa; g.font = '700 30px "Barlow Condensed", sans-serif';
      const w = g.measureText(jan[1]).width + 60, x = (W - w) / 2, y = 150;   // under the clock and the super bars
      g.fillStyle = 'rgba(10, 30, 70, 0.88)'; g.fillRect(x, y, w, 58);
      g.strokeStyle = '#5ec8ff'; g.lineWidth = 3; g.strokeRect(x, y, w, 58);
      g.fillStyle = '#d8f1ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(jan[1], W / 2, y + 30); g.restore();
    }
  }

  // frame i (1-6) of an effect sheet at fx/<path>/<name>_0i.webp
  fx(path, i) { const nome = path.split('/').pop(); return this.a.imgs[`fx/${path}/${nome}_0${i}.webp`]; }
  // a move's art: a single prop image (path ending in .webp) or a 6-cell sheet animated by age t (4 ticks per cell)
  arteFx(path, t) { return path.endsWith('.webp') ? this.a.imgs[`fx/${path}`] : this.fx(path, 1 + (((t / 4) | 0) % 6)); }

  projeteis(s, sx) {
    const g = this.g;
    for (let i = 0; i < PJ_N; i++) {
      const q = pj(i);
      if (!s[q + PJ.ON]) continue;
      const d = MOVES[s[q + PJ.MOVE]].proj;
      if (!d.arte) continue;
      const im = this.arteFx(d.arte, s[q + PJ.T]);
      if (!im) continue;
      const k = d.k * ESCALA, w = (d.arte.endsWith('.webp') ? im.width : 512) * k, h = (d.arte.endsWith('.webp') ? im.height : 512) * k;
      const x = sx(s[q + PJ.X] / FP), y = CHAO + (d.dy - s[q + PJ.Y] / FP) * ESCALA;
      const face = s[q + PJ.VX] < 0 || (s[q + PJ.VX] === 0 && s[fb(s[q + PJ.DONO]) + F.FACE] < 0) ? -1 : 1;
      g.save(); g.translate(x, y); if (face < 0) g.scale(-1, 1);
      g.drawImage(im, -w / 2, -h / 2, w, h); g.restore();
    }
  }

  // art that comes with a move (the lasso, the horse, the super's sound wave), behind or in front of the fighter
  acessorio(s, p, sx, atras) {
    const b = fb(p), id = s[b + F.MOVE], m = id ? MOVES[id] : null, d = m?.acessorio;
    if (!d || !!d.atras !== atras || s[b + F.ST] !== ST.ATTACK) return;
    const f = s[b + F.STF];
    if (f < m.startup || f >= m.startup + m.active) return;
    const im = this.arteFx(d.fx, f);
    if (!im) return;
    const g = this.g, t = 512 * d.k * ESCALA, face = s[b + F.FACE];
    const x = sx(s[b + F.X] / FP) + d.dx * ESCALA * face, y = CHAO + (d.dy - s[b + F.Y] / FP) * ESCALA;
    g.save(); g.translate(x, y); if (face < 0) g.scale(-1, 1); if (d.luz) g.globalCompositeOperation = 'lighter';
    g.drawImage(im, -t / 2, -t / 2, t, t); g.restore();
  }

  lutador(s, p, sx) {
    const b = fb(p), [acao, i] = arte(s, p);
    const x = sx(s[b + F.X] / FP), y = CHAO - (s[b + F.Y] / FP) * ESCALA;
    const g = this.g;
    // shadow first
    g.save(); g.globalAlpha = 0.28; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(x, CHAO + 4, 100 * ESCALA, 10, 0, 0, Math.PI * 2); g.fill(); g.restore();
    g.save();
    g.translate(x, y);
    if (s[b + F.FACE] < 0) g.scale(-1, 1);
    if (p === 1 && this.slugs[0] === this.slugs[1]) g.filter = 'hue-rotate(160deg) saturate(1.2)';  // mirror match: alternate palette
    if (s[b + F.INVUL] > 0 && (s[G.FRAME] & 2)) g.globalAlpha = 0.6;
    this.quadro(g, s, p, acao, i);
    g.restore();
  }

  // a frame, or a stand-in while the cinematic's sheets are not generated yet (the old super, the hit reactions)
  quadro(g, s, p, acao, i) {
    const slug = this.slugs[p];
    if (this.a.desenharQuadro(g, slug, acao, i, ESCALA)) return;
    if (acao.startsWith('super2-')) this.a.desenharQuadro(g, slug, MOVES[s[G.CINE]]?.velha || 'idle', i, ESCALA);
    else if (acao === 'dano-super') this.a.desenharQuadro(g, slug, ...[['defesa-dano', 3], ['defesa-dano', 4], ['defesa-dano', 5], ['defesa-dano', 5], ['nocaute', 3], ['nocaute', 1]][i], ESCALA);
  }

  desenharCaixas(s, sx) {
    const g = this.g;
    for (let p = 0; p < 2; p++) {
      const b = fb(p), [acao, i] = arte(s, p), q = this.dados?.[p]?.quadros[acao]?.[i];
      if (!q) continue;
      const face = s[b + F.FACE], px = s[b + F.X] / FP, py = s[b + F.Y] / FP;
      for (const [tipo, cor] of [['hurt', '#3ddc84'], ['hit', '#ff4d4d']]) {
        for (const [x, y, w, h] of q[tipo] || []) {
          const x0 = face > 0 ? x : -(x + w);
          g.strokeStyle = cor; g.lineWidth = 2;
          g.strokeRect(sx(px + x0), CHAO + (y - py) * ESCALA, w * ESCALA, h * ESCALA);
        }
      }
      const pw = this.dados[p].pushW;
      g.strokeStyle = '#4da3ff'; g.strokeRect(sx(px - pw / 2), CHAO - 40 - py * ESCALA, pw * ESCALA, 40);
    }
  }

  // HUD with the generated art (frame, portrait slot, super segments, clock); measured interiors in art px:
  // health frame 2172x421: portrait circle center (220, 210) r 115, bar 380-1980 x 143-279;
  // super frame 1532x225: segments [112-520] [565-968] [1013-1420] x 61-166; clock 1243x849: circle center (621, 435).
  hudArte(s) {
    const g = this.g, A = this.a.imgs;
    const fv = A['ui/hud-barra-vida.webp'], fs = A['ui/hud-barra-super.webp'], fr = A['ui/hud-relogio.webp'];
    if (!fv || !fs || !fr) return false;
    const kv = 560 / fv.width, ks = 300 / fs.width, kr = 150 / fr.width;
    for (let p = 0; p < 2; p++) {
      const b = fb(p), x0 = p ? W - 14 - 560 : 14, y0 = 6;
      const espelho = (x, w) => (p ? x0 + (fv.width - x - w) * kv : x0 + x * kv);
      // bar fill under the frame (drains toward the center), red trail of the recent damage
      const vida = Math.max(0, s[b + F.HP] / (this.vidaMax?.[p] || 1000));
      this.rastro ||= [1, 1];
      this.rastro[p] = Math.max(vida, this.rastro[p] - 0.006);
      const bx = espelho(380, 1600), bw = 1600 * kv, by = y0 + 143 * kv, bh = 136 * kv;
      g.fillStyle = '#2a0f12'; g.fillRect(bx, by, bw, bh);
      const fill = (v, cor) => { g.fillStyle = cor; const w = bw * v; g.fillRect(p ? bx + bw - w : bx, by, w, bh); };
      fill(this.rastro[p], '#d93a2b');
      fill(vida, vida > 0.3 ? '#ffb020' : '#ff5a3a');
      // portrait in the round slot
      const ret = A[`retratos/${this.slugs[p]}.webp`];
      const cx = espelho(105, 230) + 115 * kv, cy = y0 + 210 * kv, r = 113 * kv;
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip(); g.fillStyle = '#15171c'; g.fillRect(cx - r, cy - r, r * 2, r * 2);
      if (ret) { const k = (r * 2.3) / Math.max(ret.width, ret.height); g.translate(cx, cy); if (p) g.scale(-1, 1); g.drawImage(ret, -ret.width * k / 2, -ret.height * k * 0.42, ret.width * k, ret.height * k); }
      g.restore();
      g.save(); if (p) { g.translate(x0 + 560, y0); g.scale(-1, 1); g.drawImage(fv, 0, 0, 560, fv.height * kv); } else g.drawImage(fv, x0, y0, 560, fv.height * kv); g.restore();
      // super meter: 3 segments
      const sx0 = p ? W - 112 - 300 : 112, sy0 = y0 + fv.height * kv - 6;
      const meter = s[b + F.METER] / 1000;
      [[112, 520], [565, 968], [1013, 1420]].forEach(([a0, a1], i) => {
        const v = Math.max(0, Math.min(1, meter * 3 - i));
        const xa = p ? sx0 + (fs.width - a1) * ks : sx0 + a0 * ks, wa = (a1 - a0) * ks;
        g.fillStyle = '#1a1024'; g.fillRect(xa, sy0 + 61 * ks, wa, 105 * ks);
        g.fillStyle = meter >= 1 ? ((s[G.FRAME] >> 3) & 1 ? '#d58cff' : '#b066ff') : '#9a55e8';
        g.fillRect(p ? xa + wa * (1 - v) : xa, sy0 + 61 * ks, wa * v, 105 * ks);
      });
      g.drawImage(fs, sx0, sy0, 300, fs.height * ks);
      // mana (what the specials spend): thin blue bar under the super meter; blinks red when a special was refused
      const mana = s[b + F.MANA] / 1000, my = sy0 + fs.height * ks - 4, mw = 236, mx = p ? W - 144 - mw : 144;
      const sem = this.semMana?.[p] && s[G.FRAME] <= this.semMana[p] && ((s[G.FRAME] >> 2) & 1);
      g.fillStyle = 'rgba(10, 14, 30, 0.8)'; g.fillRect(mx - 2, my - 2, mw + 4, 10);
      g.fillStyle = sem ? '#ff5a3a' : '#3fa9ff'; g.fillRect(p ? mx + mw * (1 - mana) : mx, my, mw * mana, 6);
      g.font = '700 18px "Barlow Condensed", sans-serif'; g.textBaseline = 'top'; g.lineWidth = 4; g.strokeStyle = '#0d0a12'; g.fillStyle = '#fff';
      g.textAlign = p ? 'right' : 'left';
      const nx = p ? W - 112 : 112, ny = sy0 + fs.height * ks + 8;
      g.strokeText(this.nomes[p], nx, ny); g.fillText(this.nomes[p], nx, ny);
    }
    // clock and round pips
    const rx = W / 2 - 75;
    g.drawImage(fr, rx, -4, 150, fr.height * kr);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 40px "Barlow Condensed", sans-serif'; g.fillStyle = '#fff';
    g.fillText(String(Math.ceil(s[G.TIMER] / 60)).padStart(2, '0'), W / 2, -4 + 435 * kr);
    for (let p = 0; p < 2; p++) for (let k = 0; k < 2; k++) {
      g.fillStyle = s[G.WINS0 + p] > k ? '#ffd23f' : 'rgba(255,255,255,0.22)';
      g.beginPath(); g.arc(W / 2 + (p ? 1 : -1) * (92 + k * 20), 100, 7, 0, Math.PI * 2); g.fill();
    }
    return true;
  }

  hud(s) {
    if (this.hudArte(s)) return this.textoCentral(s);
    const g = this.g;
    const vida = (p) => s[fb(p) + F.HP] / (this.vidaMax?.[p] || 1000);
    const barra = (x, w, v, dir) => {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 3, 27, w + 6, 30);
      g.fillStyle = '#5a1b1b'; g.fillRect(x, 30, w, 24);
      g.fillStyle = v > 0.3 ? '#ffb020' : '#ff4d3a';
      const vw = Math.max(0, w * v);
      g.fillRect(dir > 0 ? x : x + w - vw, 30, vw, 24);
    };
    barra(40, 500, vida(0), 1);
    barra(W - 540, 500, vida(1), -1);
    const sup = (x, w, v) => { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, 62, w, 10); g.fillStyle = '#b066ff'; g.fillRect(x, 62, w * v, 10); };
    sup(40, 300, s[fb(0) + F.METER] / 1000);
    sup(W - 340, 300, s[fb(1) + F.METER] / 1000);
    g.fillStyle = '#3fa9ff'; g.fillRect(40, 74, 220 * s[fb(0) + F.MANA] / 1000, 5); g.fillRect(W - 40 - 220 * s[fb(1) + F.MANA] / 1000, 74, 220 * s[fb(1) + F.MANA] / 1000, 5);
    g.font = '700 22px "Barlow Condensed", sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'top';
    g.textAlign = 'left'; g.fillText(this.nomes[0], 40, 76);
    g.textAlign = 'right'; g.fillText(this.nomes[1], W - 40, 76);
    g.textAlign = 'center'; g.font = '800 44px "Barlow Condensed", sans-serif';
    g.fillText(String(Math.ceil(s[G.TIMER] / 60)).padStart(2, '0'), W / 2, 18);
    for (let p = 0; p < 2; p++) for (let k = 0; k < 2; k++) {
      g.fillStyle = s[G.WINS0 + p] > k ? '#ffd23f' : 'rgba(255,255,255,0.25)';
      g.beginPath(); g.arc(W / 2 + (p ? 1 : -1) * (70 + k * 22), 72, 7, 0, Math.PI * 2); g.fill();
    }
    this.textoCentral(s);
  }

  textoCentral(s) {
    const g = this.g;
    // combo counter on the attacker's side
    if (this.combo && s[G.FRAME] <= this.combo.ate) {
      const im = this.a.imgs['ui/texto-combo.webp'], atk = 1 - this.combo.p, x = atk ? W - 230 : 230;
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      if (im) { const k = 150 / im.width; g.drawImage(im, x - 75, 205, 150, im.height * k); }
      g.font = '800 46px "Barlow Condensed", sans-serif'; g.lineWidth = 8; g.strokeStyle = '#1a0f22'; g.fillStyle = '#ffcf3a';
      g.strokeText(`${this.combo.n} HITS`, x, 195); g.fillText(`${this.combo.n} HITS`, x, 195); g.restore();
    }
    if (this.texto && s[G.FRAME] - this.texto.desde > this.texto.dur) this.texto = null;
    let t = this.texto?.t;
    if (!t && this.superAte && s[G.FRAME] <= this.superAte) t = 'SUPER!';
    if (this.perfeitoEm && s[G.FRAME] > this.perfeitoEm - 50 + 30 && s[G.FRAME] <= this.perfeitoEm + 40) t = 'PERFEITO!';
    if (!t && s[G.PHASE] === PH.INTRO) t = s[G.ROUND] >= 3 ? 'ROUND FINAL' : `ROUND ${s[G.ROUND]}`;
    if (s[G.PHASE] === PH.END) {
      // victory: the winner's portrait big, the generated VITÓRIA! lettering and the name
      const w = s[G.WINNER], vit = this.a.imgs['ui/texto-vitoria.webp'], ret = w < 2 && this.a.imgs[`retratos/${this.slugs[w]}.webp`];
      if (w < 2 && vit && ret) {
        g.save(); g.fillStyle = 'rgba(8, 6, 12, 0.55)'; g.fillRect(0, 0, W, H);
        const rk = 420 / ret.height, rw = ret.width * rk;
        g.translate(w ? W - 80 - rw / 2 : 80 + rw / 2, 0); if (w) g.scale(-1, 1);
        g.drawImage(ret, -rw / 2, H - 440, rw, 420); g.restore();
        const vk = Math.min(1, 640 / vit.width, 200 / vit.height);
        g.drawImage(vit, W / 2 - (vit.width * vk) / 2 + (w ? -120 : 120), 170, vit.width * vk, vit.height * vk);
        g.save(); g.font = '800 44px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
        g.lineWidth = 8; g.strokeStyle = '#1a0f22'; g.fillStyle = '#fff';
        const nx = W / 2 + (w ? -120 : 120);
        g.strokeText(this.nomes[w], nx, 190 + vit.height * vk); g.fillText(this.nomes[w], nx, 190 + vit.height * vk); g.restore();
        return;
      }
      t = w === 2 ? 'EMPATE' : `${this.nomes[w]} VENCEU!`;
    }
    if (!t) return;
    const im = TEXTO_IMG[t] && this.a.imgs[`ui/texto-${TEXTO_IMG[t]}.webp`];
    if (im) {
      const k = Math.min(1, 700 / im.width, 260 / im.height);
      g.drawImage(im, W / 2 - (im.width * k) / 2, H / 2 - 40 - (im.height * k) / 2, im.width * k, im.height * k);
      return;
    }
    g.save(); g.font = '800 96px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#1a0f22'; g.strokeText(t, W / 2, H / 2 - 40);
    g.fillStyle = '#ffcf3a'; g.fillText(t, W / 2, H / 2 - 40); g.restore();
  }
}
