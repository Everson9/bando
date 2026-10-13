// Rollback session for one fighter (plans .specs/planos/jogo-luta.md and luta-p2p.md). Transport-agnostic:
// the caller sends the packets it gets from `onEnviar` straight to the opponent (data channel) and feeds the
// opponent's packets into `receber`. Packets are unordered and may be lost: each one repeats every input of
// mine the opponent hasn't acknowledged (`ack` = their highest contiguous tick of mine), so nothing waits
// for a retransmission. The Hub (the judge) gets canonical 1 s blocks from `blocoHub`, with a hash of the
// opponent's inputs as received here (`rh`) so it can tell if someone fed it different inputs. Both PCs run the same sim; the opponent's missing inputs are predicted (= their last known
// input) and, when the real ones arrive different, the session rewinds to that tick and redoes it.
//
// Ticks: `atual` is the next tick to simulate; `estados` keeps the state *before* each of the last
// RING ticks. Local inputs are scheduled `atraso` ticks ahead (input delay), so the opponent usually has
// them before they are needed. If the opponent falls more than MAX_ROLLBACK ticks behind, we wait.
import { step, copiar, checksum } from './sim.js';

export const MAX_ROLLBACK = 8;
export const QMAX = 18000;     // longest fight in ticks (the server's MAX_QUADROS)
export const BLOCO = 60;       // ticks per block sent to the Hub: block k = ticks [60k, 60k+59]
const RING = 32;
const JANELA = 32;             // my inputs the opponent may lack before I stop and wait
const PACOTE_MAX = 256;        // inputs per packet (more only after a rejoin; the next packet carries on)
const CS_CADA = 30;            // send a checksum of a confirmed tick every N ticks
const CS_REPETE = 4;           // packets that repeat a checksum (they can be lost)

// FNV-1a over arr[de .. de+n-1] (missing = 0): the Hub runs the same over its log.
export function fnv(arr, de, n) {
  let h = 0x811c9dc5;
  for (let i = de; i < de + n; i++) { h ^= arr[i] ?? 0; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export class SessaoRollback {
  // opts: { ctx, estado (Int32Array at tick 0), eu (0|1), atraso, onEnviar(lote), onEvento(lista) }
  constructor(opts) {
    this.ctx = opts.ctx; this.eu = opts.eu; this.atraso = opts.atraso ?? 2;
    this.onEnviar = opts.onEnviar || (() => {}); this.onEvento = opts.onEvento || (() => {});
    this.s = copiar(opts.estado);
    this.atual = 0;
    this.estados = new Array(RING);
    this.local = new Map();       // tick -> byte (mine)
    this.remoto = new Map();      // tick -> byte (opponent, confirmed)
    this.previsto = new Map();    // tick -> byte we used for the opponent when we simulated it
    this.ultimoRemoto = -1;       // highest contiguous confirmed opponent tick
    this.meus = new Uint8Array(QMAX); this.deles = new Uint8Array(QMAX);   // the whole fight's inputs
    this.ultimoLocal = this.atraso - 1;   // highest tick of mine already scheduled
    this.enviadoAte = -1;         // highest tick of mine already in a packet
    this.ackDeles = -1;           // highest contiguous tick of mine the opponent said they hold
    this.hubProx = 0;             // first tick of the next block for the Hub
    this.rhAte = 0;               // the opponent's ticks below this are covered by an `rh` already sent
    this.remotoAtual = 0;         // opponent's own `atual` from their last batch (time sync)
    this.remotoVant = 0;          // opponent's advantage over us, as they measured it
    this.csLocal = new Map(); this.csRemoto = new Map();
    this.dessincronias = 0; this.primeiraDessinc = -1;
    this.stats = { rollbacks: 0, maxProfundidade: 0, maxMs: 0, esperas: 0, previstos: 0, pulos: 0 };
    for (let f = 0; f < this.atraso; f++) this.local.set(f, 0);
    this.confirmado = -1;
  }

  // A new data channel (renegotiated): the opponent may hold less than they last said; packets start again
  // from the beginning until their first ack.
  novoCanal() { this.ackDeles = -1; this.enviadoAte = -1; }

  // Back after a rejoin: the inputs of mine the opponent holds beyond the server's log (their echo).
  adotarMeus(de, bytes) {
    for (let i = 0; i < bytes.length; i++) {
      const f = de + i;
      if (f < 0 || f >= QMAX || f < this.atual) continue;
      const b = bytes[i] & 255;
      this.local.set(f, b); this.meus[f] = b;
      this.ultimoLocal = Math.max(this.ultimoLocal, f);
    }
  }

  // Back after a reconnect: `estado` is the state at tick f0 (re-simulated from the server's log), `meus` and
  // `deles` are both seats' inputs the server holds. The session continues from there.
  retomar(estado, f0, meus, deles) {
    this.s = copiar(estado); this.atual = f0;
    this.estados = new Array(RING);
    this.local.clear(); this.remoto.clear(); this.previsto.clear();
    this.meus.fill(0); this.deles.fill(0);
    this.meus.set(meus.slice(0, QMAX)); this.deles.set(deles.slice(0, QMAX));
    for (let f = Math.max(0, f0 - RING); f < meus.length; f++) this.local.set(f, meus[f]);
    for (let f = meus.length; f < f0 + this.atraso; f++) this.local.set(f, 0);
    for (let f = Math.max(0, f0 - RING); f < deles.length; f++) this.remoto.set(f, deles[f]);
    this.ultimoLocal = Math.max(meus.length - 1, f0 + this.atraso - 1);
    this.novoCanal();
    this.hubProx = Math.floor(meus.length / BLOCO) * BLOCO;   // the partial block again (the Hub drops what it has)
    this.rhAte = this.hubProx;
    this.ultimoRemoto = deles.length - 1;
    this.confirmado = Math.min(this.ultimoRemoto, this.atual - 1);
    this.csLocal.clear(); this.csRemoto.clear();
  }

  // Opponent's packet: { de, bytes:[...], ack, atual, vant, cs: [[tick, checksum]...] }. Comes from the
  // other PC, so anything odd in it is dropped, never thrown.
  receber(lote) {
    if (!lote || !Array.isArray(lote.bytes) || !Number.isInteger(lote.de)) return;
    if (typeof lote.atual === 'number') this.remotoAtual = Math.max(this.remotoAtual, Math.min(QMAX, lote.atual | 0));
    if (typeof lote.vant === 'number') this.remotoVant = Math.max(-64, Math.min(64, lote.vant | 0));
    if (Number.isInteger(lote.ack)) this.ackDeles = Math.max(this.ackDeles, Math.min(lote.ack, this.ultimoLocal));
    let rewind = Infinity;
    for (let i = 0; i < Math.min(lote.bytes.length, PACOTE_MAX); i++) {
      const f = lote.de + i;
      if (f < 0 || f >= QMAX || f <= this.ultimoRemoto || this.remoto.has(f)) continue;
      const b = lote.bytes[i] & 255;
      this.remoto.set(f, b); this.deles[f] = b;
      if (f < this.atual && this.previsto.get(f) !== b) rewind = Math.min(rewind, f);
    }
    while (this.remoto.has(this.ultimoRemoto + 1)) this.ultimoRemoto++;
    if (Array.isArray(lote.cs)) for (const x of lote.cs.slice(0, 8)) if (Array.isArray(x) && Number.isInteger(x[0]) && x[0] > this.confirmado - 600) this.csRemoto.set(x[0], x[1] >>> 0);
    if (rewind !== Infinity) this.refazer(rewind);
    this.conferir();
  }

  entradaRemota(f) {
    if (this.remoto.has(f)) return this.remoto.get(f);
    this.stats.previstos++;
    return this.ultimoRemoto >= 0 ? this.remoto.get(this.ultimoRemoto) : 0;
  }

  simular(f, ev) {
    this.estados[f % RING] = copiar(this.s);
    const r = this.entradaRemota(f), l = this.local.get(f) ?? 0;
    this.previsto.set(f, r);
    if (this.eu === 0) step(this.s, l, r, this.ctx, ev); else step(this.s, r, l, this.ctx, ev);
  }

  refazer(desde) {
    const prof = this.atual - desde;
    if (prof > RING - 1) throw new Error(`rollback de ${prof} quadros passa do anel`);
    const t0 = performance.now();
    this.s = copiar(this.estados[desde % RING]);
    const ev = [];
    for (let f = desde; f < this.atual; f++) this.simular(f, ev);
    const ms = performance.now() - t0;
    this.stats.rollbacks++;
    this.stats.maxProfundidade = Math.max(this.stats.maxProfundidade, prof);
    this.stats.maxMs = Math.max(this.stats.maxMs, ms);
    if (ev.length) this.onEvento(ev);
  }

  // One 60 Hz tick with this PC's input byte. Returns false when waiting for the opponent.
  tick(entrada) {
    // my input lands `atraso` ticks ahead
    if (this.esperandoEco) return false;   // rejoined: my own recent inputs come back from the opponent first
    const alvo = this.atual + this.atraso;
    if (!this.local.has(alvo) && alvo < QMAX) { this.local.set(alvo, entrada & 255); this.meus[alvo] = entrada & 255; this.ultimoLocal = Math.max(this.ultimoLocal, alvo); }
    this.enviar();
    if (this.atual - this.ultimoRemoto > MAX_ROLLBACK) { this.stats.esperas++; return false; }
    if (this.ultimoLocal - this.ackDeles > JANELA) { this.stats.esperas++; return false; }
    // time sync (GGPO style): each side measures how far ahead it looks (both see the other late by the
    // same latency, so comparing the two cancels it); the one clearly ahead skips a tick now and then
    // at most one skip per tick, so a forged advantage can never hold the fight on the same tick
    if ((this.atual & 31) === 0 && this.puloEm !== this.atual && this.vantagem() - this.remotoVant >= 2) { this.puloEm = this.atual; this.stats.pulos++; return false; }
    const ev = [];
    this.simular(this.atual, ev);
    this.atual++;
    if (ev.length) this.onEvento(ev);
    this.conferir();
    this.limpar();
    return true;
  }

  // One packet for the opponent when there's a new input of mine (each tick), or always with `forcar` (the
  // caller's timer, so a lost packet is repeated even while both sides wait).
  enviar(forcar = false) {
    const ate = this.ultimoLocal;
    if (!forcar && ate <= this.enviadoAte) return;
    const de = this.ackDeles + 1, n = Math.max(0, Math.min(PACOTE_MAX, ate - de + 1));
    const cs = [];
    for (const [f, c] of this.csLocal) if (c.n < CS_REPETE) { cs.push([f, c.v]); c.n++; }
    this.onEnviar({ de, bytes: Array.from(this.meus.subarray(de, de + n)), ack: this.ultimoRemoto, atual: this.atual, vant: this.vantagem(), cs });
    this.enviadoAte = Math.max(this.enviadoAte, de + n - 1);
  }

  // The next block for the Hub, or null while it isn't complete (or, for k > 0, while the opponent's previous
  // interval, which its `rh` covers, isn't all here). `fim`: the last, partial block may go.
  blocoHub(fim = false) {
    const de = this.hubProx;
    if (de >= QMAX) return null;
    const ate = Math.min(de + BLOCO - 1, this.ultimoLocal);
    if (ate < de || (!fim && ate < de + BLOCO - 1)) return null;
    if (de > 0 && this.ultimoRemoto < de - 1) return null;
    if (ate < de + BLOCO - 1) { if (this.parcialAte === ate) return null; this.parcialAte = ate; }   // the same partial once
    const b = { de, bytes: Array.from(this.meus.subarray(de, ate + 1)) };
    if (de > 0) { b.rh = { de: de - BLOCO, n: BLOCO, h: fnv(this.deles, de - BLOCO, BLOCO) }; this.rhAte = Math.max(this.rhAte, de); }
    if (ate === de + BLOCO - 1) this.hubProx = de + BLOCO;   // a partial block is sent again, whole, if the fight goes on
    return b;
  }
  // The hash of the opponent's inputs no block covers yet, up to tick q-1 (sent with 'fim'); null until
  // they are all here.
  rhFinal(q) {
    if (this.ultimoRemoto < q - 1) return null;
    const de = Math.min(this.rhAte, q);
    return { de, n: q - de, h: fnv(this.deles, de, q - de) };
  }

  vantagem() { return this.atual - this.remotoAtual; }

  // A tick is confirmed when both inputs are known and it has been simulated with them.
  conferir() {
    const conf = Math.min(this.ultimoRemoto, this.atual - 1);
    while (this.confirmado < conf) {
      this.confirmado++;
      const f = this.confirmado;
      if ((f + 1) % CS_CADA === 0) {
        const depois = f + 1 === this.atual ? this.s : this.estados[(f + 1) % RING];
        if (depois) this.csLocal.set(f, { v: checksum(depois), n: 0, visto: false });
      }
    }
    for (const [f, c] of this.csLocal) {
      if (!c.visto && this.csRemoto.has(f)) {
        c.visto = true;
        if (this.csRemoto.get(f) !== c.v) { this.dessincronias++; if (this.primeiraDessinc < 0) this.primeiraDessinc = f; }
      }
      if (c.visto && c.n >= CS_REPETE) this.csLocal.delete(f);
      else if (f < this.confirmado - 600) this.csLocal.delete(f);     // the opponent's never came
    }
    for (const f of this.csRemoto.keys()) if (f < this.confirmado - 600) this.csRemoto.delete(f);
  }

  limpar() {
    const velho = this.atual - RING;
    if (velho > 0 && (this.atual & 15) === 0) {
      for (const m of [this.local, this.remoto, this.previsto]) for (const f of m.keys()) if (f < velho && f < this.ultimoRemoto) m.delete(f);
    }
  }
}

// How far behind the fight the spectator plays (ticks). Each fighter sends a 1 s block only once it's
// confirmed, so a block reaches the spectator ~1.3 s after it starts: 1.5 s fixed left ~0.2 s of margin,
// and every late block froze the replay and then raced it at 2x to catch up (13/10, "lagado, teleportando").
// Now a starved replay keeps the delay it fell into plus 0.4 s (up to 5 s) instead of racing, and gives it back one
// tick every 5 s while blocks come on time (0.3% faster: invisible).
const ATRASO_PLATEIA = 120, ATRASO_MAX = 300, DEVOLVE_A_CADA = 300, SOBRA = 24;

// Spectator: runs the sim from the confirmed inputs of both seats, a few ticks behind, never predicts.
export class Espectador {
  constructor(ctx, estado, folga = 18) {
    this.ctx = ctx; this.s = copiar(estado); this.atual = 0; this.folga = folga;
    this.in = [new Map(), new Map()];
    this.ultimo = [-1, -1];
    this.atraso = ATRASO_PLATEIA; this.emDia = 0; this.travadas = 0;
  }
  receber(assento, de, bytes) {
    const m = this.in[assento];
    for (let i = 0; i < bytes.length; i++) if (de + i >= this.atual) m.set(de + i, bytes[i] & 255);
    while (m.has(this.ultimo[assento] + 1)) this.ultimo[assento]++;
  }
  // advance to (known inputs - folga); `rapido` = catch up without drawing (joined mid-fight). `relogio`: the
  // tick the fight is at by the clock; the replay keeps `atraso` behind it.
  avancar(ev, rapido = false, ate = Infinity, relogio = Infinity) {
    const conhecido = Math.min(this.ultimo[0], this.ultimo[1], ate - 1) - (rapido ? 0 : this.folga);
    if (!rapido && Number.isFinite(relogio)) {
      const alvo = relogio - this.atraso;
      if (this.atual <= alvo && this.atual > conhecido) {
        // Starved by the inputs (not by the clock): the delay grows to where the replay really is.
        this.atraso = Math.min(ATRASO_MAX, Math.max(this.atraso, relogio - this.atual + SOBRA));
        this.emDia = 0; this.travadas++;
      } else if (this.atraso > ATRASO_PLATEIA && ++this.emDia >= DEVOLVE_A_CADA) { this.atraso--; this.emDia = 0; }
    }
    const limite = Math.min(conhecido, rapido ? Infinity : relogio - this.atraso);
    let n = 0;
    while (this.atual <= limite && (rapido || n < 2)) {
      const f = this.atual;
      step(this.s, this.in[0].get(f), this.in[1].get(f), this.ctx, ev);
      this.in[0].delete(f); this.in[1].delete(f);
      this.atual++; n++;
    }
    return n;
  }
}
