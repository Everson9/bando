import { Net } from './net.js';
import { VoiceEngine, SCREEN_PRESETS, parseRtc } from './rtc.js';
import * as e2e from './e2e.js';
import { toWebp, IMAGE_SIZES, encodeSound, peaks, SOUND_MAX } from './media.js';
import { chessHTML, chessTargets, damasHTML, damasTargets, damasMovable } from './games/boards.js';
import * as Damas from './games/damas.js';
import { COURSES as GOLF_COURSES, holePoints } from './games/golf-course.js';
import { sfx } from './games/sfx.js';
import { criarAvisoRecebe } from './recebe-mal.js';
import { pixCode } from './pix.js';
import qrcode from './vendor/qrcode.js';

const DEFAULT_SERVER = 'https://bando.ej061222.workers.dev';
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '😮', '😢'];
const EMOJI = {
  'Carinhas': '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👻 👽 🤖',
  'Gestos': '👍 👎 👊 ✊ 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✌️ 🤞 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💪 🦾 🖕 ✍️ 🫡 🫶 👀 🧠',
  'Corações': '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝',
  'Coisas': '🔥 ✨ ⭐ 🌟 💯 💢 💥 💫 💦 💨 💣 💬 🎉 🎊 🎁 🏆 🥇 ⚽ 🏀 🎮 🕹️ 🎧 🎤 🎵 🎶 📸 💻 📱 💰 💸 🍺 🍻 🥃 🍕 🍔 🍟 🌭 🍿 ☕ 🍷 🍫 🍩 🎂 🚀 🛸 🌎 🌙 ☀️ 🌈 ⚡ ❄️ 🌊',
  'Bichos': '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🐺 🐗 🐴 🦄 🐝 🦋 🐌 🐢 🐍 🦖 🐙 🦈 🐬 🐳 🐟 🐊 🦍 🐒 🐐',
  'Símbolos': '🇧🇷 🏳️‍🌈 ✅ ❌ ⚠️ ❓ ❗ 💤 🆗 🆒 🆕 🆙 🔴 🟢 🔵 ⚫ ⚪',
};
const COLORS = ['#C8F25A', '#5AD7F2', '#F2A65A', '#F25AA8', '#9C8CFF', '#5AF2B4', '#F2E35A', '#FF8A80'];
const MAX_UPLOAD = 15 * 1024 * 1024;
// Files sent before the 15 MB limit (up to 25 MB) must still open in protected DMs.
const MAX_OLD_UPLOAD = 25 * 1024 * 1024;
const MB_LIMIT = `${MAX_UPLOAD / 1048576} MB`;
const MAX_DOM_MESSAGES = 250;

// ---------- small helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const LS = {
  get(k, d) { try { const v = localStorage.getItem('bando.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bando.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('bando.' + k); } catch {} },
};
// Server address must be http(s): it's used for fetch() too, and a bad value would make
// new WebSocket() throw at startup (boot loop with no way back to the login form).
// Plain http only for a local dev server: elsewhere tokens and signaling would travel in the clear.
const okServer = (s) => { try { const u = new URL(s); if (u.protocol === 'https:') return s; if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return s; return null; } catch { return null; } };
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtDate = (ts) => {
  const d = new Date(ts), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Hoje às ' + fmtTime(ts);
  if (d.toDateString() === y.toDateString()) return 'Ontem às ' + fmtTime(ts);
  return d.toLocaleDateString('pt-BR') + ' ' + fmtTime(ts);
};
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

const P = {
  hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  micOff: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M2 2l20 20"/>',
  head: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  headOff: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3M2 2l20 20"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6"/>',
  video: '<path d="m22 8-6 4 6 4z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  videoOff: '<path d="m22 8-6 4 6 4z"/><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M2 2l20 20"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  hang: '<path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9"/><path d="M22 2 2 22"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  reply: '<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  edit: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  trash: '<path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  clip: '<path d="m21.4 11-9.2 9.2a6 6 0 0 1-8.5-8.5l8.6-8.6A4 4 0 1 1 18 8.8l-8.6 8.6a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  max: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  skip: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  sticker: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9.5L21 14.5V5a2 2 0 0 0-2-2z"/><path d="M14 21v-5a2 2 0 0 1 2-2h5M8.5 10h.01M15.5 10h.01M8.5 14.5s1.5 1.5 3.5 1.5 3.5-1.5 3.5-1.5"/>',
  board: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M19 12h3M17.5 6.5l2-2M17.5 17.5l2 2"/>',
  play: '<path d="m6 4 14 8-14 8z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  hammer: '<path d="m15 12-8.5 8.5a2.1 2.1 0 0 1-3-3L12 9M17.6 15 22 10.6M20 12.5l-6.5-6.5M9 6.5 13.5 2l7 7"/>',
  crown: '<path d="m2 6 4 11h12l4-11-6 5-4-7-4 7z"/>',
  invite: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 4.2A10 10 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 8 10 8a10 10 0 0 0 5.4-1.6M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20"/>',
  bellOff: '<path d="M8.7 3A6 6 0 0 1 18 8c0 2.6.5 4.5 1.2 5.9M17 17H3s3-2 3-9c0-.6.1-1.2.3-1.8"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  flag: '<path d="M5 22V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  pad: '<path d="M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7.2 2.4L14 14h-4l-.8 1.4A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4z"/><path d="M7 10.5v3M5.5 12h3"/><circle cx="16" cy="11" r=".6"/><circle cx="18" cy="13" r=".6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
};
P.tv = '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="m10 8.5 4.5 2.5-4.5 2.5z"/><path d="M8 21h8"/>';
P.game = '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4M15.5 11.5h.01M18 13.5h.01"/>';
P.trophy = '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>';
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
// Where a song/video came from (owner, 08/10): the platform's own colours, only as an indicator.
const BRAND = {
  yt: '<rect x="1" y="5" width="22" height="14" rx="4" fill="#FF0000"/><path d="m10 9 5 3-5 3z" fill="#fff"/>',
  spotify: '<circle cx="12" cy="12" r="11" fill="#1DB954"/><path d="M6.5 9.5c3.8-1.2 7.7-.9 11 .9M7.3 12.6c3.1-.9 6.2-.6 8.9.8M8 15.5c2.5-.6 4.8-.4 6.8.6" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round"/>',
};
const brand = (src, title) => `<svg class="brand" viewBox="0 0 24 24" role="img" aria-label="${title}"><title>${title}</title>${BRAND[src === 'spotify' ? 'spotify' : 'yt']}</svg>`;
const srcIcon = (item) => (item?.src === 'spotify' ? brand('spotify', 'Do Spotify (toca pelo YouTube)') : brand('yt', 'Do YouTube'));

// ---------- state ----------
const S = {
  server: okServer(LS.get('server', DEFAULT_SERVER)) || DEFAULT_SERVER, // also rescues an already-saved bad value
  token: LS.get('token', null),
  me: null,
  users: new Map(),
  online: new Set(),
  activity: new Map(), // userId -> { game, music } (plan perfil.md)
  guilds: new Map(),
  dms: new Map(),
  voice: {},
  view: LS.get('view', { g: 'home', c: null }),
  lastChan: LS.get('lastChan', {}),
  msgs: new Map(), // channelId -> { list, more, loaded, loading }
  unread: new Map(), // channelId -> count
  typing: new Map(), // channelId -> Map(userId -> timeout)
  reply: null,
  editing: null,
  pending: [],
  focusKey: null,
  watching: new Set(), // remote screen stream ids I chose to watch
  watchVia: new Map(), // streamId -> 'p2p' | 'sfu'
  sfuPulling: new Set(), // live stream ids being pulled from the SFU right now
  decodeWatch: new Map(), // streamId -> { frames, since, tries } (direct-watch decode watchdog)
  seenVoiceUsers: new Set(), // roomId+socketId already drawn (so only arrivals animate)
  seenScreens: new Set(),
  screenBy: new Map(), // sharer socketId -> current screen stream id
  autoWatch: LS.get('autoWatch', false),
  ping: null,
  booted: false,
  selfPreview: LS.get('selfPreview', true),
};

const net = new Net(S.server);
const engine = new VoiceEngine(net);
Object.assign(engine.settings, LS.get('voice', {}));
// Live quality (Transmitir). The three visible choices map to: Automática = 'auto', Mais leve =
// '720p30' locked, Mais nítida = '1080p30' locked. '720p60' locked lives in Opções avançadas.
const QUALITY = [
  ['auto', 'Automática', 'Ajusta sozinha pro seu PC e sua internet'],
  ['720p30', 'Mais leve', 'PC ou internet fracos'],
  ['1080p30', 'Mais nítida', 'Texto, código, slides'],
];
const LIVE_CAP = { '720p60': [1, 9], '720p30': [1, 5], '1080p30': [2, 12] }; // "Limite de envio" range (Mbps), step 0.5
const LIVE_KEEP = ['auto', 'fps', 'res'];
const capOk = (q, v) => !!LIVE_CAP[q] && typeof v === 'number' && v >= LIVE_CAP[q][0] && v <= LIVE_CAP[q][1];
// Settings v2 (simple settings): old saved values fall back to the new defaults, once.
if (LS.get('cfgV', 1) < 2) {
  // Old 'preset' was rewritten on every Transmitir: 720p60 (or anything unknown) was the default, not a choice.
  const old = LS.get('preset', null);
  LS.set('liveQuality', old === '720p30' || old === '1080p30' ? old : 'auto');
  LS.del('preset');
  // Old 'livePriority' was always written as the default 'fps': not a choice.
  LS.del('livePriority');
  // Old per-preset Mbps (3-25 slider): keep only values inside the new range (12-15 was the 10 fps bug).
  const oldCap = LS.get('liveMbps', {}), cap = {};
  for (const [k, v] of Object.entries(oldCap || {})) if (capOk(k, v)) cap[k] = v;
  LS.set('liveCap', cap); LS.del('liveMbps');
  LS.set('cfgV', 2);
}
// "Leve" (noise 'browser') is gone (owner, 09/10): its gate opens on loudness, and a friend on it sent
// wind and fan through for half the call. Everyone on it moves to RNNoise + the voice gate.
if (engine.settings.noise === 'browser') { engine.settings.noise = 'ai'; LS.set('voice', engine.settings); }
LS.del('noiseKind');
engine.iceProvider = async () => (await fetch(S.server + '/api/turn', { headers: { 'x-token': S.token || '' } })).json();
engine.sfuApi = async (op, sessionId, body) => (await fetch(S.server + '/api/sfu', {
  method: 'POST',
  headers: { 'x-token': S.token || '', 'content-type': 'application/json' },
  body: JSON.stringify({ op, sessionId, body }),
})).json();
// Lives follow the call's mode: P2P call -> watched directly; SFU call (3+ people, rtc.js) -> pulled
// from the SFU. In a P2P call the live's bitrate/fps per viewer drop as the audience grows (#liveLoad).
engine.muted = LS.get('muted', false);
engine.deafened = LS.get('deafened', false);
const saveVoiceSettings = () => LS.set('voice', engine.settings);

// ---------- render scheduler (batch DOM work into one frame) ----------
const dirty = new Set();
let raf = 0;
function mark(...parts) {
  parts.forEach((p) => dirty.add(p));
  if (!raf) raf = requestAnimationFrame(flush);
}
function flush() {
  raf = 0;
  if (!S.me) return;
  const d = new Set(dirty); dirty.clear();
  if (d.has('rail')) renderRail();
  if (d.has('sidebar')) renderSidebar();
  if (d.has('voicepanel')) renderVoicePanel();
  if (d.has('user')) renderUserPanel();
  if (d.has('main')) renderMain();
  else if (d.has('stage')) renderStage();
  if (d.has('members')) renderMembers();
  if (d.has('typing')) renderTyping();
  updateSpeaking();
  updateBadge();
}

// ---------- sounds (generated, no files) ----------
// Soft "bell" voice: sine body + quiet octave triangle, fast attack, exponential tail.
// Master volume lives in settings (Voz e vídeo → Sons do app) and follows the chosen output.
let actx = null, master = null;
const NOTE = { D4: 293.66, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, E6: 1318.5 };
function sfxVolume() { return LS.get('sfxVolume', 60) / 100; }
// The sounds' audio engine sleeps between sounds (a running AudioContext wakes a real-time
// thread every ~10 ms for as long as the app is open). Each user says how long it needs it awake.
let sfxSleep = null, sfxAwakeUntil = 0;
function sfxKeep(ms) {
  sfxAwakeUntil = Math.max(sfxAwakeUntil, performance.now() + ms);
  clearTimeout(sfxSleep);
  sfxSleep = setTimeout(() => { if (performance.now() >= sfxAwakeUntil - 5) actx?.suspend().catch(() => {}); }, sfxAwakeUntil - performance.now() + 1500);
}
function audioOut(keepMs = 1500) {
  actx ||= new AudioContext({ latencyHint: 'interactive' });
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  sfxKeep(keepMs);
  if (!master) { master = actx.createGain(); master.connect(actx.destination); }
  master.gain.value = sfxVolume();
  if (actx.setSinkId && (actx.sinkId || '') !== (engine.settings.outputId || '')) actx.setSinkId(engine.settings.outputId || '').catch(() => {});
  return actx;
}
// slide: each note's pitch glides to f × slide over its length (down = off, up = on).
function tone(notes, { len = 0.22, gap = 0.075, vol = 0.12, slide = 1 } = {}) {
  if (sfxVolume() <= 0) return;
  try {
    const ctx = audioOut();
    let t = ctx.currentTime + 0.01;
    for (const n of notes) {
      const f = NOTE[n] || n;
      for (const [type, mult, v] of [['sine', 1, vol], ['triangle', 2, vol * 0.18]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(f * mult, t);
        if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * mult * slide, t + len);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(v, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(master);
        o.start(t); o.stop(t + len + 0.03);
      }
      t += gap;
    }
    sfxKeep((t - ctx.currentTime + len) * 1000);
  } catch {}
}
const sound = {
  // Call and mic sounds have to cut through the voices and a game (10/10: the owner couldn't tell
  // whether he had muted). Louder, two or more notes, and a direction: going down = off/out, up = on/in.
  join: () => tone(['C5', 'E5', 'G5', 'C6'], { len: 0.26, gap: 0.07, vol: 0.2 }),   // I joined
  leave: () => tone(['C6', 'G5', 'E5', 'C5'], { len: 0.26, gap: 0.07, vol: 0.2 }),  // I left
  otherJoin: () => tone(['E5', 'A5'], { len: 0.24, gap: 0.08, vol: 0.16, slide: 1.02 }),
  otherLeave: () => tone(['A5', 'E5'], { len: 0.24, gap: 0.08, vol: 0.16, slide: 0.98 }),
  msg: () => tone(['B5'], { len: 0.16, vol: 0.07 }),
  mute: () => tone(['E5', 'A4'], { len: 0.14, gap: 0.07, vol: 0.22, slide: 0.94 }),
  unmute: () => tone(['A4', 'E5'], { len: 0.14, gap: 0.07, vol: 0.22, slide: 1.04 }),
  deafen: () => tone(['D5', 'A4', 'D4'], { len: 0.14, gap: 0.06, vol: 0.2, slide: 0.94 }),
  undeafen: () => tone(['D4', 'A4', 'D5'], { len: 0.14, gap: 0.06, vol: 0.2, slide: 1.04 }),
  cam: () => tone(['G5', 'B5'], { vol: 0.09 }),
  camOff: () => tone(['B5', 'G5'], { vol: 0.09 }),
  liveStart: () => tone(['C5', 'G5', 'C6'], { gap: 0.09 }),
  liveStop: () => tone(['C6', 'G5'], { vol: 0.09 }),
  friendLive: () => tone(['E6', 'B5'], { len: 0.3, gap: 0.12, vol: 0.08 }),
  ring: () => tone(['A5', 'E6', 'A5', 'E6'], { len: 0.14, gap: 0.16, vol: 0.1 }),
};

// ---------- notification settings (Configurações → Notificações), per PC ----------
const NOTIF_DEFAULT = { desktop: true, msgSound: true, callSounds: true, calls: true, flash: true };
const notif = () => ({ ...NOTIF_DEFAULT, ...LS.get('notif', {}) });
for (const k of Object.keys(sound)) {
  const play = sound[k];
  const gate = k === 'msg' ? 'msgSound' : k === 'ring' ? 'calls' : 'callSounds';
  sound[k] = () => { if (notif()[gate]) play(); };
}
// Silenced bandos/channels: no popup and no sound from them, only the unread marker.
const mutedIds = (k) => new Set(LS.get(k, []));
function isSilenced(channelId) {
  const g = guildOfChannel(channelId);
  return mutedIds('mutedChannels').has(channelId) || (!!g && mutedIds('mutedGuilds').has(g.id));
}
function toggleSilence(k, id) {
  const s = mutedIds(k);
  s.has(id) ? s.delete(id) : s.add(id);
  LS.set(k, [...s]);
  mark('sidebar', 'rail');
  return s.has(id);
}
function alertUser(title, body) {
  const n = notif();
  if (n.desktop || n.flash) window.bando.attention(n.desktop ? title : null, body, n.flash);
}

// ---------- toasts, modals, menus ----------
function copyText(text) {
  return (window.bando.copy ? window.bando.copy(text) : navigator.clipboard.writeText(text)).catch(() => navigator.clipboard?.writeText(text));
}
// At most TOAST_MAX on screen (the oldest leaves), and the same text again bumps a "×N" on the one
// already showing instead of stacking: a soundboard spammed with the stage hidden piled a toast per
// sound up the whole window (09/12).
const TOAST_MAX = 3;
function toast(text, bad, ms = 3200) {
  const box = $('#toasts');
  const same = [...box.children].find((t) => t.dataset.text === text && t.classList.contains('bad') === !!bad);
  if (same) {
    same.dataset.n = +(same.dataset.n || 1) + 1;
    same.textContent = `${text} ×${same.dataset.n}`;
    clearTimeout(same.timer);
    same.timer = setTimeout(() => same.remove(), ms);
    return;
  }
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.textContent = text;
  el.dataset.text = text;
  box.append(el);
  while (box.children.length > TOAST_MAX) box.firstElementChild.remove();
  el.timer = setTimeout(() => el.remove(), ms);
}

let modalStack = [];
function modal(html, { wide = false, onClose } = {}) {
  closeMenu();
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => {
    ov.remove();
    modalStack = modalStack.filter((m) => m.ov !== ov);
    onClose?.();
  };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  // In full screen only the full-screen element is drawn: a modal in #layer stayed invisible until
  // the owner left full screen (09/10). Put it inside; a bare <video> can't hold it, so leave full screen.
  const fs = document.fullscreenElement;
  if (fs && fs.tagName !== 'VIDEO') fs.append(ov);
  else { if (fs) document.exitFullscreen().catch(() => {}); $('#layer').append(ov); }
  modalStack.push({ ov, close });
  setTimeout(() => $('input:not([type=hidden]):not([type=file]), textarea', ov)?.focus(), 30);
  return { el: $('.modal', ov), close };
}

function confirmDialog(title, text, okLabel = 'Confirmar', danger = true) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal(`
      <div class="modal-head"><h2>${esc(title)}</h2><p>${esc(text)}</p></div>
      <div class="modal-foot"><button class="btn ghost" data-x>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`,
    { onClose: () => !done && resolve(false) });
    $('[data-x]', m.el).onclick = () => m.close();
    $('[data-ok]', m.el).onclick = () => { done = true; resolve(true); m.close(); };
  });
}

let menuEl = null;
function closeMenu() { menuEl?.remove(); menuEl = null; }
function menu(x, y, items) {
  closeMenu();
  menuEl = document.createElement('div');
  menuEl.className = 'menu';
  for (const it of items) {
    if (it === '-') { menuEl.append(document.createElement('hr')); continue; }
    if (it.range) {
      const wrap = document.createElement('div');
      wrap.className = 'menu-range';
      wrap.innerHTML = `<span>${esc(it.label)} <b>${it.value}%</b></span><input type="range" min="0" max="${it.max || 100}" step="5" value="${it.value}">`;
      $('input', wrap).oninput = (e) => { $('b', wrap).textContent = e.target.value + '%'; it.range(+e.target.value); };
      menuEl.append(wrap);
      continue;
    }
    const b = document.createElement('button');
    b.className = it.danger ? 'danger' : '';
    b.innerHTML = (it.icon ? icon(it.icon) : '') + esc(it.label) + (it.checked ? `<span class="menu-check">${icon('check')}</span>` : '');
    // A choice among options (status): screen readers hear which one is on.
    if (typeof it.checked === 'boolean') { b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(it.checked)); }
    b.onclick = () => { closeMenu(); it.run(); };
    menuEl.append(b);
  }
  document.body.append(menuEl);
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  menuEl.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
}
document.addEventListener('mousedown', (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (menuEl) return closeMenu();
    if ($('.lightbox')) return $('.lightbox').remove();
    if (modalStack.length) return modalStack[modalStack.length - 1].close();
    if (S.reply) { S.reply = null; renderComposerExtras(); }
  }
});

// ---------- users / avatars ----------
// Inside a bando, a nickname set there (plan perfil.md) replaces the name everywhere: chat, call,
// Galera. `profileName` keeps the profile's own. DMs (home) always show the profile name.
const viewGuild = () => (S.view.g !== 'home' ? S.guilds.get(S.view.g) : null);
const user = (id) => {
  const u = S.users.get(id) || { id, name: 'Alguém', color: '#5B6270' };
  const nick = viewGuild()?.nicks?.[id];
  return nick ? { ...u, name: nick, profileName: u.name } : u;
};
// Supporter badge (plan apoio.md): shown while apoioAte is in the future; nothing expires server-side.
const apoiador = (u) => !!u?.apoioAte && u.apoioAte > Date.now();
const apoioData = (u) => new Date(u.apoioAte).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const apoioBadge = (u) => (apoiador(u) ? `<span class="apoio-badge" title="Apoiador do Bando até ${apoioData(u)}">★</span>` : '');
// Animated GIF photos only move in the card and on hover (plan perfil.md): in lists they show their
// first frame, made once per file. Until it's ready the initials show.
const gifStills = new Map();
const isGif = (url) => /\.gif$/i.test(url || '');
function gifStill(url) {
  if (gifStills.has(url)) return gifStills.get(url);
  gifStills.set(url, null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = Math.min(256, img.naturalWidth); c.height = Math.round(c.width * img.naturalHeight / img.naturalWidth) || c.width;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      gifStills.set(url, c.toDataURL('image/png'));
    } catch { gifStills.set(url, url); }
    mark('sidebar', 'members', 'main', 'user');
  };
  img.onerror = () => gifStills.set(url, url);
  img.src = url;
  return null;
}
function avatar(u, { dot = false, sid = null, cls = '', anim = false } = {}) {
  let inner = esc(initials(u?.name));
  if (u?.avatar) {
    const src = S.server + u.avatar;
    const still = !anim && isGif(u.avatar) ? gifStill(src) : src;
    if (still) inner = `<img src="${esc(still)}" alt="" loading="lazy"${still !== src ? ` data-gif="${esc(src)}" data-still="${esc(still)}"` : ''}>`;
  }
  return `<div class="avatar ${cls}" style="background:${inner.startsWith('<img') ? 'transparent' : esc(u?.color || '#5B6270')}" ${sid ? `data-sid="${esc(sid)}"` : ''}>${inner}${dot ? `<i class="dot ${dotClass(u)}"></i>` : ''}</div>`;
}
// Invisible mode: only I see my own "invisível" ring; friends just see me offline (the server never
// tells them, see web/src/privacy.js).
const meInvisible = () => !!S.me?.invisible;
const dotClass = (u) => (u?.id === S.me?.id && meInvisible() ? 'inv' : S.online.has(u?.id) ? 'on' : '');
async function setInvisible(on) {
  if (meInvisible() === on) return;
  const r = await net.request('presence:set', { invisible: on });
  if (!r?.ok) return toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem o modo invisível' : r?.error || 'Não deu pra trocar o status', true);
  S.me.invisible = !!r.invisible;
  mark('user', 'members', 'sidebar', 'main');
  toast(on ? 'Você tá invisível: a galera te vê offline' : 'Você tá online de novo');
}
function statusMenu(x, y) {
  menu(x, y, [
    { label: 'Online', icon: 'eye', checked: !meInvisible(), run: () => setInvisible(false) },
    { label: 'Invisível (aparece offline)', icon: 'eyeOff', checked: meInvisible(), run: () => setInvisible(true) },
    '-',
    { label: 'Ver meu perfil', icon: 'users', run: () => openProfile(S.me.id) },
    ...(viewGuild() ? [{ label: 'Meu apelido neste bando', icon: 'edit', run: () => openNick(viewGuild(), S.me.id) }] : []),
    { label: 'Editar perfil', icon: 'gear', run: () => openSettings('conta') },
    { label: 'Apoiar o Bando', icon: 'flag', run: () => openSettings('apoio') },
  ]);
}
// Roles: owner 3 > admin 2 > mod 1 > member 0 (same rule as the server).
const rank = (g, uid) => (!g ? -1 : g.ownerId === uid ? 3 : ({ admin: 2, mod: 1 }[g.roles?.[uid]] || 0));
const canAct = (g, uid, need) => uid !== S.me.id && rank(g, S.me.id) >= need && rank(g, S.me.id) > rank(g, uid);
const ROLE = { 3: { name: 'Dono', icon: 'crown', cls: 'r-owner' }, 2: { name: 'Admin', icon: 'shield', cls: 'r-admin' }, 1: { name: 'Mod', icon: 'hammer', cls: 'r-mod' } };
const dmOther = (dm) => user(dm.members.find((m) => m !== S.me.id) || S.me.id);

function roomLabel(roomId) {
  if (S.dms.has(roomId)) return { title: dmOther(S.dms.get(roomId)).name, sub: 'Chamada', g: 'home', c: roomId };
  for (const g of S.guilds.values()) {
    const ch = g.channels.find((c) => c.id === roomId);
    if (ch) return { title: ch.name, sub: g.name, g: g.id, c: ch.id };
  }
  return { title: 'Call', sub: '', g: 'home', c: null };
}
function guildOfChannel(channelId) {
  for (const g of S.guilds.values()) if (g.channels.some((c) => c.id === channelId)) return g;
  return null;
}

// ---------- boot / auth ----------
function setConn(text, bad) {
  const el = $('#conn-status');
  el.classList.toggle('bad', !!bad);
  if (bad) el.textContent = text || '';
  else if (typeof renderUpdateBadge === 'function') renderUpdateBadge();
  else el.textContent = '';
}

net.on('connect', async () => {
  setConn('');
  if (S.token) {
    const res = await net.request('auth:token', { token: S.token, v: window.bando.version });
    if (res.ok) { const first = !S.booted; applyBootstrap(res); if (first || !e2e.ready()) e2eStart(res); else S.keyBox = res.keyBox || S.keyBox; return; }
    if (res.error !== 'sessao expirada') { // must match the worker's auth:token rejection text
      // Transport drop / timeout / server hiccup, not a rejection: keep the token. If the socket is
      // still open, force a reconnect so 'connect' retries auth (a closed one reconnects by itself).
      setConn('reconectando…', true);
      if (net.connected) { const ws = net.ws; setTimeout(() => { if (net.ws === ws) try { ws.close(); } catch {} }, 2000); }
      return;
    }
    // Real rejection: end the call before showing the login screen.
    if (engine.roomId) await leaveVoice();
    S.token = null; LS.del('token');
  }
  showAuth();
});
net.on('disconnect', () => {
  // Keep the call: voice/video go PC-to-PC; only the server link is reconnecting.
  setConn(engine.roomId ? 'reconectando ao servidor… (a call continua)' : 'reconectando…', true);
});
setTimeout(() => { if (!net.connected && !S.booted) setConn('conectando ao servidor…', true); }, 1500);

function showAuth() {
  e2e.lock(); // leaving the session: the old account's key must not stay usable
  $('#app').hidden = true;
  $('#rail').innerHTML = '';
  $('#auth').hidden = false;
  $('#server-url').value = S.server;
}

let authMode = 'register';
$$('.auth-tabs button').forEach((b) => (b.onclick = () => {
  authMode = b.dataset.mode;
  $$('.auth-tabs button').forEach((x) => x.classList.toggle('on', x === b));
  $$('[data-only=register]').forEach((x) => (x.hidden = authMode !== 'register'));
  $('#auth-submit').textContent = authMode === 'register' ? 'Criar conta e entrar' : 'Entrar';
  $('[name=password]').autocomplete = authMode === 'register' ? 'new-password' : 'current-password';
  // Old accounts may have 6-7 character passwords: the 8+ rule is only for new ones.
  $('[name=password]').minLength = authMode === 'register' ? 8 : 1;
  $('[name=password]').placeholder = authMode === 'register' ? '8+ caracteres' : 'Sua senha';
  $('#auth-error').textContent = '';
}));

$('[data-privacy]').onclick = (e) => { e.preventDefault(); window.open(S.server + '/privacidade'); };

$('#auth-form').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const server = String(f.get('server') || '').trim().replace(/\/+$/, '') || DEFAULT_SERVER;
  if (server !== S.server) {
    if (!okServer(server)) { $('#auth-error').textContent = 'Endereço do servidor inválido (use https://...)'; return; }
    LS.set('server', server);
    location.reload();
    return;
  }
  if (authMode === 'register' && !f.get('terms')) { $('#auth-error').textContent = 'Marque que leu a Política de Privacidade pra criar a conta'; return; }
  const btn = $('#auth-submit');
  btn.disabled = true;
  const username = String(f.get('username') || '').trim().toLowerCase();
  const password = String(f.get('password') || '');
  const v = window.bando.version;
  let res;
  try {
    const auth = await e2e.authKey(username, password);
    if (authMode === 'register') {
      res = password.length < 8 ? { ok: false, error: 'Senha precisa de 8+ caracteres' } : await net.request('auth:register', { username, auth, name: f.get('name'), terms: true, v });
    } else {
      res = await net.request('auth:login', { username, auth, v });
      // Account from before the password stopped going to the server: send it this one time.
      if (res.needPassword) res = await net.request('auth:login', { username, auth, password, v });
    }
  } catch { res = { ok: false, error: 'Não deu certo' }; }
  btn.disabled = false;
  if (!res.ok) { $('#auth-error').textContent = res.error || 'Não deu certo'; return; }
  e2e.lock(); // a new sign-in never runs on an earlier account's key
  applyBootstrap(res);
  e2eStart(res, password);
};

// The server handed this PC a new session token (old one revoked everywhere): keep it for reconnects.
function keepToken(r) {
  if (r?.ok && typeof r.token === 'string' && r.token) { S.token = r.token; LS.set('token', r.token); }
}
function applyBootstrap(res) {
  S.me = res.me;
  if (res.token) { S.token = res.token; LS.set('token', res.token); }
  S.users = new Map(res.users.map((u) => [u.id, u]));
  S.online = new Set(res.online);
  S.activity = new Map(Object.entries(res.activity || {}));
  S.pix = res.pix || null; S.appOwner = !!res.appOwner; // "Apoiar o Bando" (plan apoio.md)
  S.guilds = new Map(res.guilds.map((g) => [g.id, g]));
  S.dms = new Map(res.dms.map((d) => [d.id, d]));
  S.voice = Object.fromEntries(Object.entries(res.voice || {}).map(([k, v]) => [k, dedupeVoice(v)]));
  S.minVersion = res.minVersion || '0.0.0';
  if (newer(S.minVersion, window.bando.version)) setTimeout(() => updatePrompt(true), 300);
  S.msgs.clear(); // refetch after reconnect so nothing is missed
  if (S.view.g !== 'home' && !S.guilds.has(S.view.g)) S.view = { g: 'home', c: null };
  if (S.view.g === 'home' && S.view.c && !S.dms.has(S.view.c)) S.view.c = null;
  // S.msgs was just cleared: a chat that stays mounted (renderMain won't remount it) must reload,
  // or it freezes and drops new messages until the user navigates away and back.
  const c = S.view.c;
  if (c && $('#messages') && (mainMode === 'text:' + c || mainMode?.startsWith('dm:' + c + ':'))) loadHistory(c);
  $('#auth').hidden = true;
  $('#app').hidden = false;
  S.booted = true;
  // The server keeps what I'm playing only on the socket: a new connection starts empty.
  act.sent = 'null'; actSend(); gameQueueFlush(); actStart();
  mark('rail', 'sidebar', 'voicepanel', 'user', 'main', 'members');
  if (engine.roomId) engine.resume().then((ok) => { if (ok === false) return; loadMusic(engine.roomId); loadWatch(engine.roomId); loadGame(engine.roomId); mark('main', 'sidebar', 'voicepanel', 'stage'); }).catch((e) => toast(e.message, true));
}

// ---------- server events ----------
net.on('presence', ({ userId, online }) => {
  online ? S.online.add(userId) : S.online.delete(userId);
  if (!online) S.activity.delete(userId);
  refreshProfile();
  mark('members', 'sidebar', 'main');
});
net.on('user:update', (u) => {
  if (!S.users.has(u.id)) return;
  S.users.set(u.id, u);
  // The public profile never carries my private choices (invisible): keep them.
  if (u.id === S.me.id) S.me = { ...u, invisible: S.me.invisible };
  mark('sidebar', 'members', 'user', 'main');
  refreshProfile();
});
// Playing / listening changed (plan perfil.md). Empty = stopped, closed the app or went invisible.
net.on('activity', ({ userId, game, music } = {}) => {
  if (!userId || userId === S.me?.id) return;
  if (game || music) S.activity.set(userId, { game: game || null, music: music || null }); else S.activity.delete(userId);
  mark('members');
  refreshProfile();
});
// Invisible turned on/off on another of my PCs.
net.on('me:invisible', ({ invisible } = {}) => {
  S.me.invisible = !!invisible;
  mark('user', 'members', 'sidebar', 'main');
});
net.on('guild:update', (g) => {
  S.guilds.set(g.id, g);
  pickerEl?.refresh?.();
  if (S.view.g === g.id && S.view.c) { const st = S.msgs.get(S.view.c); if (st?.loaded) renderMessages({ keepScroll: true }); }
  if (S.view.g === g.id && S.view.c && !g.channels.some((c) => c.id === S.view.c)) S.view.c = null, go(g.id);
  mark('rail', 'sidebar', 'main', 'members');
  refreshProfile();
});
net.on('guild:delete', ({ guildId }) => {
  const g = S.guilds.get(guildId);
  if (!g) return;
  if (engine.roomId && g.channels.some((c) => c.id === engine.roomId)) leaveVoice();
  S.guilds.delete(guildId);
  if (S.view.g === guildId) go('home');
  toast(`Você saiu de ${g.name}`);
  mark('rail', 'sidebar', 'main', 'members');
});
net.on('guild:member', ({ guildId, user: u, joined }) => {
  const g = S.guilds.get(guildId);
  if (!g || !u) return;
  S.users.set(u.id, u);
  if (joined && !g.members.includes(u.id)) g.members.push(u.id);
  if (!joined) g.members = g.members.filter((m) => m !== u.id);
  mark('members');
});
// The other side deleted their account: the conversation is gone.
net.on('dm:delete', ({ dmId }) => {
  if (!S.dms.delete(dmId)) return;
  if (engine.roomId === dmId) leaveVoice();
  if (S.view.g === 'home' && S.view.c === dmId) go('home');
  mark('sidebar', 'main');
});
// Signed out from another PC (password changed, "sair dos outros PCs", account deleted).
net.on('auth:ended', async () => {
  S.token = null; LS.del('token');
  await leaveVoice();
  location.reload();
});
net.on('dm:new', ({ dm, user: u }) => {
  S.users.set(u.id, u);
  S.dms.set(dm.id, dm);
  mark('sidebar');
});

// Message events decrypt asynchronously: run them one at a time so they apply in arrival order
// (otherwise a later message can land first, or an edit can beat its own msg:new and be lost).
let msgQ = Promise.resolve();
const inOrder = (fn) => (d) => { msgQ = msgQ.then(() => fn(d)).catch((e) => console.error('msg event', e)); };
net.on('msg:new', inOrder(async (m) => {
  await openMsg(m);
  const st = S.msgs.get(m.channelId);
  if (st?.loaded && !st.list.some((x) => x.id === m.id)) {
    st.list.push(m);
    if (st.list.length > MAX_DOM_MESSAGES) { st.list.splice(0, st.list.length - MAX_DOM_MESSAGES); st.more = true; }
  }
  const t = S.typing.get(m.channelId);
  if (t?.has(m.authorId)) { clearTimeout(t.get(m.authorId)); t.delete(m.authorId); mark('typing'); }
  const dm = S.dms.get(m.channelId);
  if (dm) dm.last = m.ts;
  const viewing = S.view.c === m.channelId;
  if (viewing) appendMessage(m);
  if (m.authorId === S.me.id) return mark('sidebar');
  const focused = document.hasFocus();
  if (!(viewing && focused)) {
    S.unread.set(m.channelId, (S.unread.get(m.channelId) || 0) + 1);
    const author = user(m.authorId);
    const g = guildOfChannel(m.channelId);
    const where = dm ? author.name : `${author.name} em #${g?.channels.find((c) => c.id === m.channelId)?.name || ''}`;
    if (!isSilenced(m.channelId)) {
      alertUser(where, m.locked ? '🔒 mensagem protegida' : m.content || (m.sticker ? '🖼️ figurinha' : '📎 anexo'));
      if (!viewing || !focused) sound.msg();
    }
  }
  mark('rail', 'sidebar');
}));
net.on('msg:update', inOrder(async (m) => {
  await openMsg(m);
  const st = S.msgs.get(m.channelId);
  if (!st?.loaded) return;
  const i = st.list.findIndex((x) => x.id === m.id);
  if (i < 0) return;
  st.list[i] = m;
  if (S.view.c === m.channelId) replaceMessage(m);
}));
net.on('msg:delete', inOrder(({ channelId, messageId }) => {
  const st = S.msgs.get(channelId);
  if (!st?.loaded) return;
  st.list = st.list.filter((x) => x.id !== messageId);
  if (S.view.c === channelId) renderMessages({ keepScroll: true });
}));
net.on('typing', ({ channelId, userId }) => {
  if (!S.typing.has(channelId)) S.typing.set(channelId, new Map());
  const t = S.typing.get(channelId);
  clearTimeout(t.get(userId));
  t.set(userId, setTimeout(() => { t.delete(userId); mark('typing'); }, 4500));
  mark('typing');
});

// A dropped socket the server hasn't noticed yet can leave the same person twice in a room.
function dedupeVoice(list) {
  const best = new Map();
  for (const p of list) {
    const cur = best.get(p.userId);
    if (!cur || p.socketId === net.id || (cur.socketId !== net.id && (p.joined || 0) > (cur.joined || 0))) best.set(p.userId, p);
  }
  return list.filter((p) => best.get(p.userId) === p);
}
const leaveSoon = new Map(); // roomId+userId -> pending "left the call" sound
net.on('voice:update', ({ roomId, participants: raw }) => {
  const participants = dedupeVoice(raw);
  for (const p of participants) p.rtc = parseRtc(p.sfu); // SFU-call info each client advertises (rtc.js)
  const before = S.voice[roomId] || [];
  if (participants.length) S.voice[roomId] = participants; else delete S.voice[roomId];
  if (roomId === engine.roomId) {
    const mine = participants.find((p) => p.socketId === net.id);
    const sm = !!mine?.serverMuted;
    if (sm !== !!S.serverMuted) {
      S.serverMuted = sm;
      // Remember the moderator was what closed the mic, so lifting it opens the mic again.
      if (sm && !engine.muted) { engine.setMuted(true); S.modForcedMute = true; }
      if (!sm) releaseModMute();
      toast(sm ? 'Um moderador te silenciou nesta call' : 'Você pode falar de novo');
      mark('user', 'voicepanel');
    }
  }
  for (const p of participants) engine.bindUser(p.socketId, p.userId);
  if (roomId === engine.roomId) engine.syncRoom(participants); // P2P <-> SFU decision and SFU pulls
  if (roomId === engine.roomId) {
    // By person, not by socket: a reconnect (theirs or mine, a flaky Wi-Fi) swaps the socket id and
    // used to ring "someone left/joined" out of nowhere.
    const was = new Set(before.map((p) => p.userId));
    const now = new Set(participants.map((p) => p.userId));
    // A dropped connection first takes the person off the list and brings them back a few seconds
    // later: the "left" sound waits 4 s and a comeback in that window is silent both ways.
    let joined = false;
    for (const p of participants) {
      if (was.has(p.userId) || p.userId === S.me.id) continue;
      if (leaveSoon.has(roomId + p.userId)) { clearTimeout(leaveSoon.get(roomId + p.userId)); leaveSoon.delete(roomId + p.userId); } else joined = true;
    }
    for (const p of before) {
      if (now.has(p.userId) || p.userId === S.me.id || leaveSoon.has(roomId + p.userId)) continue;
      leaveSoon.set(roomId + p.userId, setTimeout(() => { leaveSoon.delete(roomId + p.userId); if (engine.roomId === roomId && !(S.voice[roomId] || []).some((x) => x.userId === p.userId)) sound.otherLeave(); }, 4000));
    }
    if (joined) sound.otherJoin();
    // Friend lives: decide once per stream whether we receive it (opt-in unless auto-watch is on).
    for (const p of participants) {
      if (p.socketId === net.id) continue;
      const prevId = S.screenBy.get(p.socketId);
      // A live that ended (or restarted under a new id) while unwatched leaves its stream behind.
      if (!p.screen) { if (prevId) engine.forgetStream(prevId); S.screenBy.delete(p.socketId); continue; }
      if (prevId && prevId !== p.screen) engine.forgetStream(prevId);
      S.screenBy.set(p.socketId, p.screen);
      // Same live, new stream id (the sharer's GPU fallback restarts the capture): keep watching
      // it, no 'went live' sound. A manual stop sends screen=null in between, so that stays opt-in.
      if (prevId && prevId !== p.screen && !S.seenScreens.has(p.screen)) {
        S.seenScreens.add(p.screen);
        if (S.watching.delete(prevId)) S.watching.add(p.screen);
      }
      engine.markScreen(p.screen);
      if (!S.seenScreens.has(p.screen)) {
        S.seenScreens.add(p.screen);
        sound.friendLive();
        if (S.autoWatch) S.watching.add(p.screen);
        if (!S.focusKey || S.focusKey.startsWith('av:')) S.focusKey = 'scr:' + p.socketId;
      }
      // An entry the engine no longer holds is stale (leave() cleared its watch set): treat it as
      // not watching yet, so a rejoin re-announces the watch to the sharer.
      const via = engine.watchSet.has(p.screen) ? S.watchVia.get(p.screen) : undefined;
      if (S.watching.has(p.screen) && !via) startWatching({ sid: p.socketId, streamId: p.screen });
      else if (via === 'sfu') { if (p.rtc?.scr && !engine.sfuStreams.has(p.screen) && !S.sfuPulling.has(p.screen)) pullSfu(p, p.screen); }
      else engine.setWatching(p.screen, S.watching.has(p.screen));
    }
    // Sharer side. In an SFU call the live goes up to the SFU only while someone watches (the watch
    // list is the request) and comes down 15 s after the last viewer stops. Viewer count also tells
    // the live pipe how hard to work.
    if (engine.screen) {
      const watchers = participants.filter((p) => p.socketId !== net.id && watches(p, engine.screen.id));
      engine.setScreenAudience(watchers.length);
      if (engine.mode === 'sfu' && watchers.length) { clearTimeout(S.sfuIdle); S.sfuIdle = null; engine.publishScreenToSfu(); }
      else if (engine.sfuMine?.scr && !watchers.length && !S.sfuIdle) S.sfuIdle = setTimeout(() => {
        S.sfuIdle = null;
        const now = (S.voice[engine.roomId] || []).filter((p) => p.socketId !== net.id && watches(p, engine.screen?.id)).length;
        if (!now) engine.unpublishScreenFromSfu();
      }, 15000);
    }
    const live = new Set(participants.map((p) => p.screen).filter(Boolean));
    for (const id of [...S.watchVia.keys()]) if (!live.has(id)) stopWatching(id);
  }
  if (ringing?.roomId === roomId && !participants.length) ringing.stop();
  mark('sidebar', 'rail', 'stage', 'members');
  if (S.view.c === roomId || S.dms.has(roomId)) mark('main');
});

// "Chamar a galera"
async function summonFriends() {
  const r = await new Promise((res) => net.emit('voice:summon', {}, res));
  if (!r?.ok) return toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu pra chamar', true);
  toast(r.n ? `Chamado enviado pra ${r.n} ${r.n === 1 ? 'pessoa' : 'pessoas'}` : 'Ninguém online fora da call agora');
}
net.on('voice:summon', ({ roomId, room, guildId, guild, from }) => {
  if (engine.roomId === roomId) return;
  if (mutedIds('mutedGuilds').has(guildId)) return; // silenced bando: no ring, popup or notification
  S.users.set(from.id, from);
  sound.ring();
  if (notif().calls) alertUser(`${from.name} tá chamando`, `Cola na ${room} (${guild})`);
  const m = modal(`
    <div class="modal-body ring-card">
      ${avatar(from)}
      <h2>${esc(from.name)} tá chamando</h2>
      <p>Cola na <b>${esc(room)}</b> · ${esc(guild)}</p>
      <div class="row">
        <button class="btn ghost" data-no>Agora não</button>
        <button class="btn primary" data-yes>Entrar na ${esc(room)}</button>
      </div>
    </div>`);
  m.el.classList.add('ring-card');
  const t = setTimeout(() => m.close(), 45000);
  $('[data-no]', m.el).onclick = () => { clearTimeout(t); m.close(); };
  $('[data-yes]', m.el).onclick = () => { clearTimeout(t); m.close(); go(guildId, roomId); joinVoice(roomId); };
});

let ringing = null;
net.on('call:ring', ({ roomId, from }) => {
  if (engine.roomId === roomId || ringing) return;
  S.users.set(from.id, from);
  const timer = setInterval(sound.ring, 1600);
  sound.ring();
  if (notif().calls) alertUser(from.name, 'está te ligando');
  const m = modal(`
    <div class="modal-body ring-card">
      ${avatar(from)}
      <h2>${esc(from.name)}</h2>
      <p>está te ligando…</p>
      <div class="row">
        <button class="ctl leave" data-no title="Recusar">${icon('hang')}</button>
        <button class="ctl live" data-yes title="Atender">${icon('phone')}</button>
      </div>
    </div>`, { onClose: () => stop() });
  m.el.classList.add('ring-card');
  // Idempotent: m.close() fires onClose, which calls stop() again.
  let stopped = false;
  const stop = () => { if (stopped) return; stopped = true; clearInterval(timer); clearTimeout(auto); if (ringing?.roomId === roomId) ringing = null; m.close(); };
  const auto = setTimeout(stop, 30000);
  ringing = { roomId, stop };
  $('[data-yes]', m.el).onclick = () => { stop(); go('home', roomId); joinVoice(roomId); };
  $('[data-no]', m.el).onclick = () => { net.emit('call:decline', { roomId }); stop(); };
});
net.on('voice:kicked', async ({ reason }) => {
  await engine.leave();
  disposeStageTiles();
  S.screenBy.clear();
  S.watchVia.clear(); S.decodeWatch.clear(); S.sfuPulling.clear(); // engine.leave() dropped the watch set; S.watching stays (rejoin resumes it)
  stopMusic();
  releaseModMute();
  S.serverMuted = false;
  sound.leave();
  if (reason) toast(reason, true);
  mark('main', 'sidebar', 'voicepanel', 'rail', 'user');
});
net.on('call:declined', ({ userId }) => toast(`${user(userId).name} recusou a chamada`));

engine.addEventListener('change', () => {
  // A new (or ended) live starts from "Ninguém assistindo ainda", not the last live's state.
  const liveId = engine.screen?.id || null;
  if (liveId !== S.liveQFor) { S.liveQFor = liveId; S.liveQ = null; }
  // Out of the call by any path (incl. a failed resume inside the engine): the watch transports are
  // gone, so a rejoin must replay startWatching -> setWatchState. S.watching (the opt-in) stays.
  if (!engine.roomId) { S.watchVia.clear(); S.sfuPulling.clear(); }
  mark('sidebar', 'rail', 'voicepanel', 'user', 'stage'); syncGlobalKeys();
});
// Ctrl+Shift+M / D also work with a game in focus, but only while in a call.
let globalKeys = false;
// Customizable shortcuts (Configurações → Atalhos). Codes are uiohook key codes (main process).
const mac = window.bando.platform === 'darwin';
const HOTKEY_ACTIONS = [
  { id: 'ptt', name: 'Apertar pra falar', hint: 'Segura pra falar. Vale quando o modo do microfone é "Apertar pra falar" (Voz e vídeo).' },
  { id: 'mute', name: 'Mutar / desmutar microfone' },
  { id: 'deafen', name: 'Ensurdecer / voltar a ouvir' },
  { id: 'leave', name: 'Sair da call' },
  { id: 'overlay', name: 'Mostrar / esconder sobreposição', hint: 'As bolinhas da call em cima do jogo.' },
];
const DEFAULT_HOTKEYS = {
  mute: { k: 50, shift: true, ...(mac ? { meta: true } : { ctrl: true }), label: mac ? 'Shift+Cmd+M' : 'Ctrl+Shift+M' },
  deafen: { k: 32, shift: true, ...(mac ? { meta: true } : { ctrl: true }), label: mac ? 'Shift+Cmd+D' : 'Ctrl+Shift+D' },
  ptt: null,
  leave: null,
  overlay: null,
};
const hotkeyMap = () => ({ ...DEFAULT_HOTKEYS, ...LS.get('hotkeys', {}) });
const sameKey = (x, got) => x && got && (x.m ? x.m === got.m : x.k === got.k && !!x.ctrl === !!got.ctrl && !!x.shift === !!got.shift && !!x.alt === !!got.alt && !!x.meta === !!got.meta);
// Save a recorded shortcut (Atalhos, Voz e vídeo). Returns an error message, or null when saved / nothing recorded.
function saveHotkey(id, got) {
  if (got?.error) return got.error === 'permission' ? 'Falta a permissão de Acessibilidade' : 'Não deu pra gravar neste PC';
  if (!got) return null;
  const clash = HOTKEY_ACTIONS.find((a) => a.id !== id && sameKey(hotkeyMap()[a.id], got));
  if (clash) return `${got.label} já é o atalho de "${clash.name}"`;
  LS.set('hotkeys', { ...LS.get('hotkeys', {}), [id]: got });
  syncGlobalKeys();
  return null;
}
let lastKeysCfg = '';
let hotkeysAvailable = false;
async function refreshHotkeyStatus() {
  const s = await window.bando.hotkeys?.status?.().catch(() => null);
  hotkeysAvailable = !!s?.available;
  hookCodes = s?.codes || hookCodes;
  syncGlobalKeys(true);
  return s || { available: false };
}
refreshHotkeyStatus();
function syncGlobalKeys(force) {
  engine.setPttReady(hotkeysAvailable && !!hotkeyMap().ptt);
  // Mute/deafen work anywhere, in a call or not (the state carries into the next call).
  const active = LS.get('globalKeys', true);
  globalKeys = active;
  const cfg = JSON.stringify({ bindings: hotkeyMap(), active });
  if (!force && cfg === lastKeysCfg) return;
  lastKeysCfg = cfg;
  window.bando.hotkeys?.set?.(JSON.parse(cfg));
}
// Shortcut fired, from the system listener (other windows in front) or from this window's own key
// events (the system listener misses keys while the Bando window itself is focused). When both
// see the same press, the second one within 250 ms is dropped.
const lastFire = {};
function fireHotkey(action, down) {
  const id = action + (down ? '+' : '-');
  const now = performance.now();
  if (lastFire[id] && now - lastFire[id] < 250) return;
  lastFire[id] = now;
  onHotkey(action, down);
}
window.bando.hotkeys?.on?.(({ action, down }) => fireHotkey(action, down));

// DOM KeyboardEvent.code -> uiohook key name (codes come from the main process).
let hookCodes = null;
const DOM_NAMES = { ControlLeft: 'Ctrl', ControlRight: 'CtrlRight', ShiftLeft: 'Shift', ShiftRight: 'ShiftRight', AltLeft: 'Alt', AltRight: 'AltRight', MetaLeft: 'Meta', MetaRight: 'MetaRight', OSLeft: 'Meta', OSRight: 'MetaRight' };
const MOD_CODES = new Set([29, 3613, 42, 54, 56, 3640, 3675, 3676]);
function domKey(e) {
  if (!hookCodes || !e.code) return null;
  const name = DOM_NAMES[e.code] || (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.code);
  return Number.isInteger(hookCodes[name]) ? hookCodes[name] : null;
}
const sameMods = (b, e) => !!b.ctrl === !!e.ctrlKey && !!b.shift === !!e.shiftKey && !!b.alt === !!e.altKey && !!b.meta === !!e.metaKey;
let domRecorder = null; // set while the Atalhos tab records from this window
function windowKey(e, down) {
  const k = domKey(e);
  if (k == null) return;
  if (domRecorder) return domRecorder.key(e, k, down);
  if (down && e.repeat) return;
  for (const [action, b] of Object.entries(hotkeyMap())) {
    if (!b || b.k !== k) continue;
    if (down && !MOD_CODES.has(k) && !sameMods(b, e)) continue;
    window.bando.hotkeys?.log?.(`${e.code} ${down ? 'down' : 'up'} -> ${action}`);
    fireHotkey(action, down);
  }
}
document.addEventListener('keydown', (e) => windowKey(e, true), true);
document.addEventListener('keyup', (e) => windowKey(e, false), true);
const windowMouse = (e, down) => {
  if (e.button < 3) return;
  const m = e.button + 1; // DOM 3/4 = back/forward = Mouse 4/5
  if (domRecorder) { if (down) domRecorder.done({ m }); return; }
  for (const [action, b] of Object.entries(hotkeyMap())) if (b?.m === m) fireHotkey(action, down);
};
document.addEventListener('mousedown', (e) => windowMouse(e, true), true);
document.addEventListener('mouseup', (e) => windowMouse(e, false), true);

function onHotkey(action, down) {
  if (action === 'ptt') return engine.settings.inputMode === 'ptt' && engine.roomId && engine.setPtt(down);
  if (!down) return;
  const key = hotkeyMap()[action]?.label || '';
  if (action === 'mute') { toggleMute(); toast(`${engine.muted ? 'Microfone mutado' : 'Microfone ligado'} pelo atalho ${key}`); }
  if (action === 'deafen') { toggleDeafen(); toast(`${engine.deafened ? 'Ensurdecido' : 'Ouvindo de novo'} pelo atalho ${key}`); }
  if (action === 'leave' && engine.roomId) leaveVoice();
  if (action === 'overlay') { LS.set('overlay', !LS.get('overlay', true)); pushOverlay(); toast(LS.get('overlay', true) ? 'Sobreposição ligada' : 'Sobreposição desligada'); }
}
engine.addEventListener('speaking', () => updateSpeaking());
// Live state for the sharer's tile line ('idle' | 'ok' | 'cpu' | 'net'). A cpu/net state in this
// session also shows the "Live travando?" tip in Versão e desempenho.
engine.addEventListener('livequality', (e) => { S.liveQ = e.detail; if (e.detail.state === 'cpu' || e.detail.state === 'net') S.liveTrouble = true; });
// The GPU live pipe stalled (no frames encoded with someone watching): restart the live on the CPU
// encoder, once per live, and remember it ("Usar a placa de vídeo" turns off).
let gpuFallbackFor = null; // the live stream a GPU fallback was already tried for
engine.addEventListener('livegpufail', async () => {
  const live = engine.screen;
  if (!live || gpuFallbackFor === live) return;
  gpuFallbackFor = live;
  engine.settings.liveGpu = false; saveVoiceSettings();
  const audio = live.getAudioTracks().length > 0;
  const keep = LS.get('liveKeep', 'auto');
  const q = engine.liveAuto ? 'auto' : engine.screenPreset.key;
  // Shared through the Mac's own picker: restarting would pop that window unasked mid-live. End it
  // and let the person start again (the light mode is already saved above).
  if (String(engine.screenSourceId).startsWith(SYS_PICK)) {
    stopLive();
    toast('A live travou. Clica em Transmitir de novo: ela volta no modo leve.', true);
    return;
  }
  try {
    await engine.startScreen(q, engine.screenSourceId, audio, q === 'auto' ? 0 : engine.screenPreset.mbps || 0, keep === 'fps' || keep === 'res' ? keep : undefined);
    toast('A live trocou pro modo leve pra não travar.');
  } catch (err) {
    console.error(err);
    // Don't leave a frozen live up: end it and say so.
    if (engine.screen === live) { stopLive(); toast('A live travou e não deu pra reiniciar. Começa de novo.', true); }
  }
});
engine.addEventListener('error', (e) => toast(e.detail, true));
// This PC should capture the PC sound without the call, but Windows refused it: this live carries
// the call's voices (echo for friends). Said once per live, remembered for the picker's hint.
engine.addEventListener('liveaudioecho', () => {
  LS.set('liveAudioEcho', true);
  toast('O Windows não deixou separar o som do Bando: o som do PC vai com a voz da call (eco pro pessoal).', true);
});
engine.addEventListener('liveaudiook', () => LS.set('liveAudioEcho', false));
// "Só do jogo" couldn't find or capture that program's sound: the live carries the PC sound instead.
engine.addEventListener('livegamefallback', () => toast('Não achei o som desse programa: a live leva o som do PC.', true, 7000));
// The call switched between P2P and the SFU (3+ people): every watched live moves to the new path,
// make-before-break. To P2P: the SFU copy keeps playing until the direct one decodes a frame (decode
// watchdog below) or the SFU session closes. To the SFU: the direct copy stays on until the SFU pull
// shows a frame (pullSfu). A normal switch shows nothing; a failure says so (mine: 'falhou';
// someone else's: 'voltou').
engine.addEventListener('mode', (e) => {
  const { mode, fail, self } = e.detail;
  for (const id of [...S.watchVia.keys()]) {
    if (!S.watching.has(id)) continue;
    const sharer = (S.voice[engine.roomId] || []).find((p) => p.socketId !== net.id && p.screen === id);
    S.watchVia.delete(id); S.decodeWatch.delete(id); S.sfuPulling.delete(id);
    if (sharer) startWatching({ sid: sharer.socketId, streamId: id }, true);
    else if (mode === 'p2p') engine.unwatchSfu(id);
  }
  if (mode === 'sfu' && engine.screen && (S.voice[engine.roomId] || []).some((p) => p.socketId !== net.id && watches(p, engine.screen.id))) engine.publishScreenToSfu();
  if (mode === 'p2p' && fail) toast(self ? 'Servidor de voz falhou, voltei pro direto' : 'A call voltou pro modo direto', !!self);
  mark('stage', 'voicepanel');
});
engine.addEventListener('device', (e) => {
  saveVoiceSettings();
  const name = (e.detail.label || '').replace(/^(Padrão|Default)\s*-\s*/i, '');
  toast(e.detail.fallback ? `Microfone escolhido sumiu, usando: ${name || 'padrão'}` : `Usando: ${name || 'microfone padrão'}`);
});

// Latency readout only while in a call: idle pings would keep the server's Durable Object awake
// (no hibernation) and eat the free-tier request quota for nothing.
let pinging = false; // one ping at a time: a stalled link must not pile them up
setInterval(async () => {
  if (!engine.roomId) S.voiceRtt = null; // the next call starts without the last one's number
  if (pinging || !net.connected || !S.me || !engine.roomId) return;
  pinging = true;
  try {
    // The raw ping Cloudflare answers itself: a JSON 'ping' here was 720 billed requests per person-hour.
    const ms = await net.rtt();
    if (ms != null) S.ping = ms;
    // What people feel is the voice's own round trip (straight between PCs, or to the nearest SFU),
    // not the message server's (in the US, ~160 ms at best): show that one, the server's in the tooltip.
    S.voiceRtt = await engine.voiceRtt().catch(() => null);
    if (engine.roomId) mark('voicepanel');
  } finally { pinging = false; }
}, 5000);

window.addEventListener('focus', () => {
  if (S.view.c && S.unread.has(S.view.c)) { S.unread.delete(S.view.c); mark('rail', 'sidebar'); }
});

// ---------- navigation ----------
function go(g, c) {
  if (g !== 'home') {
    const guild = S.guilds.get(g);
    if (!guild) return go('home');
    if (!c || !guild.channels.some((x) => x.id === c)) {
      const last = S.lastChan[g];
      c = guild.channels.some((x) => x.id === last && x.type === 'text') ? last : guild.channels.find((x) => x.type === 'text')?.id || null;
    }
    const ch = guild.channels.find((x) => x.id === c);
    if (ch?.type === 'text') { S.lastChan[g] = c; LS.set('lastChan', S.lastChan); }
  }
  if (S.view.c !== c) { S.reply = null; S.editing = null; S.pending.forEach(dropPreview); S.pending = []; }
  S.view = { g, c: c || null };
  LS.set('view', S.view);
  if (c) S.unread.delete(c);
  mark('rail', 'sidebar', 'main', 'members');
}

// ---------- rail ----------
function unreadIn(guild) { return guild.channels.reduce((n, c) => n + (S.unread.get(c.id) || 0), 0); }
function renderRail() {
  const dmUnread = [...S.dms.keys()].reduce((n, id) => n + (S.unread.get(id) || 0), 0);
  let html = `<button class="guild-btn ${S.view.g === 'home' ? 'on' : ''}" data-g="home" title="Conversas">${icon('chat')}${dmUnread ? `<span class="badge">${dmUnread}</span>` : ''}</button><div class="rail-sep"></div>`;
  for (const g of S.guilds.values()) {
    const n = unreadIn(g);
    const inVoice = engine.roomId && g.channels.some((c) => c.id === engine.roomId);
    html += `<button class="guild-btn ${S.view.g === g.id ? 'on' : ''} ${n ? 'unread' : ''}" data-g="${g.id}" title="${esc(g.name)}">
      ${g.icon ? `<img src="${esc(S.server + g.icon)}" alt="">` : esc(initials(g.name))}
      ${inVoice ? `<span class="voice-dot">${icon('volume')}</span>` : ''}
    </button>`;
  }
  html += `<button class="guild-btn add" data-add title="Criar ou entrar num bando">${icon('plus')}</button>`;
  const rail = $('#rail');
  rail.innerHTML = html;
  $$('[data-g]', rail).forEach((b) => {
    b.onclick = () => go(b.dataset.g, b.dataset.g === 'home' ? S.view.g === 'home' ? S.view.c : null : null);
    if (b.dataset.g !== 'home') b.oncontextmenu = (e) => { e.preventDefault(); guildMenu(S.guilds.get(b.dataset.g), e.clientX, e.clientY); };
  });
  $('[data-add]', rail).onclick = openAddGuild;
}

function guildMenu(g, x, y) {
  const owner = g.ownerId === S.me.id;
  const admin = rank(g, S.me.id) >= 2;
  const silenced = mutedIds('mutedGuilds').has(g.id);
  menu(x, y, [
    { label: 'Convidar pessoas', icon: 'invite', run: () => openInvite(g) },
    { label: silenced ? 'Reativar notificações do bando' : 'Silenciar bando', icon: 'bell', run: () => toast(toggleSilence('mutedGuilds', g.id) ? `${g.name} silenciado: sem aviso nem som` : `Notificações de ${g.name} de volta`) },
    ...(admin ? [{ label: 'Configurações do bando', icon: 'gear', run: () => openGuildSettings(g) }, { label: 'Criar canal', icon: 'plus', run: () => openCreateChannel(g) }] : []),
    '-',
    owner
      ? { label: 'Excluir bando', icon: 'trash', danger: true, run: async () => { if (await confirmDialog('Excluir bando?', `"${g.name}" e todas as mensagens somem pra todo mundo.`, 'Excluir')) net.emit('guild:leave', { guildId: g.id }, () => {}); } }
      : { label: 'Sair do bando', icon: 'out', danger: true, run: async () => { if (await confirmDialog('Sair do bando?', `Você precisa de um novo convite pra voltar a "${g.name}".`, 'Sair')) net.emit('guild:leave', { guildId: g.id }, () => {}); } },
  ]);
}

// ---------- sidebar ----------
function voiceUsersHTML(roomId) {
  const list = S.voice[roomId] || [];
  if (!list.length) return '';
  return `<div class="voice-users">${list.map((p) => {
    const u = user(p.userId);
    const sid = p.socketId === net.id ? 'me' : p.socketId;
    const fresh = !S.seenVoiceUsers.has(roomId + p.socketId);
    S.seenVoiceUsers.add(roomId + p.socketId);
    return `<div class="vu ${fresh && S.booted ? 'enter' : ''}" data-user="${u.id}">${avatar(u, { sid })}<span class="name">${esc(u.name)}</span><span class="flags">
      ${p.screen ? (() => { const n = list.filter((x) => watches(x, p.screen) && x.socketId !== p.socketId).length; return `<span class="live-tag" title="${n} assistindo">AO VIVO${n ? ` · ${icon('eye')}${n}` : ''}</span>`; })() : ''}
      ${p.video ? icon('video').replace('class="i"', 'class="i" style="color:var(--muted)"') : ''}
      ${p.socketId !== net.id && p.ver && newer(window.bando.version, p.ver) ? `<span class="old-dot" title="Versão antiga (${esc(p.ver)}): peça pra atualizar">!</span>` : ''}${p.serverMuted ? icon('hammer') : ''}${p.deafened ? icon('headOff') : p.muted ? icon('micOff') : ''}
    </span></div>`;
  }).join('')}</div>`;
}

function renderSidebar() {
  if (S.dragMove) return; // a moderator is dragging someone between rooms: redraw on dragend/drop
  const head = $('#sidebar-head'), body = $('#sidebar-body');
  if (S.view.g === 'home') {
    head.innerHTML = `<h2>Conversas</h2>`;
    const dms = [...S.dms.values()].sort((a, b) => (b.last || b.created) - (a.last || a.created));
    body.innerHTML = `
      <button class="chan ${!S.view.c ? 'on' : ''}" data-people>${icon('users')}<span class="name">Pessoas</span></button>
      <div class="cat"><span class="label">Mensagens diretas</span></div>
      ${dms.length ? dms.map((d) => {
        const o = dmOther(d);
        const n = S.unread.get(d.id);
        const inCall = (S.voice[d.id] || []).length;
        return `<button class="chan dm-item ${S.view.c === d.id ? 'on' : ''} ${n ? 'unread' : ''}" data-dm="${d.id}">${avatar(o, { dot: true })}<span class="name">${esc(o.name)}</span>${inCall ? icon('volume') : ''}</button>`;
      }).join('') : '<p class="muted small" style="padding:0 8px">Clique numa pessoa pra puxar conversa.</p>'}`;
    $('[data-people]', body).onclick = () => go('home', null);
    $$('[data-dm]', body).forEach((b) => (b.onclick = () => go('home', b.dataset.dm)));
    return;
  }
  const g = S.guilds.get(S.view.g);
  if (!g) return;
  const owner = rank(g, S.me.id) >= 2; // can manage channels
  head.innerHTML = `<h2 title="${esc(g.name)}">${esc(g.name)}</h2>
    <div class="row" style="gap:2px">
      <button class="icon-btn" data-invite title="Convidar">${icon('invite')}</button>
      <button class="icon-btn" data-gmenu title="Opções">${icon('down')}</button>
    </div>`;
  $('[data-invite]', head).onclick = () => openInvite(g);
  $('[data-gmenu]', head).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); guildMenu(g, r.left - 150, r.bottom + 6); };

  const text = g.channels.filter((c) => c.type === 'text');
  const voice = g.channels.filter((c) => c.type === 'voice');
  // Voice-first: rooms are cards at the top showing who is inside; text channels sit below.
  const roomCard = (c) => {
    const list = S.voice[c.id] || [];
    const here = engine.roomId === c.id;
    const live = list.some((p) => p.screen);
    const meta = here ? 'você está aqui' : live ? `live rolando · ${list.length}` : list.length ? `${list.length} na sala` : 'vazia · entrar';
    return `<div class="room ${here ? 'here' : ''} ${live ? 'live' : ''} ${list.length ? '' : 'empty'} ${S.view.c === c.id ? 'on' : ''}" data-room="${c.id}">
      <button class="room-head" data-v="${c.id}">${icon('volume')}<span class="name">${esc(c.name)}</span><span class="room-meta">${meta}</span></button>
      ${voiceUsersHTML(c.id)}
    </div>`;
  };
  body.innerHTML = `
    <div class="cat"><span class="label">Salas</span>${owner ? `<button class="icon-btn" data-addc="voice" title="Criar sala de voz">${icon('plus')}</button>` : ''}</div>
    <div class="rooms">${voice.map(roomCard).join('')}</div>
    <div class="cat"><span class="label">Canais</span>${owner ? `<button class="icon-btn" data-addc="text" title="Criar canal de texto">${icon('plus')}</button>` : ''}</div>
    ${text.map((c) => `<button class="chan ${S.view.c === c.id ? 'on' : ''} ${S.unread.get(c.id) ? 'unread' : ''} ${isSilenced(c.id) ? 'silenced' : ''}" data-c="${c.id}">${icon('hash')}<span class="name">${esc(c.name)}</span>${isSilenced(c.id) ? `<span class="silenced-ic" title="Silenciado">${icon('bellOff')}</span>` : ''}</button>`).join('')}
    <button class="chan rank-entry" data-rank>${icon('trophy')}<span class="name">Ranking</span></button>`;
  $$('[data-c]', body).forEach((b) => {
    b.onclick = () => go(g.id, b.dataset.c);
    b.oncontextmenu = (e) => { e.preventDefault(); channelMenu(g, b.dataset.c, e); };
  });
  $$('[data-v]', body).forEach((b) => {
    b.onclick = () => { go(g.id, b.dataset.v); if (engine.roomId !== b.dataset.v) joinVoice(b.dataset.v); };
    if (owner) b.oncontextmenu = (e) => { e.preventDefault(); channelMenu(g, b.dataset.v, e); };
  });
  $$('[data-addc]', body).forEach((b) => (b.onclick = () => openCreateChannel(g, b.dataset.addc)));
  $('[data-rank]', body).onclick = () => openRanking(g);
  $$('.vu', body).forEach((el) => (el.oncontextmenu = (e) => { e.preventDefault(); memberMenu(el.dataset.user, e.clientX, e.clientY); }));
  // Moderators drag someone from one room card onto another (plan mover-call.md). Only people they
  // outrank are draggable; the sidebar holds its re-renders while a drag is on (see renderSidebar).
  $$('.room .vu', body).forEach((el) => {
    const from = el.closest('.room')?.dataset.room;
    if (!from || !canAct(g, el.dataset.user, 1)) return;
    el.draggable = true;
    el.ondragstart = (e) => { S.dragMove = { userId: el.dataset.user, from }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.dataset.user); };
    el.ondragend = () => { S.dragMove = null; $$('.room.drop-over', body).forEach((r) => r.classList.remove('drop-over')); mark('sidebar'); };
  });
  $$('.room', body).forEach((r) => {
    r.ondragover = (e) => { if (S.dragMove && S.dragMove.from !== r.dataset.room) { e.preventDefault(); r.classList.add('drop-over'); } };
    r.ondragleave = () => r.classList.remove('drop-over');
    r.ondrop = (e) => {
      e.preventDefault();
      r.classList.remove('drop-over');
      const m = S.dragMove; S.dragMove = null;
      const to = g.channels.find((c) => c.id === r.dataset.room);
      if (m && to && m.from !== to.id) moveToRoom(g, user(m.userId), m.from, to);
      mark('sidebar');
    };
  });
}

function channelMenu(g, channelId, e) {
  const ch = g.channels.find((c) => c.id === channelId);
  const admin = rank(g, S.me.id) >= 2;
  const silenced = mutedIds('mutedChannels').has(channelId);
  menu(e.clientX, e.clientY, [
    ...(ch.type === 'text' ? [{ label: silenced ? 'Reativar notificações' : 'Silenciar canal', icon: 'bell', run: () => toast(toggleSilence('mutedChannels', channelId) ? `#${ch.name} silenciado` : `#${ch.name} volta a avisar`) }] : []),
    ...(admin ? [{ label: 'Renomear', icon: 'edit', run: () => openRenameChannel(g, ch) }, '-'] : []),
    ...(admin ? [{ label: `Excluir ${ch.type === 'voice' ? 'canal de voz' : '#' + ch.name}`, icon: 'trash', danger: true, run: async () => {
      if (await confirmDialog('Excluir canal?', `"${ch.name}" ${ch.type === 'text' ? 'e todas as mensagens dele somem.' : 'some da lista.'}`, 'Excluir')) {
        if (engine.roomId === channelId) leaveVoice();
        net.emit('channel:delete', { guildId: g.id, channelId }, () => {});
      }
    } }] : []),
  ]);
}

function openRenameChannel(g, ch) {
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Renomear ${ch.type === 'voice' ? 'sala' : 'canal'}</h2></div>
      <div class="modal-body">
        <label class="field"><span>Nome</span><input name="name" maxlength="40" required value="${esc(ch.name)}"></label>
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">Salvar</button></div>
    </form>`);
  const input = $('[name=name]', m.el);
  setTimeout(() => input.select(), 40);
  $('[data-x]', m.el).onclick = () => m.close();
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const res = await net.request('channel:rename', { guildId: g.id, channelId: ch.id, name: input.value });
    if (!res.ok) return ($('.form-error', m.el).textContent = res.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : res.error);
    m.close();
  };
}

// ---------- voice + user panels ----------
function renderVoicePanel() {
  const el = $('#voice-panel');
  if (!engine.roomId) { el.hidden = true; return; }
  const r = roomLabel(engine.roomId);
  el.hidden = false;
  el.innerHTML = `
    <div class="vp-top">
      <div style="min-width:0">
        <div class="vp-status" data-vpstatus title="Problema na call? Clique pra mandar um relatório">Voz conectada ${S.voiceRtt ? `<small title="Atraso da voz${S.voiceRtt.relay ? ' (via relay)' : ''}${S.ping != null ? ` · servidor de mensagens: ${S.ping} ms` : ''}">${S.voiceRtt.rtt} ms</small>` : S.ping != null ? `<small title="Servidor de mensagens">${S.ping} ms</small>` : ''}</div>
        <div class="vp-room" data-goto>${esc(r.title)} / ${esc(r.sub)}</div>
      </div>
      ${guildOfChannel(engine.roomId) ? `<button class="icon-btn" data-summon title="Chamar a galera: avisa quem está online e fora da call">${icon('bell')}</button>` : ''}
      <button class="icon-btn on" data-leave title="Desconectar">${icon('hang')}</button>
    </div>
    ${music.state?.current ? `<div class="vp-music" title="${esc(music.state.current.title)} · pedido por ${esc(music.state.current.by)}">${icon('music')}<span>${esc(music.state.current.title)}</span><small>· ${esc(music.state.current.by)}</small></div>` : ''}
    <div class="vp-actions">
      <button class="btn ${engine.cam ? 'active' : ''}" data-cam>${icon(engine.cam ? 'video' : 'videoOff')}Câmera</button>
      <button class="btn ${engine.screen ? 'active' : ''}" data-screen>${icon('screen')}${engine.screen ? 'Live' : 'Tela'}</button>
      <button class="btn ${music.state?.current ? 'playing' : ''}" data-music title="Rádio do bando">${icon('music')}Rádio</button>
      ${guildOfChannel(engine.roomId) ? `<button class="btn" data-board title="Sons do bando (efeitos sonoros pra call)">${icon('board')}Sons</button>` : ''}
    </div>`;
  $('[data-goto]', el).onclick = () => go(r.g, r.c);
  $('[data-vpstatus]', el).onclick = (e) => menu(e.clientX, e.clientY, [{ label: 'Reportar problema na call', icon: 'flag', run: reportProblem }]);
  $('[data-leave]', el).onclick = leaveVoice;
  const summon = $('[data-summon]', el);
  if (summon) summon.onclick = summonFriends;
  $('[data-cam]', el).onclick = toggleCamera;
  $('[data-screen]', el).onclick = toggleScreen;
  $('[data-music]', el).onclick = openRadio;
  const board = $('[data-board]', el);
  if (board) board.onclick = () => openSoundboard(board);
}

function renderUserPanel() {
  const el = $('#user-panel');
  el.innerHTML = `
    ${avatar(S.me, { dot: true, sid: engine.roomId ? 'me' : null })}
    <div class="who" role="button" tabindex="0" title="Seu status: online ou invisível"><b>${esc(S.me.name)}</b><small>${meInvisible() ? '<span class="inv-tag">Invisível</span> · ' : ''}@${esc(S.me.username || '')}</small></div>
    <button class="icon-btn ${engine.muted ? 'on' : ''}" data-mute title="${engine.muted ? 'Desmutar' : 'Mutar'} (Ctrl+Shift+M)">${icon(engine.muted ? 'micOff' : 'mic')}</button>
    <button class="icon-btn ${engine.deafened ? 'on' : ''}" data-deaf title="${engine.deafened ? 'Voltar a ouvir' : 'Ensurdecer'} (Ctrl+Shift+D)">${icon(engine.deafened ? 'headOff' : 'head')}</button>
    <button class="icon-btn" data-settings title="Configurações">${icon('gear')}</button>`;
  $('[data-mute]', el).onclick = toggleMute;
  $('[data-deaf]', el).onclick = toggleDeafen;
  const av = $('.avatar', el);
  av.style.cursor = 'pointer'; av.title = 'Seu perfil (foto, nome, cor)';
  av.onclick = () => openSettings('conta');
  // Name/username opens the status choice (Online / Invisível); the avatar still opens the profile.
  const who = $('.who', el);
  who.style.cursor = 'pointer';
  // menu() keeps it inside the window, so at the bottom it opens upward over the panel.
  who.onclick = (e) => statusMenu(e.clientX, e.clientY);
  who.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const r = who.getBoundingClientRect(); statusMenu(r.left, r.top); } };
  $('[data-settings]', el).onclick = () => openSettings();
}

function toggleMute() {
  if (S.serverMuted && engine.muted) return toast('Um moderador te silenciou nesta call', true);
  if (engine.roomId && !engine.mic && engine.muted) return toast('Sem microfone nessa call', true);
  engine.setMuted(!engine.muted);
  LS.set('muted', engine.muted); LS.set('deafened', engine.deafened);
  engine.muted ? sound.mute() : sound.unmute();
  mark('user', 'voicepanel', 'stage');
}
function toggleDeafen() {
  engine.setDeafened(!engine.deafened);
  // The moderator lifted the mute while we were deafened: undo that forced mute now.
  if (!engine.deafened && S.modForcedMute && !S.serverMuted) releaseModMute();
  LS.set('muted', engine.muted); LS.set('deafened', engine.deafened);
  engine.deafened ? sound.deafen() : sound.undeafen();
  musicVolume();
  watchVolume();
  mark('user', 'voicepanel', 'stage');
}

// Undo a moderator mute only if it was what muted the mic; never undeafen (setMuted(false) does).
function releaseModMute() {
  if (S.modForcedMute && engine.deafened) return; // kept: toggleDeafen releases it on undeafen
  if (S.modForcedMute && engine.muted) engine.setMuted(false);
  S.modForcedMute = false;
}
// Resolves true once in the room (or already there), false if the join failed.
async function joinVoice(roomId, { quiet } = {}) {
  S.callSeq = (S.callSeq || 0) + 1; // a new call session: the call report's per-minute log starts over
  if (engine.roomId === roomId) return true;
  if (engine.roomId) { stopMusic(); resetWatch(); resetGame(); mark('stage'); } // switching rooms: the old room's radio and video must not follow
  // A moderator mute belongs to the old room; if the new room still has it, voice:update re-sets it.
  releaseModMute();
  S.serverMuted = false;
  try {
    await engine.join(roomId);
    if (engine.roomId !== roomId) return false; // left or kicked while the join reply was on its way
    if (!quiet) sound.join();
    loadMusic(roomId);
    loadWatch(roomId);
    loadGame(roomId);
    S.focusKey = null;
    return true;
  } catch (e) {
    if (!engine.roomId) stopMusic(); // join failed after leaving the old room
    toast(e.message || 'Não deu pra entrar na call', true);
    return false;
  } finally {
    mark('main', 'sidebar', 'voicepanel', 'rail', 'user');
  }
}

// A moderator moved me to another room of the bando (plan mover-call.md): change rooms the same way a
// click does, then confirm to the server, which only then tells the moderator "movido". A newer move
// that arrives while this one is joining wins; the older one doesn't confirm.
let lastMoveId = null;
net.on('voice:moved', async ({ moveId, roomId, guildId, room, by }) => {
  lastMoveId = moveId;
  const wasViewing = S.view.c && S.view.c === engine.roomId;
  const ok = await joinVoice(roomId, { quiet: true });
  if (moveId !== lastMoveId) return;
  net.emit('voice:moved:ack', { moveId, ok: ok && engine.roomId === roomId, error: ok ? undefined : 'Não deu pra entrar na sala nova' });
  if (!ok) return;
  if (wasViewing && guildId) go(guildId, roomId);
  sound.join();
  toast(`${by?.name || 'Um moderador'} te moveu pra ${room || 'outra sala'}`);
});
async function leaveVoice() {
  if (!engine.roomId) return;
  S.callSeq = (S.callSeq || 0) + 1;
  await engine.leave();
  disposeStageTiles();
  S.screenBy.clear();
  S.watchVia.clear(); S.decodeWatch.clear(); S.sfuPulling.clear(); // engine.leave() dropped the watch set; S.watching stays (rejoin resumes it)
  releaseModMute();
  S.serverMuted = false; // same as voice:kicked: a moderator mute doesn't follow you out of the call
  sound.leave();
  S.focusKey = null;
  stopMusic();
  resetWatch();
  resetGame();
  mark('main', 'sidebar', 'voicepanel', 'rail', 'user');
}
function cameraError(e) {
  return {
    NotAllowedError: 'O Windows bloqueou a câmera. Libere em Configurações do Windows → Privacidade → Câmera.',
    NotReadableError: 'A câmera está ocupada por outro app (Zoom, Discord, OBS…). Feche ele e tente de novo.',
    NotFoundError: 'Nenhuma câmera encontrada.',
    OverconstrainedError: 'Essa câmera não aceitou o formato. Tente outra da lista.',
  }[e?.name] || 'Não deu pra abrir a câmera.';
}
async function toggleCamera() {
  if (engine.cam) { engine.stopCamera(); return sound.camOff(); }
  // First time (or the saved camera is gone): show the picker. Otherwise turn it on straight away.
  let cams = [];
  try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch {}
  const saved = engine.settings.camId;
  if (!saved || !cams.some((c) => c.deviceId === saved)) return openCameraPicker(true);
  if (camOpening) return; // a second click while the device opens would stack a second stream
  camOpening = true;
  try { await engine.startCamera(saved); sound.cam(); }
  catch (e) { toast(cameraError(e), true); openCameraPicker(true); }
  finally { camOpening = false; }
}
let camOpening = false;

// Camera picker with live preview. Lists every camera Windows/macOS sees, including phone apps
// (Iriun, DroidCam, Camo) and OBS Virtual Camera; refreshes when one is plugged in or started.
async function openCameraPicker(turnOn) {
  // gen invalidates opens still in flight (closing the picker or picking another camera), so a
  // late stream is stopped instead of staying alive on a detached <video>.
  let preview = null, chosen = engine.settings.camId || '', closed = false, gen = 0;
  const stopPreview = () => { gen++; preview?.getTracks().forEach((t) => t.stop()); preview = null; };
  const m = modal(`
    <div class="modal-head"><h2>Câmera</h2><p>Escolha a câmera. App de celular (Iriun, DroidCam) aparece aqui quando está aberto no PC e no celular.</p></div>
    <div class="modal-body">
      <div class="cam-preview"><video autoplay playsinline muted></video><span class="muted" data-cam-msg>Abrindo…</span></div>
      <div class="cam-list" data-cams></div>
      <button class="btn ghost" data-refresh style="align-self:flex-start">Procurar câmeras de novo</button>
    </div>
    <div class="modal-foot"><button class="btn ghost" data-x>Cancelar</button><button class="btn primary" data-go>${icon('video')}${turnOn ? 'Ligar câmera' : 'Usar esta'}</button></div>`,
  { onClose: () => { closed = true; stopPreview(); navigator.mediaDevices.removeEventListener('devicechange', refresh); } });
  const video = $('video', m.el), msg = $('[data-cam-msg]', m.el), list = $('[data-cams]', m.el);
  const show = async () => {
    stopPreview();
    const my = gen;
    msg.textContent = 'Abrindo…'; msg.hidden = false; video.srcObject = null;
    try {
      const s = await VoiceEngine.openCamera(chosen);
      if (closed || my !== gen) { s.getTracks().forEach((t) => t.stop()); return; }
      preview = s;
      video.srcObject = preview;
      msg.hidden = true;
      const label = preview.getVideoTracks()[0]?.label;
      if (!chosen && label) {
        const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        if (closed || my !== gen) return;
        chosen = all.find((d) => d.label === label)?.deviceId || ''; draw(all);
      }
    } catch (e) { if (!closed && my === gen) msg.textContent = cameraError(e); }
  };
  const draw = (cams) => {
    list.innerHTML = cams.length
      ? cams.map((c, i) => {
        const name = c.label || `Câmera ${i + 1}`;
        const tag = /iriun|droidcam|camo|epoccam|ivcam/i.test(name) ? 'celular' : /obs|virtual/i.test(name) ? 'virtual' : '';
        return `<button class="cam-item ${c.deviceId === chosen ? 'on' : ''}" data-id="${esc(c.deviceId)}">${icon('video')}<span>${esc(name)}</span>${tag ? `<small class="cam-tag">${tag}</small>` : ''}</button>`;
      }).join('')
      : `<p class="muted">Nenhuma câmera encontrada.<br><b>Iriun:</b> abra o Iriun no PC e no celular, na mesma rede Wi-Fi, e clique em "Procurar câmeras de novo".</p>`;
    $$('[data-id]', list).forEach((b) => (b.onclick = () => { chosen = b.dataset.id; draw(cams); show(); }));
  };
  async function refresh() {
    let cams = [];
    try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch {}
    if (chosen && !cams.some((c) => c.deviceId === chosen)) chosen = cams[0]?.deviceId || '';
    if (!chosen && cams[0]?.deviceId) chosen = cams[0].deviceId;
    draw(cams);
    return cams;
  }
  navigator.mediaDevices.addEventListener('devicechange', refresh);
  $('[data-refresh]', m.el).onclick = async () => { await refresh(); show(); };
  $('[data-x]', m.el).onclick = () => m.close();
  $('[data-go]', m.el).onclick = async () => {
    engine.settings.camId = chosen;
    saveVoiceSettings();
    stopPreview();
    m.close();
    if (!turnOn && !engine.cam) return toast('Câmera escolhida');
    try {
      if (engine.cam) engine.stopCamera();
      if (engine.roomId) { await engine.startCamera(chosen); sound.cam(); }
    } catch (e) { toast(cameraError(e), true); }
  };
  await refresh();
  show();
}
// While live the button opens the live panel (switch screen, quality, stop) instead of stopping.
function toggleScreen() { openScreenPicker(); }
function stopLive() { engine.stopScreen(); sound.liveStop(); }

// ---------- main area ----------
let mainMode = null; // key describing what's mounted, to avoid tearing down chat on unrelated renders
function renderMain() {
  const main = $('#main');
  // Any view that replaced the message box: let go of its encrypted images (they were still observed).
  queueMicrotask(() => { if (sealedObs && !sealedObs.root?.isConnected) { sealedObs.disconnect(); sealedObs = null; } });
  const { g, c } = S.view;
  if (g === 'home' && !c) { mainMode = 'people'; return renderPeople(main); }
  if (g === 'home') {
    const dm = S.dms.get(c);
    if (!dm) return go('home');
    const other = dmOther(dm);
    const key = 'dm:' + c + ':' + (engine.roomId === c ? 'call' : '') + ((S.voice[c] || []).length ? 'live' : '');
    if (mainMode !== key) { mainMode = key; mountChat(main, c, { dm, other }); }
    else refreshChatHead(c, { dm, other });
    if (engine.roomId === c) renderStage();
    return;
  }
  const guild = S.guilds.get(g);
  const ch = guild?.channels.find((x) => x.id === c);
  if (!ch) {
    mainMode = 'empty';
    main.innerHTML = `<div class="home-empty"><h2>Sem canais aqui</h2><p>O dono do bando ainda não criou nenhum canal de texto.</p></div>`;
    return;
  }
  if (ch.type === 'voice') {
    const key = 'voice:' + c + ':' + (engine.roomId === c ? 'in' : 'out');
    if (engine.roomId === c) {
      if (mainMode !== key) { mainMode = key; mountStage(main, ch); }
      renderStage();
    } else {
      mainMode = key;
      renderLobby(main, guild, ch);
    }
    return;
  }
  const key = 'text:' + c;
  if (mainMode !== key) { mainMode = key; mountChat(main, c, { channel: ch, guild }); }
}

function renderPeople(main) {
  const ids = new Set();
  for (const g of S.guilds.values()) g.members.forEach((m) => ids.add(m));
  for (const d of S.dms.values()) d.members.forEach((m) => ids.add(m));
  ids.delete(S.me.id);
  const people = [...ids].map(user).sort((a, b) => (S.online.has(b.id) - S.online.has(a.id)) || a.name.localeCompare(b.name));
  if (!S.guilds.size) {
    main.innerHTML = `<div class="home-empty">
      <h2>Bora montar o bando</h2>
      <p>Crie um bando pra sua galera ou entre com o código que te mandaram.</p>
      <div class="home-actions"><button class="btn primary big" data-create>Criar bando</button><button class="btn big" data-join>Tenho um código</button></div>
    </div>`;
    $('[data-create]', main).onclick = () => openCreateGuild();
    $('[data-join]', main).onclick = () => openJoinGuild();
    return;
  }
  const on = people.filter((u) => S.online.has(u.id));
  const row = (u) => `<div class="person">${avatar(u, { dot: true })}<div class="who"><b>${esc(u.name)}</b><small>${S.online.has(u.id) ? (u.status ? esc(u.status) : 'Online') : 'Offline'} · @${esc(u.username || '')}</small></div>
    <button class="icon-btn" data-msg="${u.id}" title="Mensagem">${icon('chat')}</button><button class="icon-btn" data-call="${u.id}" title="Ligar">${icon('phone')}</button></div>`;
  main.innerHTML = `
    <header class="main-head"><h3>${icon('users')}Pessoas</h3><span class="sub">${on.length} online</span></header>
    <div class="people">
      ${people.length ? `<span class="label">Online — ${on.length}</span>${on.map(row).join('')}
      <h4 class="label">Todos — ${people.length}</h4>${people.filter((u) => !S.online.has(u.id)).map(row).join('')}` : '<p class="muted">Ainda não tem ninguém nos seus bandos. Manda o convite pra galera.</p>'}
    </div>`;
  $$('[data-msg]', main).forEach((b) => (b.onclick = () => openDM(b.dataset.msg)));
  $$('[data-call]', main).forEach((b) => (b.onclick = () => openDM(b.dataset.call, true)));
}

async function openDM(userId, call) {
  const res = await net.request('dm:open', { userId });
  if (!res.ok) return toast(res.error, true);
  S.dms.set(res.dm.id, res.dm);
  go('home', res.dm.id);
  if (call) joinVoice(res.dm.id);
}

function renderLobby(main, guild, ch) {
  const list = S.voice[ch.id] || [];
  main.innerHTML = `
    <header class="main-head"><h3>${icon('volume')}${esc(ch.name)}</h3></header>
    <div class="lobby"><div>
      ${list.length ? `<div class="faces">${list.map((p) => avatar(user(p.userId))).join('')}</div>` : ''}
      <h2>${esc(ch.name)}</h2>
      <p>${list.length ? `${list.map((p) => esc(user(p.userId).name)).join(', ')} ${list.length > 1 ? 'estão' : 'está'} aqui` : 'Ninguém na call ainda'}</p>
      <button class="btn primary big" data-join>${icon('phone')}Entrar na call</button>
    </div></div>`;
  $('[data-join]', main).onclick = () => joinVoice(ch.id);
}

// ---------- chat ----------
function chatHeadHTML(channelId, ctx) {
  if (ctx.dm) {
    const inCall = (S.voice[channelId] || []).length;
    const joined = engine.roomId === channelId;
    const changed = sealBlocked(channelId) === 'changed';
    const prot = changed
      ? `<button class="e2e-tag" data-safety title="A chave de ${esc(ctx.other.name)} não é a mesma de antes. Clique e confira o código de segurança antes de mandar algo.">${icon('lock')}Chave mudou</button>`
      : sealTarget(channelId)
      ? `<button class="e2e-tag on" data-safety title="Só você e ${esc(ctx.other.name)} conseguem ler. Clique pra ver o código de segurança.">${icon('lock')}Protegida</button>`
      : !e2e.ready() ? `<button class="e2e-tag" data-unlock title="Digite sua senha pra proteger e ler as conversas privadas neste PC">${icon('lock')}Proteger</button>`
      : `<span class="e2e-tag off" title="${esc(ctx.other.name)} ainda usa uma versão do Bando sem proteção. As mensagens vão sem criptografia de ponta a ponta.">Sem proteção: ${esc(ctx.other.name)} precisa atualizar</span>`;
    return `${avatar(ctx.other, { dot: true })}<h3>${esc(ctx.other.name)}</h3><span class="sub">${S.online.has(ctx.other.id) ? 'online' : 'offline'}</span>${prot}<span class="spacer"></span>
      ${joined ? '' : `<button class="btn ${inCall ? 'primary' : ''}" data-call>${icon('phone')}${inCall ? 'Entrar na chamada' : 'Ligar'}</button>`}`;
  }
  return `<h3>${icon('hash')}${esc(ctx.channel.name)}</h3><span class="sub">${esc(ctx.guild.name)}</span>`;
}
function refreshChatHead(channelId, ctx) {
  const head = $('#main .main-head');
  if (!head) return;
  head.innerHTML = chatHeadHTML(channelId, ctx);
  const b = $('[data-call]', head);
  if (b) b.onclick = () => joinVoice(channelId);
  const u = $('[data-unlock]', head);
  if (u) u.onclick = () => askUnlock(true);
  const sf = $('[data-safety]', head);
  if (sf) sf.onclick = async () => {
    const code = await e2e.safetyCode(e2e.myPub(), ctx.other.pub);
    const changed = sealBlocked(channelId) === 'changed';
    const m = modal(`<div class="modal-head"><h2>Conversa protegida</h2><p>Só você e ${esc(ctx.other.name)} conseguem ler estas mensagens e anexos. Nem o servidor do Bando lê.</p></div>
      <div class="field"><span>Código de segurança</span><b class="safety-code">${esc(code)}</b></div>
      <p class="muted">Quer ter certeza absoluta? Compare este código com o de ${esc(ctx.other.name)} (por ligação ou pessoalmente). Se for igual nos dois PCs, ninguém está no meio.</p>
      ${changed ? `<p class="form-error">A chave de ${esc(ctx.other.name)} mudou desde a última conversa. Só confirme se o código for igual no PC dele(a).</p>` : ''}
      <div class="modal-foot">${changed ? '<button class="btn ghost" data-x>Fechar</button><button class="btn primary" data-trust>Conferi, é igual</button>' : '<button class="btn primary" data-x>Fechar</button>'}</div>`);
    $('[data-x]', m.el).onclick = () => m.close();
    // The only way to accept a changed key: the person compared the codes.
    const tr = $('[data-trust]', m.el);
    if (tr) tr.onclick = () => { LS.set(pinKey(ctx.other.id), ctx.other.pub); m.close(); refreshChatHead(channelId, ctx); };
  };
}

function mountChat(main, channelId, ctx) {
  disposeStageTiles(); // a DM call's stage (if any) is rebuilt below
  const callHere = ctx.dm && engine.roomId === channelId;
  main.innerHTML = `
    <header class="main-head"></header>
    ${callHere ? '<div class="stage in-dm" id="stage"><div class="stage-grid"></div><div class="stage-controls"></div></div>' : ''}
    <div class="messages" id="messages"></div>
    <div class="composer-wrap">
      <div class="cmd-pop" id="cmd-pop" hidden></div>
      <div id="composer-extras"></div>
      <div class="composer">
        <button class="icon-btn" data-attach title="Anexar arquivo">${icon('clip')}</button>
        <textarea id="composer" rows="1" placeholder="Mensagem ${ctx.dm ? (sealTarget(channelId) ? 'protegida ' : '') + 'para ' + esc(ctx.other.name) : 'em #' + esc(ctx.channel.name)} · / pra comandos"></textarea>
        <button class="icon-btn" data-emoji title="Emojis, emotes e figurinhas">${icon('smile')}</button>
        <button class="icon-btn" data-send title="Enviar">${icon('send')}</button>
      </div>
    </div>
    <div class="typing" id="typing"></div>
    <input type="file" id="file-input" multiple hidden>`;
  refreshChatHead(channelId, ctx);
  if (callHere) setupStageControls();

  const ta = $('#composer');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, innerHeight * 0.4) + 'px'; };
  let lastTyping = 0;
  ta.addEventListener('input', () => {
    grow();
    updateCmdPop(ta);
    // Invisible: no "digitando…" (the server drops it too).
    if (ta.value && !meInvisible() && Date.now() - lastTyping > 3000) { lastTyping = Date.now(); net.emit('typing', { channelId }); }
  });
  ta.addEventListener('keydown', (e) => {
    if (cmdPopKey(e, ta)) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(channelId); }
    if (e.key === 'ArrowUp' && !ta.value) {
      const mine = (S.msgs.get(channelId)?.list || []).filter((m) => m.authorId === S.me.id).pop();
      if (mine) { e.preventDefault(); startEdit(mine); }
    }
  });
  ta.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  $('[data-send]', main).onclick = () => sendMessage(channelId);
  $('[data-emoji]', main).onclick = (e) => openPicker(e.currentTarget, {
    guild: ctx.guild,
    onEmoji: (emo) => insertAtCursor(ta, emo),
    onEmote: (em) => insertAtCursor(ta, `:${em.name}: `),
    onSticker: async (st) => { const r = await net.request('msg:send', { channelId, sticker: st.id, content: '' }); if (!r.ok) toast(r.error || 'Não enviou', true); },
  });
  $('[data-attach]', main).onclick = () => $('#file-input').click();
  $('#file-input').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };

  let dragDepth = 0;
  main.ondragenter = (e) => { if (!e.dataTransfer?.types.includes('Files')) return; dragDepth++; if (!$('.drop-hint', main)) main.insertAdjacentHTML('beforeend', '<div class="drop-hint">Solta pra enviar</div>'); };
  main.ondragleave = () => { if (--dragDepth <= 0) { dragDepth = 0; $('.drop-hint', main)?.remove(); } };
  main.ondragover = (e) => e.preventDefault();
  main.ondrop = (e) => { e.preventDefault(); dragDepth = 0; $('.drop-hint', main)?.remove(); addFiles([...(e.dataTransfer?.files || [])]); };

  $('#messages').addEventListener('scroll', (e) => {
    if (e.target.scrollTop < 80) loadOlder(channelId);
  });

  renderComposerExtras();
  renderTyping();
  const st = S.msgs.get(channelId);
  if (st?.loaded) renderMessages();
  else loadHistory(channelId);
  ta.focus();
}

async function loadHistory(channelId) {
  S.msgs.set(channelId, { list: [], more: false, loaded: false, loading: true });
  $('#messages').innerHTML = '';
  const res = await net.request('msg:history', { channelId });
  if (!res.ok) return;
  await openAll(res.messages);
  S.msgs.set(channelId, { list: res.messages, more: res.more, loaded: true });
  if (S.view.c === channelId) renderMessages();
}

async function loadOlder(channelId) {
  const st = S.msgs.get(channelId);
  if (!st?.loaded || !st.more || st.loading || !st.list.length) return;
  st.loading = true;
  const res = await net.request('msg:history', { channelId, before: st.list[0].ts });
  if (res.ok) await openAll(res.messages);
  st.loading = false;
  if (!res.ok) return;
  st.list = [...res.messages, ...st.list];
  st.more = res.more;
  if (S.view.c === channelId) renderMessages({ keepBottomOffset: true });
}

const isFirst = (m, prev) => !prev || prev.authorId !== m.authorId || m.ts - prev.ts > 5 * 60 * 1000 || !!m.replyTo;

function fmt(text, guild) {
  const keep = [];
  const stash = (h) => `\u0000${keep.push(h) - 1}\u0000`;
  let s = esc(text);
  const emotes = guild?.media?.emote || [];
  if (emotes.length) s = s.replace(/:([a-z0-9_]{2,32}):/g, (all, name) => { const em = emotes.find((x) => x.name === name); return em ? stash(`<img class="emote" src="${esc(S.server + em.url)}" alt=":${name}:" title=":${name}:">`) : all; });
  s = s.replace(/```(?:[a-z]+\n)?([\s\S]*?)```/g, (_, c) => stash(`<pre>${c.replace(/^\n/, '')}</pre>`));
  s = s.replace(/`([^`\n]+)`/g, (_, c) => stash(`<code>${c}</code>`));
  s = s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (u) => stash(`<a href="${u}" target="_blank">${u}</a>`));
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/~~(.+?)~~/g, '<s>$1</s>');
  s = s.replace(/@([a-z0-9_.]{3,20})/gi, (all, name) => [...S.users.values()].some((u) => u.username === name.toLowerCase()) ? `<b style="color:var(--accent)">${all}</b>` : all);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}

// ---------- protected DMs (see e2e.js) ----------
// The other person's public key when this DM can be protected right now (both apps ready).
function sealTarget(channelId) {
  const dm = S.dms.get(channelId);
  if (!dm || !e2e.ready()) return null;
  return dmOther(dm)?.pub || null;
}
// Trust on first use: remember the other person's key on this PC. A different key later (the
// server could swap it to sit in the middle) blocks sending until the safety code is checked.
const pinKey = (otherId) => 'e2ePin:' + S.me.id + ':' + otherId;
function pinCheck(other) {
  if (!other?.pub) return 'none';
  const pinned = LS.get(pinKey(other.id), null);
  if (!pinned) { LS.set(pinKey(other.id), other.pub); return 'ok'; }
  return pinned === other.pub ? 'ok' : 'changed';
}
// Why this DM must not be sent right now, or null. Never fall back to plain text for a DM whose
// other person has a key: 'locked' = our key isn't open on this PC, 'changed' = their key changed.
function sealBlocked(channelId) {
  const dm = S.dms.get(channelId);
  const other = dm && dmOther(dm);
  if (!other?.pub) return null;
  if (!e2e.ready()) return 'locked';
  return pinCheck(other) === 'changed' ? 'changed' : null;
}
function sealBlockedToast(channelId, why, what) {
  if (why === 'locked') { toast(`Abra suas conversas protegidas (senha) pra ${what} nesta conversa`, true); askUnlock(true); return; }
  const other = dmOther(S.dms.get(channelId));
  toast(`A chave de ${other.name} mudou. Confira o código de segurança (cadeado no topo) antes de ${what}.`, true);
}
// Decrypted attachment list comes from the other app: keep only well-formed entries (a bad one
// would throw on every render of this DM). 10 = the server's per-message cap.
const safeAtt = (list) => (Array.isArray(list) ? list : [])
  .filter((a) => a && typeof a === 'object' && typeof a.url === 'string').slice(0, 10)
  .map((a) => ({ url: a.url, name: String(a.name || 'arquivo').slice(0, 200), type: String(a.type || ''), size: Number(a.size) || 0, ...(typeof a.iv === 'string' ? { iv: a.iv } : {}) }));
async function openMsg(m) {
  if (!m?.enc || m.opened) return m;
  if (!e2e.ready()) { Object.assign(m, { locked: true, content: '', attachments: [] }); return m; }
  try {
    const body = await e2e.open(m.channelId, m.enc, m.authorId === S.me.id);
    // The shown author comes from the server's plain envelope, not the ciphertext: flag (don't
    // reject, old keys still read) a message whose keys aren't this DM's current pair.
    const dm = S.dms.get(m.channelId), mine = m.authorId === S.me.id;
    const other = dm ? dmOther(dm)?.pub : null;
    const sender = mine ? e2e.myPub() : other, recip = mine ? other : e2e.myPub();
    const keyMismatch = !!dm && (!!sender && !!recip && (m.enc.from !== sender || m.enc.to !== recip));
    Object.assign(m, { content: String(body.content || ''), attachments: safeAtt(body.attachments), opened: true, locked: false, broken: false, keyMismatch });
  } catch { Object.assign(m, { broken: true, locked: false, content: '', attachments: [] }); }
  return m;
}
const openAll = (list) => Promise.all(list.map(openMsg));
const sealedFiles = new Map(); // url -> Promise<object URL>
// Opening a DM must not download and decrypt its whole history at once (15 MB files add up):
// pictures load when scrolled near, video/audio/files on the first click, at most 3 at a time.
function hydrateSealed(el) {
  for (const n of $$('[data-sealed]', el)) {
    const url = n.dataset.sealed;
    n.removeAttribute('data-sealed');
    n.dataset.sealedUrl = url;
    if (sealedSrc.has(url)) sealedShow(n); // already opened: no new download
    else if (n.tagName === 'IMG') sealedIO().observe(n);
    else if (n.tagName === 'A') n.onclick = (e) => {
      if (n.dataset.ready) return; // decrypted: the browser downloads it
      e.preventDefault();
      if (n._loading) return;
      n._loading = true;
      sealedShow(n).then((ok) => { n._loading = false; if (ok) n.click(); });
    };
    else {
      n.title = 'Clique pra carregar';
      const load = () => {
        n.removeEventListener('pointerdown', load); n.removeEventListener('play', load);
        sealedShow(n).then((ok) => ok && n.play?.().catch(() => {}));
      };
      n.addEventListener('pointerdown', load); n.addEventListener('play', load);
    }
  }
  setTimeout(sealedTrim, 0); // after this pass has set the src values
}
// Rooted at the scrolling message box (so the 400px margin preloads ahead of the scroll), and
// rebuilt when the chat is re-mounted: disconnecting drops the old, detached nodes with it.
let sealedObs = null;
const sealedIO = () => {
  const root = $('#messages');
  if (sealedObs && sealedObs.root === root) return sealedObs;
  sealedObs?.disconnect();
  const obs = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { obs.unobserve(e.target); sealedShow(e.target); }
  }, { root, rootMargin: '400px' });
  return (sealedObs = obs);
};
let sealedActive = 0;
const sealedQueue = [];
function sealedGate(fn) {
  return new Promise((res, rej) => {
    // Each finish starts the next one and re-runs the trim (a file still opening can't be trimmed).
    const run = () => { sealedActive++; fn().then(res, rej).finally(() => { sealedActive--; sealedQueue.shift()?.(); sealedTrim(); }); };
    sealedActive < 3 ? run() : sealedQueue.push(run);
  });
}
// Download + decrypt one attachment node; resolves true once its src/href is set.
function sealedShow(n) {
  const { sealedUrl: url, iv, mime, k } = n.dataset;
  const [dmId, pub] = k.split('|');
  if (!sealedFiles.has(url)) {
    sealedFiles.set(url, sealedGate(() => fetch(S.server + url)
      .then((r) => {
        if (!r.ok) throw new Error('arquivo');
        // The sender's declared size is inside the ciphertext and can lie; the server's can't.
        if (+r.headers.get('content-length') > MAX_OLD_UPLOAD + 4096) throw new Error('grande demais');
        return r.arrayBuffer();
      })
      .then((b) => e2e.openFile(dmId, pub, iv, b))
      .then((pt) => { const u = URL.createObjectURL(new Blob([pt], { type: mime || 'application/octet-stream' })); sealedSrc.set(url, u); return u; })));
    sealedFiles.get(url).catch(() => sealedFiles.delete(url));
  }
  return sealedTouch(url).then((src) => { if (n.tagName === 'A') n.href = src; else n.src = src; n.dataset.ready = '1'; n.title = ''; return true; })
    .catch(() => { n.classList.add('sealed-bad'); n.title = 'Não deu pra abrir o anexo'; return false; });
}
// Decrypted attachments are blob URLs held in memory: keep only the most recent ones (LRU).
const SEALED_MAX = 40;
function sealedTouch(url) { const p = sealedFiles.get(url); sealedFiles.delete(url); sealedFiles.set(url, p); return p; }
// Only files no longer on screen (and already opened) leave the cache: dropping one still shown
// made every re-render download and decrypt it again, and its old URL could never be revoked.
const sealedSrc = new Map(); // url -> object URL once opened
function sealedTrim() {
  if (sealedFiles.size <= SEALED_MAX) return;
  const used = new Set([...document.querySelectorAll('img,video,audio,a')].map((n) => n.src || n.href));
  for (const url of [...sealedFiles.keys()]) {
    if (sealedFiles.size <= SEALED_MAX) break;
    const src = sealedSrc.get(url);
    if (!src || used.has(src)) continue; // still opening, or on screen
    sealedFiles.delete(url); sealedSrc.delete(url); URL.revokeObjectURL(src);
  }
}

// After sign-in: open (or create) this account's DM key. With the password in hand it's silent;
// a token sign-in uses the copy on this PC, or asks once.
async function e2eStart(res, password) {
  S.keyBox = res.keyBox || null;
  try {
    if (password) return await e2eUnlock(password);
    if (await e2e.loadSaved(S.me.id, S.me.pub)) return reopenSealed();
    if (unlockDismissed || LS.get('e2eSkip', 0) > Date.now()) return;
    setTimeout(() => askUnlock(false), 1500);
  } catch (e) { console.warn('e2e', e); }
}
async function e2eUnlock(password) {
  const made = await e2e.unlock(S.me.id, password, S.keyBox);
  if (made) {
    const r = await net.request('e2e:setup', { ...made, auth: await e2e.authKey(S.me.username, password) });
    if (r.ok) { S.me = r.me; S.users.set(r.me.id, r.me); S.keyBox = made.box; }
    else if (r.box) { S.keyBox = r.box; await e2e.unlock(S.me.id, password, r.box); } // another PC set it up first
    // Drop the unregistered key too, so the next start doesn't trust a key the server never got.
    else { e2e.lock(); await e2e.forgetLocal(S.me.id); throw new Error(r.error || 'Não deu pra ativar'); }
  }
  reopenSealed();
}
function reopenSealed() {
  const all = [];
  for (const st of S.msgs.values()) for (const m of st.list) if (m.enc && !m.opened) all.push(openMsg(m));
  Promise.all(all).then(() => { if (S.view.c && S.msgs.get(S.view.c)?.loaded) renderMessages({ keepScroll: true }); mark('main'); });
}
let unlockOpen = false, unlockDismissed = false; // 'Agora não' holds until the app restarts
function askUnlock(fromClick) {
  if (unlockOpen || e2e.ready() || !S.me) return;
  unlockOpen = true;
  const fresh = !S.keyBox;
  const m = modal(`
    <div class="modal-head"><h2>${fresh ? 'Proteger suas conversas privadas' : 'Abrir suas conversas protegidas'}</h2>
      <p>${fresh ? 'Com isso, só você e a outra pessoa leem as conversas privadas e os anexos. Nem o servidor do Bando consegue ler. Digite sua senha pra ativar.' : 'Digite sua senha pra ler as conversas protegidas neste PC. É só desta vez.'}</p></div>
    <label class="field"><span>Sua senha</span><input type="password" data-pw autocomplete="current-password"></label>
    ${fresh ? '<p class="muted">Importante: se esquecer a senha, as conversas protegidas não têm como voltar.</p>' : ''}
    <p class="form-error" data-err role="alert"></p>
    <div class="modal-foot"><button class="btn ghost" data-x>Agora não</button><button class="btn primary" data-ok>${fresh ? 'Ativar' : 'Abrir'}</button></div>`,
  { onClose: () => { unlockOpen = false; } });
  const go = async () => {
    const pw = $('[data-pw]', m.el).value;
    if (!pw) return;
    const btn = $('[data-ok]', m.el);
    btn.disabled = true;
    try {
      // Confirm with the server first: a typo here would lock the conversations under a wrong password.
      const auth = await e2e.authKey(S.me.username, pw);
      let r = await net.request('auth:check', { auth });
      if (r.needPassword) r = await net.request('auth:check', { auth, password: pw });
      if (!r.ok) throw new Error(r.error || 'Senha errada');
      await e2eUnlock(pw);
      m.close();
      toast(fresh ? 'Conversas privadas protegidas' : 'Conversas protegidas abertas');
    } catch (e) { btn.disabled = false; $('[data-err]', m.el).textContent = e.message || 'Não deu certo'; }
  };
  $('[data-x]', m.el).onclick = () => { unlockDismissed = true; if (!fromClick) LS.set('e2eSkip', Date.now() + 86400000); m.close(); };
  $('[data-ok]', m.el).onclick = go;
  $('[data-pw]', m.el).onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

function attachmentsHTML(list, m) {
  if (!list?.length) return '';
  return `<div class="attachments">${list.map((a) => {
    if (a.iv && m?.enc) {
      // Protected file: downloaded and opened here (hydrateSealed), never readable on the server.
      const k = esc(m.channelId + '|' + e2e.otherPub(m.enc, m.authorId === S.me.id));
      const sa = `data-sealed="${esc(a.url)}" data-iv="${esc(a.iv)}" data-mime="${esc(a.type || '')}" data-k="${k}"`;
      const type = String(a.type || '');
      if (type.startsWith('image/')) return `<img ${sa} alt="${esc(a.name)}" data-zoom>`;
      if (type.startsWith('video/')) return `<video ${sa} controls preload="metadata"></video>`;
      if (type.startsWith('audio/')) return `<audio ${sa} controls preload="none"></audio>`;
      return `<a class="file-chip" ${sa} href="#" download="${esc(a.name)}">${icon('lock')}<span>${esc(a.name)}<br><small>${fmtSize(a.size)}</small></span></a>`;
    }
    const url = esc(S.server + a.url), t = String(a?.type || '');
    if (t.startsWith('image/')) return `<img src="${url}" alt="${esc(a.name)}" loading="lazy" data-zoom>`;
    if (t.startsWith('video/')) return `<video src="${url}" controls preload="metadata"></video>`;
    if (t.startsWith('audio/')) return `<audio src="${url}" controls preload="none"></audio>`;
    return `<a class="file-chip" href="${url}" target="_blank" download>${icon('clip')}<span>${esc(a.name)}<br><small>${fmtSize(a.size)}</small></span></a>`;
  }).join('')}</div>`;
}

function messageHTML(m, prev) {
  const u = user(m.authorId);
  const first = isFirst(m, prev);
  const mine = m.authorId === S.me.id;
  const g = guildOfChannel(m.channelId);
  const canDelete = mine || (g && rank(g, S.me.id) >= 1 && rank(g, S.me.id) > rank(g, m.authorId));
  const mention = S.me.username && new RegExp(`@${S.me.username.replace(/\./g, '\\.')}\\b`, 'i').test(m.content);
  let ref = '';
  if (m.replyTo) {
    const r = S.msgs.get(m.channelId)?.list.find((x) => x.id === m.replyTo);
    ref = `<div class="reply-ref" data-jump="${m.replyTo}">${r ? `<b>${esc(user(r.authorId).name)}</b> ${esc((r.content || '📎 anexo').slice(0, 120))}` : 'mensagem original'}</div>`;
  }
  const reactions = Object.entries(m.reactions || {});
  return `<div class="msg ${first ? 'first' : ''} ${mention ? 'mention' : ''}" data-id="${m.id}">
    ${ref}
    ${first ? avatar(u) : `<span class="gutter">${fmtTime(m.ts)}</span>`}
    <div>
      ${first ? `<div class="meta"><b style="color:${apoiador(u) ? 'var(--warning)' : esc(u.color)}" data-user="${u.id}">${esc(u.name)}</b>${apoioBadge(u)}<time>${fmtDate(m.ts)}</time></div>` : ''}
      ${m.content ? `<div class="body ${isJumbo(m.content, g) ? 'jumbo' : ''}">${fmt(m.content, g)}${m.edited ? '<span class="edited">(editada)</span>' : ''}</div>` : ''}
      ${m.sticker ? `<img class="sticker" src="${esc(S.server + m.sticker.url)}" alt="${esc(m.sticker.name)}" title="${esc(m.sticker.name)}">` : ''}
      ${m.locked ? `<div class="body sealed-note" data-unlock>${icon('lock')}Mensagem protegida. Clique pra digitar sua senha e ler.</div>` : ''}
      ${m.broken ? `<div class="body sealed-note">${icon('lock')}Não deu pra abrir esta mensagem.</div>` : ''}
      ${m.keyMismatch ? `<div class="body sealed-note">${icon('lock')}Chave diferente da atual — confira o código de segurança.</div>` : ''}
      ${attachmentsHTML(m.attachments, m)}
      ${reactions.length ? `<div class="reactions">${reactions.map(([e, ids]) => `<button class="reaction ${ids.includes(S.me.id) ? 'mine' : ''}" data-react="${esc(e)}" title="${esc(ids.map((i) => user(i).name).join(', '))}">${reactionFace(e, g)} ${ids.length}</button>`).join('')}</div>` : ''}
    </div>
    <div class="msg-tools">
      <button data-tool="react" title="Reagir">${icon('smile')}</button>
      <button data-tool="reply" title="Responder">${icon('reply')}</button>
      ${mine ? `<button data-tool="edit" title="Editar">${icon('edit')}</button>` : ''}
      ${canDelete ? `<button data-tool="delete" title="Apagar (Shift = sem confirmar)">${icon('trash')}</button>` : ''}
    </div>
  </div>`;
}

function emptyChatHTML() {
  const { c } = S.view;
  const dm = S.dms.get(c);
  if (dm) {
    const o = dmOther(dm);
    return `<div class="messages-empty">${avatar(o)}<h2 style="margin-top:12px">${esc(o.name)}</h2><p>Começo da conversa com @${esc(o.username || '')}.</p></div>`;
  }
  const ch = S.guilds.get(S.view.g)?.channels.find((x) => x.id === c);
  return `<div class="messages-empty"><div class="big-icon">${icon('hash')}</div><h2>#${esc(ch?.name || '')} começa aqui</h2><p>Manda a primeira mensagem.</p></div>`;
}

function renderMessages({ keepScroll, keepBottomOffset } = {}) {
  const box = $('#messages');
  if (!box) return;
  const st = S.msgs.get(S.view.c);
  if (!st?.loaded) return;
  const fromBottom = box.scrollHeight - box.scrollTop;
  const top = box.scrollTop;
  let html = st.more ? '' : emptyChatHTML();
  st.list.forEach((m, i) => { html += messageHTML(m, st.list[i - 1]); });
  box.innerHTML = html;
  bindMessages(box);
  if (keepBottomOffset) box.scrollTop = box.scrollHeight - fromBottom;
  else if (keepScroll) box.scrollTop = top;
  else box.scrollTop = box.scrollHeight;
  // Images load after layout; keep pinned to bottom when we were there.
  if (!keepScroll && !keepBottomOffset) $$('img', box).forEach((img) => img.addEventListener('load', () => { if (box.scrollHeight - box.scrollTop - box.clientHeight < 400) box.scrollTop = box.scrollHeight; }, { once: true }));
}

function appendMessage(m) {
  const box = $('#messages');
  if (!box) return;
  const st = S.msgs.get(m.channelId);
  if (!st?.loaded) return;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  const i = st.list.findIndex((x) => x.id === m.id);
  if ($(`[data-id="${m.id}"]`, box)) return;
  if (st.list.length >= MAX_DOM_MESSAGES) return renderMessages();
  box.insertAdjacentHTML('beforeend', messageHTML(m, st.list[i - 1]));
  bindMessages(box.lastElementChild.parentElement === box ? box : box, box.lastElementChild);
  if (nearBottom || m.authorId === S.me.id) {
    box.scrollTop = box.scrollHeight;
    $$('img', box.lastElementChild).forEach((img) => img.addEventListener('load', () => (box.scrollTop = box.scrollHeight), { once: true }));
  }
}

function replaceMessage(m) {
  const el = $(`#messages [data-id="${m.id}"]`);
  if (!el) return;
  const st = S.msgs.get(m.channelId);
  const i = st.list.findIndex((x) => x.id === m.id);
  el.outerHTML = messageHTML(m, st.list[i - 1]);
  bindMessages($('#messages'), $(`#messages [data-id="${m.id}"]`));
}

function bindMessages(box, only) {
  const els = only ? [only] : $$('.msg', box);
  for (const el of els) {
    const id = el.dataset.id;
    const find = () => S.msgs.get(S.view.c)?.list.find((x) => x.id === id);
    $$('[data-tool]', el).forEach((b) => (b.onclick = (e) => {
      const m = find();
      if (!m) return;
      const tool = b.dataset.tool;
      if (tool === 'reply') { S.reply = m; renderComposerExtras(); $('#composer')?.focus(); }
      if (tool === 'edit') startEdit(m);
      if (tool === 'react') {
        const react = (emoji) => net.emit('msg:react', { messageId: m.id, emoji }, () => {});
        openPicker(b, { guild: guildOfChannel(m.channelId), quick: true, onEmoji: react, onEmote: (em) => react('e:' + em.id) });
      }
      if (tool === 'delete') deleteMessage(m, e.shiftKey);
    }));
    $$('[data-react]', el).forEach((b) => (b.onclick = () => net.emit('msg:react', { messageId: id, emoji: b.dataset.react }, () => {})));
    $$('[data-zoom]', el).forEach((img) => (img.onclick = () => {
      if (!img.src) return; // protected picture not opened yet
      const lb = document.createElement('div');
      lb.className = 'lightbox';
      lb.innerHTML = `<img src="${esc(img.src)}" alt="">`;
      lb.onclick = () => lb.remove();
      document.body.append(lb);
    }));
    $$('[data-user]', el).forEach((n) => {
      n.onclick = () => openProfile(n.dataset.user, n);
      n.oncontextmenu = (e) => { e.preventDefault(); memberMenu(n.dataset.user, e.clientX, e.clientY); };
    });
    $$('[data-unlock]', el).forEach((n) => (n.onclick = () => askUnlock(true)));
    hydrateSealed(el);
    $$('.avatar', el).forEach((n) => {
      n.onclick = () => openProfile(find()?.authorId, n);
      n.oncontextmenu = (e) => { e.preventDefault(); memberMenu(find()?.authorId, e.clientX, e.clientY); };
    });
    const jump = $('[data-jump]', el);
    if (jump) jump.onclick = () => {
      const target = $(`#messages [data-id="${jump.dataset.jump}"]`);
      if (!target) return;
      target.scrollIntoView({ block: 'center' });
      target.classList.add('flash');
      setTimeout(() => target.classList.remove('flash'), 1200);
    };
  }
}

async function deleteMessage(m, skipConfirm) {
  if (!skipConfirm && !(await confirmDialog('Apagar mensagem?', (m.content || 'Anexo').slice(0, 140), 'Apagar'))) return;
  const r = await net.request('msg:delete', { messageId: m.id });
  if (!r.ok) toast(r.error || 'Não deu', true);
}

function startEdit(m) {
  const el = $(`#messages [data-id="${m.id}"]`);
  if (!el) return;
  const body = $('.body', el);
  body.outerHTML = `<div class="edit-box"><textarea>${esc(m.content)}</textarea><small>Enter salva · Esc cancela</small></div>`;
  const ta = $('.edit-box textarea', el);
  ta.style.height = ta.scrollHeight + 'px';
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  ta.onkeydown = async (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); replaceMessage(m); $('#composer')?.focus(); }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const content = ta.value.trim();
      if (!content && !m.attachments?.length) return deleteMessage(m);
      if (content !== m.content) {
        const pub = m.enc ? sealTarget(m.channelId) : null;
        const why = m.enc && sealBlocked(m.channelId);
        if (why === 'changed') { sealBlockedToast(m.channelId, why, 'editar'); return replaceMessage(m); }
        if (m.enc && !pub) { toast('Abra suas conversas protegidas (senha) pra editar', true); return replaceMessage(m); }
        await net.request('msg:edit', pub ? { messageId: m.id, enc: await e2e.seal(m.channelId, pub, { content, attachments: m.attachments || [] }) } : { messageId: m.id, content });
      }
      else replaceMessage(m);
      $('#composer')?.focus();
    }
  };
}

// A dropped attachment's thumbnail is a blob URL: free it, or each one stays in memory.
function dropPreview(p) { if (p.preview) { URL.revokeObjectURL(p.preview); p.preview = null; } }
function renderComposerExtras() {
  const box = $('#composer-extras');
  if (!box) return;
  let html = '';
  if (S.reply) html += `<div class="reply-bar">Respondendo <b>${esc(user(S.reply.authorId).name)}</b><button class="icon-btn" data-x>${icon('x')}</button></div>`;
  if (S.pending.length) {
    html += `<div class="pending">${S.pending.map((p) => `<div class="pf ${p.status === 'loading' ? 'loading' : ''}" data-p="${p.id}">
      ${p.preview ? `<img src="${p.preview}" alt="">` : esc(p.name)}<button class="x" data-rm="${p.id}">${icon('x')}</button></div>`).join('')}</div>`;
  }
  box.innerHTML = html;
  const x = $('[data-x]', box);
  if (x) x.onclick = () => { S.reply = null; renderComposerExtras(); };
  $$('[data-rm]', box).forEach((b) => (b.onclick = () => { S.pending = S.pending.filter((p) => p.id !== b.dataset.rm || (dropPreview(p), false)); renderComposerExtras(); }));
}

// Pictures go up as WebP (media.js): avatars/icons cropped to a 256 px square from the center,
// emotes 128 px, stickers 320 px, chat images at most 1920 px on the long side. GIFs, animated
// WebP/APNG and SVGs go up untouched; if WebP wouldn't be smaller and nothing had to be resized,
// the original goes. One conversion at a time: decoding several big phone photos at once can eat >1 GB.
let shrinkChain = Promise.resolve();
function shrinkImage(file, opts) {
  const run = shrinkChain.then(() => toWebp(file, opts));
  shrinkChain = run.catch(() => {});
  return run.catch(() => file);
}
// A still picture this big may still fit once converted: the limit is checked after shrinkImage.
const shrinkable = (f) => /^image\/(png|jpe?g|webp|bmp)$/i.test(f.type || '') && f.size <= 40 * 1024 * 1024;
const tooBig = (f, name) => { if (f.size > MAX_UPLOAD) throw new Error(`${name || f.name || 'O arquivo'} passa de ${MB_LIMIT}`); };

async function uploadSealed(file, dmId, pub) {
  // Compressed BEFORE sealing: once encrypted nothing can be shrunk.
  const f = await shrinkImage(file, { max: IMAGE_SIZES.attachment });
  // AES-GCM adds a 16-byte tag (+ framing): leave room so the sealed file still fits the limit.
  if (f.size > MAX_UPLOAD - 64) throw new Error(`${file.name || 'O arquivo'} passa de ${MB_LIMIT}`);
  const { iv, data } = await e2e.sealFile(dmId, pub, await f.arrayBuffer());
  const res = await uploadFile(new File([data], 'protegido.bin', { type: 'application/octet-stream' }), false);
  return { ...res, name: f.name || file.name || 'arquivo', type: f.type || 'application/octet-stream', size: f.size, iv };
}

async function uploadFile(file, shrink) {
  const name = file.name;
  if (shrink !== false) file = await shrinkImage(file, shrink || { max: IMAGE_SIZES.attachment });
  tooBig(file, name);
  const r = await fetch(S.server + '/upload', {
    method: 'POST',
    headers: { 'x-token': S.token, 'x-filename': encodeURIComponent(file.name || 'colado.png'), 'content-type': file.type || 'application/octet-stream' },
    body: file,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'Falha no envio');
  return j;
}

function addFiles(files) {
  const dmId = S.view.c, why = sealBlocked(dmId);
  if (why) return sealBlockedToast(dmId, why, 'anexar'); // never upload a protected DM's file in the clear
  const pub = sealTarget(dmId);
  for (const f of files.slice(0, 10)) {
    if (f.size > MAX_UPLOAD && !shrinkable(f)) { toast(`${f.name} passa de ${MB_LIMIT}`, true); continue; }
    const p = { id: Math.random().toString(36).slice(2), name: f.name || 'imagem colada', status: 'loading', preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null };
    S.pending.push(p);
    (pub ? uploadSealed(f, dmId, pub) : uploadFile(f)).then((res) => { p.status = 'done'; p.res = res; renderComposerExtras(); })
      .catch((e) => { dropPreview(p); S.pending = S.pending.filter((x) => x !== p); toast(e.message, true); renderComposerExtras(); });
  }
  renderComposerExtras();
}

async function sendMessage(channelId) {
  const ta = $('#composer');
  const content = ta.value.trim();
  if (S.pending.some((p) => p.status === 'loading')) return toast('Espera o anexo terminar de subir');
  const attachments = S.pending.filter((p) => p.status === 'done').map((p) => p.res);
  if (!content && !attachments.length) return;
  const replyTo = S.reply?.id;
  const cmd = parseCommand(content);
  if (cmd) { ta.value = ''; ta.style.height = 'auto'; hideCmdPop(); return runCommand(cmd, channelId); }
  if (/^\/\S/.test(content) && !attachments.length) { ta.value = ''; return botSay(`Não conheço <b>${esc(content.split(/\s/)[0])}</b>. Digite <b>/ajuda</b> pra ver os comandos.`); }
  ta.value = ''; ta.style.height = 'auto';
  // Keep the attachments until the server confirms: a failed send gives them back (no re-upload).
  const kept = S.pending, keptReply = S.reply;
  const revoke = () => kept.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
  S.pending = []; S.reply = null;
  renderComposerExtras();
  const restore = () => {
    ta.value = content;
    // Only into the same chat, and never over files attached in the meantime.
    if (S.view.c === channelId && !S.pending.length) { S.pending = kept; S.reply = keptReply; renderComposerExtras(); } else revoke();
  };
  const pub = sealTarget(channelId);
  const why = sealBlocked(channelId);
  if (why) { restore(); sealBlockedToast(channelId, why, 'enviar'); return; }
  let payload = { channelId, content, attachments, replyTo };
  // Files sealed for another chat would fail again: give back only the text.
  if (attachments.some((a) => a.iv) && !pub) { toast('O anexo foi protegido pra outra conversa. Anexe de novo.', true); revoke(); ta.value = content; return; }
  if (pub) {
    try {
      // The server keeps only the sealed text and an anonymous list of the files (to delete them later).
      const enc = await e2e.seal(channelId, pub, { content, attachments });
      payload = { channelId, enc, replyTo, attachments: attachments.map((a) => ({ url: a.url, name: 'arquivo', type: 'application/octet-stream', size: a.size })) };
    } catch { toast('Não deu pra proteger a mensagem', true); restore(); return; }
  }
  const r = await net.request('msg:send', payload);
  if (!r.ok) { toast(r.error || 'Não enviou', true); restore(); } else revoke();
}

// ---------- bando media: emoji picker, emotes, stickers, soundboard ----------
function insertAtCursor(ta, text) {
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  ta.value = ta.value.slice(0, a) + text + ta.value.slice(b);
  ta.focus();
  ta.setSelectionRange(a + text.length, a + text.length);
  ta.dispatchEvent(new Event('input'));
}
function isJumbo(text, g) {
  const emotes = (g?.media?.emote || []).map((x) => x.name);
  const rest = text.replace(/:([a-z0-9_]{2,32}):/g, (all, n) => (emotes.includes(n) ? '' : all)).replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u200d|\ufe0f|\p{Emoji_Modifier}/gu, '').trim();
  const count = (text.match(/:([a-z0-9_]{2,32}):|\p{Extended_Pictographic}/gu) || []).length;
  return !rest && count > 0 && count <= 6;
}
function reactionFace(e, g) {
  if (!e.startsWith('e:')) return esc(e);
  const em = (g?.media?.emote || []).find((x) => x.id === e.slice(2));
  return em ? `<img class="emote small" src="${esc(S.server + em.url)}" alt=":${esc(em.name)}:">` : '❔';
}

let pickerEl = null;
function closePicker() { pickerEl?.remove(); pickerEl = null; }
document.addEventListener('mousedown', (e) => { if (pickerEl && !pickerEl.contains(e.target) && !e.target.closest('[data-emoji],[data-tool="react"],[data-a="board"],.vp-actions')) closePicker(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pickerEl) { closePicker(); e.stopPropagation(); } }, true);

// Popover with tabs: Emojis (+ recent), Emotes do bando, Figurinhas. Anchored above `anchor`.
function openPicker(anchor, { guild, quick, onEmoji, onEmote, onSticker }) {
  if (pickerEl) return closePicker();
  let tab = 'emoji', query = '';
  pickerEl = document.createElement('div');
  pickerEl.className = 'picker';
  document.body.append(pickerEl);
  const recent = () => LS.get('recentEmoji', QUICK_REACTIONS);
  const remember = (emo) => LS.set('recentEmoji', [emo, ...recent().filter((x) => x !== emo)].slice(0, 16));
  const draw = () => {
    const emotes = (guild?.media?.emote || []).filter((x) => x.name.includes(query));
    const stickers = (guild?.media?.sticker || []).filter((x) => x.name.toLowerCase().includes(query));
    const tabs = [['emoji', 'Emojis'], ...(guild ? [['emote', `Emotes (${guild.media?.emote?.length || 0})`]] : []), ...(guild && onSticker ? [['sticker', `Figurinhas (${guild.media?.sticker?.length || 0})`]] : [])];
    let body = '';
    if (tab === 'emoji') {
      body = `<div class="pk-sec">Recentes</div><div class="pk-grid">${recent().map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div>`
        + Object.entries(EMOJI).map(([cat, list]) => `<div class="pk-sec">${cat}</div><div class="pk-grid">${list.split(' ').map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div>`).join('');
    } else if (tab === 'emote') {
      body = `<div class="pk-grid emotes">${emotes.map((x) => `<button data-em="${x.id}" title=":${esc(x.name)}:"><img src="${esc(S.server + x.url)}" alt=""></button>`).join('')}</div>`
        + (emotes.length ? '' : '<p class="muted small">Nenhum emote ainda. Sobe uma imagem e use no chat digitando <b>:nome:</b>.</p>')
        + `<button class="btn ghost pk-add" data-add="emote">${icon('plus')}Adicionar emote</button>`;
    } else {
      body = `<div class="pk-grid stickers">${stickers.map((x) => `<button data-st="${x.id}" title="${esc(x.name)}"><img src="${esc(S.server + x.url)}" alt=""></button>`).join('')}</div>`
        + (stickers.length ? '' : '<p class="muted small">Nenhuma figurinha ainda. Pode ser PNG, JPG, WEBP ou GIF animado.</p>')
        + `<button class="btn ghost pk-add" data-add="sticker">${icon('plus')}Adicionar figurinha</button>`;
    }
    pickerEl.innerHTML = `
      <div class="pk-tabs">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
      ${tab !== 'emoji' ? `<input class="input pk-search" placeholder="Buscar" value="${esc(query)}">` : ''}
      <div class="pk-body">${body}</div>
      <small class="muted pk-hint">${tab === 'emoji' ? '' : 'Clique direito num item pra apagar'}</small>`;
    $$('[data-tab]', pickerEl).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; query = ''; draw(); }));
    const search = $('.pk-search', pickerEl);
    if (search) { search.oninput = () => { query = search.value.toLowerCase(); const pos = search.selectionStart; draw(); const s2 = $('.pk-search', pickerEl); s2.focus(); s2.setSelectionRange(pos, pos); }; }
    $$('[data-e]', pickerEl).forEach((b) => (b.onclick = () => { remember(b.dataset.e); onEmoji?.(b.dataset.e); if (quick) closePicker(); }));
    $$('[data-em]', pickerEl).forEach((b) => {
      const em = guild.media.emote.find((x) => x.id === b.dataset.em);
      b.onclick = () => { onEmote?.(em); if (quick) closePicker(); };
      b.oncontextmenu = (e) => { e.preventDefault(); mediaMenu(guild, 'emote', em, e); };
    });
    $$('[data-st]', pickerEl).forEach((b) => {
      const st = guild.media.sticker.find((x) => x.id === b.dataset.st);
      b.onclick = () => { onSticker?.(st); closePicker(); };
      b.oncontextmenu = (e) => { e.preventDefault(); mediaMenu(guild, 'sticker', st, e); };
    });
    $$('[data-add]', pickerEl).forEach((b) => (b.onclick = () => { closePicker(); addMediaFlow(guild, b.dataset.add); }));
    place();
  };
  const place = () => {
    const r = anchor.getBoundingClientRect(), p = pickerEl.getBoundingClientRect();
    pickerEl.style.left = Math.max(8, Math.min(r.right - p.width, innerWidth - p.width - 8)) + 'px';
    pickerEl.style.top = Math.max(8, r.top - p.height - 8) + 'px';
  };
  draw();
  // Live refresh when someone adds media while the picker is open
  pickerEl.refresh = () => { guild = guild && S.guilds.get(guild.id); if (guild || tab === 'emoji') draw(); };
}

function mediaMenu(g, kind, item, e) {
  const can = item.by === S.me.id || rank(g, S.me.id) >= 1;
  menu(e.clientX, e.clientY, [
    { label: `${kind === 'emote' ? ':' + item.name + ':' : item.name} · por ${user(item.by).name}`, run: () => {} },
    ...(can ? ['-', { label: 'Apagar', icon: 'trash', danger: true, run: () => net.request('media:remove', { guildId: g.id, kind, id: item.id }).then((r) => toast(r.ok === false ? r.error : 'Apagado', r.ok === false)) }] : []),
  ]);
}

// Upload flow for emotes, stickers and sounds: pick file → validate → name it → upload.
// Pictures are converted to WebP first (shrinkImage); sounds are always re-encoded to a <= 10 s
// Opus clip (media.js), and longer ones open the trim editor to choose which 10 s.
// A sound starts with a choice (plan som-por-link.md): paste a link (Myinstants page or direct audio
// link, fetched by the main process: app/sound-link.js) or pick a file. Emotes/stickers pick a file.
const pickFile = (accept) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
const SOUND_ACCEPT = 'audio/*,.mp3,.ogg,.wav,.m4a';
async function addMediaFlow(g, kind) {
  if (kind === 'sound') return soundSourceForm(g);
  const file = await pickFile('image/png,image/jpeg,image/webp,image/gif');
  if (file) return openMediaForm(g, kind, file);
}
function soundSourceForm(g) {
  let closed = false;
  const m = modal(`
    <form class="sound-src">
      <div class="modal-head"><h2>Novo som</h2><p>Cola o link de um som ou escolhe um arquivo do PC.</p></div>
      <div class="modal-body">
        <div class="field">
          <span id="sound-link-label">Link do som</span>
          <div class="link-row">
            <input name="link" type="text" inputmode="url" spellcheck="false" autocomplete="off" maxlength="500" aria-labelledby="sound-link-label" placeholder="myinstants.com/pt/instant/…">
            <button class="btn primary" data-fetch>Buscar som</button>
          </div>
          <small class="link-hint">Página de som do Myinstants ou link direto de áudio (.mp3, .ogg…)</small>
        </div>
        <p class="form-error" role="alert"></p>
        <div class="or-line" aria-hidden="true">ou</div>
        <button type="button" class="btn" data-file>${icon('clip')}Escolher arquivo do PC</button>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button></div>
    </form>`, { onClose: () => { closed = true; } });
  const input = $('[name=link]', m.el), btn = $('[data-fetch]', m.el), err = $('.form-error', m.el);
  window.bando?.soundClipLink?.().then((link) => { if (link && !input.value && !closed) { input.value = link; input.select(); } }).catch(() => {});
  $('[data-x]', m.el).onclick = () => m.close();
  $('[data-file]', m.el).onclick = () => {
    m.close();
    pickFile(SOUND_ACCEPT).then((file) => file && openMediaForm(g, 'sound', file));
  };
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const url = input.value.trim();
    if (!url) { err.textContent = 'Cola um link primeiro'; return input.focus(); }
    err.textContent = '';
    btn.disabled = input.disabled = true; btn.textContent = 'Buscando…';
    let r;
    try { r = await window.bando.soundFromLink(url); } catch { r = { ok: false, error: 'Não achei som nesse link' }; }
    if (closed) return;
    const again = (msg) => { btn.disabled = input.disabled = false; btn.textContent = 'Buscar som'; err.textContent = msg; input.focus(); };
    if (!r?.ok) return again(r?.error || 'Não achei som nesse link');
    // This step stays open (link kept) until the audio decodes: a bad file shows its error here.
    btn.textContent = 'Abrindo…';
    const opened = await openMediaForm(g, 'sound', new File([r.bytes], `${r.name || 'som'}.${r.ext}`), { onError: (msg) => !closed && again(msg) });
    if (opened) m.close();
  };
}
const MEDIA_MAX = { emote: 512 * 1024, sticker: 2 * 1024 * 1024 };
const fmtSec = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
// Resolves the modal once the form is on screen, false when the file was refused (toast, or opts.onError
// when the caller shows the message itself: the sound-by-link step).
async function openMediaForm(g, kind, file, opts = {}) {
  const max = MEDIA_MAX[kind];
  const sizeLabel = (n) => (n >= 1048576 ? n / 1048576 + ' MB' : n / 1024 + ' KB');
  const refuse = (msg) => { if (opts.onError) opts.onError(msg); else toast(msg, true); return false; };
  // A still picture may shrink under the limit once converted: checked again after shrinkImage.
  if (kind !== 'sound' && file.size > max && !shrinkable(file)) return refuse(`Arquivo grande demais (máx. ${sizeLabel(max)})`);
  let buf = null;
  if (kind === 'sound') {
    if (file.size > 40 * 1024 * 1024) return refuse('Áudio grande demais (máx. 40 MB)');
    try { buf = await audioOut().decodeAudioData(await file.arrayBuffer()); } catch { return refuse('Não consegui ler esse áudio'); }
    if (buf.duration > 15 * 60) return refuse('Áudio longo demais (máx. 15 min). Corta um pedaço antes.');
  }
  const long = !!buf && buf.duration > SOUND_MAX + 0.05;
  const preview = kind === 'sound' ? null : URL.createObjectURL(file);
  const label = { emote: 'Emote', sticker: 'Figurinha', sound: 'Som' }[kind];
  const base = file.name.replace(/\.[^.]+$/, '').slice(0, 32);
  const top = kind === 'sound'
    ? (long ? `
        <div class="trim">
          <div class="trim-info"><b>Escolhe os ${SOUND_MAX} segundos</b><span>O áudio tem ${fmtSec(buf.duration)}. Arrasta a faixa verde.</span></div>
          <div class="trim-wave" data-wave>
            <canvas aria-hidden="true"></canvas>
            <div class="trim-win" data-win tabindex="0" role="slider" aria-label="Trecho do som (setas movem)" aria-valuemin="0" aria-valuemax="${(buf.duration - SOUND_MAX).toFixed(1)}"></div>
            <div class="trim-head" data-head hidden></div>
          </div>
          <div class="trim-bar"><button type="button" class="btn trim-play" data-play>${icon('play')}Ouvir trecho</button><span class="trim-time" data-time></span></div>
        </div>`
      : `<div class="trim"><div class="trim-info"><b>${fmtSec(buf.duration)}</b><span>Cabe inteiro, vai do jeito que está.</span></div>
          <div class="trim-bar"><button type="button" class="btn trim-play" data-play>${icon('play')}Ouvir</button></div></div>`)
    : `<div class="media-preview"><img src="${preview}" alt="" class="${kind}"></div>`;
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Novo ${label.toLowerCase()}</h2><p>${kind === 'emote' ? 'Use no chat digitando <b>:nome:</b>.' : kind === 'sound' ? 'Toca pra todo mundo da call quando alguém clicar.' : 'Vai pro chat como figurinha.'}</p></div>
      <div class="modal-body">
        ${top}
        <label class="field"><span>Nome</span><input name="name" maxlength="32" required value="${esc(kind === 'emote' ? base.toLowerCase().replace(/[^a-z0-9_]/g, '_') : base)}"></label>
        ${kind === 'sound' ? `<label class="field"><span>Emoji</span><input name="emoji" maxlength="8" value="🔊"></label>` : ''}
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">Salvar</button></div>
    </form>`, { onClose: () => { trim?.stop(); if (preview) URL.revokeObjectURL(preview); } });
  const trim = buf ? trimEditor(m.el, buf, long) : null;
  $('[data-x]', m.el).onclick = () => m.close();
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = $('.modal-foot .btn.primary', m.el); btn.disabled = true;
    try {
      let up, dur = 0;
      if (kind === 'sound') {
        trim.stop();
        btn.textContent = 'Cortando…';
        const clip = await encodeSound(buf, trim.start(), SOUND_MAX);
        dur = clip.duration;
        btn.textContent = 'Enviando…';
        up = await uploadFile(new File([clip.blob], (base || 'som') + '.' + clip.ext, { type: clip.blob.type }), false);
      } else {
        btn.textContent = 'Enviando…';
        const small = await shrinkImage(file, { max: IMAGE_SIZES[kind] });
        if (small.size > max) throw new Error(`Arquivo grande demais (máx. ${sizeLabel(max)})`);
        up = await uploadFile(small, false);
      }
      const r = await net.request('media:add', { guildId: g.id, kind, url: up.url, name: f.get('name'), emoji: f.get('emoji'), dur });
      if (!r.ok) throw new Error(r.error);
      m.close();
      toast(`${label} "${r.item.name}" adicionado`);
    } catch (err) {
      $('.form-error', m.el).textContent = err.message || 'Não deu';
      btn.disabled = false; btn.textContent = 'Salvar';
    }
  };
  return m;
}

// Waveform with a draggable SOUND_MAX-second window (mouse or arrow keys) and a preview button.
// `long` false: no window, the button just plays the whole sound.
function trimEditor(root, buf, long) {
  const total = buf.duration, len = Math.min(SOUND_MAX, total);
  let start = 0, playing = null, raf = 0, cache = null;
  const wave = $('[data-wave]', root), canvas = wave && $('canvas', wave), win = $('[data-win]', root), head = $('[data-head]', root);
  const playBtn = $('[data-play]', root), timeEl = $('[data-time]', root);
  const css = getComputedStyle(document.documentElement);
  const color = (v, d) => css.getPropertyValue(v).trim() || d;
  const draw = () => {
    if (!canvas) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const cols = Math.max(20, Math.floor(w / 3));
    if (cache?.cols !== cols) cache = { cols, p: peaks(buf, cols) };
    let top = 0; for (const v of cache.p) top = Math.max(top, Math.abs(v));
    const k = top > 0 ? 1 / top : 1;
    const x = canvas.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    const a = start / total, b = (start + len) / total, mid = h / 2;
    for (let c = 0; c < cols; c++) {
      const lo = cache.p[c * 2] * k, hi = cache.p[c * 2 + 1] * k, t = (c + 0.5) / cols;
      const y0 = mid - Math.max(1, hi * (mid - 4)), y1 = mid - Math.min(-1, lo * (mid - 4));
      x.fillStyle = t >= a && t <= b ? color('--accent', '#C8F25A') : '#4A5160';
      x.fillRect(c * 3 + 0.5, y0, 2, y1 - y0);
    }
  };
  const place = () => {
    if (!win) return;
    win.style.left = (start / total) * 100 + '%';
    win.style.width = (len / total) * 100 + '%';
    win.setAttribute('aria-valuenow', start.toFixed(1));
    win.setAttribute('aria-valuetext', `de ${fmtSec(start)} até ${fmtSec(start + len)}`);
    timeEl.textContent = `${fmtSec(start)} – ${fmtSec(start + len)}`;
    draw();
  };
  const setStart = (s) => { const v = Math.max(0, Math.min(total - len, s)); if (Math.abs(v - start) < 1e-6) return; start = v; stop(); place(); };
  function stop() {
    if (!playing) return;
    try { playing.src.onended = null; playing.src.stop(); } catch {}
    playing = null; cancelAnimationFrame(raf);
    if (head) head.hidden = true;
    playBtn.innerHTML = `${icon('play')}${long ? 'Ouvir trecho' : 'Ouvir'}`;
  }
  function play() {
    const ctx = audioOut(len * 1000 + 2000), src = ctx.createBufferSource(), gain = ctx.createGain();
    gain.gain.value = LS.get('sbVolume', 70) / 100;
    src.buffer = buf; src.connect(gain).connect(ctx.destination);
    const t0 = ctx.currentTime + 0.02;
    src.start(t0, start, len);
    src.onended = () => stop();
    playing = { src };
    playBtn.innerHTML = `${icon('stop')}Parar`;
    if (head) {
      head.hidden = false;
      const tick = () => { if (!playing) return; head.style.left = (Math.min(start + len, start + Math.max(0, ctx.currentTime - t0)) / total) * 100 + '%'; raf = requestAnimationFrame(tick); };
      tick();
    }
  }
  playBtn.onclick = () => (playing ? stop() : play());
  if (long) {
    // Click outside the window centres it there; then (or on the window itself) drag to move.
    let grab = null;
    wave.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const r = wave.getBoundingClientRect(), at = ((e.clientX - r.left) / r.width) * total;
      if (e.target !== win) setStart(at - len / 2);
      grab = { dx: at - start };
      wave.setPointerCapture(e.pointerId);
      wave.classList.add('dragging');
      win.focus({ preventScroll: true });
      e.preventDefault();
    });
    wave.addEventListener('pointermove', (e) => {
      if (!grab) return;
      const r = wave.getBoundingClientRect();
      setStart(((e.clientX - r.left) / r.width) * total - grab.dx);
    });
    const end = () => { grab = null; wave.classList.remove('dragging'); };
    wave.addEventListener('pointerup', end);
    wave.addEventListener('pointercancel', end);
    win.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 1 : 0.1;
      const to = { ArrowLeft: start - step, ArrowDown: start - step, ArrowRight: start + step, ArrowUp: start + step, PageDown: start - 1, PageUp: start + 1, Home: 0, End: total - len }[e.key];
      if (to != null) { e.preventDefault(); setStart(to); }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); playing ? stop() : play(); }
    });
    const ro = new ResizeObserver(() => draw());
    ro.observe(wave);
    place();
  }
  return { start: () => start, stop, setStart };
}

// Soundboard popover (in the call): click a sound, everyone in the call hears it.
function openSoundboard(anchor) {
  const g = guildOfChannel(engine.roomId);
  if (!g || !anchor) return;
  if (pickerEl) return closePicker();
  pickerEl = document.createElement('div');
  pickerEl.className = 'picker board';
  document.body.append(pickerEl);
  const draw = () => {
    const list = S.guilds.get(g.id)?.media?.sound || [];
    pickerEl.innerHTML = `
      <div class="row between"><b class="music-title">${icon('board')}Sons do bando</b><small class="muted">só toca pra quem está na call</small></div>
      <div class="board-grid">${list.map((x) => `<button class="board-btn" data-snd="${x.id}" title="${esc(x.name)}"><span>${esc(x.emoji || '🔊')}</span><b>${esc(x.name)}</b></button>`).join('') || '<p class="muted small">Nenhum som ainda.</p>'}</div>
      <label class="field"><span>Volume dos sons (só pra você)</span><input type="range" min="0" max="100" value="${LS.get('sbVolume', 70)}" data-sbv style="accent-color:var(--accent)"></label>
      <button class="btn ghost pk-add" data-add>${icon('plus')}Adicionar som</button>
      <small class="muted pk-hint">Clique direito num som pra apagar · /som nome no chat</small>`;
    $$('[data-snd]', pickerEl).forEach((b) => {
      const snd = list.find((x) => x.id === b.dataset.snd);
      b.onclick = async () => { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 300); const r = await net.request('sound:play', { roomId: engine.roomId, soundId: snd.id }); if (!r.ok) toast(r.error, true); };
      b.oncontextmenu = (e) => { e.preventDefault(); mediaMenu(g, 'sound', snd, e); };
    });
    $('[data-sbv]', pickerEl).oninput = (e) => LS.set('sbVolume', +e.target.value);
    $('[data-add]', pickerEl).onclick = () => { closePicker(); addMediaFlow(g, 'sound'); };
    const r = anchor.getBoundingClientRect(), p = pickerEl.getBoundingClientRect();
    pickerEl.style.left = Math.max(8, Math.min(r.left + r.width / 2 - p.width / 2, innerWidth - p.width - 8)) + 'px';
    pickerEl.style.top = Math.max(8, r.top - p.height - 10) + 'px';
  };
  draw();
  pickerEl.refresh = draw;
}

// Decoded soundboard sounds, most recently played last. A decoded 10 s clip is ~3.8 MB, so only the
// last SOUND_CACHE stay (an app left open for days used to keep every sound ever played). A failed
// fetch/decode is dropped, so the sound plays on the next try instead of staying broken.
const SOUND_CACHE = 16;
const soundCache = new Map();
net.on('sound:play', async ({ roomId, url, name, emoji, by }) => {
  if (roomId !== engine.roomId || engine.deafened) return;
  const vol = LS.get('sbVolume', 70) / 100;
  if (vol > 0) {
    try {
      const ctx = audioOut(12000);
      let p = soundCache.get(url);
      if (p) soundCache.delete(url);
      else p = fetch(S.server + url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b));
      soundCache.set(url, p);
      while (soundCache.size > SOUND_CACHE) soundCache.delete(soundCache.keys().next().value);
      p.catch(() => { if (soundCache.get(url) === p) soundCache.delete(url); });
      const buf = await p;
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      gain.gain.value = vol;
      src.buffer = buf;
      src.connect(gain).connect(ctx.destination);
      src.start(0, 0, Math.min(10, buf.duration));
    } catch {}
  }
  soundBubble(by, `${emoji || '🔊'} ${name}`);
});
// Little bubble over the tile of whoever played the sound.
function soundBubble(userId, text) {
  const p = (S.voice[engine.roomId] || []).find((x) => x.userId === userId);
  const tile = p && (tileEls.get('av:' + p.socketId) || tileEls.get('cam:' + p.socketId));
  if (!tile) return toast(`${user(userId).name}: ${text}`);
  $('.sound-bubble', tile)?.remove(); // one bubble per tile: the newest sound wins
  const b = document.createElement('div');
  b.className = 'sound-bubble';
  b.textContent = text;
  tile.append(b);
  setTimeout(() => b.remove(), 2200);
}

// ---------- chat commands (/ or !) with autocomplete ----------
const COMMANDS = [
  { name: 'tocar', args: '<música ou link>', desc: 'Põe na Rádio: nome da música, link do YouTube (vídeo ou playlist) ou do Spotify (música, álbum, playlist)' },
  { name: 'embaralhar', desc: 'Embaralha a fila da Rádio' },
  { name: 'pular', desc: 'Pula a música que está tocando' },
  { name: 'pausar', desc: 'Pausa a música' },
  { name: 'continuar', desc: 'Volta a tocar a música pausada' },
  { name: 'fila', desc: 'Mostra o que está tocando e o que vem depois' },
  { name: 'parar', desc: 'Para a música e limpa a fila' },
  { name: 'repetir', args: '[fila|esta|nao]', desc: 'Repete a fila, só a música tocando, ou desliga' },
  { name: 'radio', desc: 'Abre o painel da Rádio na call' },
  { name: 'som', args: '<nome do som>', desc: 'Toca um som do bando pra todo mundo da call' },
  { name: 'chamar', desc: 'Avisa quem do bando está online e fora da call pra colar' },
  { name: 'ajuda', desc: 'Lista todos os comandos' },
];
const ALIASES = { play: 'tocar', p: 'tocar', skip: 'pular', s: 'pular', pause: 'pausar', resume: 'continuar', queue: 'fila', q: 'fila', stop: 'parar', loop: 'repetir', repeat: 'repetir', help: 'ajuda', música: 'tocar', musica: 'tocar' };
function parseCommand(text) {
  const m = /^[/!](\S+)\s*([\s\S]*)$/.exec(text.trim());
  if (!m) return null;
  const name = ALIASES[m[1].toLowerCase()] || m[1].toLowerCase();
  const def = COMMANDS.find((c) => c.name === name);
  return def ? { ...def, arg: m[2].trim() } : null;
}
let cmdSel = 0, cmdList = [];
function hideCmdPop() { const p = $('#cmd-pop'); if (p) p.hidden = true; cmdList = []; }
function updateCmdPop(ta) {
  const pop = $('#cmd-pop');
  if (!pop) return;
  const m = /^[/!](\S*)$/.exec(ta.value);
  if (!m) return hideCmdPop();
  const q = m[1].toLowerCase();
  cmdList = COMMANDS.filter((c) => c.name.startsWith(q) || Object.entries(ALIASES).some(([a, n]) => n === c.name && a.startsWith(q) && q));
  if (!cmdList.length) return hideCmdPop();
  cmdSel = Math.min(cmdSel, cmdList.length - 1);
  const pre = ta.value[0];
  pop.innerHTML = `<div class="cmd-head">Comandos ${q ? `com "${esc(q)}"` : ''}<small>↑↓ escolher · Tab/Enter completar · Esc fechar</small></div>${cmdList.map((c, i) => `
    <button class="cmd-item ${i === cmdSel ? 'on' : ''}" data-i="${i}"><b>${pre}${c.name}</b>${c.args ? `<span class="cmd-args">${esc(c.args)}</span>` : ''}<small>${esc(c.desc)}</small></button>`).join('')}`;
  pop.hidden = false;
  $$('[data-i]', pop).forEach((b) => (b.onmousedown = (e) => { e.preventDefault(); cmdSel = +b.dataset.i; completeCmd(ta); }));
}
function completeCmd(ta) {
  const c = cmdList[cmdSel];
  if (!c) return;
  ta.value = `${ta.value[0] || '/'}${c.name}${c.args ? ' ' : ''}`;
  hideCmdPop();
  ta.focus();
  if (!c.args) return; // no-arg command: the next Enter runs it
  ta.setSelectionRange(ta.value.length, ta.value.length);
}
function cmdPopKey(e, ta) {
  if (!cmdList.length || $('#cmd-pop')?.hidden) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + cmdList.length) % cmdList.length;
    updateCmdPop(ta);
    return true;
  }
  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
    // Enter on an exact no-arg command runs it right away
    const exact = cmdList.find((c) => ta.value.slice(1).toLowerCase() === c.name);
    if (e.key === 'Enter' && exact && !exact.args) { hideCmdPop(); return false; }
    e.preventDefault();
    completeCmd(ta);
    return true;
  }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideCmdPop(); return true; }
  return false;
}

// Ephemeral "only you can see this" reply from the app itself (not sent to anyone).
function botSay(html) {
  const box = $('#messages');
  if (!box) return toast(html.replace(/<[^>]+>/g, ''));
  box.insertAdjacentHTML('beforeend', `<div class="msg first bot-msg">
    <div class="avatar bot-avatar">${icon('music')}</div>
    <div><div class="meta"><b style="color:var(--accent)">Bando</b><span class="bot-tag">APP</span><time>só você vê isto</time></div><div class="body">${html}</div></div></div>`);
  box.scrollTop = box.scrollHeight;
}

async function runCommand(cmd, channelId) {
  if (cmd.name === 'ajuda') {
    return botSay(`<b>Comandos</b> (funciona com <b>/</b> ou <b>!</b>):<br>${COMMANDS.map((c) => `<b>/${c.name}</b>${c.args ? ` <i>${esc(c.args)}</i>` : ''} · ${esc(c.desc)}`).join('<br>')}<br><br>A Rádio toca pra todo mundo que está na sua call.`);
  }
  if (!engine.roomId) return botSay('Entre numa call primeiro: a Rádio toca pra quem está na call com você.');
  const room = engine.roomId;
  const req = (ev, d = {}) => net.request(ev, { roomId: room, ...d });
  const cur = music.state?.current;
  switch (cmd.name) {
    case 'chamar': {
      const r = await new Promise((res) => net.emit('voice:summon', {}, res));
      return botSay(r?.ok ? (r.n ? `Chamei ${r.n} ${r.n === 1 ? 'pessoa' : 'pessoas'} pra colar na call.` : 'Ninguém online fora da call agora.') : esc(r?.error || 'Não deu'));
    }
    case 'tocar': {
      if (!cmd.arg) return botSay('Diga o que tocar, ex.: <b>/tocar billie jean</b>, ou cole um link do YouTube ou do Spotify (playlist também).');
      botSay(`Procurando <b>${esc(cmd.arg)}</b>…`);
      const r = await addMusic(room, cmd.arg);
      return botSay(r.ok ? `🎵 <b>${esc(r.title)}</b> ${cur ? 'entrou na fila' : 'vai tocar agora'}.` : esc(r.error || 'Não deu'));
    }
    case 'pular':
      if (!cur) return botSay('Nada tocando.');
      await req('music:skip');
      return botSay(`Pulei <b>${esc(cur.title)}</b>.`);
    case 'pausar':
      if (!cur) return botSay('Nada tocando.');
      await req('music:pause', { on: true });
      return botSay('Pausado. <b>/continuar</b> pra voltar.');
    case 'continuar':
      if (!cur) return botSay('Nada tocando.');
      await req('music:pause', { on: false });
      return botSay('Tocando de novo.');
    case 'embaralhar': {
      const n = music.state?.queue?.length || 0;
      if (n < 2) return botSay('Precisa de 2+ músicas na fila pra embaralhar.');
      await req('music:shuffle');
      return botSay(`Embaralhei as ${n} músicas da fila.`);
    }
    case 'repetir': {
      if (!cur && !music.state?.queue?.length) return botSay('Nada tocando.');
      const a = cmd.arg.toLowerCase();
      const now = music.state?.loop || 'off';
      const mode = /^(n[aã]o|off|desliga)/.test(a) ? 'off' : /^(esta|essa|uma|one|1)/.test(a) ? 'one' : /^(fila|tudo|all)/.test(a) ? 'all' : (now === 'off' ? 'one' : 'off');
      const r = await req('music:loop', { mode });
      if (r?.ok === false) return botSay(esc(r.error || 'Não deu'));
      return botSay({ off: 'Repetição desligada.', all: 'Repetindo a fila: quem acaba volta pro fim.', one: `Repetindo <b>${esc(cur?.title || 'esta música')}</b> sem parar.` }[mode]);
    }
    case 'parar':
      await req('music:stop');
      return botSay('Parei a música e limpei a fila.');
    case 'fila': {
      const q = music.state?.queue || [];
      if (!cur && !q.length) return botSay('Fila vazia. Use <b>/tocar</b> e o nome da música.');
      return botSay(`${cur ? `Tocando: <b>${esc(cur.title)}</b> (pedido por ${esc(cur.by)})` : 'Nada tocando agora.'}${q.length ? `<br>${q.map((x, i) => `${i + 1}. ${esc(x.title)} · ${esc(x.by)}`).join('<br>')}` : '<br>Nada na fila.'}`);
    }
    case 'radio':
      return openRadio();
    case 'som': {
      const g = guildOfChannel(room);
      const list = g?.media?.sound || [];
      if (!list.length) return botSay('Esse bando ainda não tem sons. Na call, clique no botão 🔊 → <b>Adicionar som</b>.');
      const q = cmd.arg.toLowerCase();
      const snd = list.find((x) => x.name.toLowerCase() === q) || list.find((x) => x.name.toLowerCase().includes(q));
      if (!q || !snd) return botSay(`Sons do bando: ${list.map((x) => `<b>${esc(x.emoji)} ${esc(x.name)}</b>`).join(', ')}`);
      const r = await req('sound:play', { soundId: snd.id });
      return r.ok ? null : botSay(esc(r.error || 'Não deu'));
    }
  }
}

function renderTyping() {
  const el = $('#typing');
  if (!el) return;
  const t = S.typing.get(S.view.c);
  const names = t ? [...t.keys()].filter((id) => id !== S.me.id).map((id) => esc(user(id).name)) : [];
  el.innerHTML = !names.length ? '' : names.length === 1 ? `<b>${names[0]}</b> está digitando…` : names.length < 4 ? `<b>${names.join(', ')}</b> estão digitando…` : 'Várias pessoas digitando…';
}

// ---------- call stage ----------
function mountStage(main, ch) {
  disposeStageTiles(); // the old stage's tiles are about to be detached
  main.innerHTML = `
    <header class="main-head"><h3>${icon('volume')}${esc(ch.name)}</h3><span class="spacer"></span>
      <button class="icon-btn" data-full title="Tela cheia">${icon('max')}</button></header>
    <div class="stage" id="stage"><div class="stage-grid"></div><div class="stage-controls"></div></div>`;
  $('[data-full]', main).onclick = () => $('#stage').requestFullscreen?.();
  setupStageControls();
}

let stageRO = null; // one at a time: each mount used to leave one behind on a detached stage
function setupStageControls() {
  const stage = $('#stage');
  if (!stage) return;
  stageRO?.disconnect();
  stageRO = new ResizeObserver(() => layoutStage());
  stageRO.observe(stage);
}

const tileEls = new Map(); // key -> element (reused so <video> doesn't flicker)
// Detached tiles kept their <video> holding remote streams (decoders, frames). Only for a remount
// or leaving the call: never from renderStage, which would blank the live videos.
function disposeStageTiles() {
  for (const el of tileEls.values()) { for (const v of el.querySelectorAll('video')) v.srcObject = null; el.remove(); }
  tileEls.clear();
  golfDrop(); // the 3D view (WebGL context, frame loop) goes with its tile
}
function stageTiles() {
  const roomId = engine.roomId;
  const list = [...(S.voice[roomId] || [])];
  if (!list.some((p) => p.socketId === net.id)) list.unshift({ socketId: net.id, userId: S.me.id, muted: engine.muted, deafened: engine.deafened, video: engine.cam?.id, screen: engine.screen?.id });
  const tiles = [];
  // "Assistir junto": one collective tile (no participant) first in the grid; "Sair do vídeo" leaves a
  // small card to come back.
  const wcur = watch.state?.current;
  if (wcur) tiles.push(watch.leftKey === wcur.key ? { key: 'watch-off', kind: 'watch-off' } : { key: 'watch', kind: 'watch' });
  // The room's game table (joguinhos.md); "Esconder" leaves a small card to come back (until the next match).
  if (game.table) tiles.push(game.minimizado ? { key: 'game-off', kind: 'game-off' } : { key: 'game', kind: 'game' });
  for (const p of list) {
    const isMe = p.socketId === net.id;
    const u = isMe ? S.me : user(p.userId);
    const flags = { muted: isMe ? engine.muted : p.muted, deafened: isMe ? engine.deafened : p.deafened };
    const ver = p.ver;
    if (p.screen || (isMe && engine.screen)) {
      const stream = isMe ? engine.screen : engine.remoteStream(p.socketId, p.screen);
      if (isMe && !S.selfPreview) tiles.push({ key: 'scr:' + p.socketId, kind: 'screen-hidden', sid: p.socketId, isMe, u, flags });
      else if (!isMe && !S.watching.has(p.screen)) tiles.push({ key: 'scr:' + p.socketId, kind: 'screen-off', sid: p.socketId, isMe, u, streamId: p.screen, flags });
      else tiles.push({ key: 'scr:' + p.socketId, kind: 'screen', sid: p.socketId, isMe, u, stream, streamId: p.screen, flags });
    }
    const camStream = isMe ? engine.cam : p.video ? engine.remoteStream(p.socketId, p.video) : null;
    if (camStream) tiles.push({ key: 'cam:' + p.socketId, kind: 'cam', sid: p.socketId, isMe, u, stream: camStream, flags, ver });
    else tiles.push({ key: 'av:' + p.socketId, kind: 'avatar', sid: p.socketId, isMe, u, flags, ver });
  }
  return tiles;
}

function tileAction(act, t, e) {
  if (act.startsWith('w') && act !== 'watch') return watchAction(act, e);
  if (act.startsWith('g')) return gameAction(act, e);
  if (act === 'fs') return (tileEls.get(t.key)?.querySelector('video') || tileEls.get(t.key))?.requestFullscreen?.();
  if (act === 'watch' || act === 'unwatch') {
    const on = act === 'watch';
    on ? S.watching.add(t.streamId) : S.watching.delete(t.streamId);
    if (on) { S.focusKey = t.key; startWatching(t); }
    else stopWatching(t.streamId);
    return renderStage();
  }
  if (act === 'svol') {
    const v = Math.round((engine.settings.streamVolumes?.[t.u.id] ?? 1) * 100);
    return menu(e.clientX - 120, e.clientY - 70, [{ label: `Som da live de ${t.u.name}`, value: v, max: 200, range: (x) => { engine.setStreamVolume(t.u.id, x / 100); saveVoiceSettings(); } }]);
  }
  if (act === 'uvol') {
    const v = Math.round((engine.settings.volumes[t.u.id] ?? 1) * 100);
    return menu(e.clientX - 120, e.clientY - 70, [{ label: `Voz de ${t.u.name}`, value: v, max: 200, range: (x) => { engine.setUserVolume(t.u.id, x / 100); saveVoiceSettings(); } }]);
  }
}

// Lives are watched directly in a P2P call and through the SFU in an SFU call (engine.mode).
// A participant's 'watch' is a comma-joined list of the lives they receive (several can be on stage).
function watches(p, id) { return !!id && !!p.watch && p.watch.split(',').includes(id); }
// switching: called by a P2P<->SFU switch, so the current copy keeps playing until the new one shows.
function startWatching(t, switching = false) {
  const room = S.voice[engine.roomId] || [];
  const sharer = room.find((p) => p.socketId === t.sid);
  const useSfu = engine.mode === 'sfu';
  S.watchVia.set(t.streamId, useSfu ? 'sfu' : 'p2p');
  engine.setWatchState(t.streamId, useSfu ? 'sfu' : 'p2p');
  if (!useSfu) return engine.setWatching(t.streamId, true);
  if (!switching) engine.setWatching(t.streamId, false);
  // Not published yet: the sharer publishes when it sees us in its watch list, and the next
  // voice:update (sharer.rtc.scr) pulls it. If it never shows up, say so (the sharer's own push
  // failure drops the call to P2P, which brings the live back).
  if (sharer?.rtc?.scr && !S.sfuPulling.has(t.streamId)) pullSfu(sharer, t.streamId);
  clearTimeout(S.sfuWaitTimers?.get(t.streamId));
  (S.sfuWaitTimers ||= new Map()).set(t.streamId, setTimeout(() => {
    S.sfuWaitTimers.delete(t.streamId);
    if (!S.watching.has(t.streamId) || S.watchVia.get(t.streamId) !== 'sfu' || engine.mode !== 'sfu' || engine.sfuStreams.has(t.streamId) || S.sfuPulling.has(t.streamId)) return;
    const s = (S.voice[engine.roomId] || []).find((p) => p.socketId !== net.id && p.screen === t.streamId);
    if (s && !s.rtc?.scr) toast(`A live de ${user(s.userId).name} não chegou pelo servidor`, true);
  }, 12000));
}
function stopWatching(streamId) {
  engine.setWatching(streamId, false);
  engine.unwatchSfu(streamId);
  S.watchVia.delete(streamId);
  S.decodeWatch.delete(streamId);
  engine.setWatchState(streamId, null); // drops only this one; other watched lives stay
}
// A live watched directly can sit "connected" with a track that never decodes (or froze): black
// tile until the user stops and watches again. Stalled = nothing decoded yet, or bytes still
// arriving while no frame decodes (a raw capture track of a static window can legitimately stop
// sending, so silence alone is not a stall). 10 s of that: do that same stop/watch toggle for them
// (renegotiation + fresh keyframe, voice untouched), at most twice per live, then say so.
setInterval(async () => {
  if (!engine.roomId) { S.decodeWatch.clear(); return; }
  const room = S.voice[engine.roomId] || [];
  for (const [id, via] of [...S.watchVia]) {
    if (via !== 'p2p' || !S.watching.has(id)) continue;
    const sharer = room.find((p) => p.socketId !== net.id && p.screen === id);
    if (!sharer) continue;
    const prog = await engine.p2pDecodeProgress(sharer.socketId, id).catch(() => null);
    if (!prog || S.watchVia.get(id) !== 'p2p') continue; // no track yet / ICE not up: the ICE watchdog owns that
    // Back from the SFU: its copy played until now; the direct one shows frames, let it go.
    if (prog.frames > 0 && engine.sfuStreams.has(id)) engine.unwatchSfu(id);
    const now = Date.now();
    let w = S.decodeWatch.get(id);
    if (!w) { S.decodeWatch.set(id, { frames: prog.frames, bytes: prog.bytes, since: now, tries: 0, seen: prog.frames > 0 }); continue; }
    if (prog.frames !== w.frames) {
      // Real progress resets the retry budget; a counter restart (our own toggle) does not.
      if (prog.frames > w.frames) w.tries = 0;
      w.frames = prog.frames; w.bytes = prog.bytes; w.since = now; w.seen = prog.frames > 0;
      continue;
    }
    const stall = !w.seen || prog.bytes !== w.bytes;
    w.bytes = prog.bytes;
    if (!stall) { w.since = now; continue; }
    if (now - w.since < 10000 || w.tries > 2) continue;
    w.since = now;
    if (w.tries === 0) sendCallReport('live-freeze', { uid: sharer.userId, via: 'p2p' });
    if (w.tries++ < 2) {
      engine.setWatching(id, false);
      setTimeout(() => { if (S.watching.has(id) && S.watchVia.get(id) === 'p2p') engine.setWatching(id, true); }, 800);
    } else {
      toast(`A live de ${user(sharer.userId).name} não está chegando, tenta parar e assistir de novo`, true);
    }
  }
}, 2000);
// The <video> itself can stay black with frames arriving (15/10: "a live fica preta, a pessoa clica em mim e
// funciona"): its stream got the track back after it attached empty, and moving the element (the click
// re-renders the stage) is what woke it. A live/camera element with a live, unmuted video track and no
// picture for 3 s gets its stream attached again, at most 3 times per stream; the first time sends a
// report (live-freeze, via 'elemento') so the cause shows in the panel.
const blackSince = new WeakMap();
setInterval(() => {
  // minimized (friends play with the app hidden): Chromium may decode no frame then, not a black live
  if (!engine.roomId || document.hidden) return;
  for (const v of $$('#stage video')) {
    if (!v.offsetParent || v.paused) continue; // hidden tile or paused on purpose: not a black live
    const s = v.srcObject, tr = s?.getVideoTracks?.()[0];
    if (!tr || v.videoWidth > 0) { blackSince.delete(v); continue; }
    if (tr.readyState !== 'live' || tr.muted) continue;   // nothing arriving: not this case (keeps the tries)
    const now = Date.now(), b = blackSince.get(v);
    if (!b || b.s !== s) { blackSince.set(v, { s, since: now, tries: 0 }); continue; }
    if (now - b.since < 3000 || b.tries >= 3) continue;
    b.since = now;
    if (!b.tries++) {
      const sid = (v.closest('[data-stats]')?.dataset.stats || '').split('|')[0];
      const p = (S.voice[engine.roomId] || []).find((x) => x.socketId === sid);
      sendCallReport('live-freeze', { uid: p?.userId, via: 'elemento', reason: `video preto rs${v.readyState}${v.paused ? ' pausado' : ''}` });
    }
    v.srcObject = null; v.srcObject = s; v.play().catch(() => {});
  }
}, 1000);
// ---------- call report ("Reportar problema" + automatic when something breaks) ----------
// The call's technical numbers (engine.callReport: per connection its state, ICE pair TYPE and RTT,
// and per stream codec, bitrate, loss, jitter, fps, frames, limitation; never audio, images, text or
// addresses) go to the server for the owner's panel, kept 30 days. Sent when a friend goes unheard,
// a watched live freezes, the SFU falls back, a direct link fails, or on "Reportar problema".
// Automatic ones at most 1 per 2 min; all of them at most 20 a day on this PC (the server has its own cap).
// Automatic ones stop at 15 a day so a bad night never uses up the last "Reportar problema" clicks.
const REPORT = { autoGapMs: 120_000, manualGapMs: 30_000, perDay: 20, autoPerDay: 15, maxChars: 15_000 };
// The server refuses a report over 16 KB: a big call (many links, many streams) is trimmed first,
// keeping what explains most (the inbound streams), then fewer connections.
function trimReport(data) {
  const size = () => JSON.stringify(data).length;
  if (size() <= REPORT.maxChars) return data;
  // The per-minute log shrinks to its last 10 minutes before the connections are cut.
  for (const v of Object.values(data.voiceLog || {})) if (v.pct.length > 10) { v.fromMin += v.pct.length - 10; v.pct = v.pct.slice(-10); }
  if (size() <= REPORT.maxChars) { data.trimmed = true; return data; }
  for (const p of data.peers || []) { if (p.out) p.out = p.out.slice(0, 2); if (p.in) p.in = p.in.slice(0, 4); }
  while (size() > REPORT.maxChars && data.peers?.length > 1) data.peers.pop();
  data.trimmed = true;
  return data;
}
let reportBusy = false;
function reportBudget() {
  const day = new Date().toISOString().slice(0, 10), r = LS.get('reports', null);
  return r && r.day === day ? r : { day, n: 0, autoAt: 0, manualAt: 0 };
}
// Can this PC encode/decode AV1 for a live (plan qualidade-1-3: decides AV1 later), read once per run.
let av1Info = null;
async function av1Support() {
  if (av1Info) return av1Info;
  const mc = navigator.mediaCapabilities;
  if (!mc?.encodingInfo) return (av1Info = { na: true });
  const video = { contentType: 'video/AV1', width: 1280, height: 720, bitrate: 2_500_000, framerate: 30 };
  const pick = (r) => (r ? { ok: !!r.supported, smooth: !!r.smooth, eff: !!r.powerEfficient } : null);
  const [enc, dec] = await Promise.all([
    mc.encodingInfo({ type: 'webrtc', video }).catch(() => null),
    mc.decodingInfo({ type: 'webrtc', video }).catch(() => null),
  ]);
  return (av1Info = { enc: pick(enc), dec: pick(dec) });
}
async function sendCallReport(trigger, info = {}) {
  if (!engine.roomId || !net.connected || reportBusy) return { ok: false, why: 'busy' };
  const b = reportBudget(), now = Date.now(), manual = trigger === 'manual';
  if (b.n >= REPORT.perDay || (!manual && b.n >= REPORT.autoPerDay)) return { ok: false, why: 'day' };
  if (now - ((manual ? b.manualAt : b.autoAt) || 0) < (manual ? REPORT.manualGapMs : REPORT.autoGapMs)) return { ok: false, why: 'soon' };
  // Taken on the attempt: an old server that doesn't know reports must not be asked every time.
  if (manual) b.manualAt = now; else b.autoAt = now;
  LS.set('reports', b);
  reportBusy = true;
  try {
    const data = await engine.callReport();
    data.ver = window.bando.version;
    data.os = window.bando.platform;
    // The PC's load at report time (whole processor, the game included, and the app's own share).
    try { const m = await window.bando.metrics(); data.pc = { cpu: m.sysCpu, app: m.cpu, cores: m.cores, model: m.cpuModel, memFreeMB: m.memFreeMB, memMB: m.memMB, av1: await av1Support() }; } catch {}
    // Was Bando in front or behind a game (Windows may slow down a window in the background).
    data.front = { focus: document.hasFocus(), hidden: document.hidden };
    // "Assistir junto": sync health only (no title, no link).
    if (watch.stats.iframes) data.watch = { ...watch.stats, on: !!watch.state?.current, left: !!watch.leftKey, live: !!watch.state?.current?.live };
    data.voiceLog = voiceLogReport();
    const why = {};
    for (const [k, v] of Object.entries(info || {})) if (['uid', 'via', 'state', 'reason', 'rebuild'].includes(k) && v != null) why[k] = typeof v === 'string' ? v.slice(0, 60) : v;
    data.why = why;
    if (info?.luta && typeof info.luta === 'object') data.luta = info.luta;
    const r = await net.request('call:report', { trigger, data: trimReport(data) });
    if (r?.ok) { b.n++; LS.set('reports', b); }
    return r || { ok: false };
  } catch (e) {
    console.warn('call report', e);
    return { ok: false, why: 'erro' };
  } finally { reportBusy = false; }
}
async function reportProblem() {
  toast('Juntando os números da call…');
  const r = await sendCallReport('manual');
  if (r.ok) return toast('Relatório enviado. Valeu, isso ajuda a achar o problema.');
  const msg = { day: 'Já foram 20 relatórios hoje. Amanhã libera.', soon: 'Você mandou um agora há pouco. Espera uns segundos.', busy: 'Já tem um relatório saindo.' }[r.why];
  toast(msg || (r.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r.error) || 'Não deu pra mandar o relatório', true);
}
engine.addEventListener('sfufail', (e) => sendCallReport('sfu-fallback', { reason: e.detail?.reason }));
// A friend heard my voice badly (server 'report:ask'): my side of that same minute goes too, so the
// report shows whether my PC or my connection is the cause.
net.on('report:ask', () => { if (engine.roomId) sendCallReport('asked', { reason: 'um amigo ouviu sua voz mal' }); });
engine.addEventListener('linkfail', (e) => sendCallReport('link-fail', { uid: e.detail?.userId, state: e.detail?.state, rebuild: e.detail?.rebuild }));
// Past 98% of the month's free tier the server stops handing out relay (TURN): a friend behind some
// networks then never connects. Say why, once per app run, instead of a link that silently fails.
let relayCutSaid = false;
engine.addEventListener('linkfail', () => {
  if (relayCutSaid || engine.relay !== false || engine.sfuBrake !== 'off') return;
  relayCutSaid = true;
  toast('O limite do mês do servidor de conexão acabou: alguns amigos podem não conectar até o dia 1.', true);
});
// My mic hears a voice but what goes out never lights the ring (engine #checkMicDead).
// The engine says it once per call: a report that can't go right now (another one going out, the
// 2 min gap) is retried a few times instead of lost.
engine.addEventListener('micdead', (e) => {
  const d = e.detail || {}, info = { reason: `raw ${d.rawDb} dB, ${d.denoiser || '?'}, ctx ${d.ctx || '?'}, gate ${d.gate ?? '?'}${d.vad ? ' vad' : ''}` };
  const room = engine.roomId;
  const attempt = async (left) => {
    if (engine.roomId !== room) return;
    const r = await sendCallReport('mic-dead', info);
    if (!r.ok && (r.why === 'busy' || r.why === 'soon') && left > 0) setTimeout(() => attempt(left - 1), 30_000);
  };
  attempt(4);
});
// "Voice bad": a friend's voice arrives but the decoder had to invent more than 8% of it over the
// last ~20 s (lost/late packets: the robotic sound). Once per friend per 5 min.
const VOICE_BAD = { windowMs: 20000, pct: 8, gapMs: 300000 };
function checkVoiceBad(u, x, now) {
  if (x.total == null || x.conceal == null) return;
  // Another path (SFU <-> direct link) is another receiver: its counters can't be compared.
  if (u.via !== x.via) { u.via = x.via; u.hist = null; }
  (u.hist ||= []).push({ t: now, c: x.conceal, n: x.total });
  while (u.hist.length > 2 && now - u.hist[1].t >= VOICE_BAD.windowMs) u.hist.shift();
  const old = u.hist[0];
  // Counters went back (the voice moved between SFU and direct link): start the window over.
  if (x.total < old.n || x.conceal < old.c) { u.hist = [u.hist[u.hist.length - 1]]; return; }
  if (now - old.t < VOICE_BAD.windowMs || x.total === old.n) return;
  const pct = ((x.conceal - old.c) * 100) / (x.total - old.n);
  if (pct > VOICE_BAD.pct && !u.badPending && now - (u.badAt || 0) > VOICE_BAD.gapMs) {
    // The 5 min quiet only starts once a report really went out: a refused one ('busy', the 2 min
    // gap) is tried again on a later poll while the voice is still bad.
    u.badPending = true;
    sendCallReport('voice-bad', { uid: x.userId, via: x.via, state: x.state, reason: `${Math.round(pct)}% inventado em 20 s` })
      .then((r) => { if (r.ok || r.why === 'day') u.badAt = Date.now(); }, () => {})
      .finally(() => { u.badPending = false; });
  }
}
// Adaptive buffer per friend: over the last poll (4 s) more than 3% of their voice concealed -> 50 ms
// more buffer here (100 ms steps past 250); a calm minute (under 0.5%) -> 50 ms less. Cuts from a
// shaky Wi-Fi become a little delay instead (engine.setVoiceBuffer).
// Cap 600 ms (13/10): WDOBLIZ sat at the old 250 with 25-30% concealed while losing ~0 packets
// (rtt 5 ms): his voice arrives, late and in bursts. Only a friend who stays bad climbs past 250.
const VOICE_BUF_MAX = 600;
function tuneVoiceBuffer(u, x, now) {
  const prev = u.bufPrev;
  u.bufPrev = { c: x.conceal, n: x.total, via: x.via };
  if (!prev || prev.via !== x.via || x.total == null || x.total <= prev.n || x.conceal < prev.c) { engine.setVoiceBuffer(x.userId, u.buf || 0); return; }
  const pct = ((x.conceal - prev.c) * 100) / (x.total - prev.n);
  if (pct >= 0.5) u.holeAt = now; // calmAt also moves on a step down: avisoOscila needs real holes
  if (pct > 3) { u.buf = Math.min(VOICE_BUF_MAX, (u.buf || 0) + ((u.buf || 0) >= 250 ? 100 : 50)); u.calmAt = now; }
  else if (pct >= 0.5) u.calmAt = now;
  else if (u.buf && now - (u.calmAt || now) >= 60_000) { u.buf = Math.max(0, u.buf - 50); u.calmAt = now; }
  engine.setVoiceBuffer(x.userId, u.buf || 0);
}

// Per-call log per friend (pendência 09/10: "provar se a voz piora com o tempo"): the share of their
// voice the decoder invented minute by minute (not the call's running total, which hides a voice that
// got worse), how many times the link dropped and came back, and how many times the route changed
// (SFU <-> direct link, relay <-> direct). Goes with every call report; numbers only.
const VOICE_LOG = { minutes: 30, minMs: 60000 };
let voiceLog = null; // { room, start, users: { uid: { min: [[conceal, total]...], prev, via, relay, state, wasUp, reconnects, routes } } }
function logVoice(x, now) {
  // Per call session (Codex: leaving and joining the same room again must not reuse the old minutes).
  if (!voiceLog || voiceLog.room !== engine.roomId || voiceLog.seq !== S.callSeq) voiceLog = { room: engine.roomId, seq: S.callSeq, start: now, users: {} };
  const u = (voiceLog.users[x.userId] ||= { min: [], prev: null, reconnects: 0, routes: 0 });
  const route = `${x.via}:${x.relay == null ? '?' : x.relay ? 'relay' : 'direct'}`;
  if (u.route && u.route !== route) u.routes++;
  u.route = route;
  // Back to 'connected' after it had been up and dropped: a reconnect.
  if (x.state === 'connected' && u.state && u.state !== 'connected' && u.wasUp) u.reconnects++;
  if (x.state === 'connected') u.wasUp = true;
  u.state = x.state;
  if (x.total == null || x.conceal == null) return;
  const k = Math.floor((now - voiceLog.start) / VOICE_LOG.minMs), p = u.prev;
  u.prev = { c: x.conceal, n: x.total, via: x.via };
  // Counters restart on another path (SFU <-> direct): that poll counts nothing.
  if (!p || p.via !== x.via || x.total < p.n || x.conceal < p.c) return;
  const slot = (u.min[k] ||= [0, 0]);
  slot[0] += x.conceal - p.c; slot[1] += x.total - p.n;
}
function voiceLogReport() {
  if (!voiceLog || voiceLog.room !== engine.roomId || voiceLog.seq !== S.callSeq) return undefined;
  const out = {};
  for (const [uid, u] of Object.entries(voiceLog.users)) {
    // % invented per minute of the call (null = no voice that minute), the last 30 minutes.
    const last = u.min.length, from = Math.max(0, last - VOICE_LOG.minutes);
    const pct = [];
    for (let i = from; i < last; i++) pct.push(u.min[i]?.[1] ? Math.round((u.min[i][0] * 1000) / u.min[i][1]) / 10 : null);
    out[String(uid).slice(0, 40)] = { fromMin: from, pct, reconnects: u.reconnects, routes: u.routes, route: u.route };
  }
  return Object.keys(out).length ? out : undefined;
}

// "Unheard": a friend in the room with the mic on (not muted by themselves or a moderator) whose
// voice packets stopped arriving for 8 s on the path that plays them. Once per silence per friend;
// friends who joined less than 15 s ago (links still coming up) are left alone.
const heardBy = new Map(); // userId -> { packets, since, done, seen }
setInterval(async () => {
  if (!engine.roomId) { heardBy.clear(); return; }
  const list = await engine.audioIn().catch(() => []);
  const room = S.voice[engine.roomId] || [], now = Date.now();
  for (const x of list) {
    logVoice(x, now);
    const p = room.find((q) => q.userId === x.userId && q.socketId !== net.id);
    let u = heardBy.get(x.userId);
    if (!u) { heardBy.set(x.userId, (u = { packets: null, since: now, done: false, seen: now })); }
    if (!p || p.muted || p.serverMuted || x.packets == null || now - u.seen < 15000) { u.packets = x.packets; u.since = now; u.hist = null; continue; }
    checkVoiceBad(u, x, now);
    tuneVoiceBuffer(u, x, now);
    if (x.packets !== u.packets) { u.packets = x.packets; u.since = now; u.done = false; continue; }
    if (!u.done && now - u.since >= 8000) { u.done = true; sendCallReport('unheard', { uid: x.userId, via: x.via, state: x.state }); }
  }
  for (const id of [...heardBy.keys()]) if (!list.some((x) => x.userId === id)) heardBy.delete(id);
  if (avisoRecebe(list, now)) toast('Sua internet tá perdendo a voz de todo mundo: os amigos podem chegar picotados. Cabo ou Wi-Fi 5 GHz ajudam.', true, 9000);
  if (avisoOscila(now)) toast('Sua internet tá oscilando: a voz da galera chega atrasada pra você. Cabo ou Wi-Fi 5 GHz resolvem.', true, 9000);
}, 4000);
// Voice arriving late and in bursts, without packet loss (13/10, W do GP: the loss warnings never fired):
// 2+ friends held at >= 300 ms of buffer at the same time for 60 s means it's my side, not one friend's.
// Only for me; at most every 10 min, never in the call's first minute (plan qualidade-1-3).
const OSCILA = { bufMs: 300, friends: 2, holdMs: 60_000, gapMs: 600_000, warmMs: 60_000 };
const oscila = { since: 0, said: 0, callAt: 0, room: null };
function avisoOscila(now) {
  if (oscila.room !== engine.roomId) { oscila.room = engine.roomId; oscila.callAt = now; oscila.since = 0; }
  // u.buf only steps down 50 ms a minute: count it only while that friend still has holes (holeAt:
  // concealment >= 0.5% in a recent reading), or a past hiccup warns about a calm connection (Codex).
  const altos = [...heardBy.values()].filter((u) => (u.buf || 0) >= OSCILA.bufMs && now - (u.holeAt || 0) < 60_000).length;
  if (altos < OSCILA.friends) { oscila.since = 0; return false; }
  oscila.since ||= now;
  if (now - oscila.since < OSCILA.holdMs || now - oscila.callAt < OSCILA.warmMs || now - oscila.said < OSCILA.gapMs) return false;
  oscila.said = now;
  return true;
}
// My PC too busy to make my voice (13/10, WDOBLIZ behind a game: 0.65 s of voice per second): under 90%
// for two readings in a row (10 s) -> the light noise filter for the rest of the call (engine.modoLeve),
// a toast for me and a report.
let vozRuim = 0;
setInterval(async () => {
  if (!engine.roomId) { vozRuim = 0; return; }
  const r = await engine.vozSaindo().catch(() => null);
  if (r == null) return;
  vozRuim = r < 0.9 ? vozRuim + 1 : 0;
  if (vozRuim < 2) return;
  vozRuim = 0;
  if (await engine.modoLeve()) {
    toast('Seu PC tá sem fôlego pra limpar sua voz: troquei pro filtro leve nesta call pra ela não picotar.', true, 9000);
    // A report that can't go right now (another one just went, the 2 min gap) is retried a few times.
    const info = { reason: `voz saindo a ${Math.round(r * 100)}%` }, room = engine.roomId;
    const attempt = async (left) => {
      if (engine.roomId !== room) return;
      const rr = await sendCallReport('mic-leve', info);
      if (!rr.ok && (rr.why === 'busy' || rr.why === 'soon') && left > 0) setTimeout(() => attempt(left - 1), 30_000);
    };
    attempt(4);
  }
}, 5000);
// Away from the PC (owner, 13/10: a friend left the PC with the mic on and everyone heard wind for an
// hour): no keyboard/mouse for 5 min and no speech for 5 min -> muted, with a toast. Coming back only
// says so (never unmutes by itself: nobody gets heard without knowing).
const AFK = { idleS: 300, quietMs: 300_000, idle: null }; // idle: tests replace the reading
const afk = { spokeAt: Date.now(), auto: false };
setInterval(() => { if (!engine.roomId || engine.speaking.has('me')) afk.spokeAt = Date.now(); }, 1000);
setInterval(async () => {
  const readIdle = AFK.idle || window.bando.idle;
  if (!engine.roomId || !readIdle) { afk.auto = false; return; }
  const idle = await Promise.resolve(readIdle()).catch(() => 0);
  if (afk.auto) {
    if (idle < 10) { afk.auto = false; if (engine.muted) toast('Você voltou: tá mutado desde que saiu do PC. Clica no mic pra falar.', false, 7000); }
    return;
  }
  if (engine.muted || S.serverMuted || !engine.mic || idle < AFK.idleS || Date.now() - afk.spokeAt < AFK.quietMs) return;
  toggleMute();
  afk.auto = true;
  toast('Você ficou 5 min longe do PC: te mutei pra não passar barulho pra galera.', false, 9000);
}, 15000);

// Mic leaking background noise with the voice gate ("Sensibilidade do mic") off (owner, 13/10: wind
// through WDOBLIZ's mic all call long): over 10% of 3 min leaking -> the gate goes back on, once ever
// (turned off again by hand, it stays off), with a toast.
const GATE_AUTO = { windowMs: 180_000, pct: 0.10 };
const leakHist = [];
setInterval(() => {
  const m = engine.meters.get('me');
  if (!engine.roomId || !m || engine.settings.gate || engine.settings.noise !== 'ai' || LS.get('gateAutoDone', false)) { leakHist.length = 0; return; }
  leakHist.push({ t: Date.now(), ticks: m.ticks || 0, leak: m.leakTicks || 0 });
  while (leakHist.length > 2 && Date.now() - leakHist[1].t >= GATE_AUTO.windowMs) leakHist.shift();
  const a = leakHist[0], b = leakHist[leakHist.length - 1];
  if (b.t - a.t < GATE_AUTO.windowMs || b.ticks <= a.ticks) return;
  if ((b.leak - a.leak) / (b.ticks - a.ticks) <= GATE_AUTO.pct) return;
  LS.set('gateAutoDone', true);
  engine.settings.gate = true; saveVoiceSettings();
  engine.reloadMic().catch(() => {});
  leakHist.length = 0;
  toast('Seu mic tava passando barulho de fundo pra galera: liguei a Sensibilidade do mic. Dá pra desligar em Voz e vídeo.', false, 10000);
}, 15000);
// The other side of it: losing everyone's voice on the way in (recebe-mal.js, plan voz-direta.md).
const avisoRecebe = criarAvisoRecebe();

// "Your internet is losing packets": friends hear the robotic voice, but the person whose Wi-Fi drops
// the packets never knew (call of 09/10). Over ~20 s, more than 5% of my voice lost on the way to
// someone (what their end reports back), with enough packets to mean it: one toast, then 10 min quiet.
const UPLINK_BAD = { windowMs: 20000, pct: 5, minPackets: 400, gapMs: 600000 };
const uplinkHist = new Map(); // path key -> [{ t, sent, lost }]
let uplinkWarnedAt = 0;
setInterval(async () => {
  if (!engine.roomId || engine.muted) { uplinkHist.clear(); return; }
  const list = await engine.micUplink().catch(() => []);
  const now = Date.now();
  let worst = 0;
  for (const x of list) {
    const h = uplinkHist.get(x.key) || [];
    // Counters went back (new link): start over.
    if (h.length && (x.sent < h[h.length - 1].sent || x.lost < h[h.length - 1].lost)) h.length = 0;
    h.push({ t: now, sent: x.sent, lost: x.lost });
    while (h.length > 2 && now - h[1].t >= UPLINK_BAD.windowMs) h.shift();
    uplinkHist.set(x.key, h);
    const old = h[0], sent = x.sent - old.sent, lost = x.lost - old.lost;
    if (now - old.t >= UPLINK_BAD.windowMs && sent >= UPLINK_BAD.minPackets) worst = Math.max(worst, (lost * 100) / sent); // packetsSent already counts the lost ones
  }
  for (const k of [...uplinkHist.keys()]) if (!list.some((x) => x.key === k)) uplinkHist.delete(k);
  if (worst > UPLINK_BAD.pct && now - uplinkWarnedAt > UPLINK_BAD.gapMs) {
    uplinkWarnedAt = now;
    toast('Sua internet tá perdendo pacotes: sua voz pode chegar picotada pros amigos. Cabo ou Wi-Fi 5 GHz ajudam.', true, 9000);
  }
}, 4000);

// Inside an SFU call there is no direct link to fall back to: retry with growing waits (only this
// live: the camera works the same way), and only if the sharer still advertises it after all of them
// does it count as an SFU failure (the whole call back to P2P). Two quick failures used to drop
// everyone's call to P2P over one live (13/10).
const SFU_LIVE_RETRY_S = [2, 5, 15, 45];
function pullSfu(sharer, streamId, tries = 0) {
  const info = { session: sharer.rtc.s, video: sharer.rtc.scr, audio: sharer.rtc.scra };
  S.sfuPulling.add(streamId);
  engine.watchSfu(streamId, sharer.userId, info).then(() => {
    S.sfuPulling.delete(streamId);
    if (S.watchVia.get(streamId) === 'sfu') engine.setWatching(streamId, false); // direct copy no longer needed
  }, (e) => {
    console.warn('sfu pull', e);
    if (e?.sfuOff) { S.sfuPulling.delete(streamId); return engine.sfuLiveFailed(e); } // access withdrawn: quietly P2P, no toast
    const again = () => {
      const now = (S.voice[engine.roomId] || []).find((p) => p.socketId !== net.id && p.screen === streamId);
      return S.watching.has(streamId) && S.watchVia.get(streamId) === 'sfu' && engine.mode === 'sfu' && now?.rtc?.scr ? now : null;
    };
    if (!again()) return S.sfuPulling.delete(streamId);
    if (tries >= SFU_LIVE_RETRY_S.length) { S.sfuPulling.delete(streamId); return engine.sfuLiveFailed(e); }
    if (!tries) toast('Live não chegou pelo servidor, tentando de novo', true);
    setTimeout(() => { const s = again(); if (s && !engine.sfuStreams.has(streamId)) pullSfu(s, streamId, tries + 1); else S.sfuPulling.delete(streamId); }, SFU_LIVE_RETRY_S[tries] * 1000);
  });
}

function renderStage() {
  const stage = $('#stage');
  if (!stage || !engine.roomId) return;
  const grid = $('.stage-grid', stage);
  const tiles = stageTiles();
  if (S.focusKey && !tiles.some((t) => t.key === S.focusKey)) S.focusKey = null;
  const keys = new Set(tiles.map((t) => t.key));
  for (const [k, el] of tileEls) if (!keys.has(k) || !el.isConnected) { if (!keys.has(k)) el.remove(); tileEls.delete(k); }

  let row = $('.focus-row', grid);
  if (S.focusKey) { if (!row) { row = document.createElement('div'); row.className = 'focus-row'; } }
  stage.classList.toggle('focus', !!S.focusKey);

  const ordered = S.focusKey ? [tiles.find((t) => t.key === S.focusKey), ...tiles.filter((t) => t.key !== S.focusKey)] : tiles;
  ordered.forEach((t, i) => {
    let el = tileEls.get(t.key);
    if (!el) {
      el = document.createElement('div');
      el.dataset.key = t.key;
      el.innerHTML = `<div class="tile-body"></div><span class="tag"></span><div class="tile-actions"></div>`;
      el.classList.add('enter');
      el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true });
      el.onclick = (e) => {
        const cur = el._tile;
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act) return tileAction(act, cur, e);
        if (e.target.closest('.game-frame')) { if (S.focusKey !== cur.key) { S.focusKey = cur.key; renderStage(); } return; }
        S.focusKey = S.focusKey === cur.key ? null : cur.key;
        renderStage();
      };
      el.oncontextmenu = (e) => { e.preventDefault(); if (el._tile.u) memberMenu(el._tile.u.id, e.clientX, e.clientY); else if (el._tile.kind === 'watch') watchQueueMenu(e.clientX, e.clientY); };
      tileEls.set(t.key, el);
    }
    el._tile = t;
    const acts = [];
    if (!t.isMe && t.kind === 'screen') acts.push(['svol', 'volume', 'Volume da live']);
    if (!t.isMe && (t.kind === 'avatar' || t.kind === 'cam')) acts.push(['uvol', 'volume', `Volume de ${t.u.name}`]);
    if (t.kind === 'screen' || t.kind === 'cam') acts.push(['fs', 'max', 'Tela cheia']); // the video has it in its own bar
    const actsHTML = acts.map(([a, i, title]) => `<button data-act="${a}" title="${esc(title)}">${icon(i)}</button>`).join('');
    const actsBox = $('.tile-actions', el);
    if (actsBox.dataset.sig !== actsHTML) { actsBox.innerHTML = actsHTML; actsBox.dataset.sig = actsHTML; }
    // Leaving a live is always in sight, with words (owner, 09/10: the hover-only eye was hard to find).
    let leave = $('.tile-leave', el);
    if (!t.isMe && t.kind === 'screen') {
      if (!leave) { leave = document.createElement('button'); leave.className = 'tile-leave'; leave.dataset.act = 'unwatch'; leave.innerHTML = `${icon('eyeOff')}Sair da live`; el.append(leave); }
    } else leave?.remove();
    el.className = `tile ${t.kind === 'cam' ? 'cam' : ''} ${t.isMe && t.kind === 'cam' ? 'self-cam' : ''} ${el.classList.contains('enter') ? 'enter' : ''}`;
    el.dataset.sid = t.kind === 'avatar' || t.kind === 'cam' ? (t.isMe ? 'me' : t.sid) : '';
    const body = $('.tile-body', el);
    body.style.cssText = 'width:100%;height:100%;display:grid;place-items:center';
    if (t.kind === 'watch' || t.kind === 'watch-off') {
      renderWatchTile(el, body, t);
      return;
    }
    if (t.kind === 'game') {
      renderGameTile(el, body);
      return;
    }
    if (t.kind === 'game-off') {
      el.className = `tile watch-tile-wrap ${el.classList.contains('enter') ? 'enter' : ''}`;
      $('.tag', el).hidden = true;
      const tb = game.table;
      if (game.golf) golfDrop();   // a minimized table costs nothing: the view and its loop go away
      const nomes = tb.seats.map((x) => esc(user(x.userId).name)).join(' x ');
      const podeSentar = tb.phase !== 'playing' && tb.seats.length < gameMax(tb) && gameSeatOf(tb, S.me.id) < 0;
      const sub = tb.phase === 'playing' ? `${nomes} jogando` : tb.seats.length ? `${nomes} esperando` : 'mesa vazia';
      const html = `<div class="watch-card">${icon('game')}<b>Mesa de ${GAME_NAMES[tb.game]}</b><small class="muted">${sub}</small><div style="display:flex;gap:8px">${podeSentar ? '<button class="btn primary" data-act="gsit">Sentar</button>' : ''}<button class="btn ${podeSentar ? '' : 'primary'}" data-act="gshow">${tb.phase === 'playing' ? 'Assistir' : 'Ver a mesa'}</button></div></div>`;
      if (body.dataset.sig !== html) { body.innerHTML = html; body.dataset.sig = html; body.dataset.kind = 'game-off'; }
      return;
    }
    if (t.kind === 'avatar') {
      if (body.dataset.kind !== 'avatar' || body.dataset.u !== t.u.id + (t.u.avatar || '') + t.u.color) {
        body.innerHTML = avatar(t.u, { sid: t.isMe ? 'me' : t.sid });
        body.dataset.kind = 'avatar'; body.dataset.u = t.u.id + (t.u.avatar || '') + t.u.color;
      }
    } else if (t.kind === 'screen-off') {
      if (body.dataset.kind !== 'off') {
        body.innerHTML = `<div class="watch-card">${avatar(t.u)}<b>${esc(t.u.name)} está ao vivo</b><button class="btn primary" data-act="watch">${icon('eye')}Assistir</button></div>`;
        body.dataset.kind = 'off';
      }
    } else if (t.kind === 'screen-hidden') {
      body.innerHTML = `<div style="text-align:center"><span class="live-tag">AO VIVO</span><p class="muted" style="margin:8px 0 0">Prévia da sua tela desligada<br><small>(economiza GPU)</small></p></div>`;
      body.dataset.kind = 'hidden';
    } else {
      let v = $('video', body);
      if (!v || body.dataset.kind !== t.kind) {
        body.innerHTML = `<video autoplay playsinline muted></video>${t.kind === 'screen' ? '<span class="live-tag">AO VIVO</span><span class="stats"></span>' : ''}`;
        body.dataset.kind = t.kind;
        v = $('video', body);
      }
      if (v.srcObject !== t.stream) v.srcObject = t.stream || null;
    }
    const isScr = t.kind.startsWith('screen');
    $('.tag', el).innerHTML = `${esc(t.isMe ? 'Você' : t.u.name)}${isScr ? ' · tela' : ''}${!isScr ? (t.flags.deafened ? icon('headOff') : t.flags.muted ? icon('micOff') : '') : ''}`;
    $('.tag', el).hidden = t.kind === 'screen-off';
    const old = !t.isMe && t.ver && newer(window.bando.version, t.ver);
    let ot = $('.old-tag', el);
    if (old && !ot) { ot = document.createElement('span'); ot.className = 'old-tag'; el.append(ot); }
    if (ot) { ot.hidden = !old; ot.textContent = old ? `versão antiga (${t.ver})` : ''; ot.title = 'Peça pra atualizar: funções novas podem bugar entre versões diferentes'; }
    el.dataset.stats = t.kind === 'screen' ? (t.isMe ? 'me' : `${t.sid}|${t.streamId}`) : '';
    // Who's watching this live (everyone reports what they watch in their voice state).
    let vw = $('.viewers', el);
    if (isScr) {
      const sid = t.isMe ? engine.screen?.id : t.streamId;
      const who = (S.voice[engine.roomId] || []).filter((p) => watches(p, sid) && p.socketId !== t.sid).map((p) => user(p.userId).name);
      if (!vw) { vw = document.createElement('span'); vw.className = 'viewers'; el.append(vw); }
      vw.innerHTML = `${icon('eye')}${who.length}`;
      vw.title = who.length ? `Assistindo: ${who.join(', ')}` : 'Ninguém assistindo ainda';
      vw.classList.toggle('zero', !who.length);
    } else vw?.remove();
  });
  // Place tiles only when the order actually changed: moving a <video> pauses it.
  const els = ordered.map((t) => tileEls.get(t.key));
  const wantGrid = S.focusKey ? [els[0], row] : els;
  const wantRow = S.focusKey ? els.slice(1) : [];
  const same = (parent, want) => parent && parent.children.length === want.length && want.every((el, i) => parent.children[i] === el);
  if (!same(grid, wantGrid)) grid.replaceChildren(...wantGrid);
  if (row && S.focusKey && !same(row, wantRow)) row.replaceChildren(...wantRow);
  if (row) row.hidden = !wantRow.length;
  for (const v of $$('video', grid)) if (v.paused && v.srcObject) v.play().catch(() => {});

  const ctl = $('.stage-controls', stage);
  ctl.innerHTML = `
    <button class="ctl ${engine.muted ? 'off' : ''}" data-a="mute" title="Microfone">${icon(engine.muted ? 'micOff' : 'mic')}</button>
    <button class="ctl ${engine.deafened ? 'off' : ''}" data-a="deaf" title="Áudio">${icon(engine.deafened ? 'headOff' : 'head')}</button>
    <button class="ctl ${engine.cam ? 'on' : ''}" data-a="cam" title="Câmera">${icon(engine.cam ? 'video' : 'videoOff')}</button>
    <button class="ctl ${engine.screen ? 'live' : ''}" data-a="screen" title="${engine.screen ? 'Sua transmissão (trocar tela, qualidade, parar)' : 'Transmitir tela'}">${icon('screen')}</button>
    <button class="ctl ${S.musicOpen ? 'on' : ''} ${music.state?.current ? 'playing' : ''}" data-a="music" title="Rádio do bando">${icon('music')}</button>
    <button class="ctl ${watch.state?.current ? 'playing' : ''}" data-a="watch" title="Assistir junto (vídeo do YouTube)">${icon('tv')}</button>
    <button class="ctl ${game.table ? 'playing' : ''}" data-a="game" title="Jogos (xadrez, damas, minigolfe, sinuca)">${icon('game')}</button>
    ${guildOfChannel(engine.roomId) ? `<button class="ctl" data-a="board" title="Sons do bando">${icon('board')}</button>` : ''}
    <button class="ctl leave" data-a="leave" title="Sair da call">${icon('hang')}</button>`;
  const acts = { mute: toggleMute, deaf: toggleDeafen, cam: toggleCamera, screen: toggleScreen, leave: leaveVoice, music: () => { S.musicOpen = !S.musicOpen; renderStage(); }, board: () => openSoundboard($('[data-a="board"]')), watch: openWatchAdd, game: openGameAdd };
  $$('[data-a]', ctl).forEach((b) => (b.onclick = acts[b.dataset.a]));
  renderMusicPanel(stage);
  layoutStage();
  updateSpeaking();
}

function layoutStage() {
  const stage = $('#stage');
  if (!stage) return;
  const grid = $('.stage-grid', stage);
  const all = $$('.tile', grid);
  all.forEach((t) => { t.style.width = ''; t.style.height = ''; });
  const W = grid.clientWidth - 28, H = grid.clientHeight - 28;
  const tiles = $$(':scope > .tile', grid);
  if (W <= 40 || H <= 40 || !tiles.length) return;
  const fit = (w, h) => { const tw = Math.min(w, h * 16 / 9); return [Math.floor(tw), Math.floor(tw * 9 / 16)]; };
  if (S.focusKey) {
    // Focused tile on top, everyone else in a horizontally scrollable strip below.
    const row = $('.focus-row', grid);
    const hasRow = row && !row.hidden && row.children.length;
    const rowH = hasRow ? 112 + 10 : 0;
    const [mw, mh] = fit(W, H - rowH);
    tiles[0].style.width = mw + 'px';
    tiles[0].style.height = mh + 'px';
    grid.style.gridTemplateColumns = '100%';
    grid.style.gridTemplateRows = hasRow ? `${mh}px 112px` : `${mh}px`;
    return;
  }
  // Grid: pick the column count that gives the biggest 16:9 tiles inside W×H.
  const n = tiles.length;
  let best = { w: 0, h: 0, cols: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const [w, h] = fit((W - (cols - 1) * 10) / cols, (H - (rows - 1) * 10) / rows);
    if (w > best.w) best = { w, h, cols };
  }
  grid.style.gridTemplateColumns = `repeat(${best.cols}, ${best.w}px)`;
  grid.style.gridTemplateRows = '';
  tiles.forEach((t) => { t.style.width = best.w + 'px'; t.style.height = best.h + 'px'; });
}

// Sharer's tile line, from the engine's livequality state. Auto mode already stepped down by itself;
// a locked quality can only suggest the lighter choice.
function liveLine(q) {
  const st = q?.state || 'idle';
  if (st === 'ok') return 'Live lisa';
  if (st === 'cpu') return q.auto ? 'PC no limite: baixei um pouco pra não travar' : 'PC no limite: tenta "Mais leve"';
  if (st === 'net') return q.auto ? 'Internet apertou: baixei um pouco pra não travar' : 'Internet apertou: tenta "Mais leve"';
  return 'Ninguém assistindo ainda';
}
// Live quality readout on screen-share tiles (1s cadence, only while visible).
setInterval(async () => {
  if (!engine.roomId) return;
  for (const el of $$('#stage .tile[data-stats]')) {
    const out = $('.stats', el);
    if (!out || !el.dataset.stats) continue;
    const details = LS.get('liveDetails', false);
    out.hidden = false;
    if (el.dataset.stats === 'me') {
      // Plain words by default; the numbers only with "Mostrar detalhes da live".
      if (!details) { out.textContent = liveLine(S.liveQ); continue; }
      const s = await engine.outboundStats();
      if (!s) continue;
      const hw = /MediaFoundation|NVENC|Nv|AMF|QSV|External|Hardware/i.test(s.encoder) ? 'GPU' : s.encoder ? 'CPU' : '';
      out.textContent = `${s.width || '?'}×${s.height || '?'} · ${s.fps || 0}fps${hw ? ' · ' + hw : ''}${s.limited && s.limited !== 'none' ? ' · limitado: ' + ({ bandwidth: 'internet', cpu: 'PC' }[s.limited] || s.limited) : ''}`;
    } else {
      // Viewers see no stats line unless they asked for details (skips the getStats call too).
      if (!details) { out.hidden = true; continue; }
      const [sid, streamId] = el.dataset.stats.split('|');
      const s = await engine.inboundStats(sid, streamId);
      // Through the SFU, Chromium leaves size/fps out of the link report: read what the tile shows.
      const v = $('video', el);
      if (s && v && (!s.width || !s.fps)) {
        const q = v.getVideoPlaybackQuality?.();
        const now = performance.now(), shown = q?.totalVideoFrames || 0;
        const prev = v.__fpsAt;
        v.__fpsAt = { now, shown };
        s.width = s.width || v.videoWidth; s.height = s.height || v.videoHeight;
        if (!s.fps && prev && now > prev.now) s.fps = Math.round(((shown - prev.shown) * 1000) / (now - prev.now));
      }
      if (s) out.textContent = `${s.width || '?'}×${s.height || '?'} · ${s.fps}fps · ${s.mbps} Mbps${s.codec ? ' · ' + s.codec : ''}${s.sfu ? ' · via servidor' : ''}`;
    }
  }
}, 1000);

// In-game overlay: who is in the call, who is talking (main process shows it only when another
// window is in front). Sent only when something changed.
let lastOverlay = '';
window.bando.onOverlayPos?.((p) => { LS.set('overlayCorner', 'custom'); LS.set('overlayPos', p); pushOverlay(); overlayTabRefresh?.(); toast('Posição da sobreposição salva'); });
let overlayTabRefresh = null;
function pushOverlay() {
  if (!window.bando.overlay) return;
  const list = engine.roomId ? (S.voice[engine.roomId] || []) : [];
  const people = list.map((p) => {
    const me = p.socketId === net.id;
    const u = user(p.userId);
    return {
      name: u.name, color: u.color, initials: initials(u.name), me,
      avatar: u.avatar ? S.server + u.avatar : null,
      speaking: engine.speaking.has(me ? 'me' : p.socketId),
      muted: me ? engine.muted : !!p.muted, deafened: me ? engine.deafened : !!p.deafened, live: !!p.screen,
    };
  });
  const st = JSON.stringify({ on: LS.get('overlay', true), corner: LS.get('overlayCorner', 'tl'), pos: LS.get('overlayPos', null), people, scale: LS.get('overlayScale', 100) / 100, bg: LS.get('overlayBg', 72) / 100, bright: LS.get('overlayBright', 100) / 100, onlySpeaking: LS.get('overlayOnlySpeaking', false), names: LS.get('overlayNames', true) });
  if (st === lastOverlay) return;
  lastOverlay = st;
  window.bando.overlay(JSON.parse(st));
}

function updateSpeaking() {
  pushOverlay();
  for (const el of $$('[data-sid]')) {
    const sid = el.dataset.sid;
    if (!sid) { el.classList.remove('speaking', 'leaking'); continue; }
    const key = sid === net.id ? 'me' : sid, talking = engine.roomId ? engine.speaking.has(key) : false;
    el.classList.toggle('speaking', talking);
    // Sound that isn't speech coming from this person (hiss, keyboard, a video): a thin grey ring.
    el.classList.toggle('leaking', !talking && !!engine.roomId && engine.leaking.has(key));
  }
}

function updateBadge() {
  let n = 0;
  for (const v of S.unread.values()) n += v;
  window.bando.badge(n);
}

// Open the radio panel from anywhere: jump to the call view and show the panel.
function openRadio() {
  if (!engine.roomId) return toast('Entre numa call pra usar a Rádio');
  S.musicOpen = true;
  const r = roomLabel(engine.roomId);
  if (S.view.c !== r.c) go(r.g, r.c); else renderStage();
}

// ---------- Assistir junto (plan .specs/planos/youtube-junto.md) ----------
// A YouTube video everyone in the room watches in sync: each PC plays the official embed (our hosted
// player.html) against the server clock, as the Rádio does. The tile is collective (no participant).
// Control (pause, ±10 s, skip): who put it on, a moderator, or anyone once that person left the room.
const watch = { roomId: null, state: null, offset: 0, frame: null, ready: false, loadedKey: null, leftKey: null, sentPaused: null, t: 0, d: 0, yt: -1, lastT: -1, stuckSince: 0, syncing: false, metaKey: null, stats: { corrections: 0, buffering: 0, errors: 0, iframes: 0 } };
const watchPost = (cmd) => watch.frame?.contentWindow?.postMessage({ bando: true, ...cmd }, '*');
const watchPos = (c) => Math.max(0, ((c.pausedAt != null ? c.pausedAt : Date.now() + watch.offset - c.startedAt)) / 1000);
const watchVolume = () => watchPost({ cmd: 'volume', v: engine.deafened ? 0 : LS.get('watchVolume', 80) });
function canControlWatch(c) {
  if (!c) return false;
  if (c.byUserId === S.me.id) return true;
  const g = guildOfChannel(engine.roomId);
  if (g && rank(g, S.me.id) >= 1) return true;
  return !(S.voice[engine.roomId] || []).some((p) => p.userId === c.byUserId);
}
async function loadWatch(roomId) {
  watch.roomId = roomId;
  watch.state = null; // empty while it loads (and if it fails): never the previous room's video
  const r = await net.request('watch:get', { roomId }).catch(() => null);
  if (!r?.ok || engine.roomId !== roomId) return;
  watch.offset = r.now - Date.now();
  watch.state = r.state;
  if (r.state.current) S.focusKey = 'watch'; // joined a room with a video on: it takes the stage
  mark('stage');
}
function resetWatch() {
  watch.state = null; watch.roomId = null; watch.leftKey = null; watch.loadedKey = null; watch.frame = null; watch.ready = false; watch.sentPaused = null;
}
net.on('watch:update', ({ roomId, state, now }) => {
  if (roomId !== engine.roomId) return;
  watch.offset = now - Date.now();
  const before = watch.state?.current?.key;
  watch.state = state;
  if (watch.leftKey && watch.leftKey !== state.current?.key) watch.leftKey = null; // a new video: everyone sees it
  // A new video takes the stage (big tile); clicking it un-features it, as with a live.
  if (state.current && state.current.key !== before) { toast(`${state.current.by} pôs um vídeo: ${state.current.title}`); if (watch.leftKey !== state.current.key) S.focusKey = 'watch'; }
  syncWatch();
  mark('stage');
});
// Drives the player to the shared state. Called on every update and when the player gets ready.
function syncWatch() {
  const c = watch.state?.current;
  if (!watch.frame || !watch.ready) return;
  if (!c) { watchPost({ cmd: 'stop' }); watch.loadedKey = null; return; }
  const paused = c.pausedAt != null;
  if (watch.loadedKey !== c.key) {
    watch.loadedKey = c.key; watch.sentPaused = paused; watch.metaKey = null;
    watchPost(c.live ? { cmd: 'load', id: c.id, playing: !paused } : { cmd: 'load', id: c.id, start: watchPos(c), playing: !paused });
    return;
  }
  if (paused && watch.sentPaused !== true) { watchPost({ cmd: 'pause' }); watch.sentPaused = true; }
  else if (!paused) {
    if (c.live) { if (watch.sentPaused !== false) watchPost({ cmd: 'golive' }); }
    else watchPost({ cmd: 'play', at: watchPos(c) });
    watch.sentPaused = false;
  }
}
window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m?.bandoPlayer || !watch.frame || e.source !== watch.frame.contentWindow) return;
  const c = watch.state?.current;
  if (m.ev === 'ready') { watch.ready = true; watchVolume(); watch.loadedKey = null; syncWatch(); }
  if (m.ev === 'state') { watch.yt = m.state; if (m.state === 3) watch.stats.buffering++; }
  if (m.ev === 'meta' && c && m.id === c.id && watch.metaKey !== c.key) {
    watch.metaKey = c.key;
    if (c.duration == null) net.emit('watch:meta', { roomId: engine.roomId, key: c.key, duration: m.duration, live: m.live });
  }
  if (m.ev === 'time' && c && m.id === c.id) {
    watch.t = m.t; watch.d = m.d;
    // Time not moving while "playing" (an ad, or buffering): no correction, show "sincronizando".
    const now = Date.now();
    if (m.t === watch.lastT && watch.yt === 1) { if (!watch.stuckSince) watch.stuckSince = now; } else watch.stuckSince = 0;
    watch.lastT = m.t;
    const syncing = watch.yt === 3 || (watch.stuckSince && now - watch.stuckSince > 1500);
    if (syncing !== watch.syncing) { watch.syncing = syncing; mark('stage'); }
    if (!syncing && !c.live && c.pausedAt == null && watch.yt === 1 && Math.abs(m.t - watchPos(c)) > 2) {
      watchPost({ cmd: 'seek', at: watchPos(c) }); watch.stats.corrections++;
    }
    updateWatchTime();
  }
  if ((m.ev === 'ended' || m.ev === 'error') && c && m.id === c.id) {
    if (m.ev === 'error') { watch.stats.errors++; toast(`"${c.title}" não toca fora do YouTube`, true); }
    net.emit('watch:ended', { roomId: engine.roomId, key: c.key });
  }
});
const fmtDur = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
function updateWatchTime() {
  const el = $('[data-wtime]'), c = watch.state?.current;
  if (!el || !c) return;
  el.textContent = c.live ? 'AO VIVO' : `${fmtDur(watchPos(c))}${c.duration ? ' / ' + fmtDur(c.duration) : ''}`;
}
setInterval(updateWatchTime, 1000);
function renderWatchTile(el, body, t) {
  const c = watch.state?.current;
  el.className = `tile watch-tile-wrap ${el.classList.contains('enter') ? 'enter' : ''}`;
  el.dataset.sid = '';
  $('.tag', el).hidden = true;
  if (!c) return;
  if (t.kind === 'watch-off') {
    if (body.dataset.kind !== 'watch-off' || body.dataset.key !== c.key) {
      body.innerHTML = `<div class="watch-card">${brand('yt', 'YouTube')}<b>Vídeo rolando: ${esc(c.title)}</b><button class="btn primary" data-act="wjoin">${icon('tv')}Voltar pro vídeo</button></div>`;
      body.dataset.kind = 'watch-off'; body.dataset.key = c.key;
      watch.frame = null; watch.ready = false; watch.loadedKey = null;
    }
    return;
  }
  if (body.dataset.kind !== 'watch') {
    body.innerHTML = `<div class="watch-box"><iframe class="watch-frame" allow="autoplay; encrypted-media; fullscreen" title="Assistir junto"></iframe><div class="watch-sync" hidden>sincronizando…</div><div class="watch-bar"></div></div>`;
    body.dataset.kind = 'watch';
    const f = $('iframe', body);
    f.src = S.server + '/player.html';
    watch.frame = f; watch.ready = false; watch.loadedKey = null; watch.stats.iframes++;
  }
  $('.watch-sync', body).hidden = !watch.syncing;
  const can = canControlWatch(c), paused = c.pausedAt != null, q = watch.state.queue || [];
  // Two groups: what's on (title, who, time) and the buttons. A narrow tile wraps the buttons onto
  // their own line instead of squeezing them over the title.
  const bar = `<div class="watch-info">${brand('yt', 'YouTube')}<b class="watch-title" title="${esc(c.title)}">${esc(c.title)}</b><small class="muted">por ${esc(c.by)}</small><span class="watch-time" data-wtime></span></div>
    <div class="watch-ctl">${can ? `<button data-act="${paused ? 'wplay' : 'wpause'}" title="${paused ? 'Tocar' : 'Pausar'}">${icon(paused ? 'play' : 'pause')}</button>
    ${c.live ? '' : `<button data-act="wback" title="Voltar 10 s">−10</button><button data-act="wfwd" title="Avançar 10 s">+10</button>`}
    ${q.length ? `<button data-act="wskip" title="Próximo vídeo da fila">${icon('skip')}</button>` : ''}` : ''}
    ${q.length ? `<button data-act="wqueue" title="Fila">+${q.length}</button>` : ''}
    <button data-act="wvol" title="Volume do vídeo">${icon('volume')}</button>
    <button class="watch-leave" data-act="wleave" title="Sair do vídeo (só pra você; ele continua pros outros)">${icon('eyeOff')}Sair do vídeo</button>
    <button data-act="wfs" title="Tela cheia">${icon('max')}</button>
    ${can ? `<button class="watch-stop" data-act="wstop" title="Encerrar o vídeo pra todo mundo">${icon('stop')}Encerrar</button>` : ''}</div>`;
  const barEl = $('.watch-bar', body);
  if (barEl.dataset.sig !== bar) { barEl.innerHTML = bar; barEl.dataset.sig = bar; }
  updateWatchTime();
}
function watchAction(act, e) {
  const c = watch.state?.current, roomId = engine.roomId;
  const req = (ev, extra) => net.request(ev, { roomId, ...extra }).then((r) => { if (!r?.ok) toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu', true); });
  if (act === 'wjoin') { watch.leftKey = null; return renderStage(); }
  if (!c) return;
  if (act === 'wleave') { watch.leftKey = c.key; watch.frame = null; watch.ready = false; return renderStage(); }
  if (act === 'wpause') return req('watch:pause', { on: true });
  if (act === 'wplay') return req('watch:pause', { on: false });
  if (act === 'wback') return req('watch:seek', { at: watchPos(c) - 10 });
  if (act === 'wfwd') return req('watch:seek', { at: watchPos(c) + 10 });
  if (act === 'wskip') return req('watch:skip');
  if (act === 'wstop') return req('watch:stop');
  if (act === 'wfs') return (document.fullscreenElement ? document.exitFullscreen() : tileEls.get('watch')?.requestFullscreen())?.catch?.(() => {});
  if (act === 'wqueue') return watchQueueMenu(e.clientX - 160, e.clientY - 20);
  if (act === 'wvol') return menu(e.clientX - 120, e.clientY - 70, [{ label: 'Volume do vídeo (só pra você)', value: LS.get('watchVolume', 80), max: 100, range: (v) => { LS.set('watchVolume', v); watchVolume(); } }]);
}
function watchQueueMenu(x, y) {
  const q = watch.state?.queue || [];
  if (!q.length) return;
  menu(x, y, q.map((it, i) => ({ label: `${i + 1}. ${it.title}${canControlWatch(it) ? ' — tirar' : ''}`, icon: 'tv', run: canControlWatch(it) ? () => net.request('watch:remove', { roomId: engine.roomId, key: it.key }).then((r) => { if (!r?.ok) toast(r?.error || 'Não deu', true); }) : () => {} })));
}
function openWatchAdd() {
  if (!engine.roomId) return toast('Entre numa call pra assistir junto');
  const busy = !!watch.state?.current;
  const m = modal(`
    <form>
      <div class="modal-head"><h2>${brand('yt', 'YouTube')} Assistir junto</h2><p>Cola um link do YouTube (vídeo, Shorts ou live). Todo mundo da call assiste junto, sincronizado.${busy ? ' Já tem vídeo rolando: esse entra na fila.' : ''}</p></div>
      <div class="modal-body">
        <label class="field"><span>Link do YouTube</span><input name="url" placeholder="https://youtu.be/…" required></label>
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">${busy ? 'Pôr na fila' : 'Assistir'}</button></div>
    </form>`);
  const input = $('[name=url]', m.el);
  setTimeout(() => input.focus(), 40);
  $('[data-x]', m.el).onclick = () => m.close();
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('.btn.primary', m.el); btn.disabled = true;
    const r = await net.request('watch:add', { roomId: engine.roomId, url: input.value });
    btn.disabled = false;
    if (!r?.ok) return ($('.form-error', m.el).textContent = r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu');
    m.close();
    if (r.queued) toast(`Na fila (${r.queued}): ${r.title}`);
  };
}

// ---------- Joguinhos (plan .specs/planos/joguinhos.md) ----------
// One table per voice room, held by the server (rules, clocks, ranking). The tile sits on the stage
// next to the video; a click on the board sends the move, the server answers with game:update.
const game = { roomId: null, table: null, offset: 0, sel: null, golf: null, golfHost: null };
const GAME_NAMES = { chess: 'Xadrez', damas: 'Damas', golf: 'Minigolfe', pool: 'Sinuca', luta: 'Luta' };
// Games drawn by their own view object (golf-view, pool-view, luta/mesa) instead of the board tile.
const VIEW_GAMES = new Set(['golf', 'pool', 'luta']);
const POOL_MODES = { eight: 'Bola 8', rotation: 'Sinuquinha', killer: 'Mata-mata' };
const GAME_COLORS = ['w', 'b'];
const GAME_HOW = { mate: 'xeque-mate', tempo: 'acabou o tempo', 'desistência': 'desistência', 'W.O.': 'W.O.', caiu: 'caiu e não voltou', saiu: 'saiu da sala', 'sem lances': 'ficou sem lances', acordo: 'empate combinado', afogamento: 'afogamento', 'repetição': 'repetição', material: 'material insuficiente', '50 lances': '50 lances', '20 lances de dama': '20 lances só de dama', fechada: 'mesa fechada', 'todos caíram': 'todo mundo caiu', parada: 'parada demais', 'sala apagada': 'sala apagada' };
const howText = (h) => GAME_HOW[h] || h;
async function loadGame(roomId) {
  game.roomId = roomId; game.table = null; game.sel = null;
  const r = await net.request('game:get', { roomId }).catch(() => null);
  if (!r?.ok || engine.roomId !== roomId) return;
  game.offset = r.now - Date.now();
  game.table = r.table;
  // joining a call with a table already open: the light card, unless I opened it or sit at it
  if (r.table) game.minimizado = r.table.by !== S.me.id && gameSeatOf(r.table, S.me.id) < 0;
  mark('stage');
}
function resetGame() { golfDrop(); Object.assign(game, { roomId: null, table: null, sel: null, hidden: null, minimizado: false }); if (S.focusKey === 'game') S.focusKey = null; }
// The 3D view (three.js, ~0.7 MB) loads only when a golf table shows up, and goes with it.
function golfDrop() { game.golf?.destroy(); game.golf = null; game.golfHost = null; }
net.on('game:update', ({ roomId, table, now }) => {
  if (roomId !== engine.roomId) return;
  game.offset = now - Date.now();
  const before = game.table;
  game.table = table;
  if (!table) { game.sel = null; game.minimizado = false; golfDrop(); if (S.focusKey === 'game') S.focusKey = null; mark('stage'); return; }
  if (!VIEW_GAMES.has(table.game)) golfDrop();
  else game.golf?.update(table, S.me.id);
  // Sounds only for what just happened, once per app session: joining a call where a table is already
  // open (or the stage being rebuilt) used to play them again out of nowhere (owner, 09/10).
  const nowS = Date.now() + game.offset;
  if (!before && table.by !== S.me.id && nowS - (table.created || 0) < 8000 && firstTime('open:' + roomId + ':' + table.created)) {
    toast(`${user(table.by).name} abriu uma mesa de ${GAME_NAMES[table.game]}`); sfx('open', gameVolume);
  }
  if (table.phase === 'playing' && before && before.phase !== 'playing' && nowS - (table.startedAt || 0) < 8000) sfx('start', gameVolume);
  // A match starting takes the stage; a new turn drops a half-made selection.
  if (table.phase === 'playing' && before?.phase !== 'playing') {
    if (gameSeatOf(table, S.me.id) >= 0) game.minimizado = false;
    if (!game.minimizado) S.focusKey = 'game';
  }
  // a new table opens only for whoever opened it or sits: everybody else gets the light card (no 3D, no
  // fight art downloaded, no animation loop) until they choose to sit or watch (owner, 11/10)
  if (!before || before.created !== table.created) game.minimizado = table.by !== S.me.id && gameSeatOf(table, S.me.id) < 0;
  if (table.turn !== before?.turn || table.matchId !== before?.matchId) game.sel = null;
  if (!VIEW_GAMES.has(table.game) && table.phase === 'playing') {
    if (before?.phase === 'playing' && table.turn !== before.turn) sfx(table.turn && gameSeatOf(table, S.me.id) === GAME_COLORS.indexOf(table.turn) ? 'myTurn' : 'move', gameVolume);
    else if (before && before.phase !== 'playing' && gameSeatOf(table, S.me.id) === 0) sfx('myTurn', gameVolume);
  }
  if (!VIEW_GAMES.has(table.game) && table.phase === 'playing' && (table.turn !== before?.turn || before?.phase !== 'playing')) {
    const mine = gameSeatOf(table, S.me.id) === GAME_COLORS.indexOf(table.turn);
    gameBanner(mine ? 'Sua vez!' : `Vez de ${user(table.seats[GAME_COLORS.indexOf(table.turn)]?.userId).name}`, mine);
  }
  if (table.result && table.result.matchId !== before?.result?.matchId && !VIEW_GAMES.has(table.game)) sfx(table.result.winners.includes(S.me.id) ? 'win' : 'pass', gameVolume);
  const res = table.result;
  if (res && res.matchId !== before?.result?.matchId) {
    toast(res.draw ? `Empate · ${howText(res.how)}` : res.winners.length ? `${res.winners.map((w) => user(w).name).join(' e ')} venceu · ${howText(res.how)}` : `Partida encerrada sem resultado · ${howText(res.how)}`);
  }
  mark('stage');
});
const gameSeatOf = (t, uid) => t.seats.findIndex((s) => s.userId === uid);
// The Hub's 1 s blocks of the fight (spectators only: the fighters get each other's inputs over their channel).
net.on('luta:frames', (d) => { if (d.roomId === engine.roomId && game.table?.game === 'luta') game.golf?.frames?.(d); });
// The other fighter's signalling for the fight's data channel (plan luta-p2p.md).
net.on('luta:signal', (d) => { if (d.roomId === engine.roomId && game.table?.game === 'luta') game.golf?.sinal?.(d); });
const gameOnce = new Set(); // end-of-match notices already shown in this app session (a new 3D view must not replay them)
const firstTime = (k) => (gameOnce.has(k) ? false : (gameOnce.add(k), true));
// "Sua vez!" / "Vez de X" over the board for a moment (after the redraw that the update triggers).
let gameBannerT = 0;
function gameBanner(text, mine) {
  setTimeout(() => {
    const el = $('[data-gbanner]');
    if (!el) return;
    el.textContent = text; el.className = `game-banner show ${mine ? 'mine' : ''}`;
    clearTimeout(gameBannerT);
    gameBannerT = setTimeout(() => { el.className = `game-banner ${mine ? 'mine' : ''}`; }, 1500);
  }, 60);
}
// Game sounds follow the deafen button; their own level lives in localStorage (0..1).
const gameVolume = () => (engine.deafened ? 0 : LS.get('gameVolume', 0.6));
// Milliseconds left on a player's clock right now (null: no clock).
function gameClockLeft(t, i) {
  if (!t.clocks) return null;
  const base = t.clocks[i];
  return t.phase === 'playing' && GAME_COLORS[i] === t.turn ? base - (Date.now() + game.offset - t.turnAt) : base;
}
const fmtGameClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function canManageGame(t) {
  if (t.by === S.me.id) return true;
  const g = guildOfChannel(engine.roomId);
  return !!g && rank(g, S.me.id) >= 1;
}
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// ---- Game frame (owner, 11/10): the side panel became a bar on top of the game + a lobby card over it ----
// Same for every game: name, players (avatar, turn, clock/score), what is going on and the buttons on top; while
// the table waits (no match running) a card in the middle shows the seats (click an empty one to sit), the
// queue, who watches and the big "Começar". Minimize / leave really minimize: the table only comes back by
// itself to whoever is seated when their match starts.
const LUTA_NOMES = { 'joao-gomes': 'João Gomes', 'chico-science': 'Chico Science', balestrin: 'Balestrin', cariani: 'Cariani', bistecone: 'Bistecone', 'eddie-murphy': 'Eddie Murphy', keanu: 'Keanu', jesus: 'Jesus', 'ryan-gosling': 'Ryan Gosling', 'marina-silva': 'Marina Silva', 'peter-griffin': 'Peter Griffin', 'caneta-azul': 'Caneta Azul', 'jin-woo': 'Sung Jin-Woo', nami: 'Nami' };
const gameMax = (tb) => (tb.game === 'pool' ? (tb.mode === 'killer' ? 5 : 2) : tb.game === 'golf' ? 4 : 2);
const gameMin = (tb) => (tb.game === 'golf' ? 1 : 2);
const gameBtns = (list) => list.map(([a, l, k, x]) => `<button class="btn ${k || ''}" data-act="${a}"${x || ''}>${l}</button>`).join('');
function gameChip(uid, { turn = false, info = '', away = false, cor = '' } = {}) {
  return `<div class="gchip ${turn ? 'turn' : ''}"><span class="gav" ${cor}>${avatar(user(uid))}</span><span class="gname">${esc(user(uid).name)}${uid === S.me.id ? ' <small>(você)</small>' : ''}</span>${info}${away ? '<small class="gaway">caiu</small>' : ''}</div>`;
}
// Buttons of the top bar while a match runs (the lobby card has its own while the table waits).
function gameTopBtns(tb, extra = []) {
  const me = gameSeatOf(tb, S.me.id), inQueue = tb.queue.includes(S.me.id), b = [];
  if (tb.phase === 'playing') {
    if (me < 0 && !inQueue) b.push(['gsit', 'Entrar na fila', 'primary']);
    if (inQueue) b.push(['gstand', 'Sair da fila']);
    b.push(...extra);
    if (me >= 0) b.push(['gleave', 'Sair do jogo', 'danger']);
  }
  b.push(['ghide', 'Minimizar', 'ghost']);
  if (canManageGame(tb)) b.push(['gclose', 'Fechar mesa', 'ghost']);
  return b;
}
function gameTop(titulo, chips, status, botoes) {
  return `<div class="game-top"><div class="gt-name">${titulo}</div><div class="gt-chips">${chips}</div><div class="gt-status">${status || ''}</div><div class="gt-btns">${gameBtns(botoes)}</div></div>`;
}
function gameLobby(tb, { titulo, sub = '', topo = '', extras = [] }) {
  const me = gameSeatOf(tb, S.me.id), inQueue = tb.queue.includes(S.me.id), max = gameMax(tb), res = tb.result;
  const ready = tb.ready || [];
  const seats = [];
  for (let i = 0; i < max; i++) {
    const st = tb.seats[i];
    if (st) seats.push(`<div class="glob-seat">${avatar(user(st.userId))}<span class="gname">${esc(user(st.userId).name)}${st.userId === S.me.id ? ' <small>(você)</small>' : ''}</span>${ready.includes(st.userId) ? '<small class="gok">vai jogar</small>' : ''}</div>`);
    else seats.push(me < 0 ? `<button class="glob-seat vago" data-act="gsit">Lugar vago · <b>Sentar</b></button>` : `<div class="glob-seat vago">Lugar vago</div>`);
  }
  const acoes = [];
  if (res && (tb.game === 'golf' || tb.game === 'pool')) acoes.push(['gready', ready.includes(S.me.id) ? 'Não vou jogar' : 'Jogar de novo', ready.includes(S.me.id) ? '' : 'primary']);
  if (me < 0 && !inQueue && tb.seats.length >= max) acoes.push(['gsit', 'Entrar na fila', 'primary']);
  if (inQueue) acoes.push(['gstand', 'Sair da fila']);
  if (canManageGame(tb) && tb.seats.length >= gameMin(tb)) acoes.push(['gstart', 'Começar', 'primary']);
  acoes.push(...extras);
  if (me >= 0) acoes.push(['gleave', 'Sair da mesa']);
  acoes.push(['ghide', 'Minimizar', 'ghost']);
  if (canManageGame(tb)) acoes.push(['gclose', 'Fechar mesa', 'ghost']);
  const resultado = res ? `<div class="glob-result">${res.draw ? 'Empate' : res.winners.length ? `${esc(res.winners.map((w) => user(w).name).join(' e '))} venceu` : 'Sem resultado'} <small>· ${esc(howText(res.how))}${res.ranked ? '' : ' · não contou no ranking'}</small></div>` : '';
  const espera = !canManageGame(tb) && tb.seats.length >= gameMin(tb) ? `<div class="glob-hint">Esperando ${esc(user(tb.by).name)} começar</div>` : tb.seats.length < gameMin(tb) ? '<div class="glob-hint">Esperando alguém sentar</div>' : '';
  const inRoom = new Set((S.voice[engine.roomId] || []).map((p) => p.userId));
  const seated = new Set([...tb.seats.map((x) => x.userId), ...tb.queue]);
  const watching = [...inRoom].filter((u) => !seated.has(u));
  return `<div class="glob"><div class="glob-card">${topo}
    <div class="glob-title">${titulo}</div>${sub ? `<div class="glob-sub">${sub}</div>` : ''}${resultado}
    <div class="glob-seats">${seats.join('')}</div>
    ${tb.queue.length ? `<div class="glist">Próximos: ${tb.queue.map((q, i) => `<b>${i + 1}. ${esc(user(q).name)}</b>`).join(' ')}</div>` : ''}
    ${watching.length ? `<div class="glist">Assistindo: ${watching.map((w) => esc(user(w).name)).join(', ')}</div>` : ''}
    ${espera}
    <div class="glob-acts">${gameBtns(acoes)}</div></div></div>`;
}
// Writes the top bar and the lobby slot only when they changed (the game area underneath is kept).
function gameFrameParts(body, top, lobby) {
  const t = $('.game-top-slot', body), l = $('.glob-slot', body);
  if (t && t.dataset.sig !== top) { t.innerHTML = top; t.dataset.sig = top; }
  if (l && l.dataset.sig !== lobby) { l.innerHTML = lobby; l.dataset.sig = lobby; }
}

function renderGameTile(el, body) {
  const tb = game.table;
  el.className = `tile game-tile ${el.classList.contains('enter') ? 'enter' : ''}`;
  el.dataset.sid = '';
  $('.tag', el).hidden = true;
  if (!tb) return;
  if (tb.game === 'golf') return renderGolfTile(body, tb);
  if (tb.game === 'pool') return renderPoolTile(body, tb);
  if (tb.game === 'luta') return renderLutaTile(body, tb);
  const me = gameSeatOf(tb, S.me.id), myColor = me >= 0 ? GAME_COLORS[me] : null;
  const playing = tb.phase === 'playing';
  const myTurn = playing && myColor === tb.turn;
  const st = playing ? tb.state : tb.lastState || (tb.game === 'chess' ? { fen: START_FEN } : Damas.newGame());
  const flip = myColor === 'b';
  const sel = myTurn ? game.sel : null;
  const board = tb.game === 'chess'
    ? chessHTML(st, { flip, sel, targets: sel ? chessTargets(st.fen, sel) : [], mine: myTurn ? myColor : null })
    : damasHTML(st, { flip, sel, targets: sel ? Object.keys(damasTargets(st, sel)) : [], mine: myTurn ? myColor : null });
  const chips = [0, 1].map((i) => {
    const s = tb.seats[i];
    if (!s) return '';
    const left = gameClockLeft(tb, i);
    return gameChip(s.userId, { turn: playing && tb.turn === GAME_COLORS[i], away: !!tb.away?.[s.userId], info: `<span class="gdot ${GAME_COLORS[i]}" title="${GAME_COLORS[i] === 'w' ? 'Brancas' : 'Pretas'}"></span>${left != null ? `<span class="gclock ${left < 30000 ? 'low' : ''}" data-gclock="${i}">${fmtGameClock(left)}</span>` : ''}` });
  }).join('');
  let status = '';
  if (playing) {
    const who = user(tb.seats[GAME_COLORS.indexOf(tb.turn)].userId).name;
    status = myTurn ? `<b class="gturn">Sua vez${tb.state?.check ? ' · xeque!' : ''}</b>` : `Vez de ${esc(who)}${tb.state?.check ? ' · xeque' : ''}`;
    if (tb.drawOffer) status += ` · ${tb.drawOffer === S.me.id ? 'você propôs empate' : `${esc(user(tb.drawOffer).name)} propôs empate`}`;
  }
  const extra = me >= 0 && playing ? [['gdraw', tb.drawOffer && tb.drawOffer !== S.me.id ? 'Aceitar empate' : 'Propor empate'], ...(!tb.clock && !myTurn ? [['gwo', 'Ganhar por W.O.', '', ' data-gwo disabled']] : [])] : [];
  const titulo = `${GAME_NAMES[tb.game]} <small>· ${tb.clock ? tb.clock / 60 + ' min' : 'sem tempo'}</small>`;
  const top = gameTop(titulo, chips, status, gameTopBtns(tb, extra));
  const lobby = playing ? '' : gameLobby(tb, { titulo: GAME_NAMES[tb.game], sub: tb.clock ? `${tb.clock / 60} min pra cada um` : 'Sem relógio' });
  const html = `<div class="game-frame"><div class="game-top-slot">${top}</div><div class="game-area"><div class="game-board-wrap ${playing || tb.lastState ? '' : 'idle'}">${board}<div class="game-banner" data-gbanner></div></div><div class="glob-slot">${lobby}</div></div></div>`;
  if (body.dataset.sig !== html) { body.innerHTML = html; body.dataset.sig = html; body.dataset.kind = 'game'; }
  updateGameClocks();
}
const GOLF_COLORS = ['#FFFFFF', '#FFD23F', '#5BC0EB', '#FF7AB6']; // same order as golf-view.js
// Builds (once) the frame of a game drawn by its own view: top bar, the host the view lives in, the lobby slot.
function gameViewFrame(body, kind, hostClass) {
  if (body.dataset.kind !== kind) {
    body.innerHTML = `<div class="game-frame view"><div class="game-top-slot"></div><div class="game-area"><div class="golf-host ${hostClass}"></div><div class="glob-slot"></div></div></div>`;
    body.dataset.kind = kind; body.dataset.sig = '';
  }
  return $('.golf-host', body);
}
// Golf: the 3D course fills the tile; strokes and points per player on top.
function renderGolfTile(body, tb) {
  const host = gameViewFrame(body, 'golf', '');
  if (game.golfHost !== host) {
    golfDrop();
    game.golfHost = host;
    import('./games/golf-view.js').then(({ GolfView }) => {
      if (game.golfHost !== host || !host.isConnected) return;
      game.golf = new GolfView(host, {
        now: () => Date.now() + game.offset,
        nameOf: (u) => user(u).name, volume: gameVolume, once: firstTime,
        onGone: (v) => { if (game.golf === v) { game.golf = null; game.golfHost = null; } },
        onShot: (angle, power, at) => net.request('game:move', { roomId: engine.roomId, matchId: game.table?.matchId, move: { angle, power, at } }).then((r) => { if (!r?.ok) toast(r?.error || 'Não deu', true); return !!r?.ok; }),
      });
      if (game.table) game.golf.update(game.table, S.me.id);
    }).catch((e) => toast('O minigolfe não abriu: ' + e.message, true));
  }
  const playing = tb.phase === 'playing', st = playing ? tb.state : tb.lastState;
  const order = st ? st.order : tb.seats.map((x) => x.userId);
  const points = (b) => (b ? b.strokes.reduce((a, x, i) => a + holePoints(x || 0, !!b.holed?.[i]), 0) : 0);
  const chips = playing ? order.map((uid, i) => {
    const b = st?.balls[uid];
    return gameChip(uid, { turn: tb.turn === uid, cor: `style="--ball:${GOLF_COLORS[i % 4]}"`, info: b ? `<span class="gstrokes" title="Tacadas neste buraco (limite 6)">${b.strokes[st.hole] || 0}/6</span><span class="gclock" title="Pontos">${points(b)} pts</span>` : '' });
  }).join('') : '';
  const course = GOLF_COURSES[(st ? st.course : tb.course) || 0] || GOLF_COURSES[0];
  const hole = st ? course.holes[st.hole] : null;
  const status = playing ? `${tb.turn === S.me.id ? '<b class="gturn">Sua vez: puxa pra trás da bola e solta</b>' : `Vez de ${esc(user(tb.turn).name)}`} · <span data-gshot></span>` : '';
  const titulo = `Minigolfe <small>· ${esc(course.name)}${st ? ` · buraco ${st.hole + 1}/${st.holes} · par ${hole.par}` : ''}</small>`;
  // end of the course: the podium goes inside the lobby card
  let topo = '';
  const res = tb.result;
  if (!playing && res && tb.lastState) {
    const ls = tb.lastState, strokesOf = (b) => b.strokes.reduce((a, x) => a + (x || 0), 0), ready = tb.ready || [];
    const rank = ls.order.map((uid) => ({ uid, b: ls.balls[uid] })).sort((a, b) => (a.b.gone - b.b.gone) || points(b.b) - points(a.b) || strokesOf(a.b) - strokesOf(b.b));
    topo = `<div class="golf-podium"><div class="podium-box"><div class="podium-title">Fim do percurso${res.ranked ? '' : ' · treino'}</div>
      ${rank.map(({ uid, b }, i) => `<div class="podium-row ${i === 0 && !b.gone ? 'first' : ''} ${b.gone ? 'gone' : ''}"><span class="podium-pos">${b.gone ? '—' : ['🥇', '🥈', '🥉'][i] || i + 1}</span>${avatar(user(uid))}<span class="podium-name">${esc(user(uid).name)}</span><span class="podium-pts">${points(b)} pts</span><small class="muted">${strokesOf(b)} ${strokesOf(b) === 1 ? 'tacada' : 'tacadas'}</small></div>`).join('')}
      <div class="podium-hint">${ready.length ? `Vão jogar de novo: <b>${ready.map((u) => esc(user(u).name)).join(', ')}</b>` : 'Quem topa outra rodada aperta "Jogar de novo"'}</div></div></div>`;
  }
  const lobby = playing ? '' : gameLobby(tb, { titulo: 'Minigolfe', sub: `${esc(course.name)} · os 9 buracos, até 4 jogadores. Acertou o buraco: pontos (6 na primeira, 1 a menos por tacada). Sozinho é treino.`, topo });
  gameFrameParts(body, gameTop(titulo, chips, status, gameTopBtns(tb)), lobby);
  updateGameClocks();
}
// The strip under a focused tile scrolls sideways with the plain mouse wheel (it has no scrollbar).
document.addEventListener('wheel', (e) => {
  const row = e.target.closest?.('.focus-row');
  if (!row || row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  row.scrollLeft += e.deltaY; e.preventDefault();
}, { passive: false });
// Sinuca (plan sinuca.md): the 3D table fills the tile; the score per mode on top.
function renderPoolTile(body, tb) {
  const host = gameViewFrame(body, 'pool', 'pool-host');
  if (game.golfHost !== host) {
    golfDrop();
    game.golfHost = host;
    import('./games/pool-view.js').then(({ PoolView }) => {
      if (game.golfHost !== host || !host.isConnected) return;
      game.golf = new PoolView(host, {
        now: () => Date.now() + game.offset,
        nameOf: (u) => user(u).name, volume: gameVolume, once: firstTime,
        onGone: (v) => { if (game.golf === v) { game.golf = null; game.golfHost = null; } },
        onShot: (angle, power, at, cue) => net.request('game:move', { roomId: engine.roomId, matchId: game.table?.matchId, move: { angle, power, at, cue } }).then((r) => { if (!r?.ok) toast(r?.error || 'Não deu', true); return !!r?.ok; }),
      });
      if (game.table) game.golf.update(game.table, S.me.id);
    }).catch((e) => toast('A sinuca não abriu: ' + e.message, true));
  }
  const playing = tb.phase === 'playing', st = playing ? tb.state : tb.lastState, mode = tb.mode;
  const ballsLeft = (g) => (st ? (g === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]).filter((id) => st.balls[id]).length : 7);
  const chips = playing ? st.order.map((uid, i) => {
    let info = '';
    if (mode === 'eight') info = st.groups[uid] ? `<span class="gstrokes">${st.groups[uid] === 'solid' ? 'Lisas' : 'Listradas'} · ${ballsLeft(st.groups[uid])}</span>` : '<span class="gstrokes">mesa aberta</span>';
    if (mode === 'rotation') info = `<span class="gclock">${st.scores[uid]} pts</span>`;
    if (mode === 'killer') info = `<span class="gclock lives" title="Vidas">${'♥'.repeat(st.lives[uid])}${'<i>♥</i>'.repeat(3 - st.lives[uid])}</span>`;
    const cor = mode === 'killer' ? `style="--ball:${['#FFFFFF', '#FFD23F', '#5BC0EB', '#FF7AB6', '#9BE15D'][i]}"` : '';
    return gameChip(uid, { turn: tb.turn === uid, info, cor });
  }).join('') : '';
  let status = '';
  if (playing) {
    const tgt = st.mode === 'rotation' ? Math.min(...[1, 2, 3, 4, 5, 6, 7].filter((id) => st.balls[id])) : null;
    status = tb.turn === S.me.id ? `<b class="gturn">${st.ballInHand && mode !== 'killer' ? 'Bola na mão: arrasta a branca e solta, depois mira' : 'Sua vez: arrasta pro lado pra mirar · depois arrasta pra baixo e solta pra tacar · Esc cancela'}</b>` : `Vez de ${esc(user(tb.turn).name)}`;
    if (tgt) status += ` · bola da vez: <b>${tgt}</b>`;
    if (st.shot?.foul) status += ` · <span class="gfoul">Falta: ${esc(st.shot.foul)}</span>`;
    status += ` · <span data-gshot></span>`;
  }
  let topo = '';
  const res = tb.result;
  if (!playing && res && tb.lastState) {
    const ready = tb.ready || [];
    topo = `<div class="golf-podium"><div class="podium-box"><div class="podium-title">${esc(POOL_MODES[mode] || 'Sinuca')}${res.ranked ? '' : ' · não contou'}</div>
      ${res.players.map((uid) => `<div class="podium-row ${res.winners.includes(uid) ? 'first' : ''}"><span class="podium-pos">${res.winners.includes(uid) ? '🏆' : ''}</span>${avatar(user(uid))}<span class="podium-name">${esc(user(uid).name)}</span>${mode === 'rotation' ? `<span class="podium-pts">${tb.lastState.scores?.[uid] ?? 0} pts</span>` : ''}</div>`).join('')}
      <div class="podium-hint">${ready.length ? `Vão jogar de novo: <b>${ready.map((u) => esc(user(u).name)).join(', ')}</b>` : 'Quem topa outra aperta "Jogar de novo"'}</div></div></div>`;
  }
  const sub = mode === 'eight' ? 'Bola 8: lisas x listradas, depois a 8. Regra de bar.' : mode === 'rotation' ? 'Sinuquinha: acerta sempre a menor bola primeiro; cada bola vale o número dela.' : 'Mata-mata: cada um tem sua bola e 3 vidas. Derruba a dos outros; o último vivo vence.';
  const lobby = playing ? '' : gameLobby(tb, { titulo: `Sinuca · ${esc(POOL_MODES[mode] || '')}`, sub, topo });
  gameFrameParts(body, gameTop(`Sinuca <small>· ${esc(POOL_MODES[mode] || '')}</small>`, chips, status, gameTopBtns(tb)), lobby);
  updateGameClocks();
}
// Luta (plan jogo-luta.md): the fight view fills the tile (its own screens: pick, vote, loading, fight, pause).
function renderLutaTile(body, tb) {
  const host = gameViewFrame(body, 'luta', 'luta-slot');
  if (game.golfHost !== host) {
    golfDrop();
    game.golfHost = host;
    import('./games/luta/mesa.js').then(({ LutaView }) => {
      if (game.golfHost !== host || !host.isConnected) return;
      game.golf = new LutaView(host, {
        net, roomId: engine.roomId,
        now: () => Date.now() + game.offset,
        nameOf: (u) => user(u).name, volume: gameVolume,
        base: LS.get('lutaAssets', null) || `${S.server}/luta`,
        ice: () => engine.iceServersAtuais(),
        relatar: (luta) => sendCallReport('luta-trava', { reason: 'luta parada 2 s', luta }),
        onFocar: () => { game.minimizado = false; S.focusKey = 'game'; mark('stage'); },
        onMinimizar: () => gameAction('ghide'),
        onSair: () => gameAction('gleave'),
        // a fight key that is also one of the app's shortcuts with no modifier (push-to-talk on K, say)
        atalhoDaTecla: (code) => {
          const k = domKey({ code });
          if (k == null) return null;
          const NOMES = { ptt: 'falar apertando', mute: 'mutar', deafen: 'desligar o som' };
          for (const [acao, b] of Object.entries(hotkeyMap())) if (b && b.k === k && !b.ctrl && !b.shift && !b.alt && !b.meta) return NOMES[acao] || acao;
          return null;
        },
      });
      if (game.table) game.golf.update(game.table, S.me.id);
    }).catch((e) => toast('A luta não abriu: ' + e.message, true));
  }
  const playing = tb.phase === 'playing', L = tb.luta, et = playing ? L?.etapa : null;
  const NOMES = LUTA_NOMES;
  const chips = playing ? [0, 1].map((i) => {
    const st = tb.seats[i];
    if (!st) return '';
    const boneco = L?.bonecos?.[i] || L?.escolha?.[st.userId]?.boneco;
    return gameChip(st.userId, { away: !!tb.away?.[st.userId], info: boneco ? `<span class="gstrokes">${esc(NOMES[boneco] || boneco)}</span>` : '' });
  }).join('<b class="gvs">x</b>') : '';
  const ETAPA = { boneco: 'Escolhendo os lutadores', mapa: 'Votando no mapa', carregando: 'Carregando a luta', conectando: 'Ligando os lutadores', luta: 'Lutando · Esc pausa', finalizando: 'Conferindo o resultado', apurando: 'Conferindo o resultado' };
  const status = playing ? `<b class="gturn">${ETAPA[et] || ''}</b>` : '';
  const lobby = playing ? '' : gameLobby(tb, { titulo: 'Pancadaria do Bando', sub: 'Luta 1x1, melhor de 3. Quem vence fica, o próximo da fila entra.', extras: [['gtreino', 'Treinar contra o computador'], ['gconfig', 'Configurações']] });
  gameFrameParts(body, gameTop('Luta <small>· melhor de 3</small>', chips, status, gameTopBtns(tb)), lobby);
}
// Clocks and the W.O. countdown tick here, without redrawing the board.
function updateGameClocks() {
  const tb = game.table;
  if (!tb) return;
  for (const el of $$('[data-gclock]')) { const left = gameClockLeft(tb, +el.dataset.gclock); el.textContent = fmtGameClock(left); el.classList.toggle('low', left < 30000); }
  const gs = $('[data-gshot]');
  if (gs && tb.phase === 'playing') { const left = tb.turnAt + 45000 - (Date.now() + game.offset); gs.textContent = left > 45000 ? 'bola rolando' : `${Math.ceil(Math.max(0, left) / 1000)} s`; }
  const wo = $('[data-gwo]');
  if (wo && tb.phase === 'playing') {
    const wait = 180000 - (Date.now() + game.offset - tb.turnAt);
    wo.disabled = wait > 0;
    wo.textContent = wait > 0 ? `W.O. em ${fmtGameClock(wait)}` : 'Ganhar por W.O.';
  }
}
setInterval(updateGameClocks, 500);
function gameAction(act, e = {}) {
  const tb = game.table, roomId = engine.roomId;
  if (!tb) return;
  const req = (ev, extra) => net.request(ev, { roomId, ...extra }).then((r) => { if (!r?.ok) toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu', true); return r; });
  if (act === 'gsq') {
    const sq = e.target.closest('[data-sq]')?.dataset.sq;
    const me = gameSeatOf(tb, S.me.id);
    if (!sq || tb.phase !== 'playing' || GAME_COLORS[me] !== tb.turn) return;
    const st = tb.state;
    if (tb.game === 'chess') {
      if (game.sel && chessTargets(st.fen, game.sel).includes(sq)) { const from = game.sel; game.sel = null; mark('stage'); return req('game:move', { matchId: tb.matchId, move: from + sq }); }
      game.sel = sq !== game.sel && chessTargets(st.fen, sq).length ? sq : null;
    } else {
      const tg = game.sel ? damasTargets(st, game.sel) : {};
      if (tg[sq]) { game.sel = null; mark('stage'); return req('game:move', { matchId: tb.matchId, move: tg[sq] }); }
      game.sel = sq !== game.sel && damasMovable(st).has(sq) ? sq : null;
    }
    return mark('stage');
  }
  if (act === 'gsit') { game.minimizado = false; return req('game:sit'); }
  if (act === 'gready') return req('game:ready');
  if (act === 'gstand') return req('game:stand');
  if (act === 'gstart') return req('game:start');
  if (act === 'gdraw') return req('game:draw');
  if (act === 'gwo') return req('game:wo');
  if (act === 'gresign') return confirmAction('Desistir da partida?', 'Conta como derrota no ranking.', 'Desistir').then((y) => y && req('game:resign'));
  if (act === 'gleave') {
    const mid = tb.phase === 'playing' && gameSeatOf(tb, S.me.id) >= 0;
    const go = () => req('game:leave').then((r) => { if (r?.ok) { game.minimizado = true; S.focusKey = null; mark('stage'); } });
    return mid ? confirmAction('Sair do jogo?', 'A partida está rolando: sair conta como desistência.', 'Sair').then((y) => y && go()) : go();
  }
  if (act === 'ghide') { game.minimizado = true; if (S.focusKey === 'game') S.focusKey = null; return mark('stage'); }
  if (act === 'gshow') { game.minimizado = false; S.focusKey = 'game'; return mark('stage'); }
  if (act === 'gtreino') return game.golf?.comecarTreino?.();
  if (act === 'gconfig') return game.golf?.abrirConfig?.();
  if (act === 'gclose') return confirmAction('Fechar a mesa?', tb.phase === 'playing' ? 'A partida acaba sem resultado pra ninguém.' : 'A mesa e a fila somem.', 'Fechar').then((y) => y && req('game:close'));
}
// Small yes/no modal for the actions that can't be undone.
function confirmAction(title, text, yes) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal(`<div class="modal-head"><h2>${esc(title)}</h2><p>${esc(text)}</p></div><div class="modal-foot"><button class="btn ghost" data-x>Cancelar</button><button class="btn danger" data-y>${esc(yes)}</button></div>`, { onClose: () => { if (!done) resolve(false); } });
    $('[data-x]', m.el).onclick = () => m.close();
    $('[data-y]', m.el).onclick = () => { done = true; resolve(true); m.close(); };
  });
}
function openGameAdd() {
  if (!engine.roomId) return toast('Entre numa call pra jogar');
  if (game.table) { S.focusKey = 'game'; return renderStage(); }
  const pick = { game: 'chess', clock: 0, course: 0, mode: 'eight' };
  const m = modal(`
    <div class="modal-head"><h2>Abrir mesa</h2><p>Quem está na call senta ou entra na fila; o resto assiste no quadrado.</p></div>
    <div class="modal-body">
      <div class="field"><span>Jogo</span><div class="seg" data-k="game"><button class="on" data-v="chess">Xadrez</button><button data-v="damas">Damas</button><button data-v="golf">Minigolfe</button><button data-v="pool">Sinuca</button><button data-v="luta">Luta</button></div></div>
      <div class="field" data-only="pool" hidden><span>Modo</span><div class="seg" data-k="mode"><button class="on" data-v="eight">Bola 8</button><button data-v="rotation">Sinuquinha</button><button data-v="killer">Mata-mata</button></div><small class="muted" data-mode-hint>Lisas x listradas, depois a 8. 2 jogadores.</small></div>
      <div class="field" data-only="golf" hidden><span>Mapa</span><div class="seg" data-k="course">${GOLF_COURSES.map((c, i) => `<button class="${i ? '' : 'on'}" data-v="${i}">${esc(c.name)}</button>`).join('')}</div><small class="muted">A próxima partida na mesa vai pro outro mapa.</small></div>
      <div class="field" data-only="board"><span>Tempo de cada jogador</span><div class="seg" data-k="clock"><button class="on" data-v="0">Sem tempo</button><button data-v="180">3 min</button><button data-v="300">5 min</button><button data-v="600">10 min</button></div></div>
      <p class="form-error"></p>
    </div>
    <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary" data-go>Abrir mesa</button></div>`);
  $$('.seg', m.el).forEach((seg) => $$('button', seg).forEach((b) => (b.onclick = () => {
    $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
    pick[seg.dataset.k] = seg.dataset.k === 'game' || seg.dataset.k === 'mode' ? b.dataset.v : +b.dataset.v;
    $('[data-only="pool"]', m.el).hidden = pick.game !== 'pool';
    $('[data-mode-hint]', m.el).textContent = { eight: 'Lisas x listradas, depois a 8. 2 jogadores.', rotation: 'Acerta sempre a menor bola; cada bola vale o número dela. 2 jogadores.', killer: 'Cada um tem sua bola e 3 vidas. De 2 a 5 jogadores.' }[pick.mode];
    $('[data-only="board"]', m.el).hidden = pick.game === 'golf' || pick.game === 'pool' || pick.game === 'luta';
    $('[data-only="golf"]', m.el).hidden = pick.game !== 'golf';
  })));
  $('[data-x]', m.el).onclick = () => m.close();
  $('[data-go]', m.el).onclick = async () => {
    const r = await net.request('game:open', { roomId: engine.roomId, ...pick });
    if (!r?.ok) return ($('.form-error', m.el).textContent = r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu');
    m.close();
    S.focusKey = 'game';
    mark('stage');
  };
}
async function openRanking(g) {
  const r = await net.request('game:rank', { guildId: g.id }).catch(() => null);
  if (!r?.ok) return toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r?.error || 'Não deu', true);
  let tab = LS.get('rankTab', 'all');
  // Geral: the three games added up.
  const all = {};
  for (const k of Object.keys(GAME_NAMES)) for (const [uid, x] of Object.entries(r.rank[k] || {})) { const e = (all[uid] ||= { w: 0, p: 0 }); e.w += x.w; e.p += x.p; }
  const tabs = { all: 'Geral', ...GAME_NAMES };
  const m = modal(`<div class="modal-head"><h2>Ranking · ${esc(g.name)}</h2><p>Vitórias nas mesas das salas do bando. Geral soma os três jogos; empate conta partida, não vitória.</p></div>
    <div class="modal-body"><div class="seg rank-tabs">${Object.entries(tabs).map(([k, n]) => `<button data-t="${k}">${n}</button>`).join('')}</div><div class="rank-list"></div></div>
    <div class="modal-foot"><button class="btn ghost" data-x>Fechar</button></div>`);
  const draw = () => {
    $$('.rank-tabs button', m.el).forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const rows = Object.entries(tab === 'all' ? all : r.rank[tab] || {}).filter(([uid]) => g.members.includes(uid)).sort((a, b) => b[1].w - a[1].w || a[1].p - b[1].p);
    $('.rank-list', m.el).innerHTML = rows.length ? rows.map(([uid, x], i) => { const u = user(uid); return `<div class="rank-row ${uid === S.me.id ? 'me' : ''}"><span class="rank-pos">${i + 1}</span>${avatar(u)}<span class="rank-name">${esc(u.name)}</span><span class="rank-w">${x.w} ${x.w === 1 ? 'vitória' : 'vitórias'}</span><small class="muted">${x.p} ${x.p === 1 ? 'partida' : 'partidas'} · ${x.p ? Math.round((x.w / x.p) * 100) : 0}%</small></div>`; }).join('') : `<p class="muted rank-empty">${tab === 'all' ? 'Ninguém jogou nada ainda' : `Ninguém jogou ${GAME_NAMES[tab]} ainda`}. Abre uma mesa na call.</p>`;
  };
  $$('.rank-tabs button', m.el).forEach((b) => (b.onclick = () => { tab = b.dataset.t; LS.set('rankTab', tab); draw(); }));
  $('[data-x]', m.el).onclick = () => m.close();
  draw();
}

// ---------- Rádio do bando ----------
// Everyone in the call plays the official YouTube embed locally, synced to the server's clock.
// The embed lives in a page on our server (the YouTube player refuses file:// pages).
const music = { roomId: null, state: null, offset: 0, frame: null, loadedKey: null, t: 0, d: 0, ready: false, paused: null, seen: new Set(), shownNow: null, busy: false, flash: null };
function musicFrame() {
  if (music.frame) return music.frame;
  const f = document.createElement('iframe');
  f.src = S.server + '/player.html';
  f.allow = 'autoplay; encrypted-media';
  f.className = 'music-frame';
  f.title = 'Rádio do bando';
  document.body.append(f);
  music.frame = f;
  return f;
}
const musicPost = (cmd) => music.frame?.contentWindow?.postMessage({ bando: true, ...cmd }, '*');
const musicVolume = () => musicPost({ cmd: 'volume', v: engine.deafened ? 0 : LS.get('musicVolume', 40) });
window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m?.bandoPlayer || e.source !== music.frame?.contentWindow) return;
  const cur = music.state?.current;
  if (m.ev === 'ready') { music.ready = true; musicVolume(); music.loadedKey = null; syncMusic(); }
  if (m.ev === 'time') { music.t = m.t; music.d = m.d; updateMusicProgress(); }
  if ((m.ev === 'ended' || m.ev === 'error') && cur && m.id === cur.id) {
    if (m.ev === 'error') toast(`"${cur.title}" não toca fora do YouTube, pulando`, true);
    net.emit('music:ended', { roomId: music.roomId, key: cur.key, error: m.ev === 'error' });
  }
});
net.on('music:update', ({ roomId, state, now }) => {
  if (roomId !== engine.roomId) return;
  // Announce changes to everyone in the call: new song playing, someone queued something.
  const before = music.state;
  if (before) {
    const cur = state.current;
    // A repeat (same song starting over, or the song that left going back to the end) isn't news.
    const again = before.current && cur?.id === before.current.id && state.loop === 'one';
    if (cur && cur.key !== before.current?.key && !again) toast(`🎵 Tocando: ${cur.title} · pedido por ${cur.by}`);
    const old = new Set((before.queue || []).map((q) => q.key));
    for (const q of state.queue || []) if (!old.has(q.key) && q.by !== S.me.name && !(state.loop === 'all' && q.id === before.current?.id)) toast(`🎵 ${q.by} pôs na fila: ${q.title}`);
  }
  music.offset = now - Date.now();
  music.state = state;
  syncMusic();
  mark('stage', 'voicepanel');
});
async function loadMusic(roomId) {
  music.roomId = roomId;
  const r = await net.request('music:get', { roomId });
  if (!r.ok || engine.roomId !== roomId) return;
  music.offset = r.now - Date.now();
  music.state = r.state;
  syncMusic();
  mark('stage', 'voicepanel');
}
let musicIdleTimer = null; // drops the idle player frame after a while (see syncMusic)
function stopMusic() {
  clearTimeout(musicIdleTimer); musicIdleTimer = null;
  musicPost({ cmd: 'stop' });
  // The YouTube player page stays loaded (100-200 MB) unless removed; the next song reloads it.
  music.frame?.remove();
  music.frame = null;
  music.ready = false;
  Object.assign(music, { roomId: null, state: null, loadedKey: null, t: 0, d: 0, paused: null });
  S.musicOpen = false;
}
function syncMusic() {
  const cur = music.state?.current;
  if (!cur || !engine.roomId) {
    if (music.loadedKey) musicPost({ cmd: 'stop' });
    music.loadedKey = null;
    // Queue ended: free the 100-200 MB player page after 30 s idle (a quick next song keeps it).
    if (music.frame && !musicIdleTimer) musicIdleTimer = setTimeout(() => {
      musicIdleTimer = null;
      if (music.state?.current) return;
      music.frame?.remove(); music.frame = null; music.ready = false; music.loadedKey = null;
    }, 30000);
    return;
  }
  clearTimeout(musicIdleTimer); musicIdleTimer = null;
  musicFrame();
  if (!music.ready) return;
  const paused = cur.pausedAt != null;
  const at = Math.max(0, (paused ? cur.pausedAt : Date.now() + music.offset - cur.startedAt) / 1000);
  if (music.loadedKey !== cur.key) {
    music.loadedKey = cur.key;
    music.paused = paused;
    musicPost({ cmd: 'load', id: cur.id, start: at, playing: !paused });
    musicVolume();
    return;
  }
  if (paused !== music.paused) { music.paused = paused; musicPost(paused ? { cmd: 'pause' } : { cmd: 'play', at }); }
  else if (!paused && Math.abs(music.t - at) > 2.5) musicPost({ cmd: 'seek', at });
}
// The server can't read YouTube playlists (bot wall for its IPs): this PC reads it and sends the list.
async function addMusic(roomId, url) {
  let r = await net.request('music:add', { roomId, url });
  if (!r.ok && r.ytList && window.bando.ytPlaylist) {
    const pl = await window.bando.ytPlaylist(r.ytList).catch(() => null);
    if (pl?.tracks?.length) r = await net.request('music:add', { roomId, items: pl.tracks, label: pl.name });
  }
  return r;
}
function musicThumb(t, size) {
  if (t.id) return `<img src="https://i.ytimg.com/vi/${esc(t.id)}/${size}.jpg" alt="">`;
  return `<span class="music-ph" title="Do Spotify: acha o vídeo quando chegar a vez">${icon('music')}</span>`;
}
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function updateMusicProgress() {
  const bar = $('.music-panel .music-bar i'), time = $('.music-panel [data-time]');
  if (bar && music.d) bar.style.width = Math.min(100, (music.t / music.d) * 100) + '%';
  if (time && music.d) time.textContent = `${fmtClock(music.t)} / ${fmtClock(music.d)}`;
}
function musicFlash(text, bad) {
  music.flash = { text, bad };
  clearTimeout(musicFlash.t);
  musicFlash.t = setTimeout(() => { music.flash = null; const st = $('#stage'); if (st) renderMusicPanel(st); }, 2600);
}
function renderMusicPanel(stage) {
  let panel = $('.music-panel', stage);
  if (!S.musicOpen) { panel?.remove(); return; }
  if (!panel) {
    panel = document.createElement('aside');
    panel.className = 'music-panel';
    stage.append(panel);
  }
  const st = music.state || { queue: [], current: null };
  const cur = st.current;
  const paused = cur?.pausedAt != null;
  const loop = st.loop || 'off';
  const g = guildOfChannel(engine.roomId);
  const tab = g ? S.musicTab || 'queue' : 'queue'; // a call outside a bando has no catalog
  const cat = g && music.catalog?.guildId === g.id ? music.catalog : null;
  // The catalog is asked for when its tab is showing: on open, then again after each new song.
  if (g && tab !== 'queue' && (!cat || (!cat.loading && ((cur && cat.curKey !== cur.key) || (cat.failed && Date.now() - cat.at > 10000))))) loadMusicCatalog(g.id, cur?.key);
  const sig = JSON.stringify([cur?.key, paused, loop, st.queue.map((q) => q.key), music.busy, music.flash?.text, tab, cat?.at, cat?.loading]);
  if (panel.dataset.sig === sig) return;
  panel.dataset.sig = sig;
  const draft = $('[data-url]', panel)?.value || '';
  panel.innerHTML = `
    <div class="row between"><b class="music-title">${icon('music')}Rádio do bando</b><button class="icon-btn" data-mclose title="Fechar">${icon('x')}</button></div>
    ${cur ? `
      <div class="music-now ${music.shownNow !== cur.key ? 'fresh' : ''}">
        ${musicThumb(cur, 'mqdefault')}
        <div><b>${esc(cur.title)}</b><small>${srcIcon(cur)}${esc(cur.author || '')}${cur.author ? ' · ' : ''}pedido por ${esc(cur.by)}</small></div>
      </div>
      <div class="music-bar"><i></i></div>
      <div class="row between"><small class="muted" data-time></small>
        <div class="row" style="gap:4px">
          <button class="icon-btn" data-mpause title="${paused ? 'Tocar' : 'Pausar'}">${icon(paused ? 'play' : 'pause')}</button>
          <button class="icon-btn" data-mskip title="Pular">${icon('skip')}</button>
          <button class="icon-btn ${loop !== 'off' ? 'active' : ''}" data-mloop aria-pressed="${loop !== 'off'}" title="${{ off: 'Repetir: desligado', all: 'Repetindo a fila', one: 'Repetindo esta música' }[loop]}">${icon('repeat')}${loop === 'one' ? '<span class="loop-one">1</span>' : ''}</button>
          <button class="icon-btn" data-mstop title="Parar e limpar a fila">${icon('x')}</button>
        </div>
      </div>` : '<p class="muted">Nada tocando. Digite o nome da música (ex.: billie jean) ou cole um link do YouTube ou do Spotify (música, álbum ou playlist): todo mundo da call ouve junto.</p>'}
    <form class="row" data-madd><input class="input" data-url placeholder="Nome da música ou link" style="flex:1;min-width:0" ${music.busy ? 'disabled' : ''}><button class="btn primary" ${music.busy ? 'disabled' : ''}>${music.busy ? '<i class="spin"></i>Buscando…' : 'Pôr'}</button></form>
    ${music.flash ? `<div class="music-flash ${music.flash.bad ? 'bad' : ''}">${music.flash.bad ? icon('x') : '<svg class="i check" viewBox="0 0 24 24"><path d="M5 12.5 10 17 19 7"/></svg>'}<span>${esc(music.flash.text)}</span></div>` : ''}
    <label class="field"><span>Volume da música (só pra você)</span><input type="range" min="0" max="100" value="${LS.get('musicVolume', 40)}" data-mvol style="accent-color:var(--accent)"></label>
    <div class="pk-tabs music-tabs" role="tablist">
      ${[['queue', `Fila${st.queue.length ? ` · ${st.queue.length}` : ''}`], ...(g ? [['top', 'Mais tocadas'], ['recent', 'Histórico']] : [])].map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-mtab="${k}">${l}</button>`).join('')}
    </div>
    <div class="music-scroll">
    ${tab !== 'queue' ? musicCatalogHTML(tab, cat) : `
    ${st.queue.length > 1 ? `<div class="row" style="gap:4px;justify-content:flex-end"><button class="btn ghost small-btn" data-mshuffle>Embaralhar</button><button class="btn ghost small-btn" data-mclear>Limpar fila</button></div>` : ''}
    ${st.queue.length ? `<div class="music-queue">${st.queue.map((q, i) => `
      <div class="music-q ${music.seen.has(q.key) ? '' : 'fresh'}">
        <span class="music-n">${i + 1}</span>
        ${musicThumb(q, 'default')}
        <div class="music-q-txt"><b title="${esc(q.title)}">${esc(q.title)}</b><small>${srcIcon(q)}${esc(q.by)}</small></div>
        <div class="music-q-acts">
          <button class="icon-btn" data-mjump="${esc(q.key)}" title="Tocar agora">${icon('play')}</button>
          <button class="icon-btn" data-mup="${esc(q.key)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="icon-btn" data-mdown="${esc(q.key)}" title="Descer" ${i === st.queue.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
          <button class="icon-btn" data-mrm="${esc(q.key)}" title="Tirar da fila">${icon('x')}</button>
        </div>
      </div>`).join('')}</div>` : '<p class="muted small" style="margin:0">Pôr outra música com algo tocando manda ela pra cá.</p>'}`}
    </div>`;
  $('[data-url]', panel).value = draft;
  st.queue.forEach((q) => music.seen.add(q.key));
  if (cur) music.shownNow = cur.key;
  const room = engine.roomId;
  const req = (ev, d = {}) => net.request(ev, { roomId: room, ...d }).then((r) => { if (r && r.ok === false && r.error) toast(r.error, true); return r; });
  $('[data-mclose]', panel).onclick = () => { S.musicOpen = false; renderStage(); };
  $('[data-madd]', panel).onsubmit = async (e) => {
    e.preventDefault();
    const inp = $('[data-url]', panel);
    const text = inp.value.trim();
    if (!text || music.busy) return;
    const wasPlaying = !!music.state?.current;
    music.busy = true; inp.value = '';
    renderMusicPanel(stage);
    const r = await addMusic(room, text);
    music.busy = false;
    musicFlash(r.ok ? `${wasPlaying ? 'Na fila' : 'Tocando'}: ${r.title}` : (r.error || 'Não deu'), !r.ok);
    if (!r.ok) { const i = $('[data-url]', panel); if (i) i.value = text; }
    if (r.ok) sound.otherJoin();
    renderMusicPanel(stage);
    $('.music-panel [data-url]')?.focus({ preventScroll: true });
  };
  $('[data-mvol]', panel).oninput = (e) => { LS.set('musicVolume', +e.target.value); musicVolume(); };
  const b = (sel, fn) => { const el = $(sel, panel); if (el) el.onclick = fn; };
  b('[data-mpause]', () => req('music:pause', { on: !paused }));
  b('[data-mskip]', () => req('music:skip'));
  b('[data-mloop]', () => req('music:loop', { mode: { off: 'all', all: 'one', one: 'off' }[loop] }));
  b('[data-mstop]', () => req('music:stop'));
  b('[data-mshuffle]', () => req('music:shuffle'));
  b('[data-mclear]', () => req('music:clear'));
  $$('[data-mrm]', panel).forEach((x) => (x.onclick = () => req('music:remove', { key: x.dataset.mrm })));
  $$('[data-mjump]', panel).forEach((x) => (x.onclick = () => req('music:jump', { key: x.dataset.mjump })));
  $$('[data-mup]', panel).forEach((x) => (x.onclick = () => req('music:move', { key: x.dataset.mup, dir: -1 })));
  $$('[data-mdown]', panel).forEach((x) => (x.onclick = () => req('music:move', { key: x.dataset.mdown, dir: 1 })));
  $$('[data-mtab]', panel).forEach((x) => (x.onclick = () => { S.musicTab = x.dataset.mtab; renderMusicPanel(stage); }));
  // Catalog row: back into the queue (same path as typing it: YouTube id, or the name for Spotify).
  $$('[data-mreplay]', panel).forEach((x) => (x.onclick = async () => {
    const s = (cat?.[tab] || [])[+x.dataset.mreplay];
    if (!s || music.busy) return;
    const wasPlaying = !!music.state?.current;
    music.busy = true; renderMusicPanel(stage);
    const r = await addMusic(room, s.id ? `https://youtu.be/${s.id}` : `${s.title} ${s.author || ''}`.trim());
    music.busy = false;
    musicFlash(r.ok ? `${wasPlaying ? 'Na fila' : 'Tocando'}: ${s.title}` : (r.error || 'Não deu'), !r.ok);
    if (r.ok) sound.otherJoin();
    renderMusicPanel(stage);
  }));
  updateMusicProgress();
}

// ---------- Rádio: catalog of the bando (plan .specs/planos/radio-catalogo.md) ----------
async function loadMusicCatalog(guildId, curKey) {
  const token = (loadMusicCatalog.n = (loadMusicCatalog.n || 0) + 1);
  const prev = music.catalog?.guildId === guildId ? music.catalog : null;
  music.catalog = { ...(prev || { top: [], recent: [] }), guildId, curKey, loading: true };
  // The server counts the new song when it starts: ask a moment later so it's already in.
  if (prev && curKey) await new Promise((r) => setTimeout(r, 1800));
  const r = await net.request('music:catalog', { guildId }).catch(() => null);
  if (token !== loadMusicCatalog.n || music.catalog?.guildId !== guildId) return; // a newer ask wins
  music.catalog = { guildId, curKey, at: Date.now(), loading: false, top: r?.ok ? r.top : prev?.top || [], recent: r?.ok ? r.recent : prev?.recent || [], failed: !r?.ok };
  const st = $('#stage');
  if (st) renderMusicPanel(st);
}
function musicCatalogHTML(tab, cat) {
  const list = cat?.[tab] || [];
  if (!list.length) {
    if (!cat || cat.loading) return '<div class="row muted small"><i class="spin"></i>Carregando…</div>';
    if (cat.failed) return `<div class="music-empty">${icon('x')}<b>Não deu pra carregar</b><span>Tenta de novo daqui a pouco.</span></div>`;
    return `<div class="music-empty">${icon('music')}<b>${tab === 'top' ? 'Ranking vazio' : 'Nada tocou ainda'}</b><span>O que tocar na Rádio deste bando aparece aqui${tab === 'top' ? ', das mais pedidas pras menos' : ', da mais recente pra trás'}.</span></div>`;
  }
  const max = Math.max(...list.map((s) => s.plays || 1));
  return `<div class="music-queue">${list.map((s, i) => `
    <div class="music-q cat ${tab === 'top' && i < 3 ? 'podium' : ''}" ${tab === 'top' ? `style="--share:${Math.max(4, Math.round(((s.plays || 1) / max) * 100))}%"` : ''}>
      ${tab === 'top' ? `<span class="cat-rank">${i + 1}</span>` : ''}
      ${musicThumb(s, 'default')}
      <div class="music-q-txt"><b title="${esc(s.title)}">${esc(s.title)}</b>
        <small>${srcIcon(s)}${tab === 'top' ? esc(s.author || '') : `pedido por ${esc(s.by || '?')} · ${agoMin(s.at)}`}</small></div>
      ${tab === 'top' ? `<span class="cat-plays" title="Tocou ${s.plays} ${s.plays === 1 ? 'vez' : 'vezes'}">${s.plays}×</span>` : ''}
      <div class="music-q-acts"><button class="icon-btn" data-mreplay="${i}" title="Pôr na fila">${icon('play')}</button></div>
    </div>`).join('')}</div>`;
}

// ---------- members ----------
// "na Resenha" / "ao vivo na Resenha" under a member's name while they're in one of this bando's rooms.
// ---------- profile card, nickname, playing/listening (plan .specs/planos/perfil.md) ----------
// Steam's public header image by app id; newer games keep it at a hashed path (app/games.json "img").
let coverFix = {};
window.bando.activity?.covers?.().then((c) => { coverFix = c || {}; }).catch(() => {});
const steamCover = (id) => coverFix[id] || (/^s:\d+$/.test(id || '') ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${id.slice(2)}/header.jpg` : null);
const agoMin = (since) => {
  const m = Math.max(0, Math.round((Date.now() - since) / 60000));
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
const hoursText = (min) => (min < 60 ? `${min} min` : `${Math.round(min / 6) / 10} h`.replace('.', ','));
// "jogando X" / "ouvindo Música · Artista" for the Galera line (inline: inside the room line).
function activityHTML(userId) {
  const a = S.activity.get(userId);
  if (!a || !S.online.has(userId)) return '';
  if (a.game) return `<span class="act">${icon('pad')}jogando ${esc(a.game.name)}</span>`;
  if (a.music) return `<span class="act">${brand('spotify', 'Spotify')}ouvindo ${esc(a.music.title)} · ${esc(a.music.artist)}</span>`;
  return '';
}
const activityLine = (userId) => { const h = activityHTML(userId); return h ? `<small class="act-line">${h}</small>` : ''; };
function coverHTML(id, name) {
  const url = steamCover(id);
  return url ? `<img class="pc-cover" src="${esc(url)}" alt="" loading="lazy">` : `<span class="pc-cover none">${icon('pad')}</span>`;
}

// Minigame record of the bando being viewed (the same numbers as its Ranking, server 'game:rank'),
// fetched when a card opens, kept 60 s.
const rankCache = new Map();
function guildRank(g) {
  const c = rankCache.get(g.id);
  if (c && (c.loading || Date.now() - c.at < 60_000)) return c.rank;
  rankCache.set(g.id, { at: Date.now(), rank: c?.rank || null, loading: true });
  net.request('game:rank', { guildId: g.id }).then((r) => {
    rankCache.set(g.id, { at: Date.now(), rank: r?.ok ? r.rank || {} : c?.rank || null });
    refreshProfile();
  }).catch(() => rankCache.set(g.id, { at: Date.now(), rank: c?.rank || null }));
  return c?.rank || null;
}
// Per game this person has played in the bando: wins, matches, and their place (Ranking order).
function gameStats(g, uid) {
  const rank = guildRank(g);
  if (!rank) return null;
  const out = [];
  for (const [k, name] of Object.entries(GAME_NAMES)) {
    const rows = Object.entries(rank[k] || {}).filter(([id]) => g.members.includes(id)).sort((a, b) => b[1].w - a[1].w || a[1].p - b[1].p);
    const i = rows.findIndex(([id]) => id === uid);
    if (i >= 0 && rows[i][1].p > 0) out.push({ name, w: rows[i][1].w, p: rows[i][1].p, pos: i + 1, of: rows.length });
  }
  return out;
}

let profileEl = null;
function closeProfile() { profileEl?.remove(); profileEl = null; }
document.addEventListener('mousedown', (e) => { if (profileEl && !profileEl.contains(e.target) && !e.target.closest('[data-m], [data-user], .msg .avatar')) closeProfile(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && profileEl) { e.stopImmediatePropagation(); closeProfile(); } }, true);
// GIF photos in lists move only on hover.
document.addEventListener('mouseover', (e) => { const img = e.target.closest?.('img[data-gif]'); if (img) img.src = img.dataset.gif; });
document.addEventListener('mouseout', (e) => { const img = e.target.closest?.('img[data-gif]'); if (img) img.src = img.dataset.still; });

function profileHTML(u, { preview = false } = {}) {
  const g = viewGuild();
  const me = u.id === S.me.id;
  const theme = Array.isArray(u.theme) ? u.theme : null;
  const a = !preview && S.online.has(u.id) ? S.activity.get(u.id) : null;
  const common = !me && !preview ? [...S.guilds.values()].filter((x) => x.members.includes(u.id)) : [];
  const since = u.created ? new Date(u.created).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const games = Array.isArray(u.games) ? u.games.slice(0, 3) : [];
  const role = g ? ROLE[rank(g, u.id)] : null;
  const stats = g && !preview && g.members.includes(u.id) ? gameStats(g, u.id) : null;
  return `
    <div class="pc-banner" style="background:${esc(theme?.[0] || u.color || '#5B6270')}">${u.banner ? `<img src="${esc(S.server + u.banner)}" alt="">` : ''}</div>
    <div class="pc-body">
      <div class="pc-av">${avatar(u, { dot: !preview, anim: true })}</div>
      ${me && !preview ? `<button class="btn small-btn pc-edit" data-edit>${icon('edit')}Editar perfil</button>` : ''}
      <div class="pc-card">
        <h2 class="pc-name">${esc(u.name)}${role ? `<span class="role-badge ${role.cls}" title="${role.name}">${icon(role.icon)}</span>` : ''}${apoioBadge(u)}</h2>
        ${apoiador(u) ? `<div class="pc-apoio">★ Apoiador do Bando até ${apoioData(u)}</div>` : ''}
        <div class="pc-handle">@${esc(u.username || '')}${u.profileName ? ` · <span title="Nome do perfil">${esc(u.profileName)}</span>` : ''}</div>
        ${u.status ? `<div class="pc-status">${esc(u.status)}</div>` : ''}
        ${u.bio ? `<div class="pc-sec"><span class="label">Sobre mim</span><p class="pc-bio">${esc(u.bio)}</p></div>` : ''}
        ${a?.game ? `<div class="pc-sec"><span class="label">Jogando agora</span><div class="pc-act">${coverHTML(a.game.id)}<div><b>${esc(a.game.name)}</b><small>${agoMin(a.game.since)}</small></div></div></div>` : ''}
        ${a?.music ? `<div class="pc-sec"><span class="label">Ouvindo agora</span><div class="pc-act music">${brand('spotify', 'Spotify')}<div><b>${esc(a.music.title)}</b><small>${esc(a.music.artist)}</small></div></div></div>` : ''}
        ${games.length ? `<div class="pc-sec"><span class="label">Mais joga</span><div class="pc-games">${games.map((x) => `<div class="pc-game" title="${esc(x.name)}">${coverHTML(x.id)}<b>${esc(x.name)}</b><small>${hoursText(x.min)}</small></div>`).join('')}</div></div>` : ''}
        ${stats?.length ? `<div class="pc-sec"><span class="label">Joguinhos em ${esc(g.name)}</span><div class="pc-stats">${stats.map((x) => `<div class="pc-stat"><b>${esc(x.name)}</b><span>${x.w} ${x.w === 1 ? 'vitória' : 'vitórias'} · ${x.p} ${x.p === 1 ? 'partida' : 'partidas'} · ${Math.round((x.w / x.p) * 100)}%</span><i class="${x.pos === 1 ? 'top' : ''}">${x.pos}º</i></div>`).join('')}</div><button class="pc-link" data-rank>Ver ranking do bando</button></div>` : ''}
        ${common.length ? `<div class="pc-sec"><span class="label">Bandos em comum · ${common.length}</span><div class="pc-common">${common.slice(0, 6).map((x) => `<span class="pc-chip">${x.icon ? `<img src="${esc(S.server + x.icon)}" alt="">` : `<i>${esc(initials(x.name))}</i>`}${esc(x.name)}</span>`).join('')}</div></div>` : ''}
        ${since ? `<div class="pc-sec"><span class="label">Membro desde</span><p>${since}</p></div>` : ''}
        ${!me && !preview ? `<div class="pc-actions"><button class="btn primary" data-dm>${icon('chat')}Mensagem</button><button class="btn" data-call>${icon('phone')}Ligar</button></div>` : ''}
      </div>
    </div>`;
}
function paintProfile(el, u, opts) {
  const theme = Array.isArray(u.theme) ? u.theme : null;
  el.style.background = theme ? `linear-gradient(180deg, ${theme[0]}, ${theme[1]})` : '';
  el.classList.toggle('themed', !!theme);
  el.innerHTML = profileHTML(u, opts);
  // A cover that doesn't load becomes the controller icon (inline onerror is blocked by the CSP).
  $$('img.pc-cover', el).forEach((img) => img.addEventListener('error', () => { const n = document.createElement('span'); n.className = 'pc-cover none'; n.innerHTML = icon('pad'); img.replaceWith(n); }, { once: true }));
}

// Opens the card next to what was clicked (a Galera row, a name or photo in the chat).
function openProfile(userId, anchor) {
  if (!userId) return;
  closeMenu();
  if (profileEl?.dataset.uid === userId) return closeProfile();
  closeProfile();
  const el = document.createElement('div');
  el.className = 'profile-card';
  el.dataset.uid = userId;
  el.setAttribute('role', 'dialog');
  const draw = () => {
    paintProfile(el, user(userId));
    const dm = $('[data-dm]', el), call = $('[data-call]', el), edit = $('[data-edit]', el);
    if (dm) dm.onclick = () => { closeProfile(); openDM(userId); };
    if (call) call.onclick = () => { closeProfile(); openDM(userId, true); };
    if (edit) edit.onclick = () => { closeProfile(); openSettings('conta'); };
    const rk = $('[data-rank]', el);
    if (rk) rk.onclick = () => { const g = viewGuild(); closeProfile(); if (g) openRanking(g); };
  };
  draw();
  el._redraw = draw;
  document.body.append(el);
  const r = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2, right: innerWidth / 2, top: 120, width: 0 };
  const w = el.offsetWidth, h = el.offsetHeight;
  // Galera is on the right: open to the left of the row. Elsewhere: to the right of what was clicked.
  let x = r.left > innerWidth / 2 ? r.left - w - 12 : r.right + 12;
  x = Math.max(8, Math.min(x, innerWidth - w - 8));
  const y = Math.max(8, Math.min(r.top - 20, innerHeight - h - 8));
  el.style.left = x + 'px'; el.style.top = y + 'px';
  el.style.transformOrigin = r.left > innerWidth / 2 ? 'right top' : 'left top';
  profileEl = el;
}
// Live data changed (profile saved, started a game): the open card follows.
const refreshProfile = () => profileEl?._redraw?.();

function openNick(g, userId) {
  const u = user(userId), mine = userId === S.me.id;
  const cur = g.nicks?.[userId] || '';
  const m = modal(`
    <div class="modal-head"><h2>${mine ? 'Seu apelido' : `Apelido de ${esc(S.users.get(userId)?.name || u.name)}`} em ${esc(g.name)}</h2><p>Só vale neste bando. Nos outros e nas conversas privadas aparece o nome do perfil${mine ? '' : ` (${esc(S.users.get(userId)?.name || '')})`}.</p></div>
    <label class="field"><span>Apelido</span><input data-nick maxlength="32" placeholder="${esc(S.users.get(userId)?.name || '')}" value="${esc(cur)}"></label>
    <div class="modal-foot">${cur ? '<button class="btn ghost" data-clear>Tirar apelido</button>' : ''}<button class="btn ghost" data-x>Cancelar</button><button class="btn primary" data-ok>Salvar</button></div>`);
  const save = async (nick) => {
    const r = await net.request('guild:nick', { guildId: g.id, userId, nick });
    if (!r?.ok) return toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem apelido' : r?.error || 'Não deu pra salvar', true);
    m.close();
    toast(nick ? 'Apelido salvo' : 'Apelido tirado');
  };
  $('[data-x]', m.el).onclick = () => m.close();
  $('[data-ok]', m.el).onclick = () => save($('[data-nick]', m.el).value.trim());
  $('[data-nick]', m.el).onkeydown = (e) => { if (e.key === 'Enter') save(e.target.value.trim()); };
  const clear = $('[data-clear]', m.el);
  if (clear) clear.onclick = () => save('');
}

// ----- playing / listening detection (app/activity.js runs in the main process) -----
// Two switches (Minha conta), on by default; the first detection shows a notice once.
const act = {
  timer: null,
  sent: 'null',        // last activity:set payload (JSON), resent after a reconnect
  game: null,          // { id, name, since } being played now
  music: null,
};
const actOn = (k) => LS.get(k === 'game' ? 'actGames' : 'actMusic', true);
function actPayload() {
  return { game: actOn('game') && act.game ? act.game : null, music: actOn('music') && act.music ? act.music : null };
}
function actSend(force) {
  const p = actPayload(), key = JSON.stringify(p);
  if (!force && key === act.sent) return;
  net.request('activity:set', p).then((r) => { if (r?.ok) act.sent = key; else if (r?.error !== 'evento desconhecido') act.sent = 'retry'; });
  S.activity.set(S.me.id, p.game || p.music ? p : null);
  if (!p.game && !p.music) S.activity.delete(S.me.id);
  mark('members'); refreshProfile();
}
// Finished play sessions wait here until the server says ok (it dedupes by sid), so a session that
// ends with the connection down is sent on the next connect.
function gameQueueFlush() {
  const q = LS.get('gameQueue', []);
  if (!q.length || !net.connected) return;
  const [first] = q;
  net.request('games:add', first).then((r) => {
    if (r?.ok || r?.error === 'Partida inválida') { LS.set('gameQueue', LS.get('gameQueue', []).filter((x) => x.sid !== first.sid)); gameQueueFlush(); }
  });
}
function gameEnded(g) {
  const min = Math.round((Date.now() - g.since) / 60000);
  if (min < 1 || !actOn('game')) return;
  const q = LS.get('gameQueue', []);
  q.push({ id: g.id, name: g.name, min: Math.min(720, min), sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8) });
  LS.set('gameQueue', q.slice(-30));
  gameQueueFlush();
}
function actNotice() {
  if (LS.get('actNoticed', false)) return;
  LS.set('actNoticed', true);
  const m = modal(`
    <div class="modal-head"><h2>Seu perfil mostra o que você joga</h2><p>Quem está nos seus bandos e conversas vê o jogo aberto e a música do Spotify, tipo "jogando Valorant". Dá pra desligar quando quiser em Minha conta.</p></div>
    <div class="modal-foot"><button class="btn ghost" data-off>Desligar</button><button class="btn primary" data-ok>Beleza</button></div>`);
  $('[data-ok]', m.el).onclick = () => m.close();
  $('[data-off]', m.el).onclick = () => { LS.set('actGames', false); LS.set('actMusic', false); m.close(); actSend(); toast('Desligado: ninguém vê o que você joga ou ouve'); };
}
async function actScan() {
  if (!window.bando.activity || !S.me) return;
  let r;
  try { r = await window.bando.activity.scan({ custom: LS.get('customGames', []), games: actOn('game'), music: actOn('music') }); } catch { return; }
  const now = Date.now();
  const g = r?.game || null, mu = r?.music || null;
  if ((g?.id || null) !== (act.game?.id || null)) {
    if (act.game) gameEnded(act.game);
    act.game = g ? { id: g.id, name: g.name, since: now } : null;
  }
  const mkey = mu ? mu.artist + '\n' + mu.title : null;
  if (mkey !== (act.music ? act.music.artist + '\n' + act.music.title : null)) act.music = mu ? { title: mu.title, artist: mu.artist, since: now } : null;
  if ((act.game && actOn('game')) || (act.music && actOn('music'))) actNotice();
  actSend();
}
function actStart() {
  if (act.timer || !window.bando.activity) return;
  act.timer = setInterval(actScan, 20_000);
  setTimeout(actScan, 3000);
}
// Closing the app ends the session being played: queued now, sent on the next start.
window.addEventListener('beforeunload', () => { if (act.game) gameEnded(act.game); });

// The room someone is in; `extra` (what they're playing/listening to) goes on its own line under it.
function whereIs(g, userId, extra = '') {
  for (const c of g.channels) {
    const p = (S.voice[c.id] || []).find((x) => x.userId === userId);
    if (p) return `<small class="where ${p.screen ? 'live' : ''}">${p.screen ? 'ao vivo' : icon('volume')} na ${esc(c.name)}</small>${extra ? `<small class="act-line">${extra}</small>` : ''}`;
  }
  return '';
}
function renderMembers() {
  const el = $('#members');
  if (S.view.g === 'home') { el.hidden = true; return; }
  const g = S.guilds.get(S.view.g);
  if (!g) { el.hidden = true; return; }
  el.hidden = false;
  const members = g.members.map(user).sort((a, b) => rank(g, b.id) - rank(g, a.id) || a.name.localeCompare(b.name));
  const on = members.filter((u) => S.online.has(u.id));
  const off = members.filter((u) => !S.online.has(u.id));
  const row = (u) => `<button class="member ${S.online.has(u.id) ? '' : 'off'}" data-m="${u.id}">${avatar(u, { dot: true })}
    <span class="who"><b>${esc(u.name)}${ROLE[rank(g, u.id)] ? `<span class="role-badge ${ROLE[rank(g, u.id)].cls}" title="${ROLE[rank(g, u.id)].name}">${icon(ROLE[rank(g, u.id)].icon)}</span>` : ''}${apoioBadge(u)}</b>${whereIs(g, u.id, activityHTML(u.id)) || (u.id === S.me.id && meInvisible() ? '<small class="inv-tag">Invisível</small>' : activityLine(u.id) || (u.status ? `<small>${esc(u.status)}</small>` : g.voiceBans?.[u.id] ? '<small>banido das calls</small>' : ''))}</span></button>`;
  el.innerHTML = `<span class="label">Galera on · ${on.length}</span>${on.map(row).join('')}${off.length ? `<span class="label">Fora · ${off.length}</span>${off.map(row).join('')}` : ''}`;
  $$('[data-m]', el).forEach((b) => {
    b.onclick = () => openProfile(b.dataset.m, b);
    b.oncontextmenu = (e) => { e.preventDefault(); memberMenu(b.dataset.m, e.clientX, e.clientY); };
  });
}

async function marcarApoio(userId) {
  const r = await net.request('apoio:marcar', { userId });
  if (!r?.ok) return toast(r?.error === 'evento desconhecido' ? 'O servidor ainda não tem o apoio' : r?.error || 'Não deu', true);
  toast(`${S.users.get(userId)?.name || 'Pessoa'} é apoiador até ${new Date(r.apoioAte).toLocaleDateString('pt-BR')}`);
}
async function tirarApoio(userId) {
  if (!(await confirmDialog('Tirar o selo de apoiador?', 'O selo e o nome dourado somem agora.', 'Tirar'))) return;
  const r = await net.request('apoio:tirar', { userId });
  toast(r?.ok ? 'Selo tirado' : r?.error || 'Não deu', !r?.ok);
}
function memberMenu(userId, x, y) {
  if (!userId) return;
  if (userId === S.me.id) return statusMenu(x, y);
  const u = user(userId);
  const g = S.view.g !== 'home' ? S.guilds.get(S.view.g) : null;
  const inMyCall = engine.roomId && (S.voice[engine.roomId] || []).some((p) => p.userId === userId);
  const items = [
    { label: 'Ver perfil', icon: 'users', run: () => openProfile(userId) },
    { label: `Mensagem pra ${u.name}`, icon: 'chat', run: () => openDM(userId) },
    { label: 'Ligar', icon: 'phone', run: () => openDM(userId, true) },
  ];
  if (g && g.members.includes(userId) && canAct(g, userId, 2)) items.push({ label: 'Mudar apelido', icon: 'edit', run: () => openNick(g, userId) });
  // Only the app's owner, after seeing the Pix in the bank (plan apoio.md).
  if (S.appOwner) {
    items.push('-', { label: 'Marcar como apoiador (+30 dias)', icon: 'check', run: () => marcarApoio(userId) });
    if (apoiador(S.users.get(userId))) items.push({ label: 'Tirar apoiador', icon: 'x', run: () => tirarApoio(userId) });
  }
  if (inMyCall) {
    const vol = Math.round((engine.settings.volumes[userId] ?? 1) * 100);
    items.push('-', { label: `Voz de ${u.name}`, value: vol, max: 200, range: (v) => { engine.setUserVolume(userId, v / 100); saveVoiceSettings(); } });
    if ((S.voice[engine.roomId] || []).some((p) => p.userId === userId && p.screen)) {
      const sv = Math.round((engine.settings.streamVolumes?.[userId] ?? 1) * 100);
      items.push({ label: `Som da live de ${u.name}`, value: sv, max: 200, range: (v) => { engine.setStreamVolume(userId, v / 100); saveVoiceSettings(); } });
    }
  }
  if (g && g.members.includes(userId)) items.push(...moderationItems(g, u));
  menu(x, y, items);
}

// Asks the server to move u from room fromId to room `to`; the answer waits for u's app (up to 10 s).
function moveToRoom(g, u, fromId, to) {
  toast(`Movendo ${u.name}…`);
  net.request('voice:move', { guildId: g.id, userId: u.id, roomId: to.id, fromRoomId: fromId })
    .then((r) => toast(r.ok ? `${u.name} foi pra ${to.name}` : r.error === 'evento desconhecido' ? 'O servidor ainda não tem essa função' : r.error || 'Não deu pra mover', !r.ok));
}

function moderationItems(g, u) {
  const userId = u.id;
  const items = [];
  const act = (event, extra, okMsg) => net.request(event, { guildId: g.id, userId, ...extra }).then((r) => toast(r.ok ? okMsg : r.error || 'Sem permissão', !r.ok));
  const r = rank(g, userId);
  // roles
  const roleItems = [];
  if (canAct(g, userId, 3) && r !== 2) roleItems.push({ label: 'Tornar Admin', icon: 'shield', run: () => act('guild:role', { role: 'admin' }, `${u.name} agora é Admin`) });
  if (canAct(g, userId, r === 2 ? 3 : 2) && r !== 1) roleItems.push({ label: 'Tornar Moderador', icon: 'hammer', run: () => act('guild:role', { role: 'mod' }, `${u.name} agora é Moderador`) });
  if (r >= 1 && canAct(g, userId, r === 2 ? 3 : 2)) roleItems.push({ label: 'Tirar cargo', icon: 'x', run: () => act('guild:role', { role: null }, `${u.name} voltou a membro`) });
  if (roleItems.length) items.push('-', ...roleItems);
  // voice moderation (mod+)
  if (canAct(g, userId, 1)) {
    const live = Object.entries(S.voice).find(([room, list]) => g.channels.some((c) => c.id === room) && list.some((p) => p.userId === userId));
    const p = live?.[1].find((x) => x.userId === userId);
    items.push('-');
    if (p) {
      // Move to another room of this bando (plan mover-call.md): one item per other voice room.
      for (const c of g.channels.filter((ch) => ch.type === 'voice' && ch.id !== live[0])) {
        items.push({ label: `Mover pra ${c.name}`, icon: 'volume', run: () => moveToRoom(g, u, live[0], c) });
      }
      items.push({ label: 'Tirar da call', icon: 'hang', run: () => act('voice:kick', {}, `${u.name} saiu da call`) });
      items.push(p.serverMuted
        ? { label: 'Tirar silêncio', icon: 'mic', run: () => act('voice:mute', { on: false }, `${u.name} pode falar de novo`) }
        : { label: 'Silenciar na call', icon: 'micOff', run: () => act('voice:mute', { on: true }, `${u.name} foi silenciado`) });
    }
    items.push(g.voiceBans?.[userId]
      ? { label: 'Desbanir das calls', icon: 'volume', run: () => act('voice:ban', { on: false }, `${u.name} pode entrar nas calls`) }
      : { label: 'Banir das calls', icon: 'hang', danger: true, run: async () => {
        if (await confirmDialog('Banir das calls?', `${u.name} continua no chat, mas não entra em nenhuma call deste bando até ser desbanido.`, 'Banir das calls')) act('voice:ban', { on: true }, `${u.name} banido das calls`);
      } });
  }
  // bando moderation (admin+)
  if (canAct(g, userId, 2)) {
    items.push('-',
      { label: `Expulsar ${u.name}`, icon: 'out', danger: true, run: async () => {
        if (await confirmDialog('Expulsar?', `${u.name} sai de "${g.name}" e pode voltar com convite.`, 'Expulsar')) act('guild:kick', {}, `${u.name} foi expulso`);
      } },
      { label: `Banir ${u.name}`, icon: 'trash', danger: true, run: async () => {
        if (await confirmDialog('Banir do bando?', `${u.name} sai de "${g.name}" e não volta nem com convite, até ser desbanido.`, 'Banir')) act('guild:ban', {}, `${u.name} foi banido`);
      } });
  }
  return items;
}

// ---------- modals: guilds & channels ----------
function openAddGuild() {
  const m = modal(`
    <div class="modal-head"><h2>Novo bando</h2><p>Um bando é o servidor da sua galera: canais de texto e de voz.</p></div>
    <div class="modal-body"><div class="choice-cards">
      <button class="choice" data-create>${icon('plus')}<b>Criar meu bando</b><small>Você vira o dono e chama a galera.</small></button>
      <button class="choice" data-join>${icon('invite')}<b>Entrar num bando</b><small>Cole o código que te mandaram.</small></button>
    </div></div>`);
  $('[data-create]', m.el).onclick = () => { m.close(); openCreateGuild(); };
  $('[data-join]', m.el).onclick = () => { m.close(); openJoinGuild(); };
}

function openCreateGuild() {
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Criar bando</h2><p>Já vem com #geral, #memes e duas salas de voz.</p></div>
      <div class="modal-body">
        <label class="field"><span>Nome do bando</span><input name="name" maxlength="40" placeholder="Ex.: Os Brabos" required value="${esc(S.me.name)}'s bando"></label>
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Voltar</button><button class="btn primary">Criar</button></div>
    </form>`);
  $('[data-x]', m.el).onclick = () => { m.close(); openAddGuild(); };
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const res = await net.request('guild:create', { name: new FormData(e.target).get('name') });
    if (!res.ok) return ($('.form-error', m.el).textContent = res.error);
    S.guilds.set(res.guild.id, res.guild);
    m.close();
    go(res.guild.id);
    openInvite(res.guild);
  };
}

function openJoinGuild() {
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Entrar num bando</h2><p>O código tem 8 letras e números, tipo <b>A1B2C3D4</b>.</p></div>
      <div class="modal-body">
        <label class="field"><span>Código de convite</span><input name="code" maxlength="60" placeholder="A1B2C3D4" required style="text-transform:uppercase;letter-spacing:0.1em"></label>
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Voltar</button><button class="btn primary">Entrar</button></div>
    </form>`);
  $('[data-x]', m.el).onclick = () => { m.close(); openAddGuild(); };
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const res = await net.request('guild:join', { code: new FormData(e.target).get('code') });
    if (!res.ok) return ($('.form-error', m.el).textContent = res.error);
    res.users.forEach((u) => S.users.set(u.id, u));
    S.guilds.set(res.guild.id, res.guild);
    m.close();
    go(res.guild.id);
    toast(`Bem-vindo a ${res.guild.name}`);
  };
}

function openInvite(g) {
  const owner = rank(g, S.me.id) >= 2;
  const m = modal(`
    <div class="modal-head"><h2>Chamar a galera</h2><p>Manda esse código. Quem tiver o Bando entra em "+" → "Entrar num bando".</p></div>
    <div class="modal-body">
      <div class="invite-code"><code>${esc(g.invite)}</code><button class="btn primary" data-copy>${icon('copy')}Copiar</button></div>
      <button class="btn ghost" data-copy-msg style="align-self:flex-start">${icon('copy')}Copiar convite com link de download</button>
      ${owner ? '<button class="btn ghost small" data-reset style="align-self:flex-start">Gerar código novo (o antigo para de funcionar)</button>' : ''}
    </div>`);
  $('[data-copy]', m.el).onclick = () => { copyText(g.invite); toast('Código copiado'); };
  $('[data-copy-msg]', m.el).onclick = () => {
    copyText(`Bora pro Bando "${g.name}"!\n1. Baixa: ${S.server}\n2. Cria a conta\n3. "+" → Entrar num bando → código ${g.invite}`);
    toast('Convite copiado');
  };
  const reset = $('[data-reset]', m.el);
  if (reset) reset.onclick = async () => {
    const r = await net.request('guild:invite:reset', { guildId: g.id });
    if (r.ok) { g.invite = r.invite; $('code', m.el).textContent = r.invite; toast('Código novo gerado'); }
  };
}

function openCreateChannel(g, type = 'text') {
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Criar canal</h2></div>
      <div class="modal-body">
        <div class="seg"><button type="button" data-t="text">${icon('hash')} Texto</button><button type="button" data-t="voice">${icon('volume')} Voz</button></div>
        <label class="field"><span>Nome</span><input name="name" maxlength="40" required placeholder="novo-canal"></label>
        <p class="form-error"></p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">Criar</button></div>
    </form>`);
  const setType = (t) => { type = t; $$('[data-t]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.t === t)); $('[name=name]', m.el).placeholder = t === 'text' ? 'novo-canal' : 'Sala nova'; };
  $$('[data-t]', m.el).forEach((b) => (b.onclick = () => setType(b.dataset.t)));
  setType(type);
  $('[data-x]', m.el).onclick = () => m.close();
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const res = await net.request('channel:create', { guildId: g.id, name: new FormData(e.target).get('name'), type });
    if (!res.ok) return ($('.form-error', m.el).textContent = res.error);
    m.close();
    if (type === 'text') go(g.id, res.channel.id);
  };
}

function pickImage() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}

function openGuildSettings(g) {
  const m = modal(`
    <form>
      <div class="modal-head"><h2>Configurações do bando</h2></div>
      <div class="modal-body">
        <div class="row">
          <button type="button" class="guild-btn" data-icon style="width:72px;height:72px">${g.icon ? `<img src="${esc(S.server + g.icon)}" alt="">` : esc(initials(g.name))}</button>
          <div class="muted small">Clique no ícone pra trocar a imagem.</div>
        </div>
        <label class="field"><span>Nome</span><input name="name" maxlength="40" value="${esc(g.name)}"></label>
        <div class="field"><span>Convite</span><div class="invite-code"><code>${esc(g.invite)}</code><button type="button" class="btn" data-copy>Copiar</button></div><small class="muted">Manda pros amigos entrarem.</small></div>
        ${Object.keys(g.bans || {}).length ? `<div class="field"><span>Banidos do bando</span><div class="ban-list">${Object.entries(g.bans).map(([id, b]) => `<div class="row between ban-row"><span>${esc(S.users.get(id)?.name || b.name || 'Alguém')}</span><button type="button" class="btn ghost" data-unban="${esc(id)}">Desbanir</button></div>`).join('')}</div></div>` : ''}
        ${Object.keys(g.voiceBans || {}).length ? `<div class="field"><span>Banidos das calls</span><div class="ban-list">${Object.keys(g.voiceBans).map((id) => `<div class="row between ban-row"><span>${esc(user(id).name)}</span><button type="button" class="btn ghost" data-vunban="${esc(id)}">Desbanir</button></div>`).join('')}</div></div>` : ''}
      </div>
      <div class="modal-foot">${g.ownerId === S.me.id ? '<button type="button" class="btn danger" data-del style="margin-right:auto">Excluir bando</button>' : ''}<button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn primary">Salvar</button></div>
    </form>`);
  let iconUrl;
  $('[data-icon]', m.el).onclick = async () => {
    const f = await pickImage();
    if (!f) return;
    try { iconUrl = (await uploadFile(f, { square: IMAGE_SIZES.icon })).url; $('[data-icon]', m.el).innerHTML = `<img src="${esc(S.server + iconUrl)}" alt="">`; }
    catch (e) { toast(e.message, true); }
  };
  $('[data-x]', m.el).onclick = () => m.close();
  $('[data-copy]', m.el).onclick = () => copyText(g.invite).then(() => toast('Convite copiado'));
  const del = $('[data-del]', m.el);
  if (del) del.onclick = async () => {
    if (await confirmDialog('Excluir bando?', `"${g.name}" e todas as mensagens somem pra todo mundo.`, 'Excluir')) { m.close(); net.emit('guild:leave', { guildId: g.id }, () => {}); }
  };
  $$('[data-unban]', m.el).forEach((b) => (b.onclick = async () => { const r = await net.request('guild:unban', { guildId: g.id, userId: b.dataset.unban }); if (r.ok) { b.closest('.ban-row').remove(); toast('Desbanido. Ele pode voltar com convite.'); } }));
  $$('[data-vunban]', m.el).forEach((b) => (b.onclick = async () => { const r = await net.request('voice:ban', { guildId: g.id, userId: b.dataset.vunban, on: false }); if (r.ok) { b.closest('.ban-row').remove(); toast('Pode entrar nas calls de novo'); } }));
  $('form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const payload = { guildId: g.id, name: new FormData(e.target).get('name') };
    if (iconUrl) payload.icon = iconUrl;
    const r = await net.request('guild:update', payload);
    if (!r.ok) return toast(r.error, true);
    m.close();
  };
}

// ---------- settings helpers ----------
// "Recomendado" tag on the default choice; one "Opções avançadas" per surface, closed by default,
// open/closed remembered per PC. Every tab calls wireAdvanced after each render.
const REC = '<span class="rec-tag">Recomendado</span>';
const advanced = (id, inner, summary = 'Opções avançadas') =>
  `<details class="advanced opts" data-adv="${id}" ${LS.get('adv:' + id, false) ? 'open' : ''}><summary>${summary}</summary><div class="adv-body">${inner}</div></details>`;
const wireAdvanced = (root) => $$('details[data-adv]', root).forEach((d) => d.addEventListener('toggle', () => LS.set('adv:' + d.dataset.adv, d.open)));
const onOff = (attr, on, name, hint, label = name) => `<div class="row between"><div><b>${name}</b><br><small class="muted">${hint}</small></div><button class="toggle ${on ? 'on' : ''}" ${attr} aria-label="${esc(label)}"></button></div>`;

// ---------- screen picker ----------
const SYS_PICK = 'system'; // source id when the Mac's own picker chooses (never a real desktopCapturer id)
async function openScreenPicker() {
  if (!engine.roomId) return;
  const live = !!engine.screen;
  let sources = [];
  // macOS 15+: the Mac's own picker chooses what to share (main.js screen:systemPicker). Listing the
  // sources here would ask for the Screen Recording grant it exists to avoid, so nothing is listed.
  const sys = window.bando.platform === 'darwin' && !!(await window.bando.screenSystemPicker?.().catch(() => false));
  if (!sys) {
    try { sources = await window.bando.screenSources(); } catch { return toast('Não consegui listar as telas', true); }
  }
  // macOS without the Screen Recording grant lists nothing: say where to turn it on.
  const macBlocked = !sys && window.bando.platform === 'darwin' && (await window.bando.screenAccess?.().catch(() => 'granted')) !== 'granted';
  let chosen = sys ? (live ? engine.screenSourceId : SYS_PICK) : live && sources.some((s) => s.id === engine.screenSourceId) ? engine.screenSourceId : sources.find((s) => s.kind === 'screen')?.id;
  let kind = sources.find((s) => s.id === chosen)?.kind || 'screen';
  // Unknown / hand-edited values fall back to the defaults instead of breaking the picker.
  let quality = live ? (engine.liveAuto ? 'auto' : engine.screenPreset.key) : LS.get('liveQuality', 'auto');
  if (quality !== 'auto' && !LIVE_CAP[quality]) quality = 'auto';
  let audio = live ? engine.screen.getAudioTracks().length > 0 : LS.get('shareAudio', false);
  // Which sound a shared WINDOW carries (plan qualidade-1-3): only that program (default) or the whole PC.
  let scope = LS.get('liveAudioScope', 'game');
  let keep = LS.get('liveKeep', 'auto');
  if (!LIVE_KEEP.includes(keep)) keep = 'auto';
  let cap = {}; // per-quality upload limit override (Mbps)
  for (const [k, v] of Object.entries(LS.get('liveCap', {}) || {})) if (capOk(k, v)) cap[k] = v;
  const start = { chosen, quality, audio, cap: JSON.stringify(cap), keep };
  const prio = () => (keep === 'auto' ? undefined : keep); // undefined => content rule in applyScreenParams
  const mb = () => (quality === 'auto' ? 0 : cap[quality] || 0);
  const mbText = (v) => String(v).replace('.', ',');
  const m = modal(`
    <div class="modal-head">${live ? '<h2><span class="live-tag">AO VIVO</span> Sua transmissão</h2><p>Troque de tela ou mude a qualidade sem derrubar a live.</p>' : '<h2>Transmitir</h2><p>Escolhe o que mostrar pra galera.</p>'}</div>
    <div class="modal-body">
      ${sys ? `<div class="picker-sys"><p>${live ? 'Pra mostrar outra coisa, o Mac abre a janela dele e você escolhe a tela ou janela.' : 'Quando você clicar em Transmitir, o Mac abre a janela dele pra você escolher a tela ou janela.'}</p>${live ? '<button class="btn" data-sys-again>Trocar tela ou janela</button>' : ''}</div>`
        : '<div class="seg"><button data-k="screen">Telas</button><button data-k="window">Janelas</button></div><div class="picker-grid"></div>'}
      <span class="label">Qualidade</span>
      <div class="presets three">${QUALITY.map(([k, name, hint]) => `<button class="preset" data-q="${k}"><b>${name}${k === 'auto' ? REC : ''}</b><small>${hint}</small></button>`).join('')}</div>
      <small class="muted" data-q-locked hidden>Usando 720p · 60fps (Opções avançadas).</small>
      ${window.bando.platform === 'win32' ? `<div class="row between"><div><b>Som do PC</b><br><small class="muted" data-audio-hint>Leva o som do jogo/vídeo junto.</small></div><button class="toggle" data-audio aria-label="Som do PC"></button></div>
      <div class="field audio-scope" data-scope-row hidden><div class="seg">${[['game', 'Só do jogo'], ['pc', 'PC inteiro']].map(([k, n]) => `<button data-scope="${k}">${n}</button>`).join('')}</div><small class="muted" data-scope-hint></small></div>` : ''}
      ${advanced('live', `
        <div class="field"><span>Qualidade exata</span>
          <div class="seg">${['720p60', '720p30', '1080p30'].map((k) => `<button data-p="${k}">${SCREEN_PRESETS[k].label}</button>`).join('')}</div>
          <small class="muted">Trava a qualidade e desliga o ajuste automático.</small>
        </div>
        <div class="field"><span>Se o PC ou a internet apertar, segurar</span>
          <div class="seg"><button data-keep="auto">Automático${REC}</button><button data-keep="fps">Fluidez</button><button data-keep="res">Nitidez</button></div>
        </div>
        <div class="field" data-cap-row><span>Limite de envio: <b data-cap-val></b></span>
          <input type="range" step="0.5" data-cap style="accent-color:var(--accent)">
          <small class="muted">Quanto da sua internet a live pode usar. Mais alto = imagem mais firme, mas pode travar pra quem assiste.</small>
          <div><button class="btn ghost" data-cap-reset>Voltar ao padrão</button></div>
        </div>
        ${onOff('data-gpu', false, 'Usar a placa de vídeo', 'Deixa a live mais leve pro PC. Desliga só se a live ficar preta ou travando.')}
        ${onOff('data-details', false, 'Mostrar detalhes da live', 'Resolução, fps e se tá usando a placa de vídeo. Bom pra achar problema com um amigo.')}
      `)}
    </div>
    <div class="modal-foot">${live ? `<button class="btn danger" data-stop style="margin-right:auto">${icon('x')}Parar transmissão</button>` : ''}<button class="btn ghost" data-x>${live ? 'Fechar' : 'Cancelar'}</button><button class="btn primary" data-go>${icon('screen')}${live ? 'Aplicar' : 'Transmitir'}</button></div>`, { wide: true });
  const grid = $('.picker-grid', m.el);
  wireAdvanced(m.el);
  // Windows 11 leaves Bando's own sound out (app/capture.js). The echo warning shows where that
  // can't happen (Windows 10) or after a live on this PC really fell back to the full mix.
  window.bando.audioExcludable?.().then((ok) => {
    const h = $('[data-audio-hint]', m.el);
    if (!h) return;
    h.innerHTML = ok && !LS.get('liveAudioEcho', false)
      ? 'Leva o som do jogo/vídeo junto. A voz da call e a Rádio ficam de fora.'
      : ok
        ? '<b style="color:#F2C14E">Neste PC</b> o Windows não deixou separar: o som do PC leva junto a voz da call e a Rádio, e o pessoal ouve eco atrasado. Use só se precisar mesmo.'
        : '<b style="color:#F2C14E">Windows 10:</b> o som do PC leva junto a voz da call e a Rádio, e o pessoal ouve eco atrasado. Use só se precisar mesmo (no Windows 11 isso não acontece).';
  });
  const draw = () => {
    $$('[data-k]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
    const again = $('[data-sys-again]', m.el);
    if (again) again.classList.toggle('on', chosen !== start.chosen);
    if (sys) { drawRest(); return; }
    const list = sources.filter((s) => s.kind === kind);
    grid.innerHTML = list.length ? list.map((s) => `<button class="src ${s.id === chosen ? 'on' : ''}" data-s="${esc(s.id)}">
      <div class="thumb">${s.thumb ? `<img src="${s.thumb}" alt="">` : ''}</div>
      <span class="nm">${s.icon ? `<img src="${s.icon}" alt="">` : ''}${esc(s.name)}</span></button>`).join('')
      : macBlocked
        ? '<div class="picker-blocked"><p>O macOS não deixou o Bando ver a tela. Liga o Bando em <b>Gravação de Tela</b> nos Ajustes e abre o Bando de novo.</p><button class="btn" data-screen-settings>Abrir Ajustes</button></div>'
        : '<p class="muted">Nada aqui.</p>';
    const ss = $('[data-screen-settings]', grid);
    if (ss) ss.onclick = () => window.bando.screenSettings?.();
    $$('[data-s]', grid).forEach((b) => (b.onclick = () => { chosen = b.dataset.s; draw(); }));
    drawRest();
  };
  const drawRest = () => {
    $$('[data-q]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.q === quality));
    $('[data-q-locked]', m.el).hidden = quality !== '720p60';
    $$('[data-p]', m.el).forEach((b) => b.classList.toggle('on', quality !== 'auto' && b.dataset.p === quality));
    $$('[data-keep]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.keep === keep));
    // The upload limit only means something with a locked quality.
    $('[data-cap-row]', m.el).hidden = quality === 'auto';
    if (quality !== 'auto') {
      const [lo, hi] = LIVE_CAP[quality];
      const cur = cap[quality] ?? SCREEN_PRESETS[quality].bitrate / 1e6;
      const r = $('[data-cap]', m.el);
      r.min = lo; r.max = hi; r.value = cur;
      $('[data-cap-val]', m.el).textContent = `até ${mbText(cur)} Mb`;
      $('[data-cap-reset]', m.el).hidden = cap[quality] == null;
    }
    $('[data-gpu]', m.el).classList.toggle('on', engine.settings.liveGpu !== false);
    $('[data-details]', m.el).classList.toggle('on', !!LS.get('liveDetails', false));
    $('[data-audio]', m.el)?.classList.toggle('on', audio);
    const sr = $('[data-scope-row]', m.el);
    if (sr) {
      sr.hidden = !(audio && kind === 'window' && !live);
      $$('[data-scope]', sr).forEach((b) => b.classList.toggle('on', b.dataset.scope === scope));
      $('[data-scope-hint]', sr).textContent = scope === 'game' ? 'Só o som desse programa: notificação, Spotify e navegador ficam de fora.' : 'Todo o som do PC, menos as vozes da call.';
    }
  };
  $$('[data-k]', m.el).forEach((b) => (b.onclick = () => { kind = b.dataset.k; if (!sources.some((s) => s.id === chosen && s.kind === kind)) chosen = sources.find((s) => s.kind === kind)?.id; draw(); }));
  $$('[data-q]', m.el).forEach((b) => (b.onclick = () => { quality = b.dataset.q; draw(); }));
  $$('[data-p]', m.el).forEach((b) => (b.onclick = () => { quality = b.dataset.p; draw(); }));
  $$('[data-keep]', m.el).forEach((b) => (b.onclick = () => { keep = b.dataset.keep; draw(); }));
  $('[data-cap]', m.el).oninput = (e) => { cap = { ...cap, [quality]: +e.target.value }; draw(); };
  $('[data-cap-reset]', m.el).onclick = () => { cap = { ...cap }; delete cap[quality]; draw(); };
  $('[data-gpu]', m.el).onclick = () => {
    const on = engine.settings.liveGpu === false; // new state
    engine.settings.liveGpu = on ? undefined : false;
    saveVoiceSettings();
    if (engine.screen) toast('Vale a partir da próxima live');
    draw();
  };
  $('[data-details]', m.el).onclick = () => { LS.set('liveDetails', !LS.get('liveDetails', false)); draw(); };
  const a = $('[data-audio]', m.el);
  if (a) a.onclick = () => { audio = !audio; draw(); };
  $$('[data-scope]', m.el).forEach((b) => (b.onclick = () => { scope = b.dataset.scope; LS.set('liveAudioScope', scope); draw(); }));
  const again = $('[data-sys-again]', m.el);
  // Already live with the Mac's picker: a new pick id makes the switch below ask the Mac again.
  if (again) again.onclick = () => { chosen = chosen === start.chosen ? SYS_PICK + ':' + Date.now() : start.chosen; draw(); };
  $('[data-x]', m.el).onclick = () => m.close();
  const stop = $('[data-stop]', m.el);
  if (stop) stop.onclick = () => { m.close(); stopLive(); };
  $('[data-go]', m.el).onclick = async () => {
    if (!chosen) return toast('Escolhe uma tela ou janela');
    if (!engine.roomId) { m.close(); return toast('Você saiu da call'); } // left while the picker was open
    LS.set('liveQuality', quality); LS.set('liveKeep', keep); LS.set('liveCap', cap); LS.set('shareAudio', audio);
    m.close();
    try {
      if (!engine.screen) { await engine.startScreen(quality, chosen, audio, mb(), prio(), kind === 'window' ? scope : 'pc'); sound.liveStart(); return; }
      // Already live: only touch what changed.
      if (chosen !== start.chosen || audio !== start.audio) {
        let r = null, cancelled = false;
        try { r = await engine.switchScreen(chosen, audio); } catch (e) {
          // Closing the Mac's picker keeps the current screen; a quality change below still applies.
          if (!(sys && e?.name === 'NotAllowedError')) throw e;
          cancelled = true;
        }
        if (!cancelled) toast(r?.audioDropped ? 'Tela trocada. O som do PC entra quando você reiniciar a live.' : 'Tela trocada');
      }
      if (quality !== start.quality || keep !== start.keep || JSON.stringify(cap) !== start.cap) {
        await engine.retuneScreen(quality, mb(), prio());
        toast('Qualidade: ' + (QUALITY.find(([k]) => k === quality)?.[1] || SCREEN_PRESETS[quality].label));
      }
    } catch (e) {
      console.error(e);
      // Closing the Mac's picker without choosing is not an error.
      if (sys && e?.name === 'NotAllowedError') return;
      // Electron calls its system picker experimental: if it breaks, our picker comes back for good
      // (this run of the app) instead of leaving the Mac with no way to go live.
      if (sys) { window.bando.screenSystemPicker?.(false); return toast('A janela do Mac falhou. Tenta de novo: agora abre o seletor do Bando.', true); }
      toast('Não deu: ' + (e.message || e.name), true);
    }
  };
  draw();
}

// ---------- settings ----------
function openSettings(tab = 'conta') {
  let stopTab = null;
  const m = modal(`<div class="settings">
      <nav>
        <button data-tab="conta">Minha conta</button>
        <button data-tab="voz">Voz e vídeo</button>
        <button data-tab="atalhos">Atalhos</button>
        <button data-tab="notif">Notificações</button>
        <button data-tab="sobreposicao">Sobreposição</button>
        <button data-tab="desempenho">Versão e desempenho</button>
        <button data-tab="apoio">Apoiar o Bando</button>
        <button class="danger" data-logout>Sair da conta</button>
      </nav>
      <section id="settings-body"></section>
    </div>`, { wide: true, onClose: () => stopTab?.() });
  const body = $('#settings-body', m.el);
  const show = (t) => {
    stopTab?.(); stopTab = null;
    $$('[data-tab]', m.el).forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    stopTab = ({ conta: tabAccount, voz: tabVoice, atalhos: tabKeys, notif: tabNotif, sobreposicao: tabOverlay, desempenho: tabPerf, apoio: tabApoio })[t](body);
  };
  $$('[data-tab]', m.el).forEach((b) => (b.onclick = () => show(b.dataset.tab)));
  $('[data-logout]', m.el).onclick = async () => {
    if (!(await confirmDialog('Sair da conta?', 'Você volta pra tela de entrada.', 'Sair'))) return;
    await leaveVoice();
    net.emit('auth:logout', { token: S.token }, () => {});
    await e2e.forgetLocal(S.me.id);
    LS.del('token');
    location.reload();
  };
  show(tab);
}

function tabAccount(body) {
  let color = S.me.color, avatarUrl;
  // Card colors (plan perfil.md): null = the plain card.
  let theme = Array.isArray(S.me.theme) ? [...S.me.theme] : null;
  const custom = LS.get('customGames', []);
  body.innerHTML = `
    <h2>Minha conta</h2>
    <div class="acct">
    <div class="acct-form">
    <div class="row">
      <button class="avatar" data-av style="width:80px;height:80px;font-size:32px;background:${S.me.avatar ? 'transparent' : esc(color)}">${S.me.avatar ? `<img src="${esc(S.server + S.me.avatar)}" alt="">` : esc(initials(S.me.name))}</button>
      <div><b style="font-size:22px">${esc(S.me.name)}</b><br><span class="muted">@${esc(S.me.username || '')}</span><br><button class="btn small-btn" data-av2>${icon('plus')}${S.me.avatar ? 'Trocar foto' : 'Pôr foto'}</button><small class="muted"> pode ser GIF</small></div>
    </div>
    <label class="field"><span>Nome de exibição</span><input data-name maxlength="32" value="${esc(S.me.name)}"></label>
    <label class="field"><span>Status</span><input data-status maxlength="80" placeholder="Jogando, estudando, dormindo…" value="${esc(S.me.status || '')}"></label>
    <label class="field"><span>Sobre mim <small class="muted" data-biocount></small></span><textarea data-bio maxlength="190" rows="3" placeholder="Uma frase sobre você">${esc(S.me.bio || '')}</textarea></label>
    <div class="field"><span>Faixa do perfil</span>
      <div class="row"><button class="btn" data-banner>${icon('plus')}${S.me.banner ? 'Trocar faixa' : 'Pôr faixa'}</button>${S.me.banner ? '<button class="btn ghost" data-rmbanner>Tirar faixa</button>' : ''}</div>
      <small class="muted">Imagem ou GIF, até ${MB_LIMIT}. Aparece no topo do seu perfil.</small>
    </div>
    <div class="field"><span>Cores do perfil</span>
      <div class="row theme-row">
        <button class="toggle ${theme ? 'on' : ''}" data-themeon aria-label="Usar cores no perfil"></button>
        <label class="swatch" ${theme ? '' : 'hidden'}><input type="color" data-t0 value="${esc(theme?.[0] || '#2a3a12')}"><span>Em cima</span></label>
        <label class="swatch" ${theme ? '' : 'hidden'}><input type="color" data-t1 value="${esc(theme?.[1] || '#0e0f12')}"><span>Embaixo</span></label>
      </div>
    </div>
    <div class="field"><span>Cor</span><div class="colors">${COLORS.map((c) => `<button data-color="${c}" style="background:${c}" class="${c === color ? 'on' : ''}"></button>`).join('')}</div></div>
    <div class="row">${S.me.avatar ? '<button class="btn ghost" data-rmav>Remover foto</button>' : ''}<button class="btn primary" data-save>Salvar</button></div>
    <div class="field acct-act"><span>Jogo e música no perfil</span>
      ${onOff('data-act="actGames"', actOn('game'), 'Mostrar o jogo que estou jogando', 'Quem está nos seus bandos e conversas vê "jogando Valorant" e os jogos que você mais joga.')}
      ${onOff('data-act="actMusic"', actOn('music'), 'Mostrar o que estou ouvindo no Spotify', 'Só o nome da música e do artista.')}
      <div class="custom-games">
        ${custom.map((c, i) => `<div class="cg">${icon('pad')}<b>${esc(c.name)}</b><small class="muted">${esc(c.exe)}</small><button class="icon-btn" data-cgrm="${i}" aria-label="Tirar ${esc(c.name)}">${icon('x')}</button></div>`).join('')}
        <button class="btn" data-addgame>${icon('plus')}Adicionar jogo</button>
        <small class="muted">O Bando já conhece os jogos mais jogados. Seu jogo não aparece? Abra ele e adicione aqui.</small>
      </div>
    </div>
    </div>
    <div class="acct-preview"><span class="label">Prévia do perfil</span><div class="profile-card preview" data-preview></div></div>
    </div>
    ${advanced('conta', `
      <div class="field"><span>Trocar senha</span>
        <div class="row"><input class="input" type="password" data-cur placeholder="Senha atual" style="flex:1"><input class="input" type="password" data-next placeholder="Senha nova (8+)" style="flex:1"><button class="btn" data-pw>Trocar</button></div>
        <small class="muted">Trocar a senha desconecta a conta dos outros PCs.</small>
      </div>
      <div class="privacy">
        <span class="label">Privacidade e dados</span>
        <p>Senha guardada embaralhada (nem o Bando vê). Voz e vídeo criptografados. Mensagens e arquivos ficam no servidor pra você ver o histórico em qualquer PC. <a href="#" data-policy>Ler a Política de Privacidade</a></p>
        <div class="row" style="flex-wrap:wrap"><button class="btn" data-export>Baixar meus dados</button><button class="btn" data-others>Sair dos outros PCs</button></div>
        <div class="row" style="margin-top:8px"><button class="btn danger" data-delacc>Excluir minha conta</button></div>
      </div>
    `, 'Senha e dados')}`;
  wireAdvanced(body);
  // Live preview of the card with what's typed (nothing is saved until Salvar).
  const preview = () => {
    const bio = $('[data-bio]', body).value;
    $('[data-biocount]', body).textContent = `${bio.length}/190`;
    paintProfile($('[data-preview]', body), { ...S.me, name: $('[data-name]', body).value || S.me.name, status: $('[data-status]', body).value, bio, color, theme, avatar: avatarUrl || S.me.avatar }, { preview: true });
  };
  ['[data-name]', '[data-status]', '[data-bio]'].forEach((q) => ($(q, body).oninput = preview));
  $('[data-themeon]', body).onclick = (e) => {
    theme = theme ? null : [$('[data-t0]', body).value, $('[data-t1]', body).value];
    e.currentTarget.classList.toggle('on', !!theme);
    $$('.swatch', body).forEach((x) => (x.hidden = !theme));
    preview();
  };
  $('[data-t0]', body).oninput = (e) => { if (theme) theme[0] = e.target.value; preview(); };
  $('[data-t1]', body).oninput = (e) => { if (theme) theme[1] = e.target.value; preview(); };
  // Banner saves on its own, like the photo. GIFs go up untouched (shrinkImage skips them).
  $('[data-banner]', body).onclick = async () => {
    const f = await pickImage();
    if (!f) return;
    if (f.size > MAX_UPLOAD && !shrinkable(f)) return toast(`Faixa grande demais (máx. ${MB_LIMIT})`, true);
    try {
      toast('Enviando a faixa…');
      const url = (await uploadFile(f, { max: 1200 })).url;
      const r = await net.request('profile:update', { banner: url });
      if (!r.ok) throw new Error(r.error || 'Não salvou');
      S.me = r.me; S.users.set(r.me.id, r.me);
      toast('Faixa atualizada');
      tabAccount(body);
    } catch (e) { toast(e.message, true); }
  };
  const rmb = $('[data-rmbanner]', body);
  if (rmb) rmb.onclick = async () => { const r = await net.request('profile:update', { banner: null }); if (r.ok) { S.me = r.me; S.users.set(r.me.id, r.me); } toast('Faixa tirada'); tabAccount(body); };
  $$('[data-act]', body).forEach((b) => (b.onclick = () => {
    const on = !LS.get(b.dataset.act, true);
    LS.set(b.dataset.act, on);
    LS.set('actNoticed', true);
    b.classList.toggle('on', on);
    actSend();
  }));
  $$('[data-cgrm]', body).forEach((b) => (b.onclick = () => {
    const list = LS.get('customGames', []);
    list.splice(+b.dataset.cgrm, 1);
    LS.set('customGames', list);
    tabAccount(body);
  }));
  $('[data-addgame]', body).onclick = () => openAddGame(() => tabAccount(body));
  $$('[data-color]', body).forEach((b) => (b.onclick = () => {
    color = b.dataset.color;
    $$('[data-color]', body).forEach((x) => x.classList.toggle('on', x === b));
    if (!S.me.avatar && !avatarUrl) $('[data-av]', body).style.background = color;
    preview();
  }));
  preview();
  // Photo saves on its own (no need to hit Salvar): pick → upload → profile updated for everyone.
  const pickAvatar = async () => {
    const f = await pickImage();
    if (!f) return;
    if (f.size > (f.type === 'image/gif' ? 8 : 5) * 1024 * 1024) return toast(`Foto grande demais (máx. ${f.type === 'image/gif' ? 8 : 5} MB)`, true);
    try {
      avatarUrl = (await uploadFile(f, { square: IMAGE_SIZES.avatar })).url;
      const r = await net.request('profile:update', { avatar: avatarUrl });
      if (!r.ok) throw new Error(r.error || 'Não salvou');
      S.me = r.me; S.users.set(r.me.id, r.me);
      toast('Foto atualizada');
      mark('user', 'members', 'sidebar');
      tabAccount(body);
    } catch (e) { toast(e.message, true); }
  };
  $('[data-av]', body).onclick = pickAvatar;
  $('[data-av2]', body).onclick = pickAvatar;
  const rm = $('[data-rmav]', body);
  if (rm) rm.onclick = async () => { await net.request('profile:update', { avatar: null }); toast('Foto removida'); tabAccount(body); };
  $('[data-save]', body).onclick = async () => {
    const payload = { name: $('[data-name]', body).value, status: $('[data-status]', body).value, color, bio: $('[data-bio]', body).value, theme };
    if (avatarUrl) payload.avatar = avatarUrl;
    const r = await net.request('profile:update', payload);
    if (r.ok) { S.me = r.me; S.users.set(r.me.id, r.me); toast('Perfil salvo'); mark('user', 'members', 'sidebar'); }
    else toast(r.error || 'Não salvou', true);
  };
  $('[data-policy]', body).onclick = (e) => { e.preventDefault(); window.open(S.server + '/privacidade'); };
  $('[data-export]', body).onclick = async () => {
    try {
      const r = await fetch(S.server + '/api/export', { headers: { 'x-token': S.token } });
      if (!r.ok) throw new Error('Não deu pra gerar agora');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await r.blob()), download: `bando-meus-dados-${S.me.username || 'conta'}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) { toast(e.message, true); }
  };
  $('[data-others]', body).onclick = async () => {
    // rotate: this PC gets a fresh token too, so a copied one stops working (older servers ignore it).
    const r = await net.request('auth:logout-others', { rotate: true });
    keepToken(r);
    toast(r.ok ? (r.n ? `Desconectado de ${r.n} ${r.n === 1 ? 'outro PC' : 'outros PCs'}` : 'Nenhum outro PC conectado') : r.error || 'Não deu certo', !r.ok);
  };
  $('[data-delacc]', body).onclick = () => {
    const m = modal(`
      <div class="modal-head"><h2>Excluir sua conta?</h2><p>Some: seu perfil, foto, todas as suas mensagens e arquivos, e suas conversas privadas. Bandos que você criou passam pro próximo admin (ou membro mais antigo); se só tem você, o bando é apagado. Não dá pra desfazer.</p></div>
      <label class="field"><span>Digite sua senha pra confirmar</span><input type="password" data-delpw autocomplete="current-password"></label>
      <p class="form-error" data-delerr role="alert"></p>
      <div class="modal-foot"><button class="btn ghost" data-x>Cancelar</button><button class="btn danger" data-ok>Excluir para sempre</button></div>`);
    $('[data-x]', m.el).onclick = () => m.close();
    $('[data-ok]', m.el).onclick = async (e) => {
      e.target.disabled = true;
      const pw = $('[data-delpw]', m.el).value;
      let r = await net.request('auth:delete', { auth: await e2e.authKey(S.me.username, pw) });
      if (r.needPassword) r = await net.request('auth:delete', { password: pw });
      if (r.ok) await e2e.forgetLocal(S.me.id);
      if (!r.ok) { e.target.disabled = false; $('[data-delerr]', m.el).textContent = r.error || 'Não deu certo'; return; }
      await leaveVoice();
      S.token = null; LS.del('token');
      location.reload();
    };
  };
  $('[data-pw]', body).onclick = async () => {
    const cur = $('[data-cur]', body).value, next = $('[data-next]', body).value;
    if (next.length < 8) return toast('Senha nova precisa de 8+ caracteres', true);
    const payload = { currentAuth: await e2e.authKey(S.me.username, cur), nextAuth: await e2e.authKey(S.me.username, next) };
    // The conversation key is wrapped by the password: wrap it again under the new one.
    if (S.keyBox) { try { payload.box = await e2e.rewrap(S.keyBox, cur, next); } catch { return toast('Senha atual errada', true); } }
    let r = await net.request('auth:password', { ...payload, rotate: true });
    if (r.needPassword) r = await net.request('auth:password', { current: cur, next, rotate: true });
    keepToken(r);
    if (r.ok && payload.box) S.keyBox = payload.box;
    toast(r.ok ? 'Senha trocada' : r.error, !r.ok);
    if (r.ok) { $('[data-cur]', body).value = ''; $('[data-next]', body).value = ''; }
  };
}

// "Adicionar jogo" (plan perfil.md): lists the programs with a window right now; the person picks one
// and names it. Saved on this PC only (LS customGames), checked before the built-in list.
async function openAddGame(done) {
  const m = modal(`<div class="modal-head"><h2>Adicionar jogo</h2><p>Abra o jogo, depois escolha ele aqui.</p></div><div class="add-game"><p class="muted">Procurando programas abertos…</p></div>
    <div class="modal-foot"><button class="btn ghost" data-x>Fechar</button></div>`);
  $('[data-x]', m.el).onclick = () => m.close();
  const list = await window.bando.activity?.windows?.().catch(() => []) || [];
  const box = $('.add-game', m.el);
  if (!box) return;
  if (!list.length) { box.innerHTML = '<p class="muted">Não achei nenhum programa aberto com janela.</p>'; return; }
  box.innerHTML = list.map((w, i) => `<button class="ag-row" data-i="${i}"><b>${esc(w.title)}</b><small class="muted">${esc(w.exe)}</small></button>`).join('');
  $$('[data-i]', box).forEach((b) => (b.onclick = () => {
    const w = list[+b.dataset.i];
    box.innerHTML = `<label class="field"><span>Nome do jogo</span><input data-gname maxlength="64" value="${esc(w.title.slice(0, 64))}"></label><button class="btn primary" data-gok>Adicionar</button>`;
    const ok = () => {
      const name = $('[data-gname]', box).value.trim();
      if (!name) return;
      const cur = LS.get('customGames', []).filter((c) => c.exe !== w.exe);
      LS.set('customGames', [...cur, { exe: w.exe, name }].slice(-50));
      m.close();
      toast(`${name} adicionado`);
      actScan();
      done?.();
    };
    $('[data-gok]', box).onclick = ok;
    $('[data-gname]', box).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    $('[data-gname]', box).focus();
  }));
}

// "Apoiar o Bando" (plan apoio.md): the owner's static Pix QR code, copy-and-paste code, what you get.
function tabApoio(body) {
  let code = null;
  try { code = S.pix ? pixCode(S.pix) : null; } catch { code = null; }
  let qrSvg = '';
  if (code) { const qr = qrcode(0, 'M'); qr.addData(code); qr.make(); qrSvg = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); }
  const meu = S.users.get(S.me.id) || S.me;
  body.innerHTML = `
    <h2>Apoiar o Bando</h2>
    <p class="apoio-txt">O Bando é grátis e continua grátis. O servidor tem custo, e quem quiser ajudar pode mandar um Pix de qualquer valor. É voluntário: ninguém perde nada por não apoiar.</p>
    ${code ? `<div class="apoio-box">
      <div class="apoio-qr" aria-label="QR code Pix">${qrSvg}</div>
      <div class="apoio-side">
        <b>Escaneia no app do banco</b>
        <small class="muted">Ou copia o código e cola em "Pix copia e cola". Você escolhe o valor.</small>
        <button class="btn primary" data-copy>${icon('copy')}Copiar código Pix</button>
        <small class="muted">Recebedor: ${esc(S.pix.name || '')}</small>
      </div>
    </div>` : '<p class="muted">O apoio ainda não foi ligado.</p>'}
    <div class="apoio-ganha">
      <span class="label">Como agradecimento</span>
      <p><span class="apoio-badge">★</span> Selo de apoiador ao lado do seu nome e o nome em dourado no chat, por 30 dias a cada apoio. Ele aparece depois que o dono do Bando vê o Pix (pode levar um pouco).</p>
      <small class="muted">Mudou de ideia? Em até 7 dias o valor volta e o selo sai: é só falar com o dono.</small>
      ${apoiador(meu) ? `<p class="pc-apoio">★ Você é apoiador até ${apoioData(meu)}. Valeu!</p>` : ''}
    </div>`;
  const c = $('[data-copy]', body);
  if (c) c.onclick = async () => { await copyText(code); toast('Código Pix copiado'); };
}

function tabVoice(body) {
  let testStream = null, timer = null, recording = false, alive = true, autoRec = false, testSeq = 0;
  const s = engine.settings;
  const darwin = window.bando.platform === 'darwin';
  const sys = darwin ? 'Igual ao sistema' : 'Igual ao Windows';
  const noiseOn = () => s.noise !== 'off' && s.noise !== false;
  // One control for "when does my mic open": gate + input mode merged.
  const micMode = () => (s.inputMode === 'ptt' ? 'ptt' : s.gate === false ? 'aberto' : 'falo');
  const gateWord = (db) => (db <= -58 ? 'Pega tudo' : db <= -43 ? 'Normal' : 'Corta muito');
  const render = async () => {
    let devices = [];
    try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
    if (!alive) return;
    const ins = devices.filter((d) => d.kind === 'audioinput');
    const outs = devices.filter((d) => d.kind === 'audiooutput');
    const cams = devices.filter((d) => d.kind === 'videoinput');
    const camName = cams.find((d) => d.deviceId === s.camId)?.label;
    const defName = (list) => (list.find((d) => d.deviceId === 'default')?.label || '').replace(/^(Padrão|Default)\s*-\s*/i, '');
    const opt = (list, cur) => `<option value="">${sys} (recomendado)${defName(list) ? ' · ' + esc(defName(list)) : ''}</option>${list.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications').map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${esc(d.label || 'Dispositivo')}</option>`).join('')}`;
    const mode = micMode();
    const ptt = hotkeyMap().ptt;
    const hint = mode === 'falo' ? 'Abre sozinho na sua voz. Respiração e barulho baixo não saem.'
      : mode === 'aberto' ? 'Tudo que o microfone pega sai.'
      : ptt ? `Segura <b>${esc(ptt.label)}</b> pra falar.` : 'Escolhe a tecla aqui embaixo. Até lá, o microfone abre na sua voz.';
    const gateDb = s.gateDb ?? -50;
    body.innerHTML = `
      <h2>Voz e vídeo</h2>
      <div class="field"><span>Microfone</span>
        <select data-in>${opt(ins, s.inputId)}</select>
        <small class="muted">Troca sozinho se você trocar no ${darwin ? 'sistema' : 'Windows'}.</small>
        <div class="row"><button class="btn" data-test>${testStream ? 'Parar' : 'Testar'}</button><div class="meter" style="flex:1"><i></i></div></div>
        <div class="row"><button class="btn ghost" data-hearme>Gravar e ouvir (5 s)</button><small class="muted" data-hearme-msg>Fala normal: depois toca do jeito que chega pros amigos.</small></div>
      </div>
      <label class="field"><span>Onde você ouve</span><select data-out>${opt(outs, s.outputId)}</select></label>
      <div class="field"><span>Quando seu microfone abre</span>
        <div class="seg">${[['falo', `Quando eu falo${REC}`], ['aberto', 'Sempre aberto'], ['ptt', 'Apertar pra falar']].map(([k, n]) => `<button data-mic="${k}" class="${k === mode ? 'on' : ''}">${n}</button>`).join('')}</div>
        <small class="muted">${hint}</small>
        ${mode === 'ptt' ? `<div class="row between"><b>Tecla pra falar</b><div class="row" style="gap:8px"><span class="kbd ${ptt ? '' : 'none'} ${recording ? 'rec' : ''}">${recording ? 'Aperte a tecla… (Esc cancela)' : ptt ? esc(ptt.label) : 'Sem tecla'}</span><button class="btn" data-ptt-rec ${hotkeysAvailable ? '' : 'disabled'}>${recording ? 'Cancelar' : 'Escolher tecla'}</button></div></div>` : ''}
      </div>
      ${onOff('data-noise-on', noiseOn(), 'Supressão de ruído', 'Ligada: some vento, ventilador, teclado, cachorro e rua. Desligada: sai tudo que o microfone pega.')}
      <div class="field"><span>Câmera</span>
        <div class="row between"><span>${!cams.length ? 'Nenhuma câmera ligada no PC.' : camName ? esc(camName) : 'Escolhe na primeira vez que ligar a câmera.'}</span>${cams.length ? `<button class="btn" data-cam-pick>${camName ? 'Trocar' : 'Escolher'}</button>` : ''}</div>
      </div>
      <label class="field"><span>Sons do app: <b data-sfx-val>${LS.get('sfxVolume', 60)}%</b></span>
        <input type="range" min="0" max="100" step="5" value="${LS.get('sfxVolume', 60)}" data-sfx style="accent-color:var(--accent)">
        <small class="muted">Entrar, sair, mutar, mensagem. Em 0 fica mudo.</small>
      </label>
      ${advanced('voz', `
        ${mode === 'falo' ? `<label class="field"><span>Sensibilidade da voz: <b data-gate-val>${gateWord(gateDb)}</b> <small class="muted" data-gate-db-val style="text-transform:none">(${gateDb} dB)</small></span>
          <input type="range" min="-70" max="-25" step="1" value="${gateDb}" data-gate-db style="accent-color:var(--accent)">
          <small class="muted">Esquerda pega voz baixa, direita corta mais barulho. Usa o Testar lá em cima.</small>
        </label>` : ''}
        ${onOff('data-autowatch', S.autoWatch, 'Abrir a live dos amigos sozinho', 'Ligado, a live abre assim que alguém começa a transmitir. Gasta mais internet e PC.')}
        <div><button class="btn ghost" data-reset>Voltar tudo pro padrão</button></div>
      `)}`;
    wireAdvanced(body);
    $('[data-in]', body).onchange = async (e) => { await engine.setInput(e.target.value); saveVoiceSettings(); if (testStream) startTest(); };
    $('[data-out]', body).onchange = (e) => { engine.setOutput(e.target.value); saveVoiceSettings(); };
    const cam = $('[data-cam-pick]', body);
    if (cam) cam.onclick = () => openCameraPicker(false);
    $('[data-sfx]', body).oninput = (e) => { $('[data-sfx-val]', body).textContent = e.target.value + '%'; LS.set('sfxVolume', +e.target.value); };
    $('[data-sfx]', body).onchange = () => sound.join();
    const applyMic = async () => { saveVoiceSettings(); if (engine.roomId) await engine.reloadMic(); if (testStream) startTest(); };
    $('[data-test]', body).onclick = () => (testStream ? stopTest() : startTest());
    $('[data-hearme]', body).onclick = () => { stopTest(); hearMe(); };
    $$('[data-mic]', body).forEach((b) => (b.onclick = async () => {
      const k = b.dataset.mic;
      if (k === micMode()) return;
      // The gate node lives in the mic chain: rebuild it before switching mode. PTT leaves it as is.
      const gateBefore = s.gate !== false;
      if (k !== 'ptt') s.gate = k === 'falo';
      saveVoiceSettings();
      if (engine.roomId && gateBefore !== (s.gate !== false)) await engine.reloadMic();
      engine.setInputMode(k === 'ptt' ? 'ptt' : 'voice');
      saveVoiceSettings();
      if (testStream && gateBefore !== (s.gate !== false)) startTest();
      await render();
      // First time in push-to-talk with no key: go straight to picking one.
      if (k === 'ptt' && !hotkeyMap().ptt && hotkeysAvailable && !autoRec) { autoRec = true; recPtt(); }
    }));
    const pr = $('[data-ptt-rec]', body);
    if (pr) pr.onclick = recPtt;
    $('[data-noise-on]', body).onclick = () => { s.noise = noiseOn() ? 'off' : 'ai'; applyMic(); render(); };
    const gate = $('[data-gate-db]', body);
    if (gate) {
      gate.oninput = (e) => { $('[data-gate-val]', body).textContent = gateWord(+e.target.value); $('[data-gate-db-val]', body).textContent = `(${e.target.value} dB)`; };
      gate.onchange = (e) => { s.gateDb = +e.target.value; applyMic(); };
    }
    $('[data-autowatch]', body).onclick = (e) => { S.autoWatch = !S.autoWatch; LS.set('autoWatch', S.autoWatch); e.currentTarget.classList.toggle('on', S.autoWatch); };
    $('[data-reset]', body).onclick = async () => {
      if (!(await confirmDialog('Voltar pro padrão?', 'Microfone, saída, supressão de ruído e sensibilidade voltam pro recomendado.', 'Voltar', false))) return;
      Object.assign(s, { outputId: '', noise: 'ai', gate: true, gateDb: -50 });
      delete s.liveGpu;
      LS.set('sfxVolume', 60);
      await engine.setInput(''); // rebuilds the mic chain with the settings above when in a call
      engine.setOutput('');
      engine.setInputMode('voice');
      saveVoiceSettings();
      if (testStream) startTest();
      render();
    };
  };
  const recPtt = async () => {
    if (recording) { window.bando.hotkeys?.cancel?.(); return; }
    recording = true; await render();
    const got = await recordShortcut();
    recording = false;
    const err = saveHotkey('ptt', got);
    if (err) toast(err, true);
    if (alive) render();
  };
  const releaseMic = (st) => { st?.release ? st.release() : st?.getTracks().forEach((t) => t.stop()); };
  // "Gravar e ouvir": 5 s through the real chain and a local call loop, then played back on the
  // chosen output. Recorded first, played after: no feedback loop on speakers.
  let hearing = false;
  const hearMe = async () => {
    if (hearing) return;
    hearing = true;
    const btn = $('[data-hearme]', body);
    const say = (t) => { const m = $('[data-hearme-msg]', body); if (m) m.textContent = t; };
    if (btn) btn.disabled = true;
    let st = null;
    try {
      st = await engine.testMic();
      if (!alive) return;
      let left = 5; say('Gravando… fala agora (5)');
      const tick = setInterval(() => { left--; if (left > 0) say(`Gravando… fala agora (${left})`); }, 1000);
      const blob = await engine.loopbackRecord(st, 5).finally(() => clearInterval(tick));
      releaseMic(st); st = null;
      if (!alive) return;
      say('Tocando o que chega pros amigos…');
      const url = URL.createObjectURL(blob);
      const el = new Audio(url);
      if (s.outputId) await el.setSinkId?.(s.outputId).catch(() => {});
      await new Promise((res) => { el.onended = res; el.onerror = res; el.play().catch(res); });
      URL.revokeObjectURL(url);
      say('Pronto. Quer de novo? É só apertar.');
    } catch {
      say('Não deu pra gravar. Confere o microfone e tenta de novo.');
    } finally {
      releaseMic(st);
      hearing = false;
      const b2 = $('[data-hearme]', body); if (b2) b2.disabled = false;
    }
  };
  const startTest = async () => {
    stopTest();
    const my = ++testSeq;
    try {
      const st = await engine.testMic();
      // Stopped (or tab closed) while the mic was opening: release it instead of metering forever.
      if (my !== testSeq || !alive) { releaseMic(st); return; }
      testStream = st;
      const ctx = new AudioContext();
      const an = ctx.createAnalyser(); an.fftSize = 512;
      ctx.createMediaStreamSource(testStream).connect(an);
      const buf = new Uint8Array(512);
      timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const bar = $('.meter i', body);
        if (bar) bar.style.width = Math.min(100, Math.sqrt(sum / 512) * 400) + '%';
      }, 60);
      testStream.ctx = ctx;
      const b = $('[data-test]', body); if (b) b.textContent = 'Parar';
      // Device names only show after the first mic access: redraw once to get them.
      render.labelsLoaded || (render.labelsLoaded = true, render());
    } catch { if (my === testSeq && alive) toast('Sem acesso ao microfone', true); }
  };
  const stopTest = () => {
    testSeq++; // invalidates a startTest still waiting on testMic
    clearInterval(timer); timer = null;
    releaseMic(testStream);
    testStream?.ctx?.close();
    testStream = null;
    const b = $('[data-test]', body); if (b) b.textContent = 'Testar';
    const bar = $('.meter i', body); if (bar) bar.style.width = '0';
  };
  render();
  return () => { alive = false; stopTest(); if (recording) window.bando.hotkeys?.cancel?.(); };
}

const OVL_PRESETS = {
  todos: { overlayNames: true, overlayOnlySpeaking: false, overlayScale: 100, overlayBg: 72, overlayBright: 100 },
  falando: { overlayNames: true, overlayOnlySpeaking: true, overlayScale: 100, overlayBg: 72, overlayBright: 100 },
  discreto: { overlayNames: false, overlayOnlySpeaking: false, overlayScale: 85, overlayBg: 40, overlayBright: 80 },
};
const OVL_DEFAULTS = OVL_PRESETS.todos; // today's defaults for each overlay key
const ovlPreset = () => Object.keys(OVL_PRESETS).find((k) => Object.entries(OVL_PRESETS[k]).every(([f, v]) => LS.get(f, OVL_DEFAULTS[f]) === v)) || 'custom';

function tabOverlay(body) {
  const slider = (key, label, min, max, def, unit = '%') => `<label class="field"><span>${label}: <b data-v="${key}">${LS.get(key, def)}${unit}</b></span><input type="range" min="${min}" max="${max}" step="5" value="${LS.get(key, def)}" data-r="${key}" style="accent-color:var(--accent)"></label>`;
  const toggle = (key, def, name, hint, label = name) => onOff(`data-t="${key}" data-d="${def}"`, LS.get(key, def), name, hint, label);
  const render = () => {
    const on = LS.get('overlay', true);
    const corner = LS.get('overlayCorner', 'tl');
    const pre = ovlPreset();
    body.innerHTML = `
      <h2>Sobreposição no jogo</h2>
      <p class="muted" style="margin:0">Mostra num canto, em cima do jogo, quem tá na call e quem tá falando. Funciona com o jogo em janela ou "tela cheia sem bordas".</p>
      ${toggle('overlay', true, `Mostrar sobreposição${REC}`, 'Desligado: nada aparece em cima dos outros apps.', 'Mostrar sobreposição')}
      ${on ? `
        <div class="field"><span>Onde aparece</span>
          <div class="seg">${[['tl', '↖ Em cima, esq.'], ['tr', '↗ Em cima, dir.'], ['bl', '↙ Embaixo, esq.'], ['br', '↘ Embaixo, dir.']].map(([k, n]) => `<button data-corner="${k}" class="${corner === k ? 'on' : ''}">${n}</button>`).join('')}</div>
          ${corner === 'custom' ? '<small class="muted">Usando a posição que você arrastou.</small>' : ''}
        </div>
        <div class="field"><span>O que mostrar</span>
          <div class="seg">${[['todos', `Todo mundo${REC}`], ['falando', 'Só quem tá falando'], ['discreto', 'Discreto']].map(([k, n]) => `<button data-ovl="${k}" class="${pre === k ? 'on' : ''}">${n}</button>`).join('')}${pre === 'custom' ? '<button class="on" disabled>Personalizado</button>' : ''}</div>
        </div>
        <div><button class="btn primary" data-preview>Ver na tela por 5 segundos</button></div>
        ${advanced('overlay', `
          <div class="row" style="gap:10px"><button class="btn" data-arrange>Posicionar arrastando</button><small class="muted">${corner === 'custom' ? 'Usando a posição que você arrastou.' : 'Aparece um exemplo na tela: arraste e clique em Pronto.'}</small></div>
          ${slider('overlayScale', 'Tamanho', 70, 180, 100)}
          ${slider('overlayBg', 'Fundo atrás dos nomes', 0, 100, 72)}
          ${slider('overlayBright', 'Quanto aparece', 30, 100, 100)}
          ${toggle('overlayNames', true, 'Mostrar nomes', 'Desligado: só as bolinhas.')}
          ${toggle('overlayOnlySpeaking', false, 'Só quem está falando', 'Some quem está quieto; a sobreposição aparece quando alguém fala.')}
          <small class="muted">Atalho pra mostrar/esconder: Configurações → Atalhos → Opções avançadas.</small>
        `)}` : ''}`;
    wireAdvanced(body);
    $$('[data-t]', body).forEach((b) => (b.onclick = () => { const k = b.dataset.t; LS.set(k, !LS.get(k, b.dataset.d === 'true')); pushOverlay(); render(); }));
    $$('[data-corner]', body).forEach((b) => (b.onclick = () => { LS.set('overlayCorner', b.dataset.corner); pushOverlay(); render(); window.bando.overlayPreview?.(); }));
    $$('[data-ovl]', body).forEach((b) => (b.onclick = () => {
      for (const [k, v] of Object.entries(OVL_PRESETS[b.dataset.ovl])) LS.set(k, v);
      pushOverlay(); window.bando.overlayPreview?.(); render();
    }));
    $$('[data-r]', body).forEach((r) => {
      r.oninput = () => { LS.set(r.dataset.r, +r.value); $(`[data-v="${r.dataset.r}"]`, body).textContent = r.value + '%'; pushOverlay(); };
      r.onchange = () => { window.bando.overlayPreview?.(); render(); }; // the "O que mostrar" chip follows
    });
    const arr = $('[data-arrange]', body);
    if (arr) arr.onclick = () => { pushOverlay(); window.bando.overlayArrange?.(); toast('Arraste a sobreposição e clique em Pronto'); };
    const prev = $('[data-preview]', body);
    if (prev) prev.onclick = () => window.bando.overlayPreview?.();
  };
  render();
  overlayTabRefresh = render;
  return () => { overlayTabRefresh = null; };
}

// Notification presets write the same `notif` object, so NOTIF_DEFAULT and the sound gates stay as they are.
const NOTIF_PRESETS = {
  tudo: { desktop: true, msgSound: true, flash: true, calls: true, callSounds: true },
  som: { desktop: false, msgSound: true, flash: false, calls: true, callSounds: true },
  silencio: { desktop: false, msgSound: false, flash: false, calls: false, callSounds: false },
};
const notifPreset = () => Object.keys(NOTIF_PRESETS).find((k) => Object.keys(NOTIF_DEFAULT).every((f) => notif()[f] === NOTIF_PRESETS[k][f])) || 'custom';

function tabNotif(body) {
  const ROWS = [
    ['desktop', 'Aviso do Windows', 'O balão no canto da tela quando chega mensagem com o Bando fora de foco.'],
    ['msgSound', 'Som de mensagem nova', 'O "plim" de mensagem.'],
    ['flash', 'Piscar na barra de tarefas', 'O ícone do Bando pisca quando chega algo.'],
    ['calls', 'Chamadas', 'Toque e aviso quando alguém te liga ou chama a galera pra call. Desligado, a janela pra atender ainda aparece.'],
    ['callSounds', 'Sons da call', 'Entrar, sair, mutar, câmera, live.'],
  ];
  const HINT = {
    tudo: 'Aviso na tela, som e o ícone piscando.',
    som: 'Só o som. Nada pisca nem aparece na tela.',
    silencio: 'Nada toca nem pisca. Fica só a marquinha de não lido. A janela pra atender ligação ainda aparece.',
  };
  const render = () => {
    const n = notif();
    const pre = notifPreset();
    const g = S.view.g !== 'home' ? S.guilds.get(S.view.g) : null;
    const mutedG = [...mutedIds('mutedGuilds')].map((id) => S.guilds.get(id)).filter(Boolean);
    body.innerHTML = `
      <h2>Notificações</h2>
      <div class="field"><span>Como você quer ser avisado</span>
        <div class="seg">${[['tudo', `Tudo${REC}`], ['som', 'Só som'], ['silencio', 'Silêncio']].map(([k, name]) => `<button data-np="${k}" class="${pre === k ? 'on' : ''}">${name}</button>`).join('')}${pre === 'custom' ? '<button class="on" disabled>Personalizado</button>' : ''}</div>
        ${HINT[pre] ? `<small class="muted">${HINT[pre]}</small>` : ''}
      </div>
      <div>
        <p class="muted" style="margin:0">Bandos silenciados: ${mutedG.length ? mutedG.map((x) => esc(x.name)).join(', ') : 'Nenhum'}. Clique direito num bando ou canal pra silenciar.</p>
        ${g ? `<button class="btn" style="margin-top:10px" data-gmute>${mutedIds('mutedGuilds').has(g.id) ? 'Reativar' : 'Silenciar'} ${esc(g.name)}</button>` : ''}
      </div>
      ${advanced('notif', ROWS.map(([k, name, hint]) => onOff(`data-n="${k}"`, n[k], name, hint)).join(''))}`;
    wireAdvanced(body);
    $$('[data-np]', body).forEach((b) => (b.onclick = () => { LS.set('notif', { ...NOTIF_PRESETS[b.dataset.np] }); render(); }));
    $$('[data-n]', body).forEach((b) => (b.onclick = () => { LS.set('notif', { ...LS.get('notif', {}), [b.dataset.n]: !notif()[b.dataset.n] }); render(); }));
    const gm = $('[data-gmute]', body);
    if (gm) gm.onclick = () => { toggleSilence('mutedGuilds', g.id); render(); };
  };
  render();
  return null;
}

// Record a shortcut from whichever sees it first: the system listener (key pressed with another
// window in front is impossible here, but mouse side buttons and keys the window misses) or this
// window's own events (the listener misses keys while the Bando window is focused).
function recordShortcut() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = async (b) => {
      if (settled) return;
      settled = true;
      domRecorder = null;
      window.bando.hotkeys.cancel?.();
      if (b && !b.error && !b.label) b.label = await window.bando.hotkeys.label(b).catch(() => '') || 'Tecla';
      resolve(b);
    };
    let mod = null;
    domRecorder = {
      done: finish,
      key(e, k, down) {
        e.preventDefault(); e.stopPropagation();
        if (down && e.code === 'Escape') return finish(null);
        if (down && MOD_CODES.has(k)) { mod = k; return; }
        if (down) return finish({ k, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey });
        if (!down && mod === k) return finish({ k }); // a modifier alone (e.g. Alt Gr)
      },
    };
    window.bando.hotkeys.record().then((b) => finish(b), () => finish(null));
  });
}

function tabKeys(body) {
  let recordingId = null, alive = true;
  const askPermission = async () => {
    await window.bando.hotkeys.permission();
    toast('Ligue o Bando em Acessibilidade e volte aqui');
    // Re-check for a minute so it starts working without restarting the app.
    for (let i = 0; i < 30 && alive && document.body.contains(body); i++) { await new Promise((r) => setTimeout(r, 2000)); if ((await refreshHotkeyStatus()).available) return alive && render(); }
  };
  const render = async () => {
    const st = await refreshHotkeyStatus();
    if (!alive) return;
    const map = hotkeyMap();
    const ptt = engine.settings.inputMode === 'ptt';
    const act = (id) => HOTKEY_ACTIONS.find((a) => a.id === id);
    // Visible: mute and deafen (plus push-to-talk when that's the mic mode). The rest is advanced;
    // the push-to-talk key can still be set there ahead of time.
    const shown = ['mute', 'deafen', ...(ptt ? ['ptt'] : [])].map(act);
    const extra = [...(ptt ? [] : ['ptt']), 'leave', 'overlay'].map(act);
    const row = (a) => `
        <div class="key-row">
          <div><b>${a.name}</b>${DEFAULT_HOTKEYS[a.id] && sameKey(DEFAULT_HOTKEYS[a.id], map[a.id]) ? '<span class="rec-tag">Padrão</span>' : ''}${a.hint ? `<br><small class="muted">${a.hint}</small>` : ''}</div>
          <span class="kbd ${map[a.id] ? '' : 'none'} ${recordingId === a.id ? 'rec' : ''}">${recordingId === a.id ? 'Aperte a tecla… (Esc cancela)' : map[a.id] ? esc(map[a.id].label) : 'Sem atalho'}</span>
          <button class="btn" data-rec="${a.id}" ${st.available || st.permission ? '' : 'disabled'}>${recordingId === a.id ? 'Cancelar' : 'Trocar'}</button>
          <button class="icon-btn" data-clear="${a.id}" title="Tirar atalho" ${map[a.id] ? '' : 'disabled'}>${icon('x')}</button>
        </div>`;
    body.innerHTML = `
      <h2>Atalhos</h2>
      <p class="muted" style="margin:0 0 4px">Funcionam até com o jogo na frente. A tecla continua indo pro jogo também.</p>
      ${!st.available ? `<div class="keys-warn">${st.permission
        ? 'O Mac precisa deixar o Bando ler o teclado. <button class="btn" data-perm>Abrir permissão</button>'
        : `Atalhos personalizados não funcionam neste PC agora${st.error ? ` (${esc(st.error)})` : ''}. Vale o padrão: ${mac ? 'Cmd' : 'Ctrl'}+Shift+M muta e ${mac ? 'Cmd' : 'Ctrl'}+Shift+D ensurdece.`}</div>` : ''}
      <div class="keys">${shown.map(row).join('')}</div>
      ${!ptt ? '<small class="muted">Quer falar só segurando uma tecla? <button class="btn ghost" data-goto-voz>Muda em Voz e vídeo</button></small>' : ''}
      ${advanced('atalhos', `
        <div class="keys">${extra.map(row).join('')}</div>
        ${onOff('data-gkeys', LS.get('globalKeys', true), 'Atalhos dentro do jogo', 'Desligado: nenhum atalho funciona fora da janela do Bando.')}
        <small class="muted">Jogo aberto como administrador não deixa nenhum app ouvir as teclas (o Discord tem o mesmo limite).</small>
      `)}`;
    wireAdvanced(body);
    $('[data-gkeys]', body).onclick = (e) => { LS.set('globalKeys', !LS.get('globalKeys', true)); e.currentTarget.classList.toggle('on', LS.get('globalKeys', true)); syncGlobalKeys(); };
    const perm = $('[data-perm]', body);
    if (perm) perm.onclick = askPermission;
    const goVoz = $('[data-goto-voz]', body);
    if (goVoz) goVoz.onclick = () => body.closest('.settings')?.querySelector('[data-tab="voz"]')?.click();
    $$('[data-clear]', body).forEach((b) => (b.onclick = () => {
      LS.set('hotkeys', { ...LS.get('hotkeys', {}), [b.dataset.clear]: null });
      syncGlobalKeys(); render();
    }));
    $$('[data-rec]', body).forEach((b) => (b.onclick = async () => {
      const id = b.dataset.rec;
      if (recordingId) { window.bando.hotkeys.cancel(); return; }
      if (!st.available && st.permission) return askPermission(); // Mac: no permission yet
      recordingId = id; render();
      const got = await recordShortcut();
      recordingId = null;
      const err = saveHotkey(id, got);
      if (err) toast(err, true);
      if (alive) render();
    }));
  };
  render();
  return () => { alive = false; if (recordingId) window.bando.hotkeys?.cancel?.(); };
}

function tabPerf(body) {
  let t = null;
  body.innerHTML = `
    <h2>Versão e desempenho</h2>
    <div data-update-panel></div>
    ${onOff('data-prev', S.selfPreview, 'Ver minha própria live', 'Desligar deixa o PC mais leve enquanto você transmite.')}
    ${S.liveTrouble ? '<p class="muted" style="margin:0"><b>Live travando?</b> Na hora de transmitir, escolhe "Mais leve".</p>' : ''}
    ${advanced('perf', `
      <small class="muted">Quanto o app tá usando do seu PC.</small>
      <div class="perf-grid">
        <div class="perf-card"><b data-ram>…</b><small>MB de RAM (app inteiro)</small></div>
        <div class="perf-card"><b data-cpu>…</b><small>% de CPU agora</small></div>
        <div class="perf-card"><b data-proc>…</b><small>processos</small></div>
      </div>
      <ul class="tips">
        <li>Selo <b>"PC no limite"</b> na sua live? Escolhe "Mais leve" ou fecha algo pesado.</li>
        <li>Selo <b>"Internet apertou"</b>? Escolhe "Mais leve".</li>
      </ul>
    `)}`;
  wireAdvanced(body);
  $('[data-prev]', body).onclick = (e) => {
    S.selfPreview = !S.selfPreview;
    LS.set('selfPreview', S.selfPreview);
    e.currentTarget.classList.toggle('on', S.selfPreview);
    tileEls.forEach((el, k) => k.startsWith('scr:' + net.id) && (el.remove(), tileEls.delete(k)));
    mark('stage');
  };
  renderUpdatePanel($('[data-update-panel]', body));
  const tick = async () => {
    const r = await window.bando.metrics().catch(() => null);
    if (!r) return;
    const set = (k, v) => { const el = $(`[data-${k}]`, body); if (el) el.textContent = v; };
    set('ram', r.ramMB); set('cpu', r.cpu); set('proc', r.processes);
  };
  // Metrics are polled only while "Opções avançadas" is open: nobody looks at them otherwise.
  const det = $('details[data-adv="perf"]', body);
  const run = () => { clearInterval(t); t = null; if (det.open) { tick(); t = setInterval(tick, 1500); } };
  det.addEventListener('toggle', run);
  run();
  return () => { clearInterval(t); t = null; det.removeEventListener('toggle', run); };
}

window.__bando = { engine, S, get music() { return music; }, get watch() { return watch; }, get game() { return game; }, get sealedObs() { return sealedObs; }, voiceLog: () => voiceLogReport() };
window.__bandoNet = net;
window.__bandoAuto = { AFK, GATE_AUTO, OSCILA, heardBy }; // tests: shorter times, a fake idle reading
window.__bandoUpload = uploadFile; // tests
window.__bandoMediaForm = openMediaForm; // tests: the emote/sticker/sound form with a given File
window.__bandoShrink = shrinkImage; // tests
Object.assign(window, { __bandoOpenDM: openDM, __bandoAddFiles: addFiles, __bandoE2E: e2e, __bandoGo: go, __bandoJoinVoice: joinVoice }); // tests
document.body.classList.add('os-' + window.bando.platform);
if (window.bando.platform === 'darwin') {
  for (const el of document.querySelectorAll('[title*="Ctrl+"]')) el.title = el.title.replace(/Ctrl\+/g, '⌘');
}

// ---------- updates ----------
// Windows: main process auto-downloads; we show "Atualizar agora" when ready.
// Mac (unsigned, can't self-update): compare with /download/info and link to the download.
const newer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
let update = { status: 'manual' };
// Popup: shown once per version when it's downloaded (or always, blocking, when this app is older
// than the server's minimum). Mixed versions in one call can break newer features.
let snoozedUntil = 0;
const SNOOZE = 20 * 60 * 1000;
function updatePrompt(force) {
  const ready = update.status === 'ready' || update.status === 'mac-new';
  const v = update.version || S.minVersion;
  if (!force && (!ready || Date.now() < snoozedUntil || $('.update-modal'))) return;
  $('.update-modal')?.closest('.overlay')?.remove();
  const mac = window.bando.platform === 'darwin';
  const m = modal(`
    <div class="update-modal">
      <div class="modal-head"><h2>${force ? 'Atualize pra continuar' : 'Atualização pronta'}</h2>
        <p>${force ? `Sua versão (${esc(window.bando.version)}) não conversa mais com a dos seus amigos. Atualize pra entrar nas calls sem bug.` : (mac ? `Saiu a versão ${esc(v)}. Baixe e instale por cima pra todo mundo ficar igual na call.` : `A versão ${esc(v)} já foi baixada. Atualiza agora pra todo mundo ficar igual na call: função nova entre duas pessoas pode bugar se uma estiver na versão antiga.`)}</p>
        ${update.lastInstallFailed && !mac ? `<p class="muted">Da última vez a atualização não instalou (o Windows ou o antivírus pode ter bloqueado). Se repetir, <a href="${esc(S.server)}/download/win" target="_blank">baixe a versão nova</a> e instale por cima.</p>` : ''}</div>
      <div class="modal-body">${!ready && !mac ? `<div class="row"><i class="spin"></i><span class="muted" data-uprog>Baixando atualização…</span></div>` : ''}</div>
      <div class="modal-foot">${force ? '' : '<button class="btn ghost" data-later>Depois</button>'}
        ${mac ? macUpdateBtn('btn primary', 'Atualizar agora (reinicia)', 'Baixar versão nova') : `<button class="btn primary" data-now ${ready ? '' : 'disabled'}>Atualizar agora (reinicia)</button>`}</div>
    </div>`, { onClose: () => { if (force) setTimeout(() => updatePrompt(true), 50); else if (Date.now() >= snoozedUntil) snoozedUntil = Date.now() + SNOOZE; } });
  $('[data-later]', m.el)?.addEventListener('click', () => { snoozedUntil = Date.now() + SNOOZE; m.close(); });
  $('[data-now]', m.el)?.addEventListener('click', () => window.bando.update.install());
  if (!ready && !mac) window.bando.update.check?.();
}

// Server says a new version just went up: start downloading (Windows) / check (Mac) now.
net.on('app:release', ({ version, platform }) => {
  if (!newer(version, window.bando.version)) return;
  if ((platform === 'mac') !== (window.bando.platform === 'darwin')) return;
  snoozedUntil = 0;
  if (window.bando.platform === 'darwin' || update.status === 'manual' || update.status === 'latest-manual') checkManualUpdate();
  else window.bando.update.check();
});
// Re-show the popup every 20 min after "Depois" while an update is waiting.
setInterval(() => { if (update.status === 'ready' || update.status === 'mac-new') updatePrompt(false); }, 60 * 1000);

function renderUpdateBadge() {
  if (update.status === 'ready' || update.status === 'mac-new') updatePrompt(newer(S.minVersion || '0.0.0', window.bando.version));
  const prog = $('[data-uprog]');
  if (prog && update.status === 'downloading') prog.textContent = `Baixando atualização${update.percent ? ' · ' + update.percent + '%' : '…'}`;
  if (prog && update.status === 'ready') { const b = $('[data-now]'); if (b) b.disabled = false; prog.textContent = 'Pronta.'; }
  const el = $('#conn-status');
  if (el.classList.contains('bad')) return; // connection problems take the spot
  if (update.status === 'ready') {
    el.innerHTML = `<button class="update-btn" data-update>Atualizar agora · v${esc(update.version)}</button>`;
    $('[data-update]', el).onclick = () => window.bando.update.install();
  } else if (update.status === 'downloading') {
    el.textContent = `Baixando atualização${update.percent ? ' · ' + update.percent + '%' : '…'}`;
  } else if (update.status === 'mac-new') {
    el.innerHTML = macUpdateBtn('update-btn', `Atualizar agora · v${esc(update.version)}`, `Versão ${esc(update.version)} disponível · baixar`);
  } else {
    el.textContent = '';
  }
  const panel = $('[data-update-panel]');
  if (panel) renderUpdatePanel(panel);
}
window.bando.update.on((st) => { update = st; renderUpdateBadge(); });
window.bando.update.state().then((st) => { update = st; renderUpdateBadge(); });
// Mac: the app updates itself from the zip (main.js update:macInstall); a version published without
// the zip, or an app opened outside Applications, falls back to the dmg download.
let macSwapFailed = false;
window.bando.update.macFailed?.().then((f) => { macSwapFailed = !!f; }).catch(() => {});
const macUpdateBtn = (cls, label, linkLabel) => update.zip && !macSwapFailed && window.bando.update.macInstall
  ? `<button class="${cls}" data-macup>${label}</button>`
  : `<a class="${cls}" href="${esc(S.server)}/download/mac" target="_blank">${linkLabel}</a>`;
let macUpdating = false;
document.addEventListener('click', async (e) => {
  if (!e.target.closest?.('[data-macup]') || macUpdating) return;
  macUpdating = true;
  for (const b of document.querySelectorAll('[data-macup]')) b.disabled = true;
  toast('Baixando a versão nova… o Bando reabre sozinho');
  const r = await window.bando.update.macInstall(S.server).catch((err) => ({ ok: false, error: String(err?.message || err) }));
  if (r?.ok) return;
  macUpdating = false;
  for (const b of document.querySelectorAll('[data-macup]')) b.disabled = false;
  toast(r?.error || 'Não deu pra atualizar', true);
  if (!r?.manual) window.open(S.server + '/download/mac', '_blank');
  update = { status: 'manual' };
  checkManualUpdate();
});
async function checkManualUpdate() {
  if (update.status !== 'manual' && update.status !== 'mac-new' && update.status !== 'latest-manual') return;
  try {
    const info = await (await fetch(S.server + '/download/info')).json();
    const v = info[window.bando.platform === 'darwin' ? 'mac' : 'win']?.version || info.version;
    update = info.ok && newer(v, window.bando.version) ? { status: 'mac-new', version: v, zip: window.bando.platform === 'darwin' && !!info.mac?.zip?.sha256 } : { status: 'latest-manual' };
    renderUpdateBadge();
  } catch {}
}
setTimeout(checkManualUpdate, 5000);
setInterval(checkManualUpdate, 20 * 60 * 1000);

function renderUpdatePanel(box) {
  const st = update.status;
  const line = {
    idle: 'Procurando sozinho a cada 4 horas.', checking: 'Procurando…', latest: 'Você está na versão mais nova.', 'latest-manual': 'Você está na versão mais nova.',
    downloading: `Baixando a v${update.version || ''}${update.percent ? ` · ${update.percent}%` : '…'} (só o que mudou)`,
    ready: `v${update.version} baixada. Clique pra reiniciar já atualizado.`, error: 'Não deu pra procurar agora. Tenta de novo daqui a pouco.',
    'mac-new': `Versão ${update.version} disponível pra baixar.`, manual: 'Confere se tem versão nova.',
  }[st] || '';
  box.innerHTML = `
    <div class="row between"><div><b>Versão ${esc(window.bando.version)}</b><br><small class="muted">${esc(line)}</small></div>
      ${st === 'ready' ? '<button class="btn primary" data-u="install">Atualizar agora</button>'
        : st === 'mac-new' ? macUpdateBtn('btn primary', 'Atualizar agora', 'Baixar')
        : `<button class="btn" data-u="check" ${st === 'checking' || st === 'downloading' ? 'disabled' : ''}>Procurar atualização</button>`}
    </div>`;
  const b = $('[data-u]', box);
  if (b) b.onclick = async () => {
    if (b.dataset.u === 'install') return window.bando.update.install();
    if (update.status === 'manual' || update.status === 'latest-manual' || update.status === 'mac-new') { update = { status: 'checking' }; renderUpdatePanel(box); return checkManualUpdate(); }
    update = await window.bando.update.check();
    renderUpdateBadge();
  };
}
// show profile tag in title for test instances
if (window.bando.profile) document.title = `Bando · perfil ${window.bando.profile}`;
