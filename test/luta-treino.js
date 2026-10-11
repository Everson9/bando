// Opens the local fighting game page (training / 2 players on one PC) in Electron.
// Usage: env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js                 (interactive)
//        env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js --foto <arquivo>  (muted check: plays a few seconds, saves a screenshot, exits)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const foto = process.argv.includes('--foto') ? process.argv[process.argv.indexOf('--foto') + 1] : null;
const editor = process.argv.includes('--editor');   // with --foto: open the box editor, step a frame, screenshot

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1300, height: 820, show: !foto, backgroundColor: '#0d0a12', webPreferences: { backgroundThrottling: false } });
  if (foto) win.webContents.setAudioMuted(true);
  win.removeMenu();
  // box editor saves by printing the module with a marker; write it to dados/<slug>.js
  win.webContents.on('console-message', (e) => {
    const msg = e.message || '';
    if (!msg.startsWith('__luta_salvar__')) return;
    const { slug, body } = JSON.parse(msg.slice('__luta_salvar__'.length));
    if (!/^[a-z0-9-]+$/.test(slug)) return;
    fs.writeFileSync(path.join(__dirname, '..', 'app', 'renderer', 'games', 'luta', 'dados', `${slug}.js`), body);
    console.log(`caixas salvas: dados/${slug}.js`);
  });
  const par = process.argv.includes('--par') ? process.argv[process.argv.indexOf('--par') + 1].split(',') : null;   // --par balestrin,nami
  await win.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'games', 'luta', 'treino.html'), par ? { query: { p1: par[0], p2: par[1], ...(process.argv.includes('cine') ? { modo: 'boneco' } : {}) } } : undefined);
  if (!foto) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, type) => win.webContents.sendInputEvent({ type, keyCode: code });
  await wait(2500);                                   // intro
  // --cena laco|onda|super: fires one of João's specials and photographs it in the air
  const cena = process.argv.includes('--cena') ? process.argv[process.argv.indexOf('--cena') + 1] : null;
  // --cine: the player-1 fighter's cinematic super from close, 8 photos along the scene (<foto>-1.png ... -8.png)
  if (cena === 'cine') {
    await win.webContents.executeJavaScript('(() => { const s = window.__luta.estado(); s[16 + 6] = 1000; const m = (s[16] + s[48]) >> 1; s[16] = m - 13000; s[48] = m + 13000; })()');
    key('I', 'keyDown'); key('U', 'keyDown'); await wait(60); key('I', 'keyUp'); key('U', 'keyUp');
    for (let n = 1; n <= 8; n++) {
      await wait(n === 1 ? 700 : 480);
      const u = await win.webContents.executeJavaScript('window.__luta.desenhar(), document.getElementById("tela").toDataURL("image/png")');
      fs.writeFileSync(foto.replace(/\.png$/, `-${n}.png`), Buffer.from(u.split(',')[1], 'base64'));
    }
    app.exit(0); return;
  }
  if (cena) {
    if (cena === 'super' || cena === 'combo') await win.webContents.executeJavaScript('window.__luta.estado()[16 + 6] = 1000');
    if (cena === 'vitoria') {           // end the match by hand to photograph the victory screen
      await win.webContents.executeJavaScript('(() => { const s = window.__luta.estado(); s[5] = 2; s[6] = 0; s[9] = 0; s[1] = 3; s[2] = 0; })()');
      await wait(300);
      const u = await win.webContents.executeJavaScript('window.__luta.desenhar(), document.getElementById("tela").toDataURL("image/png")');
      fs.writeFileSync(foto, Buffer.from(u.split(',')[1], 'base64'));
      app.exit(0); return;
    }
    const teclas = { laco: ['I'], onda: ['D', 'I'], super: ['I', 'U'], combo: ['I', 'U'] }[cena];
    for (const k of teclas) key(k, 'keyDown');
    await wait(80);
    for (const k of teclas) key(k, 'keyUp');
    await wait({ laco: 330, onda: 650, super: 650, combo: 1100 }[cena]);
    const url = await win.webContents.executeJavaScript('window.__luta.desenhar(), document.getElementById("tela").toDataURL("image/png")');
    fs.writeFileSync(foto, Buffer.from(url.split(',')[1], 'base64'));
    app.exit(0); return;
  }
  if (editor) {
    key('F2', 'keyDown'); key('F2', 'keyUp'); await wait(100);
    key(']', 'keyDown'); key(']', 'keyUp'); key('4', 'keyDown'); key('4', 'keyUp'); await wait(300);
    const st = await win.webContents.executeJavaScript('(() => { try { window.__luta.desenhar(); return "ok" } catch (e) { return "ERRO " + e.message } })() + JSON.stringify({ ativo: window.__luta.editor.ativo, quadro: window.__luta.editor.quadro, sel: window.__luta.editor.sel })');
    console.log(st);
    await wait(250);
    // read the canvas itself: a hidden window's page capture can be a stale frame
    const url = await win.webContents.executeJavaScript('window.__luta.desenhar(), document.getElementById("tela").toDataURL("image/png")');
    fs.writeFileSync(foto, Buffer.from(url.split(',')[1], 'base64'));
    app.exit(0); return;
  }
  for (let i = 0; i < 12; i++) { key('D', 'keyDown'); await wait(120); }
  key('D', 'keyUp');
  for (let i = 0; i < 4; i++) { key('J', 'keyDown'); await wait(60); key('J', 'keyUp'); await wait(300); }
  key('K', 'keyDown'); await wait(80); key('K', 'keyUp'); await wait(150);
  await win.webContents.executeJavaScript('window.__luta.desenhar()');   // a hidden window does not run rAF
  const info = await win.webContents.executeJavaScript('(() => { const s = window.__luta.estado(); return { frame: s[0], fase: s[1], hp2: s[16 + 32 + 5], x1: s[16], x2: s[48] }; })()');
  const url = await win.webContents.executeJavaScript('window.__luta.desenhar(), document.getElementById("tela").toDataURL("image/png")');
  fs.writeFileSync(foto, Buffer.from(url.split(',')[1], 'base64'));
  console.log(JSON.stringify(info));
  app.exit(0);
});
