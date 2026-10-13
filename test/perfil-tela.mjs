// Profile card on screen (plan .specs/planos/perfil.md): the REAL app (`electron .`, test profile,
// 2nd monitor without focus) against a local "wrangler dev" this test starts. Beto is a Node socket
// with bio, colors, banner, nickname, a game + a song playing and played hours; Ana is the app.
//   Galera shows Beto's nickname and "jogando ..."; clicking him opens the card with everything; the
//   card follows a live change; Minha conta has the preview; Ana's own detection (a hand-added
//   "game" = this test's node.exe) reaches Beto; no page errors.
// Run: node test/perfil-tela.mjs        (SHOTS=<dir> saves screenshots; PORT=8818)
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8818;
const BASE = `http://127.0.0.1:${PORT}`;
const DBG = 9400 + Math.floor(Math.random() * 400);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const until = async (fn, ms = 8000, step = 150) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); } return false; };

const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-perfil-tela-'));
const sfx = Date.now().toString(36).slice(-5); // before the server: Ana is APP_OWNER
const wr = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'dev', '--port', String(PORT), '--compatibility-date', '2026-06-24', '--persist-to', persist, '--var', 'ADMIN_KEY:pf-test', '--var', 'TEST_HOOKS:1', '--var', `APP_OWNER:zzpf_ana${sfx}`, '--var', 'PIX_KEY:123e4567-e89b-12d3-a456-426614174000', '--var', 'PIX_NAME:Everson Teste', '--var', 'PIX_CITY:Recife'],
  { cwd: path.join(root, 'web'), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let wrLog = '';
wr.stdout.on('data', (b) => { wrLog += b; });
wr.stderr.on('data', (b) => { wrLog += b; });
let app = null;
const nets = [];
const kill = (p) => { if (!p?.pid) return; if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); try { p.kill('SIGKILL'); } catch {} };
const done = (code) => {
  for (const n of nets) try { n.close(); } catch {}
  // By PID only (never by process name: the owner's own Bando shares the PC).
  kill(app); kill(wr);
  setTimeout(() => { try { fs.rmSync(persist, { recursive: true, force: true }); } catch {} process.exit(code); }, 800);
};
process.on('uncaughtException', (e) => { console.log('FAIL exceção', e?.stack || e); done(1); });

try {
  const up = await until(async () => { try { return (await fetch(BASE + '/api/turn')).status === 401; } catch { return false; } }, 90000, 500);
  ok(up, 'wrangler dev local subiu', up ? '' : wrLog.slice(-400));
  if (!up) done(1);
  globalThis.window = globalThis;
  const { Net } = await import(pathToFileURL(path.join(root, 'app', 'renderer', 'net.js')).href);

  // ----- Beto (Node) -----
  const B = new Net(BASE); nets.push(B);
  await until(() => B.connected, 10000);
  const rb = await B.request('auth:register', { username: `zzpf_beto${sfx}`, name: 'Beto Silva', password: 'senha-de-teste-123', terms: true });
  const beto = rb.me;
  B.events = [];
  B.on('activity', (d) => B.events.push(d));
  const g = (await B.request('guild:create', { name: 'Os Testados' })).guild;
  // A real animated GIF for the banner would be big; a PNG gradient is enough to see the layout.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEklEQVR4nGNgYPj/n4GB4T8DAA0HAv5kR1fGAAAAAElFTkSuQmCC', 'base64');
  const upr = await (await fetch(BASE + '/upload', { method: 'POST', headers: { 'x-token': rb.token, 'x-filename': 'faixa.png', 'content-type': 'image/png' }, body: png })).json();
  const gifUp = await (await fetch(BASE + '/upload', { method: 'POST', headers: { 'x-token': rb.token, 'x-filename': 'foto.gif', 'content-type': 'image/gif' }, body: Buffer.from('R0lGODlhAQABAIAAAP8AAP///yH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64') })).json();
  await B.request('profile:update', { avatar: gifUp.url });
  await B.request('profile:update', { bio: 'Main suporte, odeio quem rusha B. Cola na call depois das 22h.', theme: ['#3a1a5c', '#0e2a3a'], banner: upr.url, status: 'de boa' });
  await B.request('guild:nick', { guildId: g.id, userId: beto.id, nick: 'W da Silva' });
  const t0 = Date.now() - 23 * 60000;
  await B.request('activity:set', { game: { id: 's:730', name: 'Counter-Strike 2', since: t0 }, music: { title: 'Quer Voar', artist: 'Matuê', since: Date.now() - 60000 } });
  await B.request('games:add', { id: 's:730', name: 'Counter-Strike 2', min: 340, sid: 'a1' });
  await B.request('games:add', { id: 's:3527290', name: 'PEAK', min: 95, sid: 'a2' });
  await B.request('games:add', { id: 'n:valorant', name: 'VALORANT', min: 40, sid: 'a3' });

  // Minigame record in this bando, as if played: Beto 3 of 5 in Xadrez, 1 of 4 in Sinuca.
  await fetch(BASE + '/api/admin', { method: 'POST', headers: { 'x-release-key': 'pf-test', 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'rank:set', guildId: g.id, rank: { chess: { [beto.id]: { w: 3, p: 5 } }, pool: { [beto.id]: { w: 1, p: 4 } } } }) });

  // ----- Ana (the app) -----
  const env = { ...process.env, BANDO_QUIET: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  app = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['electron', '.', '--perfil=pf' + sfx, `--remote-debugging-port=${DBG}`, '--mute-audio'], { cwd: root, env, stdio: 'ignore', shell: process.platform === 'win32' });
  let page;
  for (let i = 0; i < 60 && !page; i++) { await wait(1000); try { page = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((t) => t.type === 'page' && /index\.html/.test(t.url)); } catch {} }
  ok(!!page, 'o app abriu');
  if (!page) done(1);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval failed');
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  const snap = async (name) => {
    if (!process.env.SHOTS) return;
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  await run(`localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(BASE.replace("127.0.0.1", "localhost"))})); localStorage.setItem('bando.actNoticed', 'true'); localStorage.setItem('bando.customGames', JSON.stringify([{ exe: 'node', name: 'Jogo de Teste' }])); location.reload(); return 1`).catch(() => {});
  await wait(4000);
  await run(`const t = (s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    t('[name=name]', 'Ana'); t('[name=username]', 'zzpf_ana${sfx}'); t('[name=password]', 'senha-de-teste-123');
    document.querySelector('[name=terms]').checked = true; document.querySelector('#auth-form').requestSubmit(); return 1`);
  ok(await until(() => run(`return !!window.__bando?.S?.me`), 15000), 'Ana criou a conta');
  const join = await run(`return await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} })`);
  ok(join?.ok, 'Ana entrou no bando');
  await run(`location.reload(); return 1`).catch(() => {});
  ok(await until(() => run(`return !!window.__bando?.S?.me && !!document.querySelector('[data-g="${g.id}"]')`), 15000), 'bando aparece no trilho');
  await run(`document.querySelector('[data-g="${g.id}"]').click(); return 1`);
  ok(await until(() => run(`return !!document.querySelector('#members [data-m="${beto.id}"]')`)), 'Beto na Galera');
  const row = await run(`return document.querySelector('#members [data-m="${beto.id}"]').textContent`);
  ok(/W da Silva/.test(row) && !/Beto Silva/.test(row), 'Galera mostra o apelido do bando', row.trim());
  ok(/jogando Counter-Strike 2/.test(row), 'Galera mostra "jogando ..."');
  const still = await until(() => run(`const i = document.querySelector('#members [data-m="${beto.id}"] .avatar img'); return !!i && i.src.startsWith('data:image/png') && !!i.dataset.gif`));
  ok(still, 'foto GIF parada na Galera (1º quadro)');

  await run(`document.querySelector('#members [data-m="${beto.id}"]').click(); return 1`);
  await wait(500);
  const card = await run(`const c = document.querySelector('.profile-card'); if (!c) return null; const r = c.getBoundingClientRect(); return { text: c.innerText, w: r.width, x: r.x, y: r.y, h: r.height, vw: innerWidth, vh: innerHeight, bg: c.style.background, banner: !!c.querySelector('.pc-banner img') }`);
  ok(!!card, 'clique abre o card');
  if (card) {
    for (const [re, label] of [[/W da Silva/, 'apelido no título'], [/@zzpf_beto/, '@usuário'], [/Beto Silva/, 'nome do perfil ao lado do @'], [/odeio quem rusha B/, 'bio'], [/jogando agora[\s\S]*Counter-Strike 2/, 'jogando agora'], [/há 23 min/, 'tempo de jogo'], [/Ouvindo agora[\s\S]*Quer Voar[\s\S]*Matuê/, 'ouvindo agora'], [/Mais joga[\s\S]*5,7 h[\s\S]*PEAK/, 'mais joga com horas'], [/Bandos em comum · 1[\s\S]*Os Testados/, 'bandos em comum'], [/Joguinhos em Os Testados[\s\S]*Xadrez[\s\S]*3 vitórias · 5 partidas · 60%[\s\S]*Sinuca[\s\S]*1 vitória · 4 partidas · 25%/, 'joguinhos no bando'], [/Membro desde/, 'membro desde']]) ok(new RegExp(re.source, 'i').test(card.text), 'card: ' + label);
    ok(card.x >= 0 && card.y >= 0 && card.x + card.w <= card.vw && card.y + card.h <= card.vh + 1, 'card cabe na janela', JSON.stringify({ x: card.x, y: card.y, w: card.w, h: card.h, vw: card.vw, vh: card.vh }));
    ok(/gradient/.test(card.bg) && card.banner, 'cores do perfil e faixa aplicadas');
    ok(await run(`return /\.gif$/.test(document.querySelector('.profile-card .pc-av img')?.getAttribute('src') || '')`), 'foto GIF anima no card');
  }
  await snap('perfil-card');
  // The card's minigame numbers ask the server once a minute at most, never in a loop (Codex 13/10).
  const contar = run(`const n = window.__bandoNet, orig = n.request.bind(n); let c = 0; n.request = (t, d) => { if (t === 'game:rank') c++; return orig(t, d); }; await new Promise((r) => setTimeout(r, 5000)); n.request = orig; return c`);
  for (let i = 0; i < 5; i++) { await wait(800); await B.request('profile:update', { status: 'status ' + i }); } // each one redraws the open card
  const ranks = await contar;
  ok(ranks <= 1, 'card aberto não fica pedindo o ranking (≤ 1 em 5 s)', String(ranks));
  // Live change: Beto stops the music, the open card follows.
  await B.request('activity:set', { game: { id: 's:730', name: 'Counter-Strike 2', since: t0 }, music: null });
  ok(await until(() => run(`return !/Ouvindo agora/.test(document.querySelector('.profile-card')?.innerText || 'Ouvindo agora')`)), 'card aberto acompanha a mudança');
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return 1`);
  ok(await until(() => run(`return !document.querySelector('.profile-card')`)), 'Esc fecha o card');

  // My own detection: "Jogo de Teste" = node.exe (this test runs on node). First scan 3 s after start.
  ok(await until(() => B.events.some((d) => d.userId !== beto.id && d.game?.name === 'Jogo de Teste'), 30000, 500), 'detecção da Ana chega no Beto (jogo adicionado à mão)');

  // Apoiar o Bando (plan apoio.md): Ana is the app's owner: marks Beto from the right-click menu.
  await run(`document.querySelector('#members [data-m="${beto.id}"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 900, clientY: 200 })); return 1`);
  await wait(300);
  const itens = await run(`return [...document.querySelectorAll('.menu button')].map((b) => b.textContent.trim())`);
  ok(itens.some((t) => /Marcar como apoiador/.test(t)), 'dono vê "Marcar como apoiador" no clique direito', JSON.stringify(itens));
  await run(`[...document.querySelectorAll('.menu button')].find((b) => /Marcar como apoiador/.test(b.textContent)).click(); return 1`);
  ok(await until(() => run(`return /★/.test(document.querySelector('#members [data-m="${beto.id}"]')?.textContent || '')`)), 'selo ★ aparece na Galera');
  await run(`document.querySelector('#members [data-m="${beto.id}"]').click(); return 1`);
  await wait(400);
  ok(await run(`return /Apoiador do Bando até/.test(document.querySelector('.profile-card')?.innerText || '')`), 'card mostra "Apoiador do Bando até"');
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return 1`);

  // Minha conta: preview.
  await run(`document.querySelector('[data-settings]').click(); return 1`);
  await wait(800);
  const pv = await run(`return document.querySelector('[data-preview]')?.innerText || ''`);
  ok(/Ana/.test(pv), 'Minha conta mostra a prévia do perfil');
  await run(`const t = document.querySelector('[data-bio]'); t.value = 'bio digitada agora'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1`);
  ok(await until(() => run(`return /bio digitada agora/.test(document.querySelector('[data-preview]')?.innerText || '')`)), 'prévia acompanha o que se digita');
  ok(await run(`return /Jogo de Teste/.test(document.querySelector('.custom-games')?.innerText || '')`), 'jogo adicionado à mão listado');
  await snap('perfil-minha-conta');
  await run(`document.querySelector('[data-tab="apoio"]').click(); return 1`);
  await wait(500);
  const ap = await run(`const b = document.querySelector('#settings-body'); return { svg: !!b.querySelector('.apoio-qr svg'), copy: !!b.querySelector('[data-copy]'), txt: b.innerText }`);
  ok(ap.svg && ap.copy && /Recebedor: Everson/.test(ap.txt), 'aba Apoiar mostra o QR, o botão de copiar e o recebedor');
  await snap('apoio-aba');

  ok(!errors.length, 'sem erro na página', errors.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'exceção', e?.stack || String(e)); }
console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO VERDE');
done(fails ? 1 : 0);
