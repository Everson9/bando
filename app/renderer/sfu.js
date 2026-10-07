// Cloudflare Realtime SFU client (via our /api/sfu proxy). One RTCPeerConnection per app to
// Cloudflare; tracks are pushed (sharer) or pulled (viewer) by name. Every negotiation is queued:
// the SFU API is offer/answer per call, and overlapping ones would corrupt the session.

export class SfuClient {
  constructor(api, iceServers = null) {
    this.api = api; // (op, sessionId, body) => Promise<json>
    // TURN list from /api/turn: a strict NAT can still reach Cloudflare through the relay.
    this.iceServers = iceServers?.length ? iceServers : [{ urls: 'stun:stun.cloudflare.com:3478' }];
    this.pc = null;
    this.sessionId = null;
    this.queue = Promise.resolve();
    this.waiting = new Map(); // mid -> resolve(track)
    this.onClosed = null;
  }

  // Every call to our proxy. 'sfu off' (503) = the server took my SFU access away (tester list, usage
  // brake): a typed error, so the engine goes quietly back to P2P instead of treating it as a failure.
  async #api(op, sessionId, body) {
    const r = await this.api(op, sessionId, body);
    if (r?.error === 'sfu off') { const e = new Error('sfu off'); e.sfuOff = true; throw e; }
    return r;
  }

  #run(fn) {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  async #ensure() {
    if (this.dead) throw new Error('SFU encerrado'); // an op queued before destroy() must not open a new session
    // A pc without a session (the 'new' call failed) is not ready: rebuild both, or SFU never recovers.
    if (this.pc && this.sessionId && this.pc.connectionState !== 'closed' && this.pc.connectionState !== 'failed') return;
    this.pc?.close();
    this.sessionId = null; // a new pc needs a new Cloudflare session
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    this.pc = pc;
    pc.ontrack = (e) => {
      const done = this.waiting.get(e.transceiver.mid);
      if (done) { this.waiting.delete(e.transceiver.mid); done(e.track); }
    };
    // failed: gone for good. disconnected: usually comes back by itself; 5 s of it counts as gone.
    let dcTimer = null, told = false;
    const tell = (why) => { if (told || this.pc !== pc) return; told = true; this.onClosed?.(why); }; // ignore a replaced pc
    pc.onconnectionstatechange = () => {
      clearTimeout(dcTimer);
      if (pc.connectionState === 'failed') tell('failed');
      else if (pc.connectionState === 'disconnected') dcTimer = setTimeout(() => { if (pc.connectionState === 'disconnected') tell('disconnected'); }, 5000);
    };
    try {
      const r = await this.#api('new', null, {});
      if (!r?.sessionId) throw new Error(r?.errorDescription || r?.error || 'SFU indisponível');
      this.sessionId = r.sessionId;
    } catch (e) {
      if (this.pc === pc) { pc.close(); this.pc = null; }
      throw e;
    }
  }

  // Push local tracks. items: [{ track, name, stream, tune?(sender) }]. Returns { sessionId, mids, senders }.
  push(items, munge = (s) => s) {
    return this.#run(async () => {
      await this.#ensure();
      const trs = items.map((it) => this.pc.addTransceiver(it.track, { direction: 'sendonly', streams: it.stream ? [it.stream] : [] }));
      items.forEach((it, i) => it.prepare?.(trs[i]));
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription({ type: 'offer', sdp: munge(offer.sdp) });
      const r = await this.#api('tracks', this.sessionId, {
        sessionDescription: { type: 'offer', sdp: this.pc.localDescription.sdp },
        tracks: trs.map((tr, i) => ({ location: 'local', mid: tr.mid, trackName: items[i].name })),
      });
      if (window.__sfuDebug) console.warn('SFU push resp', JSON.stringify(r).slice(0, 1500));
      if (!r?.sessionDescription) throw new Error(r?.errorDescription || 'push falhou');
      const bad = (r.tracks || []).find((t) => t.error);
      if (bad) throw new Error(bad.error.errorDescription || 'push falhou');
      await this.pc.setRemoteDescription(r.sessionDescription);
      for (let i = 0; i < items.length; i++) await items[i].tune?.(trs[i].sender);
      return { sessionId: this.sessionId, mids: trs.map((t) => t.mid), senders: trs.map((t) => t.sender) };
    });
  }

  // Pull someone else's tracks. Returns [{ name, mid, track }].
  pull(remoteSessionId, names) {
    return this.#run(async () => {
      await this.#ensure();
      const r = await this.#api('tracks', this.sessionId, {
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
        const rr = await this.#api('renegotiate', this.sessionId, { sessionDescription: { type: 'answer', sdp: answer.sdp } });
        if (window.__sfuDebug) console.warn('SFU reneg resp', JSON.stringify(rr).slice(0, 300), 'mids', JSON.stringify(this.pc.getTransceivers().map((t) => [t.mid, t.direction, t.receiver.track.kind])));
        if (rr?.errorCode) throw new Error(rr.errorDescription || 'renegociação falhou');
      }
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('SFU não entregou a mídia')), 10000));
      for (const g of got) g.track = await Promise.race([g.track, timeout]);
      return got;
    });
  }

  // Stop pushing/pulling the given mids.
  close(mids) {
    if (!mids?.length) return Promise.resolve();
    return this.#run(async () => {
      if (!this.pc || !this.sessionId) return;
      const pc = this.pc;
      const trs = pc.getTransceivers().filter((t) => mids.includes(t.mid));
      // The BUNDLE-tag m-line (the first one) carries the one ICE/DTLS transport to Cloudflare.
      // Stopping it moved the bundle to a new transport that never connected: every other track on
      // this pc went silent (measured 2026-10-07: the first friend pulled left an SFU call, the
      // puller's pc went 'new' and stopped hearing everyone). That one goes inactive instead.
      const tag = ((pc.localDescription?.sdp || '').match(/a=group:BUNDLE (\S+)/) || [])[1];
      trs.forEach((t) => { try { if (t.mid === tag) t.direction = 'inactive'; else t.stop(); } catch {} });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      let r = null;
      try {
        r = await this.#api('close', this.sessionId, {
          tracks: mids.map((mid) => ({ mid })),
          sessionDescription: { type: 'offer', sdp: offer.sdp },
          force: false,
        });
      } finally {
        // No answer: undo our offer, or the pc stays in have-local-offer and the next push/pull fails.
        if (r?.sessionDescription) await pc.setRemoteDescription(r.sessionDescription);
        else if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
    }).catch((e) => { if (window.__sfuDebug) console.warn('SFU close', e?.message); });
  }

  // Raw stats of the whole SFU link (health checks, call report).
  stats() { return this.pc ? this.pc.getStats() : Promise.resolve(null); }

  destroy() {
    this.dead = true;
    this.pc?.close();
    this.pc = null;
    this.sessionId = null;
    this.waiting.clear();
    this.queue = Promise.resolve();
  }
}
