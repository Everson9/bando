// The fight table inside the call (plan .specs/planos/jogo-luta.md). Same shape as the golf/pool views:
// new LutaView(host, opts), update(table, myId) on every game:update, frames(d) for luta:frames, destroy().
// Steps follow table.luta.etapa: boneco (pick) -> mapa (vote) -> carregando (assets, then 'pronto') ->
// conectando (the fighters' data channel, plan luta-p2p.md) -> luta (rollback session for the two fighters
// over that channel, spectator replay of the Hub's 1 s blocks for everyone else) -> finalizando -> apurando.
import { novoEstado, step, G, PH } from './sim.js';
import { SessaoRollback, Espectador, BLOCO } from './rollback.js';
import { CanalLuta } from './p2p.js';
import { contexto } from './apurar.js';
import { Entrada, TECLAS } from './entrada.js';
import { Tela } from './view.js';
import { AssetsLuta } from './assets.js';
import { criarSons } from './sons.js';
import { LUTADORES, SLUGS, MAPAS, TODOS } from './elenco.js';
import { CPU } from './ia.js';
import { carregarConfig, salvarConfig, mapaTeclas, nomeTecla, ACOES, PADRAO_CONFIG, mapaPad, nomeBotao, BOTOES_PAD } from './config.js';
import { personagem } from './sim.js';
import { SIM_VER } from './versao.js';

const NOME_MAPA = { 'sertao-vaquejada': 'Vaquejada', 'mangue-recife': 'Mangue', academia: 'Academia', laboratorio: 'Laboratório', 'estudio-live': 'Estúdio de live', floresta: 'Floresta', 'rua-neon': 'Rua neon', 'masmorra-portal': 'Masmorra', 'mar-da-galileia': 'Mar da Galileia', 'recife-de-coral': 'Recife de coral', 'quintal-suburbio': 'Quintal', 'palco-show': 'Palco' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PASSO = 1000 / 60;
const COM_CANAL = new Set(['conectando', 'luta', 'finalizando']);
const FORCAR_MS = 50;      // a packet at least this often, even while waiting (a lost one must not stall both)
const ECO_MS = 3000;       // rejoined: how long to wait for my own recent inputs back from the opponent

let estiloPosto = false;
function estilo() {
  if (estiloPosto) return;
  estiloPosto = true;
  const st = document.createElement('style');
  st.textContent = `
  .luta-host { position: relative; width: 100%; aspect-ratio: 16 / 9; max-height: 100%; background: #000; border-radius: var(--r-md, 10px); overflow: hidden; }
  .luta-host canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .luta-tela { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 18px;
    background: #0d0a12 center / cover no-repeat; color: var(--text, #EEF0F3); font: 600 15px/1.4 "Barlow Condensed", system-ui, sans-serif; text-align: center; }
  .luta-tela::before { content: ''; position: absolute; inset: 0; background: rgba(8, 6, 12, 0.55); }
  .luta-tela > * { position: relative; }
  .luta-tit { font-size: 30px; font-weight: 800; letter-spacing: 0.5px; text-shadow: 0 2px 0 #000; }
  .luta-sub { color: var(--muted, #A3AAB6); font-size: 15px; }
  .luta-grade { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; max-width: 92%; }
  .luta-card { position: relative; width: 132px; border-radius: var(--r-md, 10px); border: 2px solid var(--line, #2A2F3A); background: rgba(21, 23, 28, 0.85); padding: 6px; cursor: pointer; color: inherit; font: inherit; }
  .luta-card img { width: 100%; aspect-ratio: 1; object-fit: contain; display: block; }
  .luta-card.mapa img { aspect-ratio: 3 / 2; object-fit: cover; border-radius: 6px; }
  .luta-card b { display: block; font-size: 15px; font-weight: 700; margin-top: 4px; }
  .luta-card.cursor { border-color: var(--accent, #C8F25A); }
  .luta-card.ok { border-color: var(--accent, #C8F25A); background: rgba(200, 242, 90, 0.16); }
  .luta-card .marca { position: absolute; top: 6px; font-size: 13px; font-weight: 800; padding: 1px 6px; border-radius: 4px; }
  .luta-card .marca.p1 { left: 6px; background: #d9443a; color: #fff; }
  .luta-card .marca.p2 { right: 6px; background: #3a7bd9; color: #fff; }
  .luta-barra { width: min(420px, 80%); height: 12px; border-radius: 6px; background: rgba(255,255,255,0.12); overflow: hidden; }
  .luta-barra i { display: block; height: 100%; background: var(--accent, #C8F25A); width: 0; }
  .luta-tempo { font-size: 22px; font-weight: 800; color: var(--accent, #C8F25A); }
  .luta-logo { width: min(520px, 70%); }
  .luta-aviso { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); background: rgba(14, 15, 18, 0.88); color: var(--text, #EEF0F3);
    font: 600 15px/1.4 "Barlow Condensed", system-ui, sans-serif; padding: 5px 12px; border-radius: var(--r-sm, 6px); pointer-events: none;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 94%; }
  `;
  document.head.appendChild(st);
}

export class LutaView {
  // opts: { net, roomId, now(): server ms, nameOf(uid), volume(), base: assets URL, ice(): ICE servers, onGone(view) }
  constructor(host, opts) {
    estilo();
    this.host = host; this.o = opts;
    host.classList.add('luta-host');
    this.canvas = document.createElement('canvas');
    this.camada = document.createElement('div');
    this.aviso = document.createElement('div'); this.aviso.className = 'luta-aviso'; this.aviso.hidden = true;
    host.append(this.canvas, this.camada, this.aviso);
    // a click inside the fight (cards, buttons, the fight itself) focuses the tile and never toggles it off
    this.onClique = (e) => { e.stopPropagation(); this.o.onFocar?.(); };
    host.addEventListener('click', this.onClique);
    this.camada.addEventListener('input', (e) => { const k = e.target?.dataset?.vol; if (!k) return; this.cfg[k] = +e.target.value; salvarConfig(this.cfg); this.sons?.ajustarVolume(); this.treino?.sons?.ajustarVolume(); });
    this.assets = new AssetsLuta(opts.base);
    this.assets.iniciar();
    this.entrada = new Entrada(window);
    this.cfg = carregarConfig();
    try { this.bot = localStorage.getItem('bando.lutaBot') === 'true'; } catch { this.bot = false; }
    this.mapa = mapaTeclas(this.cfg);
    this.mapaPadAtual = mapaPad(this.cfg);
    const nomePad = (id) => (/xbox|xinput/i.test(id) ? 'Xbox' : /dualshock|dualsense|playstation|054c/i.test(id) ? 'PlayStation' : 'controle');
    this.onPadOn = (e) => this.avisar(`Controle conectado (${nomePad(e.gamepad.id)}) · Start pausa · botões nas Configurações`, 5000);
    this.onPadOff = () => this.avisar('Controle desconectado', 3000);
    window.addEventListener('gamepadconnected', this.onPadOn);
    window.addEventListener('gamepaddisconnected', this.onPadOff);
    this.niveis = () => this.cfg;
    this.sons = null;
    this.tb = null; this.me = null;
    this.matchId = null;        // fight currently set up (session or spectator)
    this.carregou = null;       // matchId whose assets are loaded
    this.cursor = 0; this.cursorMapa = MAPAS.length; // last slot = random
    this.ultimoEnvioCursor = 0;
    this.pendentes = [];        // luta:frames that arrived before the fight was set up
    this.pendP2p = [];          // the opponent's packets that arrived before the session
    this.canal = null;          // data channel with the opponent (fighters only)
    this.treino = null;         // local fight against the CPU while the table waits
    this.onKey = (e) => this.tecla(e);
    window.addEventListener('keydown', this.onKey);
    this.vivo = true;
    this.loop();
    this.iv = setInterval(() => this.avancar(), 4);
  }

  destroy() {
    this.vivo = false;
    this.canal?.fechar(); this.canal = null;
    this.treino?.sons?.pararMusica();
    clearTimeout(this.treinoT); clearTimeout(this.avisoT);
    this.treino = null;
    clearInterval(this.iv);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('gamepadconnected', this.onPadOn);
    window.removeEventListener('gamepaddisconnected', this.onPadOff);
    this.entrada.fechar();
    this.sons?.pararMusica();
    this.host.classList.remove('luta-host');
    this.host.removeEventListener('click', this.onClique);
    this.canvas.remove(); this.camada.remove(); this.aviso.remove();
    this.o.onGone?.(this);
  }

  assento() { return this.tb ? this.tb.seats.findIndex((s) => s.userId === this.me) : -1; }
  pedir(move) {
    return this.o.net.request('game:move', { roomId: this.o.roomId, matchId: this.tb?.matchId, move }).then((r) => { if (r && !r.ok) this.avisar(r.error); return r; });
  }
  avisar(txt, ms = 2500) {
    this.aviso.textContent = txt; this.aviso.hidden = false;
    clearTimeout(this.avisoT); this.avisoT = setTimeout(() => { this.aviso.hidden = true; }, ms);
  }

  update(tb, me) {
    const antes = this.tb;
    this.tb = tb; this.me = me;
    if (!this.sons) this.sons = criarSons(this.assets, tb.luta?.bonecos || SLUGS.slice(0, 2), this.o.volume, this.niveis);
    this.sons.ajustarVolume();
    const L = tb.luta, et = tb.phase === 'playing' ? L?.etapa : null;
    if (et && this.treino) this.pararTreino();
    if (et === 'boneco' && antes?.luta?.etapa !== 'boneco') {
      const e = L.escolha[me]; this.cursor = Math.max(0, SLUGS.indexOf(e?.boneco));
      this.sons.tocarMusica('selecao');
    }
    if (et === 'mapa' && antes?.luta?.etapa !== 'mapa') this.cursorMapa = MAPAS.length;
    if ((et === 'carregando' || et === 'conectando' || et === 'luta' || et === 'finalizando' || et === 'apurando') && this.carregou !== tb.matchId && this.carregando !== tb.matchId) this.carregar(tb);
    // A new match while the last fight's session is still here (phase 'open' keeps it for the result): drop it
    // now. Left alive it kept ticking and acked the old fight over the new channel, so the opponent's new
    // session thought I held its first inputs and never sent them (15/10: both stuck at tick 8).
    if (tb.phase === 'playing' && this.matchId && this.matchId !== tb.matchId) { this.matchId = null; this.sess = null; this.esp = null; }
    if (et === 'luta' && this.carregou === tb.matchId && this.matchId !== tb.matchId) this.montarLuta(tb);
    if (tb.phase === 'open' && this.matchId && tb.result?.matchId === this.matchId) this.resultado = tb.result;
    if (tb.phase === 'open' && !tb.result) { this.matchId = null; this.sess = null; this.esp = null; }
    this.sincCanal(tb);
    this.desenharCamada();
  }

  // The data channel follows the table: open while this seat fights, renegotiated on each new epoch.
  sincCanal(tb) {
    const L = tb.luta, eu = this.assento();
    const quer = tb.phase === 'playing' && eu >= 0 && L?.p2p && COM_CANAL.has(L.etapa) && this.carregou === tb.matchId;
    if (!quer) {
      if (this.canal && (tb.phase !== 'playing' || this.canalMid !== tb.matchId || eu < 0)) { this.canal.fechar(); this.canal = null; }
      return;
    }
    if (!this.canal || this.canalMid !== tb.matchId) {
      this.canal?.fechar();
      const mid = (this.canalMid = tb.matchId);
      this.pendP2p = [];
      const canal = (this.canal = new CanalLuta({
        eu,
        ice: () => this.o.ice?.() || [],
        sinal: (epoch, data) => this.o.net.request('luta:signal', { roomId: this.o.roomId, matchId: mid, epoch, data }),
        onPacote: (m) => this.pacote(m),
        onAberto: (x) => {
          if (canal !== this.canal) return;
          this.rtt = x.rtt;
          this.pedir({ tipo: 'p2p', epoch: canal.epoch, ice: x.ice, ms: x.ms });
          if (this.sess?.esperandoEco) this.pedirEco();
        },
        onCaiu: (epoch) => {
          if (canal !== this.canal || this.tb?.luta?.p2p?.epoch !== epoch) return;
          this.pedir({ tipo: 'p2p-cair', epoch });
        },
      }));
      // a fresh view in the middle of a fight (rejoin, minimized and back): the other side still holds the
      // old channel, so ask the Hub for a new epoch
      if (L.etapa !== 'conectando') { this.pedir({ tipo: 'p2p-cair', epoch: L.p2p.epoch }); return; }
    }
    if (L.p2p.epoch > this.canal.epoch) { this.canal.iniciar(L.p2p.epoch); this.sess?.novoCanal(); }
  }
  // The other seat's signalling (luta:signal), relayed by the Hub.
  sinal(d) {
    if (this.canal && d.matchId === this.canalMid) this.canal.sinal(d.epoch, d.data);
  }
  pacote(m) {
    // The last fight's session, still ticking, can send over this channel: those carry another match. An
    // opponent on 0.2.53 sends no mid; its old fight shows as a tick far beyond this fight's clock (its ack
    // would make the new session skip its first inputs and freeze at tick 8).
    if (m.mid != null && m.mid !== this.canalMid) return;
    const L = this.tb?.matchId === this.canalMid ? this.tb.luta : null;
    if (m.mid == null && m.t === 'in' && L?.inicio && Number(m.atual) > Math.max(0, (this.o.now() - L.inicio) * 0.06) + 120) return;
    const sess = this.matchId === this.canalMid ? this.sess : null;
    if (m.t === 'in') {
      if (sess) sess.receber(m);
      else { this.pendP2p.push(m); if (this.pendP2p.length > 300) this.pendP2p.shift(); }
    } else if (m.t === 'eco?') {
      // the opponent came back without their latest inputs: send them the ones of theirs I hold
      if (sess && Number.isInteger(m.de) && m.de >= 0) this.canal?.enviar({ t: 'eco', de: m.de, bytes: Array.from(sess.deles.subarray(m.de, Math.max(m.de, Math.min(sess.ultimoRemoto + 1, m.de + 4096)))) });
    } else if (m.t === 'eco') {
      if (sess?.esperandoEco && Number.isInteger(m.de) && Array.isArray(m.bytes)) { sess.adotarMeus(m.de, m.bytes.slice(0, 4096)); sess.esperandoEco = false; }
    }
  }
  pedirEco() {
    const sess = this.sess;
    clearInterval(this.ecoT);
    const t0 = performance.now();
    const pede = () => {
      if (!sess.esperandoEco || this.sess !== sess) return clearInterval(this.ecoT);
      if (performance.now() - t0 > ECO_MS) { sess.esperandoEco = false; return clearInterval(this.ecoT); }   // goes on without them
      this.canal?.enviar({ t: 'eco?', de: sess.ecoDe });
    };
    pede();
    this.ecoT = setInterval(pede, 300);
  }

  async carregar(tb) {
    const mid = tb.matchId, L = tb.luta;
    this.carregando = mid;
    this.sons?.pararMusica();
    this.sons = criarSons(this.assets, L.bonecos, this.o.volume, this.niveis);
    let ok = true;
    try {
      await this.assets.carregarLuta(L.bonecos, L.mapa, (p) => { this.progresso = p; this.desenharCamada(); });
      // without the fighters' art there is no fight to show: don't say 'ready' (the server cancels in 30 s)
      ok = L.bonecos.every((x) => this.assets.atlas[x]?.paginas?.every(Boolean));
    } catch (e) { ok = false; }
    if (!ok) { this.carregando = null; this.avisar('Não consegui baixar a arte da luta. Confira a internet.', 8000); return; }
    if (!this.vivo || this.tb?.matchId !== mid) return;
    this.carregou = mid; this.carregando = null;
    if (this.assento() >= 0 && this.tb.luta?.etapa === 'carregando') this.pedir({ tipo: 'pronto', simVer: SIM_VER });
    this.sincCanal(this.tb);
    if (this.tb.luta?.etapa === 'luta') this.montarLuta(this.tb);
    this.desenharCamada();
  }

  // Sets up the fight: rollback session for a fighter, replay for a spectator. Joining mid-fight (or back
  // from a reconnect) starts from the server's log.
  async montarLuta(tb) {
    const L = tb.luta, mid = tb.matchId;
    this.matchId = mid; this.resultado = null; this.fimEnviado = false; this.fimQuadro = null; this.cpuBot = null; this.forcarAt = 0;
    const ctx = contexto(L.bonecos);
    const inicial = novoEstado(ctx, L.semente);
    const eu = this.assento();
    this.tela = new Tela(this.canvas, this.assets, L.bonecos, L.bonecos.map((s, i) => `${LUTADORES[s]?.nome || s} · ${this.o.nameOf(tb.seats[i]?.userId)}`), L.mapa);
    this.tela.dados = ctx.dados; this.tela.vidaMax = ctx.params.map((p) => p.vida);
    this.inicio = L.inicio;
    this.sons.tocarMusica(Math.random() < 0.5 ? 'luta-1' : 'luta-2');
    const atrasado = this.o.now() > L.inicio + 200;
    this.entrouAtrasado = atrasado ? Math.round(this.o.now() - L.inicio) : 0; this.andouEm = null;
    const evento = (ev) => this.tela?.eventos(ev, this.sons.evento);
    if (eu >= 0) {
      const sess = new SessaoRollback({ ctx, estado: inicial, eu, atraso: this.atrasoPorPing(),
        onEnviar: (lote) => { if (this.sess === sess && this.canalMid === mid) this.canal?.enviar({ t: 'in', mid, ...lote }); },
        onEvento: evento });
      this.sess = sess;
      this.esp = null;
      for (const m of this.pendP2p.splice(0)) sess.receber(m);
    } else {
      this.esp = new Espectador(ctx, inicial);
      this.sess = null;
    }
    if (atrasado) {
      let r = null;
      for (let k = 0; k < 4 && !r?.ok; k++) {
        if (k) await new Promise((ok) => setTimeout(ok, 700 * k));
        if (!this.vivo || this.matchId !== mid) return;
        r = await this.o.net.request('luta:log', { roomId: this.o.roomId, matchId: mid }).catch(() => null);
      }
      if (!this.vivo || this.matchId !== mid) return;
      if (r?.ok) {
        const dec = (x) => Uint8Array.from(atob(x || ''), (c) => c.charCodeAt(0));
        const ins = [dec(r.in0), dec(r.in1)];
        if (this.esp) { this.esp.receber(0, 0, [...ins[0]]); this.esp.receber(1, 0, [...ins[1]]); this.esp.avancar([], true); }
        else {
          const f0 = Math.min(ins[0].length, ins[1].length), s = novoEstado(ctx, L.semente);
          for (let f = 0; f < f0; f++) step(s, ins[0][f], ins[1][f], ctx);
          this.sess.retomar(s, f0, [...ins[eu]], [...ins[1 - eu]]);
          // my inputs after the Hub's last block only the opponent has: get them back before going on
          this.sess.esperandoEco = true; this.sess.ecoDe = ins[eu].length;
          if (this.canal?.aberto) this.pedirEco();
        }
      }
    }
    for (const d of this.pendentes.splice(0)) this.frames(d);
    this.desenharCamada();
  }

  // Inputs go straight to the opponent (half the channel's round trip, measured while it opened): 1 tick of
  // input delay up to ~40 ms of round trip, 2 up to ~100, 3 above.
  atrasoPorPing() {
    const rtt = this.rtt ?? 60;
    return rtt <= 40 ? 1 : rtt <= 100 ? 2 : 3;
  }

  // The Hub's 1 s blocks: only spectators get them (the fighters have each other's inputs from the channel).
  frames(d) {
    if (!this.tb || d.matchId !== this.tb.matchId) return;
    if (this.matchId !== d.matchId) { this.pendentes.push(d); if (this.pendentes.length > 600) this.pendentes.shift(); return; }
    if (this.esp) this.esp.receber(d.assento, d.de, d.bytes);
  }
  // The blocks for the Hub (the judge), as they complete; `fim`: the last, partial one too.
  hub(fim = false) {
    const sess = this.sess, mid = this.matchId;
    for (let b; (b = sess.blocoHub(fim)); ) {
      this.o.net.request('game:input', { roomId: this.o.roomId, matchId: mid, ...b }).then((r) => {
        // the server holds up to r.ate: resend from that block on (only for this session)
        if (r && !r.ok && r.error === 'buraco' && Number.isInteger(r.ate) && this.sess === sess) { sess.hubProx = Math.floor((r.ate + 1) / BLOCO) * BLOCO; sess.parcialAte = null; }
      });
      if (b.bytes.length < BLOCO) break;
    }
  }

  avancar() {
    if (this.treino) return this.avancarTreino();
    if (!this.vivo || !this.sess || this.o.now() < this.inicio) return;
    const agora = performance.now();
    this.vigiarTrava(agora);
    this.acc = (this.acc ?? 0) + Math.min(250, agora - (this.ultimo ?? agora));
    this.ultimo = agora;
    while (this.acc >= PASSO) {
      this.acc -= PASSO;
      // preview/test bot (localStorage bando.lutaBot): the CPU plays this seat instead of the keyboard
      if (this.bot && !this.cpuBot) this.cpuBot = new CPU(this.sess.eu, 'medio', this.sess.ctx, 13);
      const inp = this.bot ? this.cpuBot.entrada(this.sess.s) : this.pausa || this.configAberta ? 0 : this.entrada.teclado(this.mapa) | this.entrada.controle(0, this.mapaPadAtual);
      if (this.sess.tick(inp)) this.andouEm = agora;
      this.hub();
      const s = this.sess.s;
      if (s[G.PHASE] === PH.END && this.fimQuadro == null) this.fimQuadro = this.sess.atual;
      if (s[G.PHASE] !== PH.END) this.fimQuadro = null;           // that end was a prediction, rolled back
    }
    if (agora - this.forcarAt >= FORCAR_MS) { this.forcarAt = agora; this.sess.enviar(true); }
    // the end, once both inputs up to it are here (then it's no prediction): the last block and 'fim' with the
    // hash of the opponent's inputs no block covered yet
    const rf = this.fimQuadro != null && !this.fimEnviado ? this.sess.rhFinal(this.fimQuadro) : null;
    if (rf) {
      this.fimEnviado = true;
      this.hub(true);
      const st = this.sess.stats;
      this.pedir({ tipo: 'fim', quadro: this.fimQuadro, rhFinal: rf, metricas: { ...st, maxMs: Math.round(st.maxMs * 100) / 100, dessinc: this.sess.dessincronias, atraso: this.sess.atraso, rtt: this.rtt ?? null, ice: this.canal?.ice ?? null, pacote: this.canal?.maiorPacote ?? null, epoch: this.canal?.epoch ?? null } });
    }
  }

  // A fighter stuck for 2 s in the middle of a fight (13/10: "congelava no começo da luta" with one friend,
  // no logs to tell why): one call report per fight with the session and the channel as they were.
  vigiarTrava(agora) {
    const sess = this.sess;
    if (this.tb?.luta?.etapa !== 'luta' || this.pausa) { this.andouEm = agora; return; }
    this.andouEm ??= agora;
    if (agora - this.andouEm < 2000 || this.travaAvisada === this.matchId) return;
    this.travaAvisada = this.matchId;
    const pc = this.canal?.pc, dc = this.canal?.dc, st = sess.stats || {};
    const relogio = Math.floor(((this.o.now() - this.inicio) * 60) / 1000);
    this.o.relatar?.({
      eu: sess.eu, atual: sess.atual, relogio, ultimoRemoto: sess.ultimoRemoto, ultimoLocal: sess.ultimoLocal, ackDeles: sess.ackDeles,
      eco: !!sess.esperandoEco, atraso: sess.atraso, rtt: this.rtt ?? null, esperas: st.esperas, pulos: st.pulos, rollbacks: st.rollbacks, maxMs: Math.round((st.maxMs || 0) * 10) / 10,
      canal: { aberto: !!this.canal?.aberto, epoch: this.canal?.epoch ?? null, ice: this.canal?.ice ?? null, pc: pc?.connectionState ?? null, iceSt: pc?.iceConnectionState ?? null, dc: dc?.readyState ?? null, buf: dc?.bufferedAmount ?? null },
      atrasadoNoInicio: this.entrouAtrasado ?? null, msParado: Math.round(agora - this.andouEm),
    });
  }

  loop() {
    if (!this.vivo) return;
    if (!this.host.isConnected) return this.destroy();
    // the pause belongs to one fight: when the round/match ends or the training stops it closes by itself
    if (this.pausa && !this.emLuta()) { this.pausa = false; this.desenharCamada(); }
    this.entrada.ativo = (!!this.sess || !!this.treino) && !this.pausa && !this.configAberta;
    const botao = this.entrada.botaoApertado(0);
    if (botao != null) {
      if (this.configAberta && this.esperandoBotao) { this.cfg.pad[this.esperandoBotao] = botao; this.esperandoBotao = null; this.aplicarConfig(); }
      else if (botao === 9 && this.emLuta()) { this.pausa = !this.pausa; this.desenharCamada(); }
    }
    if (this.treino?.tela) { this.treino.tela.desenhar(this.treino.s); requestAnimationFrame(() => this.loop()); return; }
    if (this.esp && this.tela) {
      // once the fight is over no more inputs come to push the spectator's safety margin: drop it
      const acabou = this.tb?.luta?.etapa !== 'luta';
      if (acabou) this.esp.folga = 0;
      const relogio = Math.floor(((this.o.now() - this.inicio) * 60) / 1000);
      const ev = []; this.esp.avancar(ev, acabou, Infinity, relogio); if (ev.length) this.tela.eventos(ev, this.sons.evento);
      this.plateiaSemBloco(acabou);
    }
    const s = this.sess?.s || this.esp?.s;
    if (s && this.tela) this.tela.desenhar(s);
    else if (!this.camada.firstChild) this.canvas.getContext('2d').clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.tb?.luta?.prazo) { const el = this.camada.querySelector('[data-tempo]'); if (el) el.textContent = Math.max(0, Math.ceil((this.tb.luta.prazo - this.o.now()) / 1000)); }
    requestAnimationFrame(() => this.loop());
  }

  // A spectator whose blocks stopped coming while the fight goes on (one lost between the log it read and the
  // live ones): read the log again, at most every 5 s.
  plateiaSemBloco(acabou) {
    const u = Math.min(...this.esp.ultimo), agora = performance.now();
    if (u !== this.espUlt) { this.espUlt = u; this.espUltAt = agora; return; }
    if (acabou || agora - (this.espUltAt || agora) < 4000 || agora - (this.espLogAt || 0) < 5000) return;
    this.espLogAt = agora;
    const esp = this.esp, mid = this.matchId;
    this.o.net.request('luta:log', { roomId: this.o.roomId, matchId: mid }).then((r) => {
      if (!r?.ok || this.esp !== esp) return;
      const dec = (x) => Uint8Array.from(atob(x || ''), (c) => c.charCodeAt(0));
      esp.receber(0, 0, [...dec(r.in0)]); esp.receber(1, 0, [...dec(r.in1)]);
    }).catch(() => {});
  }

  // ---- training against the CPU while the table waits (local only, nothing goes to the server) ----
  async comecarTreino(par) {
    const todos = Object.keys(TODOS);
    const slugs = par || [todos[(Math.random() * todos.length) | 0], todos[(Math.random() * todos.length) | 0]];
    const mapa = TODOS[slugs[0]].cenario;
    this.treino = { slugs, carregando: true };
    this.o.onFocar?.();                    // the training needs the big tile
    this.desenharCamada();
    this.avisar('carregando o treino...', 1500);
    try { await this.assets.carregarLuta(slugs, mapa); } catch { if (this.treino?.slugs === slugs) { this.pararTreino(); this.avisar('Não consegui carregar o treino. Confira a internet.', 5000); } return; }
    if (!this.vivo || !this.treino || this.treino.slugs !== slugs) return;
    const ctx = { dados: slugs.map((x) => TODOS[x].dados), params: slugs.map(personagem) };
    const tela = new Tela(this.canvas, this.assets, slugs, slugs.map((x) => TODOS[x].nome), mapa);
    tela.vidaMax = ctx.params.map((x) => x.vida);
    const sons = criarSons(this.assets, slugs, this.o.volume, this.niveis);
    this.treino = { slugs, ctx, s: novoEstado(ctx, 1), cpu: new CPU(1, 'medio', ctx, 5), tela, sons, acc: 0, ultimo: performance.now() };
    this.avisar('Treino · J soco · U forte · K chute · I especial · I+U super · 2x frente/trás = dash · 1/2 trocam · Esc pausa', 7000);
  }
  pararTreino() { this.treino?.sons?.pararMusica(); this.treino = null; this.aviso.hidden = true; this.desenharCamada(); }
  avancarTreino() {
    const t = this.treino;
    if (!t?.s) return;
    if (this.pausa || this.configAberta) { t.ultimo = performance.now(); t.acc = 0; return; }
    const agora = performance.now();
    t.acc += Math.min(250, agora - t.ultimo); t.ultimo = agora;
    while (t.acc >= PASSO) {
      t.acc -= PASSO;
      const ev = [];
      step(t.s, this.entrada.teclado(this.mapa) | this.entrada.controle(0, this.mapaPadAtual), t.cpu.entrada(t.s), t.ctx, ev);
      if (ev.length) t.tela.eventos(ev, t.sons.evento);
      if (t.s[G.PHASE] === PH.END && t.s[G.PHASEF] === 0 && !t.fim) { t.fim = true; this.treinoT = setTimeout(() => { if (this.vivo && this.treino === t) this.comecarTreino(t.slugs); }, 4000); }
    }
  }

  emLuta() { return !!this.treino?.s || ((!!this.sess || !!this.esp) && (this.tb?.luta?.etapa === 'luta' || this.tb?.luta?.etapa === 'finalizando')); }
  abrirConfig() { this.configAberta = true; this.o.onFocar?.(); this.desenharCamada(); }
  telaPausa() {
    const online = !this.treino;
    const sair = this.treino ? 'Sair do treino' : this.assento() >= 0 ? 'Desistir da luta' : 'Parar de assistir';
    return `<div class="luta-tela" style="background:rgba(8,6,12,0.82)"><div class="luta-tit">Pausa</div>
      ${online ? '<div class="luta-sub">A luta continua rolando pro outro lado: no online ninguém congela a partida</div>' : ''}
      <div class="luta-grade" style="flex-direction:column;align-items:center">
        <button class="luta-card ok" style="width:260px;padding:10px" data-pausa-continuar><b>Continuar</b></button>
        <button class="luta-card" style="width:260px;padding:10px" data-config><b>Configurações</b></button>
        ${online ? '<button class="luta-card" style="width:260px;padding:10px" data-pausa-min><b>Minimizar</b></button>' : ''}
        <button class="luta-card" style="width:260px;padding:10px;border-color:var(--danger,#FF5C61)" data-pausa-sair><b>${sair}</b></button></div>
      <div class="luta-sub">Esc ou Start do controle volta</div></div>`;
  }

  // ---- settings (this PC only) ----
  aplicarConfig() { salvarConfig(this.cfg); this.mapa = mapaTeclas(this.cfg); this.mapaPadAtual = mapaPad(this.cfg); this.sons?.ajustarVolume(); this.treino?.sons?.ajustarVolume(); this.desenharCamada(); }
  telaConfig() {
    const slider = (k, rot, ic) => `<label style="display:flex;align-items:center;gap:10px;font-size:16px"><img src="${this.assets.url(`ui/hud-icones/hud-icones_0${ic}.webp`)}" alt="" style="width:34px;height:34px">${rot}
      <input type="range" min="0" max="1" step="0.05" value="${this.cfg[k]}" data-vol="${k}" style="width:180px;accent-color:var(--accent,#C8F25A)"></label>`;
    const conflitos = [];
    const teclas = ACOES.map(([k, rot]) => {
      const atalho = this.o.atalhoDaTecla?.(this.cfg.teclas[k]);
      if (atalho) conflitos.push(`${nomeTecla(this.cfg.teclas[k])} também é o atalho de ${atalho}`);
      return `<button class="luta-card" style="width:auto;padding:6px 12px${atalho ? ';border-color:var(--danger,#FF5C61)' : ''}" data-tecla="${k}"><b>${rot}: ${this.esperandoTecla === k ? 'aperte a tecla…' : esc(nomeTecla(this.cfg.teclas[k]))}</b></button>`;
    }).join('');
    return `<div class="luta-tela" style="background-image:url('${this.assets.url('telas/configuracoes.webp')}')"><div class="luta-tit">Configurações</div>
      <div style="display:flex;flex-direction:column;gap:8px">${slider('musica', 'Música', 2)}${slider('efeitos', 'Efeitos', 3)}${slider('vozes', 'Vozes', 1)}</div>
      <div class="luta-sub">Teclas (clique e aperte a nova; as setas também movem sempre)</div>
      <div class="luta-grade">${teclas}</div>
      <div class="luta-sub">Controle (clique e aperte o botão no controle; o direcional e o analógico movem; Start pausa)</div>
      <div class="luta-grade">${BOTOES_PAD.map((k) => `<button class="luta-card" style="width:auto;padding:6px 12px" data-pad="${k}"><b>${ACOES.find(([a]) => a === k)[1]}: ${this.esperandoBotao === k ? 'aperte no controle…' : esc(nomeBotao(this.cfg.pad[k]))}</b></button>`).join('')}</div>
      ${conflitos.length ? `<div class="luta-sub" style="color:var(--danger,#FF5C61)">${esc(conflitos.join(' · '))}: troque uma das duas</div>` : ''}
      <div class="luta-grade"><button class="luta-card" style="width:auto;padding:6px 14px" data-config-padrao><b>Voltar ao padrão</b></button><button class="luta-card ok" style="width:auto;padding:6px 14px" data-config-fechar><b>Pronto</b></button></div></div>`;
  }

  // ---- screens over the canvas (pick, vote, loading, idle) ----
  desenharCamada() {
    // training, settings and pause take the whole tile: the app's lobby card steps aside meanwhile
    this.host.classList.toggle('luta-ocupada', !!(this.treino || this.configAberta || this.pausa));
    const tb = this.tb;
    if (!tb) return;
    const L = tb.luta, et = tb.phase === 'playing' ? L?.etapa : null, eu = this.assento();
    const fundo = (rel) => `background-image:url('${this.assets.url(rel)}')`;
    let html = '';
    if (!et) {
      const r = tb.result;
      html = `<div class="luta-tela" style="${fundo('telas/titulo.webp')}"><img class="luta-logo" src="${this.assets.url('ui/texto-logo.webp')}" alt="Pancadaria do Bando">
        ${r ? `<div class="luta-tit">${r.draw ? 'Empate' : r.winners.length ? `${esc(this.o.nameOf(r.winners[0]))} venceu` : 'Sem resultado'}</div><div class="luta-sub">${esc(r.how)}${r.ranked ? '' : ' · não contou no ranking'}${tb.seats.length === 2 ? ' · a próxima começa sozinha' : ''}</div>`
          : `<div class="luta-sub">${tb.seats.length < 2 ? 'Esperando o segundo lutador sentar' : 'Mesa cheia: quem abriu começa'}${tb.aviso ? ` · ${esc(tb.aviso)}` : ''}</div>`}
        </div>`;
    } else if (et === 'boneco') {
      const marcas = (slug) => tb.seats.map((s, i) => { const e = L.escolha[s.userId]; return e?.boneco === slug ? `<span class="marca p${i + 1}">${i + 1}P${e.ok ? ' ✓' : ''}</span>` : ''; }).join('');
      const meu = eu >= 0 ? L.escolha[this.me] : null;
      html = `<div class="luta-tela" style="${fundo('telas/selecao.webp')}"><div class="luta-tit">Escolha seu lutador</div>
        <div class="luta-grade">${SLUGS.map((slug, i) => `<button class="luta-card ${eu >= 0 && i === this.cursor && !meu?.ok ? 'cursor' : ''} ${meu?.ok && meu.boneco === slug ? 'ok' : ''}" data-boneco="${slug}"><img src="${this.assets.url(`retratos/${slug}.webp`)}" alt=""><b>${esc(LUTADORES[slug].nome)}</b>${marcas(slug)}</button>`).join('')}</div>
        <div class="luta-tempo" data-tempo></div>
        <div class="luta-sub">${eu >= 0 ? (meu?.ok ? 'Esperando o outro escolher' : 'Setas ou A/D escolhem · Enter ou J confirma · ou clique') : 'Os lutadores estão escolhendo'}</div></div>`;
    } else if (et === 'mapa') {
      const meu = eu >= 0 ? L.escolha[this.me] : null;
      const votos = (m) => tb.seats.map((s, i) => { const e = L.escolha[s.userId]; return e?.mapa === m && e.mapaOk ? `<span class="marca p${i + 1}">${i + 1}P</span>` : ''; }).join('');
      const card = (m, i, img, nome) => `<button class="luta-card mapa ${eu >= 0 && i === this.cursorMapa && !meu?.mapaOk ? 'cursor' : ''} ${meu?.mapaOk && meu.mapa === m ? 'ok' : ''}" data-mapa="${m}">${img ? `<img src="${img}" alt="">` : '<img alt="" style="background:#2a2f3a">'}<b>${esc(nome)}</b>${votos(m)}</button>`;
      html = `<div class="luta-tela" style="${fundo('telas/selecao.webp')}"><div class="luta-tit">Vote no mapa</div>
        <div class="luta-grade">${MAPAS.map((m, i) => card(m, i, this.assets.url(`cenarios/${m}.webp`), NOME_MAPA[m] || m)).join('')}${card('aleatorio', MAPAS.length, '', 'Aleatório')}</div>
        <div class="luta-tempo" data-tempo></div>
        <div class="luta-sub">Votos iguais: vai esse mapa. Diferentes ou aleatório: sorteio.</div></div>`;
    } else if (et === 'carregando' || et === 'conectando' || (et === 'luta' && this.carregou !== tb.matchId)) {
      // the matchup art exists for some pairs, in either order
      const arq = this.assets.manifest?.arquivos || {};
      const par = L.bonecos ? [`carregando-${L.bonecos[0]}-x-${L.bonecos[1]}`, `carregando-${L.bonecos[1]}-x-${L.bonecos[0]}`].find((n) => arq[`telas/${n}.webp`]) : null;
      const tem = !!par;
      html = `<div class="luta-tela" style="${fundo(tem ? `telas/${par}.webp` : 'telas/versus.webp')}">
        <img class="luta-logo" style="width:min(220px,30%)" src="${this.assets.url('ui/texto-vs.webp')}" alt="VS">
        <div class="luta-tit">${esc(L.bonecos?.map((s) => LUTADORES[s]?.nome).join(' x ') || '')}</div>
        <div class="luta-sub">${esc(NOME_MAPA[L.mapa] || L.mapa || '')}</div>
        ${et === 'conectando' ? `<div class="luta-sub">${this.assento() >= 0 ? `Ligando direto com ${esc(this.o.nameOf(tb.seats[1 - this.assento()]?.userId))}...` : 'Ligando os lutadores...'}</div>`
          : `<div class="luta-barra"><i style="width:${Math.round((this.progresso || 0) * 100)}%"></i></div>`}</div>`;
    } else if (et === 'apurando' || et === 'finalizando') html = '';
    if (this.treino) html = '';
    if (this.pausa && !this.configAberta) html = this.telaPausa();
    if (this.configAberta) html = this.telaConfig();
    if (this.camada.dataset.sig !== html) { this.camada.innerHTML = html; this.camada.dataset.sig = html; }
    this.camada.onclick = (e) => {
      if (e.target.closest('[data-treinar]')) return this.comecarTreino();
      if (e.target.closest('[data-config]')) { this.configAberta = true; return this.desenharCamada(); }
      if (e.target.closest('[data-config-fechar]')) { this.configAberta = false; this.esperandoTecla = null; this.esperandoBotao = null; return this.desenharCamada(); }
      const pb = e.target.closest('[data-pad]');
      if (pb) { this.esperandoBotao = pb.dataset.pad; this.entrada.padAntes = null; return this.desenharCamada(); }
      if (e.target.closest('[data-pausa-continuar]')) { this.pausa = false; return this.desenharCamada(); }
      if (e.target.closest('[data-pausa-min]')) { this.pausa = false; this.desenharCamada(); return this.o.onMinimizar?.(); }
      if (e.target.closest('[data-pausa-sair]')) { this.pausa = false; this.desenharCamada(); if (this.treino) return this.pararTreino(); return this.assento() >= 0 ? this.o.onSair?.() : this.o.onMinimizar?.(); }
      if (e.target.closest('[data-config-padrao]')) { this.cfg = { ...PADRAO_CONFIG, teclas: { ...PADRAO_CONFIG.teclas }, pad: { ...PADRAO_CONFIG.pad } }; this.aplicarConfig(); return; }
      const tk = e.target.closest('[data-tecla]');
      if (tk) { this.esperandoTecla = tk.dataset.tecla; return this.desenharCamada(); }
      const b = e.target.closest('[data-boneco]'), m = e.target.closest('[data-mapa]');
      if (b && eu >= 0 && L?.etapa === 'boneco') { this.cursor = SLUGS.indexOf(b.dataset.boneco); this.pedir({ tipo: 'boneco', slug: b.dataset.boneco, ok: true }); }
      if (m && eu >= 0 && L?.etapa === 'mapa') { this.cursorMapa = m.dataset.mapa === 'aleatorio' ? MAPAS.length : MAPAS.indexOf(m.dataset.mapa); this.pedir({ tipo: 'mapa', mapa: m.dataset.mapa, ok: true }); }
    };
  }

  tecla(e) {
    if (e.code === 'Escape' && !this.esperandoTecla) {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      if (this.configAberta) { e.preventDefault(); this.configAberta = false; this.esperandoBotao = null; return this.desenharCamada(); }
      if (this.emLuta()) { e.preventDefault(); this.pausa = !this.pausa; return this.desenharCamada(); }
    }
    if (this.configAberta && this.esperandoTecla) {
      e.preventDefault();
      if (e.code !== 'Escape') this.cfg.teclas[this.esperandoTecla] = e.code;
      this.esperandoTecla = null; this.aplicarConfig();
      return;
    }
    if (this.treino) {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      if (e.code === 'Digit1' || e.code === 'Digit2') {
        const todos = Object.keys(TODOS), i = e.code === 'Digit1' ? 0 : 1, par = [...this.treino.slugs];
        par[i] = todos[(todos.indexOf(par[i]) + 1) % todos.length];
        this.comecarTreino(par);
      }
      return;
    }
    const tb = this.tb, L = tb?.luta;
    if (!L || tb.phase !== 'playing' || this.assento() < 0) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
    const esq = ['ArrowLeft', 'KeyA'].includes(e.code), dir = ['ArrowRight', 'KeyD'].includes(e.code), ok = ['Enter', 'KeyJ', 'Space'].includes(e.code);
    if (!esq && !dir && !ok) return;
    if (L.etapa === 'boneco' && !L.escolha[this.me]?.ok) {
      e.preventDefault();
      if (esq || dir) {
        this.cursor = (this.cursor + (dir ? 1 : SLUGS.length - 1)) % SLUGS.length;
        this.sons?.sfx('menu-mover', 0.4);
        // the cursor counts if the time runs out: send it, at most ~3 times a second
        if (Date.now() - this.ultimoEnvioCursor > 300) { this.ultimoEnvioCursor = Date.now(); this.pedir({ tipo: 'boneco', slug: SLUGS[this.cursor] }); }
      } else { this.sons?.sfx('selecionar-lutador', 0.6); this.pedir({ tipo: 'boneco', slug: SLUGS[this.cursor], ok: true }); }
      this.desenharCamada();
    } else if (L.etapa === 'mapa' && !L.escolha[this.me]?.mapaOk) {
      e.preventDefault();
      const n = MAPAS.length + 1;
      if (esq || dir) {
        this.cursorMapa = (this.cursorMapa + (dir ? 1 : n - 1)) % n;
        this.sons?.sfx('menu-mover', 0.4);
        const m = this.cursorMapa === MAPAS.length ? 'aleatorio' : MAPAS[this.cursorMapa];
        if (Date.now() - this.ultimoEnvioCursor > 300) { this.ultimoEnvioCursor = Date.now(); this.pedir({ tipo: 'mapa', mapa: m }); }
      } else { this.sons?.sfx('menu-confirmar', 0.6); this.pedir({ tipo: 'mapa', mapa: this.cursorMapa === MAPAS.length ? 'aleatorio' : MAPAS[this.cursorMapa], ok: true }); }
      this.desenharCamada();
    }
  }
}
