// Fight sounds from the sim's events (plan jogo-luta.md): impacts, falls, round/KO, fighter grunts. The take
// of each grunt is picked from (tick, player), so a rollback replaying a tick picks the same one.
import { TODOS as LUTADORES } from './elenco.js';
import { MOVES } from './golpes.js';

const TAKES = { esforco: 5, 'golpe-forte': 3, dor: 5, 'dor-forte': 3, pulo: 3, nocaute: 3, vitoria: 3, poder: 3 };
const IMPACTO = [null, 'soco-leve', 'soco-forte', 'chute-leve', 'chute-forte', 'chute-forte'];   // by move id
// the bright, hissy ones play softer
const VOL = { apito: 0.45, spray: 0.5, giz: 0.45, chiado: 0.5, rabisco: 0.55, folhas: 0.6, coro: 0.6, onda: 0.9 };

// volume(): the app's game volume (follows deafen); niveis(): this PC's fight settings { musica, efeitos, vozes }
export function criarSons(assets, slugs, volume = () => 0.7, niveis = () => ({ musica: 0.6, efeitos: 0.85, vozes: 0.85 })) {
  const audios = new Map();
  const tocar = (arq, vol, tipo = 'efeitos') => {
    const v = vol * volume() * (niveis()[tipo] ?? 1);
    if (v <= 0) return;
    let a = audios.get(arq);
    if (!a) { a = new Audio(arq); audios.set(arq, a); }
    const c = a.cloneNode(); c.volume = Math.min(1, v); c.play().catch(() => {});
  };
  const sfx = (nome, vol = 0.7) => tocar(assets.som(`sfx/${nome}.ogg`), vol * (VOL[nome] ?? 1));
  const voz = (p, tipo, f) => {
    const n = 1 + ((((f * 2654435761) >>> 0) + p * 7) % TAKES[tipo]);
    tocar(assets.som(`vozes/${LUTADORES[slugs[p]]?.voz || 'masculino'}/${tipo}-${n}.ogg`), 0.8, 'vozes');
  };
  const evento = (e) => {
    const m = MOVES[e.m];
    if (e.t === 'golpe' && m?.som && !m.proj) sfx(m.som, 0.75);
    if (e.t === 'golpe') {
      sfx(e.m === 2 || e.m === 4 ? 'whoosh-forte' : 'whoosh-leve', 0.45);
      if (e.m === 2) voz(e.p, 'golpe-forte', e.f); else if (e.f % 3 === 0) voz(e.p, 'esforco', e.f);
    }
    if (e.t === 'acerto' && m?.somAcerto && !e.cine) sfx(m.somAcerto, 0.75);
    if (e.t === 'acerto') { sfx(IMPACTO[e.m] || 'soco-leve', 0.9); voz(e.p, e.ko ? 'nocaute' : e.dano > 60 ? 'dor-forte' : 'dor', e.f); }
    if (e.t === 'bloqueio') sfx('bloqueio', 0.6);
    if (e.t === 'acerto' && e.combo >= 3) sfx('combo-ding', 0.4);
    if (e.t === 'perfeito') sfx('vitoria-jingle', 0.5);
    if (e.t === 'projetil') { sfx(m?.som || 'projetil', m?.som ? 0.75 : 0.5); voz(e.p, 'golpe-forte', e.f); }
    if (e.t === 'super') { sfx('super-ativacao', 0.8); voz(e.p, 'poder', e.f); }
    if (e.t === 'choque') sfx('explosao', 0.6);
    // the cinematic super's beats (view.js): a sound effect or one of the fighter's voice takes
    if (e.t === 'cena-som') { if (e.nome.startsWith('voz:')) voz(e.p, e.nome.slice(4), e.f); else sfx(e.nome, 0.8); }
    if (e.t === 'cine') sfx('super-ativacao', 0.6);
    if (e.t === 'sem-mana') sfx('menu-erro', 0.35);
    if (e.t === 'dash') sfx('whoosh-leve', 0.35);
    if (e.t === 'contra') { sfx('teleporte', 0.6); voz(e.p, 'golpe-forte', e.f); }
    if (e.t === 'pousou') sfx('aterrissar', 0.35);
    if (e.t === 'chao') sfx('queda-chao', 0.7);
    if (e.t === 'ko') sfx('ko', 0.8);
    if (e.t === 'tempo') sfx('tempo-acabando', 0.3);
    if (e.t === 'round') sfx('round-comeca', 0.5);
    if (e.t === 'fim') { sfx('vitoria-jingle', 0.6); if (e.p < 2) voz(e.p, 'vitoria', e.f); }
  };
  // background loop at low volume; the browser lets it start only after a user gesture
  let musica = null, nomeMusica = null;
  const tocarMusica = (nome) => {
    if (nomeMusica === nome) return;
    musica?.pause();
    musica = new Audio(assets.som(`musica/${nome}.ogg`));
    nomeMusica = nome;
    musica.loop = true; musica.volume = Math.min(1, 0.35 * volume() * (niveis().musica ?? 0.6));
    musica.play().catch(() => {});
  };
  const pararMusica = () => { musica?.pause(); musica = null; nomeMusica = null; };
  const ajustarVolume = () => { if (musica) musica.volume = Math.min(1, 0.35 * volume() * (niveis().musica ?? 0.6)); };
  return { evento, sfx, tocarMusica, pararMusica, ajustarVolume };
}
