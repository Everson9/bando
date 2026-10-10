// Pool rules (app/renderer/games/pool-rules.js): every edge case of plan .specs/planos/sinuca.md.
// Strokes are made up by hand (which balls dropped, what was hit first): only the rules are tested.
// Run: node test/pool-rules.js
const path = require('path');
const { pathToFileURL } = require('url');
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

(async () => {
  const root = path.join(__dirname, '..');
  const P = await import(pathToFileURL(path.join(root, 'app/renderer/games/pool-rules.js')).href);
  // A made-up stroke: the listed balls dropped (in that order), the rest stay where they are.
  const shot = (st, dropped, firstHit) => {
    const final = {};
    for (const [id, p] of Object.entries(st.balls)) if (p) final[id] = dropped.includes(Number(id)) ? null : p;
    return { final, pocketed: dropped.map((id, f) => ({ id, f, pocket: 0 })), firstHit };
  };
  const play = (st, dropped, firstHit) => P.applyShot(st, shot(st, dropped, firstHit));
  const clear = (st, ids) => { for (const id of ids) st.balls[id] = null; return st; };

  // ---------- Bola 8 ----------
  let st = P.initPool('eight', ['ana', 'beto']);
  ok(Object.values(st.balls).filter(Boolean).length === 16 && st.turn === 'ana' && !st.broken, 'bola 8: 15 bolas + branca, Ana quebra');
  let r = play(st, [8], 1);
  ok(r.end && r.end.winners.join() === 'ana', '8 na quebra sem falta: vence', JSON.stringify(r.end));
  r = play(st, [8, 0], 1);
  ok(r.end && r.end.winners.join() === 'beto', '8 na quebra com a branca junto: perde', JSON.stringify(r.end));
  r = play(st, [3, 12], 1);
  ok(!r.end && r.st.turn === 'ana' && r.st.groups.ana === null, 'quebra com bolas caindo: continua, mesa segue aberta');
  r = play(st, [], 1);
  ok(r.st.turn === 'beto' && !r.foul, 'quebra sem cair nada: passa a vez sem falta');
  st = play(st, [], 1).st; // broken, Beto's turn, open table
  r = play(st, [10, 4], 10);
  ok(r.st.groups.beto === 'stripe' && r.st.groups.ana === 'solid' && r.st.turn === 'beto', 'mesa aberta: a primeira bola que cai decide (listrada) mesmo caindo lisa junto; continua', JSON.stringify(r.st.groups));
  r = play(st, [], 8);
  ok(r.foul && r.st.ballInHand && r.st.turn === 'ana', 'mesa aberta: acertar a 8 primeiro é falta, bola na mão pro outro', r.foul);
  let gs = play(st, [10], 10).st; // Beto stripes, still Beto
  r = play(gs, [], 3);
  ok(r.foul && r.st.turn === 'ana' && r.st.ballInHand, 'acertou primeiro a bola do outro: falta', r.foul);
  r = play(gs, [5], 11);
  ok(!r.foul && r.st.turn === 'ana' && !r.st.balls[5], 'encaçapou só a do outro (sem falta): passa a vez e a bola fica fora');
  r = play(gs, [11, 0], 11);
  ok(r.foul && r.st.ballInHand && !r.st.balls[11] && r.st.turn === 'ana', 'encaçapou a sua mas a branca caiu: falta, a sua fica fora', r.foul);
  r = play(gs, [], null);
  ok(r.foul === 'não acertou nenhuma bola', 'não acertou nada: falta');
  r = play(gs, [8], 11);
  ok(r.end && r.end.winners.join() === 'ana', '8 antes de limpar o grupo: perde');
  let last = clear(JSON.parse(JSON.stringify(gs)), [9, 10, 11, 12, 13, 14]); // only 15 left for Beto
  r = play(last, [15, 8], 15);
  ok(r.end && r.end.winners.join() === 'ana', 'última do grupo e a 8 na mesma tacada: perde');
  const cleared = clear(JSON.parse(JSON.stringify(gs)), [9, 10, 11, 12, 13, 14, 15]);
  r = play(cleared, [], 3);
  ok(r.foul === 'tinha que acertar a 8 primeiro', 'grupo limpo: tem que acertar a 8 primeiro');
  r = play(cleared, [8], 8);
  ok(r.end && r.end.winners.join() === 'beto' && r.end.how === 'encaçapou a 8', 'grupo limpo, 8 legal: vence');
  r = play(cleared, [8, 0], 8);
  ok(r.end && r.end.winners.join() === 'ana', '8 junto com a branca: perde');

  // ---------- Sinuquinha ----------
  st = P.initPool('rotation', ['ana', 'beto']);
  ok(Object.keys(st.balls).length === 8 && P.target(st) === 1, 'sinuquinha: 7 bolas + branca, bola da vez é a 1');
  r = play(st, [1, 5], 1);
  ok(!r.foul && r.st.scores.ana === 6 && r.st.turn === 'ana' && P.target(r.st) === 2, 'legal: soma 1+5, continua, bola da vez vira a 2');
  r = play(st, [], 3);
  ok(r.foul && r.st.scores.beto === 1 && r.st.ballInHand && r.st.turn === 'beto', 'acertou a 3 antes da 1: falta, o outro ganha 1 (a bola da vez)', r.foul);
  r = play(st, [2], 2);
  ok(r.foul && r.st.balls[2] && r.st.scores.ana === 0 && r.st.scores.beto === 1, 'bola caída na falta volta pra mesa e não pontua');
  r = play(st, [1, 0], 1);
  ok(r.foul && r.st.scores.ana === 0 && r.st.balls[1] && r.st.ballInHand, 'bola da vez junto com a branca: falta, a bola volta');
  let end = clear(JSON.parse(JSON.stringify(st)), [1, 2, 3, 4, 5, 6]); end.scores = { ana: 10, beto: 4 };
  r = play(end, [7], 7);
  ok(r.end && r.end.winners.join() === 'ana' && r.st.scores.ana === 17, 'última bola: mais pontos vence', JSON.stringify(r.st.scores));
  end.scores = { ana: 4, beto: 11 };
  r = play(end, [7], 7);
  ok(r.end && r.end.draw, 'empate nos pontos: empate', JSON.stringify(r.st.scores));

  // ---------- Mata-mata ----------
  st = P.initPool('killer', ['ana', 'beto', 'caio']);
  ok(P.cueOf(st) === 21 && st.lives.beto === 3 && Object.keys(st.balls).length === 3, 'mata-mata: cada um com sua bola e 3 vidas, Ana taca a 21');
  r = play(st, [22], 22);
  ok(r.st.lives.beto === 2 && r.st.balls[22] && r.st.turn === 'ana', 'derrubou a do Beto: ele perde 1 vida, a bola volta, Ana continua');
  r = play(st, [22, 21], 22);
  ok(r.st.lives.beto === 2 && r.st.lives.ana === 2 && r.st.turn === 'beto', 'derrubou a do Beto e a própria: os dois perdem 1, passa a vez');
  r = play(st, [], null);
  ok(r.st.lives.ana === 2 && r.foul, 'não acertou ninguém: perde 1 vida');
  let k1 = JSON.parse(JSON.stringify(st)); k1.lives.beto = 1;
  r = play(k1, [22], 22);
  ok(r.st.lives.beto === 0 && !r.st.balls[22] && !r.end, 'Beto sem vida: a bola sai da mesa, o jogo segue com 2');
  let k2 = JSON.parse(JSON.stringify(k1)); k2.lives.caio = 1;
  r = play(k2, [22, 23], 22);
  ok(r.end && r.end.winners.join() === 'ana', 'último vivo vence');
  let k3 = P.initPool('killer', ['ana', 'beto']); k3.lives = { ana: 1, beto: 1 };
  r = play(k3, [22, 21], 22);
  ok(r.end && r.end.draw, 'todos caíram na mesma tacada: empate');
  // Timeout and leaving
  r = P.applyTimeout(P.initPool('eight', ['ana', 'beto']));
  ok(r.st.turn === 'beto' && r.st.ballInHand, 'tempo esgotado (bola 8): falta, bola na mão pro outro');
  r = P.applyTimeout(P.initPool('killer', ['ana', 'beto', 'caio']));
  ok(r.st.lives.ana === 2 && r.st.turn === 'beto', 'tempo esgotado (mata-mata): perde 1 vida e passa');
  r = P.applyLeave(P.initPool('killer', ['ana', 'beto', 'caio']), 'ana');
  ok(!r.end && r.st.turn === 'beto' && !r.st.balls[21], 'mata-mata: Ana saiu, a bola dela some, segue entre os outros');
  r = P.applyLeave(P.initPool('eight', ['ana', 'beto']), 'ana');
  ok(r.end && r.end.winners.join() === 'beto', 'bola 8: saiu = o outro vence');
  // Ball in hand placement
  const bh = play(P.initPool('eight', ['ana', 'beto']), [0], 1).st;
  ok(bh.ballInHand && !bh.balls[0] && P.placementOk(bh, [-0.6, 0.1]) && !P.placementOk(bh, bh.balls[1]), 'bola na mão: lugar livre aceito, em cima de bola recusado');
  // Where the camera first faces: the nearest ball the player may hit first.
  const ab = P.initPool('eight', ['ana', 'beto']);
  ab.balls = { 0: [0, 0], 8: [0.1, 0], 3: [0.3, 0], 12: [0.2, 0] };
  ok(P.aimBall(ab, 'ana') === 12, 'mira inicial (mesa aberta): a mais perto que não é a 8');
  ab.groups.ana = 'solid';
  ok(P.aimBall(ab, 'ana') === 3, 'mira inicial (lisas): a lisa mais perto, mesmo com outras na frente');
  ok(P.aimBall(ab, 'ana', [0.5, 0]) === 3 && P.aimBall({ ...ab, balls: { 0: null } }, 'ana') === null, 'mira inicial: da branca posta na mão; sem branca, nada');
  const ar = P.initPool('rotation', ['ana', 'beto']);
  ok(P.aimBall(ar, 'ana') === 1, 'mira inicial (sinuquinha): a menor bola');
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
