// Keyboard + gamepad -> one input byte per tick (plan .specs/planos/jogo-luta.md, controls table in
// jogo-luta-detalhes.md). Read once per simulation tick; the byte is the only thing the sim sees.
import { UP, DOWN, LEFT, RIGHT, LP, HP, KK, SP } from './sim.js';

export const TECLAS = {
  solo: { KeyW: UP, KeyS: DOWN, KeyA: LEFT, KeyD: RIGHT, ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT, KeyJ: LP, KeyU: HP, KeyK: KK, KeyI: SP },
  p1: { KeyW: UP, KeyS: DOWN, KeyA: LEFT, KeyD: RIGHT, KeyC: LP, KeyF: HP, KeyV: KK, KeyG: SP },
  p2: { ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT, Numpad1: LP, Numpad4: HP, Numpad2: KK, Numpad5: SP },
};

// Standard gamepad layout: 0 A, 1 B, 2 X, 3 Y, 5 RB, 12-15 d-pad; left stick axes 0/1.
const PAD = [[2, LP], [3, HP], [0, KK], [1, SP], [5, SP]];

export class Entrada {
  constructor(alvo = window) {
    this.down = new Set();
    // keys typed into a text field (chat, search) are not fighting moves
    const digitando = (e) => { const t = e.target; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')); };
    this.on = (e) => { if (this.ativo && !digitando(e)) { this.down.add(e.code); if (this.captura(e.code)) e.preventDefault(); } };
    this.off = (e) => { this.down.delete(e.code); };
    this.blur = () => this.down.clear();
    this.ativo = true;
    alvo.addEventListener('keydown', this.on);
    alvo.addEventListener('keyup', this.off);
    window.addEventListener('blur', this.blur);
    this.alvo = alvo;
  }
  captura(code) { return code in TECLAS.solo || code in TECLAS.p1 || code in TECLAS.p2; }
  teclado(mapa) {
    let b = 0;
    for (const code of this.down) if (mapa[code]) b |= mapa[code];
    return limpar(b);
  }
  // mapa (optional): { buttonIndex: bit } from the settings; without it, the standard layout
  controle(i, mapa = null) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const g = pads && pads[i];
    if (!g) return 0;
    let b = 0;
    const btn = (n) => g.buttons[n] && g.buttons[n].pressed;
    if (mapa) { for (const [n, bit] of Object.entries(mapa)) if (btn(+n)) b |= bit; }
    else for (const [n, bit] of PAD) if (btn(n)) b |= bit;
    if (btn(12) || g.axes[1] < -0.5) b |= UP;
    if (btn(13) || g.axes[1] > 0.5) b |= DOWN;
    if (btn(14) || g.axes[0] < -0.5) b |= LEFT;
    if (btn(15) || g.axes[0] > 0.5) b |= RIGHT;
    return limpar(b);
  }
  // index of a button just pressed on pad i (for remapping and the pause button); null when none
  botaoApertado(i = 0) {
    const g = (navigator.getGamepads ? navigator.getGamepads() : [])[i];
    if (!g) return null;
    const ag = g.buttons.map((x) => !!x?.pressed), antes = this.padAntes || [];
    this.padAntes = ag;
    for (let n = 0; n < ag.length; n++) if (ag[n] && !antes[n]) return n;
    return null;
  }
  fechar() {
    this.alvo.removeEventListener('keydown', this.on);
    this.alvo.removeEventListener('keyup', this.off);
    window.removeEventListener('blur', this.blur);
  }
}

// Opposite directions cancel (left+right = neither, up+down = neither).
function limpar(b) {
  if ((b & LEFT) && (b & RIGHT)) b &= ~(LEFT | RIGHT);
  if ((b & UP) && (b & DOWN)) b &= ~(UP | DOWN);
  return b;
}
