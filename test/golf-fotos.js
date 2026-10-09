// Photos of the 9 minigolf holes as the app draws them (no server): a window loads golf-view.js
// with a fake table per hole and saves <dir>/golfe-buraco-N.png. For the owner's look-over.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/golf-fotos.js <dir>
const { app, BrowserWindow } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const out = process.argv[2] || path.join(require('os').tmpdir(), 'golfe-fotos');
app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const w = quietShow(new BrowserWindow(quiet({ width: 900, height: 560, show: true, backgroundColor: '#0E0F12', webPreferences: { contextIsolation: true } })));
  const page = `<!doctype html><html><body style="margin:0;background:#0E0F12;overflow:hidden"><div id="h" class="golf-host" style="width:900px;height:560px;background:linear-gradient(180deg,#1B2550 0%,#3B3A78 48%,#C9806E 100%)"></div>
    <script type="module">
      import { GolfView } from './games/golf-view.js';
      import { COURSE } from './games/golf-course.js';
      const v = new GolfView(document.getElementById('h'), { now: () => Date.now(), onShot: () => {} });
      window.show = (i) => {
        const tee = COURSE.holes[i].tee, cup = COURSE.holes[i].cup;
        const at = window.NEAR ? [cup[0], cup[1] - 1.1] : tee;
        const balls = { a: { pos: at, strokes: [], done: false }, b: { pos: [tee[0] + 0.3, tee[1] + 0.2], strokes: [], done: false } };
        v.update({ phase: 'playing', turn: 'a', turnAt: 0, state: { holes: 9, hole: i, order: ['a', 'b'], balls, shot: null } }, 'a');
      };
    </script></body></html>`;
  const file = path.join(__dirname, '..', 'app', 'renderer', '_golf-fotos.html');
  fs.writeFileSync(file, page);
  try {
    await w.loadFile(file);
    await new Promise((r) => setTimeout(r, 1500));
    for (let i = 0; i < 9; i++) {
      await w.webContents.executeJavaScript(`window.NEAR = ${!!process.env.NEAR}; window.show(${i})`);
      await new Promise((r) => setTimeout(r, 2500));
      fs.writeFileSync(path.join(out, `golfe-buraco-${i + 1}.png`), (await w.webContents.capturePage()).toPNG());
    }
  } finally { fs.rmSync(file, { force: true }); }
  console.log('fotos em', out);
  app.exit(0);
});
