// Local fighting game page (phase 0 of .specs/planos/jogo-luta.md): training against a dummy and two
// players on one PC. No network: both input bytes come from this machine.
// Opened by `npx electron test/luta-treino.js` during development; the in-call table comes in phase 1.
import { novoEstado, step, personagem, fb, F, G, PH, LEFT, RIGHT } from './sim.js';
import { Entrada, TECLAS } from './entrada.js';
import { Tela } from './view.js';
import { AssetsLuta } from './assets.js';
import { TODOS as LUTADORES } from './elenco.js';
import { EditorCaixas } from './editor-caixas.js';
import { CPU } from './ia.js';

const q = new URLSearchParams(location.search);
const BASE = q.get('base') || '../../../../assets/jogo-luta/final';
const SLUGS = [q.get('p1') || 'joao-gomes', q.get('p2') || 'chico-science'];
const MODOS = [
  ['cpu-medio', 'contra o computador (médio)'],
  ['cpu-dificil', 'contra o computador (difícil)'],
  ['cpu-facil', 'contra o computador (fácil)'],
  ['boneco', 'treino: boneco parado'],
  ['defende', 'treino: boneco que defende tudo'],
  ['2p', '2 jogadores no mesmo PC'],
];
let modo = q.get('modo') ? Math.max(0, MODOS.findIndex(([m]) => m === q.get('modo'))) : 0;
let cpu = null;

const ctx = { dados: SLUGS.map((s) => LUTADORES[s].dados), params: SLUGS.map(personagem) };
const canvas = document.getElementById('tela');
const ajuda = document.getElementById('ajuda');
const CENARIO = q.get('cenario') || LUTADORES[SLUGS[0]].cenario;
const assets = await new AssetsLuta(BASE).carregarLuta(SLUGS, CENARIO, (p) => { ajuda.textContent = `carregando ${Math.round(p * 100)}%`; });
const tela = new Tela(canvas, assets, SLUGS, SLUGS.map((s) => LUTADORES[s].nome), CENARIO);
tela.dados = ctx.dados;
tela.vidaMax = ctx.params.map((p) => p.vida);
const entrada = new Entrada(window);
const editor = new EditorCaixas(tela, ctx.dados, SLUGS);
let s = novoEstado(ctx, 1);

// ---- sound: fighter grunts, variation picked from (tick, player) so a replay picks the same take ----
const audios = new Map();
function tocar(arq, vol = 0.8) {
  let a = audios.get(arq);
  if (!a) { a = new Audio(arq); audios.set(arq, a); }
  const c = a.cloneNode(); c.volume = vol; c.play().catch(() => {});
}
const TAKES = { esforco: 5, 'golpe-forte': 3, dor: 5, 'dor-forte': 3, pulo: 3, nocaute: 3, vitoria: 3, poder: 3 };
function voz(p, tipo, f) {
  const n = 1 + (((f * 2654435761) >>> 0) + p * 7) % TAKES[tipo];
  tocar(assets.som(`vozes/${LUTADORES[SLUGS[p]].voz}/${tipo}-${n}.ogg`));
}
const sfx = (nome, vol = 0.7) => tocar(assets.som(`sfx/${nome}.ogg`), vol);
// move id -> impact sound (1 jab, 2 heavy, 3 kick, 4 sweep, 5 jump kick)
const IMPACTO = [null, 'soco-leve', 'soco-forte', 'chute-leve', 'chute-forte', 'chute-forte'];
function som(e) {
  if (e.t === 'golpe') {
    sfx(e.m === 2 || e.m === 4 ? 'whoosh-forte' : 'whoosh-leve', 0.45);
    if (e.m === 2) voz(e.p, 'golpe-forte', e.f); else if (e.f % 3 === 0) voz(e.p, 'esforco', e.f);
  }
  if (e.t === 'acerto') { sfx(IMPACTO[e.m] || 'soco-leve', 0.9); voz(e.p, e.ko ? 'nocaute' : e.dano > 60 ? 'dor-forte' : 'dor', e.f); }
  if (e.t === 'bloqueio') sfx('bloqueio', 0.6);
  if (e.t === 'pousou') sfx('aterrissar', 0.35);
  if (e.t === 'chao') sfx('queda-chao', 0.7);
  if (e.t === 'ko') sfx('ko', 0.8);
  if (e.t === 'tempo') sfx('tempo-acabando', 0.3);
  if (e.t === 'round') sfx('round-comeca', 0.5);
  if (e.t === 'fim') { sfx('vitoria-jingle', 0.6); if (e.p < 2) voz(e.p, 'vitoria', e.f); }
}

// background music (M turns it off/on); the browser only lets it start after the first key press
const musica = new Audio(assets.som('musica/luta-2.ogg'));
musica.loop = true; musica.volume = 0.25;
let musicaLigada = true;
addEventListener('keydown', () => { if (musicaLigada && musica.paused) musica.play().catch(() => {}); });
sfx('round-comeca', 0.5);

// ---- one scheduler for the 60 Hz sim, fed by requestAnimationFrame and a backup timer ----
const PASSO = 1000 / 60;
let acc = 0, ultimo = performance.now();
function avancar() {
  const agora = performance.now();
  acc += Math.min(250, agora - ultimo);
  ultimo = agora;
  if (editor.ativo) { acc = 0; return; }            // editor pauses the fight
  while (acc >= PASSO) {
    acc -= PASSO;
    const ev = [];
    const [m] = MODOS[modo];
    let in0, in1;
    if (m === '2p') { in0 = entrada.teclado(TECLAS.p1) | entrada.controle(0); in1 = entrada.teclado(TECLAS.p2) | entrada.controle(1); }
    else {
      in0 = entrada.teclado(TECLAS.solo) | entrada.controle(0);
      if (m.startsWith('cpu-')) { if (!cpu || cpu.nivel !== m) { cpu = new CPU(1, m.slice(4), ctx); cpu.nivel = m; } in1 = cpu.entrada(s); }
      else in1 = m === 'defende' ? (s[fb(1) + F.FACE] > 0 ? LEFT : RIGHT) : 0;   // hold back = block
    }
    step(s, in0, in1, ctx, ev);
    if (ev.length) tela.eventos(ev, som);
  }
}
function quadro() { avancar(); tela.desenhar(s); editor.desenhar(); requestAnimationFrame(quadro); }
setInterval(avancar, 4);
requestAnimationFrame(quadro);

function textoAjuda() {
  const m = MODOS[modo][0];
  const ctrl = m === '2p'
    ? '<b>P1</b> WASD, C soco, F soco forte, V chute · <b>P2</b> setas, Num1 soco, Num4 forte, Num2 chute'
    : '<b>Mover</b> WASD/setas · <b>J</b> soco · <b>U</b> soco forte · <b>K</b> chute · <b>baixo+K</b> rasteira · <b>I</b> especial · <b>frente+I</b> especial 2 · <b>I+U</b> com a barra cheia = SUPER · segurar para trás defende';
  ajuda.innerHTML = `${MODOS[modo][1]} · ${ctrl}<br><b>Tab</b> troca o modo · <b>R</b> recomeça · <b>M</b> música · <b>1</b>/<b>2</b> trocam o lutador do P1/P2 · <b>F1</b> caixas de acerto · <b>F2</b> editor de caixas · controle USB funciona`;
}
textoAjuda();
addEventListener('keydown', (e) => {
  if (e.code === 'F2') { e.preventDefault(); editor.ativo = !editor.ativo; entrada.ativo = !editor.ativo; tela.caixas = editor.ativo || tela.caixas; return; }
  if (editor.tecla(e)) return;
  if (e.code === 'Tab') { e.preventDefault(); modo = (modo + 1) % MODOS.length; s = novoEstado(ctx, 1); cpu = null; textoAjuda(); }
  if (e.code === 'KeyR') { s = novoEstado(ctx, 1); cpu = null; }
  if (e.code === 'KeyM') { musicaLigada = !musicaLigada; if (musicaLigada) musica.play().catch(() => {}); else musica.pause(); }
  if (e.code === 'F1') { e.preventDefault(); tela.caixas = !tela.caixas; }
  // 1 / 2: next fighter for player 1 / player 2 (reloads with the new pair and their stage)
  if ((e.code === 'Digit1' || e.code === 'Digit2') && !editor.ativo) {
    const todos = Object.keys(LUTADORES), i = e.code === 'Digit1' ? 0 : 1;
    const par = [...SLUGS]; par[i] = todos[(todos.indexOf(par[i]) + 1) % todos.length];
    location.search = `?p1=${par[0]}&p2=${par[1]}`;
  }
});

// test hook: lets test/luta-treino.js read the state and press buttons
window.__luta = { estado: () => s, ctx, tela, editor, desenhar: () => { tela.desenhar(s); editor.desenhar(); } };
