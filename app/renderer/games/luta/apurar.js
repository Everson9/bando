// Re-simulates a whole fight from the input log (plan jogo-luta.md: the server's result is the one that
// counts for the ranking). Pure and deterministic: the GolfSim DO runs it, tests run it, spectators that
// join late use the same loop to catch up.
import { novoEstado, step, checksum, personagem, G, PH } from './sim.js';
import { LUTADORES, TODOS } from './elenco.js';

export function contexto(slugs) {
  return { dados: slugs.map((s) => TODOS[s].dados), params: slugs.map(personagem) };
}

// in0 / in1: Uint8Array (or arrays) of input bytes per tick for seat 0 / 1.
export function apurar(slugs, semente, in0, in1) {
  if (!slugs.every((s) => LUTADORES[s])) return { erro: 'lutador desconhecido' };
  const ctx = contexto(slugs);
  const s = novoEstado(ctx, semente);
  const n = Math.min(in0.length, in1.length);
  let f = 0;
  for (; f < n && s[G.PHASE] !== PH.END; f++) step(s, in0[f], in1[f], ctx);
  return {
    acabou: s[G.PHASE] === PH.END,
    vencedor: s[G.WINNER],          // 0, 1, 2 = draw, -1 = not over
    quadro: f,
    rounds: [s[G.WINS0], s[G.WINS1]],
    checksum: checksum(s),
  };
}
