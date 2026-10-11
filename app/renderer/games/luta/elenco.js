// Fighters and stages (plan .specs/planos/jogo-luta.md). TODOS = every fighter with box data (the training
// page offers all of them); LUTADORES = the ones open at the online table, shared by the app, the spectators
// and the server's re-simulation. Phase 1 ships online with two (owner's pick); phase 2 opens the rest by
// adding their slugs to ONLINE.
import joao from './dados/joao-gomes.js';
import chico from './dados/chico-science.js';
import balestrin from './dados/balestrin.js';
import cariani from './dados/cariani.js';
import bistecone from './dados/bistecone.js';
import eddie from './dados/eddie-murphy.js';
import keanu from './dados/keanu.js';
import jesus from './dados/jesus.js';
import ryan from './dados/ryan-gosling.js';
import marina from './dados/marina-silva.js';
import peter from './dados/peter-griffin.js';
import caneta from './dados/caneta-azul.js';
import jinwoo from './dados/jin-woo.js';
import nami from './dados/nami.js';

export const TODOS = {
  'joao-gomes': { nome: 'JOÃO GOMES', dados: joao, voz: 'masculino', cenario: 'sertao-vaquejada' },
  'chico-science': { nome: 'CHICO SCIENCE', dados: chico, voz: 'masculino', cenario: 'mangue-recife' },
  balestrin: { nome: 'BALESTRIN', dados: balestrin, voz: 'masculino-grave', cenario: 'academia' },
  cariani: { nome: 'CARIANI', dados: cariani, voz: 'masculino', cenario: 'laboratorio' },
  bistecone: { nome: 'BISTECONE', dados: bistecone, voz: 'masculino', cenario: 'estudio-live' },
  'eddie-murphy': { nome: 'EDDIE MURPHY', dados: eddie, voz: 'masculino', cenario: 'palco-show' },
  keanu: { nome: 'KEANU', dados: keanu, voz: 'masculino-grave', cenario: 'rua-neon' },
  jesus: { nome: 'JESUS', dados: jesus, voz: 'masculino', cenario: 'mar-da-galileia' },
  'ryan-gosling': { nome: 'RYAN GOSLING', dados: ryan, voz: 'masculino', cenario: 'rua-neon' },
  'marina-silva': { nome: 'MARINA SILVA', dados: marina, voz: 'feminino', cenario: 'floresta' },
  'peter-griffin': { nome: 'PETER GRIFFIN', dados: peter, voz: 'masculino-grave', cenario: 'quintal-suburbio' },
  'caneta-azul': { nome: 'CANETA AZUL', dados: caneta, voz: 'masculino', cenario: 'palco-show' },
  'jin-woo': { nome: 'SUNG JIN-WOO', dados: jinwoo, voz: 'masculino', cenario: 'masmorra-portal' },
  nami: { nome: 'NAMI', dados: nami, voz: 'feminino', cenario: 'recife-de-coral' },
};

// owner, 11/10: all 14 at the online table
const ONLINE = Object.keys(TODOS);
export const LUTADORES = Object.fromEntries(ONLINE.map((s) => [s, TODOS[s]]));
export const SLUGS = Object.keys(LUTADORES);

export const MAPAS = ['sertao-vaquejada', 'mangue-recife', 'academia', 'laboratorio', 'estudio-live', 'floresta', 'rua-neon',
  'masmorra-portal', 'mar-da-galileia', 'recife-de-coral', 'quintal-suburbio', 'palco-show'];
