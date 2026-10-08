// Brazilian checkers (damas brasileiras) rules. Pure ESM: no imports, no DOM, no Node APIs.
// Shared by the renderer (file://) and the Worker (wrangler bundle), so keep it dependency-free.
// Board: { square: 'w'|'b'|'W'|'B' } over dark squares only (a1 is dark). Uppercase = king.

const FILES = 'abcdefgh';
const DIRS = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
// Plies of king-only, capture-free play before the game is drawn.
const DRAW_PLIES = 20;

const sq = (f, r) => FILES[f] + (r + 1);
const fileOf = (s) => FILES.indexOf(s[0]);
const rankOf = (s) => Number(s.slice(1)) - 1;
const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const colorOf = (p) => p.toLowerCase();
const isKing = (p) => p === 'W' || p === 'B';
const other = (c) => (c === 'w' ? 'b' : 'w');
const farRank = (c) => (c === 'w' ? 7 : 0);

export function newGame() {
  const board = {};
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      if ((f + r) % 2 !== 0) continue;
      if (r <= 2) board[sq(f, r)] = 'w';
      else if (r >= 5) board[sq(f, r)] = 'b';
    }
  }
  return { board, turn: 'w', quiet: 0 };
}

// All capture sequences for the piece on `from`. The mover is lifted off its origin
// (so it may pass over / land on it), and jumped pieces stay on the board until the
// sequence ends: they block movement and can't be jumped twice.
function captureSeqs(board, from) {
  const piece = board[from];
  const me = colorOf(piece);
  const king = isKing(piece);
  const b = { ...board };
  delete b[from];
  const out = [];

  const walk = (at, path, taken) => {
    const f0 = fileOf(at), r0 = rankOf(at);
    let extended = false;
    for (const [df, dr] of DIRS) {
      let f = f0 + df, r = r0 + dr;
      // Kings slide over empties to reach the piece to jump; men only look adjacent.
      if (king) while (onBoard(f, r) && !b[sq(f, r)]) { f += df; r += dr; }
      if (!onBoard(f, r)) continue;
      const victim = sq(f, r);
      const vp = b[victim];
      if (!vp || colorOf(vp) === me || taken.includes(victim)) continue;
      f += df; r += dr;
      // Landing squares: just the next one for men, any empty run beyond for kings.
      while (onBoard(f, r) && !b[sq(f, r)]) {
        const land = sq(f, r);
        extended = true;
        walk(land, [...path, land], [...taken, victim]);
        if (!king) break;
        f += df; r += dr;
      }
    }
    if (!extended && taken.length) out.push({ path, captured: taken });
  };

  walk(from, [from], []);
  return out;
}

// Internal move list with metadata. Captures obey the majority law (max pieces taken).
function genMoves(state) {
  const { board, turn } = state;
  const mine = Object.keys(board).filter((s) => colorOf(board[s]) === turn);

  let caps = [];
  for (const s of mine) caps.push(...captureSeqs(board, s));
  if (caps.length) {
    const max = Math.max(...caps.map((c) => c.captured.length));
    caps = caps.filter((c) => c.captured.length === max);
    // Distinct landing paths imply distinct captures; dedupe defensively anyway.
    const seen = new Map();
    for (const c of caps) {
      const move = c.path.join('x');
      if (!seen.has(move)) seen.set(move, { move, from: c.path[0], to: c.path[c.path.length - 1], captured: c.captured });
    }
    return [...seen.values()];
  }

  const moves = [];
  const fwd = turn === 'w' ? 1 : -1;
  for (const s of mine) {
    const king = isKing(board[s]);
    const f0 = fileOf(s), r0 = rankOf(s);
    for (const [df, dr] of DIRS) {
      if (!king && dr !== fwd) continue;
      let f = f0 + df, r = r0 + dr;
      while (onBoard(f, r) && !board[sq(f, r)]) {
        moves.push({ move: s + '-' + sq(f, r), from: s, to: sq(f, r), captured: [] });
        if (!king) break;
        f += df; r += dr;
      }
    }
  }
  return moves;
}

export function legalMoves(state) {
  return genMoves(state).map((m) => m.move);
}

export function play(state, move) {
  const m = genMoves(state).find((x) => x.move === move);
  if (!m) return { ok: false, error: 'Lance inválido' };

  const board = { ...state.board };
  let piece = board[m.from];
  delete board[m.from];
  for (const c of m.captured) delete board[c];
  // Promotion only counts where the move ends; passing the far rank mid-capture doesn't.
  const promoted = !isKing(piece) && rankOf(m.to) === farRank(state.turn);
  if (promoted) piece = piece.toUpperCase();
  board[m.to] = piece;

  // Quiet counter: consecutive king moves without capture.
  const quiet = !m.captured.length && isKing(state.board[m.from]) ? (state.quiet || 0) + 1 : 0;
  return {
    ok: true,
    state: { board, turn: other(state.turn), quiet },
    captured: [...m.captured],
    promoted,
  };
}

export function outcome(state) {
  // No pieces or no moves loses, checked before the draw counter.
  if (!genMoves(state).length) return { winner: other(state.turn) };
  if ((state.quiet || 0) >= DRAW_PLIES) return { draw: true };
  return null;
}
