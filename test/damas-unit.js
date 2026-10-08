// Dev-only unit check of app/renderer/games/damas.js (Brazilian checkers rules). Plain node.
const path = require('path');
const { pathToFileURL } = require('url');

(async () => {
  const D = await import(pathToFileURL(path.join(__dirname, '../app/renderer/games/damas.js')).href);
  let fails = 0;
  const check = (name, cond) => {
    console.log((cond ? 'PASS ' : 'FAIL ') + name);
    if (!cond) fails++;
  };
  const pos = (board, turn = 'w', quiet = 0) => ({ board, turn, quiet });
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

  // Opening
  const g = D.newGame();
  check('abertura: 12 pecas de cada', Object.values(g.board).filter((p) => p === 'w').length === 12
    && Object.values(g.board).filter((p) => p === 'b').length === 12 && g.turn === 'w');
  check('abertura: 7 lances das brancas', same(D.legalMoves(g),
    ['a3-b4', 'c3-b4', 'c3-d4', 'e3-d4', 'e3-f4', 'g3-f4', 'g3-h4']));
  check('abertura: jogo em andamento', D.outcome(g) === null);

  // Mandatory capture: the free man on a1 can't move while c3 must capture
  check('captura obrigatoria', same(D.legalMoves(pos({ c3: 'w', a1: 'w', d4: 'b' })), ['c3xe5']));

  // Men capture backward
  check('peao captura para tras', same(D.legalMoves(pos({ e5: 'w', d4: 'b' })), ['e5xc3']));

  // Majority law: c3xa5 (1) loses to c3xe5xg7 (2)
  const maj = pos({ c3: 'w', b4: 'b', d4: 'b', f6: 'b' });
  check('lei da maioria', same(D.legalMoves(maj), ['c3xe5xg7']));
  const rm = D.play(maj, 'c3xe5xg7');
  check('captura multipla remove no fim', rm.ok && same(rm.captured, ['d4', 'f6'])
    && same(Object.keys(rm.state.board), ['b4', 'g7']) && !rm.promoted);

  // Flying king: free move along all diagonals
  const fk = D.legalMoves(pos({ d4: 'W', h8: 'b' }));
  check('dama voa: 12 lances', fk.length === 12 && fk.includes('d4-a1') && fk.includes('d4-g7') && !fk.includes('d4-h8'));

  // Flying capture with free landing choice
  check('dama captura voando com varias casas de pouso',
    same(D.legalMoves(pos({ a1: 'W', d4: 'b' })), ['a1xe5', 'a1xf6', 'a1xg7', 'a1xh8']));
  // Majority filters landing choices too: only e5 lets the king continue over f4
  check('dama: maioria restringe a casa de pouso',
    same(D.legalMoves(pos({ a1: 'W', c3: 'b', f4: 'b' })), ['a1xe5xg3', 'a1xe5xh2']));

  // No double jump: man loops around back to its origin, can't re-jump d4
  const loop = pos({ c3: 'w', d4: 'b', d6: 'b', b6: 'b', b4: 'b' });
  check('nao captura a mesma peca duas vezes', same(D.legalMoves(loop), ['c3xe5xc7xa5xc3', 'c3xa5xc7xe5xc3']));
  const rl = D.play(loop, 'c3xe5xc7xa5xc3');
  check('volta a casa de origem e captura 4', rl.ok && rl.captured.length === 4
    && same(Object.keys(rl.state.board), ['c3']) && D.outcome(rl.state)?.winner === 'w');

  // Promotion at the end of a move
  const pr = D.play(pos({ g7: 'w', a7: 'b' }), 'g7-h8');
  check('promocao ao terminar na ultima fileira', pr.ok && pr.promoted && pr.state.board.h8 === 'W');
  const pc = D.play(pos({ e5: 'w', f6: 'b' }), 'e5xg7');
  check('captura que termina na fileira 7 nao promove', pc.ok && !pc.promoted && pc.state.board.g7 === 'w');
  const pb = D.play(pos({ c3: 'b', b2: 'w' }, 'b'), 'c3xa1');
  check('pretas promovem na fileira 1', pb.ok && pb.promoted && pb.state.board.a1 === 'B');

  // No promotion mid-sequence: b6xd8 touches rank 8, then continues back to f6 as a man
  const mid = pos({ b6: 'w', c7: 'b', e7: 'b' });
  check('passa pela ultima fileira e continua capturando', same(D.legalMoves(mid), ['b6xd8xf6']));
  const rmid = D.play(mid, 'b6xd8xf6');
  check('sem promocao no meio da sequencia', rmid.ok && !rmid.promoted && rmid.state.board.f6 === 'w');

  // Loss: blocked man, and no pieces at all
  const blk = pos({ a1: 'w', b2: 'b', c3: 'b' });
  check('sem lances perde', D.legalMoves(blk).length === 0 && D.outcome(blk)?.winner === 'b');
  check('sem pecas perde', D.outcome(pos({ h8: 'b' }))?.winner === 'b');

  // 20 king-only plies => draw
  let s = pos({ a1: 'W', h6: 'B' });
  const cycle = ['a1-b2', 'h6-g5', 'b2-a1', 'g5-h6'];
  let okRun = true;
  for (let i = 0; i < 20; i++) {
    if (D.outcome(s) !== null) okRun = false;
    const r = D.play(s, cycle[i % 4]);
    if (!r.ok) { okRun = false; break; }
    s = r.state;
  }
  check('20 lances so de damas: empate', okRun && s.quiet === 20 && D.outcome(s)?.draw === true);
  const reset = D.play(pos({ a1: 'W', h6: 'B', c3: 'w' }, 'w', 15), 'c3-d4');
  check('lance de peao zera o contador', reset.ok && reset.state.quiet === 0);

  // play() validation and immutability
  const before = JSON.stringify(g);
  const bad = D.play(g, 'a1-b2');
  check('play rejeita lance ilegal', bad.ok === false && bad.error === 'Lance inválido');
  const good = D.play(g, 'c3-d4');
  check('play nao muta o estado', JSON.stringify(g) === before && good.ok
    && good.state.board.d4 === 'w' && !good.state.board.c3 && good.state.turn === 'b');
  check('estado serializavel', JSON.stringify(JSON.parse(JSON.stringify(good.state))) === JSON.stringify(good.state));

  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
