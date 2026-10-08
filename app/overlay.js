// In-game overlay (main process): a small transparent, click-through window that stays on top and
// shows who is in the call (lime ring = talking). Nothing is injected into the game, so anti-cheat
// doesn't care; it shows over windowed and borderless-fullscreen games (exclusive fullscreen may
// hide it). Visible only while in a call and the Bando window isn't the one in front.
const path = require('path');

const ROW = 34, PAD = 8, WIDTH = 260, MAX = 10;
const PREVIEW = [
  { name: 'Você', color: '#C8F25A', initials: 'VC', speaking: true, me: true },
  { name: 'Amigo falando', color: '#5AD7F2', initials: 'AF', speaking: true },
  { name: 'Amigo mutado', color: '#F2A65A', initials: 'AM', muted: true },
  { name: 'Amigo em live', color: '#F25AA8', initials: 'AL', live: true },
];

function createOverlay({ BrowserWindow, screen, ipcMain, getMain, onPos }) {
  let ov = null, ready = false;
  let state = { on: true, corner: 'tl', people: [], scale: 1, bg: 0.72, bright: 1, onlySpeaking: false, names: true };
  let previewUntil = 0, previewTimer = null;
  let arranging = false; // "Posicionar arrastando": the overlay takes the mouse until "Pronto"
  let arrangeDrawn = false; // drawn once while arranging: redrawing (people talking) aborts the drag
  let savedPos = null, savedAt = 0; // position just saved here, until the app echoes it back
  const shown = () => (state.onlySpeaking ? state.people.filter((p) => p.speaking) : state.people);

  function ensure() {
    if (ov && !ov.isDestroyed()) return ov;
    ready = false;
    ov = new BrowserWindow({
      width: WIDTH, height: PAD * 2 + ROW, show: false, frame: false, transparent: true, resizable: false,
      focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000',
      webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, spellcheck: false },
    });
    ov.setAlwaysOnTop(true, 'screen-saver');
    ov.setIgnoreMouseEvents(true);
    if (process.platform === 'darwin') ov.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    ov.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
    ov.webContents.once('did-finish-load', () => { ready = true; apply(); });
    // Windows forgets skipTaskbar when Explorer restarts (TaskbarCreated): the overlay then showed up
    // as a second "Bando" on the taskbar. Re-applying it every 30 s is a cheap, idempotent call.
    const keepOffTaskbar = process.platform === 'win32' ? setInterval(() => { if (ov && !ov.isDestroyed()) ov.setSkipTaskbar(true); }, 30_000) : null;
    ov.on('closed', () => { clearInterval(keepOffTaskbar); ov = null; ready = false; arranging = false; });
    // The page has no preload: "Pronto" signals through the document title.
    ov.webContents.on('page-title-updated', (e, title) => { if (title === 'bando:done') { e.preventDefault(); finishArrange(); } });
    return ov;
  }

  function place(count) {
    const n = Math.min(MAX, Math.max(1, count));
    const s = state.scale;
    const w = Math.round((state.names || arranging ? WIDTH : 64) * s); // arranging: room for "Pronto"
    const h = Math.round((PAD * 2 + n * ROW + (arranging ? 44 : 0)) * s);
    let x, y;
    if (state.corner === 'custom' && state.pos) {
      // Free position (dragged): keep it on whichever screen it was dropped on.
      const area = screen.getDisplayNearestPoint(state.pos).workArea;
      x = Math.min(Math.max(state.pos.x, area.x), area.x + area.width - w);
      y = Math.min(Math.max(state.pos.y, area.y), area.y + area.height - h);
    } else {
      const area = screen.getPrimaryDisplay().workArea;
      const m = 12;
      x = state.corner.endsWith('r') ? area.x + area.width - w - m : area.x + m;
      y = state.corner.startsWith('b') ? area.y + area.height - h - m : area.y + m;
    }
    ov.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h });
  }

  function visible() {
    const main = getMain();
    const front = main && !main.isDestroyed() && main.isVisible() && !main.isMinimized() && main.isFocused();
    if (arranging || Date.now() < previewUntil) return true;
    return state.on && shown().length > 0 && !front;
  }

  function apply() {
    if (!visible()) { if (ov && !ov.isDestroyed() && ov.isVisible()) ov.hide(); return; }
    ensure();
    if (!ready) return;
    const real = shown().slice(0, MAX);
    const people = arranging || (Date.now() < previewUntil && !real.length) ? PREVIEW : real;
    if (arranging && arrangeDrawn && ov.isVisible()) return; // leave it alone while it's being dragged
    place(people.length);
    if (arranging) arrangeDrawn = true;
    ov.webContents.executeJavaScript(`window.render && window.render(${JSON.stringify({ corner: state.corner, people, scale: state.scale, bg: state.bg, bright: state.bright, names: state.names, arrange: arranging })})`).catch(() => {});
    if (!ov.isVisible()) ov.showInactive();
  }

  function finishArrange() {
    if (!arranging || !ov) return;
    const b = ov.getBounds();
    arranging = false; arrangeDrawn = false;
    ov.setIgnoreMouseEvents(true);
    state.corner = 'custom';
    state.pos = { x: b.x, y: b.y };
    savedPos = state.pos; savedAt = Date.now();
    onPos?.(state.pos);
    // Show the final spot for 2 s, then normal rules (and the Bando window back in front).
    previewUntil = Date.now() + 2000;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { const m = getMain(); if (m && !m.isDestroyed()) m.focus(); apply(); }, 2100);
    apply();
  }
  ipcMain.on('overlay:arrange', () => {
    arranging = true; arrangeDrawn = false;
    ensure();
    ov.setIgnoreMouseEvents(false);
    if (ready) { ov.hide(); apply(); }
  });

  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
  ipcMain.on('overlay:preview', () => {
    previewUntil = Date.now() + 5000;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(apply, 5100);
    apply();
  });
  ipcMain.on('overlay:state', (_, s = {}) => {
    state = {
      on: s.on !== false,
      corner: ['tl', 'tr', 'bl', 'br', 'custom'].includes(s.corner) ? s.corner : 'tl',
      pos: s.pos && Number.isFinite(+s.pos.x) && Number.isFinite(+s.pos.y) ? { x: Math.round(+s.pos.x), y: Math.round(+s.pos.y) } : null,
      scale: num(s.scale, 0.7, 1.8, 1), bg: num(s.bg, 0, 1, 0.72), bright: num(s.bright, 0.3, 1, 1),
      onlySpeaking: !!s.onlySpeaking, names: s.names !== false,
      people: (Array.isArray(s.people) ? s.people : []).slice(0, 25).map((p) => ({
        name: String(p.name || '').slice(0, 32), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#5B6270',
        avatar: typeof p.avatar === 'string' && /^https:\/\//.test(p.avatar) ? p.avatar : null,
        initials: String(p.initials || '').slice(0, 2), speaking: !!p.speaking, muted: !!p.muted, deafened: !!p.deafened, live: !!p.live, me: !!p.me,
      })),
    };
    // Updates sent before the app stored the dragged position would snap it back to the old corner.
    if (savedPos) {
      const echoed = state.corner === 'custom' && state.pos && state.pos.x === savedPos.x && state.pos.y === savedPos.y;
      if (echoed || Date.now() - savedAt > 5000) savedPos = null;
      else { state.corner = 'custom'; state.pos = savedPos; }
    }
    apply();
  });

  return {
    onMainFocus: apply, // call on main window focus/blur/show/hide/minimize/restore
    window: () => ov,
    destroy() { if (ov && !ov.isDestroyed()) ov.destroy(); ov = null; },
  };
}

module.exports = { createOverlay };
