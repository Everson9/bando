// Opens the local fighting game page (training / 2 players on one PC) in Electron.
// Usage: env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js                 (interactive)
//        env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js --foto <arquivo>  (muted check: plays a few seconds, saves a screenshot, exits)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const foto = process.argv.includes('--foto') ? process.argv[process.argv.indexOf('--foto') + 1] : null;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1300, height: 820, show: !foto, backgroundColor: '#0d0a12', webPreferences: { backgroundThrottling: false } });
  if (foto) win.webContents.setAudioMuted(true);
  win.removeMenu();
  await win.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'games', 'luta', 'treino.html'));
  if (!foto) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, type) => win.webContents.sendInputEvent({ type, keyCode: code });
  await wait(2500);                                   // intro
  for (let i = 0; i < 12; i++) { key('D', 'keyDown'); await wait(120); }
  key('D', 'keyUp');
  for (let i = 0; i < 4; i++) { key('J', 'keyDown'); await wait(60); key('J', 'keyUp'); await wait(300); }
  key('K', 'keyDown'); await wait(80); key('K', 'keyUp'); await wait(150);
  const info = await win.webContents.executeJavaScript('(() => { const s = window.__luta.estado(); return { frame: s[0], fase: s[1], hp2: s[16 + 32 + 5], x1: s[16], x2: s[48] }; })()');
  const img = await win.webContents.capturePage();
  fs.writeFileSync(foto, img.toPNG());
  console.log(JSON.stringify(info));
  app.exit(0);
});
