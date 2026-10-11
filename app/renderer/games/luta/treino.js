// Local fighting game page (phase 0 of .specs/planos/jogo-luta.md): training against a dummy and two
// players on one PC. No network: both input bytes come from this machine.
// Opened by `npx electron test/luta-treino.js` during development; the in-call table comes in phase 1.
import { novoEstado, step, personagem, fb, F, G, PH, LEFT, RIGHT } from './sim.js';
import { Entrada, TECLAS } from './entrada.js';
import { Tela, carregarAssets } from './view.js';
import { EditorCaixas } from './editor-caixas.js';
import joao from './dados/joao-gomes.js';
import chico from './dados/chico-science.js';

const q = new URLSearchParams(location.search);
const BASE = q.get('base') || '../../../../assets';
const SLUGS = [q.get('p1') || 'joao-gomes', q.get('p2') || 'chico-science'];
const NOMES = { 'joao-gomes': 'JOÃO GOMES', 'chico-science': 'CHICO SCIENCE' };
const DADOS = { 'joao-gomes': joao, 'chico-science': chico };
const VOZ = { 'joao-gomes': 'masculino', 'chico-science': 'masculino' };
const MODOS = [
  ['boneco', 'treino: boneco parado'],
  ['defende', 'treino: boneco que defende tudo'],
  ['2p', '2 jogadores no mesmo PC'],
];
let modo = 0;

const ctx = { dados: SLUGS.map((s) => DADOS[s]), params: SLUGS.map(personagem) };
const canvas = document.getElementById('tela');
const ajuda = document.getElementById('ajuda');
const assets = await carregarAssets(BASE, SLUGS, q.get('cenario') || 'sertao-vaquejada');
const tela = new Tela(canvas, assets, SLUGS, SLUGS.map((s) => NOMES[s] || s));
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
  tocar(`${BASE}/jogo-luta/som/vozes/${VOZ[SLUGS[p]] || 'masculino'}/${tipo}-${n}.ogg`);
}
function som(e) {
  if (e.t === 'golpe') { if (e.m === 2) voz(e.p, 'golpe-forte', e.f); else if (e.f % 3 === 0) voz(e.p, 'esforco', e.f); }
  if (e.t === 'acerto') voz(e.p, e.ko ? 'nocaute' : e.dano > 60 ? 'dor-forte' : 'dor', e.f);
  if (e.t === 'fim' && e.p < 2) voz(e.p, 'vitoria', e.f);
}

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
      in1 = m === 'defende' ? (s[fb(1) + F.FACE] > 0 ? LEFT : RIGHT) : 0;   // hold back = block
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
    : '<b>Mover</b> WASD/setas · <b>J</b> soco · <b>U</b> soco forte · <b>K</b> chute · <b>baixo+K</b> rasteira · segurar para trás defende';
  ajuda.innerHTML = `${MODOS[modo][1]} · ${ctrl}<br><b>Tab</b> troca o modo · <b>R</b> recomeça · <b>F1</b> caixas de acerto · <b>F2</b> editor de caixas · controle USB funciona`;
}
textoAjuda();
addEventListener('keydown', (e) => {
  if (e.code === 'F2') { e.preventDefault(); editor.ativo = !editor.ativo; entrada.ativo = !editor.ativo; tela.caixas = editor.ativo || tela.caixas; return; }
  if (editor.tecla(e)) return;
  if (e.code === 'Tab') { e.preventDefault(); modo = (modo + 1) % MODOS.length; s = novoEstado(ctx, 1); textoAjuda(); }
  if (e.code === 'KeyR') s = novoEstado(ctx, 1);
  if (e.code === 'F1') { e.preventDefault(); tela.caixas = !tela.caixas; }
});

// test hook: lets test/luta-treino.js read the state and press buttons
window.__luta = { estado: () => s, ctx, tela, editor, desenhar: () => { tela.desenhar(s); editor.desenhar(); } };
