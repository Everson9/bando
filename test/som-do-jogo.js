// PLAYS TONES through Windows (quiet): run only when the owner says he is away (13/10).
// "Só do jogo" on the live (plan .specs/planos/qualidade-1-3.md), in the real Electron main process on
// Windows: two PowerShell processes play quiet tones (-50 dBFS, barely audible) through Windows: the
// "game" 440 Hz, another program 880 Hz.
//   include (only the game's process tree): 440 Hz in, 880 Hz out;
//   exclude (today's whole PC minus Bando): both in;
//   the owner of a shared window is found from its desktopCapturer id (a Bando test window -> Bando's
//   own process, which the product refuses).
// Run: env -u ELECTRON_RUN_AS_NODE npx electron test/som-do-jogo.js
const { app, BrowserWindow, desktopCapturer } = require('electron');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const na = require('../app/native-audio');
const { quiet, quietShow } = require('./_quiet');

let fails = 0;
const ok = (c, label, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!c) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];

// 16-bit mono 48 kHz WAV of a sine.
function wav(file, hz, secs, amp) {
  const n = 48000 * secs, data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / 48000) * amp * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(96000, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
const play = (file) => {
  const p = spawn('powershell', ['-NoProfile', '-Command', `$p = New-Object Media.SoundPlayer '${file}'; $p.PlayLooping(); Start-Sleep 25`], { windowsHide: true, stdio: 'ignore' });
  kids.push(p);
  return p;
};
// Power of one frequency in 16-bit stereo PCM chunks (Goertzel on the left channel).
function power(chunks, hz) {
  const buf = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer || c, c.byteOffset || 0, c.byteLength || c.length)));
  const n = Math.floor(buf.length / 4), k = 2 * Math.cos((2 * Math.PI * hz) / 48000);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) { const x = buf.readInt16LE(i * 4) / 32768; const s = x + k * s1 - s2; s2 = s1; s1 = s; }
  return n ? (s1 * s1 + s2 * s2 - k * s1 * s2) / n : 0;
}
async function capture(opts, ms = 2500) {
  const chunks = [];
  const { port, stop } = na.startNativeAudio(opts);
  port.on('message', (e) => { if (e.data instanceof Uint8Array || Buffer.isBuffer(e.data)) chunks.push(e.data); });
  port.start();
  await wait(ms);
  stop();
  return chunks;
}
const db = (p) => (p > 0 ? (10 * Math.log10(p)).toFixed(1) : '-inf');

app.whenReady().then(async () => {
  try {
    if (process.platform !== 'win32' || !na.nativeAudioSupported()) { console.log('SKIP: só Windows 10 2004+'); return; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'som-jogo-'));
    const a = path.join(dir, 'jogo440.wav'), b = path.join(dir, 'outro880.wav');
    wav(a, 440, 3, 0.003); wav(b, 880, 3, 0.003);
    const game = play(a), other = play(b);
    await wait(2500); // both playing
    const inc = await capture({ pid: game.pid, include: true });
    const p440 = power(inc, 440), p880 = power(inc, 880);
    ok(inc.length > 20 && p440 > p880 * 100, 'só do jogo: o tom do jogo entra e o do outro programa fica de fora', `440 ${db(p440)} dB, 880 ${db(p880)} dB, ${inc.length} pedaços`);
    const exc = await capture({});
    const e440 = power(exc, 440), e880 = power(exc, 880);
    ok(e440 > 0 && e880 > 0 && e880 > e440 / 100, 'PC inteiro (menos o Bando): os dois tons entram', `440 ${db(e440)} dB, 880 ${db(e880)} dB`);
    // The owner of a shared window.
    const win = quietShow(new BrowserWindow(quiet({ width: 320, height: 200, title: 'som-do-jogo-teste' })));
    await win.loadURL('data:text/html,<title>som-do-jogo-teste</title><body>teste</body>');
    await wait(800);
    const src = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.name === 'som-do-jogo-teste');
    ok(!!src && /^window:\d+:/.test(src.id), 'janela de teste aparece como fonte', src?.id || 'não achou');
    if (src) {
      const t0 = Date.now();
      const raw = await na.pidOfWindow(src.id, 'win32', { raw: true });
      ok(raw === process.pid, 'acha o processo dono da janela', `${raw} (main ${process.pid}) em ${Date.now() - t0} ms`);
      ok((await na.pidOfWindow(src.id)) === null, 'janela do próprio Bando é recusada (não manda a call de volta)');
    }
    ok((await na.pidOfWindow('screen:0:0')) === null, 'tela inteira não tem programa');
    ok(na.gamePid(game.pid) === game.pid && na.gamePid(process.pid) === null && na.gamePid(3) === null, 'PID validado');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    void other;
  } catch (e) { ok(false, 'exceção', e?.stack || String(e)); }
  // By PID only (never by process name).
  for (const k of kids) if (k.pid) spawnSync('taskkill', ['/PID', String(k.pid), '/T', '/F'], { stdio: 'ignore' });
  na.stopAllNativeAudio();
  console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO VERDE');
  setTimeout(() => app.exit(fails ? 1 : 0), 600);
});
