// "Your internet is losing everyone's voice" warning (plan .specs/planos/voz-direta.md), without the app.
// Usage: node test/recebe-mal-unit.js
import { criarAvisoRecebe } from '../app/renderer/recebe-mal.js';

let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };

// Feeds `segundos` of polls every 4 s: each friend sends 50 packets/s and loses `perda` of them.
function rodar(aviso, amigos, segundos, t0 = 0, cont = {}) {
  let disparou = 0;
  for (let t = t0; t <= t0 + segundos * 1000; t += 4000) {
    const lista = amigos.map(({ id, perda, via = 'p2p' }) => {
      const c = (cont[id + via] ||= { n: 0, l: 0 });
      c.n += Math.round(200 * (1 - perda)); c.l += Math.round(200 * perda);
      return { userId: id, via, packets: c.n, lost: c.l };
    });
    if (aviso(lista, t)) disparou++;
  }
  return disparou;
}

let a = criarAvisoRecebe();
ok(rodar(a, [{ id: 'ana', perda: 0.08 }, { id: 'beto', perda: 0.08 }, { id: 'caio', perda: 0 }], 60) === 1, 'perde 8% de 2 amigos ao mesmo tempo: avisa uma vez');
a = criarAvisoRecebe();
ok(rodar(a, [{ id: 'ana', perda: 0.2 }, { id: 'beto', perda: 0 }, { id: 'caio', perda: 0.01 }], 60) === 0, 'só um amigo perdendo (a rede é dele): não avisa');
a = criarAvisoRecebe();
ok(rodar(a, [{ id: 'ana', perda: 0.03 }, { id: 'beto', perda: 0.04 }], 60) === 0, 'perda abaixo de 5%: não avisa');
a = criarAvisoRecebe();
const cont = {};
const ruim = [{ id: 'ana', perda: 0.1 }, { id: 'beto', perda: 0.1 }];
const n1 = rodar(a, ruim, 300, 0, cont), n2 = rodar(a, ruim, 400, 304000, cont);
ok(n1 === 1 && n2 === 1, `segue ruim: avisa de novo só depois de 10 min (${n1} nos primeiros 5 min, ${n2} depois)`);
a = criarAvisoRecebe();
// few packets (friends mostly muted / silent): nothing to judge
let disparou = 0;
for (let t = 0, n = 0, l = 0; t <= 60000; t += 4000) { n += 20; l += 5; if (a([{ userId: 'ana', via: 'p2p', packets: n, lost: l }, { userId: 'beto', via: 'p2p', packets: n, lost: l }], t)) disparou++; }
ok(disparou === 0, 'menos de 400 pacotes na janela: não julga');
a = criarAvisoRecebe();
// the voice changes path mid-window (counters restart): no false alarm from the jump
disparou = 0;
for (let t = 0, n = 0; t <= 60000; t += 4000) { n += 200; const via = t < 30000 ? 'sfu' : 'voz'; const base = t < 30000 ? n : n - 6000; if (a([{ userId: 'ana', via, packets: base, lost: 0 }, { userId: 'beto', via, packets: base, lost: 0 }], t)) disparou++; }
ok(disparou === 0, 'voz troca de caminho no meio: contadores recomeçam, sem alarme falso');

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo OK');
process.exit(falhas ? 1 : 0);
