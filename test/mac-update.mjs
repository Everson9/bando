// macOS self-update end to end (app/main.js update:macInstall), on a real Mac (GitHub Actions):
// an OLD Bando.app (built as 0.0.1) sits in /Applications; a local "wrangler dev" says the current
// version is out and serves its zip (release/latest.json mac.zip + /download/mac-zip). The test clicks
// "Atualizar", and checks: the old app quits, /Applications/Bando.app becomes the new version, has no
// quarantine flag, and the new app is running.
// Run (macOS, Node 22+, server up with the zip): SERVER=http://localhost:8799 EXPECT_VERSION=x.y.z node test/mac-update.mjs /Applications/Bando.app
import { spawn, execSync } from 'node:child_process';
import path from 'node:path';

const APP = process.argv[2] || '/Applications/Bando.app';
const SERVER = process.env.SERVER || 'http://localhost:8799';
const EXPECT = process.env.EXPECT_VERSION;
const PORT = 9400 + Math.floor(Math.random() * 400);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const plistVersion = () => { try { return execSync(`/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "${APP}/Contents/Info.plist"`).toString().trim(); } catch { return null; } };
const running = () => { try { return execSync(`pgrep -f "${APP}/Contents/MacOS/Bando"`).toString().split(/\s+/).filter(Boolean); } catch { return []; } };

const before = plistVersion();
console.log('INFO antes', before, '· esperado depois', EXPECT);
// No --perfil: a test profile never self-updates (it would replace a real install). The CI Mac has none.
const env = { ...process.env, BANDO_QUIET: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(path.join(APP, 'Contents/MacOS/Bando'), [`--remote-debugging-port=${PORT}`], { env, stdio: 'ignore', detached: true });
child.unref();

let page;
for (let i = 0; i < 60 && !page; i++) {
  await wait(1000);
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch {}
}
ok(!!page, 'app velho abriu');
if (!page) process.exit(1);
let ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const run = (expr) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } })); })
  .then((m) => m.result?.result?.value);

ok((await run(`return window.bando.version`)) === before, 'app velho diz a versão velha', before);
await run(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload(); return 1`).catch(() => {});
await wait(3000);
// The page reloaded: reconnect to the same target.
ws.close();
page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url));
ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };

let btn = null;
for (let i = 0; i < 30 && !btn; i++) {
  await wait(1000);
  btn = await run(`const b = document.querySelector('[data-macup]'); return b ? b.textContent.trim() : null`).catch(() => null);
}
ok(!!btn, 'oferece "Atualizar" (não o link do dmg)', btn || 'só o link');
if (btn) {
  const pid = child.pid;
  run(`document.querySelector('[data-macup]').click(); return 1`).catch(() => {});
  let gone = false;
  for (let i = 0; i < 120 && !gone; i++) { await wait(1000); try { process.kill(pid, 0); } catch { gone = true; } }
  ok(gone, 'app velho fechou pra trocar');
  let after = null;
  for (let i = 0; i < 90; i++) { await wait(1000); after = plistVersion(); if (after && after !== before) break; }
  ok(after === EXPECT, 'Bando.app em /Applications virou a versão nova', `${before} → ${after}`);
  let up = [];
  for (let i = 0; i < 30 && !up.length; i++) { await wait(1000); up = running(); }
  ok(up.length > 0, 'app novo abriu sozinho', up.join(','));
  let xattrs = '';
  try { xattrs = execSync(`xattr -r "${APP}" | grep -c com.apple.quarantine || true`).toString().trim(); } catch {}
  ok(xattrs === '0' || xattrs === '', 'sem quarentena no app novo', xattrs);
  ok(!require_exists(`${APP}.old`), 'não sobrou Bando.app.old');
  for (const p of up) try { process.kill(+p, 'SIGKILL'); } catch {}
}
try { process.kill(child.pid, 'SIGKILL'); } catch {}
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);

function require_exists(p) { try { execSync(`test -e "${p}"`); return true; } catch { return false; } }
