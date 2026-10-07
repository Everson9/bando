// Arquivo apagado não fica público por um link colado como TEXTO (fix da rodada 3 em
// web/src/worker.js dropFiles: só m.attachments[].url e m.sticker.url contam como referência),
// e apagar a última mensagem-figurinha libera o arquivo da figurinha (dropMessageFiles passa
// m.sticker.url, dono = m.sticker.by).
// Node puro (Node 22+: WebSocket e fetch globais), wrangler dev próprio (porta 8802, ou SIM_PORT).
//   node test/sim-arquivo-link.js
const { spawn, spawnSync, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = +process.env.SIM_PORT || 8802, INSPECTOR = PORT + 500;
const SERVER = 'http://127.0.0.1:' + PORT;
const WIN = process.platform === 'win32';
const PERSIST = fs.mkdtempSync(path.join(os.tmpdir(), 'bando-sim-arquivo-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, srv = null;
const check = (label, ok, data) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${data !== undefined ? ' ' + JSON.stringify(data) : ''}`); };

async function startServer() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  srv = spawn(`npx wrangler dev --port ${PORT} --inspector-port ${INSPECTOR} --compatibility-date 2026-06-24 --persist-to "${PERSIST}"`, [],
    { cwd: path.join(__dirname, '..', 'web'), shell: true, stdio: 'ignore', env });
  for (let i = 0; i < 90; i++) { await wait(1000); try { if ((await fetch(SERVER + '/')).ok) return; } catch {} }
  throw new Error('server did not start');
}
function stopServer() {
  if (srv?.pid) { if (WIN) spawnSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' }); else try { process.kill(srv.pid, 'SIGKILL'); } catch {} }
  if (WIN) {
    try {
      const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'w[r]angler.*dev --port ${PORT}' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
      for (const p of execSync(`powershell -NoProfile -Command "${ps}"`).toString().split(/\s+/).filter(Boolean)) spawnSync('taskkill', ['/PID', p, '/T', '/F'], { stdio: 'ignore' });
    } catch {}
  } else try { execSync(`pkill -9 -f 'wrangler.*dev --port ${PORT}'`, { stdio: 'ignore' }); } catch {}
}

// Minimal net client, same framing as the app: {t, d, a} out, {t:'ack', d:{a, d}} back.
function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(SERVER.replace('http', 'ws') + '/ws');
    let seq = 0; const pending = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.t === 'ack' && pending.has(m.d.a)) { pending.get(m.d.a)(m.d.d); pending.delete(m.d.a); } };
    ws.onerror = reject;
    ws.onopen = () => resolve({
      ws,
      request: (t, d) => new Promise((res, rej) => { const a = ++seq; pending.set(a, res); ws.send(JSON.stringify({ t, d, a })); setTimeout(() => pending.has(a) && rej(new Error('timeout ' + t)), 15000); }),
    });
  });
}
async function upload(token, name, bytes) {
  const r = await fetch(SERVER + '/upload', { method: 'POST', headers: { 'x-token': token, 'x-filename': encodeURIComponent(name), 'content-type': 'image/png' }, body: bytes });
  return r.json();
}
const status = async (u) => (await fetch(SERVER + u)).status;
const bytes = (tag) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('sim-' + tag + '-' + Date.now())]);

const hardStop = setTimeout(() => { console.log('FAIL tempo esgotado'); stopServer(); try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {} process.exit(1); }, 120000);

(async () => {
  stopServer();
  await startServer();
  try {
    const c = await connect();
    const sfx = Date.now().toString(36).slice(-5);
    // auth: the app sends a 64-hex key derived on the PC (e2e.js authKey); the server only checks the format.
    const reg = await c.request('auth:register', { username: 'arq_' + sfx, name: 'Arq', auth: require('crypto').randomBytes(32).toString('hex'), terms: true, v: require('../package.json').version });
    check('cadastro', reg.ok && !!reg.token, reg.ok ? undefined : reg);
    const token = reg.token;
    const g = (await c.request('guild:create', { name: 'arquivos' })).guild;
    const ch = g.channels.find((x) => x.type === 'text').id;
    const send = (d) => c.request('msg:send', { channelId: ch, ...d });
    const del = (id) => c.request('msg:delete', { messageId: id });

    // ---- Caso 1: texto '/f/X' e '"/f/X"' não seguram o arquivo ----
    const X = await upload(token, 'x.png', bytes('x'));
    check('caso1 upload X', X.ok && /^\/f\/[\w.]+$/.test(X.url), X);
    const A = await send({ content: 'com anexo', attachments: [{ url: X.url, name: 'x.png', type: 'image/png', size: 10 }] });
    const B = await send({ content: X.url });
    // C: the link typed between literal quotes. Extra coverage only: in the stored JSON its quotes
    // are escaped (\"/f/X\"), so even the old regex below would not have matched it.
    const C = await send({ content: '"' + X.url + '"' });
    check('caso1 3 mensagens salvas', A.ok && B.ok && C.ok && A.message.attachments[0]?.url === X.url);
    check('caso1 X público antes de apagar A', (await status(X.url)) === 200);
    // Non-vacuous: the old reference scan (exact old regex over each stored message's JSON) finds
    // X in B's content, so the old rule would have kept X online.
    const hist = (await c.request('msg:history', { channelId: ch })).messages;
    const leftover = hist.filter((m) => m.id !== A.message.id);
    const oldRefs = (m) => [...JSON.stringify(m).matchAll(/"(\/f\/[\w.\-]+)"/g)].map((x) => x[1]);
    const oldRuleKeeps = leftover.some((m) => oldRefs(m).includes(X.url));
    const newRuleKeeps = leftover.some((m) => (m.attachments || []).some((a) => a.url === X.url) || m.sticker?.url === X.url);
    check('caso1 regra antiga (regex /"(\/f\/[\w.\-]+)"/g no JSON) teria segurado X (via B)', oldRuleKeeps === true && oldRefs(B.message).includes(X.url), { oldRuleKeeps });
    check('caso1 regra nova não acha referência estruturada', newRuleKeeps === false);
    const dA = await del(A.message.id);
    check('caso1 apaga A', dA.ok, dA);
    check('caso1 X some (404) mesmo com B/C citando o link', (await status(X.url)) === 404, await status(X.url));
    check('caso1 B e C continuam lá', (await c.request('msg:get', { messageId: B.message.id })).ok && (await c.request('msg:get', { messageId: C.message.id })).ok);

    // ---- Caso 2 (controle): dois anexos reais de Y ----
    const Y = await upload(token, 'y.png', bytes('y'));
    const Y1 = await send({ content: 'y1', attachments: [{ url: Y.url, name: 'y.png', type: 'image/png', size: 10 }] });
    const Y2 = await send({ content: 'y2', attachments: [{ url: Y.url, name: 'y.png', type: 'image/png', size: 10 }] });
    check('caso2 upload + 2 mensagens', Y.ok && Y1.ok && Y2.ok);
    await del(Y1.message.id);
    check('caso2 Y fica (200) com a outra mensagem ainda anexando', (await status(Y.url)) === 200, await status(Y.url));
    await del(Y2.message.id);
    check('caso2 Y some (404) quando a última referência vai', (await status(Y.url)) === 404, await status(Y.url));

    // ---- Caso 3: figurinha. O bando segura o arquivo; a última mensagem-figurinha, ao sair, solta ----
    const Z = await upload(token, 'z.png', bytes('z'));
    const st = await c.request('media:add', { guildId: g.id, kind: 'sticker', url: Z.url, name: 'zeca' });
    check('caso3 figurinha adicionada', Z.ok && st.ok, st);
    const Za = await send({ content: 'z anexo', attachments: [{ url: Z.url, name: 'z.png', type: 'image/png', size: 10 }] });
    await del(Za.message.id);
    check('caso3 Z fica (200): a figurinha do bando referencia', (await status(Z.url)) === 200, await status(Z.url));
    const Zs1 = await send({ sticker: st.item.id });
    const Zs2 = await send({ sticker: st.item.id });
    check('caso3 2 mensagens com figurinha (com o dono do arquivo)', Zs1.ok && Zs2.ok && Zs2.message.sticker?.url === Z.url && Zs2.message.sticker?.by === st.item.by, Zs2.message?.sticker);
    // Control: deleting a sticker message while the sticker is still in the bando keeps the file.
    await del(Zs1.message.id);
    check('caso3 controle: apagar mensagem-figurinha com a figurinha ainda no bando -> Z fica (200)', (await status(Z.url)) === 200, await status(Z.url));
    const Zt = await send({ content: Z.url }); // a text-only copy, must not matter
    const rm = await c.request('media:remove', { guildId: g.id, kind: 'sticker', id: st.item.id });
    check('caso3 figurinha removida do bando', rm.ok, rm);
    check('caso3 Z fica (200): mensagem antiga com m.sticker.url ainda mostra', (await status(Z.url)) === 200, await status(Z.url));
    // The fix: the last sticker message goes, only the text copy is left -> the file goes too, with
    // no extra attachment-delete to trigger the sweep (old code never dropped m.sticker.url: 200).
    const dZ = await del(Zs2.message.id);
    check('caso3 apaga a última mensagem-figurinha', dZ?.ok !== false, dZ);
    check('caso3 Z some (404) ao apagar a última mensagem-figurinha (só sobra link em texto)', (await status(Z.url)) === 404, await status(Z.url));
    check('caso3 mensagem só-texto continua lá', (await c.request('msg:get', { messageId: Zt.message.id })).ok);
    c.ws.close();
  } catch (e) { fails++; console.log('FAIL exceção', e.message); }
  stopServer();
  try { fs.rmSync(PERSIST, { recursive: true, force: true }); } catch {}
  clearTimeout(hardStop);
  console.log(fails ? `FALHOU ${fails}` : 'TUDO OK');
  process.exit(fails ? 1 : 0);
})();
