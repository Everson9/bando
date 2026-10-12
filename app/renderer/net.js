// Tiny WebSocket client with socket.io-like API: on(event), emit(event, data, ack).
// Reconnects with backoff; emits 'connect' (after server hello) and 'disconnect'.
const ACK_TIMEOUT = 30000;
export class Net {
  constructor(base) {
    this.base = base.replace(/\/+$/, '');
    this.handlers = new Map();
    this.acks = new Map();
    this.seq = 0;
    this.id = null;
    this.connected = false;
    this.retry = 0;
    this.closedByUser = false;
    this.pongs = []; // one entry per raw 'ping' in flight, oldest first: null (keepalive) or a resolver
    this.#open();
  }

  #open() {
    const url = this.base.replace(/^http/, 'ws') + '/ws';
    const ws = (this.ws = new WebSocket(url));
    ws.onmessage = (e) => {
      if (e.data === 'pong') { this.pongs.shift()?.(); return; }
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'ack') {
        const e = this.acks.get(m.d.a);
        this.acks.delete(m.d.a);
        if (e) { clearTimeout(e.timer); e.cb(m.d.d); }
      } else if (m.t === 'hello') {
        this.id = m.d.socketId;
        this.connected = true;
        this.retry = 0;
        this.#fire('connect');
      } else {
        this.#fire(m.t, m.d);
      }
    };
    // Keepalive under Cloudflare's ~100s idle cutoff; answered at the edge (see worker).
    clearInterval(this.keepalive);
    this.keepalive = setInterval(() => { if (ws.readyState === 1) { this.pongs.push(null); ws.send('ping'); } }, 40000);
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false;
      for (const e of this.acks.values()) { clearTimeout(e.timer); e.cb({ ok: false, error: 'sem conexão' }); }
      this.acks.clear();
      for (const r of this.pongs.splice(0)) r?.(); // waiting rtt() calls give up (they check the socket)
      if (was) this.#fire('disconnect');
      if (this.closedByUser) return;
      // A server that stays down (free-tier quota gone until 00:00 UTC) answers every attempt with an
      // upgrade the quota counts: after 5 straight failures, one try a minute instead of every 8 s.
      const wait = this.retry >= 5 ? 60000 : Math.min(8000, 500 * 2 ** this.retry);
      this.retry++;
      setTimeout(() => this.#open(), wait);
    };
    ws.onerror = () => {};
  }

  #fire(t, d) { for (const fn of this.handlers.get(t) || []) fn(d); }

  on(t, fn) {
    if (!this.handlers.has(t)) this.handlers.set(t, new Set());
    this.handlers.get(t).add(fn);
  }

  emit(t, d = {}, cb) {
    if (!this.connected || this.ws.readyState !== 1) { cb?.({ ok: false, error: 'sem conexão' }); return; }
    const msg = { t, d };
    if (cb) {
      // An open socket whose answer never comes must not leave the caller waiting forever.
      // Generous on purpose (music:add resolves playlists): only a truly dead link hits it.
      const a = (msg.a = ++this.seq);
      const timer = setTimeout(() => { if (this.acks.delete(a)) cb({ ok: false, error: 'sem resposta' }); }, ACK_TIMEOUT);
      this.acks.set(a, { cb, timer });
    }
    this.ws.send(JSON.stringify(msg));
  }

  request(t, d = {}) { return new Promise((r) => this.emit(t, d, r)); }

  // Round trip in ms to Cloudflare's edge answer for the raw 'ping' (setWebSocketAutoResponse on the hub):
  // free, it neither wakes the hub nor counts as a request. null when there's no link or no answer in 5 s.
  rtt() {
    const ws = this.ws;
    if (!this.connected || ws?.readyState !== 1) return Promise.resolve(null);
    // Pongs come back in order (one TCP link), so each answers the oldest ping in flight. A pile-up means one
    // went missing: start the line over (one wrong reading at most, never a shifted line for good).
    if (this.pongs.length > 3) this.pongs.length = 0;
    return new Promise((done) => {
      const t0 = performance.now();
      let over = false;
      const timer = setTimeout(() => { over = true; done(null); }, 5000);
      this.pongs.push(() => { if (over) return; clearTimeout(timer); done(ws === this.ws && ws.readyState === 1 ? Math.round(performance.now() - t0) : null); });
      ws.send('ping');
    });
  }

  close() { this.closedByUser = true; this.ws?.close(); }
}
