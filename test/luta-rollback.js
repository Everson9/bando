// Rollback netcode test (plans .specs/planos/jogo-luta.md, luta-p2p.md): two "PCs" in one process, each with
// its own 60 Hz clock (started at different times), linked by a fake data channel that delays every packet
// (latency + jitter, no order, some lost) and has a 500 ms hiccup. The Hub only gets the 1 s blocks and
// relays them to the spectator. Both must end in the same state, equal to an offline replay of the inputs
// that were really pressed, the spectator too, and the Hub's log must be what was pressed.
// Usage: node test/luta-rollback.js
import { novoEstado, step, checksum, personagem, G, PH, copiar } from '../app/renderer/games/luta/sim.js';
import { SessaoRollback, Espectador, MAX_ROLLBACK, fnv } from '../app/renderer/games/luta/rollback.js';
import joao from '../app/renderer/games/luta/dados/joao-gomes.js';
import chico from '../app/renderer/games/luta/dados/chico-science.js';

const ctx = { dados: [joao, chico], params: [personagem('joao-gomes'), personagem('chico-science')] };
let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };

let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);

function cenario({ nome, lat = [30, 30], jitter = 20, soluco = null, atraso = 2, ticks = 12000, skew = 37, queda = null, perda = 0 }) {
  seed = 777;
  const inicial = novoEstado(ctx, 5);
  const fila = [];                 // {t, para, lote}
  const espect = new Espectador(ctx, inicial);
  const hubLog = [[], []];         // what the Hub logged from each seat (the reconnecting PC rebuilds from it)
  // straight to the other PC: one-way latency, no order kept, `perda` of them lost
  const enviar = (de) => (lote) => {
    if (rnd() < perda) return;
    const t0 = agora;
    let t = t0 + lat[de] + rnd() * jitter;
    if (soluco && t0 >= soluco[0] && t0 < soluco[1]) t = Math.max(t, soluco[1] + lat[1 - de]);
    fila.push({ t, para: 1 - de, lote: JSON.parse(JSON.stringify(lote)) });
  };
  // the 1 s blocks to the Hub, which logs them and relays them to the spectator
  const hub = (p) => {
    for (let b; (b = pcs[p].blocoHub()); ) {
      b.bytes.forEach((x, i) => { hubLog[p][b.de + i] = x; });
      fila.push({ t: agora + 80, para: 2, de: p, lote: b });
    }
  };
  const pcs = [0, 1].map((p) => new SessaoRollback({ ctx, estado: inicial, eu: p, atraso, onEnviar: enviar(p) }));
  const verdade = [[], []];        // what each player really pressed per tick of their own session
  const cur = [0, 0];
  let agora = 0, voltou = -1;
  const passo = 1000 / 60;
  const prox = [0, skew];          // PC 1 starts later
  while ((pcs[0].atual < ticks || pcs[1].atual < ticks) && agora < ticks * passo * 1.5 + 5000) {
    agora += 1;
    for (let i = fila.length - 1; i >= 0; i--) {
      if (fila[i].t <= agora) {
        const m = fila.splice(i, 1)[0];
        if (queda && m.para === 1 && agora >= queda[0] && agora < queda[1]) continue;   // PC 1 is down: lost
        if (m.para === 2) espect.receber(m.de, m.lote.de, m.lote.bytes); else pcs[m.para].receber(m.lote);
      }
    }
    fila.sort((a, b) => a.t - b.t);
    // PC 1 comes back: a new session rebuilt from the Hub's log (luta:log), like mesa.js does after a reconnect
    if (queda && agora === queda[1]) {
      const log = hubLog.map((a) => Uint8Array.from({ length: a.length }, (_, i) => a[i] ?? 0));
      const f0 = Math.min(log[0].length, log[1].length), r0 = copiar(inicial);
      for (let f = 0; f < f0; f++) step(r0, log[0][f], log[1][f], ctx);
      const novo = new SessaoRollback({ ctx, estado: inicial, eu: 1, atraso, onEnviar: enviar(1) });
      novo.retomar(r0, f0, [...log[1]], [...log[0]]);
      // new channel: Ana starts her packets over; Beto gets back the inputs of his that Ana holds (echo)
      pcs[0].novoCanal();
      const eco = Array.from(pcs[0].deles.subarray(log[1].length, pcs[0].ultimoRemoto + 1));
      novo.adotarMeus(log[1].length, eco);
      const tem = log[1].length + eco.length;
      for (let f = tem; f < verdade[1].length; f++) verdade[1][f] = undefined;   // never left his PC: lost
      for (let f = tem; f < f0 + atraso; f++) verdade[1][f] = 0;
      pcs[1] = novo;
      voltou = f0;
    }
    for (let p = 0; p < 2; p++) {
      if (queda && p === 1 && agora >= queda[0] && agora < queda[1]) continue;     // down: no ticks
      if (agora % 50 === 0) pcs[p].enviar(true);   // the 50 ms timer: repeats what may have been lost
      if (agora < prox[p]) continue;
      prox[p] += passo * (p ? 1.0007 : 1);       // PC 1's clock is a little slow
      if (pcs[p].atual >= ticks) { pcs[p].enviar(true); hub(p); continue; }
      if (rnd() < 0.12) cur[p] = Math.floor(rnd() * 128);
      const alvo = pcs[p].atual + pcs[p].atraso;
      if (!pcs[p].local.has(alvo)) verdade[p][alvo] = cur[p];
      pcs[p].tick(cur[p]);
      hub(p);
    }
    espect.avancar([], false, ticks);
  }
  // drain: let both reach the end with everything delivered, then the last (partial) blocks
  for (const m of fila.sort((a, b) => a.t - b.t)) { if (m.para === 2) espect.receber(m.de, m.lote.de, m.lote.bytes); else pcs[m.para].receber(m.lote); }
  for (const p of [0, 1]) for (let b; (b = pcs[p].blocoHub(true)) && b.de < ticks; ) { espect.receber(p, b.de, b.bytes); b.bytes.forEach((x, i) => { hubLog[p][b.de + i] = x; }); if (b.bytes.length < 60) break; }
  espect.avancar([], true, ticks);
  // offline replay of the true inputs
  const r = copiar(inicial);
  const fim = Math.min(pcs[0].atual, pcs[1].atual);
  for (let f = 0; f < fim; f++) step(r, verdade[0][f] ?? 0, verdade[1][f] ?? 0, ctx);
  const csA = checksum(pcs[0].s), csB = checksum(pcs[1].s), csR = checksum(r);
  console.log(`-- ${nome}: tick A ${pcs[0].atual} B ${pcs[1].atual}, espectador ${espect.atual}${voltou >= 0 ? `, B voltou no quadro ${voltou}` : ''}`);
  for (const p of [0, 1]) console.log(`   PC${p}: ${JSON.stringify(pcs[p].stats)} dessinc ${pcs[p].dessincronias}`);
  ok(pcs[0].atual === pcs[1].atual, `${nome}: os dois chegaram ao mesmo quadro (${pcs[0].atual})`);
  ok(csA === csB && csA === csR, `${nome}: estados iguais nos dois PCs e no replay offline`);
  ok(pcs[0].dessincronias === 0 && pcs[1].dessincronias === 0, `${nome}: nenhuma dessincronia pelos checksums`);
  ok(Math.max(pcs[0].stats.maxProfundidade, pcs[1].stats.maxProfundidade) <= MAX_ROLLBACK, `${nome}: rollback nunca passou de ${MAX_ROLLBACK} quadros`);
  ok(Math.max(pcs[0].stats.maxMs, pcs[1].stats.maxMs) < 4, `${nome}: refazer leva no máximo ${Math.max(pcs[0].stats.maxMs, pcs[1].stats.maxMs).toFixed(2)} ms`);
  if (espect.atual === fim) ok(checksum(espect.s) === csR, `${nome}: espectador chega ao mesmo estado`);
  else ok(false, `${nome}: espectador parou no ${espect.atual} de ${fim}`);
  // the judge: the Hub's log is what was really pressed, and each side's hash of the other's inputs matches it
  const igual = [0, 1].every((p) => { for (let f = 0; f < fim; f++) if ((hubLog[p][f] ?? 0) !== (verdade[p][f] ?? 0)) return false; return true; });
  ok(igual, `${nome}: o log do Hub é o que foi apertado`);
  const rf = [0, 1].map((p) => pcs[p].rhFinal(fim));
  ok(rf.every((x, p) => x && x.h === fnv(Uint8Array.from({ length: fim }, (_, f) => hubLog[1 - p][f] ?? 0), x.de, x.n)), `${nome}: a conferência final (rhFinal) bate com o log do outro`);
  return { r, pcs };
}

cenario({ nome: 'rede boa (30+30 ms)', lat: [15, 15], jitter: 10, atraso: 1 });
cenario({ nome: 'rede média (60 ms ± 20)', lat: [30, 30], jitter: 20, atraso: 2 });
cenario({ nome: 'rede ruim + engasgo de 500 ms + 5% de pacotes perdidos', lat: [50, 70], jitter: 40, atraso: 3, soluco: [60000, 60500], perda: 0.05 });
cenario({ nome: 'perda pesada (25%)', lat: [30, 30], jitter: 30, atraso: 2, perda: 0.25, ticks: 6000 });
cenario({ nome: 'Beto cai 3 s no meio e volta pelo log do Hub', lat: [30, 30], jitter: 20, atraso: 2, queda: [70000, 73000] });

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo OK');
process.exit(falhas ? 1 : 0);
