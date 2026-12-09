// Bando backend on Cloudflare: one Worker + one Durable Object ("Hub") that holds every
// account, guild, channel and message (SQLite), all live WebSockets (hibernation API, so an
// idle hub costs nothing), voice-room presence and WebRTC signaling. Files live in R2.
import { DurableObject } from 'cloudflare:workers';
import { cloudUsage, LIMITS, BRAKE, brakeOf, monthOf, estAdd } from './usage.js';
import { stripIps, shownOnline, onlineFor, presenceTargets, typingShown } from './privacy.js';
import { gameMethods, gameHandlers } from './games.js';
export { GolfSim } from './games.js';

// Reactions: any single emoji (≤ 16 chars, must contain a pictographic char) or a custom emote "e:<id>".
const isReaction = (r) => typeof r === 'string' && ((r.length <= 16 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(r)) || /^e:[0-9a-f]{16}$/.test(r));
const MEDIA_LIMITS = { sound: 60, emote: 120, sticker: 80 };
// Bump when a release changes how two clients talk to each other: older apps get a blocking
// "update to keep using" screen. Clients report their version on login.
const MIN_APP_VERSION = '0.2.3';
// a >= b for "x.y.z" app versions (numeric per part: 0.2.100 > 0.2.35). Missing/malformed = too old.
const verAtLeast = (a, b) => {
  if (typeof a !== 'string' || !/^\d+\.\d+\.\d+/.test(a)) return false;
  const pa = a.split('.').map((x) => parseInt(x, 10)), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return true;
};
// First app version that obeys 'voice:moved' (plan .specs/planos/mover-call.md).
const MOVE_MIN_VERSION = '0.2.35';
const MOVE_ACK_MS = 10_000;
const MAX_UPLOAD = 15 * 1024 * 1024;
const UPLOAD_TOO_BIG = `Arquivo passa de ${MAX_UPLOAD / 1048576} MB`;
// Soundboard: the app cuts every sound to 10 s of 64 kbps Opus (~80 KB). The declared duration and
// the stored size are both checked, so an old app or a hand-made request can't add a long one.
const SOUND_MAX_SECONDS = 10.5;
const SOUND_MAX_BYTES = 200 * 1024;
// Hourly cron: at most this many orphan files deleted per run.
const ORPHAN_SWEEP_MAX = 200;
const DAILY_UPLOAD = 500 * 1024 * 1024;
const PAGE = 60;
// A login is valid while used: 60 days without opening the app and it has to sign in again.
const SESSION_TTL = 60 * 86400000;
const MIN_PASSWORD = 8;
// Call reports: technical numbers only (getStats), kept 30 days, 16 KB each, 20 a day per account.
const REPORT_TTL = 30 * 86400000;
const REPORT_MAX = 16 * 1024;
const REPORT_DAY = 20;
const REPORT_TRIGGERS = ['manual', 'unheard', 'live-freeze', 'sfu-fallback', 'link-fail', 'mic-dead', 'voice-bad', 'asked', 'luta-trava', 'mic-leve'];
// IP addresses never belong in a report: stripIps (privacy.js) is the server's own pass.
const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8',
};

const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const newId = () => hex(8);
const inviteCode = () => hex(4).toUpperCase();
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'x-token, x-filename, content-type' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...cors } });
// A link to a file from /upload ("/f/<id>.<ext>"): bounded, so nobody stores megabyte "urls".
// activity:set payload (plan perfil.md): game { id, name, since } and/or music { title, artist, since };
// null = stopped. Anything off-shape refuses the whole op (null return).
function cleanActivity(d) {
  const str = (v, n) => typeof v === 'string' && v.trim() && v.length <= n ? v.trim() : null;
  const since = (v) => Number.isFinite(v) && v > 0 && v <= Date.now() + 60_000;
  let game = null, music = null;
  if (d.game != null) { const id = str(d.game.id, 64), name = str(d.game.name, 64); if (!id || !name || !since(d.game.since)) return null; game = { id, name, since: d.game.since }; }
  if (d.music != null) { const title = str(d.music.title, 100), artist = str(d.music.artist, 100); if (!title || !artist || !since(d.music.since)) return null; music = { title, artist, since: d.music.since }; }
  return { game, music };
}
const isFileUrl = (u) => typeof u === 'string' && u.length <= 64 && /^\/f\/[\w.\-]+$/.test(u);
// Rate limits are keyed by IP, but the IP itself is not kept at rest: a salted SHA-256 tag.
async function ipTag(ip) {
  if (!ip) return '?';
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bando-ip:' + ip));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const toHex = (a) => [...new Uint8Array(a)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { salt: toHex(salt), hash: toHex(bits) };
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// What the app 0.2.21+ sends instead of the password (same math as app/renderer/e2e.js): the server
// only ever stores a hash of it. For older apps, which still send the password, the server
// computes it itself.
const isAuth = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
async function authKeyOf(username, password) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode('bando-auth:' + username), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const SEALED_NOTE = '🔒 Mensagem protegida. Atualize o Bando pra ler.';
// A protected DM message as the app makes it (see app/renderer/e2e.js seal()).
function cleanEnc(e) {
  const ok = (x, max) => typeof x === 'string' && x.length <= max && /^[A-Za-z0-9+/=]+$/.test(x);
  if (!e || e.v !== 1 || !ok(e.iv, 40) || !ok(e.ct, 60000) || !ok(e.from, 200) || !ok(e.to, 200)) return null;
  return { v: 1, iv: e.iv, ct: e.ct, from: e.from, to: e.to };
}
// A wrapped private key as the app makes it: base64 fields of bounded size.
function cleanBox(b) {
  const ok = (x, max) => typeof x === 'string' && x.length <= max && /^[A-Za-z0-9+/=]+$/.test(x);
  if (!b || b.v !== 1 || !ok(b.pub, 200) || !ok(b.salt, 40) || !ok(b.iv, 40) || !ok(b.ct, 400)) return null;
  return { v: 1, pub: b.pub, salt: b.salt, iv: b.iv, ct: b.ct };
}

const BROWSER = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
  'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
  cookie: 'CONSENT=YES+1; SOCS=CAI',
};
const MUSIC_QUEUE = 100;
const MUSIC_CATALOG = 300; // songs kept per bando in the Rádio catalog (plan radio-catalogo.md)
const MUSIC_RECENT = 50; // history entries per bando
const WATCH_QUEUE = 30; // "Assistir junto" (plan youtube-junto.md): videos waiting in a room
// Token cost of the events that write to storage (see the write brake in webSocketMessage).
const WRITE_COST = { 'game:leave': 1, 'game:ready': 1, 'game:open': 2, 'game:sit': 1, 'game:stand': 1, 'game:start': 1, 'game:move': 1, 'game:resign': 1, 'game:draw': 1, 'game:wo': 1, 'game:close': 1, 'msg:send': 1, 'msg:edit': 1, 'msg:react': 1, 'guild:create': 5, 'channel:create': 2, 'channel:rename': 1, 'profile:update': 1, 'games:add': 1, 'guild:nick': 1, 'apoio:marcar': 1, 'apoio:tirar': 1 };

// YouTube sometimes answers a burst of requests with redirects that set a cookie and loop when the
// cookie isn't sent back (Workers' fetch keeps no cookie jar): follow by hand, carrying cookies.
async function ytFetch(url) {
  let cookie = BROWSER.cookie;
  for (let hop = 0; hop < 5; hop++) {
    const r = await fetch(url, { headers: { ...BROWSER, cookie }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (r.status < 300 || r.status >= 400) return r;
    const set = r.headers.getSetCookie?.() || [];
    for (const c of set) { const kv = c.split(';')[0]; const k = kv.split('=')[0]; cookie = cookie.split('; ').filter((x) => !x.startsWith(k + '=')).concat(kv).join('; '); }
    const loc = r.headers.get('location');
    if (!loc) return r;
    url = new URL(loc, url).href;
  }
  throw new Error('youtube redirects');
}

// YouTube search without an API key: read the results page's embedded ytInitialData (what music
// bots like Jockie/ytsr do). Returns [{ id, title, author, seconds }].
async function youtubeSearch(q, limit = 6) {
  const r = await ytFetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&sp=EgIQAQ%253D%253D');
  if (!r.ok) return [];
  const html = await r.text();
  const m = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html) || /ytInitialData"\] = (\{.*?\});/s.exec(html);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object' || out.length >= limit) return;
    if (o.videoRenderer?.videoId) {
      const v = o.videoRenderer;
      const len = v.lengthText?.simpleText || '';
      const seconds = len.split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
      if (len) out.push({ id: v.videoId, title: v.title?.runs?.[0]?.text || '', author: v.ownerText?.runs?.[0]?.text || '', seconds });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(data.contents);
  return out;
}

// A public YouTube playlist page (first ~100 videos). Returns { name, tracks: [{ id, title, author, seconds }] }.
async function youtubePlaylist(listId) {
  // The playlist page answers Cloudflare's IPs with Google's "sorry" wall; the web client's own
  // JSON API (same data) doesn't. The page stays as the fallback.
  let data = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': BROWSER['user-agent'], 'accept-language': BROWSER['accept-language'] },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'pt', gl: 'BR' } }, browseId: 'VL' + listId }),
    signal: AbortSignal.timeout(8000),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!data?.contents) {
    const r = await ytFetch('https://www.youtube.com/playlist?list=' + encodeURIComponent(listId)).catch(() => null);
    const m = r?.ok && /var ytInitialData = (\{.*?\});<\/script>/s.exec(await r.text());
    if (!m) return null;
    try { data = JSON.parse(m[1]); } catch { return null; }
  }
  const tracks = [];
  const clock = (s) => (/^\d+(:\d+)+$/.test(s || '') ? s.split(':').reduce((a, x) => a * 60 + +x, 0) : 0);
  const walk = (o) => {
    if (!o || typeof o !== 'object' || tracks.length >= MUSIC_QUEUE) return;
    if (o.playlistVideoRenderer?.videoId) {
      const v = o.playlistVideoRenderer;
      tracks.push({ id: v.videoId, title: v.title?.runs?.[0]?.text || '', author: v.shortBylineText?.runs?.[0]?.text || '', seconds: +v.lengthSeconds || 0 });
      return;
    }
    if (o.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const v = o.lockupViewModel, md = v.metadata?.lockupMetadataViewModel;
      const author = md?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '';
      const len = JSON.stringify(v.contentImage || {}).match(/"text":"(\d+(?::\d+)+)"/)?.[1];
      tracks.push({ id: v.contentId, title: md?.title?.content || '', author, seconds: clock(len) });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(data.contents);
  const name = data.metadata?.playlistMetadataRenderer?.title || data.header?.pageHeaderRenderer?.pageTitle || 'Playlist';
  return { name, tracks: tracks.filter((t) => /^[\w-]{11}$/.test(t.id)) };
}

// Spotify without an API key: the public embed page carries the title, artists and track list
// (what Discord music bots read). Songs then play from YouTube — Spotify itself can't be streamed
// to a whole call. Returns { name, tracks: [{ title, author, seconds }] }.
async function spotifyTracks(kind, id) {
  const r = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: BROWSER, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const m = /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s.exec(await r.text());
  if (!m) return null;
  let e;
  try { e = JSON.parse(m[1]).props?.pageProps?.state?.data?.entity; } catch { return null; }
  if (!e) return null;
  if (kind === 'track') return { name: e.name || e.title, tracks: [{ title: e.name || e.title || '', author: (e.artists || []).map((a) => a.name).join(', ') || e.subtitle || '', seconds: Math.round((e.duration || 0) / 1000) }] };
  const tracks = (e.trackList || []).filter((t) => t.isPlayable !== false && t.title).map((t) => ({ title: t.title, author: t.subtitle || '', seconds: Math.round((t.duration || 0) / 1000) }));
  return { name: e.name || e.title || 'Spotify', tracks };
}

// A song known only by name (from Spotify): best YouTube match, preferring the same length.
async function youtubeFor(track) {
  const found = await youtubeSearch(`${track.title} ${track.author}`.trim()).catch(() => []);
  if (!found.length) return null;
  if (track.seconds) {
    const close = found.filter((v) => Math.abs(v.seconds - track.seconds) <= 15).sort((a, b) => Math.abs(a.seconds - track.seconds) - Math.abs(b.seconds - track.seconds))[0];
    if (close) return close.id;
  }
  return (found.find((v) => v.seconds > 30 && v.seconds <= 900) || found[0]).id;
}

export default {
  async scheduled(_event, env, ctx) {
    const key = env.ADMIN_KEY || env.RELEASE_KEY;
    if (!key) return;
    ctx.waitUntil(env.HUB.get(env.HUB.idFromName('main')).fetch('https://hub/api/admin', {
      method: 'POST', headers: { 'x-release-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ op: 'cron' }), // purges expired reports; reads usage when there is a token
    }).catch(() => {}));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    // Small JSON POSTs go to the hub already read: streaming them through made a refusal sent before
    // the hub read the body (403 admin, 503 'sfu off') break the next request in wrangler dev.
    if (req.method === 'POST' && (url.pathname === '/api/sfu' || url.pathname === '/api/admin' || url.pathname === '/api/release')) {
      if (+(req.headers.get('content-length') || 0) > 256 * 1024) return json({ ok: false, error: 'grande demais' }, 413);
      const body = await req.arrayBuffer();
      if (body.byteLength > 256 * 1024) return json({ ok: false, error: 'grande demais' }, 413);
      return env.HUB.get(env.HUB.idFromName('main')).fetch(new Request(req.url, { method: 'POST', headers: req.headers, body }));
    }
    if (url.pathname === '/ws' || url.pathname === '/upload' || url.pathname === '/api/turn' || url.pathname === '/api/sfu' || url.pathname === '/api/release' || url.pathname === '/api/export' || url.pathname === '/api/admin') {
      return env.HUB.get(env.HUB.idFromName('main')).fetch(req);
    }

    if (url.pathname.startsWith('/f/') && req.method === 'GET') {
      const key = 'u/' + url.pathname.slice(3).replace(/[^\w.\-]/g, '');
      const obj = await env.FILES.get(key);
      if (!obj) return new Response('not found', { status: 404 });
      const ext = key.split('.').pop().toLowerCase();
      return new Response(obj.body, {
        // nosniff: a file the server doesn't know stays a download, never gets run as a page.
        headers: { 'content-type': MIME[ext] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable', ...cors },
      });
    }

    // Fighting game assets (atlases, stages, screens, effects, sounds), uploaded by scripts/luta-subir.js.
    // The app downloads what a fight needs and keeps it (manifest.json carries a hash per file).
    if (url.pathname.startsWith('/luta/') && req.method === 'GET') {
      const rel = url.pathname.slice(6);
      if (!/^[\w\-/]+\.(webp|ogg|json)$/.test(rel) || rel.includes('..')) return new Response('not found', { status: 404 });
      const obj = await env.FILES.get('luta/' + rel);
      if (!obj) return new Response('not found', { status: 404 });
      const ext = rel.split('.').pop();
      return new Response(obj.body, {
        headers: { 'content-type': ext === 'json' ? 'application/json' : MIME[ext], 'x-content-type-options': 'nosniff', 'cache-control': rel === 'manifest.json' ? 'no-cache' : 'public, max-age=31536000, immutable', ...cors },
      });
    }

    // electron-updater feed: latest.yml + the installer + its blockmap (for diff downloads).
    if (url.pathname.startsWith('/update/') && req.method === 'GET') {
      const name = url.pathname.slice(8).replace(/[^\w.\-]/g, '');
      const key = { 'latest.yml': 'update/latest.yml', 'Bando-Setup.exe': 'release/Bando-Setup.exe', 'Bando-Setup.exe.blockmap': 'update/Bando-Setup.exe.blockmap' }[name];
      if (!key) return new Response('not found', { status: 404 });
      const range = req.headers.get('range');
      const m = range && /bytes=(\d+)-(\d*)/.exec(range);
      const opts = m ? { range: m[2] ? { offset: +m[1], length: +m[2] - +m[1] + 1 } : { offset: +m[1] } } : {};
      const obj = await env.FILES.get(key, opts);
      if (!obj) return new Response('not found', { status: 404 });
      const headers = { 'content-type': name.endsWith('.yml') ? 'text/yaml' : 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
      if (m && obj.range) {
        const start = obj.range.offset, len = obj.range.length ?? obj.size - start;
        headers['content-range'] = `bytes ${start}-${start + len - 1}/${obj.size}`;
        headers['content-length'] = String(len);
        return new Response(obj.body, { status: 206, headers });
      }
      headers['content-length'] = String(obj.size);
      return new Response(obj.body, { headers });
    }

    if (url.pathname.startsWith('/download')) {
      const meta = await env.FILES.get('release/latest.json').then((o) => (o ? o.json() : null)).catch(() => null);
      if (url.pathname === '/download/info') return json(meta ? { ok: true, ...meta } : { ok: false });
      // /download picks the visitor's OS; /download/win and /download/mac are explicit.
      let os = url.pathname.split('/')[2];
      if (!os) os = /Macintosh|Mac OS X/i.test(req.headers.get('user-agent') || '') ? 'mac' : 'win';
      // mac-zip: the Mac app's self-update (app/main.js update:macInstall), listed under meta.mac.zip.
      const key = os === 'mac-zip' ? 'mac' : os;
      const file = { win: 'Bando-Setup.exe', mac: 'Bando-Mac.dmg', 'mac-zip': 'Bando-Mac.zip' }[os];
      // Range support so a dropped download resumes instead of starting over.
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
      const obj = file && meta?.[key] && (os !== 'mac-zip' || meta[key].zip) && (await env.FILES.get('release/' + file, range ? { range: range[2] ? { offset: +range[1], length: +range[2] - +range[1] + 1 } : { offset: +range[1] } } : {}));
      if (!obj) return Response.redirect(url.origin + '/?sem=' + (os || ''), 302);
      const v = meta[key].version || meta.version;
      const headers = {
        'content-type': os === 'mac' ? 'application/x-apple-diskimage' : os === 'mac-zip' ? 'application/zip' : 'application/octet-stream',
        'content-disposition': `attachment; filename="${file.replace(/(\.\w+)$/, `-${v}$1`)}"`,
        'cache-control': 'no-cache',
        'accept-ranges': 'bytes',
      };
      if (range && obj.range) {
        const start = obj.range.offset, len = obj.range.length ?? obj.size - start;
        return new Response(obj.body, { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${start + len - 1}/${obj.size}`, 'content-length': String(len) } });
      }
      return new Response(obj.body, { headers: { ...headers, 'content-length': String(obj.size) } });
    }

    return env.ASSETS.fetch(req);
  },
};

export class Hub extends DurableObject {
  // Game deadlines (clocks, reconnect windows, stuck tables): see games.js.
  async alarm() { await this.gameAlarm(); }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Keepalive answered by Cloudflare itself: doesn't wake the hub or count as a request.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, channel TEXT NOT NULL, ts INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS messages_channel_ts ON messages (channel, ts);
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id, created);
      CREATE INDEX IF NOT EXISTS sessions_created ON sessions (created);
      CREATE TABLE IF NOT EXISTS limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, user_id TEXT NOT NULL, trig TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS reports_ts ON reports (ts);
      CREATE INDEX IF NOT EXISTS reports_user ON reports (user_id, ts);
    `);
    this.users = {}; this.guilds = {}; this.dms = {};
    for (const row of this.sql.exec('SELECT k, v FROM kv')) {
      const [type, id] = row.k.split(':');
      const bucket = { user: this.users, guild: this.guilds, dm: this.dms }[type];
      if (bucket) bucket[id] = JSON.parse(row.v);
    }
  }

  // ---------- persistence ----------
  store(type, obj) {
    this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', `${type}:${obj.id}`, JSON.stringify(obj));
  }
  unstore(type, id) { this.sql.exec('DELETE FROM kv WHERE k = ?', `${type}:${id}`); }
  // `created` doubles as "last used": refreshed at most once a day, expired after SESSION_TTL idle.
  userByToken(token) {
    if (!token) return null;
    const row = [...this.sql.exec('SELECT user_id, created FROM sessions WHERE token = ?', String(token))][0];
    if (!row) return null;
    const now = Date.now();
    if (now - row.created > SESSION_TTL) { this.sql.exec('DELETE FROM sessions WHERE token = ?', String(token)); return null; }
    if (now - row.created > 86400000) this.sql.exec('UPDATE sessions SET created = ? WHERE token = ?', now, String(token));
    return this.users[row.user_id] || null;
  }
  newSession(userId) {
    const token = hex(24);
    this.sql.exec('DELETE FROM sessions WHERE created < ?', Date.now() - SESSION_TTL);
    this.sql.exec('INSERT INTO sessions (token, user_id, created) VALUES (?, ?, ?)', token, userId, Date.now());
    // At most 20 logins per account: repeated logins must not pile up rows for 60 days. The least
    // recently used go first (`created` is refreshed on use); the new one is always kept.
    this.sql.exec('DELETE FROM sessions WHERE user_id = ? AND token NOT IN (SELECT token FROM sessions WHERE user_id = ? ORDER BY created DESC LIMIT 20)', userId, userId);
    this.sql.exec('DELETE FROM limits WHERE until < ?', Date.now());
    return token;
  }

  // Security counters (logins, registrations, invite guesses) live in SQLite, not in Maps:
  // hibernation rebuilds the object and would reset them. A row counts until `until`.
  limGet(k) {
    const r = [...this.sql.exec('SELECT n, until FROM limits WHERE k = ?', k)][0];
    return r && Date.now() < r.until ? { n: r.n, until: r.until } : null;
  }
  limSet(k, n, until) { this.sql.exec('INSERT OR REPLACE INTO limits (k, n, until) VALUES (?, ?, ?)', k, n, until); }
  limDel(k) { this.sql.exec('DELETE FROM limits WHERE k = ?', k); }

  // Uploaded files referenced by `urls`, deleted from R2 only when `ownerId` uploaded them:
  // anyone can put any /f/ link in a message, and deleting it must not erase someone else's file.
  async dropFiles(urls, ownerId) {
    const keys = [...new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('/f/')).map((u) => 'u/' + u.slice(3).replace(/[^\w.\-]/g, '')))];
    // A transient R2 error must not silently keep a "deleted" file online forever: retry, and
    // what still fails is written down as an orphan (admin op 'orphans' sweeps it later).
    const retry = async (fn) => { for (let n = 0; n < 3; n++) { try { return { ok: true, v: await fn() }; } catch {} } return { ok: false }; };
    const mine = [], failed = [];
    for (let i = 0; i < keys.length; i += 50) {
      const part = keys.slice(i, i + 50);
      const heads = await Promise.all(part.map((k) => retry(() => this.env.FILES.head(k))));
      heads.forEach((h, j) => { if (!h.ok) failed.push(part[j]); else if (h.v?.customMetadata?.owner === ownerId) mine.push(part[j]); });
    }
    // The same link can live in several places (two messages, a sticker, an icon): a file goes only
    // when nothing references it any more. Callers remove their own reference first. One pass over
    // the messages for the whole batch; a false match only keeps a file, never loses one.
    const used = this.referencedKeys(mine);
    const live = mine.filter((k) => !used.has(k));
    for (let i = 0; i < live.length; i += 1000) {
      const chunk = live.slice(i, i + 1000);
      if (!(await retry(() => this.env.FILES.delete(chunk))).ok) failed.push(...chunk);
    }
    for (const k of failed) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'orphan:' + k, JSON.stringify({ owner: ownerId, ts: Date.now() }));
    if (failed.length) console.error('dropFiles: R2 failures', failed);
  }
  // Which of these R2 keys ("u/<id>.<ext>") something still points at: a message's attachments or
  // sticker, a bando's icon or media, an account's avatar or banner. Only the structured file fields count: a
  // link typed as text must not keep a deleted file public. One pass over the messages for the
  // whole batch; a false match only keeps a file, never loses one.
  referencedKeys(keys) {
    const used = new Set();
    if (!keys.length) return used;
    const want = new Map(keys.map((k) => ['/f/' + k.slice(2), k]));
    const mark = (u) => { if (want.has(u)) used.add(want.get(u)); };
    for (const row of this.sql.exec("SELECT data FROM messages WHERE data LIKE '%/f/%'")) {
      let m; try { m = JSON.parse(row.data); } catch { continue; }
      for (const a of m.attachments || []) mark(a?.url);
      mark(m.sticker?.url);
    }
    for (const g of Object.values(this.guilds)) { mark(g.icon); for (const x of Object.values(g.media || {}).flat()) mark(x.url); }
    for (const u of Object.values(this.users)) if (!this.deleting?.has(u.id)) { mark(u.avatar); mark(u.banner); }
    return used;
  }
  // Files dropFiles couldn't delete (R2 errors), written down as "orphan:<key>". The owner is
  // re-checked (a key whose head failed back then was never verified, and someone else's file must
  // never go) and so are the references: a file something points at again stays and leaves the
  // list. At most `max` deletions per call (the hourly cron passes ORPHAN_SWEEP_MAX).
  async sweepOrphans(max = Infinity) {
    let removed = 0, kept = 0, left = 0, pending = 0;
    const rows = [...this.sql.exec("SELECT k, v FROM kv WHERE k LIKE 'orphan:%' ORDER BY k")];
    const batch = rows.slice(0, Number.isFinite(max) ? Math.max(0, max) : rows.length);
    pending = rows.length - batch.length;
    const used = this.referencedKeys(batch.map((r) => r.k.slice(7)));
    for (const row of batch) {
      const key = row.k.slice(7);
      let owner = null; try { owner = JSON.parse(row.v).owner; } catch {}
      if (used.has(key)) { this.sql.exec('DELETE FROM kv WHERE k = ?', row.k); kept++; continue; }
      try {
        const h = await this.env.FILES.head(key);
        if (h && owner && h.customMetadata?.owner === owner) { await this.env.FILES.delete(key); removed++; } else kept++;
        this.sql.exec('DELETE FROM kv WHERE k = ?', row.k);
      } catch { left++; }
    }
    return { removed, kept, left, pending };
  }
  // Files of a batch of messages, each checked against its own author.
  async dropMessageFiles(messages) {
    const byAuthor = new Map();
    const add = (owner, url) => { if (owner && url) (byAuthor.get(owner) || byAuthor.set(owner, []).get(owner)).push(url); };
    for (const m of messages) {
      for (const a of m.attachments || []) add(m.authorId, a?.url);
      // A sticker's file belongs to whoever uploaded it to the bando; dropFiles keeps it while the
      // bando's media list (or another message) still points at it.
      if (m.sticker?.url) add(m.sticker.by || m.authorId, m.sticker.url);
    }
    for (const [author, urls] of byAuthor) await this.dropFiles(urls, author);
  }
  // In batches, so a long history is never loaded whole into memory. Each batch's rows go before
  // its R2 await, so the loop always makes progress.
  async deleteChannelMessages(channelId) {
    for (;;) {
      const rows = [...this.sql.exec('SELECT id, data FROM messages WHERE channel = ? LIMIT 500', channelId)];
      if (!rows.length) break;
      for (const r of rows) this.sql.exec('DELETE FROM messages WHERE id = ?', r.id);
      await this.dropMessageFiles(rows.map((r) => JSON.parse(r.data)));
    }
  }
  async deleteGuild(g) {
    // Calls in it end too, before the guild goes (audience() still finds its members).
    for (const ch of g.channels) if (ch.type === 'voice') this.closeVoiceRoom(ch.id, 'O bando foi apagado');
    this.toUsers(g.members, 'guild:delete', { guildId: g.id });
    delete this.guilds[g.id]; this.unstore('guild', g.id);
    this.sql.exec('DELETE FROM kv WHERE k = ?', 'rank:' + g.id);
    this.sql.exec('DELETE FROM kv WHERE k = ?', 'musiccat:' + g.id);
    for (const ch of g.channels) await this.deleteChannelMessages(ch.id);
    const items = Object.values(g.media || {}).flat();
    for (const it of items) await this.dropFiles([it.url], it.by);
    if (g.icon) await this.dropFiles([g.icon], g.ownerId);
  }

  // Signs out every login of userId except `keep` (the PC asking). Returns how many ended.
  endOtherSessions(userId, keep) {
    if (!keep) return 0;
    const n = [...this.sql.exec('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND token != ?', userId, keep)][0]?.n || 0;
    this.sql.exec('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, keep);
    for (const s of this.sockets()) if (s.att.userId === userId && s.att.token !== keep) { this.send(s.ws, 'auth:ended', {}); try { s.ws.close(4001, 'signed out'); } catch {} }
    return n;
  }
  // Opt-in (d.rotate): this PC gets a fresh token and every other login, including any socket
  // holding a copy of the old token, ends. endOtherSessions alone keeps a stolen clone signed in.
  rotateSession(ws, userId) {
    const old = this.att(ws).token || '';
    const n = [...this.sql.exec('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND token != ?', userId, old)][0]?.n || 0;
    const t = this.newSession(userId);
    this.sql.exec('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, t);
    this.setAtt(ws, { token: t });
    for (const s of this.sockets()) if (s.att.userId === userId && s.ws !== ws) { this.send(s.ws, 'auth:ended', {}); try { s.ws.close(4001, 'signed out'); } catch {} }
    return { t, n };
  }

  async deleteAccount(u, ws) {
    // Quiesce first: while the cleanup below awaits R2, nothing this user sends may create new
    // messages or guilds (webSocketMessage treats them as signed out). In memory only.
    const deleting = (this.deleting ||= new Set());
    if (deleting.has(u.id)) return;
    deleting.add(u.id);
    try {
      await this.deleteAccountNow(u, ws);
    } finally {
      deleting.delete(u.id);
    }
  }
  async deleteAccountNow(u, ws) {
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', u.id);
    this.gameForgetUser(u.id);
    for (const s of this.sockets()) if (s.att.userId === u.id && s.ws !== ws) { this.send(s.ws, 'auth:ended', {}); try { s.ws.close(4001, 'deleted'); } catch {} }
    const related = this.relatedIds(u.id);
    for (const g of Object.values(this.guilds)) {
      if (!g.members.includes(u.id)) continue;
      if (g.ownerId === u.id) {
        const rest = g.members.filter((m) => m !== u.id);
        if (!rest.length) { await this.deleteGuild(g); continue; }
        const heir = rest.find((m) => g.roles?.[m] === 'admin') || rest.find((m) => g.roles?.[m] === 'mod') || rest[0];
        g.ownerId = heir;
        if (g.roles) delete g.roles[heir];
      }
      this.removeMember(g, u.id);
    }
    // Their sounds, emotes and stickers leave the bandos too (the files go in the sweep below).
    for (const g of Object.values(this.guilds)) {
      if (!g.media) continue;
      let changed = false;
      for (const k of Object.keys(g.media)) {
        const keep = g.media[k].filter((x) => x.by !== u.id);
        if (keep.length !== g.media[k].length) { g.media[k] = keep; changed = true; }
      }
      if (changed) { this.store('guild', g); this.toUsers(g.members, 'guild:update', g); }
    }
    // DMs go whole: with one side gone there is no conversation left.
    for (const dm of Object.values(this.dms)) {
      if (!dm.members.includes(u.id)) continue;
      // Gone before the first await: the other side can't add a message that would be left orphaned.
      delete this.dms[dm.id]; this.unstore('dm', dm.id);
      this.toUsers(dm.members.filter((m) => m !== u.id), 'dm:delete', { dmId: dm.id });
      await this.deleteChannelMessages(dm.id);
    }
    // Their messages in bandos (with their files).
    // In batches (see deleteChannelMessages).
    for (;;) {
      const rows = [...this.sql.exec("SELECT id, data FROM messages WHERE json_extract(data, '$.authorId') = ? LIMIT 500", u.id)];
      if (!rows.length) break;
      for (const r of rows) this.sql.exec('DELETE FROM messages WHERE id = ?', r.id);
      const mine = rows.map((r) => JSON.parse(r.data));
      for (const m of mine) this.toUsers(this.audience(m.channelId), 'msg:delete', { channelId: m.channelId, messageId: m.id });
      await this.dropMessageFiles(mine);
    }
    if (u.avatar || u.banner) await this.dropFiles([u.avatar, u.banner].filter(Boolean), u.id);
    // Every other file they uploaded, attached or not. Icons of bandos that live on (passed to an
    // heir) stay. R2 errors are retried; deletes that still fail become orphans (admin op
    // 'orphans'), and a listing that fails is written down as a pending sweep. Never blocks the deletion.
    const keepIcons = new Set(Object.values(this.guilds).map((g) => g.icon).filter(Boolean).map((x) => 'u/' + x.slice(3)));
    const retry = async (fn) => { for (let n = 0; n < 3; n++) { try { return { ok: true, v: await fn() }; } catch {} } return { ok: false }; };
    const failed = [];
    let cursor, sweepOk = true;
    do {
      const page = await retry(() => this.env.FILES.list({ prefix: 'u/', cursor, include: ['customMetadata'] }));
      if (!page.ok) { sweepOk = false; break; }
      const keys = page.v.objects.filter((o) => o.customMetadata?.owner === u.id && !keepIcons.has(o.key)).map((o) => o.key);
      for (let i = 0; i < keys.length; i += 1000) {
        const chunk = keys.slice(i, i + 1000);
        if (!(await retry(() => this.env.FILES.delete(chunk))).ok) failed.push(...chunk);
      }
      cursor = page.v.truncated ? page.v.cursor : undefined;
    } while (cursor);
    for (const k of failed) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'orphan:' + k, JSON.stringify({ owner: u.id, ts: Date.now() }));
    if (!sweepOk) {
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'sweep:' + u.id, JSON.stringify({ ts: Date.now() }));
      console.error('deleteAccount: R2 list failed, sweep pending', u.id);
    }
    this.sql.exec('DELETE FROM sessions WHERE user_id = ?', u.id);
    this.sql.exec('DELETE FROM kv WHERE k = ?', 'quota:' + u.id);
    this.sql.exec('DELETE FROM reports WHERE user_id = ?', u.id);
    delete this.users[u.id]; this.unstore('user', u.id);
    related.delete(u.id);
    this.toUsers(related, 'user:update', { id: u.id, name: 'Conta excluída', username: '', color: '#5C6370', avatar: null, status: '' });
    this.toUsers(related, 'presence', { userId: u.id, online: false });
    if (ws) { this.disconnect(ws); this.setAtt(ws, { closed: false }); }
  }

  // Owner tools (scripts/admin.js): list accounts, delete accounts (same path as "Excluir minha
  // conta"). Used to clean up test accounts. Own secret ADMIN_KEY, so the release automation's
  // key can't delete accounts; falls back to RELEASE_KEY until ADMIN_KEY is set.
  async admin(req) {
    const key = req.headers.get('x-release-key') || '';
    const adminKey = this.env.ADMIN_KEY || this.env.RELEASE_KEY;
    if (req.method !== 'POST' || !adminKey || !safeEqual(key, adminKey)) return json({ ok: false }, 403);
    const d = await req.json().catch(() => ({}));
    if (d.op === 'users') {
      return json({ ok: true, users: Object.values(this.users).map((u) => ({
        id: u.id, username: u.username, name: u.name, created: u.created,
        bandos: Object.values(this.guilds).filter((g) => g.members.includes(u.id)).length,
        dms: Object.values(this.dms).filter((x) => x.members.includes(u.id)).length,
        online: this.isOnline(u.id),
        // App versions of their open sockets (14/10: a friend on an old app kept every call of 5 in P2P).
        ver: [...new Set(this.sockets().filter((s) => s.att.userId === u.id).map((s) => s.att.ver || '?'))],
      })) });
    }
    // Owner panel (web/public/painel.html): Bando's own numbers + the last Cloudflare usage reading.
    if (d.op === 'stats') {
      const today = Math.floor(Date.now() / 86400000);
      let uploadsToday = 0;
      for (const row of this.sql.exec("SELECT v FROM kv WHERE k LIKE 'quota:%'")) { try { const q = JSON.parse(row.v); if (q.day === today) uploadsToday += q.bytes || 0; } catch {} }
      const count = (sql) => [...this.sql.exec(sql)][0]?.n || 0;
      const usage = JSON.parse([...this.sql.exec("SELECT v FROM kv WHERE k = 'usage:last'")][0]?.v || 'null');
      return json({ ok: true, now: Date.now(), limits: LIMITS, usage, brake: this.brakeCheck(true), reports: [...this.sql.exec('SELECT COUNT(*) AS n FROM reports WHERE ts >= ?', Date.now() - REPORT_TTL)][0]?.n || 0, autoUsage: !!(this.env.CF_API_TOKEN && this.env.CF_ACCOUNT_ID), bando: {
        users: Object.keys(this.users).length,
        online: this.onlineIds().length,
        inCall: this.sockets().filter((x) => x.att.voice).length,
        live: this.sockets().filter((x) => x.att.voice?.screen).length,
        calls: this.callCounts(),
        guilds: Object.keys(this.guilds).length,
        dms: Object.keys(this.dms).length,
        messages: count('SELECT COUNT(*) AS n FROM messages'),
        sessions: count('SELECT COUNT(*) AS n FROM sessions'),
        dbBytes: this.ctx.storage.sql.databaseSize,
        uploadsToday,
      } });
    }
    // Hourly cron (scheduled): expired call reports go even when nobody sends a report or opens the
    // panel; then the Cloudflare reading when there is a token (falls through to usage:refresh).
    if (d.op === 'cron') {
      this.purgeReports(true);
      try {
        const sw = await this.sweepOrphans(ORPHAN_SWEEP_MAX);
        if (sw.removed || sw.kept || sw.left || sw.pending) console.log('cron orphans', JSON.stringify(sw));
      } catch (e) { console.error('cron orphans failed', String(e?.message || e)); }
      if (!this.env.CF_API_TOKEN || !this.env.CF_ACCOUNT_ID) return json({ ok: true, usage: null, brake: this.brakeCheck(true) });
      d.op = 'usage:refresh';
    }
    // A reading pushed from the owner's PC (scripts/painel.js) or the hourly cron.
    if (d.op === 'usage:put' && d.usage?.values) {
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'usage:last', JSON.stringify({ at: new Date(Math.min(Date.parse(d.usage.at) || Date.now(), Date.now())).toISOString(), values: d.usage.values, detail: d.usage.detail || {}, from: String(d.from || 'pc').slice(0, 10), ...this.estSnap() }));
      // reset: true = the owner says this reading is right even if lower than the month's maximum.
      return json({ ok: true, brake: this.brakeCheck(true, d.reset === true) });
    }
    if (d.op === 'usage:refresh') {
      if (!this.env.CF_API_TOKEN || !this.env.CF_ACCOUNT_ID) return json({ ok: false, error: 'sem token' });
      // At most one Cloudflare read a minute (the panel asks on open; the cron every 10 min).
      try {
        const last = JSON.parse([...this.sql.exec("SELECT v FROM kv WHERE k = 'usage:last'")][0]?.v || 'null');
        if (last?.from === 'servidor' && Date.now() - Date.parse(last.at) < 60_000) return json({ ok: true, usage: last, cached: true });
      } catch {}
      try {
        const u = await cloudUsage(this.env.CF_API_TOKEN, this.env.CF_ACCOUNT_ID);
        this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'usage:last', JSON.stringify({ ...u, from: 'servidor', ...this.estSnap() }));
        return json({ ok: true, usage: u, brake: this.brakeCheck(true) });
      } catch (e) {
        // A broken token / GraphQL error used to go unnoticed (the cron drops the answer): log it and
        // still re-decide the brake (the reading ages into 'stale' and the decision must follow).
        console.error('usage:refresh failed', String(e?.message || e).slice(0, 200));
        return json({ ok: false, error: String(e.message || e).slice(0, 200), brake: this.brakeCheck(true) });
      }
    }
    // Usage brake as the server sees it right now (level, %, which source decided).
    if (d.op === 'brake') return json({ ok: true, brake: this.brakeCheck(true) });
    // Owner correction: forget the month's remembered maximum (a wrong estimate), decide from the numbers now.
    if (d.op === 'brake:reset') return json({ ok: true, brake: this.brakeCheck(true, true) });
    // Sets this month's client estimate (GB) by hand: tests, or the owner correcting it.
    if (d.op === 'usage:est') {
      const gb = +d.gb;
      if (!Number.isFinite(gb) || gb < 0 || gb > 100000) return json({ ok: false, error: 'gb' }, 400);
      const month = typeof d.month === 'string' && /^\d{4}-\d{2}$/.test(d.month) ? d.month : monthOf(Date.now());
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'usage:est', JSON.stringify({ month, bytes: Math.round(gb * 1e9) }));
      return json({ ok: true, brake: this.brakeCheck(true, d.reset === true) });
    }
    // Call reports (owner panel). Filters: user (username), trigger, limit (max 200).
    if (d.op === 'reports') {
      this.purgeReports(true);
      const limit = Math.min(200, Math.max(1, +d.limit || 50));
      const uid = d.user ? Object.values(this.users).find((u) => u.username === String(d.user).toLowerCase())?.id || '-' : null;
      const trig = d.trigger ? String(d.trigger).slice(0, 20) : null;
      const rows = [...this.sql.exec('SELECT id, ts, user_id, trig, data FROM reports WHERE ts >= ? AND (? IS NULL OR user_id = ?) AND (? IS NULL OR trig = ?) ORDER BY ts DESC LIMIT ?', Date.now() - REPORT_TTL, uid, uid, trig, trig, limit)];
      const who = (id) => { const u = this.users[id]; return u ? { id, username: u.username, name: u.name } : { id, username: '', name: 'Conta excluída' }; };
      return json({ ok: true, total: [...this.sql.exec('SELECT COUNT(*) AS n FROM reports WHERE ts >= ?', Date.now() - REPORT_TTL)][0]?.n || 0, reports: rows.map((r) => {
        let data = null; try { data = JSON.parse(r.data); } catch {}
        // Names of the friends a report mentions, so the panel can say "parou de chegar do Caio".
        const names = {};
        const name = (id) => { if (typeof id === 'string' && this.users[id]) names[id] = this.users[id].name; };
        name(data?.why?.uid);
        // Shapes come from the app: a malformed report must not take the whole listing down.
        for (const p of Array.isArray(data?.peers) ? data.peers : []) { name(p?.uid); for (const x of Array.isArray(p?.in) ? p.in : []) name(x?.uid); }
        if (data?.heard && typeof data.heard === 'object' && !Array.isArray(data.heard)) for (const k of Object.keys(data.heard).slice(0, 20)) name(k);
        return { id: r.id, ts: r.ts, trigger: r.trig, user: who(r.user_id), names, data };
      }) });
    }
    // Test hook: registers an SFU session owner without calling Cloudflare (test/freio-relatorio.js).
    if (d.op === 'sfu:own') {
      if (typeof d.id !== 'string' || !/^[\w-]{1,100}$/.test(d.id) || !this.users[d.user]) return json({ ok: false });
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'sfu:' + d.id, JSON.stringify({ u: d.user, at: Date.now() }));
      return json({ ok: true });
    }
    // Test hook: moves the given reports back in time (then 'reports' purges what passed 30 days).
    if (d.op === 'reports:backdate') {
      const ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 50).map(String);
      const ms = Math.max(0, Math.min(400 * 86400000, +d.ms || 0));
      for (const id of ids) this.sql.exec('UPDATE reports SET ts = ts - ? WHERE id = ?', ms, id);
      return json({ ok: true });
    }
    if (d.op === 'delete') {
      const ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 200);
      const done = [];
      for (const id of ids) {
        const u = this.users[id];
        if (!u) continue;
        console.log('admin delete', u.id, u.username); // audit trail in Workers logs
        await this.deleteAccount(u, null);
        done.push(u.username);
      }
      return json({ ok: true, deleted: done });
    }
    // Files dropFiles couldn't delete (R2 errors): see sweepOrphans. `max` caps the deletions.
    // Owner tool: hands a bando to another member when its owner's account is lost (scripts/admin.js
    // dono). `guild` matches the bando's name (case-insensitive, exactly one); dry = only show.
    if (d.op === 'guild:owner') {
      const q = String(d.guild || '').trim().toLowerCase();
      const gs = Object.values(this.guilds).filter((g) => g.name.toLowerCase() === q || g.id === d.guild);
      if (gs.length !== 1) return json({ ok: false, error: gs.length ? 'mais de um bando com esse nome' : 'bando não achado', found: gs.map((g) => g.id), names: Object.values(this.guilds).map((g) => g.name) });
      const g = gs[0];
      const u = Object.values(this.users).find((x) => x.username === String(d.user || '').toLowerCase());
      if (!u || !g.members.includes(u.id)) return json({ ok: false, error: 'conta não achada ou fora do bando' });
      const before = { id: g.ownerId, username: this.users[g.ownerId]?.username || null };
      if (!d.dry) {
        g.ownerId = u.id;
        if (g.roles) delete g.roles[u.id];
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
      }
      return json({ ok: true, guild: { id: g.id, name: g.name, members: g.members.length }, before, after: { id: u.id, username: u.username }, dry: !!d.dry });
    }
    if (d.op === 'orphans') {
      const max = Number.isFinite(+d.max) && +d.max > 0 ? Math.min(10000, +d.max) : Infinity;
      return json({ ok: true, ...(await this.sweepOrphans(max)) });
    }
    // Test hook: writes orphan entries ("orphan:<key>") as dropFiles does when R2 fails.
    // Test hook: a bando's minigame record as if those matches were played (test/perfil-tela.mjs).
    if (d.op === 'rank:set' && this.env.TEST_HOOKS) {
      if (!this.guilds[d.guildId] || !d.rank || typeof d.rank !== 'object') return json({ ok: false });
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'rank:' + d.guildId, JSON.stringify(d.rank));
      return json({ ok: true });
    }
    if (d.op === 'orphans:mark' && this.env.TEST_HOOKS) {
      const items = (Array.isArray(d.items) ? d.items : []).slice(0, 1000);
      for (const it of items) if (typeof it?.key === 'string' && /^u\/[\w.\-]+$/.test(it.key)) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'orphan:' + it.key, JSON.stringify({ owner: String(it.owner || ''), ts: Date.now() }));
      return json({ ok: true, n: [...this.sql.exec("SELECT COUNT(*) AS n FROM kv WHERE k LIKE 'orphan:%'")][0]?.n || 0 });
    }
    return json({ ok: false, error: 'op' }, 400);
  }

  // LGPD (access/portability): everything the account wrote, as one JSON file.
  async exportData(req) {
    const user = this.userByToken(req.headers.get('x-token'));
    if (!user) return json({ ok: false, error: 'login' }, 401);
    const { salt, hash, ...profile } = user;
    const name = (id) => this.users[id]?.username || id;
    const where = (channelId) => {
      const a = this.access(user.id, channelId);
      return a?.dm ? 'conversa com @' + name(a.dm.members.find((m) => m !== user.id)) : a?.guild ? `${a.guild.name} #${a.channel.name}` : channelId;
    };
    // Built straight from the cursor, without copying the rows into arrays first.
    const messages = [];
    for (const r of this.sql.exec("SELECT data FROM messages WHERE json_extract(data, '$.authorId') = ? ORDER BY ts", user.id)) {
      const m = JSON.parse(r.data);
      messages.push({ quando: new Date(m.ts).toISOString(), onde: where(m.channelId), texto: m.content, cifrada: m.enc || undefined, anexos: (m.attachments || []).map((a) => ({ nome: a.name, link: new URL(a.url, req.url).href })), editada: m.edited ? new Date(m.edited).toISOString() : undefined });
    }
    const out = {
      geradoEm: new Date().toISOString(),
      perfil: { ...profile, criadaEm: new Date(user.created).toISOString(), avatar: user.avatar ? new URL(user.avatar, req.url).href : null, banner: user.banner ? new URL(user.banner, req.url).href : null, gameSids: undefined },
      bandos: Object.values(this.guilds).filter((g) => g.members.includes(user.id)).map((g) => ({ nome: g.name, papel: g.ownerId === user.id ? 'dono' : g.roles?.[user.id] || 'membro' })),
      conversas: Object.values(this.dms).filter((d) => d.members.includes(user.id)).map((d) => ({ com: '@' + name(d.members.find((m) => m !== user.id)) })),
      loginsAtivos: [...this.sql.exec('SELECT created FROM sessions WHERE user_id = ?', user.id)].map((r) => ({ ultimoUso: new Date(r.created).toISOString() })),
      mensagens: messages,
      // Technical call numbers this account sent (kept 30 days).
      relatoriosDeCall: [...this.sql.exec('SELECT ts, trig, data FROM reports WHERE user_id = ? AND ts >= ? ORDER BY ts', user.id, Date.now() - REPORT_TTL)].map((r) => ({ quando: new Date(r.ts).toISOString(), motivo: r.trig, numeros: (() => { try { return JSON.parse(r.data); } catch { return null; } })() })),
    };
    // No indent: pretty-printing a big history multiplies the memory it takes.
    return new Response(JSON.stringify(out), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="bando-meus-dados-${user.username}.json"`, ...cors },
    });
  }
  getMessage(id) {
    const row = [...this.sql.exec('SELECT data FROM messages WHERE id = ?', id)][0];
    return row ? JSON.parse(row.data) : null;
  }
  putMessage(m) {
    this.sql.exec('INSERT OR REPLACE INTO messages (id, channel, ts, data) VALUES (?, ?, ?, ?)', m.id, m.channelId, m.ts, JSON.stringify(m));
  }

  // ---------- sockets ----------
  sockets() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, att: ws.deserializeAttachment() || {} }));
  }
  att(ws) { return ws.deserializeAttachment() || {}; }
  setAtt(ws, patch) { const a = { ...this.att(ws), ...patch }; ws.serializeAttachment(a); return a; }
  send(ws, t, d) { try { ws.send(JSON.stringify({ t, d })); } catch {} }
  onlineIds() { return [...new Set(this.sockets().map((s) => s.att.userId).filter(Boolean))]; }
  isOnline(userId) { return this.sockets().some((s) => s.att.userId === userId); }
  // Invisible mode (privacy.js): what viewerId may know of userId's presence. isOnline stays the
  // truth for delivery (an invisible user still gets messages, rings and summons).
  seenOnline(userId, viewerId) { return shownOnline(this.isOnline(userId), this.users[userId], viewerId); }
  // A presence event about userId, only to the viewers allowed to see it (never "offline" to the
  // others either, so an invisible user's connects and disconnects reach nobody).
  presenceTo(viewerIds, userId, online) {
    const u = this.users[userId];
    if (u) this.toUsers(presenceTargets(viewerIds, u), 'presence', { userId, online });
  }
  // The account as its owner sees it: the public profile plus their own private choices.
  selfUser(u) { return u && { ...this.publicUser(u), invisible: !!u.invisible }; }
  toUsers(userIds, t, d, except) {
    const set = new Set(userIds);
    for (const s of this.sockets()) if (set.has(s.att.userId) && s.ws !== except) this.send(s.ws, t, d);
  }
  toAll(t, d) { for (const s of this.sockets()) if (s.att.userId) this.send(s.ws, t, d); }
  toSid(sid, t, d) { const s = this.sockets().find((x) => x.att.sid === sid); if (s) this.send(s.ws, t, d); }

  // Roles: owner 3 > admin 2 > mod 1 > member 0. Acting on someone needs a strictly higher rank.
  rank(g, userId) {
    if (!g) return -1;
    if (g.ownerId === userId) return 3;
    return { admin: 2, mod: 1 }[g.roles?.[userId]] || (g.members.includes(userId) ? 0 : -1);
  }
  canAct(g, me, targetId, need) {
    const r = this.rank(g, me.id);
    return r >= need && targetId !== me.id && r > this.rank(g, targetId);
  }
  // Drop a user's sockets out of any voice room of this guild (kick/ban), telling their app why.
  kickFromVoice(g, userId, reason) {
    for (const s of this.sockets()) {
      if (s.att.userId !== userId || !s.att.voice) continue;
      const roomId = s.att.voice.roomId;
      if (!g.channels.some((c) => c.id === roomId)) continue;
      this.setAtt(s.ws, { voice: null });
      this.leftVoice(s.att.sid, roomId, 'drop', 'kick', userId);
      this.send(s.ws, 'voice:kicked', { roomId, reason });
    }
  }
  // A deleted voice room: everyone in it is out and its music goes, or the "deleted" call would
  // keep working (rtc:signal only checks that both sockets share a roomId).
  closeVoiceRoom(roomId, reason) {
    let had = false;
    for (const s of this.sockets()) {
      if (s.att.voice?.roomId !== roomId) continue;
      had = true;
      this.setAtt(s.ws, { voice: null });
      this.send(s.ws, 'voice:kicked', { roomId, reason });
    }
    if (had) this.broadcastVoice(roomId); // members' sidebars drop the participants
    this.sql.exec('DELETE FROM kv WHERE k = ?', 'music:' + roomId);
    this.sql.exec('DELETE FROM kv WHERE k = ?', 'watch:' + roomId);
    this.withGame(roomId, () => { const t = this.gameGet(roomId); if (t?.phase === 'playing') this.gameFinish(roomId, t, { how: 'sala apagada' }); this.gameSet(roomId, null); });
  }

  // ---------- "Assistir junto" (plan .specs/planos/youtube-junto.md) ----------
  // A YouTube video everyone in a voice room watches in sync, separate from the Rádio. Like the Rádio,
  // each client plays the official embed itself against the server clock; nothing is re-streamed.
  // Only the people IN the room get the state (never the whole bando). Same lock as the Rádio
  // (withMusic): the watch pauses/resumes the room's Rádio and both states change one at a time.
  watchGet(roomId) {
    const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'watch:' + roomId)][0];
    const st = row ? JSON.parse(row.v) : { queue: [], current: null, radioPause: null };
    // After a hibernation the room may be empty: what's left there is stale.
    if (row && !this.voiceList(roomId).length) { this.sql.exec('DELETE FROM kv WHERE k = ?', 'watch:' + roomId); return { queue: [], current: null, radioPause: null }; }
    return st;
  }
  watchSet(roomId, st) {
    if (!st.current && !st.queue.length) this.sql.exec('DELETE FROM kv WHERE k = ?', 'watch:' + roomId);
    else this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'watch:' + roomId, JSON.stringify(st));
    const out = { roomId, state: { queue: st.queue, current: st.current }, now: Date.now() };
    for (const p of this.voiceList(roomId)) this.toSid(p.socketId, 'watch:update', out);
  }
  // Next video, or none: then the Rádio comes back if the watch paused it and nobody touched it since.
  watchNext(roomId, st) {
    const next = st.queue.shift();
    st.current = next ? { ...next, startedAt: Date.now() + 1500 - (next.start || 0) * 1000, pausedAt: null, duration: null } : null;
    if (!st.current && st.radioPause) {
      const m = this.musicGet(roomId);
      if (m.current && m.current.key === st.radioPause.key && m.current.pausedAt === st.radioPause.pausedAt) {
        m.current.startedAt = Date.now() - m.current.pausedAt; m.current.pausedAt = null;
        this.musicSet(roomId, m);
      }
      st.radioPause = null;
    }
    this.watchSet(roomId, st);
    // Songs queued while the video played (nothing was playing before): the Rádio starts now.
    if (!st.current) {
      const m = this.musicGet(roomId);
      if (!m.current && m.queue.length) return this.musicNext(roomId, m);
    }
  }
  // Who may pause/seek/skip/end the current video: who put it on, a moderator and up of the bando,
  // or anyone in the room once that person left it.
  watchControl(me, roomId, cur) {
    if (!cur) return false;
    if (cur.byUserId === me.id) return true;
    const g = this.access(me.id, roomId)?.guild;
    if (g && this.rank(g, me.id) >= 1) return true;
    return !this.voiceList(roomId).some((p) => p.userId === cur.byUserId);
  }

  // ---------- music ("Rádio do bando") ----------
  // One shared queue per voice room. Every client plays the official YouTube embed itself, in sync
  // with startedAt (server clock); nothing is re-streamed.
  musicGet(roomId) {
    const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'music:' + roomId)][0];
    return row ? JSON.parse(row.v) : { queue: [], current: null };
  }
  musicSet(roomId, st) {
    if (!st.current && !st.queue.length) this.sql.exec('DELETE FROM kv WHERE k = ?', 'music:' + roomId);
    else this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'music:' + roomId, JSON.stringify(st));
    this.toUsers(this.audience(roomId), 'music:update', { roomId, state: st, now: Date.now() });
  }
  // Songs from Spotify enter the queue by name; the YouTube video is found when it's their turn
  // (one search per song, not 100 at once). Unfindable ones are skipped.
  // Repeat the whole queue (loop 'all'): the song leaving goes back to the end with a fresh key, so a
  // one-song queue still reloads on every client (they reload on a key change). An unplayable song
  // (error) is not recycled, or a queue of broken songs would spin forever. No queue-size check: the
  // song pushed here is matched by the one shifted right below, so a full queue stays full.
  async musicNext(roomId, st, { failed = false } = {}) {
    if (st.loop === 'all' && st.current && !failed) {
      const { startedAt, pausedAt, ...song } = st.current;
      st.queue.push({ ...song, key: newId() });
    }
    let next;
    while ((next = st.queue.shift())) {
      if (next.id) break;
      next.id = await youtubeFor(next).catch(() => null);
      if (next.id) break;
    }
    st.current = next ? { ...next, startedAt: Date.now() + 1500, pausedAt: null } : null;
    this.musicSet(roomId, st);
    if (next) try { this.musicCatalogAdd(roomId, next); } catch {}
  }
  // Bando's catalog (plan radio-catalogo.md): most played + recent history, one kv row per bando
  // (1 row written per song started). The same song within 10 min doesn't count again (loop).
  musicCatalogGet(guildId) {
    const row = [...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'musiccat:' + guildId)][0];
    return row ? JSON.parse(row.v) : { songs: {}, recent: [] };
  }
  musicCatalogAdd(roomId, song) {
    const g = Object.values(this.guilds).find((x) => x.channels.some((c) => c.id === roomId));
    if (!g) return;
    const sk = song.id || ('q:' + `${song.title}|${song.author || ''}`.toLowerCase().slice(0, 140));
    const cat = this.musicCatalogGet(g.id);
    const now = Date.now();
    const s = cat.songs[sk];
    if (s && now - s.last < 10 * 60 * 1000) return;
    cat.songs[sk] = { id: song.id || null, title: song.title, author: song.author || '', src: song.src || null, plays: (s?.plays || 0) + 1, last: now, by: song.by || '' };
    cat.recent.unshift({ sk, at: now, by: song.by || '' });
    cat.recent = cat.recent.slice(0, MUSIC_RECENT);
    const keys = Object.keys(cat.songs);
    if (keys.length > MUSIC_CATALOG) {
      const keep = new Set(cat.recent.map((r) => r.sk));
      keys.filter((k) => !keep.has(k))
        .sort((a, b) => cat.songs[a].plays - cat.songs[b].plays || cat.songs[a].last - cat.songs[b].last)
        .slice(0, keys.length - MUSIC_CATALOG)
        .forEach((k) => delete cat.songs[k]);
    }
    this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'musiccat:' + g.id, JSON.stringify(cat));
  }
  // Music events of a room run one at a time: a YouTube lookup in the middle must not let a second
  // "ended"/"skip" read the same state and skip twice.
  withMusic(roomId, fn) {
    const locks = (this.musicLocks ||= new Map());
    const run = (locks.get(roomId) || Promise.resolve()).then(fn, fn);
    const tail = run.catch(() => {});
    locks.set(roomId, tail);
    tail.then(() => { if (locks.get(roomId) === tail) locks.delete(roomId); });
    return run;
  }

  removeMember(g, userId) {
    g.members = g.members.filter((m) => m !== userId);
    if (g.roles) delete g.roles[userId];
    if (g.nicks) delete g.nicks[userId];
    this.store('guild', g);
    this.kickFromVoice(g, userId, null);
    this.toUsers(g.members, 'guild:member', { guildId: g.id, user: this.publicUser(this.users[userId]), joined: false });
    this.toUsers(g.members, 'guild:update', g);
    this.toUsers([userId], 'guild:delete', { guildId: g.id });
  }

  publicUser(u) {
    return u && { id: u.id, name: u.name, username: u.username, color: u.color, avatar: u.avatar || null, status: u.status || '', pub: u.pub || null,
      // Profile card (plan perfil.md): all optional, an account from before it shows the defaults.
      bio: u.bio || '', banner: u.banner || null, theme: u.theme || null, games: (u.games || []).slice(0, 3), created: u.created || null,
      // Supporter badge until this time (plan apoio.md); the screen decides, nothing expires on the server.
      apoioAte: u.apoioAte || null };
  }

  // true / false, or 'need-password': an account from before 0.2.21 still holds a hash of the
  // raw password, so the app sends it once (with `auth`) and the account moves to `auth`.
  async checkSecret(u, d) {
    const auth = isAuth(d.auth) ? d.auth : null;
    if (u.v2) {
      const key = auth || (typeof d.password === 'string' ? await authKeyOf(u.username, d.password) : null);
      return !!key && safeEqual((await hashPassword(key, u.salt)).hash, u.hash);
    }
    if (typeof d.password !== 'string') return 'need-password';
    if (!safeEqual((await hashPassword(d.password, u.salt)).hash, u.hash)) return false;
    Object.assign(u, await hashPassword(auth || (await authKeyOf(u.username, d.password))), { v2: true });
    this.store('user', u);
    return true;
  }
  // checkSecret behind the per-account brake shared by every password proof of a signed-in user
  // (check, change, delete, e2e setup). Reserves the attempt before any await, so parallel
  // requests can't all pass. Returns 'limited' when blocked: callers must test it explicitly.
  async checkSecretLimited(u, d) {
    const k = 'chk:' + u.id, now = Date.now();
    const c = this.limGet(k);
    if (c && c.n >= 8) return 'limited';
    this.limSet(k, (c?.n || 0) + 1, c?.until || now + 60_000);
    const ok = await this.checkSecret(u, d);
    if (ok === true) this.limDel(k);
    return ok;
  }
  access(userId, channelId) {
    const dm = this.dms[channelId];
    if (dm) return dm.members.includes(userId) ? { dm } : null;
    for (const g of Object.values(this.guilds)) {
      const ch = g.channels.find((c) => c.id === channelId);
      if (ch) return g.members.includes(userId) ? { guild: g, channel: ch } : null;
    }
    return null;
  }
  audience(channelId) {
    if (this.dms[channelId]) return this.dms[channelId].members;
    for (const g of Object.values(this.guilds)) if (g.channels.some((c) => c.id === channelId)) return g.members;
    return [];
  }
  // People who share a bando or a DM with userId: the only ones who see their profile and presence.
  relatedIds(userId) {
    const ids = new Set([userId]);
    for (const g of Object.values(this.guilds)) if (g.members.includes(userId)) g.members.forEach((m) => ids.add(m));
    for (const d of Object.values(this.dms)) if (d.members.includes(userId)) d.members.forEach((m) => ids.add(m));
    return ids;
  }
  knownUsers(userId) {
    return [...this.relatedIds(userId)].map((i) => this.publicUser(this.users[i])).filter(Boolean);
  }
  // Owner panel: calls going on now, private (DM) vs bando channel. Counts only, no names or rooms.
  // People are distinct accounts (one person on two devices counts once).
  callCounts() {
    const out = { dm: { rooms: new Set(), people: new Set() }, guild: { rooms: new Set(), people: new Set() } };
    for (const s of this.sockets()) {
      const v = s.att.voice;
      if (!v) continue;
      const k = this.dms[v.roomId] ? out.dm : out.guild;
      k.rooms.add(v.roomId); k.people.add(s.att.userId);
    }
    const n = (k) => ({ rooms: k.rooms.size, people: k.people.size });
    return { dm: n(out.dm), guild: n(out.guild) };
  }
  voiceList(roomId) {
    return this.sockets().filter((s) => s.att.voice?.roomId === roomId).map((s) => ({ socketId: s.att.sid, userId: s.att.userId, ...s.att.voice }));
  }
  // What viewerId may see of a voice room's list. Invisible people are only seen by whoever is in the
  // same room (they must know who is talking) and by themselves; the rest of the bando sees the room
  // without them (before, every guild member saw an invisible friend sitting in a room, and every mute
  // or camera change re-told it). DM calls stay whole: the callee's ring depends on that list.
  voiceFor(viewerId, roomId, list = this.voiceList(roomId)) {
    if (this.dms[roomId] || !list.some((p) => this.users[p.userId]?.invisible)) return list;
    if (list.some((p) => p.userId === viewerId)) return list;
    return list.filter((p) => !this.users[p.userId]?.invisible);
  }
  // Only rooms userId can see: who is in which call is nobody else's business.
  voiceSnapshot(userId) {
    const out = {};
    for (const s of this.sockets()) {
      const v = s.att.voice;
      if (v && (out[v.roomId] || this.access(userId, v.roomId))) (out[v.roomId] ||= []).push({ socketId: s.att.sid, userId: s.att.userId, ...v });
    }
    for (const id of Object.keys(out)) { out[id] = this.voiceFor(userId, id, out[id]); if (!out[id].length) delete out[id]; }
    return out;
  }
  broadcastVoice(roomId) {
    const list = this.voiceList(roomId);
    for (const uid of this.audience(roomId)) this.toUsers([uid], 'voice:update', { roomId, participants: this.voiceFor(uid, roomId, list) });
  }

  // ---------- HTTP entry ----------
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/upload') return this.upload(req);
    if (url.pathname === '/api/turn') return this.turn(req);
    if (url.pathname === '/api/sfu') return this.sfu(req);
    if (url.pathname === '/api/export') return this.exportData(req);
    if (url.pathname === '/api/admin') return this.admin(req);
    if (url.pathname === '/api/release') {
      // Called by scripts/publicar.js right after a release goes up.
      if (req.method !== 'POST' || !this.env.RELEASE_KEY || !safeEqual(req.headers.get('x-release-key') || '', this.env.RELEASE_KEY)) return json({ ok: false }, 403);
      const { version, platform } = await req.json().catch(() => ({}));
      this.toAll('app:release', { version: String(version || '').slice(0, 16), platform: platform === 'mac' ? 'mac' : 'win' });
      return json({ ok: true, notified: this.onlineIds().length });
    }
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    // IP kept only on the live socket (gone when it closes), to cap new accounts per connection.
    pair[1].serializeAttachment({ sid: hex(10), userId: null, voice: null, ip: (req.headers.get('cf-connecting-ip') || '').slice(0, 45) });
    this.send(pair[1], 'hello', { socketId: pair[1].deserializeAttachment().sid });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---------- usage brake (Realtime egress, see brakeOf in usage.js) ----------
  kvJson(k) { try { return JSON.parse([...this.sql.exec('SELECT v FROM kv WHERE k = ?', k)][0]?.v || 'null'); } catch { return null; } }
  // The client estimate at the moment a reading is stored: what clients report after it is added on top.
  estSnap() { const e = this.kvJson('usage:est'); return { estAtReading: e?.bytes || 0, estMonth: e?.month || null }; }
  // Current level, cached 30 s (it is read on every /api/turn, /api/sfu and join). fresh = recompute now.
  // A change of level (a new reading, the estimate crossing a line, the month turning) is told to
  // everyone in a call ('sfu:brake'): capped re-tunes the SFU live, off sends the call back to P2P.
  // brake:level remembers { level, month, maxPct }: the month's highest percentage (see brakeOf).
  // reset (owner only: admin brake:reset, or usage:put / usage:est with reset) forgets it, so a
  // wrong estimate can be undone; the level then follows the current numbers.
  brakeCheck(fresh = false, reset = false) {
    const now = Date.now();
    if (!fresh && !reset && this.brakeMemo && now - this.brakeMemo.at < 30_000) return this.brakeMemo.b;
    const last = this.kvJson('brake:level');
    const b = brakeOf({ reading: this.kvJson('usage:last'), estimate: this.kvJson('usage:est'), prev: reset ? null : last, now, maxGB: LIMITS.realtimeGB.max });
    this.brakeMemo = { at: now, b };
    // Written when something changes, or the month's maximum grew by 0.05 point (0.5 GB): not on
    // every count.
    if (reset || last?.level !== b.level || last?.month !== b.month || !(b.pct < (+last?.maxPct || 0) + 0.05)) {
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'brake:level', JSON.stringify({ level: b.level, month: b.month, maxPct: b.pct, at: now }));
    }
    if (last?.level !== b.level) {
      if (last) console.log('usage brake', last.level, '->', b.level, Math.round(b.pct * 10) / 10 + '%', b.source);
      // Only to sockets in a call: everyone else reads the level on their next join.
      for (const s of this.sockets()) if (s.att.voice) this.send(s.ws, 'sfu:brake', { level: b.level });
    }
    return b;
  }

  // ---------- call reports (owner panel, 30 days) ----------
  // Expired reports go at most once an hour (or on every panel read, force).
  purgeReports(force = false) {
    const now = Date.now();
    if (!force && this.repPurgeAt > now - 3600_000) return;
    this.repPurgeAt = now;
    this.sql.exec('DELETE FROM reports WHERE ts < ?', now - REPORT_TTL);
  }

  // SFU for everyone (SFU_ENABLED=1), or only for the usernames in SFU_TESTERS ("a,b,c"): lets the
  // SFU be debugged against the real Cloudflare app while the friends' calls stay P2P.
  sfuAllowed(user) {
    if (!this.env.SFU_APP_ID || !this.env.SFU_APP_TOKEN || !user) return false;
    if (this.brakeCheck().level === 'off') return false; // usage brake: nobody, testers included
    if (this.env.SFU_ENABLED === '1') return true;
    // "zzsf*" matches every username starting with zzsf (the test accounts).
    const name = String(user.username).toLowerCase();
    return String(this.env.SFU_TESTERS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
      .some((x) => (x.endsWith('*') ? x.length > 2 && name.startsWith(x.slice(0, -1)) : name === x));
  }

  // Relay servers for calls between homes whose routers block direct connections (CGNAT etc).
  async turn(req) {
    const user = this.userByToken(req.headers.get('x-token'));
    if (!user) return json({ ok: false, error: 'login' }, 401);
    const stun = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
    const sfu = this.sfuAllowed(user);
    // Usage brake level ('on' | 'capped' | 'off'; 'off' also made sfu false). The same level voice:join
    // and 'sfu:brake' carry: 'capped' holds every live to 720p30, P2P ones too (a P2P link through the
    // TURN relay is billed in the same 1 TB). Apps before 0.2.26 ignore it.
    const brake = this.brakeCheck();
    const sfuCap = brake.level;
    // Voice straight between friends in SFU calls of 3-8 (plan voz-direta.md). On unless VOZ_DIRETA=0:
    // the way back without a new app version (takes effect on each app's next join / ICE renewal).
    const vozDireta = this.env.VOZ_DIRETA !== '0';
    // At 98%+ no new TURN credentials (see BRAKE.relayOffPct): STUN only, direct links still work.
    if (!this.env.TURN_KEY_ID || !this.env.TURN_KEY_TOKEN || brake.relayOff) return json({ ok: true, iceServers: stun, relay: false, sfu, sfuCap, vozDireta });
    // Credential lifetime: 24 h normally; from 'off' (95%) 2 h, for every app, so that once the 98% cut
    // comes no credential handed out at 'off' relays for more than 2 h. Apps from 0.2.26 read iceTtl,
    // re-ask before it runs out and hand fresh servers to their open links (so a later ICE restart
    // uses them, or uses none after the cut). Apps from 0.2.24/0.2.25 cache 12 h and can't change:
    // at 'off' their relay just stops working 2 h after their last fetch (CGNAT friends may drop),
    // and credentials they got BEFORE 'off' (24 h) are the exposure that the 95% -> 100% margin
    // (50 GB) has to cover. Below 'off' nothing changes, so long relayed calls never expire mid-call.
    const ttl = brake.level === 'off' ? BRAKE.offTurnTtlS : BRAKE.turnTtlS;
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${this.env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.env.TURN_KEY_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl }),
    });
    if (!r.ok) return json({ ok: true, iceServers: stun, relay: false, sfu, sfuCap, vozDireta, error: 'turn ' + r.status });
    const j = await r.json();
    // Drop port-53 URLs: many browsers/ISPs block them and they just slow ICE down.
    const ice = (j.iceServers ? [].concat(j.iceServers) : []).map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }));
    return json({ ok: true, iceServers: [...ice, ...stun], relay: true, iceTtl: ttl, sfu, sfuCap, vozDireta });
  }

  // Thin proxy to Cloudflare Realtime SFU (keeps the app token server-side). Used for lives with
  // 4+ viewers: the sharer uploads once, Cloudflare fans out.
  // Who created an SFU session (kv 'sfu:<id>', written on op 'new'), or null.
  sfuOwner(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) return null;
    try { return JSON.parse([...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'sfu:' + sessionId)][0]?.v || 'null')?.u || null; } catch { return null; }
  }

  async sfu(req) {
    if (req.method !== 'POST') return json({ ok: false }, 405);
    const user = this.userByToken(req.headers.get('x-token'));
    if (!user) return json({ ok: false, error: 'login' }, 401);
    if (!this.sfuAllowed(user)) return json({ ok: false, error: 'sfu off' }, 503);
    const { op, sessionId, body } = await req.json().catch(() => ({}));
    if (sessionId && !/^[\w-]{1,100}$/.test(sessionId)) return json({ ok: false, error: 'bad session' }, 400);
    // A session can only be used by whoever created it (pulling a friend's tracks names their
    // session inside the body, which is fine; the session in the URL must be ours).
    if (op !== 'new' && this.sfuOwner(sessionId) !== user.id) return json({ ok: false, error: 'not your session' }, 403);
    // Pulling someone's tracks: both of us must be in the same voice room right now. Session ids
    // travel in the voice state every guild member gets, so without this anyone in the guild could
    // pull a call's mic/camera/live from outside it, unseen.
    if (op === 'tracks') {
      const remote = (Array.isArray(body?.tracks) ? body.tracks : []).filter((t) => t?.location === 'remote');
      if (remote.length) {
        // The session itself must be advertised (voice state 'sfu.session') by a socket sitting in a
        // room I'm in: the same account on two PCs in two calls doesn't open one call to the other.
        const mine = new Set(this.sockets().filter((s) => s.att.userId === user.id && s.att.voice?.roomId).map((s) => s.att.voice.roomId));
        const live = this.sockets().filter((s) => s.att.voice?.sfu?.session && mine.has(s.att.voice.roomId));
        for (const t of remote) {
          const ok = typeof t.sessionId === 'string' && this.sfuOwner(t.sessionId) && live.some((s) => s.att.voice.sfu.session === t.sessionId);
          if (!ok) return json({ ok: false, error: 'not in this call' }, 403);
        }
      }
    }
    const base = `https://rtc.live.cloudflare.com/v1/apps/${this.env.SFU_APP_ID}`;
    const route = {
      new: ['POST', '/sessions/new'],
      tracks: ['POST', `/sessions/${sessionId}/tracks/new`],
      renegotiate: ['PUT', `/sessions/${sessionId}/renegotiate`],
      close: ['PUT', `/sessions/${sessionId}/tracks/close`],
    }[op];
    if (!route || (op !== 'new' && !sessionId)) return json({ ok: false, error: 'bad op' }, 400);
    const r = await fetch(base + route[1], {
      method: route[0],
      headers: { authorization: `Bearer ${this.env.SFU_APP_TOKEN}`, 'content-type': 'application/json' },
      // sessions/new rejects an empty JSON object; it wants no body at all.
      body: op === 'new' ? undefined : JSON.stringify(body || {}),
    });
    const text = await r.text();
    if (op === 'new' && r.ok) {
      const id = (() => { try { return JSON.parse(text).sessionId; } catch { return null; } })();
      if (typeof id === 'string' && /^[\w-]{1,100}$/.test(id)) {
        const now = Date.now();
        this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'sfu:' + id, JSON.stringify({ u: user.id, at: now }));
        // Sessions are short-lived: forget owners older than a day (at most once an hour).
        if (!(this.sfuPurgeAt > now - 3600000)) {
          this.sfuPurgeAt = now;
          for (const row of [...this.sql.exec("SELECT k, v FROM kv WHERE k LIKE 'sfu:%'")]) { try { if (JSON.parse(row.v).at < now - 86400000) this.sql.exec('DELETE FROM kv WHERE k = ?', row.k); } catch {} }
        }
      }
    }
    return new Response(text, { status: r.status, headers: { 'content-type': 'application/json', ...cors } });
  }

  async upload(req) {
    if (req.method !== 'POST') return json({ ok: false }, 405);
    const user = this.userByToken(req.headers.get('x-token'));
    if (!user) return json({ ok: false, error: 'login' }, 401);
    const size = +req.headers.get('content-length') || 0;
    // No length = unknown size: refuse instead of buffering an unbounded body in the hub's memory.
    if (!size) return json({ ok: false, error: 'Envio sem tamanho' }, 411);
    if (size > MAX_UPLOAD) return json({ ok: false, error: UPLOAD_TOO_BIG }, 413);
    // Daily budget per account, so one person (or a leaked token) can't fill the file storage.
    const day = Math.floor(Date.now() / 86400000);
    const qk = 'quota:' + user.id;
    const q = JSON.parse([...this.sql.exec('SELECT v FROM kv WHERE k = ?', qk)][0]?.v || 'null');
    const used = q?.day === day ? q.bytes : 0;
    if (used + size > DAILY_UPLOAD) return json({ ok: false, error: 'Limite de envios de hoje atingido (500 MB). Amanhã libera.' }, 429);
    // Name first: a malformed x-filename must fail before anything is reserved.
    let rawName;
    try { rawName = decodeURIComponent(req.headers.get('x-filename') || 'arquivo'); } catch { rawName = 'arquivo'; }
    // Reserve the declared size now, before any await: parallel uploads each see the others'
    // reservations instead of all reading the same "used". Given back if the upload fails.
    // The account may be deleted while the body is read or stored: then nothing of it is written back.
    const gone = () => !this.users[user.id] || this.deleting?.has(user.id);
    const addQuota = (delta) => {
      if (gone()) return; // the deleted account's quota row must not come back
      const cur = JSON.parse([...this.sql.exec('SELECT v FROM kv WHERE k = ?', qk)][0]?.v || 'null');
      const bytes = Math.max(0, (cur?.day === day ? cur.bytes : 0) + delta);
      this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', qk, JSON.stringify({ day, bytes }));
    };
    addQuota(size);
    const name = rawName.replace(/[^\w.\- ]/g, '_').slice(0, 80);
    const ext = (name.includes('.') ? name.split('.').pop() : 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin';
    const key = newId() + '.' + ext;
    let body;
    try {
      body = await req.arrayBuffer();
      if (body.byteLength > MAX_UPLOAD || body.byteLength > size) { addQuota(-size); return json({ ok: false, error: UPLOAD_TOO_BIG }, 413); }
      if (gone()) return json({ ok: false, error: 'login' }, 401);
      await this.env.FILES.put('u/' + key, body, { customMetadata: { owner: user.id, name } });
    } catch (e) {
      addQuota(-size);
      throw e;
    }
    // Deleted during the put (its R2 sweep may have run already): the new file goes too.
    if (gone()) { await this.env.FILES.delete('u/' + key).catch(() => {}); return json({ ok: false, error: 'login' }, 401); }
    if (body.byteLength < size) addQuota(body.byteLength - size);
    return json({ ok: true, url: '/f/' + key, name, type: req.headers.get('content-type') || MIME[ext] || '', size: body.byteLength });
  }

  // ---------- WebSocket events ----------
  async webSocketMessage(ws, raw) {
    // The app sends only text frames, far below this (chat, sealed DMs, SDP): anything bigger is
    // dropped before parsing.
    if (typeof raw !== 'string' || raw.length > 512 * 1024) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const { t, d = {}, a } = msg;
    const reply = (data) => a != null && this.send(ws, 'ack', { a, d: data });
    const handler = this.handlers[t];
    if (!handler) return reply({ ok: false, error: 'evento desconhecido' });
    const att = this.att(ws);
    // An account being deleted counts as signed out (see deleteAccount).
    const me = att.userId && !this.deleting?.has(att.userId) ? this.users[att.userId] : null;
    if (!handler.open && !me) return reply({ ok: false, error: 'not authenticated' });
    // Write brake per account (burst 20, refill 4/s): a tight loop must not grow storage and
    // flood broadcasts for everyone on this hub. In memory: a hub under flood doesn't hibernate.
    // Calls (voice:*, rtc:*) are not in the list.
    const cost = WRITE_COST[t];
    if (me && cost) {
      const b = (this.rl ||= new Map()), now = Date.now();
      const s = b.get(me.id) || { tok: 20, at: now };
      s.tok = Math.min(20, s.tok + ((now - s.at) / 1000) * 4); s.at = now;
      b.set(me.id, s);
      if (s.tok < cost) return reply({ ok: false, error: 'Calma, muitas mensagens seguidas' });
      s.tok -= cost;
    }
    try {
      const out = await handler.call(this, { ws, att, me, d });
      reply(out === undefined ? { ok: true } : out);
    } catch (e) {
      console.error(t, e);
      reply({ ok: false, error: 'erro interno' });
    }
  }

  async webSocketClose(ws, code) {
    this.disconnect(ws);
    // Complete the close handshake, or the client sits in CLOSING and never reconnects.
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch {}
  }
  async webSocketError(ws) { this.disconnect(ws); }

  disconnect(ws) {
    const att = this.att(ws);
    if (att.closed) return;
    // activity: a socket signed in again as someone else must not carry the old account's game.
    this.setAtt(ws, { closed: true, voice: null, userId: null, activity: null });
    if (att.voice) this.leftVoice(att.sid, att.voice.roomId, 'drop', 'drop', att.userId);
    if (att.userId && !this.isOnline(att.userId)) this.presenceTo(this.relatedIds(att.userId), att.userId, false);
    if (att.userId && att.activity) this.activitySync(att.userId);
  }

  // What userId's friends see them playing/listening to (plan perfil.md): each PC keeps its own on
  // the socket; the account shows the newest game and the newest song among its open PCs. Nothing
  // while invisible.
  activityOf(userId) {
    if (this.users[userId]?.invisible) return null;
    let game = null, music = null;
    for (const s of this.sockets()) {
      const a = s.att.userId === userId && !s.att.closed ? s.att.activity : null;
      if (a?.game && (!game || a.game.since > game.since)) game = a.game;
      if (a?.music && (!music || a.music.since > music.since)) music = a.music;
    }
    return game || music ? { game, music } : null;
  }
  // Sends the account's activity whenever it changes, including to empty (closed PC, invisible,
  // switch turned off), so nobody is left showing an old game.
  activitySync(userId) {
    const now = this.activityOf(userId);
    const key = JSON.stringify(now), last = (this.actLast ||= new Map());
    if ((last.get(userId) ?? 'null') === key) return;
    if (now) last.set(userId, key); else last.delete(userId);
    this.toUsers(this.relatedIds(userId), 'activity', { userId, game: now?.game || null, music: now?.music || null });
  }
  // profile:update, games:add and guild:nick write and broadcast: 20 a minute per account.
  profileLimit(userId) {
    const k = 'prof:' + userId, c = this.limGet(k);
    if (c && c.n >= 20) return false;
    this.limSet(k, (c?.n || 0) + 1, c?.until || Date.now() + 60_000);
    return true;
  }

  // reason goes to the friends' media links; why tells the game table whether it was on purpose
  // ('leave', 'switch', 'kick': the match is given up) or a fall ('drop': the seat waits 60 s).
  leftVoice(sid, roomId, reason = 'drop', why = reason, userId = null) {
    this.broadcastVoice(roomId);
    this.gameLeft(roomId, sid, why, userId);
    if (!this.voiceList(roomId).length && this.musicGet(roomId).current) this.musicSet(roomId, { queue: [], current: null });
    if (!this.voiceList(roomId).length) this.sql.exec('DELETE FROM kv WHERE k = ?', 'watch:' + roomId);
    for (const p of this.voiceList(roomId)) this.toSid(p.socketId, 'voice:peer-left', { socketId: sid, reason });
  }

  bootstrap(me, ws) {
    return {
      ok: true,
      me: this.selfUser(me),
      // Only to its owner: the wrapped DM key, opened on the PC with the password.
      keyBox: me.keyBox || null,
      guilds: Object.values(this.guilds).filter((g) => g.members.includes(me.id)),
      dms: Object.values(this.dms).filter((d) => d.members.includes(me.id)),
      users: this.knownUsers(me.id),
      online: onlineFor(this.onlineIds(), this.users, me.id, this.relatedIds(me.id)),
      activity: Object.fromEntries([...this.relatedIds(me.id)].map((id) => [id, this.activityOf(id)]).filter((x) => x[1])),
      // "Apoiar o Bando" (plan apoio.md): the owner's Pix key, name and city (shown to whoever pays: not
      // a secret) and whether this account is the app's owner (it marks supporters).
      pix: this.env.PIX_KEY ? { key: String(this.env.PIX_KEY), name: String(this.env.PIX_NAME || ''), city: String(this.env.PIX_CITY || '') } : null,
      appOwner: !!this.env.APP_OWNER && me.username === String(this.env.APP_OWNER).toLowerCase(),
      minVersion: MIN_APP_VERSION,
      voice: this.voiceSnapshot(me.id),
      socketId: this.att(ws).sid,
    };
  }

  login(ws, user, token, version) {
    // Signing a socket in as someone else: the old identity leaves first (call, presence), as on
    // auth:logout, or it would stay in a call it may no longer belong to under the new name.
    const prev = this.att(ws);
    if (prev.userId && prev.userId !== user.id) { this.disconnect(ws); this.setAtt(ws, { closed: false }); }
    const wasOnline = this.isOnline(user.id);
    this.setAtt(ws, { userId: user.id, token, ver: typeof version === 'string' ? version.slice(0, 16) : null });
    if (!wasOnline) this.presenceTo(this.relatedIds(user.id), user.id, true);
    return { ...this.bootstrap(user, ws), token };
  }

  get handlers() {
    const H = (fn, open) => Object.assign(fn, { open });
    return {
      ...gameHandlers(H),
      // ----- accounts -----
      'auth:register': H(async function ({ ws, d }) {
        const username = String(d.username || '').trim().toLowerCase();
        const name = String(d.name || d.username || '').trim().slice(0, 32);
        // Apps from 0.2.21 send `auth` (the password stays on the PC; length checked there).
        const auth = isAuth(d.auth) ? d.auth : null;
        const password = String(d.password || '');
        if (!/^[a-z0-9_.]{3,20}$/.test(username)) return { ok: false, error: 'Usuário: 3 a 20 letras, números, _ ou .' };
        if (!auth && password.length < MIN_PASSWORD) return { ok: false, error: `Senha precisa de ${MIN_PASSWORD}+ caracteres` };
        if (Object.values(this.users).some((u) => u.username === username)) return { ok: false, error: 'Esse usuário já existe' };
        const tag = await ipTag(this.att(ws).ip);
        // Read the attachment after the await: a parallel register on this socket may have counted.
        const att = this.att(ws);
        if ((att.regs || 0) >= 3) return { ok: false, error: 'Muitas contas criadas daqui. Tenta mais tarde.' };
        // Per IP too (per day, in SQLite): reconnecting the socket or the hub sleeping must not reset the cap.
        const day = Math.floor(Date.now() / 86400000);
        const ipN = this.limGet('reg:' + tag)?.n || 0;
        if (att.ip && ipN >= 6) return { ok: false, error: 'Muitas contas criadas daqui hoje. Tenta amanhã.' };
        this.setAtt(ws, { regs: (att.regs || 0) + 1 });
        this.limSet('reg:' + tag, ipN + 1, (day + 1) * 86400000);
        const { salt, hash } = await hashPassword(auth || (await authKeyOf(username, password)));
        // Checked again after the hashing: two registrations of the same name may both have passed above.
        if (Object.values(this.users).some((u) => u.username === username)) return { ok: false, error: 'Esse usuário já existe' };
        const colors = ['#C8F25A', '#5AD7F2', '#F2A65A', '#F25AA8', '#9C8CFF', '#5AF2B4'];
        const u = { id: newId(), username, name: name || username, color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : colors[Math.floor(Math.random() * colors.length)], salt, hash, v2: true, created: Date.now() };
        // When this account accepted the privacy policy (apps from 0.2.20 on ask before creating it).
        if (d.terms === true) u.termsAt = Date.now();
        this.users[u.id] = u; this.store('user', u);
        this.setAtt(ws, { pwAt: Date.now() });
        return this.login(ws, u, this.newSession(u.id), d.v);
      }, true),

      'auth:login': H(async function ({ ws, att, d }) {
        const username = String(d.username || '').trim().toLowerCase();
        // Bounded name before any limiter key is built: each fresh name would be a new SQLite row.
        // Length only (register allows 3-20), so no older account is locked out by a format rule.
        if (!username || username.length > 32) return { ok: false, error: 'Usuário ou senha errados' };
        const tag = await ipTag(att.ip);
        // Brute-force brake: 5 attempts a minute per IP+username, 20 per IP. Keyed by source too,
        // so guessing from elsewhere can't lock the owner out of their own account.
        const now = Date.now();
        // Expired counters go at most once a minute (in memory; after hibernation it just runs again),
        // not only on a successful login, or failed attempts would leave rows forever.
        if (!this._limPurgeAt || now - this._limPurgeAt > 60_000) { this._limPurgeAt = now; this.sql.exec('DELETE FROM limits WHERE until < ?', now); }
        const bump = (k, max) => { // reserves the attempt synchronously, before any await
          const c = this.limGet(k);
          if (c && c.n >= max) return false;
          this.limSet(k, (c?.n || 0) + 1, c?.until || now + 60_000);
          return true;
        };
        const kUser = 'fail:' + tag + '|' + username;
        if (!bump('ip:' + tag, 20) || !bump(kUser, 5)) return { ok: false, error: 'Muitas tentativas. Espera 1 minuto.' };
        const u = Object.values(this.users).find((x) => x.username === username);
        if (!u || this.deleting?.has(u.id)) return { ok: false, error: 'Usuário ou senha errados' };
        const ok = await this.checkSecret(u, d);
        if (ok === 'need-password') return { ok: false, needPassword: true };
        if (!ok) return { ok: false, error: 'Usuário ou senha errados' };
        this.limDel(kUser);
        this.setAtt(ws, { pwAt: Date.now() });
        return this.login(ws, u, this.newSession(u.id), d.v);
      }, true),

      'auth:token': H(function ({ ws, d }) {
        const u = this.userByToken(d.token);
        if (!u) return { ok: false, error: 'sessao expirada' };
        return this.login(ws, u, d.token, d.v);
      }, true),

      'auth:logout': H(function ({ ws, d }) {
        const token = String(d.token || '');
        this.sql.exec('DELETE FROM sessions WHERE token = ?', token);
        // A copy of this token on another socket (a stolen clone) ends with it.
        if (token) for (const s of this.sockets()) if (s.ws !== ws && s.att.token === token) { this.send(s.ws, 'auth:ended', {}); try { s.ws.close(4001, 'signed out'); } catch {} }
        this.disconnect(ws);
        this.setAtt(ws, { closed: false });
      }, true),

      // Confirms the password of the signed-in account (before the app wraps a new key with it,
      // so a typo can't lock the conversations away). Moves an old account to `auth` on the way.
      'auth:check': H(async function ({ ws, me, d }) {
        const ok = await this.checkSecretLimited(me, d);
        if (ok === 'limited') return { ok: false, error: 'Muitas tentativas. Espera 1 minuto.' };
        if (ok === 'need-password') return { ok: false, needPassword: true };
        if (ok !== true) return { ok: false, error: 'Senha errada' };
        this.setAtt(ws, { pwAt: Date.now() });
      }),

      'auth:password': H(async function ({ ws, att, me, d }) {
        // App 0.2.21+: currentAuth/nextAuth (+ the conversation key wrapped again under the new
        // password). Older apps: current/next in the clear.
        // One change at a time per account: two interleaved across the hashing awaits could store
        // one request's hash next to the other's key box, locking the DM key away for good.
        const busy = (this.pwBusy ||= new Set());
        if (busy.has(me.id)) return { ok: false, error: 'Troca de senha em andamento' };
        busy.add(me.id);
        let rotated = null;
        try {
          const cur = isAuth(d.currentAuth) ? { auth: d.currentAuth } : { password: String(d.current || '') };
          const okCur = await this.checkSecretLimited(me, cur);
          if (okCur === 'limited') return { ok: false, error: 'Muitas tentativas. Espera 1 minuto.' };
          if (okCur === 'need-password') return { ok: false, needPassword: true };
          if (okCur !== true) return { ok: false, error: 'Senha atual errada' };
          let next, newBox = null;
          if (isAuth(d.nextAuth)) {
            if (me.keyBox) {
              const box = cleanBox(d.box);
              if (!box || box.pub !== me.pub) return { ok: false, error: 'Não deu pra proteger suas conversas com a senha nova' };
              newBox = box;
            }
            next = d.nextAuth;
          } else {
            if (String(d.next || '').length < MIN_PASSWORD) return { ok: false, error: `Senha nova precisa de ${MIN_PASSWORD}+ caracteres` };
            // The conversation key is wrapped under the old password; only a new app can re-wrap it.
            if (me.keyBox) return { ok: false, error: 'Atualize o Bando pra trocar a senha (suas conversas protegidas dependem dela)' };
            next = await authKeyOf(me.username, String(d.next));
          }
          const h = await hashPassword(next);
          // Hash and box change together, with no await in between.
          Object.assign(me, h, { v2: true });
          if (newBox) me.keyBox = newBox;
          this.store('user', me);
          // New password = every other PC signs in again (someone who knew the old one is out).
          // With d.rotate this PC also gets a new token, so a copy of the old one is out too.
          // Synchronous, no await: hash, box and sessions change together.
          if (d.rotate) rotated = this.rotateSession(ws, me.id).t;
          else this.endOtherSessions(me.id, att.token);
        } finally {
          busy.delete(me.id);
        }
        if (rotated) return { ok: true, token: rotated };
      }),

      'auth:logout-others': H(function ({ ws, att, me, d }) {
        if (d.rotate) { const r = this.rotateSession(ws, me.id); return { ok: true, n: r.n, token: r.t }; }
        return { ok: true, n: this.endOtherSessions(me.id, att.token) };
      }),

      // LGPD: the account and everything personal in it goes. Owned bandos pass to the next in
      // line (admin, then mod, then oldest member) instead of vanishing for the friends.
      'auth:delete': H(async function ({ ws, me, d }) {
        const ok = await this.checkSecretLimited(me, d);
        if (ok === 'limited') return { ok: false, error: 'Muitas tentativas. Espera 1 minuto.' };
        if (ok === 'need-password') return { ok: false, needPassword: true };
        if (ok !== true) return { ok: false, error: 'Senha errada' };
        await this.deleteAccount(me, ws);
      }),

      // The account's DM key: public half for everyone, private half wrapped by the password.
      // Set once; replacing it would make every protected conversation unreadable.
      'e2e:setup': H(async function ({ ws, me, d }) {
        if (me.pub) return { ok: false, error: 'Já ativada', box: me.keyBox };
        const att = this.att(ws);
        const proven = (att.pwAt && Date.now() - att.pwAt < 10 * 60_000) || (isAuth(d.auth) && (await this.checkSecretLimited(me, { auth: d.auth })) === true);
        if (!proven) return { ok: false, error: 'Digite sua senha de novo pra ativar' };
        if (me.pub) return { ok: false, error: 'Já ativada', box: me.keyBox };
        const box = cleanBox(d.box);
        if (!box || box.pub !== d.pub) return { ok: false, error: 'Chave inválida' };
        me.pub = box.pub; me.keyBox = box;
        this.store('user', me);
        this.toUsers(this.relatedIds(me.id), 'user:update', this.publicUser(me));
        return { ok: true, me: this.selfUser(me) };
      }),

      'profile:update': H(async function ({ me, d }) {
        // Every save is a write broadcast to everyone related: 20 a minute at most (plan perfil.md).
        if (!this.profileLimit(me.id)) return { ok: false, error: 'Salvou demais. Espera um minuto.' };
        // A photo or banner must be a file this account uploaded: someone else's would stay pinned
        // (the sweep keeps every referenced file) and vanish when its owner deletes it.
        for (const f of ['avatar', 'banner']) {
          if (!isFileUrl(d[f]) || d[f] === me[f]) continue;
          const h = await this.env.FILES.head('u/' + d[f].slice(3)).catch(() => null);
          if (h?.customMetadata?.owner !== me.id) return { ok: false, error: 'Arquivo inválido' };
        }
        const old = [];
        if (typeof d.name === 'string' && d.name.trim()) me.name = d.name.trim().slice(0, 32);
        if (/^#[0-9a-f]{6}$/i.test(d.color || '')) me.color = d.color;
        for (const f of ['avatar', 'banner']) if ((d[f] === null || isFileUrl(d[f])) && d[f] !== me[f]) { if (me[f]) old.push(me[f]); me[f] = d[f]; }
        if (typeof d.status === 'string') me.status = d.status.slice(0, 80);
        if (typeof d.bio === 'string') me.bio = d.bio.trim().slice(0, 190);
        if (d.theme === null) delete me.theme;
        else if (Array.isArray(d.theme) && d.theme.length === 2 && d.theme.every((c) => /^#[0-9a-f]{6}$/i.test(c))) me.theme = d.theme.map((c) => c.toLowerCase());
        this.store('user', me);
        this.toUsers(this.relatedIds(me.id), 'user:update', this.publicUser(me));
        // The old file goes only now: before the account is saved, referencedKeys still sees it.
        if (old.length) await this.dropFiles(old, me.id);
        return { ok: true, me: this.selfUser(me) };
      }),

      // One finished play session (plan perfil.md): the server adds it up, so two PCs of the same
      // account add instead of overwriting each other. `sid` makes a resend after a dropped
      // connection count once. A showcase, not a ranking: minutes aren't verified.
      'games:add': H(function ({ me, d }) {
        const id = typeof d.id === 'string' ? d.id.trim().slice(0, 64) : '';
        const name = typeof d.name === 'string' ? d.name.trim().slice(0, 64) : '';
        if (!id || !name || !Number.isInteger(d.min) || d.min < 1 || d.min > 720 || typeof d.sid !== 'string' || !/^[\w-]{1,40}$/.test(d.sid)) return { ok: false, error: 'Partida inválida' };
        const sids = me.gameSids || [];
        if (sids.includes(d.sid)) return { ok: true, dup: true };
        if (!this.profileLimit(me.id)) return { ok: false, error: 'Calma' };
        me.gameSids = [...sids, d.sid].slice(-20);
        const prev = (me.games || []).find((g) => g.id === id);
        const games = (me.games || []).filter((g) => g.id !== id);
        games.push({ id, name, min: (prev?.min || 0) + d.min });
        me.games = games.sort((a, b) => b.min - a.min).slice(0, 20);
        this.store('user', me);
        this.toUsers(this.relatedIds(me.id), 'user:update', this.publicUser(me));
        return { ok: true };
      }),

      // What I'm playing / listening to right now (plan perfil.md). Never stored: it lives on the
      // socket and is lost on a restart until the app sends it again (every 20 s at most).
      'activity:set': H(function ({ ws, me, d }) {
        const act = cleanActivity(d);
        if (!act) return { ok: false, error: 'Atividade inválida' };
        // Per account, in memory: burst 4, one back every 15 s.
        const b = (this.actRl ||= new Map()), now = Date.now();
        const r = b.get(me.id) || { tok: 4, at: now };
        r.tok = Math.min(4, r.tok + (now - r.at) / 15_000); r.at = now; b.set(me.id, r);
        if (r.tok < 1) return { ok: false, error: 'Calma' };
        r.tok -= 1;
        this.setAtt(ws, { activity: act.game || act.music ? act : null });
        this.activitySync(me.id);
        return { ok: true };
      }),

      // Invisible mode (privacy.js): Online / Invisível, kept on the account so every PC agrees and it
      // survives reconnects. Apps before 0.2.26 never send it (the field stays absent = online).
      // Friends see an ordinary go-offline / come-online; nobody is told the person is invisible.
      'presence:set': H(function ({ ws, me, d }) {
        if (typeof d.invisible !== 'boolean') return { ok: false, error: 'Status inválido' };
        const inv = d.invisible;
        if (!!me.invisible === inv) return { ok: true, invisible: inv };
        // Flipping back and forth would ping every friend with online/offline: 10 a minute at most.
        const k = 'inv:' + me.id, c = this.limGet(k);
        if (c && c.n >= 10) return { ok: false, error: 'Trocou de status demais. Espera um minuto.' };
        this.limSet(k, (c?.n || 0) + 1, c?.until || Date.now() + 60_000);
        if (inv) me.invisible = true; else delete me.invisible;
        this.store('user', me);
        if (this.isOnline(me.id)) this.toUsers([...this.relatedIds(me.id)].filter((i) => i !== me.id), 'presence', { userId: me.id, online: !inv });
        // Invisible hides what I'm playing too; coming back shows it again.
        this.activitySync(me.id);
        // The account's other PCs update their own menu and avatar.
        this.toUsers([me.id], 'me:invisible', { invisible: inv }, ws);
        // In a call right now: the rest of the bando sees the room with/without me from here on.
        for (const r of new Set(this.sockets().filter((s) => s.att.userId === me.id && s.att.voice?.roomId).map((s) => s.att.voice.roomId))) this.broadcastVoice(r);
        return { ok: true, invisible: inv };
      }),

      // ----- guilds -----
      'guild:create': H(function ({ me, d }) {
        const name = String(d.name || '').trim().slice(0, 40);
        if (!name) return { ok: false, error: 'Dá um nome pro bando' };
        if (Object.values(this.guilds).filter((x) => x.ownerId === me.id).length >= 20) return { ok: false, error: 'Limite de 20 bandos' };
        const g = {
          id: newId(), name, ownerId: me.id, invite: inviteCode(), members: [me.id], created: Date.now(),
          icon: isFileUrl(d.icon) ? d.icon : null,
          channels: [
            { id: newId(), name: 'geral', type: 'text' },
            { id: newId(), name: 'memes', type: 'text' },
            { id: newId(), name: 'Resenha', type: 'voice' },
            { id: newId(), name: 'Jogando', type: 'voice' },
          ],
        };
        this.guilds[g.id] = g; this.store('guild', g);
        return { ok: true, guild: g };
      }),

      'guild:join': H(function ({ me, d }) {
        const code = String(d.code || '').trim().toUpperCase().replace(/.*\//, '');
        // Guessing codes: 10 wrong ones in 10 minutes and this account waits.
        const jf = this.limGet('join:' + me.id);
        if (jf && jf.n >= 10) return { ok: false, error: 'Muitos códigos errados. Espera uns minutos.' };
        const g = Object.values(this.guilds).find((x) => x.invite === code);
        if (!g) {
          this.limSet('join:' + me.id, (jf?.n || 0) + 1, Date.now() + 10 * 60_000);
          return { ok: false, error: 'Esse código não existe' };
        }
        if (g.bans?.[me.id]) return { ok: false, error: 'Você foi banido desse bando' };
        if (!g.members.includes(me.id)) {
          g.members.push(me.id); this.store('guild', g);
          this.toUsers(g.members, 'guild:member', { guildId: g.id, user: this.publicUser(me), joined: true });
          // Presence and calls are only shared inside bandos: catch both sides up now.
          this.presenceTo(g.members, me.id, true);
          for (const m of g.members) if (m !== me.id && this.seenOnline(m, me.id)) this.toUsers([me.id], 'presence', { userId: m, online: true });
          for (const ch of g.channels) if (ch.type === 'voice') { const p = this.voiceFor(me.id, ch.id); if (p.length) this.toUsers([me.id], 'voice:update', { roomId: ch.id, participants: p }); }
          // Playing/listening too, both ways.
          const mine = this.activityOf(me.id);
          if (mine) this.toUsers(g.members, 'activity', { userId: me.id, ...mine });
          for (const m of g.members) { const a = m !== me.id && this.activityOf(m); if (a) this.toUsers([me.id], 'activity', { userId: m, ...a }); }
        }
        return { ok: true, guild: g, users: g.members.map((m) => this.publicUser(this.users[m])) };
      }),

      'guild:update': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Só dono ou admin' };
        if (typeof d.name === 'string' && d.name.trim()) g.name = d.name.trim().slice(0, 40);
        if (d.icon === null || isFileUrl(d.icon)) g.icon = d.icon;
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
      }),

      // Supporter badge (plan apoio.md): only the app's owner (APP_OWNER) marks it after seeing the Pix;
      // each mark adds 30 days from now or from the current end, whichever is later.
      'apoio:marcar': H(function ({ me, d }) {
        if (!this.env.APP_OWNER || me.username !== String(this.env.APP_OWNER).toLowerCase()) return { ok: false, error: 'Só o dono do Bando' };
        const u = this.users[d.userId];
        if (!u) return { ok: false, error: 'Conta não existe' };
        if (!this.profileLimit(me.id)) return { ok: false, error: 'Calma' };
        u.apoioAte = Math.max(Date.now(), u.apoioAte || 0) + 30 * 86400_000;
        u.apoioN = (u.apoioN || 0) + 1;
        this.store('user', u);
        this.toUsers(this.relatedIds(u.id), 'user:update', this.publicUser(u));
        return { ok: true, apoioAte: u.apoioAte };
      }),
      'apoio:tirar': H(function ({ me, d }) {
        if (!this.env.APP_OWNER || me.username !== String(this.env.APP_OWNER).toLowerCase()) return { ok: false, error: 'Só o dono do Bando' };
        const u = this.users[d.userId];
        if (!u) return { ok: false, error: 'Conta não existe' };
        if (!this.profileLimit(me.id)) return { ok: false, error: 'Calma' };
        delete u.apoioAte;
        this.store('user', u);
        this.toUsers(this.relatedIds(u.id), 'user:update', this.publicUser(u));
        return { ok: true };
      }),

      // Nickname inside one bando (plan perfil.md): your own, or anyone below you if you're an admin.
      // Empty = back to the profile name.
      'guild:nick': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!g?.members.includes(me.id) || !g.members.includes(d.userId)) return { ok: false, error: 'Sem acesso' };
        if (d.userId !== me.id && !this.canAct(g, me, d.userId, 2)) return { ok: false, error: 'Só admin muda o apelido dos outros' };
        if (!this.profileLimit(me.id)) return { ok: false, error: 'Trocou demais. Espera um minuto.' };
        const nick = typeof d.nick === 'string' ? d.nick.trim().slice(0, 32) : '';
        if (nick) (g.nicks ||= {})[d.userId] = nick; else if (g.nicks) delete g.nicks[d.userId];
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        return { ok: true };
      }),

      'guild:invite:reset': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Só dono ou admin' };
        g.invite = inviteCode(); this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        return { ok: true, invite: g.invite };
      }),

      'guild:leave': H(async function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!g || !g.members.includes(me.id)) return { ok: false, error: 'Você não está nesse bando' };
        if (g.ownerId === me.id) {
          await this.deleteGuild(g);
        } else {
          g.members = g.members.filter((m) => m !== me.id);
          if (g.roles) delete g.roles[me.id];
          if (g.nicks) delete g.nicks[me.id];
          this.store('guild', g);
          this.kickFromVoice(g, me.id, null);
          this.toUsers(g.members, 'guild:member', { guildId: g.id, user: this.publicUser(me), joined: false });
          this.toUsers([me.id], 'guild:delete', { guildId: g.id });
        }
      }),

      'guild:kick': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 2)) return { ok: false, error: 'Sem permissão' };
        this.removeMember(g, d.userId);
      }),

      'guild:ban': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 2)) return { ok: false, error: 'Sem permissão' };
        (g.bans ||= {})[d.userId] = { by: me.id, at: Date.now(), name: this.users[d.userId]?.name || '' };
        this.removeMember(g, d.userId);
      }),

      'guild:unban': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Sem permissão' };
        if (g.bans) delete g.bans[d.userId];
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
      }),

      'guild:role': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        const role = d.role === 'admin' || d.role === 'mod' ? d.role : null;
        if (!g?.members.includes(d.userId)) return { ok: false, error: 'Não é membro' };
        // owner manages admins; admins manage mods
        const need = role === 'admin' || g.roles?.[d.userId] === 'admin' ? 3 : 2;
        if (!this.canAct(g, me, d.userId, need)) return { ok: false, error: 'Sem permissão' };
        g.roles ||= {};
        if (role) g.roles[d.userId] = role; else delete g.roles[d.userId];
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
      }),

      'voice:kick': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 1)) return { ok: false, error: 'Sem permissão' };
        this.kickFromVoice(g, d.userId, `${me.name} te tirou da call`);
      }),

      'voice:ban': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 1)) return { ok: false, error: 'Sem permissão' };
        g.voiceBans ||= {};
        if (d.on) { g.voiceBans[d.userId] = { by: me.id, at: Date.now() }; this.kickFromVoice(g, d.userId, `${me.name} te baniu das calls deste bando`); }
        else delete g.voiceBans[d.userId];
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
      }),

      'voice:mute': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 1)) return { ok: false, error: 'Sem permissão' };
        g.voiceMutes ||= {};
        if (d.on) g.voiceMutes[d.userId] = true; else delete g.voiceMutes[d.userId];
        this.store('guild', g);
        for (const s of this.sockets()) {
          const v = s.att.voice;
          if (s.att.userId !== d.userId || !v || !g.channels.some((c) => c.id === v.roomId)) continue;
          this.setAtt(s.ws, { voice: { ...v, serverMuted: !!d.on } });
          this.broadcastVoice(v.roomId);
        }
      }),

      // A moderator moves someone already in one of the bando's voice rooms into another one
      // (plan mover-call.md). The server can't move media: it tells the person's app, which changes
      // rooms itself and confirms. The answer waits for that confirmation (or MOVE_ACK_MS), so whoever
      // moved never sees a false "movido". A newer move of the same person supersedes an older one.
      'voice:move': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (!this.canAct(g, me, d.userId, 1)) return { ok: false, error: 'Sem permissão' };
        const to = g.channels.find((c) => c.id === d.roomId && c.type === 'voice');
        if (!to) return { ok: false, error: 'Sala inválida' };
        if (g.voiceBans?.[d.userId]) return { ok: false, error: 'Essa pessoa está banida das calls deste bando' };
        const s = this.sockets().find((x) => x.att.userId === d.userId && x.att.voice?.roomId && g.channels.some((c) => c.id === x.att.voice.roomId));
        if (!s) return { ok: false, error: 'Essa pessoa não está em nenhuma sala deste bando' };
        if (d.fromRoomId && s.att.voice.roomId !== d.fromRoomId) return { ok: false, error: 'Essa pessoa já mudou de sala' };
        if (s.att.voice.roomId === d.roomId) return { ok: false, error: 'Já está nessa sala' };
        const name = this.users[d.userId]?.name || 'Essa pessoa';
        if (!verAtLeast(s.att.ver, MOVE_MIN_VERSION)) return { ok: false, error: `${name} está numa versão antiga do Bando, pede pra atualizar` };
        const moveId = newId();
        const moves = (this.moves ||= new Map());
        const prev = moves.get(d.userId);
        if (prev) { clearTimeout(prev.timer); prev.resolve({ ok: false, error: 'Outro moderador moveu essa pessoa agora' }); }
        return new Promise((resolve) => {
          const timer = setTimeout(() => {
            if (moves.get(d.userId)?.moveId === moveId) moves.delete(d.userId);
            resolve({ ok: false, error: `${name} não respondeu` });
          }, MOVE_ACK_MS);
          moves.set(d.userId, { moveId, resolve, timer });
          this.send(s.ws, 'voice:moved', { moveId, roomId: d.roomId, guildId: g.id, room: to.name, by: this.publicUser(me) });
        });
      }),
      'voice:moved:ack': H(function ({ me, d }) {
        const m = this.moves?.get(me.id);
        if (!m || m.moveId !== d.moveId) return;
        clearTimeout(m.timer);
        this.moves.delete(me.id);
        m.resolve(d.ok ? { ok: true } : { ok: false, error: typeof d.error === 'string' ? d.error.slice(0, 120) : 'Não deu pra trocar de sala' });
      }),

      'channel:create': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Só dono ou admin cria canal' };
        if (g.channels.length >= 100) return { ok: false, error: 'Limite de 100 canais' };
        const type = d.type === 'voice' ? 'voice' : 'text';
        let name = String(d.name || '').trim().slice(0, 40);
        if (type === 'text') name = name.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}\-_]/gu, '');
        if (!name) return { ok: false, error: 'Nome inválido' };
        const ch = { id: newId(), name, type };
        g.channels.push(ch); this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        return { ok: true, channel: ch };
      }),

      'channel:rename': H(function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Só dono ou admin' };
        const ch = g.channels.find((c) => c.id === d.channelId);
        if (!ch) return { ok: false, error: 'Canal não existe' };
        let name = String(d.name || '').trim().slice(0, 40);
        if (ch.type === 'text') name = name.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}\-_]/gu, '');
        if (!name) return { ok: false, error: 'Nome inválido' };
        ch.name = name;
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        return { ok: true, name };
      }),

      'channel:delete': H(async function ({ me, d }) {
        const g = this.guilds[d.guildId];
        if (this.rank(g, me.id) < 2) return { ok: false, error: 'Só dono ou admin' };
        if (!g.channels.some((c) => c.id === d.channelId)) return { ok: false, error: 'Canal não existe' };
        this.closeVoiceRoom(String(d.channelId), 'A sala foi apagada');
        g.channels = g.channels.filter((c) => c.id !== d.channelId); this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        await this.deleteChannelMessages(String(d.channelId));
      }),

      // ----- DMs -----
      'dm:open': H(function ({ me, d }) {
        if (!this.users[d.userId] || d.userId === me.id || this.deleting?.has(d.userId)) return { ok: false, error: 'Usuário inválido' };
        let dm = Object.values(this.dms).find((x) => x.members.includes(me.id) && x.members.includes(d.userId));
        if (!dm) {
          dm = { id: newId(), members: [me.id, d.userId], created: Date.now() };
          this.dms[dm.id] = dm; this.store('dm', dm);
          this.toUsers([d.userId], 'dm:new', { dm, user: this.publicUser(me) });
          this.presenceTo([d.userId], me.id, true);
          if (this.seenOnline(d.userId, me.id)) this.toUsers([me.id], 'presence', { userId: d.userId, online: true });
        }
        return { ok: true, dm };
      }),

      // ----- messages -----
      'msg:history': H(function ({ me, d }) {
        if (!this.access(me.id, d.channelId)) return { ok: false, error: 'Sem acesso' };
        const before = +d.before || Number.MAX_SAFE_INTEGER;
        const rows = [...this.sql.exec('SELECT data FROM messages WHERE channel = ? AND ts < ? ORDER BY ts DESC LIMIT ?', d.channelId, before, PAGE + 1)];
        const more = rows.length > PAGE;
        return { ok: true, messages: rows.slice(0, PAGE).reverse().map((r) => JSON.parse(r.data)), more };
      }),

      'msg:send': H(function ({ me, d }) {
        if (!this.access(me.id, d.channelId)) return { ok: false, error: 'Sem acesso' };
        const a = this.access(me.id, d.channelId);
        // Protected DM: the text and the files' names live inside `enc`; `content` is only a note
        // for apps that can't read it yet.
        const enc = a.dm ? cleanEnc(d.enc) : null;
        const content = enc ? SEALED_NOTE : String(d.content || '').slice(0, 4000);
        const attachments = (Array.isArray(d.attachments) ? d.attachments : [])
          .filter((x) => x && isFileUrl(x.url))
          .slice(0, 10)
          .map((x) => ({ url: x.url, name: String(x.name || '').slice(0, 80), type: String(x.type || '').slice(0, 100), size: Math.max(0, Math.min(+x.size || 0, 1e9)) }));
        const sticker = d.sticker && a.guild ? (a.guild.media?.sticker || []).find((x) => x.id === d.sticker) : null;
        if (!content.trim() && !attachments.length && !sticker) return { ok: false, error: 'vazio' };
        const m = { id: newId(), channelId: d.channelId, authorId: me.id, content, attachments, ts: Date.now(), reactions: {} };
        if (enc) m.enc = enc;
        if (sticker) m.sticker = { id: sticker.id, url: sticker.url, name: sticker.name, by: sticker.by };
        if (d.replyTo && this.getMessage(d.replyTo)?.channelId === d.channelId) m.replyTo = d.replyTo;
        this.putMessage(m);
        this.toUsers(this.audience(d.channelId), 'msg:new', m);
        return { ok: true, message: m };
      }),

      'msg:get': H(function ({ me, d }) {
        const m = this.getMessage(String(d.messageId || ''));
        if (!m || !this.access(me.id, m.channelId)) return { ok: false };
        return { ok: true, message: m };
      }),

      'msg:edit': H(function ({ me, d }) {
        const m = this.getMessage(String(d.messageId || ''));
        if (!m || m.authorId !== me.id || !this.access(me.id, m.channelId)) return { ok: false, error: 'Não pode' };
        const enc = this.dms[m.channelId] ? cleanEnc(d.enc) : null;
        if (enc) { m.enc = enc; m.content = SEALED_NOTE; } else { delete m.enc; m.content = String(d.content || '').slice(0, 4000); }
        m.edited = Date.now();
        this.putMessage(m);
        this.toUsers(this.audience(m.channelId), 'msg:update', m);
      }),

      'msg:delete': H(async function ({ me, d }) {
        const m = this.getMessage(String(d.messageId || ''));
        if (!m) return { ok: false, error: 'Não existe' };
        const a = this.access(me.id, m.channelId);
        // Only current members: a kicked or banned user can't reach back in to delete.
        if (!a) return { ok: false, error: 'Não pode' };
        if (m.authorId !== me.id && !(a?.guild && this.rank(a.guild, me.id) >= 1 && this.rank(a.guild, me.id) > this.rank(a.guild, m.authorId))) return { ok: false, error: 'Não pode' };
        this.sql.exec('DELETE FROM messages WHERE id = ?', m.id);
        this.toUsers(this.audience(m.channelId), 'msg:delete', { channelId: m.channelId, messageId: m.id });
        await this.dropMessageFiles([m]);
      }),

      'msg:react': H(function ({ me, d }) {
        const m = this.getMessage(String(d.messageId || ''));
        if (!m || !isReaction(d.emoji) || !this.access(me.id, m.channelId)) return { ok: false, error: 'Não pode' };
        if (!(m.reactions || {})[d.emoji] && Object.keys(m.reactions || {}).length >= 20) return { ok: false, error: 'Limite de reações' };
        const set = new Set((m.reactions ||= {})[d.emoji] || []);
        set.has(me.id) ? set.delete(me.id) : set.add(me.id);
        if (set.size) m.reactions[d.emoji] = [...set]; else delete m.reactions[d.emoji];
        this.putMessage(m);
        this.toUsers(this.audience(m.channelId), 'msg:update', m);
      }),

      typing: H(function ({ ws, me, d }) {
        if (!this.access(me.id, d.channelId)) return;
        // Invisible: no "digitando…" (the app doesn't send it either; this covers older apps on
        // the same account).
        if (!typingShown(me)) return;
        this.toUsers(this.audience(d.channelId), 'typing', { channelId: d.channelId, userId: me.id }, ws);
      }),

      // ----- voice -----
      'voice:join': H(function ({ ws, att, me, d }) {
        const a = this.access(me.id, d.roomId);
        if (!a || (a.channel && a.channel.type !== 'voice')) return { ok: false, error: 'Sem acesso' };
        if (a.guild?.voiceBans?.[me.id]) return { ok: false, error: 'Você está banido das calls deste bando' };
        if (att.voice) {
          const old = att.voice.roomId;
          this.setAtt(ws, { voice: null });
          this.leftVoice(att.sid, old, 'drop', old === d.roomId ? 'drop' : 'switch', me.id);
        }
        // Same person can only be in one call once: drop stale sockets of this user (dead
        // connections the server hasn't noticed yet would otherwise show up as a duplicate).
        for (const s of this.sockets()) {
          if (s.ws === ws || s.att.userId !== me.id || !s.att.voice) continue;
          const room = s.att.voice.roomId;
          this.setAtt(s.ws, { voice: null });
          // 'drop' (not 'leave'): friends keep the media link and re-key it to the new socket.
          // For a game table it is a switch when the new PC joins another room.
          this.leftVoice(s.att.sid, room, 'drop', room === d.roomId ? 'drop' : 'switch', me.id);
          this.send(s.ws, 'voice:kicked', { roomId: room, reason: null });
        }
        const existing = this.voiceList(d.roomId);
        const st = d.state || {};
        this.setAtt(ws, { voice: { ver: this.att(ws).ver || null, roomId: d.roomId, muted: !!st.muted, deafened: !!st.deafened, serverMuted: !!a.guild?.voiceMutes?.[me.id], video: null, screen: null, joined: Date.now() } });
        this.broadcastVoice(d.roomId);
        this.gameJoined(d.roomId, me.id, att.sid);
        for (const e of existing) this.toSid(e.socketId, 'voice:peer-joined', { socketId: att.sid, userId: me.id });
        if (a.dm && existing.length === 0) {
          const other = a.dm.members.find((m) => m !== me.id);
          this.toUsers([other], 'call:ring', { roomId: d.roomId, from: this.publicUser(me) });
        }
        return { ok: true, peers: existing, sfuBrake: this.brakeCheck().level };
      }),

      'voice:leave': H(function ({ ws, att }) {
        if (!att.voice) return;
        this.setAtt(ws, { voice: null });
        this.leftVoice(att.sid, att.voice.roomId, 'leave', 'leave', att.userId);
      }),

      'voice:state': H(function ({ ws, att, d }) {
        if (!att.voice) return;
        const v = { ...att.voice };
        for (const k of ['muted', 'deafened']) if (k in d) v[k] = !!d[k];
        for (const k of ['video', 'screen', 'watch']) if (k in d) v[k] = typeof d[k] === 'string' ? d[k].slice(0, 100) : null;
        if ('via' in d) v.via = d.via === 'sfu' ? 'sfu' : d.via === 'p2p' ? 'p2p' : null;
        if ('sfu' in d) {
          const x = d.sfu;
          // Only a session this account created is relayed: advertising someone else's would make the
          // room pull that person's mic as if it were ours. '' = publishing nothing (allowed).
          const sess = x && typeof x.session === 'string' ? x.session.slice(0, 100) : null;
          const mine = sess === '' || (sess && this.sfuOwner(sess) === att.userId);
          // Still in use: keep its owner record past the 24 h cleanup (a long call would otherwise lose
          // it, and with it the right to be relayed and pulled). At most one write an hour.
          if (mine && sess) {
            try { const o = JSON.parse([...this.sql.exec('SELECT v FROM kv WHERE k = ?', 'sfu:' + sess)][0]?.v || 'null'); if (o && Date.now() - o.at > 3600_000) this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'sfu:' + sess, JSON.stringify({ ...o, at: Date.now() })); } catch {}
          }
          v.sfu = x && typeof x.session === 'string' && typeof x.video === 'string'
            ? { session: mine ? sess : '', video: x.video.slice(0, 100), audio: typeof x.audio === 'string' ? x.audio.slice(0, 100) : null, voz: typeof x.voz === 'string' && x.voz ? x.voz.slice(0, 100) : undefined }
            : null;
        }
        this.setAtt(ws, { voice: v });
        this.broadcastVoice(v.roomId);
      }),

      // Bytes this app received from Cloudflare since its last report (SFU pulls + TURN-relayed links),
      // summed per month for the usage brake (client estimate). Per month only, nobody's own numbers.
      // At most one counted report a minute per account (an account is in one call at a time), and the
      // ceilings of estAdd (usage.js EST): per count (the rest is not taken, 'took', and stays pending
      // in the app), per account per UTC day and server-wide per UTC day (above those it is dropped:
      // 'counted' says what went in). A client can only ADD (never lower) the estimate, and with the
      // ceilings one modified client can't shut the SFU/TURN for everyone in a few hours (brakeOf also
      // only lets the estimate add to a fresh Cloudflare reading the part since it).
      'sfu:usage': H(function ({ att, me, d }) {
        if (!att.voice) return { ok: false };
        const b = Math.floor(+d.b);
        if (!Number.isFinite(b) || b <= 0) return { ok: true, took: 0, counted: 0 };
        const now = Date.now();
        const last = (this.usageAt ||= new Map()).get(me.id) || 0;
        if (now - last < 50_000) return { ok: false, error: 'cedo' };
        this.usageAt.set(me.id, now);
        const month = monthOf(now), day = Math.floor(now / 86400000);
        const cur = this.kvJson('usage:est');
        const sameMonth = cur?.month === month;
        const totalToday = sameMonth && cur.day === day ? +cur.dayBytes || 0 : 0;
        const acct = this.limGet('use:' + me.id); // this account's bytes counted today (UTC)
        const { take, counted } = estAdd({ b, accountToday: acct?.n || 0, totalToday });
        if (counted > 0) {
          this.limSet('use:' + me.id, (acct?.n || 0) + counted, acct?.until || (day + 1) * 86400000);
          this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'usage:est', JSON.stringify({ month, bytes: (sameMonth ? +cur.bytes || 0 : 0) + counted, day, dayBytes: totalToday + counted }));
        }
        const before = this.brakeMemo?.b?.level;
        const after = this.brakeCheck(counted > 0).level;
        return { ok: true, took: take, counted, sfuBrake: after, changed: before !== after };
      }),

      // A call report from the app (see app.js callReport): numbers only, no audio, image or text.
      'call:report': H(function ({ att, me, d }) {
        const trig = REPORT_TRIGGERS.includes(d.trigger) ? d.trigger : null;
        if (!trig || !d.data || typeof d.data !== 'object') return { ok: false, error: 'Relatório inválido' };
        let raw;
        // The IP pass works on the JSON text: a string crafted around escapes could come out as invalid
        // JSON, which would break this account's data export. Only valid JSON is stored.
        try { raw = stripIps(JSON.stringify(d.data)); JSON.parse(raw); } catch { return { ok: false, error: 'Relatório inválido' }; }
        if (raw.length > REPORT_MAX) return { ok: false, error: 'Relatório grande demais' };
        const now = Date.now();
        // Per account: one every 10 s, 20 a day (a stuck loop in an app must not fill the table).
        const last = (this.reportAt ||= new Map()).get(me.id) || 0;
        if (now - last < 10_000) return { ok: false, error: 'Calma, relatório enviado agora há pouco' };
        const day = Math.floor(now / 86400000);
        const c = this.limGet('rep:' + me.id);
        if (c && c.n >= REPORT_DAY) return { ok: false, error: 'Limite de relatórios de hoje atingido' };
        this.limSet('rep:' + me.id, (c?.n || 0) + 1, c?.until || (day + 1) * 86400000);
        this.reportAt.set(me.id, now);
        const id = newId();
        this.sql.exec('INSERT INTO reports (id, ts, user_id, trig, data) VALUES (?, ?, ?, ?, ?)', id, now, me.id, trig, raw);
        this.purgeReports();
        // A friend heard someone's voice badly: that someone's app reports too, right now, so the same
        // minute has both ends (13/10: is it their PC or their Wi-Fi?). Only in the same call, at most
        // once every 3 min per person (their app also keeps its own report budget).
        const uid = trig === 'voice-bad' && typeof d.data.why?.uid === 'string' ? d.data.why.uid : null;
        const roomId = att.voice?.roomId;
        if (uid && uid !== me.id && roomId) {
          const asked = (this.askAt ||= new Map());
          if (now - (asked.get(uid) || 0) >= 180_000) {
            const targets = this.sockets().filter((s) => s.att.userId === uid && s.att.voice?.roomId === roomId);
            if (targets.length) { asked.set(uid, now); for (const s of targets) this.send(s.ws, 'report:ask', { why: 'voice-bad' }); }
          }
        }
        return { ok: true, id };
      }),

      // "Chamar a galera": notify the bando's online members who aren't in this room.
      'voice:summon': H(function ({ ws, att, me }) {
        const roomId = att.voice?.roomId;
        const a = roomId && this.access(me.id, roomId);
        if (!a?.guild) return { ok: false, error: 'Entre numa sala do bando pra chamar a galera' };
        const now = Date.now();
        // Per person, not per socket: several connections must not multiply the pings.
        const last = (this.summons ||= new Map()).get(me.id) || 0;
        if (now - last < 3 * 60_000) return { ok: false, error: 'Você já chamou agora há pouco. Espera uns minutos.' };
        this.summons.set(me.id, now);
        const inside = new Set(this.voiceList(roomId).map((p) => p.userId));
        const targets = a.guild.members.filter((m) => !inside.has(m) && this.isOnline(m));
        this.toUsers(targets, 'voice:summon', { roomId, room: a.channel.name, guildId: a.guild.id, guild: a.guild.name, from: this.publicUser(me) });
        // Invisible friends get the call too (they use the app normally), but the count shown to the
        // caller only has the ones the caller can see online: n must not give them away.
        return { ok: true, n: targets.filter((m) => this.seenOnline(m, me.id)).length };
      }),

      'call:decline': H(function ({ me, d }) {
        if (!this.access(me.id, d.roomId)?.dm) return;
        for (const p of this.voiceList(d.roomId)) this.toSid(p.socketId, 'call:declined', { roomId: d.roomId, userId: me.id });
      }),

      'rtc:signal': H(function ({ att, d }) {
        if (!att.voice) return;
        const target = this.sockets().find((s) => s.att.sid === d.to);
        if (!target || target.att.voice?.roomId !== att.voice.roomId) return;
        // A real SDP with many candidates is ~5-20 KB; never set this under ~32 KB.
        if (JSON.stringify(d.data ?? null).length > 64 * 1024) return;
        this.send(target.ws, 'rtc:signal', { from: att.sid, data: d.data });
      }),

      // ----- bando media: sounds (soundboard), emotes (:name: in text), stickers -----
      'media:add': H(async function ({ me, d }) {
        const g = this.guilds[d.guildId];
        const kind = ['sound', 'emote', 'sticker'].includes(d.kind) ? d.kind : null;
        if (!g?.members.includes(me.id) || !kind) return { ok: false, error: 'Sem acesso' };
        if (!isFileUrl(d.url)) return { ok: false, error: 'Arquivo inválido' };
        let name = String(d.name || '').trim().slice(0, 32);
        if (kind === 'emote') name = name.toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (name.length < 2) return { ok: false, error: kind === 'emote' ? 'Nome: 2+ letras, números ou _' : 'Dá um nome' };
        if (kind === 'sound') {
          const dur = +d.dur;
          if (!Number.isFinite(dur) || dur <= 0) return { ok: false, error: 'Som sem duração. Atualiza o app.' };
          if (dur > SOUND_MAX_SECONDS) return { ok: false, error: 'Som passa de 10 s. Corta um trecho de até 10 s.' };
          const head = await this.env.FILES.head('u/' + d.url.slice(3)).catch(() => null);
          if (!head) return { ok: false, error: 'Arquivo inválido' };
          if (head.size > SOUND_MAX_BYTES) return { ok: false, error: `Som pesado demais (máx. ${SOUND_MAX_BYTES / 1024} KB). Atualiza o app, ele comprime sozinho.` };
          // The bando may be gone or the person out of it after the await.
          if (this.guilds[d.guildId] !== g || !g.members.includes(me.id)) return { ok: false, error: 'Sem acesso' };
        }
        const list = ((g.media ||= {})[kind] ||= []);
        if (list.length >= MEDIA_LIMITS[kind]) return { ok: false, error: `Limite de ${MEDIA_LIMITS[kind]} atingido` };
        if (kind === 'emote' && list.some((x) => x.name === name)) return { ok: false, error: `Já existe :${name}:` };
        const item = { id: newId(), name, url: d.url, by: me.id, at: Date.now() };
        if (kind === 'sound') { item.emoji = String(d.emoji || '🔊').slice(0, 8); item.dur = Math.min(SOUND_MAX_SECONDS, Math.max(0, +d.dur || 0)); }
        list.push(item);
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        return { ok: true, item };
      }),

      'media:remove': H(async function ({ me, d }) {
        const g = this.guilds[d.guildId];
        const list = g?.media?.[d.kind];
        const item = list?.find((x) => x.id === d.id);
        if (!item || !g.members.includes(me.id)) return { ok: false, error: 'Não existe' };
        if (item.by !== me.id && this.rank(g, me.id) < 1) return { ok: false, error: 'Só quem subiu ou um moderador' };
        g.media[d.kind] = list.filter((x) => x.id !== d.id);
        this.store('guild', g);
        this.toUsers(g.members, 'guild:update', g);
        if (!Object.values(g.media).flat().some((x) => x.url === item.url)) await this.dropFiles([item.url], item.by);
      }),

      'sound:play': H(function ({ ws, att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Entre na call pra tocar sons' };
        const g = this.access(me.id, d.roomId)?.guild;
        const snd = g?.media?.sound?.find((x) => x.id === d.soundId);
        if (!snd) return { ok: false, error: 'Som não encontrado' };
        const now = Date.now();
        if (att.lastSound && now - att.lastSound < 1500) return { ok: false, error: 'Calma, um som de cada vez' };
        this.setAtt(ws, { lastSound: now });
        for (const p of this.voiceList(d.roomId)) this.toSid(p.socketId, 'sound:play', { roomId: d.roomId, soundId: snd.id, url: snd.url, name: snd.name, emoji: snd.emoji, by: me.id });
      }),

      'music:get': H(function ({ me, d }) {
        if (!this.access(me.id, d.roomId)) return { ok: false };
        return { ok: true, state: this.musicGet(d.roomId), now: Date.now() };
      }),

      // Catalog of the bando (plan radio-catalogo.md): top songs by plays and the last ones played.
      'music:catalog': H(function ({ me, d }) {
        const g = Object.hasOwn(this.guilds, String(d.guildId)) ? this.guilds[d.guildId] : null;
        if (!g || !g.members.includes(me.id)) return { ok: false };
        const cat = this.musicCatalogGet(g.id);
        const pub = (sk) => { const s = cat.songs[sk]; return s && { sk, id: s.id, title: s.title, author: s.author, src: s.src, plays: s.plays, last: s.last }; };
        const top = Object.keys(cat.songs).sort((a, b) => cat.songs[b].plays - cat.songs[a].plays || cat.songs[b].last - cat.songs[a].last).slice(0, 50).map(pub);
        const recent = cat.recent.map((r) => { const s = pub(r.sk); return s && { ...s, at: r.at, by: r.by }; }).filter(Boolean);
        return { ok: true, top, recent, now: Date.now() };
      }),

      'music:add': H(async function ({ ws, att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Entre na call pra pôr música' };
        // Cheap early answer before any YouTube/Spotify lookup; the check in withMusic stays the real guard.
        if (this.musicGet(d.roomId).queue.length >= MUSIC_QUEUE) return { ok: false, error: `Fila cheia (${MUSIC_QUEUE})` };
        const url = String(d.url || '').trim().slice(0, 500);
        const given = Array.isArray(d.items) ? d.items.slice(0, MUSIC_QUEUE).filter((x) => x && /^[\w-]{11}$/.test(x.id)) : [];
        if (url.length < 2 && !given.length) return { ok: false, error: 'Digite o nome da música ou cole um link' };
        const by = me.name;
        let items, label;
        // A YouTube playlist read by the app itself (see addMusic in the app).
        if (given.length) {
          items = given.map((x) => ({ id: x.id, title: String(x.title || 'Vídeo do YouTube').slice(0, 120), author: String(x.author || '').slice(0, 60) }));
          label = String(d.label || 'Playlist').slice(0, 80);
        }
        let spot = /(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?|spotify:)(track|album|playlist|artist)[/:]([A-Za-z0-9]{10,40})/.exec(url);
        const ytList = /youtube\.com\/playlist\?(?:.*&)?list=([\w-]{10,60})/.exec(url);
        const ytVideo = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/.exec(url);
        if (items) { /* list from the app */ } else if (!spot && /spotify\.link\/|spoti\.fi\//.test(url)) {
          // Short share link: follow it to the real open.spotify.com address.
          // Only Spotify's own short-link hosts (the regex alone also matches "evil.example/spotify.link/"),
          // with a timeout and at most 256 KB read: the landing page carries the address early.
          let u = null;
          try { u = new URL(url.startsWith('http') ? url : 'https://' + url); } catch {}
          if (!u || u.protocol !== 'https:' || !['spotify.link', 'spoti.fi', 'spotify.app.link'].includes(u.hostname.toLowerCase())) return { ok: false, error: 'Não consegui abrir esse link do Spotify' };
          const r = await fetch(u.href, { headers: BROWSER, redirect: 'follow', signal: AbortSignal.timeout(8000) }).catch(() => null);
          let body = r ? r.url + ' ' : '';
          if (r?.body) {
            const rd = r.body.getReader(), dec = new TextDecoder();
            let n = 0;
            try { while (n < 262144) { const { done, value } = await rd.read(); if (done) break; n += value.length; body += dec.decode(value, { stream: true }); } } catch {}
            rd.cancel().catch(() => {});
          }
          spot = /open\.spotify\.com\/(?:intl-[\w-]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{10,40})/.exec(body);
          if (!spot) return { ok: false, error: 'Não consegui abrir esse link do Spotify' };
        }
        if (items) { /* list from the app */ } else if (spot) {
          const res = await spotifyTracks(spot[1], spot[2]).catch(() => null);
          if (!res?.tracks.length) return { ok: false, error: 'Não consegui ler esse link do Spotify (é público?)' };
          items = res.tracks.map((t) => ({ id: null, title: t.title.slice(0, 120), author: t.author.slice(0, 60), seconds: t.seconds, src: 'spotify' }));
          label = spot[1] === 'track' ? items[0].title : `${res.name.slice(0, 80)} (Spotify)`;
        } else if (ytList && !ytVideo) {
          const res = await youtubePlaylist(ytList[1]).catch(() => null);
          // ytList: the app then reads it from its own connection and sends the list (addMusic).
          if (!res?.tracks.length) return { ok: false, error: 'Não consegui ler essa playlist (é pública?)', ytList: ytList[1] };
          items = res.tracks.map((t) => ({ id: t.id, title: t.title.slice(0, 120), author: t.author.slice(0, 60) }));
          label = res.name.slice(0, 80);
        } else {
          let id = ytVideo?.[1];
          let title = 'Vídeo do YouTube', author = '';
          if (!id) {
            // Typed a name ("billie jean"): search like music bots do, prefer songs under 15 min.
            const found = await youtubeSearch(url).catch(() => []);
            const pick = found.find((v) => v.seconds > 30 && v.seconds <= 900) || found[0];
            if (!pick) return { ok: false, error: 'Não achei nada com esse nome' };
            id = pick.id; title = pick.title.slice(0, 120); author = pick.author.slice(0, 60);
          }
          if (title === 'Vídeo do YouTube') try {
            const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: AbortSignal.timeout(8000) });
            if (r.ok) { const j = await r.json(); title = String(j.title || title).slice(0, 120); author = String(j.author_name || '').slice(0, 60); }
            else if (r.status === 401 || r.status === 403) return { ok: false, error: 'Esse vídeo não pode tocar fora do YouTube' };
            else if (r.status === 404 || r.status === 400) return { ok: false, error: 'Vídeo não encontrado' };
          } catch {}
          items = [{ id, title, author }];
          label = title;
        }
        return this.withMusic(d.roomId, async () => {
          // Checked again after the lookups: the room may be gone or this user kicked meanwhile,
          // and a stale add must not bring the room's music back.
          if (!this.access(me.id, d.roomId)) return { ok: false, error: 'Sem acesso' };
          // att is a snapshot from when the message arrived; the lookups can take ~40 s, and a user
          // who left the call meanwhile must not refill an empty room's queue.
          if (this.att(ws).voice?.roomId !== d.roomId) return { ok: false, error: 'Entre na call pra pôr música' };
          const st = this.musicGet(d.roomId);
          const room = MUSIC_QUEUE - st.queue.length;
          if (room <= 0) return { ok: false, error: `Fila cheia (${MUSIC_QUEUE})` };
          const add = items.slice(0, room).map((x) => ({ key: newId(), ...x, by }));
          st.queue.push(...add);
          // A video on (Assistir junto): the song waits in the queue; watchNext starts the Rádio after.
          if (!st.current && !this.watchGet(d.roomId).current) await this.musicNext(d.roomId, st); else this.musicSet(d.roomId, st);
          if (items.length === 1) return { ok: true, title: label, count: 1 };
          const left = items.length - add.length;
          return { ok: true, title: `${label} · ${add.length} músicas${left ? ` (fila cheia: ${left} ficaram de fora)` : ''}`, count: add.length };
        });
      }),

      // ----- "Assistir junto" -----
      'watch:get': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        const st = this.watchGet(d.roomId);
        return { ok: true, state: { queue: st.queue, current: st.current }, now: Date.now() };
      }),
      'watch:add': H(async function ({ ws, att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Entre na call pra assistir junto' };
        const url = String(d.url || '').trim().slice(0, 500);
        const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/.exec(url);
        if (!m) return { ok: false, error: 'Cola um link de vídeo do YouTube' };
        const id = m[1];
        // ?t=90, t=1m30s, start=90: where the video starts.
        const tm = /[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/.exec(url);
        const start = tm ? Math.min(86400, (+tm[1] || 0) * 3600 + (+tm[2] || 0) * 60 + (+tm[3] || 0)) : 0;
        let title = 'Vídeo do YouTube', author = '';
        try {
          const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: AbortSignal.timeout(8000) });
          if (r.ok) { const j = await r.json(); title = String(j.title || title).slice(0, 120); author = String(j.author_name || '').slice(0, 60); }
          else if (r.status === 401 || r.status === 403) return { ok: false, error: 'Esse vídeo não pode tocar fora do YouTube' };
          else if (r.status === 404 || r.status === 400) return { ok: false, error: 'Vídeo não encontrado' };
        } catch {}
        return this.withMusic(d.roomId, () => {
          if (this.att(ws).voice?.roomId !== d.roomId) return { ok: false, error: 'Entre na call pra assistir junto' };
          const st = this.watchGet(d.roomId);
          if (st.queue.length >= WATCH_QUEUE) return { ok: false, error: `Fila cheia (${WATCH_QUEUE})` };
          const was = !!st.current;
          st.queue.push({ key: newId(), id, title, author, start, live: /\/live\//.test(url), src: 'yt', byUserId: me.id, by: me.name });
          if (!st.current) {
            // First video: the room's Rádio pauses (and only comes back if still as the watch left it).
            const mu = this.musicGet(d.roomId);
            if (mu.current && mu.current.pausedAt == null) {
              mu.current.pausedAt = Math.max(0, Date.now() - mu.current.startedAt);
              this.musicSet(d.roomId, mu);
              st.radioPause = { key: mu.current.key, pausedAt: mu.current.pausedAt };
            }
            this.watchNext(d.roomId, st);
          } else this.watchSet(d.roomId, st);
          return { ok: true, title, queued: was ? st.queue.length : 0 };
        });
      }),
      'watch:pause': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.watchGet(d.roomId);
          if (!this.watchControl(me, d.roomId, st.current)) return { ok: false, error: 'Só quem pôs o vídeo ou um moderador' };
          const c = st.current;
          if (d.on && c.pausedAt == null) c.pausedAt = Math.max(0, Date.now() - c.startedAt);
          // A live resumes at "now" (the client goes to the live edge); a video where it stopped.
          if (!d.on && c.pausedAt != null) { c.startedAt = Date.now() - c.pausedAt; c.pausedAt = null; }
          this.watchSet(d.roomId, st);
          return { ok: true };
        });
      }),
      'watch:seek': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.watchGet(d.roomId);
          if (!this.watchControl(me, d.roomId, st.current)) return { ok: false, error: 'Só quem pôs o vídeo ou um moderador' };
          const c = st.current;
          if (c.live) return { ok: false, error: 'Live não dá pra avançar' };
          let at = Math.max(0, +d.at || 0);
          if (c.duration) at = Math.min(at, Math.max(0, c.duration - 1));
          if (c.pausedAt != null) c.pausedAt = at * 1000; else c.startedAt = Date.now() - at * 1000;
          this.watchSet(d.roomId, st);
          return { ok: true };
        });
      }),
      'watch:skip': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, async () => {
          const st = this.watchGet(d.roomId);
          if (!this.watchControl(me, d.roomId, st.current)) return { ok: false, error: 'Só quem pôs o vídeo ou um moderador' };
          await this.watchNext(d.roomId, st);
          return { ok: true };
        });
      }),
      // "Encerrar": ends the current video and drops every queued one the caller could remove itself
      // (a regular user's stop never deletes someone else's queued video; that one plays next).
      'watch:stop': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, async () => {
          const st = this.watchGet(d.roomId);
          if (!this.watchControl(me, d.roomId, st.current)) return { ok: false, error: 'Só quem pôs o vídeo ou um moderador' };
          st.queue = st.queue.filter((x) => !this.watchControl(me, d.roomId, x));
          await this.watchNext(d.roomId, st);
          return { ok: true };
        });
      }),
      'watch:remove': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.watchGet(d.roomId);
          const i = st.queue.findIndex((x) => x.key === d.key);
          if (i < 0) return { ok: false, error: 'Não está mais na fila' };
          if (!this.watchControl(me, d.roomId, st.queue[i])) return { ok: false, error: 'Só quem pôs o vídeo ou um moderador' };
          st.queue.splice(i, 1);
          this.watchSet(d.roomId, st);
          return { ok: true };
        });
      }),
      // The player says the video is over. From someone who controls it, or when the server's own
      // clock agrees (position >= duration - 5 s): anyone else's "ended" would skip it for everyone.
      'watch:ended': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return;
        return this.withMusic(d.roomId, async () => {
          const st = this.watchGet(d.roomId);
          const c = st.current;
          if (!c || c.key !== d.key || c.pausedAt != null) return;
          const pos = (Date.now() - c.startedAt) / 1000;
          if (this.watchControl(me, d.roomId, c) || (c.duration && !c.live && pos >= c.duration - 5)) await this.watchNext(d.roomId, st);
        });
      }),
      // The player says the length and whether it is a live (YouTube knows, not the URL). Taken from
      // someone who controls the video, or once two different people report the same thing (±2 s):
      // a forged short duration would otherwise let anyone end the video for everyone (Codex r9).
      'watch:meta': H(function ({ att, me, d }) {
        if (att.voice?.roomId !== d.roomId) return;
        return this.withMusic(d.roomId, () => {
          const st = this.watchGet(d.roomId);
          const c = st.current;
          if (!c || c.key !== d.key || c.duration != null) return;
          const live = !!d.live, dur = live ? 0 : Math.max(1, Math.min(86400, +d.duration || 0));
          if (!live && !dur) return;
          const votes = (c.metaVotes ||= {});
          votes[me.id] = { live, dur };
          const agree = Object.entries(votes).filter(([, v]) => v.live === live && Math.abs(v.dur - dur) <= 2).length;
          if (!this.watchControl(me, d.roomId, c) && agree < 2) { this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', 'watch:' + d.roomId, JSON.stringify(st)); return; }
          c.live = live;
          c.duration = live ? 0 : dur;
          delete c.metaVotes;
          this.watchSet(d.roomId, st);
        });
      }),

      'music:skip': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => (this.watchGet(d.roomId).current ? { ok: false, error: 'Tem vídeo rolando no Assistir junto: a Rádio volta quando ele acabar' } : this.musicNext(d.roomId, this.musicGet(d.roomId))));
      }),

      'music:ended': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return;
        return this.withMusic(d.roomId, async () => {
          const st = this.musicGet(d.roomId);
          if (st.current?.key !== d.key) return; // first reporter wins
          // Repeat this song (loop 'one'): it starts over under a fresh key so every client reloads it.
          // "Ended" within 5 s of the start is a song that doesn't play (older apps report errors as
          // plain "ended"): it moves on instead of failing in a loop.
          const failed = !!d.error || Date.now() - st.current.startedAt < 5000;
          if (st.loop === 'one' && !failed) {
            st.current = { ...st.current, key: newId(), startedAt: Date.now() + 1500, pausedAt: null };
            return this.musicSet(d.roomId, st);
          }
          await this.musicNext(d.roomId, st, { failed });
        });
      }),

      // Repeat mode of the room's Rádio: 'off', 'all' (the queue goes round) or 'one' (this song again).
      'music:loop': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        if (!['off', 'all', 'one'].includes(d.mode)) return { ok: false };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          if (!st.current && !st.queue.length) return { ok: false, error: 'Põe uma música primeiro' };
          st.loop = d.mode === 'off' ? undefined : d.mode;
          this.musicSet(d.roomId, st);
        });
      }),

      'music:pause': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          if (!st.current) return;
          if (!d.on && this.watchGet(d.roomId).current) return { ok: false, error: 'Tem vídeo rolando no Assistir junto: a Rádio volta quando ele acabar' };
          if (d.on && st.current.pausedAt == null) st.current.pausedAt = Math.max(0, Date.now() - st.current.startedAt);
          if (!d.on && st.current.pausedAt != null) { st.current.startedAt = Date.now() - st.current.pausedAt; st.current.pausedAt = null; }
          this.musicSet(d.roomId, st);
        });
      }),

      'music:remove': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          st.queue = st.queue.filter((x) => x.key !== d.key);
          this.musicSet(d.roomId, st);
        });
      }),

      // Play a queued song right now (it jumps the line; the current one is dropped).
      'music:jump': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, async () => {
          if (this.watchGet(d.roomId).current) return { ok: false, error: 'Tem vídeo rolando no Assistir junto: a Rádio volta quando ele acabar' };
          const st = this.musicGet(d.roomId);
          const i = st.queue.findIndex((x) => x.key === d.key);
          if (i < 0) return { ok: false, error: 'Não está mais na fila' };
          st.queue.unshift(...st.queue.splice(i, 1));
          await this.musicNext(d.roomId, st);
        });
      }),

      'music:move': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          const i = st.queue.findIndex((x) => x.key === d.key);
          const j = i + (d.dir < 0 ? -1 : 1);
          if (i < 0 || j < 0 || j >= st.queue.length) return;
          [st.queue[i], st.queue[j]] = [st.queue[j], st.queue[i]];
          this.musicSet(d.roomId, st);
        });
      }),

      // Empty the queue but keep the current song playing.
      'music:clear': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          st.queue = [];
          this.musicSet(d.roomId, st);
        });
      }),

      'music:shuffle': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => {
          const st = this.musicGet(d.roomId);
          for (let i = st.queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [st.queue[i], st.queue[j]] = [st.queue[j], st.queue[i]]; }
          this.musicSet(d.roomId, st);
        });
      }),

      'music:stop': H(function ({ att, d }) {
        if (att.voice?.roomId !== d.roomId) return { ok: false, error: 'Só quem está na call' };
        return this.withMusic(d.roomId, () => this.musicSet(d.roomId, { queue: [], current: null }));
      }),

      ping: H(function () { return { ok: true, t: Date.now() }; }, true),
    };
  }
}

Object.assign(Hub.prototype, gameMethods);
