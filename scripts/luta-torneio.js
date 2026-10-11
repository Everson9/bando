// Balance check for the fighting game (plan jogo-luta.md): the CPU (hard) plays every fighter against every
// other one, both sides, a few matches each, and prints win rates per fighter and the most lopsided pairs.
// Pure simulation, no window: a few seconds. Usage: node scripts/luta-torneio.js [partidas por lado=3]
import { novoEstado, step, G, PH, fb, F } from '../app/renderer/games/luta/sim.js';
import { contexto } from '../app/renderer/games/luta/apurar.js';
import { CPU } from '../app/renderer/games/luta/ia.js';
import { TODOS } from '../app/renderer/games/luta/elenco.js';

const N = +process.argv[2] || 3;
const slugs = Object.keys(TODOS);
const placar = Object.fromEntries(slugs.map((s) => [s, { v: 0, d: 0, e: 0, especiais: 0, golpes: 0 }]));
const pares = [];
let semente = 11;
for (const a of slugs) for (const b of slugs) {
  if (a === b) continue;
  let va = 0;
  for (let k = 0; k < N; k++) {
    const ctx = contexto([a, b]);
    const s = novoEstado(ctx, ++semente);
    const ca = new CPU(0, 'dificil', ctx, semente * 3), cb = new CPU(1, 'dificil', ctx, semente * 7);
    for (let f = 0; f < 20000 && s[G.PHASE] !== PH.END; f++) {
      const ev = [];
      step(s, ca.entrada(s), cb.entrada(s), ctx, ev);
      for (const e of ev) if (e.t === 'golpe' || e.t === 'super') { const q = placar[e.p === 0 ? a : b]; q.golpes++; if (e.m >= 6) q.especiais++; }
    }
    const w = s[G.WINNER];
    if (w === 0) { placar[a].v++; placar[b].d++; va++; } else if (w === 1) { placar[b].v++; placar[a].d++; } else { placar[a].e++; placar[b].e++; }
  }
  pares.push([a, b, va / N]);
}
const linhas = slugs.map((s) => ({ s, ...placar[s], taxa: placar[s].v / (placar[s].v + placar[s].d + placar[s].e) })).sort((x, y) => y.taxa - x.taxa);
console.log('lutador'.padEnd(16), 'vitórias'.padEnd(9), '%'.padEnd(6), 'especiais/golpes');
for (const l of linhas) console.log(l.s.padEnd(16), String(l.v).padEnd(9), (Math.round(l.taxa * 100) + '%').padEnd(6), `${Math.round((l.especiais / Math.max(1, l.golpes)) * 100)}%`);
console.log('\npares mais desequilibrados (vitórias do primeiro):');
for (const [a, b, t] of pares.sort((x, y) => Math.abs(y[2] - 0.5) - Math.abs(x[2] - 0.5)).slice(0, 8)) console.log(`  ${a} x ${b}: ${Math.round(t * 100)}%`);
