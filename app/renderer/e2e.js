// End-to-end encryption for DMs (plan: .specs/planos/e2e-dm.md).
// - The password never leaves the PC: the server gets `authKey` (PBKDF2 of it) instead.
// - Each account has an ECDH P-256 key pair. The private half goes to the server only wrapped
//   (AES-GCM) under a key derived from the password, so any PC can unwrap it at login.
// - A DM's key is ECDH(my private, their public) through HKDF, salted with the DM id.
// On this PC the private key lives in IndexedDB as a non-extractable CryptoKey.
const te = new TextEncoder(), td = new TextDecoder();
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

async function pbkdf2(password, salt, iterations, bits = 256) {
  const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, bits);
}

// What the server checks instead of the password. Salted with the username so two people with the
// same password send different values.
export async function authKey(username, password) {
  return hex(await pbkdf2(password, te.encode('bando-auth:' + String(username).trim().toLowerCase()), 100000));
}

async function wrapKeyFor(password, salt) {
  const bits = await pbkdf2(password, salt, 200000);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ---------- this PC's copy ----------
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('bando-e2e', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('keys', mode);
    const req = fn(tx.objectStore('keys'));
    tx.oncomplete = () => { d.close(); resolve(req?.result); };
    tx.onerror = () => { d.close(); reject(tx.error); };
  });
}
const saveLocal = (userId, rec) => idb('readwrite', (s) => s.put(rec, userId));
const loadLocal = (userId) => idb('readonly', (s) => s.get(userId));
export const forgetLocal = (userId) => idb('readwrite', (s) => s.delete(userId)).catch(() => {});

// ---------- state ----------
let me = null; // { userId, priv: CryptoKey, pub: base64 }
const dmKeys = new Map(); // `${dmId}|${theirPub}` -> Promise<CryptoKey>

export const ready = () => !!me;
export const myPub = () => me?.pub || null;

// Loads the key already unwrapped on this PC (token login). True when it matches the account.
export async function loadSaved(userId, pub) {
  me = null; dmKeys.clear();
  const rec = await loadLocal(userId).catch(() => null);
  // Only a key the server also has: a local one whose setup never reached the server would make
  // this PC "protected" while friends see no key and keep sending in the clear.
  if (rec?.priv && pub && rec.pub === pub) { me = { userId, priv: rec.priv, pub: rec.pub }; return true; }
  return false;
}

// With the password in hand: open the account's key (box from the server) or create one.
// Returns { pub, box } when a new key was made (to be sent to the server), else null.
export async function unlock(userId, password, box) {
  if (box) {
    const wk = await wrapKeyFor(password, unb64(box.salt));
    const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, wk, unb64(box.ct));
    const priv = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveBits']);
    me = { userId, priv, pub: box.pub };
    dmKeys.clear();
    await saveLocal(userId, { priv, pub: box.pub });
    return null;
  }
  const pair = await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  const pub = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
  const made = await wrapPrivate(pair.privateKey, password, pub);
  const priv = await crypto.subtle.importKey('pkcs8', await crypto.subtle.exportKey('pkcs8', pair.privateKey), ECDH, false, ['deriveBits']);
  me = { userId, priv, pub };
  dmKeys.clear();
  await saveLocal(userId, { priv, pub });
  return { pub, box: made };
}

async function wrapPrivate(privateKey, password, pub) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const wk = await wrapKeyFor(password, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, await crypto.subtle.exportKey('pkcs8', privateKey));
  return { v: 1, pub, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

// New password: same key, wrapped again. Needs the box opened with the old password.
export async function rewrap(box, oldPassword, newPassword) {
  const wk = await wrapKeyFor(oldPassword, unb64(box.salt));
  const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, wk, unb64(box.ct));
  const k = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, true, ['deriveBits']);
  return wrapPrivate(k, newPassword, box.pub);
}

export function lock() { me = null; dmKeys.clear(); }

function dmKey(dmId, theirPub) {
  const id = dmId + '|' + theirPub;
  if (!dmKeys.has(id)) {
    dmKeys.set(id, (async () => {
      const pub = await crypto.subtle.importKey('raw', unb64(theirPub), ECDH, false, []);
      const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, me.priv, 256);
      const hk = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('bando-dm:' + dmId), info: te.encode('bando-dm-v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    })());
    dmKeys.get(id).catch(() => dmKeys.delete(id));
  }
  return dmKeys.get(id);
}

// ---------- messages ----------
// `body` = { content, attachments } (attachments carry their own file iv).
export async function seal(dmId, theirPub, body) {
  const key = await dmKey(dmId, theirPub);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(body)));
  return { v: 1, iv: b64(iv), ct: b64(ct), from: me.pub, to: theirPub };
}

// Both ends derive the same key, each from its own private half and the other's public one:
// `enc` names both, so a key changed later doesn't make old messages unreadable.
export const otherPub = (enc, mine) => (mine ? enc.to : enc.from);
export async function open(dmId, enc, mine) {
  const key = await dmKey(dmId, otherPub(enc, mine));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, key, unb64(enc.ct));
  return JSON.parse(td.decode(pt));
}

// ---------- files ----------
export async function sealFile(dmId, theirPub, bytes) {
  const key = await dmKey(dmId, theirPub);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes) };
}
export async function openFile(dmId, theirPub, iv, bytes) {
  const key = await dmKey(dmId, theirPub);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, bytes);
}

// Short code both people can compare (same on both PCs) to be sure no one swapped a key.
export async function safetyCode(pubA, pubB) {
  const [x, y] = [pubA, pubB].sort();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(x + '|' + y)));
  return [...h.slice(0, 6)].map((b) => String(b % 100).padStart(2, '0')).join(' ');
}
