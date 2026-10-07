// Custom shortcuts that work with a game in front (main process).
// uiohook-napi listens to the system keyboard/mouse without swallowing anything (the game still
// gets the key, like Discord). It only runs while the renderer says we're in a call, or while a
// shortcut is being recorded. If it can't load (or macOS hasn't granted Accessibility), the old
// fixed Ctrl/Cmd+Shift+M / D global shortcuts are used instead.
const MOD_KEYS = new Set([29, 3613, 42, 54, 56, 3640, 3675, 3676]); // Ctrl, Shift, Alt, Meta (L/R)
const ESC = 1;
const FALLBACK = { 'CommandOrControl+Shift+M': 'mute', 'CommandOrControl+Shift+D': 'deafen' };

const NICE = { CapsLock: 'Caps Lock', Space: 'Espaço', Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', Ctrl: 'Ctrl', CtrlRight: 'Ctrl direito', Shift: 'Shift', ShiftRight: 'Shift direito', Alt: 'Alt', AltRight: 'Alt Gr', Meta: 'Win', MetaRight: 'Win direito', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: 'ç', Quote: "'", Comma: ',', Period: '.', Slash: '/', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'Page Up', PageDown: 'Page Down', PrintScreen: 'Print Screen', ScrollLock: 'Scroll Lock', NumLock: 'Num Lock' };

function createHotkeys({ ipcMain, globalShortcut, systemPreferences, platform, send, loadHook, logFile }) {
  let lib = null, hookError = null, running = false;
  let bindings = {}; // action -> { k?, m?, ctrl, shift, alt, meta, label }
  let active = false; // in a call and the user wants in-game shortcuts
  let recording = null; // { resolve, mod, timer }
  const held = new Map(); // key -> last keydown time (auto-repeat filter)
  // Small diagnostic log (userData/hotkeys.log): only modifier keys, bound keys and side mouse
  // buttons — never ordinary typing.
  const lines = [];
  const log = (s) => {
    if (!logFile) return;
    lines.push(new Date().toISOString().slice(11, 23) + ' ' + s);
    if (lines.length > 60) lines.splice(0, lines.length - 60);
    clearTimeout(log.t);
    log.t = setTimeout(() => { try { require('fs').writeFileSync(logFile, lines.join('\n') + '\n'); } catch {} }, 300);
  };
  const isBound = (k) => Object.values(bindings).some((b) => b?.k === k);
  // Push-to-talk fail-safe: while a key is held, Windows/macOS keep repeating its keydown. If the
  // repeats stop and no keyup came (lost by the system), release after 1.2 s so the mic can't
  // stay open. Also released when bindings change or the listener stops.
  // pttSent tracks "a ptt down went out" for every key type (modifier and mouse PTT never set
  // pttKey), so rebind / listener stop / shutdown always release the mic.
  let pttKey = null, pttTimer = null, pttSent = false, pttCap = null;
  // Modifier and mouse PTT have no repeats to watch: a lost key-up would keep the mic open forever.
  // A generous cap (a short one would cut people mid-sentence) bounds that to 90 s.
  const pttCapStart = () => { clearTimeout(pttCap); pttCap = setTimeout(() => { log('  -> ptt cap'); pttRelease(); }, 90000); };
  const pttRelease = () => { clearInterval(pttTimer); clearTimeout(pttCap); pttKey = null; if (!pttSent) return; pttSent = false; log('  -> ptt up (fail-safe)'); send({ action: 'ptt', down: false }); };
  const pttWatch = (k) => {
    pttKey = k; clearInterval(pttTimer);
    pttTimer = setInterval(() => { const t = held.get('k' + k); if (!t || Date.now() - t > 1200) { held.delete('k' + k); pttRelease(); } }, 300);
  };
  let names = null;

  const label = (b) => {
    if (b.m) return 'Mouse ' + b.m;
    names ||= Object.fromEntries(Object.entries(lib?.UiohookKey || {}).map(([n, c]) => [c, n]));
    const key = NICE[names[b.k]] || names[b.k] || 'Tecla ' + b.k;
    if (MOD_KEYS.has(b.k)) return key;
    const meta = platform === 'darwin' ? 'Cmd' : 'Win';
    return [b.ctrl && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift', b.meta && meta, key].filter(Boolean).join('+');
  };

  const needsPermission = () => platform === 'darwin' && !systemPreferences?.isTrustedAccessibilityClient(false);

  function ensureLib() {
    if (lib || hookError) return lib;
    try {
      lib = loadHook();
      const h = lib.uIOhook;
      h.on('keydown', (e) => onKey(e, true));
      h.on('keyup', (e) => onKey(e, false));
      h.on('mousedown', (e) => onMouse(e, true));
      h.on('mouseup', (e) => onMouse(e, false));
    } catch (e) {
      hookError = String(e?.message || e).slice(0, 200);
      lib = null;
    }
    return lib;
  }

  function want() { return (active && Object.values(bindings).some(Boolean)) || !!recording; }

  function sync() {
    const usable = !needsPermission() && ensureLib();
    if (usable && want() && !running) {
      try { lib.uIOhook.start(); running = true; log('listener started ' + JSON.stringify(bindings)); } catch (e) { hookError = String(e?.message || e).slice(0, 200); log('start failed ' + hookError); }
    } else if (running && (!want() || !usable)) {
      try { lib.uIOhook.stop(); } catch {}
      running = false;
      held.clear();
      pttRelease();
      log('listener stopped');
    }
    // Fallback: fixed shortcuts while in a call when the listener isn't available.
    for (const acc of Object.keys(FALLBACK)) if (globalShortcut.isRegistered(acc)) globalShortcut.unregister(acc);
    if (active && !running) {
      for (const [acc, action] of Object.entries(FALLBACK)) {
        try { globalShortcut.register(acc, () => { send({ action, down: true }); send({ action, down: false }); }); } catch {}
      }
    }
  }

  const modsMatch = (b, e) => MOD_KEYS.has(b.k) || (!!b.ctrl === !!e.ctrlKey && !!b.shift === !!e.shiftKey && !!b.alt === !!e.altKey && !!b.meta === !!e.metaKey);

  function finish(b) {
    const r = recording;
    if (!r) return;
    clearTimeout(r.timer);
    recording = null;
    log('recorded ' + (b ? JSON.stringify(b) + ' ' + label(b) : 'nothing'));
    r.resolve(b ? { ...b, label: label(b) } : null);
    sync();
  }

  function onKey(e, down) {
    if (recording) {
      if (down && e.keycode === ESC) return finish(null);
      if (down && MOD_KEYS.has(e.keycode)) { recording.mod = e.keycode; return; }
      if (down) return finish({ k: e.keycode, ctrl: !!e.ctrlKey, shift: !!e.shiftKey, alt: !!e.altKey, meta: !!e.metaKey });
      if (!down && recording.mod === e.keycode) return finish({ k: e.keycode }); // a modifier alone (e.g. Alt)
      return;
    }
    const id = 'k' + e.keycode;
    const watched = MOD_KEYS.has(e.keycode) || isBound(e.keycode);
    if (watched) log(`key ${down ? 'down' : 'up'} ${e.keycode} ctrl=${+!!e.ctrlKey} alt=${+!!e.altKey} shift=${+!!e.shiftKey} active=${+active}`);
    // Auto-repeat sends keydown again and again while held: ignore it. A key whose keyup got lost
    // (AltGr, some mouse/keyboard software) stops counting as held after 1 s without repeats.
    const now = Date.now();
    if (down) { const t = held.get(id); held.set(id, now); if (t && now - t < 1000) return; } else held.delete(id);
    if (!active) return;
    for (const [action, b] of Object.entries(bindings)) {
      if (!b || b.k !== e.keycode) continue;
      if (down && !modsMatch(b, e)) { log(`  ${action}: modifiers differ`); continue; }
      log(`  -> ${action} ${down ? 'down' : 'up'}`);
      // Modifier keys (Alt, AltGr, Ctrl, Shift) don't always auto-repeat, so the repeat-based
      // fail-safe would cut the mic mid-sentence: for them it relies on listener stop / rebind / leaving.
      if (action === 'ptt') {
        pttSent = down;
        if (down && !MOD_KEYS.has(e.keycode)) pttWatch(e.keycode);
        else if (down) pttCapStart();
        else { pttKey = null; clearInterval(pttTimer); clearTimeout(pttCap); }
      }
      send({ action, down });
    }
  }

  function onMouse(e, down) {
    const btn = +e.button;
    if (btn < 4) return; // left/right/middle are never shortcuts
    log(`mouse ${btn} ${down ? 'down' : 'up'} active=${+active}`);
    if (recording) { if (down) finish({ m: btn }); return; }
    if (!active) return;
    for (const [action, b] of Object.entries(bindings)) if (b?.m === btn) { log(`  -> ${action}`); if (action === 'ptt') { pttSent = down; if (down) pttCapStart(); else clearTimeout(pttCap); } send({ action, down }); }
  }

  ipcMain.on('hotkeys:set', (_, cfg = {}) => {
    bindings = {};
    for (const [action, b] of Object.entries(cfg.bindings || {})) {
      if (b && (Number.isInteger(b.k) || Number.isInteger(b.m))) bindings[action] = { k: b.k, m: b.m, ctrl: !!b.ctrl, shift: !!b.shift, alt: !!b.alt, meta: !!b.meta };
    }
    active = !!cfg.active;
    pttRelease();
    sync();
  });
  ipcMain.handle('hotkeys:record', () => new Promise((resolve) => {
    if (recording) finish(null);
    if (needsPermission() || !ensureLib()) return resolve({ error: needsPermission() ? 'permission' : 'unavailable' });
    recording = { resolve, mod: null, timer: setTimeout(() => finish(null), 10000) };
    sync();
    if (!running) finish(null);
  }));
  ipcMain.handle('hotkeys:cancel', () => finish(null));
  ipcMain.handle('hotkeys:status', () => ({ available: !needsPermission() && !!ensureLib(), permission: needsPermission(), error: hookError, codes: lib?.UiohookKey || null }));
  ipcMain.handle('hotkeys:label', (_, b) => (b && (Number.isInteger(b.k) || Number.isInteger(b.m)) ? label(b) : ''));
  ipcMain.on('hotkeys:log', (_, s) => log('window ' + String(s).slice(0, 120)));
  ipcMain.handle('hotkeys:permission', () => platform === 'darwin' && systemPreferences.isTrustedAccessibilityClient(true));

  return {
    stop() { pttRelease(); try { if (running) lib.uIOhook.stop(); } catch {} running = false; globalShortcut.unregisterAll(); },
    // test hook: feed fake events through the same matching code
    inject(type, e) { if (type === 'mouse') onMouse(e, e.down); else onKey(e, e.down); },
  };
}

module.exports = { createHotkeys };
