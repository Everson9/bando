// Fighting game simulation tests (plan .specs/planos/jogo-luta.md): determinism, the GGPO-style
// synctest (rewind 1-8 ticks and redo must give the same state) and frame data scenarios.
// Usage: node test/luta-sim.js
import { novoEstado, step, checksum, copiar, personagem, arte, fb, F, G, PH, ST, LEFT, RIGHT, DOWN, UP, LP, HP, KK, FP } from '../app/renderer/games/luta/sim.js';
import joao from '../app/renderer/games/luta/dados/joao-gomes.js';
import chico from '../app/renderer/games/luta/dados/chico-science.js';

const ctx = { dados: [joao, chico], params: [personagem('joao-gomes'), personagem('chico-science')] };
let falhas = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FALHA'} ${msg}`); if (!cond) falhas++; };

// deterministic "random" inputs, with held buttons like a person (changes every few ticks)
function entradas(n, semente) {
  let x = semente >>> 0 || 1;
  const r = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
  const out = [new Uint8Array(n), new Uint8Array(n)];
  for (let p = 0; p < 2; p++) {
    let cur = 0;
    for (let i = 0; i < n; i++) { if (r() % 7 === 0) cur = r() & 0x7f; out[p][i] = cur; }
  }
  return out;
}

function rodar(n, ins, ate = n, s = novoEstado(ctx, 7)) {
  for (let i = 0; i < ate; i++) step(s, ins[0][i], ins[1][i], ctx);
  return s;
}

// 1. same inputs, same result
{
  const N = 10000, ins = entradas(N, 42);
  const a = checksum(rodar(N, ins)), b = checksum(rodar(N, ins));
  ok(a === b, `10 mil quadros duas vezes dão o mesmo checksum (${a.toString(16)})`);
  const meio = rodar(N, ins, 5000), salvo = copiar(meio);
  for (let i = 5000; i < N; i++) step(salvo, ins[0][i], ins[1][i], ctx);
  ok(checksum(salvo) === a, 'salvar no meio, carregar e seguir dá o mesmo checksum');
  const s = rodar(N, ins);
  ok(s[G.PHASE] === PH.END || s[G.ROUND] >= 1, `partida aleatória termina ou segue sem quebrar (fase ${s[G.PHASE]}, round ${s[G.ROUND]}, vencedor ${s[G.WINNER]})`);
}

// 2. synctest: every tick, rewind k ticks and redo with the same inputs
{
  const N = 6000, ins = entradas(N, 99);
  const s = novoEstado(ctx, 7), hist = [];
  let divergiu = -1, maxMs = 0;
  for (let i = 0; i < N && divergiu < 0; i++) {
    hist.push(copiar(s));
    step(s, ins[0][i], ins[1][i], ctx);
    const k = 1 + (i % 8);
    if (i + 1 >= k) {
      const t0 = performance.now();
      const r = copiar(hist[i + 1 - k]);
      for (let j = i + 1 - k; j <= i; j++) step(r, ins[0][j], ins[1][j], ctx);
      maxMs = Math.max(maxMs, performance.now() - t0);
      if (checksum(r) !== checksum(s)) divergiu = i;
    }
    if (hist.length > 16) hist[hist.length - 17] = null;
  }
  ok(divergiu < 0, `synctest em ${N} quadros sem divergência${divergiu >= 0 ? ` (divergiu no ${divergiu})` : ''}`);
  ok(maxMs < 2, `refazer até 8 quadros leva ${maxMs.toFixed(3)} ms (< 2 ms)`);
}

// helpers for scenarios: skip the intro, put fighters at a distance
function luta(dist = 200) {
  const s = novoEstado(ctx, 1);
  for (let i = 0; i < 100; i++) step(s, 0, 0, ctx);
  const meio = s[fb(0) + F.X] + s[fb(1) + F.X] >> 1;
  s[fb(0) + F.X] = meio - (dist >> 1) * FP; s[fb(1) + F.X] = meio + (dist >> 1) * FP;
  return s;
}
function segurar(s, n, a, b) { const ev = []; for (let i = 0; i < n; i++) step(s, a, b, ctx, ev); return ev; }

// 3. scenarios
{
  let s = luta();
  ok(s[G.PHASE] === PH.FIGHT, 'depois da intro a luta começa');
  const hp = s[fb(1) + F.HP];
  let ev = segurar(s, 1, LP, 0); ev = ev.concat(segurar(s, 20, 0, 0));
  const acerto = ev.find((e) => e.t === 'acerto');
  ok(acerto && s[fb(1) + F.HP] < hp, `soco de perto acerta (${acerto ? `quadro ${acerto.f}, dano ${acerto.dano}` : 'não acertou'})`);

  s = luta();
  ev = segurar(s, 1, LP, RIGHT).concat(segurar(s, 20, 0, RIGHT));      // P2 faces left, so RIGHT = back
  ok(ev.some((e) => e.t === 'bloqueio') && s[fb(1) + F.HP] === ctx.params[1].vida, 'segurar para trás defende o soco');

  s = luta();
  ev = segurar(s, 1, KK | DOWN, RIGHT).concat(segurar(s, 30, DOWN, RIGHT));
  ok(ev.some((e) => e.t === 'acerto'), 'rasteira passa pela defesa em pé');

  s = luta();
  ev = segurar(s, 1, KK | DOWN, RIGHT | DOWN).concat(segurar(s, 30, DOWN, RIGHT | DOWN));
  ok(ev.some((e) => e.t === 'bloqueio'), 'defesa agachada segura a rasteira');

  s = luta();
  ev = segurar(s, 1, KK | DOWN, 0).concat(segurar(s, 8, 0, 0));
  ok(s[fb(1) + F.ST] === ST.KD, 'rasteira derruba');

  s = luta(600);
  ev = segurar(s, 1, LP, 0).concat(segurar(s, 20, 0, 0));
  ok(!ev.some((e) => e.t === 'acerto'), 'soco de longe não acerta');

  s = luta();
  s[G.TIMER] = 2; s[fb(1) + F.HP] = 500;
  segurar(s, 3, 0, 0);
  ok(s[G.PHASE] === PH.KO && s[G.ROUNDWIN] === 0 && s[G.WINS0] === 1, 'tempo acabou: vence quem tem mais vida');

  s = luta();
  s[fb(1) + F.HP] = 10;
  ev = segurar(s, 1, HP, 0).concat(segurar(s, 30, 0, 0));
  ok(s[fb(1) + F.ST] === ST.KO && ev.some((e) => e.t === 'ko'), 'soco forte com pouca vida é K.O.');
  segurar(s, 400, 0, 0);
  ok(s[G.ROUND] === 2 && s[G.PHASE] !== PH.END, 'depois do K.O. vem o round 2');

  // match: P1 wins two rounds
  s = luta();
  for (let r = 0; r < 2; r++) { s[fb(1) + F.HP] = 1; segurar(s, 1, LP, 0); segurar(s, 450, 0, 0); for (let i = 0; s[G.PHASE] !== PH.FIGHT && i < 300; i++) step(s, 0, 0, ctx); const m = s[fb(0) + F.X] + s[fb(1) + F.X] >> 1; s[fb(0) + F.X] = m - 100 * FP; s[fb(1) + F.X] = m + 100 * FP; }
  ok(s[G.PHASE] === PH.END && s[G.WINNER] === 0, `melhor de 3: dois rounds ganhos encerram a partida (vencedor ${s[G.WINNER]})`);

  s = luta();
  segurar(s, 1, UP | RIGHT, 0);
  segurar(s, 20, 0, 0);
  ok(s[fb(0) + F.Y] > 0, 'pulo sai do chão');
  segurar(s, 60, 0, 0);
  ok(s[fb(0) + F.Y] === 0 && s[fb(0) + F.ST] !== ST.JUMP, 'e volta ao chão');
}

// 3b. specials (João = player 0, Chico = player 1)
{
  const SPb = 128;
  let s = luta(380);
  let ev = segurar(s, 1, SPb, 0).concat(segurar(s, 40, 0, 0));
  ok(ev.some((e) => e.t === 'acerto' && e.m === 6) && s[fb(1) + F.ST] === ST.KD, 'laço do João pega de longe (380 px) e derruba');

  s = luta(330);
  ev = segurar(s, 1, SPb | RIGHT, 0).concat(segurar(s, 80, 0, RIGHT));
  ok(ev.some((e) => e.t === 'projetil' && e.m === 7) && ev.some((e) => e.t === 'acerto' && e.m === 7), 'pisada do piseiro: a onda viaja e passa pela defesa em pé');

  s = luta(700);
  ev = segurar(s, 1, SPb | RIGHT, 0).concat(segurar(s, 80, 0, RIGHT | DOWN));
  ok(ev.some((e) => e.t === 'bloqueio' && e.m === 7), 'defesa agachada segura a onda pelo chão');

  s = luta(700);
  ev = segurar(s, 1, 0, SPb).concat(segurar(s, 80, 0, 0));
  ok(ev.some((e) => e.t === 'acerto' && e.m === 9), 'alfaia do Chico: a onda sonora acerta de longe');

  {
    // two waves at the same height (Chico x Chico) cancel; João's ground wave and the high alfaia pass each other
    const ctx2 = { dados: [chico, chico], params: [personagem('chico-science'), personagem('chico-science')] };
    const s2 = novoEstado(ctx2, 1);
    for (let i = 0; i < 100; i++) step(s2, 0, 0, ctx2);
    const ev2 = [];
    step(s2, SPb, SPb, ctx2, ev2);
    for (let i = 0; i < 80; i++) step(s2, 0, 0, ctx2, ev2);
    ok(ev2.some((e) => e.t === 'choque') && !ev2.some((e) => e.t === 'acerto'), 'duas alfaias se encontram e se anulam');
  }

  s = luta(500);
  ev = segurar(s, 1, SPb | HP, 0).concat(segurar(s, 30, 0, 0));
  ok(!ev.some((e) => e.t === 'super') && ev.some((e) => e.t === 'golpe' && e.m === 6), 'sem barra cheia, Especial + soco forte é o especial normal');

  s = luta(500);
  s[fb(0) + F.METER] = 1000;
  const hp = s[fb(1) + F.HP];
  ev = segurar(s, 1, SPb | HP, 0).concat(segurar(s, 120, 0, 0));
  const hits = ev.filter((e) => e.t === 'acerto' && e.m === 8).length;
  ok(ev.some((e) => e.t === 'super') && s[fb(0) + F.METER] < 1000 && hits >= 2, `super Valeu o Boi: gasta a barra e acerta ${hits} vezes (${hp - s[fb(1) + F.HP]} de dano)`);

  // the cinematic: a clean catch freezes the fight into the scene (clock stopped, scene frames), the victim falls at the end
  s = luta(500);
  s[fb(0) + F.METER] = 1000;
  const evc = segurar(s, 1, SPb | HP, 0);
  let cena = null, relogio = 0, arteA = new Set(), arteV = new Set();
  for (let i = 0; i < 260 && !cena?.fim; i++) {
    evc.push(...segurar(s, 1, 0, 0));
    if (s[G.CINE] && !cena) { cena = { hp: s[fb(1) + F.HP] }; relogio = s[G.TIMER]; }
    if (s[G.CINE]) { arteA.add(arte(s, 0)[0]); arteV.add(arte(s, 1)[0]); }
    if (cena && !s[G.CINE] && !cena.fim) cena.fim = { timer: s[G.TIMER], st: s[fb(1) + F.ST], hp: s[fb(1) + F.HP] };
  }
  ok(cena?.fim && cena.fim.timer === relogio && arteA.has('super2-a') && arteA.has('super2-b') && arteV.has('dano-super') && cena.fim.st === ST.KD && hp - cena.fim.hp >= 250,
    `super cinematográfico: a luta congela na cena (relógio parado, 12 quadros do atacante, reação de quem apanha) e quem apanhou cai (${cena?.fim ? hp - cena.fim.hp : 0} de dano)`);
  // blocked, the super is just a blocked hit: no scene
  s = luta(320);
  s[fb(0) + F.METER] = 1000;
  const evb = segurar(s, 1, SPb | HP, RIGHT).concat(segurar(s, 60, 0, RIGHT));
  ok(evb.some((e) => e.t === 'bloqueio') && !evb.some((e) => e.t === 'cine'), 'super defendido: só um golpe bloqueado, sem cena');

  s = luta(300);
  s[fb(1) + F.METER] = 1000;
  ev = segurar(s, 1, 0, SPb | HP).concat(segurar(s, 120, 0, 0));
  ok(ev.some((e) => e.t === 'super' && e.p === 1) && ev.filter((e) => e.t === 'acerto' && e.m === 11).length >= 2, 'super manguebeat do Chico acerta várias vezes');
}

// 3d. owner's gameplay round (11/10): dash, backdash, a jump that clears the opponent, mana
{
  const SPb = 128;
  let s = luta(500);
  const x0 = s[fb(0) + F.X];
  segurar(s, 1, RIGHT, 0); segurar(s, 2, 0, 0); segurar(s, 1, RIGHT, 0); segurar(s, 16, 0, 0);
  ok(s[fb(0) + F.X] - x0 > 120 * FP, `toque duplo pra frente = dash (${(s[fb(0) + F.X] - x0) / FP | 0} px)`);
  s = luta(500);
  const x1 = s[fb(0) + F.X];
  segurar(s, 1, LEFT, 0); segurar(s, 2, 0, 0); segurar(s, 1, LEFT, 0);
  const invul = s[fb(0) + F.INVUL];
  segurar(s, 18, 0, 0);
  ok(x1 - s[fb(0) + F.X] > 90 * FP && invul > 0, `toque duplo pra trás = recuo invencível no começo (${(x1 - s[fb(0) + F.X]) / FP | 0} px)`);
  s = luta(200);
  segurar(s, 1, UP | RIGHT, 0); segurar(s, 60, 0, 0);
  ok(s[fb(0) + F.X] > s[fb(1) + F.X], 'pulo pra frente passa por cima do adversário');
  s = luta(700);
  const evm = [];
  for (let i = 0; i < 3; i++) evm.push(...segurar(s, 1, SPb, 0), ...segurar(s, 45, 0, 0));
  ok(evm.filter((e) => e.t === 'golpe' && e.m === 6).length === 2 && evm.some((e) => e.t === 'sem-mana'), 'mana: 2 especiais seguidos, o 3º não sai');
  segurar(s, 150, 0, 0);
  const ev2 = segurar(s, 1, SPb, 0);
  ok(ev2.some((e) => e.t === 'golpe' && e.m === 6), 'a mana volta com o tempo e o especial sai de novo');
}

// 3c. every fighter's three specials fire and do their thing, against a dummy (Chico) at a few distances
{
  const { ESPECIAIS, MOVES } = await import('../app/renderer/games/luta/golpes.js');
  const { contexto } = await import('../app/renderer/games/luta/apurar.js');
  const { TODOS } = await import('../app/renderer/games/luta/elenco.js');
  const ruins = [];
  for (const slug of Object.keys(ESPECIAIS)) {
    if (!TODOS[slug]) continue;
    const c = contexto([slug, 'chico-science']);
    for (const [botao, id] of Object.entries(ESPECIAIS[slug])) {
      const m = MOVES[id];
      let feito = false;
      for (const dist of [200, 330, 480, 650]) {
        const s = novoEstado(c, 1);
        for (let i = 0; i < 100; i++) step(s, 0, 0, c);
        const meio = s[fb(0) + F.X] + s[fb(1) + F.X] >> 1;
        s[fb(0) + F.X] = meio - (dist >> 1) * FP; s[fb(1) + F.X] = meio + (dist >> 1) * FP;
        if (botao === 'super') s[fb(0) + F.METER] = 1000;
        const hp0 = s[fb(0) + F.HP], meter0 = s[fb(0) + F.METER];
        if (m.cura) s[fb(0) + F.HP] = hp0 - 200;
        const inp = botao === 'esp2' ? 128 | RIGHT : botao === 'super' ? 128 | HP : 128;
        const ev = [];
        step(s, inp, 0, c, ev);
        if (m.contra) {
          // the dummy attacks into the counter: a punch, and a sweep for the ones that duck or fall (the art dodges high)
          const base = copiar(s);
          for (const atk of [LP, KK | DOWN]) {
            const t = copiar(base), ev2 = [];
            for (let i = 0; i < m.startup + 2; i++) step(t, 0, 0, c, ev2);
            t[fb(1) + F.X] = t[fb(0) + F.X] + Math.min(dist, 200) * FP;
            for (let i = 0; i < 30; i++) step(t, 0, i === 0 ? atk : (atk & DOWN), c, ev2);
            if (ev2.some((e) => e.t === 'contra') && ev2.some((e) => e.t === 'acerto' && e.m === id)) feito = true;
          }
        } else {
          for (let i = 0; i < 160; i++) step(s, 0, 0, c, ev);
          const saiu = ev.some((e) => (e.t === 'golpe' || e.t === 'super') && e.m === id);
          if (m.dmg || m.proj?.dmg) feito = saiu && ev.some((e) => e.t === 'acerto' && e.m === id);
          else if (m.barra) feito = saiu && s[fb(0) + F.METER] > meter0;
          else if (m.cura) feito = saiu && s[fb(0) + F.HP] > hp0 - 200;
          else feito = saiu;                                // shield / movement: it just has to come out
        }
        if (feito) break;
      }
      if (!feito) ruins.push(`${slug}:${m.nome}`);
    }
  }
  ok(!ruins.length, `os 42 especiais dos 14 lutadores saem e fazem efeito${ruins.length ? ` (falharam: ${ruins.join(', ')})` : ''}`);
  // synctest with specials for a few mixed pairs
  let divergiu = null;
  for (const par of [['balestrin', 'nami'], ['keanu', 'jesus'], ['cariani', 'jin-woo'], ['peter-griffin', 'bistecone']]) {
    const c = contexto(par), ins = entradas(3000, par[0].length * 31 + par[1].length);
    const s = novoEstado(c, 3), hist = [];
    for (let i = 0; i < 3000 && !divergiu; i++) {
      hist.push(copiar(s));
      step(s, ins[0][i], ins[1][i], c);
      const k = 1 + (i % 8);
      if (i + 1 >= k) {
        const r = copiar(hist[i + 1 - k]);
        for (let j = i + 1 - k; j <= i; j++) step(r, ins[0][j], ins[1][j], c);
        if (checksum(r) !== checksum(s)) divergiu = `${par.join(' x ')} no quadro ${i}`;
      }
      if (hist.length > 16) hist[hist.length - 17] = null;
    }
  }
  ok(!divergiu, `synctest com especiais em 4 duplas variadas${divergiu ? ` (divergiu: ${divergiu})` : ''}`);
}

// 4. SIM_VER must follow the sim files (both apps and the server compare it)
{
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['scripts/luta-simver.js', '--conferir'], { encoding: 'utf8' });
  ok(r.status === 0, `versao.js em dia com os arquivos da simulação (${(r.stdout || '').trim()})`);
}

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo OK');
process.exit(falhas ? 1 : 0);
