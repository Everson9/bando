// Dev-only: drive the REAL app (app/main.js + uiohook, separate profile) through CDP, join a call,
// bind "mute" to a key, press that key at the OS level (uiohook keyTap) and check it muted.
//   node test/hotkey-real.js            (needs ELECTRON_RUN_AS_NODE unset for the child)
const { spawn } = require('child_process');
const path = require('path');
const { uIOhook, UiohookKey } = require('uiohook-napi');

const PORT = 9339;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const electron = require('electron'); // path to the binary when required from node
const child = spawn(process.env.EXE || electron, [...(process.env.EXE ? [] : ['.']), '--perfil=hk' + Date.now().toString(36), `--remote-debugging-port=${PORT}`], { cwd: path.join(__dirname, '..'), env, stdio: 'ignore' });

async function cdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((p) => p.type === 'page' && /index\.html/.test(p.url));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await wait(500);
  }
  throw new Error('no page');
}

(async () => {
  try {
    const ws = new WebSocket(await cdp());
    await new Promise((r) => (ws.onopen = r));
    let id = 0; const pending = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const run = (expr) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } })); })
      .then((m) => { if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300)); return m.result?.result?.value; });
    await wait(2500);
    const u = 'hk_' + Date.now().toString(36).slice(-6);
    console.log('register:', await run(`const r = await window.__bandoNet.request('auth:register', { username: '${u}', password: 'senha123', name: 'HK', v: window.bando.version }); if (r.ok) localStorage.setItem('bando.token', JSON.stringify(r.token)); return r.ok;`));
    await run(`location.reload(); return 1`).catch(() => {});
    await wait(3000);
    console.log('guild:', await run(`const r = await window.__bandoNet.request('guild:create', { name: 'HK test' }); return r.ok;`));
    await run(`location.reload(); return 1`).catch(() => {});
    await wait(3000);
    // bind mute to F24 (no modifiers) like the Atalhos tab would, then join the first voice room
    await run(`localStorage.setItem('bando.hotkeys', JSON.stringify({ mute: { k: ${UiohookKey[process.env.KEY || "F24"]}, label: "x" } })); return 1`);
    await run(`window.__bando.engine.settings.noise = 'off'; const g = [...window.__bando.S.guilds.values()][0]; const v = g.channels.find((c) => c.type === 'voice'); document.querySelector('[data-g="' + g.id + '"]')?.click(); await new Promise((r) => setTimeout(r, 500)); document.querySelector('[data-v="' + v.id + '"]').click(); return 1;`);
    await wait(3000);
    console.log('in call:', await run(`return !!window.__bando.engine.roomId`), 'status:', JSON.stringify(await run(`return await window.bando.hotkeys.status()`)));
    const before = await run(`return window.__bando.engine.muted`);
    uIOhook.keyTap(UiohookKey[process.env.KEY || "F24"]);
    await wait(800);
    const after = await run(`return window.__bando.engine.muted`);
    console.log('REAL F24 mute: before', before, 'after', after, after !== before ? 'OK' : 'NOTHING HAPPENED');
    await run(`window.__bando.engine.leave(); return 1`).catch(() => {});
    await wait(500);
    const b2 = await run(`return window.__bando.engine.muted`);
    uIOhook.keyTap(UiohookKey[process.env.KEY || "F24"]);
    await wait(800);
    console.log('REAL F24 outside call: before', b2, 'after', await run(`return window.__bando.engine.muted`));
    // leave the throwaway bando
    await run(`const g = [...window.__bando.S.guilds.values()][0]; await window.__bandoNet.request('guild:leave', { guildId: g.id }); return 1`).catch(() => {});
  } catch (e) {
    console.log('FAIL', e.message);
  } finally {
    child.kill();
    process.exit(0);
  }
})();
