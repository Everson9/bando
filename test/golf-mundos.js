// Mundo Invertido: every moving piece (demons, sliding blocks) is drawn in the world it moves in, and a
// demon is drawn where the physics has it. Owner 09/10: blocks left at the origin went into the green
// world and slid invisible in the fire ("demônios invisíveis").
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/golf-mundos.js
const { app, BrowserWindow } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
let fails = 0;
app.whenReady().then(async () => {
  const w = quietShow(new BrowserWindow(quiet({ width: 900, height: 560, show: true, webPreferences: { contextIsolation: true } })));
  const page = `<!doctype html><html><body style="margin:0"><link rel="stylesheet" href="styles.css"><div id="h" class="golf-host" style="width:900px;height:560px"></div>
    <script type="module">
      import { GolfView } from './games/golf-view.js';
      import { COURSES, demonAt, worldOf } from './games/golf-course.js';
      const v = new GolfView(document.getElementById('h'), { now: () => (window.lastNow = Date.now()), onShot: () => {} });
      window.v = v;
      window.probe = (i) => {
        const C = COURSES[1], h = C.holes[i], cup = h.cup;
        const balls = { a: { pos: [cup[0], cup[1] - 1.1], strokes: [], done: false } };
        v.update({ phase: 'playing', turn: 'a', turnAt: 0, state: { course: 1, holes: 6, hole: i, order: ['a'], balls, shot: null } }, 'a');
      };
      window.read = (i) => {
        const h = COURSES[1].holes[i];
        return [...(v.fx?.demons || []).map((o) => ({ g: o.g, d: o.d })), ...(v.fx?.sliders || []).map((o) => ({ g: o.block, d: null }))].map((o) => {
          // Against the clock of the last drawn frame: a slow GPU (CI Mac) draws far fewer frames per second.
          const p = o.d ? demonAt(o.d, window.lastNow) : [0, 0];
          let vis = true; for (let x = o.g; x; x = x.parent) if (!x.visible) vis = false;
          return { ok: o.g.parent === v.worlds?.[worldOf(o.g.position.x)] && (!o.d || Math.hypot(o.g.position.x - p[0], o.g.position.z - p[1]) < 0.15), drawn: [+o.g.position.x.toFixed(2), +o.g.position.z.toFixed(2)], phys: [+p[0].toFixed(2), +p[1].toFixed(2)], world: o.g.parent === v.worlds?.fire ? 'fire' : 'green' };
        });
      };
    </script></body></html>`;
  const file = path.join(__dirname, '..', 'app', 'renderer', '_golf-mundos.html');
  fs.writeFileSync(file, page);
  try {
    await w.loadFile(file);
    await new Promise((r) => setTimeout(r, 1500));
    for (const i of [0, 1, 2, 3, 4, 5]) {
      await w.webContents.executeJavaScript(`window.probe(${i})`);
      await new Promise((r) => setTimeout(r, 1500));
      const r = await w.webContents.executeJavaScript(`window.read(${i})`);
      const good = r.length > 0 && r.every((x) => x.ok);
      console.log((good ? 'PASS ' : 'FAIL ') + `buraco ${i + 1}: demônios e blocos no mundo certo, onde a física diz  ` + JSON.stringify(r));
      if (!good) fails++;
    }
  } finally { fs.rmSync(file, { force: true }); }
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK');
  app.exit(fails ? 1 : 0);
});
