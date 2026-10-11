// Fight settings kept on this PC (plan .specs/planos/jogo-luta.md, phase 4): volume per kind of sound and the
// keyboard layout. Only presentation and local input: nothing here reaches the simulation or the server.
import { UP, DOWN, LEFT, RIGHT, LP, HP, KK, SP } from './sim.js';

export const ACOES = [
  ['cima', 'Pular', UP, 'KeyW'], ['baixo', 'Agachar', DOWN, 'KeyS'], ['esquerda', 'Esquerda', LEFT, 'KeyA'], ['direita', 'Direita', RIGHT, 'KeyD'],
  ['soco', 'Soco', LP, 'KeyJ'], ['forte', 'Soco forte', HP, 'KeyU'], ['chute', 'Chute', KK, 'KeyK'], ['especial', 'Especial', SP, 'KeyI'],
];
const CHAVE = 'bando.lutaConfig';
// gamepad buttons (standard layout): 0 A/Xis, 1 B/Bola, 2 X/Quadrado, 3 Y/Triângulo, 5 RB/R1, 9 Start
export const BOTOES_PAD = ['soco', 'forte', 'chute', 'especial'];
const PADRAO = { musica: 0.6, efeitos: 0.85, vozes: 0.85, teclas: Object.fromEntries(ACOES.map(([k, , , c]) => [k, c])), pad: { soco: 2, forte: 3, chute: 0, especial: 1 } };

export function carregarConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    return { ...PADRAO, ...(c || {}), teclas: { ...PADRAO.teclas, ...(c?.teclas || {}) }, pad: { ...PADRAO.pad, ...(c?.pad || {}) } };
  } catch { return { ...PADRAO, teclas: { ...PADRAO.teclas }, pad: { ...PADRAO.pad } }; }
}
export function salvarConfig(c) { try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch {} }

// code -> input bit, with the arrows always working for the directions as well
export function mapaTeclas(c) {
  const m = { ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT };
  for (const [k, , bit] of ACOES) if (c.teclas[k]) m[c.teclas[k]] = (m[c.teclas[k]] || 0) | bit;
  return m;
}
// gamepad map: button index -> input bit, from the settings
export function mapaPad(c) {
  const bits = { soco: LP, forte: HP, chute: KK, especial: SP };
  const m = {};
  for (const k of BOTOES_PAD) if (Number.isInteger(c.pad?.[k])) m[c.pad[k]] = (m[c.pad[k]] || 0) | bits[k];
  return m;
}
const NOME_PAD = ['A / Xis', 'B / Bola', 'X / Quadrado', 'Y / Triângulo', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'Select', 'Start'];
export const nomeBotao = (i) => NOME_PAD[i] || `botão ${i}`;
export const nomeTecla = (code) => (code || '').replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'Seta ').replace(/^Numpad/, 'Num ');
export const PADRAO_CONFIG = PADRAO;
