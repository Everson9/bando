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

// projectile art (sheet in fx/<path>, art faces right) and its drawing size
const PROJ_FX = { 'onda-chao': { fx: 'joao-gomes/onda-chao', k: 0.55, dy: -50 }, 'onda-sonora': { fx: 'chico-science/onda-sonora', k: 0.6, dy: -230 }, caranguejo: { fx: 'chico-science/caranguejo', k: 0.38, dy: -55 } };
// art drawn with a fighter during a move: effect, size, dx/dy from the feet, behind the fighter, only while active
const MOVE_FX = {
  6: { fx: 'joao-gomes/laco', k: 0.62, dx: 230, dy: -300, ativo: true },
  8: { fx: 'joao-gomes/cavalo', k: 1.0, dx: -10, dy: -170, atras: true, ativo: true },
  11: { fx: 'chico-science/onda-sonora', k: 1.25, dx: 260, dy: -230, ativo: true, luz: true },
};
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
    for (const e of lista) {
      const k = `${e.f}:${e.t}:${e.p ?? ''}:${e.m ?? ''}`;
      if (this.vistos.has(k)) continue;
      this.vistos.add(k);
      if (this.vistos.size > 600) this.vistos = new Set([...this.vistos].slice(-300));
      if (e.t === 'acerto') {
        const forte = e.dano > 60 || e.ko;
        this.efeitos.push({ fx: forte ? 'comum/impacto-forte' : 'comum/impacto-leve', x: e.x / FP, y: e.y / FP, t: 0, k: forte ? 0.75 : 0.55, luz: true });
        if (forte) this.tremor = 8;
      }
      if (e.t === 'bloqueio') this.efeitos.push({ fx: 'comum/bloqueio', x: e.x / FP, y: e.y / FP, t: 0, k: 0.5, luz: true });
      if (e.t === 'chao' || e.t === 'pousou') this.efeitos.push({ fx: 'comum/poeira', x: (this.ultimoX?.[e.p] ?? 0), y: -40, t: 0, k: e.t === 'chao' ? 0.7 : 0.45, luz: false });
      if (e.t === 'super') { this.superAte = e.f + 40; this.efeitos.push({ fx: 'comum/super-ativacao', x: this.ultimoX?.[e.p] ?? 0, y: -200, t: 0, k: 0.9, luz: true }); }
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

    // stage: art drawn over STAGE_W world px, floor line at 88% of the art height
    g.fillStyle = '#16121f'; g.fillRect(-20, -20, W + 40, H + 40);
    const fundo = this.a.imgs[`cenarios/${this.mapa}.webp`];
    if (fundo) {
      const k = (STAGE_W / fundo.width) * ESCALA;
      g.drawImage(fundo, -ox * ESCALA, CHAO - fundo.height * 0.88 * k, STAGE_W * ESCALA, fundo.height * k);
    }

    // super: the screen darkens for a moment
    if (this.superAte && s[G.FRAME] <= this.superAte) { g.fillStyle = 'rgba(10, 4, 20, 0.55)'; g.fillRect(-20, -20, W + 40, H + 40); }
    const ordem = s[fb(0) + F.ST] === ST.ATTACK ? [1, 0] : [0, 1];
    for (const p of ordem) { this.acessorio(s, p, sx, true); this.lutador(s, p, sx); this.acessorio(s, p, sx, false); }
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
    this.hud(s);
  }

  // frame i (1-6) of an effect sheet at fx/<path>/<name>_0i.webp
  fx(path, i) { const nome = path.split('/').pop(); return this.a.imgs[`fx/${path}/${nome}_0${i}.webp`]; }

  projeteis(s, sx) {
    const g = this.g;
    for (let i = 0; i < PJ_N; i++) {
      const q = pj(i);
      if (!s[q + PJ.ON]) continue;
      const m = MOVES[s[q + PJ.MOVE]], d = PROJ_FX[m.proj.tipo];
      if (!d) continue;
      const im = this.fx(d.fx, 1 + (((s[q + PJ.T] / 4) | 0) % 6));
      if (!im) continue;
      const t = 512 * d.k * ESCALA, x = sx(s[q + PJ.X] / FP), y = CHAO + (d.dy - s[q + PJ.Y] / FP) * ESCALA;
      g.save(); g.translate(x, y); if (s[q + PJ.VX] < 0) g.scale(-1, 1);
      g.drawImage(im, -t / 2, -t / 2, t, t); g.restore();
    }
  }

  // art that comes with a move (the lasso, the horse, the super's sound wave), behind or in front of the fighter
  acessorio(s, p, sx, atras) {
    const b = fb(p), id = s[b + F.MOVE], d = MOVE_FX[id];
    if (!d || !!d.atras !== atras || s[b + F.ST] !== ST.ATTACK) return;
    const m = MOVES[id], f = s[b + F.STF];
    if (d.ativo && (f < m.startup || f >= m.startup + m.active)) return;
    const im = this.fx(d.fx, 1 + (((f / 4) | 0) % 6));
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
    this.a.desenharQuadro(g, this.slugs[p], acao, i, ESCALA);
    g.restore();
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

  hud(s) {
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
    g.font = '700 22px "Barlow Condensed", sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'top';
    g.textAlign = 'left'; g.fillText(this.nomes[0], 40, 76);
    g.textAlign = 'right'; g.fillText(this.nomes[1], W - 40, 76);
    g.textAlign = 'center'; g.font = '800 44px "Barlow Condensed", sans-serif';
    g.fillText(String(Math.ceil(s[G.TIMER] / 60)).padStart(2, '0'), W / 2, 18);
    for (let p = 0; p < 2; p++) for (let k = 0; k < 2; k++) {
      g.fillStyle = s[G.WINS0 + p] > k ? '#ffd23f' : 'rgba(255,255,255,0.25)';
      g.beginPath(); g.arc(W / 2 + (p ? 1 : -1) * (70 + k * 22), 72, 7, 0, Math.PI * 2); g.fill();
    }
    if (this.texto && s[G.FRAME] - this.texto.desde > this.texto.dur) this.texto = null;
    let t = this.texto?.t;
    if (!t && this.superAte && s[G.FRAME] <= this.superAte) t = 'SUPER!';
    if (!t && s[G.PHASE] === PH.INTRO) t = s[G.ROUND] >= 3 ? 'ROUND FINAL' : `ROUND ${s[G.ROUND]}`;
    if (s[G.PHASE] === PH.END) t = s[G.WINNER] === 2 ? 'EMPATE' : `${this.nomes[s[G.WINNER]]} VENCEU!`;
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
