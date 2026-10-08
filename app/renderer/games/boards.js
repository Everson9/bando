// Board drawing for the call's table (plan .specs/planos/joguinhos.md): plain HTML strings, one
// button per square (data-act="gsq"), so a click on the board never toggles the tile's focus.
// The server holds the rules; the app only uses them to show where a piece can go.
import { Chess } from '../vendor/chess.js';
import * as Damas from './damas.js';

const FILES = 'abcdefgh';
// Piece images: the Chessnut set (Apache 2.0, see games/pieces/NOTICE.txt). Font glyphs came out
// blurred and with colour fringes on Windows.
const pieceImg = (p) => `<img class="pc" src="games/pieces/${p.color}${p.type.toUpperCase()}.svg" alt="" draggable="false">`;
const NAMES = { k: 'rei', q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peão' };

function squares(flip) {
  const out = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const rank = flip ? row + 1 : 8 - row, file = flip ? 7 - col : col;
    out.push({ sq: FILES[file] + rank, dark: (file + rank) % 2 === 1 }); // a1 is dark
  }
  return out;
}
function boardHTML(cells, flip) {
  const files = flip ? [...FILES].reverse() : [...FILES];
  return `<div class="gboard">${cells.join('')}</div><div class="gfiles">${files.map((f) => `<span>${f}</span>`).join('')}</div>`;
}

// Chess: where the selected piece may go (from the FEN only: enough to point at the squares).
export function chessTargets(fen, from) {
  try { return new Chess(fen).moves({ square: from, verbose: true }).map((m) => m.to); } catch { return []; }
}
export function chessHTML(st, { flip = false, sel = null, targets = [], mine = null } = {}) {
  const c = new Chess(st.fen);
  const last = st.last || [];
  let kingInCheck = null;
  if (st.check) for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === c.turn()) kingInCheck = p.square;
  const cells = squares(flip).map(({ sq, dark }) => {
    const p = c.get(sq);
    const cls = ['gsq', dark ? 'dk' : 'lt', last.includes(sq) ? 'last' : '', sel === sq ? 'sel' : '', targets.includes(sq) ? (p ? 'hit' : 'to') : '', kingInCheck === sq ? 'check' : '', p && p.color === mine ? 'mine' : ''].filter(Boolean).join(' ');
    const label = p ? `${NAMES[p.type]} ${p.color === 'w' ? 'branco' : 'preto'} em ${sq}` : sq;
    return `<button class="${cls}" data-act="gsq" data-sq="${sq}" aria-label="${label}">${p ? pieceImg(p) : ''}</button>`;
  });
  return boardHTML(cells, flip);
}

// Damas: legal moves of the selected piece, keyed by landing square (the last one in the move).
export function damasTargets(st, from) {
  const out = {};
  for (const m of Damas.legalMoves(st)) {
    const path = m.split(/[-x]/);
    if (path[0] === from && !out[path[path.length - 1]]) out[path[path.length - 1]] = m;
  }
  return out;
}
// Squares whose piece has a legal move (with a capture on, only the pieces that must capture).
export function damasMovable(st) { return new Set(Damas.legalMoves(st).map((m) => m.split(/[-x]/)[0])); }
export function damasHTML(st, { flip = false, sel = null, targets = [], mine = null } = {}) {
  const last = st.last || [];
  const movable = mine && st.turn === mine ? damasMovable(st) : new Set();
  const cells = squares(flip).map(({ sq, dark }) => {
    const p = st.board[sq];
    const color = p ? p.toLowerCase() : null;
    const cls = ['gsq', dark ? 'dk' : 'lt', last.includes(sq) ? 'last' : '', sel === sq ? 'sel' : '', targets.includes(sq) ? 'to' : '', movable.has(sq) ? 'can' : '', color === mine ? 'mine' : ''].filter(Boolean).join(' ');
    const label = p ? `${p === p.toUpperCase() ? 'dama' : 'pedra'} ${color === 'w' ? 'branca' : 'preta'} em ${sq}` : sq;
    return `<button class="${cls}" data-act="gsq" data-sq="${sq}" aria-label="${label}">${p ? `<span class="dm ${color} ${p === p.toUpperCase() ? 'king' : ''}"></span>` : ''}</button>`;
  });
  return boardHTML(cells, flip);
}
