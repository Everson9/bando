// Spectator smoothness (13/10: "assistir fica lagado, travando, teleportando, acelerando"). The 1 s blocks
// reach the spectator with a variable delay (confirmation + the Hub); the replay must not freeze over and
// over nor race at 2x to catch up: after the first late blocks the delay settles and the replay plays one
// tick per frame. Same end state as playing all the inputs straight.
// Usage: node test/luta-plateia.js
import { novoEstado, step, checksum, personagem, copiar } from '../app/renderer/games/luta/sim.js';
import { Espectador, BLOCO } from '../app/renderer/games/luta/rollback.js';
import joao from '../app/renderer/games/luta/dados/joao-gomes.js';
import chico from '../app/renderer/games/luta/dados/chico-science.js';

let falhas = 0;
const ok = (c, m, x = '') => { console.log((c ? 'OK   ' : 'FALHA ') + m + (x ? '  ' + x : '')); if (!c) falhas++; };
const ctx = { dados: [joao, chico], params: [personagem('joao-gomes'), personagem('chico-science')] };
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

const TICKS = 60 * 60; // a 1 min fight
const ins = [[], []];
for (let f = 0; f < TICKS; f++) for (const a of [0, 1]) ins[a][f] = f % 40 < 20 ? (a ? 2 : 1) : (rnd() * 64) | 0;
const inicial = novoEstado(ctx, 1);

// Block k (ticks 60k..60k+59) arrives at 60k + 60 + confirm/Hub delay: 15-30 ticks usually, a hiccup of
// 40-70 ticks one block in five (Wi-Fi), per seat.
const chegadas = [];
for (const a of [0, 1]) for (let k = 0; k * BLOCO < TICKS; k++) {
  const atraso = rnd() < 0.2 ? 40 + rnd() * 30 : 15 + rnd() * 15;
  chegadas.push({ t: k * BLOCO + BLOCO + Math.round(atraso), a, de: k * BLOCO, bytes: ins[a].slice(k * BLOCO, k * BLOCO + BLOCO) });
}
chegadas.sort((x, y) => x.t - y.t);

const esp = new Espectador(ctx, inicial);
let ci = 0, congelado = 0, maiorCongelado = 0, correu = 0, frames = 0, parado = 0;
for (let relogio = 0; relogio < TICKS + 600; relogio++) {
  while (ci < chegadas.length && chegadas[ci].t <= relogio) { const c = chegadas[ci++]; esp.receber(c.a, c.de, c.bytes); }
  const n = esp.avancar([], false, TICKS, relogio);
  if (ci >= chegadas.length) break; // the fight is over (the app then finishes it with rapido)
  if (relogio < 400) continue; // warm-up: the first late blocks set the delay
  frames++;
  if (n === 0 && esp.atual > 0) { parado++; maiorCongelado = Math.max(maiorCongelado, parado); if (parado === 1) congelado++; } else parado = 0;
  if (n >= 2) correu++;
}
const atrasoNoFim = esp.atraso;
esp.avancar([], true, TICKS);
console.log(`INFO atraso final ${atrasoNoFim} ticks, travadas ${esp.travadas}, congelamentos ${congelado} (maior ${maiorCongelado} quadros), corridas 2x ${correu} de ${frames} quadros`);
ok(esp.atual >= TICKS, 'a plateia chega no fim da luta');
ok(congelado <= 2, 'depois de assentar, quase não congela', String(congelado));
ok(correu / frames < 0.02, 'não corre a 2x pra alcançar (menos de 2% dos quadros)', `${correu}/${frames}`);
ok(atrasoNoFim <= 200, 'atraso assenta perto do que a rede pede (≤ 3,3 s)', String(atrasoNoFim));

// Same end state as the inputs played straight.
const s = copiar(inicial);
for (let f = 0; f < TICKS; f++) step(s, ins[0][f], ins[1][f], ctx, []);
ok(checksum(esp.s) === checksum(s), 'mesmo estado final que jogar os comandos direto');
console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo OK');
process.exit(falhas ? 1 : 0);
