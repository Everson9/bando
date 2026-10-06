// Dev-only: two REAL app instances (separate profiles) in the same call; A binds mute to a key,
// we press it at the OS level (uiohook keyTap) after the call has been running a while.
//   node test/hotkey-call.js [KEY=AltRight] [WAIT=20000]
const { spawn } = require('child_process');
const path = require('path');
const { uIOhook, UiohookKey } = require('uiohook-napi');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const electron = require('electron');
const KEY = process.env.KEY || 'AltRight';
const kids = [];

function launch(port, tag) {
  kids.push(spawn(electron, ['.', '--perfil=' + tag + Date.now().toString(36), `--remote-debugging-port=${port}`], { cwd: path.join(__dirname, '..'), env, stdio: 'ignore' }));
}
async function connect(port) {
  let url;
  for (let i = 0; i < 40 && !url; i++) {
    try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && /index\.html/.test(p.url))?.webSocketDebuggerUrl; } catch {}
    if (!url) await wait(500);
  }
  const ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  return (expr) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } })); })
    .then((m) => { if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m.result?.result?.value; });
}
const register = (run, u) => run(`const r = await window.__bandoNet.request('auth:register', { username: '${u}', password: 'senha123', name: '${u}', v: window.bando.version }); if (r.ok) localStorage.setItem('bando.token', JSON.stringify(r.token)); location.reload(); return r.ok;`).catch(() => true);

(async () => {
  try {
    launch(9341, 'hka'); launch(9342, 'hkb');
    let A = await connect(9341), B = await connect(9342);
    await wait(2500);
    const sfx = Date.now().toString(36).slice(-5);
    await register(A, 'hka_' + sfx); await register(B, 'hkb_' + sfx);
    await wait(3500);
    A = await connect(9341); B = await connect(9342);
    const code = await A(`const r = await window.__bandoNet.request('guild:create', { name: 'HK call' }); return r.guild.invite;`);
    await B(`await window.__bandoNet.request('guild:join', { code: '${code}' }); location.reload(); return 1;`).catch(() => {});
    await A(`location.reload(); return 1`).catch(() => {});
    await wait(3500);
    A = await connect(9341); B = await connect(9342);
    await A(`localStorage.setItem('bando.hotkeys', JSON.stringify({ mute: { k: ${UiohookKey[KEY]}, label: '${KEY}' } })); return 1`);
    const join = `window.__bando.engine.settings.noise = 'off'; const g = [...window.__bando.S.guilds.values()][0]; const v = g.channels.find((c) => c.type === 'voice'); document.querySelector('[data-g="' + g.id + '"]')?.click(); await new Promise((r) => setTimeout(r, 500)); document.querySelector('[data-v="' + v.id + '"]').click(); return 1;`;
    await A(join); await wait(1500); await B(join);
    const waitMs = +process.env.WAIT || 20000;
    await wait(waitMs);
    console.log('peers A:', await A(`return [...window.__bando.engine.peers.values()].map((p) => p.pc.connectionState).join(',')`));
    for (let i = 0; i < 3; i++) {
      const before = await A(`return window.__bando.engine.muted`);
      uIOhook.keyTap(UiohookKey[KEY]);
      await wait(700);
      const after = await A(`return window.__bando.engine.muted`);
      console.log(`press ${i + 1} after ${waitMs} ms in call: before ${before} after ${after} ${before !== after ? 'OK' : 'NOTHING'}`);
    }
    await A(`const g = [...window.__bando.S.guilds.values()][0]; await window.__bandoNet.request('guild:leave', { guildId: g.id }); return 1`).catch(() => {});
  } catch (e) {
    console.log('FAIL', e.message);
  } finally {
    for (const k of kids) k.kill();
    process.exit(0);
  }
})();
