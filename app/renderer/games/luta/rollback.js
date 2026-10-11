// Rollback session for one fighter (plan .specs/planos/jogo-luta.md). Transport-agnostic: the caller
// sends the batches it gets from `onEnviar` (through the Hub) and feeds the opponent's batches into
// `receber`. Both PCs run the same sim; the opponent's missing inputs are predicted (= their last known
// input) and, when the real ones arrive different, the session rewinds to that tick and redoes it.
//
// Ticks: `atual` is the next tick to simulate; `estados` keeps the state *before* each of the last
// RING ticks. Local inputs are scheduled `atraso` ticks ahead (input delay), so the opponent usually has
// them before they are needed. If the opponent falls more than MAX_ROLLBACK ticks behind, we wait.
import { step, copiar, checksum } from './sim.js';

export const MAX_ROLLBACK = 8;
const RING = 32;
const LOTE_MAX = 4;            // frames per batch sent to the Hub
const CS_CADA = 30;            // send a checksum of a confirmed tick every N ticks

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
    this.ultimoEnviado = -1;
    this.seq = 0;
    this.remotoAtual = 0;         // opponent's own `atual` from their last batch (time sync)
    this.remotoVant = 0;          // opponent's advantage over us, as they measured it
    this.csLocal = new Map(); this.csRemoto = new Map();
    this.dessincronias = 0; this.primeiraDessinc = -1;
    this.stats = { rollbacks: 0, maxProfundidade: 0, maxMs: 0, esperas: 0, previstos: 0, pulos: 0 };
    for (let f = 0; f < this.atraso; f++) this.local.set(f, 0);
    this.confirmado = -1;
  }

  // Back after a reconnect: `estado` is the state at tick f0 (re-simulated from the server's log), `meus` and
  // `deles` are both seats' inputs the server holds. The session continues from there.
  retomar(estado, f0, meus, deles) {
    this.s = copiar(estado); this.atual = f0;
    this.estados = new Array(RING);
    this.local.clear(); this.remoto.clear(); this.previsto.clear();
    for (let f = Math.max(0, f0 - RING); f < meus.length; f++) this.local.set(f, meus[f]);
    for (let f = meus.length; f < f0 + this.atraso; f++) this.local.set(f, 0);
    for (let f = Math.max(0, f0 - RING); f < deles.length; f++) this.remoto.set(f, deles[f]);
    this.ultimoEnviado = meus.length - 1;
    this.ultimoRemoto = deles.length - 1;
    this.confirmado = Math.min(this.ultimoRemoto, this.atual - 1);
    this.csLocal.clear(); this.csRemoto.clear();
  }

  // Opponent's batch as relayed by the Hub: { de, bytes:[...], atual, cs: [[tick, checksum]...] }
  receber(lote) {
    if (typeof lote.atual === 'number') this.remotoAtual = Math.max(this.remotoAtual, lote.atual);
    if (typeof lote.vant === 'number') this.remotoVant = Math.max(-64, Math.min(64, lote.vant | 0));
    let rewind = Infinity;
    for (let i = 0; i < lote.bytes.length; i++) {
      const f = lote.de + i;
      if (this.remoto.has(f)) continue;
      const b = lote.bytes[i] & 255;
      this.remoto.set(f, b);
      if (f < this.atual && this.previsto.get(f) !== b) rewind = Math.min(rewind, f);
    }
    while (this.remoto.has(this.ultimoRemoto + 1)) this.ultimoRemoto++;
    for (const [f, cs] of lote.cs || []) this.csRemoto.set(f, cs >>> 0);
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
    const alvo = this.atual + this.atraso;
    if (!this.local.has(alvo)) this.local.set(alvo, entrada & 255);
    this.enviar();
    if (this.atual - this.ultimoRemoto > MAX_ROLLBACK) { this.stats.esperas++; return false; }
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

  enviar(forcar = false) {
    const ate = this.atual + this.atraso;
    const pend = ate - this.ultimoEnviado;
    if (pend <= 0) return;
    if (!forcar && pend < 2 && (this.atual & 1)) return;     // ~30 batches/s at most, never more than LOTE_MAX frames
    while (this.ultimoEnviado < ate) {
      const de = this.ultimoEnviado + 1, n = Math.min(LOTE_MAX, ate - this.ultimoEnviado);
      const bytes = [];
      for (let i = 0; i < n; i++) bytes.push(this.local.get(de + i) ?? 0);
      const cs = [];
      for (const [f, c] of this.csLocal) if (!c.enviado) { cs.push([f, c.v]); c.enviado = true; }
      this.onEnviar({ seq: this.seq++, de, bytes, atual: this.atual, vant: this.vantagem(), cs });
      this.ultimoEnviado = de + n - 1;
    }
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
        if (depois) this.csLocal.set(f, { v: checksum(depois), enviado: false });
      }
    }
    for (const [f, c] of this.csLocal) {
      if (!this.csRemoto.has(f)) continue;
      if (this.csRemoto.get(f) !== c.v) { this.dessincronias++; if (this.primeiraDessinc < 0) this.primeiraDessinc = f; }
      if (c.enviado) this.csLocal.delete(f);
      this.csRemoto.delete(f);
    }
  }

  limpar() {
    const velho = this.atual - RING;
    if (velho > 0 && (this.atual & 15) === 0) {
      for (const m of [this.local, this.remoto, this.previsto]) for (const f of m.keys()) if (f < velho && f < this.ultimoRemoto) m.delete(f);
    }
  }
}

// Spectator: runs the sim from the confirmed inputs of both seats, a few ticks behind, never predicts.
export class Espectador {
  constructor(ctx, estado, folga = 18) {
    this.ctx = ctx; this.s = copiar(estado); this.atual = 0; this.folga = folga;
    this.in = [new Map(), new Map()];
    this.ultimo = [-1, -1];
  }
  receber(assento, de, bytes) {
    const m = this.in[assento];
    for (let i = 0; i < bytes.length; i++) m.set(de + i, bytes[i] & 255);
    while (m.has(this.ultimo[assento] + 1)) this.ultimo[assento]++;
  }
  // advance to (known inputs - folga); `rapido` = catch up without drawing (joined mid-fight)
  avancar(ev, rapido = false, ate = Infinity) {
    const limite = Math.min(this.ultimo[0], this.ultimo[1], ate - 1) - (rapido ? 0 : this.folga);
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
