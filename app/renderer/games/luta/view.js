// Fighting game drawing (plan .specs/planos/jogo-luta.md): Canvas 2D at a fixed 1280x720, scaled to
// the element. Only reads the sim state; sounds and sparks come from the sim's events, played once per
// (tick, event) so a rollback that replays a tick does not play it twice.
import { fb, F, G, PH, ST, FP, STAGE_W, CAM_W, ROUND_TICKS, arte } from './sim.js';

export const W = 1280, H = 720;
const ESCALA = W / CAM_W;              // world px -> screen px
const CHAO = 650;                      // floor line on screen
const ACOES = ['idle', 'andar', 'pulo', 'defesa-dano', 'soco', 'chute', 'nocaute', 'intro-vitoria'];

function carregar(src) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}

// base = folder that holds personagens/<slug>/<acao>/<slug>_<acao>_NN.png and jogo-luta/...
export async function carregarAssets(base, slugs, cenario) {
  const quadros = {};
  await Promise.all(slugs.map(async (slug) => {
    if (quadros[slug]) return;
    quadros[slug] = {};
    await Promise.all(ACOES.map(async (acao) => {
      quadros[slug][acao] = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => carregar(`${base}/personagens/${slug}/${acao}/${slug}_${acao}_${String(n).padStart(2, '0')}.png`)));
    }));
  }));
  const fundo = cenario ? await carregar(`${base}/jogo-luta/cenarios/${cenario}.png`) : null;
  return { quadros, fundo };
}

export class Tela {
  constructor(canvas, assets, slugs, nomes) {
    this.c = canvas; this.g = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    this.a = assets; this.slugs = slugs; this.nomes = nomes || slugs;
    this.camX = (STAGE_W / 2) | 0;
    this.faiscas = [];
    this.vistos = new Set();
    this.caixas = false;
    this.texto = null;
  }

  // events from the sim; `quadro` dedupes replays
  eventos(lista, som) {
    for (const e of lista) {
      const k = `${e.f}:${e.t}:${e.p ?? ''}:${e.m ?? ''}`;
      if (this.vistos.has(k)) continue;
      this.vistos.add(k);
      if (this.vistos.size > 600) this.vistos = new Set([...this.vistos].slice(-300));
      if (e.t === 'acerto' || e.t === 'bloqueio') this.faiscas.push({ x: e.x / FP, y: e.y / FP, t: 0, bloq: e.t === 'bloqueio', forte: e.dano > 60 });
      if (e.t === 'lute') this.mostrar('LUTE!', 50, e.f);
      if (e.t === 'ko') this.mostrar('K.O.', 110, e.f);
      if (e.t === 'tempo') this.mostrar('TEMPO!', 110, e.f);
      if (e.t === 'round') this.mostrar(`ROUND ${e.n}`, 80, e.f);
      if (som) som(e);
    }
  }
  // centered text, timed in sim ticks (not in drawn frames: a hidden window draws nothing)
  mostrar(t, dur, desde) { this.texto = { t, dur, desde }; }

  desenhar(s) {
    const g = this.g;
    // camera follows the midpoint, clamped to the stage
    const mid = ((s[fb(0) + F.X] + s[fb(1) + F.X]) / 2) / FP;
    const alvo = Math.max(CAM_W / 2, Math.min(STAGE_W - CAM_W / 2, mid));
    this.camX += (alvo - this.camX) * 0.25;
    const ox = this.camX - CAM_W / 2;
    const sx = (x) => (x - ox) * ESCALA;

    // stage: art is 1536x1024 drawn over STAGE_W world px, floor band at the bottom 20%
    g.fillStyle = '#16121f'; g.fillRect(0, 0, W, H);
    if (this.a.fundo) {
      const k = STAGE_W / this.a.fundo.width * ESCALA;     // screen px per art px
      const fh = this.a.fundo.height * k;
      const chaoArte = this.a.fundo.height * 0.88 * k;      // floor line inside the art
      g.drawImage(this.a.fundo, -ox * ESCALA, CHAO - chaoArte, STAGE_W * ESCALA, fh);
    }

    // fighters: the one being hit or idle behind the attacker
    const ordem = s[fb(0) + F.ST] === ST.ATTACK ? [1, 0] : [0, 1];
    for (const p of ordem) this.lutador(s, p, sx);
    if (this.caixas) this.desenharCaixas(s, sx);

    // sparks
    this.faiscas = this.faiscas.filter((f) => f.t < 14);
    for (const f of this.faiscas) {
      const x = sx(f.x), y = CHAO + f.y * ESCALA, r = (f.forte ? 34 : 22) + f.t * 3, a = 1 - f.t / 14;
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a;
      g.fillStyle = f.bloq ? '#7fd4ff' : '#ffd36b';
      g.beginPath();
      for (let i = 0; i < 10; i++) { const ang = i * Math.PI / 5, rr = i % 2 ? r * 0.4 : r; g.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
      g.fill(); g.restore();
      f.t++;
    }
    this.hud(s);
  }

  lutador(s, p, sx) {
    const b = fb(p), [acao, i] = arte(s, p);
    const im = this.a.quadros[this.slugs[p]]?.[acao]?.[i];
    if (!im) return;
    const x = sx(s[b + F.X] / FP), y = CHAO - (s[b + F.Y] / FP) * ESCALA;
    const t = 512 * ESCALA;
    const g = this.g;
    g.save();
    g.translate(x, y);
    if (s[b + F.FACE] < 0) g.scale(-1, 1);
    if (p === 1 && this.slugs[0] === this.slugs[1]) g.filter = 'hue-rotate(160deg) saturate(1.2)';  // mirror match palette
    if (s[b + F.INVUL] > 0 && (s[G.FRAME] & 2)) g.globalAlpha = 0.6;
    g.drawImage(im, -256 * ESCALA, -480 * ESCALA, t, t);
    g.restore();
    // shadow
    g.save(); g.globalAlpha = 0.28; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(x, CHAO + 4, 70 * ESCALA * 1.4, 10, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }

  desenharCaixas(s, sx) {
    // drawn from the sim's own box data through the same art frame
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
    // timer and round pips
    g.textAlign = 'center'; g.font = '800 44px "Barlow Condensed", sans-serif';
    g.fillText(String(Math.ceil(s[G.TIMER] / 60)).padStart(2, '0'), W / 2, 18);
    for (let p = 0; p < 2; p++) for (let k = 0; k < 2; k++) {
      g.fillStyle = s[G.WINS0 + p] > k ? '#ffd23f' : 'rgba(255,255,255,0.25)';
      g.beginPath(); g.arc(W / 2 + (p ? 1 : -1) * (70 + k * 22), 72, 7, 0, Math.PI * 2); g.fill();
    }
    // big center text
    if (this.texto && s[G.FRAME] - this.texto.desde > this.texto.dur) this.texto = null;
    let t = this.texto;
    if (!t && s[G.PHASE] === PH.INTRO) t = { t: s[G.ROUND] >= 3 ? 'ROUND FINAL' : `ROUND ${s[G.ROUND]}` };
    if (s[G.PHASE] === PH.END) t = { t: s[G.WINNER] === 2 ? 'EMPATE' : `${this.nomes[s[G.WINNER]]} VENCEU!` };
    if (t) {
      g.save(); g.font = '800 96px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 10; g.strokeStyle = '#1a0f22'; g.strokeText(t.t, W / 2, H / 2 - 40);
      g.fillStyle = '#ffcf3a'; g.fillText(t.t, W / 2, H / 2 - 40); g.restore();
    }
  }
}

export { ROUND_TICKS };
