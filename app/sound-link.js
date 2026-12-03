// Soundboard sound from a link (plan .specs/planos/som-por-link.md): a Myinstants sound page or a
// direct audio link from any site. Runs in the main process: Myinstants sends no CORS header, so the
// renderer can't download it itself. The link may come from a friend's chat message, so it never
// reaches the local network of whoever pasted it (no localhost, LAN names or private addresses,
// checked again on every redirect AND on the address the connection actually uses: pinnedFetch), and
// the download is bounded in time and size.
// fetchImpl / lookup are injected (pinnedFetch + dns.promises.lookup in the app; fakes in
// test/sound-link-unit.js), so the rules are testable without Electron.

const MAX_AUDIO = 40 * 1024 * 1024; // same ceiling as a file picked on the PC (openMediaForm)
const MAX_PAGE = 1024 * 1024;
const IDLE_MS = 15_000; // no answer / no new bytes for this long = "O site não respondeu"
const TOTAL_MS = 120_000; // hard ceiling for the whole link (40 MB on a slow line still fits)
const MAX_REDIRECTS = 3;
const MAX_URL = 500;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Bando-Soundboard';
const AUDIO_EXT = ['mp3', 'ogg', 'oga', 'opus', 'wav', 'm4a', 'mp4', 'aac', 'flac', 'webm'];
const TYPE_EXT = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'application/ogg': 'ogg', 'audio/opus': 'opus',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/webm': 'webm',
  // Plenty of audio is served with a video type; decodeAudioData reads the audio track of these.
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogg',
};

const ERR = {
  link: 'Esse link não parece um endereço de site',
  local: 'Esse link aponta pra rede local: só vale link da internet',
  notFound: 'Não achei som nesse link',
  notAudio: 'Esse link não é de áudio',
  big: 'Áudio grande demais (máx. 40 MB)',
  down: 'O site não respondeu',
};
class LinkError extends Error {}
const fail = (key) => { throw new LinkError(ERR[key]); };
const LOCAL_CODE = 'BANDO_LOCAL_ADDRESS';

// ---------- pure rules ----------

// "myinstants.com/pt/instant/x/" (no scheme) is how people copy it from the address bar.
function normalizeLink(raw) {
  let s = String(raw ?? '').trim();
  if (!s || s.length > MAX_URL) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null; // default port only, no credentials
  if (!u.hostname) return null;
  return u;
}

function ipv4Private(a) {
  const p = String(a).split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true; // odd = refuse
  const [x, y, z] = p;
  return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y <= 127)
    || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
    || (x === 192 && y === 0 && (z === 0 || z === 2)) || (x === 198 && (y === 18 || y === 19));
}
function ipv6Private(a) {
  const s = String(a).toLowerCase().replace(/^\[|\]$/g, '');
  const dotted = s.match(/^::(?:ffff:(?:0:)?)?(\d+\.\d+\.\d+\.\d+)$/); // mapped / translated / compatible v4
  if (dotted) return ipv4Private(dotted[1]);
  if (s === '::' || s === '::1') return true;
  if (/^::(ffff:(0:)?)?[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s)) return true; // the same v4 forms in hex
  // fc00::/7 unique local, fe80::/10 link-local, fec0::/10 old site-local, 64:ff9b:: NAT64, 2002:: 6to4
  return /^(f[cd]|fe[89a-f])/.test(s) || /^64:ff9b:/.test(s) || /^2002:/.test(s);
}
// Address as returned by dns.lookup (or an IP literal in the link).
function isPrivateAddress(addr, family) {
  if (family === 6 || String(addr).includes(':')) return ipv6Private(String(addr));
  return ipv4Private(String(addr));
}
const isIpLiteral = (h) => /^\[.*\]$/.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h);
// Host name alone, before any lookup: IP literals, localhost, LAN-only names.
function isLocalHost(hostname) {
  const h = String(hostname).toLowerCase().replace(/\.$/, '');
  if (h.startsWith('[')) return ipv6Private(h);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return ipv4Private(h);
  if (/^[\d.]+$/.test(h) || /^0x/i.test(h)) return true; // 2130706433, 0x7f.1 ...: shorthand IPs
  if (!h.includes('.')) return true; // "router", "nas": names only the LAN resolves
  return h === 'localhost' || /\.(localhost|local|lan|home|internal|intranet|corp|home\.arpa)$/.test(h);
}

const isMyinstants = (u) => /(^|\.)myinstants\.com$/i.test(u.hostname);
const isMyinstantsPage = (u) => isMyinstants(u) && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?instant\/[^/]+\/?$/i.test(u.pathname);

function decodeEntities(s) {
  const cp = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => cp(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => cp(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function metaContent(html, prop) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const p = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
    if (!p || p[1].toLowerCase() !== prop) continue;
    const c = tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i);
    if (c) return decodeEntities(c[1]).trim();
  }
  return null;
}
// Myinstants page → { audio (absolute URL, Myinstants' own media only), name }.
function parseMyinstantsPage(html, pageUrl) {
  const raw = metaContent(html, 'og:audio') || (html.match(/play\('(\/media\/sounds\/[^']+)'/) || [])[1];
  if (!raw) return null;
  let audio;
  try { audio = new URL(raw, pageUrl); } catch { return null; }
  if (audio.protocol !== 'https:' || !isMyinstants(audio) || !audio.pathname.startsWith('/media/sounds/')) return null;
  const title = (metaContent(html, 'og:title') || '').replace(/\s+-\s+[^-]*(bot[aã]o|button|bot[oó]n|bouton|knopf|pulsante)[^-]*$/i, '');
  return { audio: audio.href, name: cleanName(title) };
}
function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
}
function nameFromPath(u) {
  let last = u.pathname.split('/').filter(Boolean).pop() || '';
  try { last = decodeURIComponent(last); } catch {}
  return cleanName(last.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_-]+/g, ' '));
}
function extOf(type, u) {
  const t = String(type || '').split(';')[0].trim().toLowerCase();
  if (TYPE_EXT[t]) return TYPE_EXT[t];
  const m = u.pathname.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  return m && AUDIO_EXT.includes(m[1]) ? (m[1] === 'oga' ? 'ogg' : m[1]) : null;
}
// What the server sent is audio: an audio/* (or known video container) type, or a generic binary type
// on a path with an audio extension.
function audioExt(type, u) {
  const t = String(type || '').split(';')[0].trim().toLowerCase();
  const ext = extOf(t, u);
  if (t.startsWith('audio/') || TYPE_EXT[t]) return ext || 'mp3';
  if (!t || t === 'application/octet-stream' || t === 'binary/octet-stream') return ext;
  return null;
}

// ---------- network ----------

// Promise that rejects when the signal aborts (DNS has no signal of its own).
const untilAbort = (signal) => new Promise((_, rej) => {
  if (signal.aborted) return rej(new Error('abort'));
  signal.addEventListener('abort', () => rej(new Error('abort')), { once: true });
});

async function checkHost(u, lookup, signal) {
  if (isLocalHost(u.hostname)) fail('local');
  if (isIpLiteral(u.hostname)) return; // public IP literal: nothing to resolve
  let addrs;
  try { addrs = await Promise.race([lookup(u.hostname, { all: true }), untilAbort(signal)]); } catch { fail('down'); }
  const list = Array.isArray(addrs) ? addrs : [addrs];
  if (!list.length || list.some((a) => isPrivateAddress(a.address, a.family))) fail('local');
}

// GET with redirects followed by hand, each hop checked like the first link. The first check gives
// the clean "rede local" message; pinnedFetch re-checks the address the socket really connects to.
async function get(u, { fetchImpl, lookup, signal }) {
  for (let hop = 0; ; hop++) {
    await checkHost(u, lookup, signal);
    let r;
    try {
      r = await fetchImpl(u.href, { redirect: 'manual', signal, headers: { accept: '*/*', 'accept-encoding': 'identity', 'user-agent': USER_AGENT } });
    } catch (e) { fail(e?.code === LOCAL_CODE ? 'local' : 'down'); }
    const drop = () => { try { r.body?.cancel?.().catch?.(() => {}); } catch {} };
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      drop();
      if (!loc || hop >= MAX_REDIRECTS) fail('notFound');
      let next = null;
      try { next = normalizeLink(new URL(loc, u).href); } catch {}
      if (!next) fail('notFound');
      u = next;
      continue;
    }
    if (r.type === 'opaqueredirect' || r.status === 0 || !r.ok) { drop(); fail(r.status === 404 || r.status === 410 ? 'notFound' : r.ok ? 'notFound' : 'down'); }
    return { r, url: u };
  }
}

async function readCapped(r, max, tooBig, onProgress) {
  const len = Number(r.headers.get('content-length'));
  if (Number.isFinite(len) && len > max) { try { r.body?.cancel?.().catch?.(() => {}); } catch {} fail(tooBig); }
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); if (b.byteLength > max) fail(tooBig); return b; }
  const reader = r.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { reader.cancel().catch(() => {}); fail(tooBig); }
    parts.push(value);
    onProgress?.();
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

// → { ok: true, name, ext, bytes: ArrayBuffer } | { ok: false, error } (error text goes to the form).
async function fetchSoundFromLink(raw, { fetchImpl, lookup, idleMs = IDLE_MS, totalMs = TOTAL_MS }) {
  const ctl = new AbortController();
  let idle = setTimeout(() => ctl.abort(), idleMs);
  const alive = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort(), idleMs); };
  const total = setTimeout(() => ctl.abort(), totalMs);
  try {
    let u = normalizeLink(raw);
    if (!u) fail('link');
    let name = '';
    const opts = { fetchImpl, lookup, signal: ctl.signal };
    if (isMyinstantsPage(u)) {
      const { r, url } = await get(u, opts);
      alive();
      const html = new TextDecoder().decode(await readCapped(r, MAX_PAGE, 'notFound', alive));
      const page = parseMyinstantsPage(html, url.href);
      if (!page) fail('notFound');
      name = page.name;
      u = normalizeLink(page.audio);
      if (!u) fail('notFound');
    }
    const { r, url } = await get(u, opts);
    alive();
    const ext = audioExt(r.headers.get('content-type'), url);
    if (!ext) { try { r.body?.cancel?.().catch?.(() => {}); } catch {} fail('notAudio'); }
    const bytes = await readCapped(r, MAX_AUDIO, 'big', alive);
    if (!bytes.byteLength) fail('notAudio');
    return { ok: true, name: name || nameFromPath(url) || 'som', ext, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  } catch (e) {
    if (e instanceof LinkError) return { ok: false, error: e.message };
    return { ok: false, error: ctl.signal.aborted ? ERR.down : ERR.notFound };
  } finally {
    clearTimeout(idle);
    clearTimeout(total);
    ctl.abort(); // closes any connection still open (bodies left unread on an error path)
  }
}

// fetch() on Node's http/https whose socket connects only to an address checked here: the name is
// resolved once, refused if private, and that same address is the one used (no DNS rebinding between
// checkHost and the connection). Small subset of fetch: what fetchSoundFromLink uses.
function pinnedFetch(lookup) {
  const http = require('http'), https = require('https');
  const { Readable } = require('stream');
  const safeLookup = (host, opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    Promise.resolve(lookup(host, { all: true })).then((list) => {
      list = (Array.isArray(list) ? list : [list]).filter((a) => !opts.family || a.family === opts.family);
      if (!list.length) return cb(Object.assign(new Error('no address'), { code: 'ENOTFOUND' }));
      if (list.some((a) => isPrivateAddress(a.address, a.family))) return cb(Object.assign(new Error('local address'), { code: LOCAL_CODE }));
      if (opts.all) cb(null, list);
      else cb(null, list[0].address, list[0].family);
    }, (e) => cb(e));
  };
  return (url, init = {}) => new Promise((resolve, reject) => {
    const u = new URL(url);
    if (isIpLiteral(u.hostname) && isLocalHost(u.hostname)) return reject(Object.assign(new Error('local address'), { code: LOCAL_CODE }));
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method: 'GET', headers: init.headers || {}, lookup: safeLookup, signal: init.signal }, (res) => {
      const status = res.statusCode || 0;
      const body = status === 204 || status === 304 ? null : Readable.toWeb(res);
      resolve({
        status, ok: status >= 200 && status < 300, type: 'basic',
        headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return v == null ? null : Array.isArray(v) ? v.join(', ') : String(v); } },
        body: body || { getReader: () => ({ read: async () => ({ done: true }), cancel: async () => {} }), cancel: async () => {} },
        arrayBuffer: async () => new ArrayBuffer(0),
      });
    });
    req.on('error', reject);
    req.end();
  });
}

// Clipboard text, only when it is a web link (pre-fills the link field; nothing else leaves the clipboard).
function linkFromClipboard(text) {
  const s = String(text || '').trim();
  return s.length <= MAX_URL && /^https?:\/\/\S+$/i.test(s) ? s : '';
}

module.exports = {
  fetchSoundFromLink, pinnedFetch, linkFromClipboard,
  // exported for test/sound-link-unit.js
  normalizeLink, isLocalHost, isPrivateAddress, isMyinstantsPage, parseMyinstantsPage, audioExt, nameFromPath, ERR,
  MAX_AUDIO,
};
