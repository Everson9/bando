// Fighters and stages available in the online table (plan .specs/planos/jogo-luta.md). Shared by the app,
// the spectators and the server's re-simulation, so a fighter only becomes playable once their box data
// is imported here. Phase 1 ships with two (owner's pick); phase 2 adds the rest.
import joao from './dados/joao-gomes.js';
import chico from './dados/chico-science.js';

export const LUTADORES = {
  'joao-gomes': { nome: 'JOÃO GOMES', dados: joao, voz: 'masculino', cenario: 'sertao-vaquejada' },
  'chico-science': { nome: 'CHICO SCIENCE', dados: chico, voz: 'masculino', cenario: 'mangue-recife' },
};
export const SLUGS = Object.keys(LUTADORES);

export const MAPAS = ['sertao-vaquejada', 'mangue-recife', 'academia', 'laboratorio', 'estudio-live', 'floresta', 'rua-neon',
  'masmorra-portal', 'mar-da-galileia', 'recife-de-coral', 'quintal-suburbio', 'palco-show'];
