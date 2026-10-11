// Fight settings kept on this PC (plan .specs/planos/jogo-luta.md, phase 4): volume per kind of sound and the
// keyboard layout. Only presentation and local input: nothing here reaches the simulation or the server.
import { UP, DOWN, LEFT, RIGHT, LP, HP, KK, SP } from './sim.js';

export const ACOES = [
  ['cima', 'Pular', UP, 'KeyW'], ['baixo', 'Agachar', DOWN, 'KeyS'], ['esquerda', 'Esquerda', LEFT, 'KeyA'], ['direita', 'Direita', RIGHT, 'KeyD'],
  ['soco', 'Soco', LP, 'KeyJ'], ['forte', 'Soco forte', HP, 'KeyU'], ['chute', 'Chute', KK, 'KeyK'], ['especial', 'Especial', SP, 'KeyI'],
];
const CHAVE = 'bando.lutaConfig';
const PADRAO = { musica: 0.6, efeitos: 0.85, vozes: 0.85, teclas: Object.fromEntries(ACOES.map(([k, , , c]) => [k, c])) };

export function carregarConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    return { ...PADRAO, ...(c || {}), teclas: { ...PADRAO.teclas, ...(c?.teclas || {}) } };
  } catch { return { ...PADRAO, teclas: { ...PADRAO.teclas } }; }
}
export function salvarConfig(c) { try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch {} }

// code -> input bit, with the arrows always working for the directions as well
export function mapaTeclas(c) {
  const m = { ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT };
  for (const [k, , bit] of ACOES) if (c.teclas[k]) m[c.teclas[k]] = (m[c.teclas[k]] || 0) | bit;
  return m;
}
export const nomeTecla = (code) => (code || '').replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'Seta ').replace(/^Numpad/, 'Num ');
export const PADRAO_CONFIG = PADRAO;
