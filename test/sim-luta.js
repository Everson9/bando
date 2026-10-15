// Fighting game in the real app (plan .specs/planos/jogo-luta.md): Ana, Beto and Caio in a call on a local
// wrangler. Ana opens the fight table from the control bar, Beto sits, Caio queues and watches. They pick
// fighters and vote the stage by clicking, the art loads, Ana and Beto open a real WebRTC data channel and
// Ana beats Beto with the keyboard (rollback session over that channel, plan luta-p2p.md; the Hub only gets
// 1 s blocks) while Caio's app replays the Hub's blocks as a spectator. At the end the three apps must hold
// the same state, the server's re-simulation gives the ranking, and the next fight starts by itself.
// Owns a local "wrangler dev" on :8836 (inspector :9336). Muted; windows close by PID at the end.
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/sim-luta.js      (SHOTS=<dir> saves screenshots)
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { quiet, quietShow } = require('./_quiet');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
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
ipcMain.handle('audio:native:supported', () => false);
ipcMain.handle('hotkeys:status', () => ({}));
ipcMain.handle('asset:read', async (_, name) => { const b = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'vendor', 'noise', name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
for (const ch of ['app:badge', 'perf:boost', 'app:attention', 'hotkeys:set', 'overlay:state']) ipcMain.on(ch, () => {});

const PORT = +process.env.SIM_PORT || 8836, INSPECTOR = PORT + 500;
const SERVER = 'http://localhost:' + PORT;
const ASSETS = pathToFileURL(path.join(__dirname, '..', 'assets', 'jogo-luta', 'final')).href;
const PERSIST = path.join(process.env.TEMP || require('os').tmpdir(), 'bando-sim-luta-' + Date.now().toString(36));
const VERSAO = '0.2.47';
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
  if (srv?.pid) { if (WIN) spawnSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' }); else try { process.kill(-srv.pid, 'SIGKILL'); } catch {} }
  srv = null;
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) { try { execSync(`taskkill /PID ${p} /T /F`, { stdio: 'ignore' }); } catch {} }
    } catch {}
  }
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
}
function mk(name, x) {
  const ses = session.fromPartition('simluta-' + name + Date.now());
  ses.setPermissionRequestHandler((_, __, cb) => cb(true));
  const w = quietShow(new BrowserWindow(quiet({ x, y: 20, width: 1100, height: 720, show: true, backgroundColor: '#0E0F12',
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'app', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, additionalArguments: ['--versao=' + VERSAO] } })));
  w.webContents.on('console-message', (e) => { const level = { debug: 0, info: 1, warning: 2, error: 3 }[e.level] ?? 0; if (level >= (process.env.VERBOSE ? 2 : 3)) console.log(`[${name}]`, e.message.slice(0, 240)); });
  return w;
}
const js = (w, code) => w.webContents.executeJavaScript(`(async () => { ${code} })()`);
const type = (sel, val) => `{ const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(val)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`;

async function main() {
  stopServer();
  await startServer();
  const sfx = Date.now().toString(36).slice(-5);
  const names = ['Ana', 'Beto', 'Caio'];
  const W = names.map((n, i) => mk(n, i * 380));
  for (const w of W) {
    await w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
    await js(w, `localStorage.setItem('bando.server', JSON.stringify(${JSON.stringify(SERVER)})); localStorage.setItem('bando.lutaAssets', JSON.stringify(${JSON.stringify(ASSETS)})); location.reload();`).catch(() => {});
  }
  await wait(3000);
  for (let i = 0; i < 3; i++) await js(W[i], `${type('[name=name]', names[i])} ${type('[name=username]', names[i].toLowerCase() + '_' + sfx)} ${type('[name=password]', 'senha-teste-1')} { const t = document.querySelector('[name=terms]'); if (t) t.checked = true; } document.querySelector('#auth-form').requestSubmit();`);
  await wait(4000);
  const [ana, beto, caio] = W;
  const g = await js(ana, `const g = (await window.__bandoNet.request('guild:create', { name: 'luta' })).guild; window.__bando.S.guilds.set(g.id, g); return g`);
  for (const w of [beto, caio]) await js(w, `const r = await window.__bandoNet.request('guild:join', { code: ${JSON.stringify(g.invite)} }); r.users.forEach((u) => window.__bando.S.users.set(u.id, u)); window.__bando.S.guilds.set(r.guild.id, r.guild); return 1`);
  await wait(800);
  const room = g.channels.find((c) => c.type === 'voice').id;
  for (const w of W) { await js(w, `window.__bando.engine.settings.noise = 'off'; await window.__bandoJoinVoice(${JSON.stringify(room)}); return 1`); await wait(1500); }
  for (const w of W) await js(w, `window.__bandoGo ? window.__bandoGo(${JSON.stringify(g.id)}, ${JSON.stringify(room)}) : document.querySelector('[data-v="${room}"]')?.click(); return 1`);
  await wait(1500);
  const shot = async (w, nome) => {
    if (!process.env.SHOTS) return;
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    const url = await js(w, `const c = document.querySelector('.luta-host canvas'); const v = window.__bando.game.golf; if (v?.treino?.tela) v.treino.tela.desenhar(v.treino.s); else if (v?.tela && (v.sess || v.esp)) v.tela.desenhar((v.sess || v.esp).s); return c ? c.toDataURL('image/png') : null`);
    fs.writeFileSync(path.join(process.env.SHOTS, nome + '.png'), (await w.webContents.capturePage()).toPNG());
    if (url) fs.writeFileSync(path.join(process.env.SHOTS, nome + '-canvas.png'), Buffer.from(url.split(',')[1], 'base64'));
  };
  const T = (w) => js(w, `const t = window.__bando.game.table; return t ? { phase: t.phase, game: t.game, seats: t.seats.map((s) => s.userId), queue: t.queue, etapa: t.luta?.etapa, luta: t.luta, result: t.result, matchId: t.matchId, host: !!document.querySelector('.tile[data-key="game"] .luta-host') } : null`);
  const poll = async (w, f, ms = 10000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await T(w); if (f(s)) return s; await wait(200); } return s; };
  const btn = (w, act) => js(w, `for (let k = 0; k < 30; k++) { const b = document.querySelector('.tile[data-key^="game"] [data-act="${act}"]'); if (b) { b.click(); return true; } await new Promise((r) => setTimeout(r, 100)); } return false`);
  const clicar = (w, sel) => js(w, `for (let k = 0; k < 30; k++) { const b = document.querySelector('.tile[data-key="game"] ${sel}'); if (b) { b.click(); return true; } await new Promise((r) => setTimeout(r, 100)); } return false`);
  const ids = await Promise.all(W.map((w) => js(w, 'return window.__bando.S.me.id')));

  // Ana opens the fight table through the control bar.
  await js(ana, `document.querySelector('.stage-controls [data-a="game"]').click(); return 1`);
  await wait(400);
  await js(ana, `document.querySelector('.modal [data-k="game"] [data-v="luta"]').click(); await new Promise((r) => setTimeout(r, 100)); document.querySelector('.modal [data-go]').click(); return 1`);
  let a = await poll(ana, (s) => s?.host);
  ok(a?.game === 'luta' && a.host, 'Ana abriu a mesa de luta pelo botão; a tela da luta aparece', JSON.stringify(a && { game: a.game, host: a.host }));
  // While waiting, Ana trains against the CPU in the same tile (local, nothing to the server).
  await shot(ana, 'luta-lobby');
  await btn(ana, 'gtreino');
  const treinou = await js(ana, `for (let k = 0; k < 60; k++) { const t = window.__bando.game.golf?.treino; if (t?.s && t.s[0] > 120) return t.s[0]; await new Promise((r) => setTimeout(r, 100)); } return 0`);
  ok(treinou > 120, 'Ana treina contra o computador enquanto a mesa espera', String(treinou));
  await shot(ana, 'luta-treino-mesa');
  // Esc pauses the training (the clock stops), the pause menu leaves it.
  ana.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  await wait(300);
  const q0 = await js(ana, 'return window.__bando.game.golf?.treino?.s?.[0] || 0');
  await wait(500);
  const q1 = await js(ana, 'return window.__bando.game.golf?.treino?.s?.[0] || 0');
  ok(q0 > 0 && q1 === q0 && await js(ana, `return !!document.querySelector('.tile[data-key="game"] [data-pausa-sair]')`), 'Esc pausa o treino: o relógio para e o menu de pausa aparece', `${q0} ${q1}`);
  await shot(ana, 'luta-pausa');
  await clicar(ana, '[data-pausa-sair]');
  await wait(300);
  ok(await js(ana, 'return !window.__bando.game.golf?.treino'), 'pausa > Sair do treino');
  // Settings: Ana remaps the punch to L and closes; it is kept on her PC.
  await btn(ana, 'gconfig');
  await wait(300);
  await shot(ana, 'luta-config');
  await clicar(ana, '[data-tecla="soco"]');
  ana.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'L' });
  await wait(200);
  const cfg = await js(ana, `return JSON.parse(localStorage.getItem('bando.lutaConfig') || 'null')`);
  ok(cfg?.teclas?.soco === 'KeyL', 'configurações: o soco foi pra tecla L e ficou salvo', JSON.stringify(cfg?.teclas));
  await clicar(ana, '[data-config-padrao]');
  await clicar(ana, '[data-config-fechar]');
  await btn(beto, 'gsit');
  await btn(caio, 'gsit');
  a = await poll(ana, (s) => s?.seats.length === 2 && s.queue.length === 1);
  ok(a.seats.length === 2 && a.queue[0] === ids[2], 'Beto sentou, Caio entrou na fila');
  await shot(caio, 'luta-mesa');
  // every frame the fighters' apps send the Hub from here to the result (the quota counts each one)
  for (const w of [ana, beto]) await js(w, `window.__envios = 0; if (!window.__contando) { window.__contando = true; const o = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { window.__envios++; return o.call(this, d); }; } return 1`);
  await btn(ana, 'gstart');
  a = await poll(ana, (s) => s?.etapa === 'boneco');
  ok(a.etapa === 'boneco', 'começou: tela de escolha de lutador');
  await wait(600);
  await shot(ana, 'luta-escolha');
  await clicar(ana, '[data-boneco="joao-gomes"]');
  await clicar(beto, '[data-boneco="chico-science"]');
  a = await poll(ana, (s) => s?.etapa === 'mapa');
  ok(a.etapa === 'mapa', 'os dois clicaram no lutador: votação de mapa');
  await wait(600);
  await shot(beto, 'luta-mapa');
  await clicar(ana, '[data-mapa="academia"]');
  await clicar(beto, '[data-mapa="academia"]');
  a = await poll(ana, (s) => s?.etapa === 'luta', 30000);
  ok(a.etapa === 'luta' && a.luta.mapa === 'academia' && a.luta.bonecos.join() === 'joao-gomes,chico-science', 'votaram no mesmo mapa, a arte carregou nos dois e a luta começou', JSON.stringify(a.luta && { mapa: a.luta.mapa, bonecos: a.luta.bonecos, etapa: a.etapa }));
  const mid = a.matchId;
  await wait(2500);
  await shot(caio, 'luta-espectador-inicio');
  // Ana walks in and throws heavy punches with the keyboard; Beto stands still.
  const key = (w, code, type) => w.webContents.sendInputEvent({ type, keyCode: code });
  let fim = null;
  const t0 = Date.now();
  let shotMeio = false;
  while (Date.now() - t0 < 120000) {
    const st = await js(ana, `const v = window.__bando.game.golf; const s = v?.sess?.s; if (!s) return null; return { dx: Math.abs(s[16 + 32] - s[16]) / 100, fase: s[1], hp1: s[16 + 32 + 5] }`);
    if (st && st.fase === 3) break;
    if (st && st.dx > 230) { key(ana, 'D', 'keyDown'); await wait(120); key(ana, 'D', 'keyUp'); }
    else { key(ana, 'U', 'keyDown'); await wait(60); key(ana, 'U', 'keyUp'); await wait(250); }
    if (!shotMeio && st && st.hp1 < 700) { shotMeio = true; await shot(ana, 'luta-ana'); await shot(caio, 'luta-espectador'); }
    fim = await T(ana);
    if (fim?.phase === 'open' && fim.result?.matchId === mid) break;
  }
  a = await poll(ana, (s) => s?.phase === 'open' && s.result?.matchId === mid, 30000);
  const envios = await Promise.all([ana, beto].map((w) => js(w, 'return window.__envios')));
  const canal = await Promise.all([ana, beto].map((w) => js(w, 'const c = window.__bando.game.golf?.canal; return c ? { ice: c.ice, epoch: c.epoch, aberto: c.aberto, pacote: c.maiorPacote } : null')));
  console.log('   canal:', JSON.stringify(canal), 'mensagens ao Hub:', JSON.stringify(envios));
  ok(envios[0] + envios[1] < 500, `da escolha ao resultado, os dois lutadores mandaram ${envios[0] + envios[1]} mensagens ao Hub (antes: ~30 por segundo cada)`);
  ok(a.result?.matchId === mid && a.result.winners[0] === ids[0] && a.result.ranked, `a luta acabou: Ana venceu pela re-simulação do servidor (${a.result?.how})`, JSON.stringify(a.result));
  // the spectator runs a little behind on purpose: give it a moment to reach the end
  await js(caio, `for (let k = 0; k < 40; k++) { const s = window.__bando.game.golf?.esp?.s; if (s && s[1] === 3) return 1; await new Promise((r) => setTimeout(r, 100)); } return 0`);
  const est = await Promise.all(W.map((w) => js(w, `const v = window.__bando.game.golf; const s = (v?.sess || v?.esp)?.s; return s ? { fase: s[1], vencedor: s[9], quadro: s[0], soma: Array.from(s).reduce((x, y) => (x * 31 + y) | 0, 7), dessinc: v.sess?.dessincronias ?? null, stats: v.sess?.stats ?? null, rtt: v.rtt ?? null, espUlt: v.esp?.ultimo ?? null, folga: v.esp?.folga ?? null, enviado: v.sess?.ultimoEnviado ?? null } : null`)));
  console.log('   estados:', JSON.stringify(est.map((e) => e && { fase: e.fase, vencedor: e.vencedor, quadro: e.quadro, dessinc: e.dessinc, rtt: e.rtt, espUlt: e.espUlt, folga: e.folga, enviado: e.enviado })));
  console.log('   rollback Ana:', JSON.stringify(est[0]?.stats));
  ok(est[0]?.fase === 3 && est[1]?.fase === 3 && est[0].soma === est[1].soma, 'Ana e Beto terminaram com o mesmo estado');
  ok(est[0].dessinc === 0 && est[1].dessinc === 0, 'nenhuma dessincronia pelos checksums');
  ok(est[2]?.vencedor === 0, `Caio (assistindo) viu a Ana vencer (quadro ${est[2]?.quadro})`);
  await shot(ana, 'luta-fim');
  // Ranking column.
  await js(ana, `document.querySelector('[data-rank]').click(); return 1`);
  await wait(800);
  await js(ana, `document.querySelector('.modal .rank-tabs [data-t="luta"]')?.click(); return 1`);
  await wait(300);
  const rows = await js(ana, `return [...document.querySelectorAll('.modal .rank-row')].map((r) => r.textContent)`);
  ok(rows.length === 2 && /Ana/.test(rows[0]) && /1 vitória/.test(rows[0]), 'ranking aba Luta: Ana em 1º', JSON.stringify(rows));
  await js(ana, `document.querySelector('.modal [data-x]')?.click(); return 1`);
  const prox = await poll(ana, (s) => s?.etapa === 'boneco' && s.matchId !== mid, 15000);
  ok(prox?.etapa === 'boneco' && prox.seats.includes(ids[0]) && prox.seats.includes(ids[2]), 'rei da mesa: Ana fica, Caio entra e a próxima luta começa sozinha');
  // The second fight in a row (15/10, "congela no começo"): Ana still held the last fight's session, which kept
  // ticking and acked the old fight over the new channel; the new sessions then believed the other side held
  // their tick 0 and never sent it, both stuck at tick 8.
  await wait(600);
  await clicar(ana, '[data-boneco="joao-gomes"]');
  await clicar(caio, '[data-boneco="chico-science"]');
  a = await poll(ana, (s) => s?.etapa === 'mapa');
  await wait(600);
  await clicar(ana, '[data-mapa="academia"]');
  await clicar(caio, '[data-mapa="academia"]');
  a = await poll(ana, (s) => s?.etapa === 'luta' && s.matchId === prox.matchId, 30000);
  ok(a?.etapa === 'luta', 'segunda luta seguida (Ana x Caio) começou');
  await wait(3500);
  const amostra = () => Promise.all([ana, caio].map((w) => js(w, `const v = window.__bando.game.golf, s = v?.sess; return s ? { mid: v.matchId, atual: s.atual, ultimoRemoto: s.ultimoRemoto, ackDeles: s.ackDeles } : null`)));
  const seg0 = await amostra();
  await wait(1000);
  const seg = await amostra();
  console.log('   segunda luta:', JSON.stringify(seg0), '->', JSON.stringify(seg));
  ok(seg.every((x, i) => x && x.mid === prox.matchId && x.atual - seg0[i].atual > 40 && x.ultimoRemoto > 30), 'segunda luta anda nos dois (nenhum preso no quadro 8 esperando o quadro 0 do outro)', JSON.stringify(seg));
}

app.whenReady().then(async () => {
  try { await main(); } catch (e) { console.log('FAIL exceção', e?.stack || e); fails++; }
  console.log(fails ? `\n${fails} falha(s)` : '\nTUDO OK');
  for (const w of BrowserWindow.getAllWindows()) try { w.destroy(); } catch {}
  stopServer();
  app.exit(fails ? 1 : 0);
});
