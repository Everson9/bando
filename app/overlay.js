// In-game overlay (main process): a small transparent, click-through window that stays on top and
// shows who is in the call (lime ring = talking). Nothing is injected into the game, so anti-cheat
// doesn't care; it shows over windowed and borderless-fullscreen games (exclusive fullscreen may
// hide it). Visible only while in a call and the Bando window isn't the one in front.
const path = require('path');

const ROW = 34, PAD = 8, WIDTH = 260, MAX = 10;

function createOverlay({ BrowserWindow, screen, ipcMain, getMain }) {
  let ov = null, ready = false;
  let state = { on: true, corner: 'tl', people: [] };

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
    ov.on('closed', () => { ov = null; ready = false; });
    return ov;
  }

  function place() {
    const n = Math.min(MAX, state.people.length);
    const h = PAD * 2 + Math.max(1, n) * ROW;
    const area = screen.getPrimaryDisplay().workArea;
    const m = 12;
    const x = state.corner.endsWith('r') ? area.x + area.width - WIDTH - m : area.x + m;
    const y = state.corner.startsWith('b') ? area.y + area.height - h - m : area.y + m;
    ov.setBounds({ x: Math.round(x), y: Math.round(y), width: WIDTH, height: h });
  }

  function visible() {
    const main = getMain();
    const front = main && !main.isDestroyed() && main.isVisible() && !main.isMinimized() && main.isFocused();
    return state.on && state.people.length > 0 && !front;
  }

  function apply() {
    if (!visible()) { if (ov && !ov.isDestroyed() && ov.isVisible()) ov.hide(); return; }
    ensure();
    if (!ready) return;
    place();
    ov.webContents.executeJavaScript(`window.render && window.render(${JSON.stringify({ corner: state.corner, people: state.people.slice(0, MAX) })})`).catch(() => {});
    if (!ov.isVisible()) ov.showInactive();
  }

  ipcMain.on('overlay:state', (_, s = {}) => {
    state = {
      on: s.on !== false,
      corner: ['tl', 'tr', 'bl', 'br'].includes(s.corner) ? s.corner : 'tl',
      people: (Array.isArray(s.people) ? s.people : []).slice(0, 25).map((p) => ({
        name: String(p.name || '').slice(0, 32), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#5B6270',
        avatar: typeof p.avatar === 'string' && /^https:\/\//.test(p.avatar) ? p.avatar : null,
        initials: String(p.initials || '').slice(0, 2), speaking: !!p.speaking, muted: !!p.muted, deafened: !!p.deafened, live: !!p.live, me: !!p.me,
      })),
    };
    apply();
  });

  return {
    onMainFocus: apply, // call on main window focus/blur/show/hide/minimize/restore
    window: () => ov,
    destroy() { if (ov && !ov.isDestroyed()) ov.destroy(); ov = null; },
  };
}

module.exports = { createOverlay };
