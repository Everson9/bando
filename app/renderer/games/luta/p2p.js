// The two fighters' data channel (plan .specs/planos/luta-p2p.md). One RTCPeerConnection per epoch; the Hub
// owns the epoch (a new one after a drop or a new socket) and seat 0 always makes the offer. Unordered and
// without retransmission: the rollback session repeats whatever wasn't acknowledged. The signalling goes
// through the Hub (luta:signal), a handful of messages per fight.
// Open = the channel opened and 3 hello/answer round trips came back; that is what the Hub waits for to
// start the fight, and those round trips give the input delay.
const OLA_MS = 150, OLA_POR = 3000, CAIU_MS = 3000, BUFFER_MAX = 4096;

export class CanalLuta {
  // opts: { eu (seat), ice(): iceServers, sinal(epoch, data), onPacote(msg), onAberto({ ice, ms, rtt }), onCaiu(epoch) }
  constructor(opts) {
    this.o = opts;
    this.epoch = 0;
    this.pc = null; this.dc = null;
    this.aberto = false;
    this.maiorPacote = 0;
  }

  iniciar(epoch) {
    if (!(epoch > this.epoch)) return;
    this.fechar();
    this.epoch = epoch;
    this.t0 = performance.now();
    this.pend = []; this.remotoPronto = false; this.rtts = []; this.caiuEm = 0;
    let pc;
    try { pc = this.pc = new RTCPeerConnection({ iceServers: this.o.ice() }); } catch { this.caiu(); return; }
    pc.onicecandidate = (e) => { if (e.candidate && pc === this.pc) this.o.sinal(epoch, { c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') this.caiu();
      else if (st === 'disconnected') {
        clearTimeout(this.discT);
        this.discT = setTimeout(() => { if (pc === this.pc && pc.connectionState === 'disconnected') this.caiu(); }, CAIU_MS);
      }
    };
    if (this.o.eu === 0) {
      this.usarCanal(pc.createDataChannel('luta', { ordered: false, maxRetransmits: 0 }));
      pc.createOffer()
        .then((of) => pc.setLocalDescription(of))
        .then(() => { if (pc === this.pc) this.o.sinal(epoch, { sdp: pc.localDescription.toJSON() }); })
        .catch(() => { if (pc === this.pc) this.caiu(); });
    } else pc.ondatachannel = (e) => { if (pc === this.pc) this.usarCanal(e.channel); };
  }

  // A signal from the other seat, relayed by the Hub. A newer epoch means the Hub moved on and this side
  // hasn't seen the table update yet: start it now.
  async sinal(epoch, data) {
    if (!data || typeof data !== 'object') return;
    if (epoch > this.epoch) this.iniciar(epoch);
    if (epoch !== this.epoch || !this.pc) return;
    const pc = this.pc;
    try {
      const sdp = data.sdp;
      if (sdp && (sdp.type === 'offer' || sdp.type === 'answer') && typeof sdp.sdp === 'string') {
        if ((sdp.type === 'offer') !== (this.o.eu === 1)) return;   // seat 0 offers, seat 1 answers
        await pc.setRemoteDescription(sdp);
        this.remotoPronto = true;
        for (const c of this.pend.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        if (sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          if (pc === this.pc) this.o.sinal(epoch, { sdp: pc.localDescription.toJSON() });
        }
      } else if (data.c && typeof data.c.candidate === 'string') {
        if (this.remotoPronto) await pc.addIceCandidate(data.c).catch(() => {});
        else if (this.pend.length < 50) this.pend.push(data.c);
      }
    } catch { if (pc === this.pc) this.caiu(); }
  }

  usarCanal(dc) {
    this.dc = dc;
    dc.onopen = () => {
      if (dc !== this.dc) return;
      const ola = () => this.enviar({ t: 'ola', ts: performance.now() });
      ola();
      clearInterval(this.olaT);
      this.olaT = setInterval(() => { if (this.aberto && performance.now() - this.abertoEm > OLA_POR) clearInterval(this.olaT); else ola(); }, OLA_MS);
    };
    dc.onmessage = (e) => {
      if (dc !== this.dc || typeof e.data !== 'string' || e.data.length > 65536) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ola') { this.enviar({ t: 'olaR', ts: m.ts }); return; }
      if (m.t === 'olaR') {
        const rtt = performance.now() - m.ts;
        if (rtt >= 0 && rtt < 5000) this.rtts.push(rtt);
        if (!this.aberto && this.rtts.length >= 3) this.abriu();
        return;
      }
      this.o.onPacote(m);
    };
    dc.onclose = () => { if (dc === this.dc) this.caiu(); };
  }

  async abriu() {
    this.aberto = true; this.abertoEm = performance.now();
    const ms = Math.round(performance.now() - this.t0);
    const r = [...this.rtts].sort((a, b) => a - b);
    const rtt = Math.round(r[Math.min(r.length - 1, Math.floor(r.length * 0.75))]);
    let ice = null;
    try {
      // the type of the local candidate the connection settled on: host (same network), srflx (straight
      // through the routers) or relay (through TURN)
      const st = await this.pc.getStats();
      let par = null;
      st.forEach((x) => { if (x.type === 'transport' && x.selectedCandidatePairId) par = st.get(x.selectedCandidatePairId); });
      if (!par) st.forEach((x) => { if (x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') par = x; });
      ice = par ? st.get(par.localCandidateId)?.candidateType || null : null;
    } catch {}
    this.ice = ice;
    this.o.onAberto({ ice, ms, rtt });
  }

  enviar(m) {
    const dc = this.dc;
    if (!dc || dc.readyState !== 'open' || dc.bufferedAmount > BUFFER_MAX) return false;
    const txt = JSON.stringify(m);
    if (txt.length > this.maiorPacote) this.maiorPacote = txt.length;
    try { dc.send(txt); return true; } catch { return false; }
  }

  caiu() {
    if (this.caiuEm === this.epoch) return;   // once per epoch
    this.caiuEm = this.epoch;
    this.aberto = false;
    this.o.onCaiu(this.epoch);
  }

  fechar() {
    clearInterval(this.olaT); clearTimeout(this.discT);
    const pc = this.pc, dc = this.dc;
    this.pc = null; this.dc = null; this.aberto = false;
    try { dc?.close(); } catch {}
    try { pc?.close(); } catch {}
  }
}
