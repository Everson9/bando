// Cloudflare Realtime SFU client (via our /api/sfu proxy). One RTCPeerConnection per app to
// Cloudflare; tracks are pushed (sharer) or pulled (viewer) by name. Every negotiation is queued:
// the SFU API is offer/answer per call, and overlapping ones would corrupt the session.

export class SfuClient {
  constructor(api) {
    this.api = api; // (op, sessionId, body) => Promise<json>
    this.pc = null;
    this.sessionId = null;
    this.queue = Promise.resolve();
    this.waiting = new Map(); // mid -> resolve(track)
    this.onClosed = null;
  }

  #run(fn) {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  async #ensure() {
    // A pc without a session (the 'new' call failed) is not ready: rebuild both, or SFU never recovers.
    if (this.pc && this.sessionId && this.pc.connectionState !== 'closed' && this.pc.connectionState !== 'failed') return;
    this.pc?.close();
    this.sessionId = null; // a new pc needs a new Cloudflare session
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' });
    this.pc = pc;
    pc.ontrack = (e) => {
      const done = this.waiting.get(e.transceiver.mid);
      if (done) { this.waiting.delete(e.transceiver.mid); done(e.track); }
    };
    pc.onconnectionstatechange = () => {
      if (this.pc === pc && pc.connectionState === 'failed') this.onClosed?.(); // ignore a replaced pc
    };
    try {
      const r = await this.api('new', null, {});
      if (!r?.sessionId) throw new Error(r?.errorDescription || r?.error || 'SFU indisponível');
      this.sessionId = r.sessionId;
    } catch (e) {
      if (this.pc === pc) { pc.close(); this.pc = null; }
      throw e;
    }
  }

  // Push local tracks. items: [{ track, name, stream, tune?(sender) }]. Returns { mids }.
  push(items, munge = (s) => s) {
    return this.#run(async () => {
      await this.#ensure();
      const trs = items.map((it) => this.pc.addTransceiver(it.track, { direction: 'sendonly', streams: it.stream ? [it.stream] : [] }));
      items.forEach((it, i) => it.prepare?.(trs[i]));
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription({ type: 'offer', sdp: munge(offer.sdp) });
      const r = await this.api('tracks', this.sessionId, {
        sessionDescription: { type: 'offer', sdp: this.pc.localDescription.sdp },
        tracks: trs.map((tr, i) => ({ location: 'local', mid: tr.mid, trackName: items[i].name })),
      });
      if (window.__sfuDebug) console.warn('SFU push resp', JSON.stringify(r).slice(0, 1500));
      if (!r?.sessionDescription) throw new Error(r?.errorDescription || 'push falhou');
      const bad = (r.tracks || []).find((t) => t.error);
      if (bad) throw new Error(bad.error.errorDescription || 'push falhou');
      await this.pc.setRemoteDescription(r.sessionDescription);
      for (let i = 0; i < items.length; i++) await items[i].tune?.(trs[i].sender);
      return { sessionId: this.sessionId, mids: trs.map((t) => t.mid) };
    });
  }

  // Pull someone else's tracks. Returns [{ name, mid, track }].
  pull(remoteSessionId, names) {
    return this.#run(async () => {
      await this.#ensure();
      const r = await this.api('tracks', this.sessionId, {
        tracks: names.map((n) => ({ location: 'remote', sessionId: remoteSessionId, trackName: n })),
      });
      if (window.__sfuDebug) console.warn('SFU pull resp', JSON.stringify(r).slice(0, 400));
      const bad = (r?.tracks || []).find((t) => t.error);
      if (!r?.tracks || bad) throw new Error(bad?.error?.errorDescription || r?.errorDescription || 'pull falhou');
      const got = r.tracks.map((t) => ({ name: t.trackName, mid: t.mid, track: new Promise((res) => this.waiting.set(t.mid, res)) }));
      if (r.requiresImmediateRenegotiation) {
        await this.pc.setRemoteDescription(r.sessionDescription);
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        const rr = await this.api('renegotiate', this.sessionId, { sessionDescription: { type: 'answer', sdp: answer.sdp } });
        if (window.__sfuDebug) console.warn('SFU reneg resp', JSON.stringify(rr).slice(0, 300), 'mids', JSON.stringify(this.pc.getTransceivers().map((t) => [t.mid, t.direction, t.receiver.track.kind])));
        if (rr?.errorCode) throw new Error(rr.errorDescription || 'renegociação falhou');
      }
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('SFU não entregou a live')), 15000));
      for (const g of got) g.track = await Promise.race([g.track, timeout]);
      return got;
    });
  }

  // Stop pushing/pulling the given mids.
  close(mids) {
    if (!mids?.length) return Promise.resolve();
    return this.#run(async () => {
      if (!this.pc || !this.sessionId) return;
      const trs = this.pc.getTransceivers().filter((t) => mids.includes(t.mid));
      trs.forEach((t) => { try { t.stop(); } catch {} });
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const r = await this.api('close', this.sessionId, {
        tracks: mids.map((mid) => ({ mid })),
        sessionDescription: { type: 'offer', sdp: offer.sdp },
        force: false,
      });
      if (r?.sessionDescription) await this.pc.setRemoteDescription(r.sessionDescription);
    }).catch(() => {});
  }

  destroy() {
    this.pc?.close();
    this.pc = null;
    this.sessionId = null;
    this.waiting.clear();
  }
}
