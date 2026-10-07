// Test windows must not get in the way of the owner, who plays on the same PC: they open WITHOUT
// taking focus (no alt-tab out of the game) and on the 2nd monitor when there is one. Screen
// capture in tests also prefers the 2nd monitor, not the one the game is on.
const { screen } = require('electron');

function secondDisplay() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== primary.id) || null;
}

// Options for a BrowserWindow: same x/y/size as asked, moved onto the 2nd monitor, hidden until
// ready and then shown inactive (see quietShow).
function quiet(opts = {}) {
  const d = secondDisplay();
  const out = { ...opts, show: false };
  if (d) {
    const w = opts.width || 900, h = opts.height || 640;
    out.x = d.bounds.x + Math.min(opts.x || 0, Math.max(0, d.bounds.width - w));
    out.y = d.bounds.y + Math.min(opts.y || 0, Math.max(0, d.bounds.height - h));
  }
  return out;
}
function quietShow(win) { win.once('ready-to-show', () => win.showInactive()); return win; }

// Pick the screen source for capture: the 2nd monitor if any.
function pickScreen(sources) {
  const d = secondDisplay();
  return (d && sources.find((s) => String(s.display_id) === String(d.id))) || sources[0];
}

// Same list with the 2nd monitor first (the live picker preselects the first one).
function screensFirst(sources) {
  const best = pickScreen(sources);
  return best ? [best, ...sources.filter((s) => s !== best)] : sources;
}

module.exports = { quiet, quietShow, pickScreen, screensFirst, secondDisplay };
