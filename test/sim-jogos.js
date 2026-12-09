// Joguinhos in the real app (plan .specs/planos/joguinhos.md): Ana and Beto in a call on a local
// wrangler. Ana opens a chess table from the control bar, Beto sits, Scholar's mate played by
// clicking squares (Beto's board flipped), ranking from the bando column, a damas table with the
// forced capture and the clock, and the video sharing the stage with the board.
// Owns a local "wrangler dev" on :8806 (inspector :9306).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-jogos.js
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync, execSync } = require('child_process');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
for (const ch of ['update:state', 'update:check']) ipcMain.handle(ch, () => ({ status: 'manual' }));
ipcMain.handle('audio:excludable', () => false);
ipcMain.handle('audio:native:supported', () => false); // simulated capture: no real PC-sound capture
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PORT = +process.env.SIM_PORT || 8806, INSPECTOR = PORT + 500;
const SERVER = 'http://localhost:' + PORT;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-jogos-' + Date.now().toString(36));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };

const WIN = process.platform === 'win32';
let srv = null;
async function startServer() {
  srv = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--inspector-port', String(INSPECTOR), '--compatibility-date', '2026-06-24', '--persist-to', PERSIST],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', detached: !WIN, env: (({ ELECTRON_RUN_AS_NODE, ...e }) => e)(process.env) });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  if (srv?.pid) {
    if (WIN) spawnSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' });
    else try { process.kill(-srv.pid, 'SIGKILL'); } catch {}
  }
  srv = null;
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) {
        try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {}
      }
    } catch {}
  } else try { execSync(`pkill -9 -f 'wrangler.*dev --port ${PORT}'`, { stdio: 'ignore' }); } catch {}
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}

function mk(name, x) {
  const ses = session.fromPartition('simjogos-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 900, height: 640, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + require('../package.json').version] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0, msg = e.message; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, msg.slice(0, 200)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

async function main() {
  stopServer();
  await startServer();
  const sfx = Date.now().toString(36).slice(-5);
  const W = [mk('Ana', 0), mk('Beto', 460)];
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  const names = ['Ana', 'Beto'];
  for (let i = 0; i < 2; i++) {
    await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  }
  await wait(4000);
  const [ana, beto] = W;
  const g = await js(ana, `const g = (await window.__bandoNet.request('guild:create', { name: 'jogos' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  await js(beto, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bandoJoinVoice(${JSON.stringify(room)}); return 1`); await wait(1500); }
  for (const w of W) await js(w, `window.__bandoGo ? window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}) : document.querySelector('[data-v="${room}"]')?.click(); return 1`);
  await wait(1500);
  const shot = async (w, name) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); await wait(400); fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const T = (w) => js(w, `const t = window.__bando.game.table; return t ? { phase: t.phase, game: t.game, seats: t.seats.map((s) => s.userId), turn: t.turn, moves: t.state?.moves?.length, result: t.result, tile: !!document.querySelector('.tile[data-key="game"] .gboard') } : null`);
  const poll = async (w, f, ms = 8000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await T(w); if (f(s)) return s; await wait(200); } return s; };
  // Click a square on the real board (the move goes through the UI, not the net directly).
  const sq = (w, s) => js(w, `const b = document.querySelector('.tile[data-key="game"] [data-sq="${s}"]'); if (!b) return false; b.click(); return true`);
  // Clicks a button of the game tile, waiting up to 3 s for it to show (the tile redraws on the next frame).
  const btn = (w, act) => js(w, `for (let k = 0; k < 30; k++) { const b = document.querySelector('.tile[data-key^="game"] [data-act="${act}"]'); if (b) { b.click(); return true; } await new Promise((r) => setTimeout(r, 100)); } return false`);

  // Ana opens a chess table through the control bar and the modal.
  await js(ana, `document.querySelector('.stage-controls [data-a="game"]').click(); return 1`);
  await wait(400);
  await js(ana, `document.querySelector('.modal [data-go]').click(); return 1`);
  let a = await poll(ana, (s) => s?.tile);
  // Who did not open nor sit gets only the light card (no board, no 3D, nothing running) with Sentar/Ver a mesa.
  const card = await js(beto, `for (let k = 0; k < 50; k++) { const c = document.querySelector('.tile[data-key="game-off"]'); if (c) return { sentar: !!c.querySelector('[data-act="gsit"]'), ver: !!c.querySelector('[data-act="gshow"]'), board: !!document.querySelector('.gboard') }; await new Promise((r) => setTimeout(r, 100)); } return null`);
  ok(a?.game === 'chess' && a.tile && card?.sentar && card.ver && !card.board, 'Ana abriu mesa de xadrez: ela vê o tabuleiro, o Beto só o cartão leve com Sentar', JSON.stringify(card));
  await shot(beto, 'jogos-cartao-leve');
  await btn(beto, 'gsit');
  a = await poll(ana, (s) => s?.seats.length === 2);
  ok(a.seats.length === 2, 'Beto sentou pelo botão');
  await shot(ana, 'jogos-mesa');
  await btn(ana, 'gstart');
  a = await poll(ana, (s) => s?.phase === 'playing');
  ok(a.phase === 'playing', 'Ana começou a partida');
  const flipped = await js(beto, `return document.querySelector('.tile[data-key="game"] .gboard button')?.dataset.sq`);
  ok(flipped === 'h1', 'tabuleiro do Beto (pretas) vem virado', flipped);
  // Mate do pastor clicando nas casas.
  const plays = [[ana, 'e2', 'e4'], [beto, 'e7', 'e5'], [ana, 'f1', 'c4'], [beto, 'b8', 'c6'], [ana, 'd1', 'h5'], [beto, 'g8', 'f6']];
  for (const [w, from, to] of plays) {
    const before = (await T(ana)).moves || 0;
    await sq(w, from); await wait(150); await sq(w, to);
    await poll(ana, (s) => (s?.moves || 0) > before, 4000);
  }
  a = await T(ana);
  ok(a.moves === 6, 'seis lances feitos clicando no tabuleiro', String(a.moves));
  await sq(ana, 'h5');
  await wait(300);
  const hints = await js(ana, `return document.querySelectorAll('.tile[data-key="game"] .gsq.to, .tile[data-key="game"] .gsq.hit').length`);
  ok(hints > 0, 'peça selecionada mostra pra onde pode ir', String(hints));
  await shot(ana, 'jogos-xadrez');
  await sq(ana, 'f7');
  a = await poll(ana, (s) => s?.result, 5000);
  b = await poll(beto, (s) => s?.result, 5000);
  ok(a.result?.how === 'mate' && b.result?.how === 'mate', 'xeque-mate: os dois veem o resultado', JSON.stringify(a.result));
  await shot(beto, 'jogos-mate');

  // Ranking pela coluna do bando.
  await js(ana, `document.querySelector('[data-rank]').click(); return 1`);
  await wait(800);
  const rows = await js(ana, `return [...document.querySelectorAll('.modal .rank-row')].map((r) => r.textContent)`);
  ok(rows.length === 2 && /Ana/.test(rows[0]) && /1 vitória/.test(rows[0]), 'ranking: Ana em 1º com 1 vitória', JSON.stringify(rows));
  await shot(ana, 'jogos-ranking');
  await js(ana, `document.querySelector('.modal [data-x]').click(); return 1`);

  // Damas: fecha a mesa, abre de damas, uma captura.
  await btn(ana, 'gclose'); await wait(300);
  await js(ana, `document.querySelector('.modal [data-y]').click(); return 1`);
  await poll(ana, (s) => !s, 4000);
  await js(ana, `return await window.__bandoNet.request('game:open', { roomId: ${JSON.stringify(room)}, game: 'damas', clock: 300 })`);
  await poll(beto, (s) => s?.game === 'damas');
  await btn(beto, 'gsit'); await poll(ana, (s) => s?.seats.length === 2);
  await wait(400); // the tile redraws on the next frame
  await btn(ana, 'gstart'); await poll(ana, (s) => s?.phase === 'playing');
  for (const [w, from, to] of [[ana, 'c3', 'd4'], [beto, 'f6', 'e5']]) { await sq(w, from); await wait(150); await sq(w, to); await wait(700); }
  // Captura obrigatória: só a pedra de d4 pode mexer.
  const can = await js(ana, `return [...document.querySelectorAll('.tile[data-key="game"] .gsq.can')].map((b) => b.dataset.sq)`);
  ok(can.length === 1 && can[0] === 'd4', 'damas: com captura, só a pedra que captura fica marcada', JSON.stringify(can));
  await sq(ana, 'd4'); await wait(150); await sq(ana, 'f6'); await wait(800);
  const dm = await js(ana, `const st = window.__bando.game.table.state; return { e5: st.board.e5 || null, f6: st.board.f6 || null }`);
  ok(dm.e5 === null && dm.f6 === 'w', 'damas: a captura tirou a pedra preta de e5', JSON.stringify(dm));
  const clock = await js(ana, `return document.querySelector('.tile[data-key="game"] [data-gclock]')?.textContent`);
  ok(/^[45]:\d\d$/.test(clock || ''), 'relógio de 5 min correndo no quadrado', clock);
  await shot(ana, 'jogos-damas');
  await shot(beto, 'jogos-damas-beto');

  // Vídeo e jogo juntos no palco.
  // The server asks YouTube's oEmbed for the title (up to 8 s): wait for the tile instead of a fixed 2.5 s.
  const added = await js(ana, `return await window.__bandoNet.request('watch:add', { roomId: ${JSON.stringify(room)}, url: 'https://youtu.be/jNQXAC9IVRw' })`);
  let both = {};
  for (let k = 0; k < 40; k++) { both = await js(ana, `return { v: !!document.querySelector('.tile[data-key="watch"]'), g: !!document.querySelector('.tile[data-key="game"]') }`); if (both.v) break; await wait(300); }
  await wait(500);
  ok(both.v && both.g, 'vídeo e jogo dividem o palco', JSON.stringify({ ...both, added }));
  await shot(ana, 'jogos-com-video');
  // The board is never stretched: the board stays square.
  const sqr = await js(ana, `const r = document.querySelector('.tile[data-key="game"] .gboard').getBoundingClientRect(); return Math.abs(r.width - r.height)`);
  ok(sqr < 2, 'tabuleiro continua quadrado', String(sqr));

  // Minigolfe 3D: abre pelo modal (3 buracos), Beto senta, Ana taca arrastando no canvas.
  await js(ana, `return await window.__bandoNet.request('watch:stop', { roomId: ${JSON.stringify(room)} })`);
  await btn(ana, 'gclose'); await wait(300);
  await js(ana, `document.querySelector('.modal [data-y]').click(); return 1`);
  await poll(ana, (s) => !s, 4000);
  await js(ana, `document.querySelector('.stage-controls [data-a="game"]').click(); return 1`);
  await wait(400);
  await js(ana, `document.querySelector('.modal [data-k="game"] [data-v="golf"]').click(); document.querySelector('.modal [data-go]').click(); return 1`);
  const GT = (w) => js(w, `const t = window.__bando.game.table; return t && { game: t.game, phase: t.phase, holes: t.holes, seats: t.seats.length, turn: t.turn, st: t.state && { hole: t.state.hole, seq: t.state.shotSeq, balls: t.state.balls }, canvas: !!document.querySelector('.tile[data-key="game"] .golf-host canvas') }`);
  const gpoll = async (w, f, ms = 10000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await GT(w); if (s && f(s)) return s; await wait(250); } return s; };
  let ga = await gpoll(ana, (s) => s.game === 'golf' && s.canvas);
  ok(ga?.game === 'golf' && ga.canvas, 'minigolfe: mesa aberta, canvas 3D no quadrado', JSON.stringify(ga));
  await btn(beto, 'gsit'); await gpoll(ana, (s) => s.seats === 2);
  await wait(400);
  await btn(ana, 'gstart');
  ga = await gpoll(ana, (s) => s.phase === 'playing' && s.canvas);
  const gb = await gpoll(beto, (s) => s.phase === 'playing' && s.canvas);
  ok(ga.phase === 'playing' && gb?.canvas, 'minigolfe começou, os dois veem o 3D');
  await wait(1500);
  const ban = await js(ana, `return [...document.querySelectorAll('.golf-banner')].map((b) => b.textContent).join('|')`);
  ok(/Sua vez|Buraco 1/.test(ban), 'aviso na tela no começo (buraco / sua vez)', ban);
  await shot(ana, 'golfe-inicio');
  // Arrastar pra trás (pra baixo na tela, rumo à câmera) e soltar: a tacada vai pra frente.
  const rect = await js(ana, `const r = document.querySelector('.tile[data-key="game"] .golf-host canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.55), h: Math.round(r.height) }`);
  const CAM = 'const c = window.__bando.game.golf.camPos; return [c.x, c.y, c.z]';
  const cam0 = await js(ana, CAM);
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 6; k++) { ana.webContents.sendInputEvent({ type: 'mouseMove', x: rect.x, y: rect.y + k * 7, button: 'left' }); await wait(30); }
  await shot(ana, 'golfe-mira');
  const cam1 = await js(ana, CAM);
  ok(Math.hypot(cam1[0] - cam0[0], cam1[1] - cam0[1], cam1[2] - cam0[2]) < 0.05, 'mirando, a câmera fica parada (antes girava sem parar)', JSON.stringify([cam0, cam1].map((c) => c.map((x) => +x.toFixed(2)))));
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: rect.x, y: rect.y + 42, button: 'left', clickCount: 1 });
  await wait(120);
  const instant = await js(ana, 'const v = window.__bando.game.golf; return !!(v.anim && v.anim.uid === window.__bando.S.me.id)');
  ok(instant, 'soltou: a bola sai na hora no PC de quem tacou (sem esperar o servidor)');
  ga = await gpoll(ana, (s) => s.st?.seq === 1, 6000);
  ok(ga?.st?.seq === 1, 'arrastar e soltar no canvas deu uma tacada', JSON.stringify(ga?.st?.balls));
  await wait(700);
  await shot(beto, 'golfe-tacada-beto');
  const moved = await js(beto, `const v = window.__bando.game.golf; const m = v && [...v.balls.values()][0]; return m ? [m.position.x, m.position.z] : null`);
  ok(moved && moved[1] > 1.05, 'no PC do Beto a bola da Ana anda pela trajetória', JSON.stringify(moved));
  await gpoll(ana, (s) => s.turn !== ga.turn, 15000);
  await wait(2500);
  await shot(ana, 'golfe-depois');
  // Owner's prints (0.2.37): after a stroke ended, the camera stayed where that ball stopped and never
  // went to the next player's ball. Now it must end up looking at the ball in play.
  const cam = await js(ana, `const v = window.__bando.game.golf, t = window.__bando.game.table; const b = t.state.balls[t.turn]; return { d: Math.hypot(v.camLook.x - b.pos[0], v.camLook.z - b.pos[1]), vis: [...v.balls.entries()].filter(([u, m]) => m.visible).map(([u]) => u === t.turn) }`);
  ok(cam.d < 2 && cam.vis.includes(true), 'depois da tacada, a câmera vai pra bola de quem joga agora (as outras bolas ficam na pista)', JSON.stringify(cam));
  const camB = await js(beto, `const v = window.__bando.game.golf, t = window.__bando.game.table; const b = t.state.balls[t.turn]; return Math.hypot(v.camLook.x - b.pos[0], v.camLook.z - b.pos[1])`);
  ok(camB < 2, 'no PC do Beto (a vez dele) também', String(camB));
  // Bolas na pista (09/10): o Beto mira na bola da Ana e empurra ela.
  const aim = await js(beto, "const t = window.__bando.game.table, st = t.state, me = window.__bando.S.me.id; const a = Object.keys(st.balls).find((u) => u !== me); const pa = st.balls[a].pos, pb = st.balls[me].pos; return { a, before: pa, angle: Math.atan2(pa[0] - pb[0], pa[1] - pb[1]), dist: Math.hypot(pa[0] - pb[0], pa[1] - pb[1]), done: st.balls[a].done, matchId: t.matchId }");
  if (!aim.done) {
    await js(beto, `return await window.__bandoNet.request('game:move', { roomId: ${JSON.stringify(room)}, matchId: ${JSON.stringify(aim.matchId)}, move: { angle: ${aim.angle}, power: ${Math.min(0.9, 0.25 + aim.dist * 0.08)} } })`);
    await wait(4000);
    // Knocked into the cup counts too: the server marks it done and leaves pos where it was (the drag
    // power depends on the canvas size, so on a small CI screen Ana's ball can stop right in line with it).
    const hit = await js(ana, `const b = window.__bando.game.table.state.balls[${JSON.stringify(aim.a)}]; return { pos: b.pos, done: !!b.done }`);
    const after = hit.pos;
    ok(hit.done || Math.hypot(after[0] - aim.before[0], after[1] - aim.before[1]) > 0.05, 'a bola da Ana foi empurrada pela do Beto (nos dois PCs)', JSON.stringify([aim.before, after, hit.done ? 'na caçapa' : '']));
  } else ok(true, 'a bola da Ana já tinha caído (sem alvo pra empurrar)');
  // Esconder: o jogo vira um cartãozinho só pra quem escondeu; "Ver o jogo" volta.
  await btn(beto, 'ghide'); await wait(600);
  const off = await js(beto, "return { off: !!document.querySelector('.tile[data-key=\"game-off\"]'), on: !!document.querySelector('.tile[data-key=\"game\"]') }");
  const anaOn = await js(ana, "return !!document.querySelector('.tile[data-key=\"game\"] canvas')");
  ok(off.off && !off.on && anaOn, 'esconder: Beto fica com o cartão, a Ana continua vendo o jogo', JSON.stringify(off));
  await js(beto, "document.querySelector('.tile[data-key=\"game-off\"] [data-act=\"gshow\"]').click(); return 1");
  const back2 = await gpoll(beto, (s2) => s2.canvas, 6000);
  ok(back2?.canvas, 'ver o jogo: volta o 3D');
  // Fim da rodada: pódio nos dois, e "Jogar de novo".
  await js(beto, `return await window.__bandoNet.request('game:resign', { roomId: ${JSON.stringify(room)} })`);
  await wait(1500);
  const pod = await js(ana, "const p = document.querySelector('.golf-podium'); return p && !p.hidden ? p.textContent : null");
  ok(pod && /Fim do percurso/.test(pod) && /pts/.test(pod), 'fim da rodada: pódio com pontos aparece', (pod || '').slice(0, 80));
  await shot(ana, 'golfe-podio');
  // Owner (09/10): at the end a sound kept repeating. Count the end sounds and 3D views made over 6 s.
  const loop = await js(ana, "const g = window.__bando.game; const seen = new Set(); let n = 0; const t0 = Date.now(); while (Date.now() - t0 < 6000) { if (g.golf && !seen.has(g.golf)) { seen.add(g.golf); n++; } await new Promise((r) => setTimeout(r, 100)); } return { views: n, sounds: window.__sfxCount || 0 }");
  ok(loop.views <= 1, 'fim da rodada: a vista 3D não fica sendo recriada (era o som repetindo)', JSON.stringify(loop));
  await btn(ana, 'gready'); await wait(800);
  const hint = await js(beto, "return document.querySelector('.podium-hint')?.textContent || ''");
  ok(/Ana/.test(hint), 'Beto vê que a Ana topou jogar de novo', hint);
  const fps = await js(ana, `const t0 = performance.now(); let n = 0; await new Promise((res) => { const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); return n`);
  ok(fps > 20, 'janela segue fluida com o golfe aberto', fps + ' quadros/s');
  // Codex: indo pra um canal de texto, o 3D se desliga (sem WebGL nem loop fora da tela); voltando, volta.
  const text = g.channels.find((c) => c.type !== 'voice').id;
  await js(ana, `window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(text)}); return 1`);
  await wait(1200);
  const gone = await js(ana, `return window.__bando.game.golf === null`);
  ok(gone, 'saiu do palco: a vista 3D foi liberada');
  await js(ana, `window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}); return 1`);
  const back = await gpoll(ana, (s) => s.canvas, 6000);
  ok(back?.canvas && await js(ana, `return !!window.__bando.game.golf`), 'voltou pro palco: o 3D volta');

  // ---- Sinuca (plano sinuca.md): abre pelo modal (Bola 8), quebra arrastando, bola na mão ----
  await js(ana, `return await window.__bandoNet.request('game:close', { roomId: ${JSON.stringify(room)} })`);
  await gpoll(ana, (s) => !s, 4000).catch(() => {});
  await wait(600);
  await js(ana, `document.querySelector('.stage-controls [data-a="game"]').click(); return 1`);
  await wait(400);
  await js(ana, `document.querySelector('.modal [data-k="game"] [data-v="pool"]').click(); document.querySelector('.modal [data-k="mode"] [data-v="eight"]').click(); document.querySelector('.modal [data-go]').click(); return 1`);
  const PT = (w) => js(w, `const t = window.__bando.game.table; return t && { game: t.game, mode: t.mode, phase: t.phase, seats: t.seats.length, turn: t.turn, seq: t.state?.shotSeq, inHand: t.state?.ballInHand, foul: t.state?.shot?.foul, canvas: !!document.querySelector('.tile[data-key="game"] .pool-host canvas'), me: window.__bando.S.me.id }`);
  const ppoll = async (w, f, ms = 10000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await PT(w); if (s && f(s)) return s; await wait(250); } return s; };
  let pa = await ppoll(ana, (s) => s.game === 'pool' && s.canvas);
  ok(pa?.game === 'pool' && pa.mode === 'eight' && pa.canvas, 'sinuca: mesa de Bola 8 aberta pelo modal, mesa 3D no quadrado', JSON.stringify(pa));
  await btn(beto, 'gsit'); await ppoll(ana, (s) => s.seats === 2);
  await wait(400);
  await btn(ana, 'gstart');
  pa = await ppoll(ana, (s) => s.phase === 'playing');
  await ppoll(beto, (s) => s.phase === 'playing' && s.canvas);
  await wait(1500);
  await shot(ana, 'sinuca-mira');
  // Her stroke starts facing a ball she may hit (open table: the nearest that isn't the 8).
  const face = await js(ana, `const v = window.__bando.game.golf, b = window.__bando.game.table.state.balls; return { a: v.aimAngle, want: Math.atan2(b[1][0] - b[0][0], b[1][1] - b[0][1]) }`);
  ok(Math.abs(face.a - face.want) < 0.01, 'sinuca: a câmera começa virada pra bola da frente (a 1)', JSON.stringify(face));
  // Sideways while dragging turns the aim and the camera follows; let go without pulling = no stroke.
  const pr0 = await js(ana, `const r = document.querySelector('.tile[data-key="game"] .pool-host canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.5) }`);
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: pr0.x, y: pr0.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 5; k++) { ana.webContents.sendInputEvent({ type: 'mouseMove', x: pr0.x + k * 20, y: pr0.y, button: 'left' }); await wait(30); }
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: pr0.x + 100, y: pr0.y, button: 'left', clickCount: 1 });
  await wait(500);
  const turned = await js(ana, `const v = window.__bando.game.golf; return { a: v.aimAngle, seq: window.__bando.game.table.state.shotSeq }`);
  ok(Math.abs(turned.a - (face.want - 0.15)) < 0.02 && turned.seq === 0, 'sinuca: arrastar pro lado gira a mira ~9° por 100 px, sem tacar', JSON.stringify(turned));
  // The accident (13/10): aiming sideways with the hand drifting down must NOT strike on let go.
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: pr0.x, y: pr0.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 6; k++) { ana.webContents.sendInputEvent({ type: 'mouseMove', x: pr0.x - k * 15, y: pr0.y + k * 12, button: 'left' }); await wait(30); }
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: pr0.x - 90, y: pr0.y + 72, button: 'left', clickCount: 1 });
  await wait(600);
  const drift = await js(ana, `return window.__bando.game.table.state.shotSeq`);
  ok(drift === 0, 'sinuca: mirar pro lado com a mão descendo não dá tacada', String(drift));
  // Pulling down, then Esc: no stroke.
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: pr0.x, y: pr0.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 6; k++) { ana.webContents.sendInputEvent({ type: 'mouseMove', x: pr0.x, y: pr0.y + k * 15, button: 'left' }); await wait(30); }
  ana.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); ana.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(100);
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: pr0.x, y: pr0.y + 90, button: 'left', clickCount: 1 });
  await wait(600);
  const esc = await js(ana, `return window.__bando.game.table.state.shotSeq`);
  ok(esc === 0, 'sinuca: Esc no meio do puxão cancela a tacada', String(esc));
  // Back to facing the 1 (the drift turned the aim).
  await js(ana, `const v = window.__bando.game.golf; v.aimAngle = v.viewYaw = ${face.want}; v.dirty = true; return 1`);
  // Arrow up raises the camera.
  const y0 = await js(ana, `return window.__bando.game.golf.camera.position.y`);
  ana.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Up' }); await wait(400); ana.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Up' }); await wait(600);
  const y1 = await js(ana, `return window.__bando.game.golf.camera.position.y`);
  ok(y1 > y0 + 0.1, 'sinuca: seta pra cima sobe a câmera', `${y0.toFixed(2)} -> ${y1.toFixed(2)}`);
  // Back on the 1 for the break: a click on it faces it.
  await js(ana, `const v = window.__bando.game.golf; v.lift = 0.2; return 1`); await wait(800);
  const b1 = await js(ana, `const v = window.__bando.game.golf, m = v.balls.get(1), p = m.position.clone().project(v.camera), r = v.renderer.domElement.getBoundingClientRect(); return { x: Math.round(r.left + (p.x + 1) / 2 * r.width), y: Math.round(r.top + (1 - p.y) / 2 * r.height) }`);
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: b1.x, y: b1.y, button: 'left', clickCount: 1 });
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: b1.x, y: b1.y, button: 'left', clickCount: 1 });
  await wait(900);
  const refaced = await js(ana, `return window.__bando.game.golf.aimAngle`);
  ok(Math.abs(refaced - face.want) < 0.01, 'sinuca: clicar na bola 1 vira a câmera pra ela', refaced.toFixed(3));
  // Quebra: arrasta pra trás e solta (a câmera está atrás da branca, olhando pro triângulo).
  const prect = await js(ana, `const r = document.querySelector('.tile[data-key="game"] .pool-host canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.5), h: Math.round(r.height) }`);
  ana.webContents.sendInputEvent({ type: 'mouseDown', x: prect.x, y: prect.y, button: 'left', clickCount: 1 });
  for (let k = 1; k <= 8; k++) { ana.webContents.sendInputEvent({ type: 'mouseMove', x: prect.x, y: prect.y + k * 14, button: 'left' }); await wait(30); }
  await shot(ana, 'sinuca-taco-puxado');
  ana.webContents.sendInputEvent({ type: 'mouseUp', x: prect.x, y: prect.y + 112, button: 'left', clickCount: 1 });
  // Beto watches: the whole table from above and Ana's cue pulling back before the balls move.
  let bw = null;
  for (let k = 0; k < 40 && !bw; k++) { bw = await js(beto, `const v = window.__bando.game.golf; return v.anim?.strike && !v.anim.local && v.cue.visible ? { pre: v.anim.startMs - (Date.now() + window.__bando.game.offset), cue: v.cue.visible, y: v.camera.position.y } : null`); if (!bw) await wait(50); }
  ok(bw && bw.pre > 100 && bw.cue, 'quem assiste: o taco da Ana puxa e bate antes das bolas andarem', JSON.stringify(bw));
  pa = await ppoll(ana, (s) => s.seq === 1, 8000);
  ok(pa?.seq === 1, 'quebra: arrastar e soltar deu a tacada (com o taco)', JSON.stringify(pa));
  await wait(400);
  const by = await js(beto, `return window.__bando.game.golf.camera.position.y`);
  ok(by > 1.2, 'quem assiste vê a mesa inteira de cima', by.toFixed(2));
  await wait(1200);
  await shot(beto, 'sinuca-rolando-beto');
  const spread = await js(beto, `const v = window.__bando.game.golf; return [...v.balls.values()].filter((m) => m.visible && Math.abs(m.position.x - 0.635) > 0.2).length`);
  ok(spread >= 3, 'no PC do Beto as bolas andam pela mesa', String(spread));
  // Uma falta de propósito (taca pra tabela da cabeça, longe das bolas) dá bola na mão pro outro.
  const t1 = await ppoll(ana, (s) => Date.now() > 0 && s.phase === 'playing', 2000);
  await wait(9000); // as bolas param
  const who = (await PT(ana)).turn, W1 = who === pa.me ? ana : beto;
  const meta = await js(W1, `const t = window.__bando.game.table; return { m: t.matchId }`);
  await js(W1, `return await window.__bandoNet.request('game:move', { roomId: ${JSON.stringify(room)}, matchId: ${JSON.stringify(meta.m)}, move: { angle: -Math.PI / 2, power: 0.08 } })`);
  const fo = await ppoll(ana, (s) => s.inHand && s.turn !== who, 12000);
  ok(fo?.inHand && fo.foul, 'falta (não acertou nada): bola na mão pro outro', JSON.stringify(fo));
  if (fo?.inHand) {
    const W2 = fo.turn === pa.me ? ana : beto;
    // The player can only act once the balls have stopped (turnAt).
    for (let k = 0; k < 60; k++) { if (await js(W2, `const g = window.__bando.game; return !g.golf?.anim && Date.now() + g.offset >= g.table.turnAt`)) break; await wait(250); }
    await wait(800);
    const r2 = await js(W2, `const r = document.querySelector('.tile[data-key="game"] .pool-host canvas').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.35), y: Math.round(r.top + r.height * 0.5) }`);
    W2.webContents.sendInputEvent({ type: 'mouseDown', x: r2.x, y: r2.y, button: 'left', clickCount: 1 });
    W2.webContents.sendInputEvent({ type: 'mouseMove', x: r2.x + 4, y: r2.y + 2, button: 'left' });
    await wait(300);
    await shot(W2, 'sinuca-bola-na-mao');
    W2.webContents.sendInputEvent({ type: 'mouseUp', x: r2.x + 4, y: r2.y + 2, button: 'left', clickCount: 1 });
    await wait(800);
    const placed = await js(W2, `const v = window.__bando.game.golf; return !!v && !!v.balls.get(0)?.visible`);
    ok(placed, 'bola na mão: arrastou a branca pra mesa (de cima)');
    W2.webContents.sendInputEvent({ type: 'mouseDown', x: r2.x, y: r2.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 6; k++) { W2.webContents.sendInputEvent({ type: 'mouseMove', x: r2.x, y: r2.y + k * 12, button: 'left' }); await wait(30); }
    W2.webContents.sendInputEvent({ type: 'mouseUp', x: r2.x, y: r2.y + 72, button: 'left', clickCount: 1 });
    const after = await ppoll(ana, (s) => s.seq >= 3, 8000);
    ok(after?.seq >= 3, 'depois de pôr a branca, a tacada vale (servidor aceitou a posição)', JSON.stringify(after));
  }
}

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); app.exit(1); }, 260000);
app.whenReady().then(main).then(() => {
  clearTimeout(hardStop);
  stopServer();
  console.log(fails ? `\nFALHOU ${fails}` : '\nTUDO OK');
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error(e); clearTimeout(hardStop); stopServer(); app.exit(1); });
