// CPU opponent for training (plan .specs/planos/jogo-luta.md, phase 4). Produces an input byte per tick, like a
// player, from what it can see in the sim state. It reacts late on purpose (reaction ticks by level) and
// keeps a short plan (walk in, poke, jump, special) so it does not look like noise. Local only: it uses its
// own seeded generator, so a training session replays the same way, but it never runs in an online fight.
import { fb, F, G, PH, ST, UP, DOWN, LEFT, RIGHT, LP, HP, KK, SP, FP } from './sim.js';
import { MOVES } from './golpes.js';

export const NIVEIS = {
  facil: { reacao: 16, defesa: 0.35, agressao: 0.25, especial: 0.06 },
  medio: { reacao: 10, defesa: 0.65, agressao: 0.45, especial: 0.12 },
  dificil: { reacao: 5, defesa: 0.9, agressao: 0.65, especial: 0.2 },
};

export class CPU {
  constructor(eu, nivel = 'medio', ctx, semente = 7) {
    this.eu = eu; this.n = NIVEIS[nivel] || NIVEIS.medio; this.ctx = ctx;
    this.r = semente >>> 0 || 1;
    this.plano = null; this.ate = 0; this.visto = [];
  }
  rnd() { this.r ^= this.r << 13; this.r >>>= 0; this.r ^= this.r >>> 17; this.r ^= this.r << 5; this.r >>>= 0; return this.r / 4294967296; }

  // s: current state. Returns the input byte for this tick.
  entrada(s) {
    const b = fb(this.eu), o = fb(1 - this.eu);
    if (s[G.PHASE] !== PH.FIGHT) { this.plano = null; return 0; }
    // what the CPU "sees" is delayed by its reaction time
    this.visto.push({ st: s[o + F.ST], move: s[o + F.MOVE], stf: s[o + F.STF], y: s[o + F.Y] });
    if (this.visto.length > this.n.reacao) this.visto.shift();
    const visto = this.visto[0];
    const frente = s[b + F.FACE] > 0 ? RIGHT : LEFT, tras = s[b + F.FACE] > 0 ? LEFT : RIGHT;
    const dx = Math.abs(s[o + F.X] - s[b + F.X]) / FP;
    const livre = [ST.IDLE, ST.WALKF, ST.WALKB, ST.CROUCH].includes(s[b + F.ST]);
    const esp = this.ctx.params[this.eu].especiais;
    const tf = s[G.FRAME];
    this.tf = tf; this.dx = dx; this.fr = frente; this.tr = tras;

    // defend: the opponent is attacking (as seen a moment ago) and close enough to matter
    const ameaca = visto.st === ST.ATTACK && visto.move && (dx < 330 || MOVES[visto.move]?.proj);
    if (ameaca && livre && this.rnd() < this.n.defesa) {
      const m = MOVES[visto.move];
      this.plano = null;
      return tras | (m?.nivel === 'baixo' ? DOWN : 0);
    }
    // punish a whiffed or blocked move (opponent recovering in front of us)
    if (livre && visto.st === ST.ATTACK && dx < 260 && this.rnd() < this.n.agressao * 0.5) return HP;

    if (this.plano && tf < this.ate) return this.plano(dx, frente, tras);
    this.plano = null;
    if (!livre) return 0;

    // super when the meter is full and the opponent is close
    if (esp?.super && s[b + F.METER] >= 1000 && dx < 450 && this.rnd() < this.n.especial * 3) return this.fazer(SP | HP, 2);
    // specials: projectiles from afar, the rest up close (only with mana for it)
    const temMana = (id) => s[b + F.MANA] >= (MOVES[id]?.mana || 0);
    if (esp && this.rnd() < this.n.especial && temMana(esp.esp1) && temMana(esp.esp2)) {
      const longe = dx > 380;
      const e1 = MOVES[esp.esp1], e2 = MOVES[esp.esp2];
      if (longe && e1?.proj && !e1.proj.escudo) return this.fazer(SP, 2);
      if (longe && e2?.proj && !e2.proj.escudo) return this.fazer(SP | frente, 2);
      if (!longe) return this.fazer(this.rnd() < 0.5 ? SP : SP | frente, 2);
    }
    // footsies
    if (dx > 300) {
      if (this.rnd() < 0.05 * (1 + this.n.agressao)) return this.planejar((d, fr) => fr | UP, 6);       // jump in
      return this.planejar((d, fr) => (d > 240 ? fr : 0), 10 + ((this.rnd() * 14) | 0));
    }
    if (dx < 140 && this.rnd() < 0.3) return this.planejar((d, fr, tr) => tr, 8);                      // too close: step back
    if (this.rnd() < this.n.agressao) {
      const x = this.rnd();
      if (x < 0.35) return this.fazer(LP, 2);
      if (x < 0.6) return this.fazer(KK, 2);
      if (x < 0.8) return this.fazer(HP, 2);
      return this.fazer(KK | DOWN, 2);
    }
    return this.planejar((d, fr, tr) => (this.rnd() < 0.5 ? 0 : tr), 8);
  }
  // hold these buttons for a couple of ticks (one press)
  fazer(botoes, ticks) { const b = botoes; return this.planejar(() => b, ticks); }
  // follow fn(distance, forward, back) for the next `ticks` ticks
  planejar(fn, ticks) { this.plano = fn; this.ate = this.tf + ticks; return fn(this.dx, this.fr, this.tr) || 0; }
}
