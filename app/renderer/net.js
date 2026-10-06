// Tiny WebSocket client with socket.io-like API: on(event), emit(event, data, ack).
// Reconnects with backoff; emits 'connect' (after server hello) and 'disconnect'.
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
    this.#open();
  }

  #open() {
    const url = this.base.replace(/^http/, 'ws') + '/ws';
    const ws = (this.ws = new WebSocket(url));
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'ack') {
        const cb = this.acks.get(m.d.a);
        this.acks.delete(m.d.a);
        cb?.(m.d.d);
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
    this.keepalive = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 40000);
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false;
      for (const cb of this.acks.values()) cb({ ok: false, error: 'sem conexão' });
      this.acks.clear();
      if (was) this.#fire('disconnect');
      if (this.closedByUser) return;
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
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
    if (cb) { msg.a = ++this.seq; this.acks.set(msg.a, cb); }
    this.ws.send(JSON.stringify(msg));
  }

  request(t, d = {}) { return new Promise((r) => this.emit(t, d, r)); }

  close() { this.closedByUser = true; this.ws?.close(); }
}
