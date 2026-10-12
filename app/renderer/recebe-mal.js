// "Your internet is losing everyone's voice" (plan .specs/planos/voz-direta.md): the other kind of robotic
// voice. Someone whose own connection drops what comes in loses every friend's voice by about the same
// amount at the same time (owner in the call of 4, 09-10/10), and never knew it was their side. One friend
// losing packets is that friend's network, so it takes 2+ at once: over ~20 s, more than 5% of the packets
// lost, with 400+ received from each to mean it. Then quiet for 10 min.
export const RECEBE_MAL = { janelaMs: 20000, pct: 5, minPacotes: 400, amigos: 2, intervaloMs: 600000 };

// Returns a check fed every few seconds with engine.audioIn()'s list ({ userId, via, packets, lost }, the
// counters cumulative per path); it answers true when the warning should show now.
export function criarAvisoRecebe(cfg = RECEBE_MAL) {
  const hist = new Map(); // `${userId}|${via}` -> [{ t, n, l }]
  let avisadoEm = -Infinity;
  return (lista, agora) => {
    let ruins = 0;
    const vistos = new Set();
    for (const x of lista) {
      if (x.packets == null || x.lost == null) continue;
      const k = `${x.userId}|${x.via}`;
      vistos.add(k);
      const h = hist.get(k) || [];
      // counters went back (a new link on this path): start over
      if (h.length && (x.packets < h[h.length - 1].n || x.lost < h[h.length - 1].l)) h.length = 0;
      h.push({ t: agora, n: x.packets, l: x.lost });
      while (h.length > 2 && agora - h[1].t >= cfg.janelaMs) h.shift();
      hist.set(k, h);
      const o = h[0], n = x.packets - o.n, l = x.lost - o.l;
      if (agora - o.t >= cfg.janelaMs && n >= cfg.minPacotes && (l * 100) / (n + l) > cfg.pct) ruins++;
    }
    for (const k of [...hist.keys()]) if (!vistos.has(k)) hist.delete(k);
    if (ruins >= cfg.amigos && agora - avisadoEm > cfg.intervaloMs) { avisadoEm = agora; return true; }
    return false;
  };
}
