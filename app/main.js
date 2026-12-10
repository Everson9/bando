// Electron main process. Kept deliberately small: one window, no extra helper windows,
// talks to the hosted Bando server (Cloudflare), see web/.
const { app, BrowserWindow, ipcMain, desktopCapturer, session, shell, Notification, clipboard, Tray, Menu, nativeImage, globalShortcut, systemPreferences, screen, powerMonitor } = require('electron');
const path = require('path');
const updateBridge = require('./update-bridge');

const profile = (process.argv.find((a) => a.startsWith('--perfil=')) || '').split('=')[1];
if (profile) app.setPath('userData', path.join(app.getPath('appData'), 'bando-perfil-' + profile));

// Chromium switches (GPU encode, background throttling off, ...): app/switches.js. Before app ready.
require('./switches').apply(app);

// One window only (unless running a test profile): opening the shortcut again just focuses it,
// instead of leaving a hidden second instance that blocks the installer.
const gotLock = !!profile || app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

let win = null;
let tray = null;
let quitting = false;
// Live PC sound without Bando's own playback + the getDisplayMedia handler: app/capture.js.
const { ownAudioExcludable, makeDisplayMediaHandler } = require('./capture');
ipcMain.handle('audio:excludable', () => ownAudioExcludable());
// Playing/listening detection for the profile (app/activity.js, plan perfil.md).
const activity = require('./activity');
ipcMain.handle('activity:scan', (_, opts) => activity.scan(opts || {}));
ipcMain.handle('activity:windows', () => activity.windows());
ipcMain.handle('activity:covers', () => activity.covers());
// Seconds since the last keyboard/mouse input on this PC (the call's "away from the PC" mute).
ipcMain.handle('app:idle', () => powerMonitor.getSystemIdleTime());
// Where Chromium can't exclude Bando (Windows 10), our own process-loopback capture does: app/native-audio.js.
const nativeAudio = require('./native-audio');
nativeAudio.registerNativeAudioIpc(ipcMain);
app.on('will-quit', () => nativeAudio.stopAllNativeAudio());
app.whenReady().then(() => nativeAudio.watchPowerResume(powerMonitor)); // sleep/wake: restart a live's capture
let pendingSource = null; // { id, audio, audioMode } chosen in our own picker before getDisplayMedia()

// Our own windows (main + overlay) must never be offered for sharing, whatever their title
// (the unread badge renames the main one to "(N) Bando").
function ownSourceIds() {
  return new Set(BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).map((w) => { try { return w.getMediaSourceId(); } catch { return null; } }).filter(Boolean));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1340,
    height: 840,
    minWidth: 940,
    minHeight: 560,
    backgroundColor: '#0E0F12',
    title: profile ? `Bando (perfil ${profile})` : 'Bando',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 10 } }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0E0F12', symbolColor: '#A3AAB6', height: 34 } }),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      additionalArguments: ['--versao=' + app.getVersion(), ...(profile ? ['--perfil=' + profile] : [])],
      backgroundThrottling: false, // keep voice/screen share smooth while minimized
    },
  });
  win.removeMenu();
  win.on('close', (e) => {
    if (quitting || process.platform !== 'win32') return;
    e.preventDefault();
    win.hide();
    if (!trayHintShown && Notification.isSupported()) {
      trayHintShown = true;
      new Notification({ title: 'O Bando continua aberto', body: 'Ele fica aqui na bandeja (perto do relógio). Clique direito no ícone → Sair pra fechar de vez.', silent: true }).show();
    }
  });
  // BANDO_QUIET=1 (tests only, see test/smoke-app.mjs): open on the 2nd monitor without taking
  // focus, so a test run never pulls the owner out of a game.
  // Safety net: ready-to-show can fail to fire (renderer stuck or crashed before the first paint, GPU
  // trouble). Without it Bando stayed alive and invisible, holding the single-instance lock.
  const showAnyway = setTimeout(() => { if (win && !win.isDestroyed() && !win.isVisible()) win.emit('ready-to-show'); }, 10000);
  win.once('ready-to-show', () => {
    clearTimeout(showAnyway);
    updateBridge.end(); // closes the "Atualizando o Bando…" card the previous version left
    if (!process.env.BANDO_QUIET) return win.show();
    const other = screen.getAllDisplays().find((d) => d.id !== screen.getPrimaryDisplay().id);
    if (other) win.setPosition(other.bounds.x + 40, other.bounds.y + 40);
    win.showInactive();
  });
  for (const ev of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) win.on(ev, () => overlay?.onMainFocus());
  win.on('closed', () => { win = null; overlay?.destroy(); }); // no stale call list left on screen
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Never navigate the window away from our own page: foreign content would get the preload API.
  // Compared decoded, so the space in the install path (%20) can't make the two sides differ.
  const homeUrl = decodeURI(require('url').pathToFileURL(path.join(__dirname, 'renderer', 'index.html')).href).toLowerCase();
  win.webContents.on('will-navigate', (e, url) => {
    let same = false;
    try { same = decodeURI(url.split('#')[0]).toLowerCase() === homeUrl; } catch {}
    if (same) return; // same document (hash change)
    e.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  win.webContents.on('before-input-event', (_, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && (input.control || input.meta) && input.key.toLowerCase() === 'r') win.webContents.reload();
  });
}

let trayHintShown = false;
function makeTray() {
  if (tray) return;
  const img = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Bando');
  const show = () => { if (!win) return; win.show(); if (win.isMinimized()) win.restore(); win.focus(); };
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Bando', click: show },
    { type: 'separator' },
    { label: 'Sair do Bando', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', show);
  tray.on('double-click', show);
}
app.on('before-quit', () => { quitting = true; }); // updater's quitAndInstall must really close

app.whenReady().then(async () => {
  if (!gotLock) return; // second copy: the first one was focused, nothing to open
  app.setAppUserModelId('com.bando.app');

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_, permission, cb) => cb(['media', 'notifications', 'clipboard-read', 'display-capture', 'fullscreen'].includes(permission)));
  ses.setPermissionCheckHandler(() => true);

  // getDisplayMedia() in the renderer lands here. The renderer already chose the source
  // in its own picker (thumbnails) and the PC-sound mode (app/renderer/live-audio.js), so we just
  // hand it over: app/capture.js.
  displayHandler = makeDisplayMediaHandler({
    desktopCapturer, ownSourceIds,
    takePending: () => { const s = pendingSource; pendingSource = null; return s; },
  });
  installDisplayHandler();
  if (process.platform === 'darwin' && app.isPackaged && !profile) resetStaleMacGrants();

  if (canAutoUpdate && !lastInstallFailed) await updateBeforeStart();
  createWindow();
  if (process.platform === 'win32') makeTray();
  setupUpdater();
});

ipcMain.handle('screen:sources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: true,
  });
  const own = ownSourceIds();
  return sources
    .filter((s) => !own.has(s.id) && !/^(\(\d+\)\s*)?Bando\b/.test(s.name))
    .map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.id.startsWith('screen') ? 'screen' : 'window',
      thumb: s.thumbnail.isEmpty() ? null : s.thumbnail.toDataURL(),
      icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null,
    }));
});

// macOS 15+: the system's own picker (ScreenCaptureKit) instead of ours. It needs no Screen Recording
// grant, so nobody has to find the switch in System Settings (10/12). With it on, Electron skips our
// handler and the macOS window asks what to share. Experimental in Electron: if a capture through it
// fails, the renderer turns it off (screen:systemPicker false) and our picker takes over again.
let displayHandler = null;
// Only in the installed app (or BANDO_SYSTEM_PICKER=1): the tests drive lives with no one to click the Mac's window.
let systemPicker = process.platform === 'darwin' && +String(process.getSystemVersion?.() || '0').split('.')[0] >= 15
  && (app.isPackaged || process.env.BANDO_SYSTEM_PICKER === '1');
function installDisplayHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(displayHandler, process.platform === 'darwin' ? { useSystemPicker: systemPicker } : undefined);
}
ipcMain.handle('screen:systemPicker', (_, want) => {
  if (want === false && systemPicker) { systemPicker = false; if (displayHandler) installDisplayHandler(); }
  return systemPicker;
});

// macOS keeps a privacy grant per code signature. Up to 0.2.56 the app was unsigned and every version
// is now ad-hoc signed with a new signature, so an old entry can sit in System Settings looking ON
// while it no longer matches: the capture fails and the user can't tell why. Once per version, a
// 'denied' mic / Screen Recording is reset for our bundle id only, so macOS asks again with its
// normal prompt (which has the button to the right switch). tccutil reset needs no admin for this.
function resetStaleMacGrants() {
  const fs = require('fs');
  const mark = path.join(app.getPath('userData'), 'tcc-reset-version');
  let last = '';
  try { last = fs.readFileSync(mark, 'utf8').trim(); } catch {}
  if (last === app.getVersion()) return;
  try { fs.writeFileSync(mark, app.getVersion()); } catch {}
  for (const [service, kind] of [['ScreenCapture', 'screen'], ['Microphone', 'microphone']]) {
    let st = '';
    try { st = systemPreferences.getMediaAccessStatus(kind); } catch {}
    if (st !== 'denied') continue;
    require('child_process').execFile('/usr/bin/tccutil', ['reset', service, 'com.bando.app'], (err) => {
      if (err) console.warn('tccutil reset', service, err.message);
    });
  }
}

// macOS Screen Recording: without the grant getSources comes back empty (or only the wallpaper) and
// the picker showed "Nada aqui." with no way out (09/12). The picker asks for the status to explain.
ipcMain.handle('screen:access', () => (process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : 'granted'));
ipcMain.handle('screen:openSettings', () => {
  if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
});

ipcMain.handle('screen:select', (_, sel) => { pendingSource = sel; });

// While live, ask Windows for a bit more CPU priority so the game doesn't starve capture/encode.
ipcMain.on('perf:boost', (_, on) => {
  const os = require('os');
  const level = on ? os.constants.priority.PRIORITY_ABOVE_NORMAL : os.constants.priority.PRIORITY_NORMAL;
  for (const m of app.getAppMetrics()) { try { os.setPriority(m.pid, level); } catch {} }
});
// Messages to the main window; on macOS it can be closed (destroyed) while the app keeps running.
const toMain = (ch, data) => { if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(ch, data); };
// Custom shortcuts (mute, deafen, push-to-talk, leave) that work with a game in front: app/hotkeys.js.
const hotkeys = require('./hotkeys').createHotkeys({
  ipcMain, globalShortcut, systemPreferences, platform: process.platform,
  send: (ev) => toMain('hotkey', ev),
  loadHook: () => require('uiohook-napi'),
  logFile: path.join(app.getPath('userData'), 'hotkeys.log'),
});
app.on('will-quit', () => hotkeys.stop());
// Call overlay over games (app/overlay.js); created after the app is ready (needs screen).
let overlay = null;
app.whenReady().then(() => { overlay = require('./overlay').createOverlay({ BrowserWindow, screen, ipcMain, getMain: () => win, onPos: (p) => toMain('overlay:pos', p) }); });
// navigator.clipboard is blocked in the sandboxed renderer; copy through the main process.
// Electron 44: clipboard.writeText returns a Promise.
ipcMain.handle('clip:write', async (_, text) => { await clipboard.writeText(String(text).slice(0, 10000)); return true; });

// WASM (+ the DeepFilterNet3 model) for the noise suppressors (fetch() can't read file:// URLs in the renderer).
const ASSETS = new Set(['rnnoise.wasm', 'rnnoise_simd.wasm']);
ipcMain.handle('asset:read', async (_, name) => {
  if (!ASSETS.has(name)) throw new Error('asset not allowed');
  const buf = await require('fs').promises.readFile(path.join(__dirname, 'renderer', 'vendor', 'noise', name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});

// Soundboard sound from a link (Myinstants page or a direct audio link): app/sound-link.js.
// Node's http/https (pinnedFetch), not net.fetch: each redirect hop comes back to be checked by hand,
// and the socket only connects to an address already checked (same path test/sound-link-real.js runs).
const soundLink = require('./sound-link');
const soundLookup = (host, opts) => require('dns').promises.lookup(host, opts);
const soundFetch = soundLink.pinnedFetch(soundLookup);
ipcMain.handle('sound:fromLink', (_, url) => soundLink.fetchSoundFromLink(String(url ?? '').slice(0, 1000), { fetchImpl: soundFetch, lookup: soundLookup }));
// Electron 44: clipboard.readText returns a Promise (awaiting also covers the older sync form).
ipcMain.handle('sound:clipLink', async () => soundLink.linkFromClipboard(await clipboard.readText()));

// macOS mic permission, asked once before any getUserMedia. On a Mac every getUserMedia while access
// is pending/denied shows the system prompt again; with the renderer reopening the mic when its track
// ends, that became ~200 prompts on joining a call (09/12). 'not-determined' asks once (one shared
// promise for concurrent callers); 'denied'/'restricted' answers false without prompting.
let micAsk = null;
ipcMain.handle('mic:access', async () => {
  if (process.platform !== 'darwin') return true;
  const st = systemPreferences.getMediaAccessStatus('microphone');
  if (st === 'granted') return true;
  if (st === 'denied' || st === 'restricted') return false;
  if (st !== 'not-determined') return true; // 'unknown': let getUserMedia decide
  micAsk ||= systemPreferences.askForMediaAccess('microphone').catch(() => false).finally(() => { micAsk = null; });
  return micAsk;
});
ipcMain.handle('mic:openSettings', () => {
  if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
  else if (process.platform === 'win32') shell.openExternal('ms-settings:privacy-microphone');
});

// YouTube answers Cloudflare's servers with a bot wall for playlists; asked from the user's own
// connection it doesn't. The radio reads the list here and hands it to the server.
ipcMain.handle('yt:playlist', async (_, listId) => {
  if (!/^[\w-]{10,60}$/.test(String(listId))) return null;
  const r = await require('electron').net.fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'pt', gl: 'BR' } }, browseId: 'VL' + listId }),
  }).catch(() => null);
  if (!r?.ok) return null;
  const data = await r.json().catch(() => null);
  if (!data?.contents) return null;
  const tracks = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object' || tracks.length >= 100) return;
    if (o.playlistVideoRenderer?.videoId) { const v = o.playlistVideoRenderer; tracks.push({ id: v.videoId, title: v.title?.runs?.[0]?.text || '', author: v.shortBylineText?.runs?.[0]?.text || '' }); return; }
    if (o.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const md = o.lockupViewModel.metadata?.lockupMetadataViewModel;
      tracks.push({ id: o.lockupViewModel.contentId, title: md?.title?.content || '', author: md?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '' });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(data.contents);
  return { name: data.metadata?.playlistMetadataRenderer?.title || 'Playlist', tracks: tracks.filter((t) => /^[\w-]{11}$/.test(t.id)) };
});

ipcMain.handle('app:metrics', () => {
  const metrics = app.getAppMetrics();
  let ram = 0, cpu = 0;
  for (const m of metrics) {
    ram += m.memory.workingSetSize; // KB
    cpu += m.cpu.percentCPUUsage;
  }
  return { ramMB: Math.round(ram / 1024), cpu: Math.round(cpu * 10) / 10, processes: metrics.length, ...systemLoad() };
});
// The whole PC's processor (all programs, the game included), for call reports: busy share since the
// previous reading (the first one compares against the app's start). One os.cpus() read, no polling.
const os = require('os');
let cpuPrev = os.cpus();
function systemLoad() {
  const now = os.cpus();
  let busy = 0, total = 0;
  now.forEach((c, i) => {
    const p = cpuPrev[i]?.times || { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
    const t = c.times;
    const all = (t.user - p.user) + (t.nice - p.nice) + (t.sys - p.sys) + (t.idle - p.idle) + (t.irq - p.irq);
    busy += all - (t.idle - p.idle); total += all;
  });
  cpuPrev = now;
  return { sysCpu: total > 0 ? Math.round((busy * 1000) / total) / 10 : null, cores: now.length, cpuModel: (now[0]?.model || '').replace(/\s+/g, ' ').trim().slice(0, 60), memFreeMB: Math.round(os.freemem() / 1048576), memMB: Math.round(os.totalmem() / 1048576) };
}

ipcMain.on('app:attention', (_, { title, body, flash = true } = {}) => {
  if (!win || win.isFocused()) return;
  if (flash) win.flashFrame(true);
  if (Notification.isSupported() && title) {
    const n = new Notification({ title, body: String(body || '').slice(0, 140), silent: false });
    n.on('click', () => { win.show(); win.focus(); });
    n.show();
  }
});

ipcMain.on('app:badge', (_, count) => {
  if (win) win.setTitle(count ? `(${count}) Bando` : 'Bando');
});

// ---------- auto-update ----------
// Windows: downloads in the background (only the changed blocks when possible, via .blockmap)
// and installs on "Atualizar agora" or on next quit. macOS can't self-update unsigned apps,
// so there the renderer shows a download link instead.
// Test profiles (--perfil=N) never self-update: the installer would replace and restart the real install.
const canAutoUpdate = app.isPackaged && process.platform === 'win32' && !profile;
// Install attempts are written down before quitAndInstall. If this launch is still the version that
// started one, the installer never replaced it (Smart App Control / antivirus blocked Bando-Setup.exe,
// or it failed): the update-on-launch would quit the app again on every launch and Bando would never
// open. So the launch update is skipped for a day and the app opens; the button stays for a manual try.
const ATTEMPT = path.join(app.getPath('userData'), 'update-attempt.json');
let lastInstallFailed = false;
if (canAutoUpdate) {
  try {
    const a = JSON.parse(require('fs').readFileSync(ATTEMPT, 'utf8'));
    if (a.from !== app.getVersion()) require('fs').unlinkSync(ATTEMPT); // the update took
    else lastInstallFailed = Date.now() - a.at < 24 * 3600 * 1000;
  } catch {}
}
function markInstall(target) {
  try { require('fs').writeFileSync(ATTEMPT, JSON.stringify({ from: app.getVersion(), target, at: Date.now() })); } catch {}
}
let updater = null;
let updateState = { status: canAutoUpdate ? 'idle' : 'manual', lastInstallFailed };
function sendUpdate(patch) {
  updateState = { ...updateState, ...patch };
  win?.webContents.send('update:state', updateState);
}
function setupUpdater() {
  if (!canAutoUpdate) return;
  ({ autoUpdater: updater } = require('electron-updater'));
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => sendUpdate({ status: 'checking' }));
  updater.on('update-available', (i) => sendUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  updater.on('update-not-available', () => sendUpdate({ status: 'latest' }));
  updater.on('download-progress', (p) => sendUpdate({ status: 'downloading', percent: Math.round(p.percent), mb: Math.round(p.transferred / 1048576) }));
  updater.on('update-downloaded', (i) => sendUpdate({ status: 'ready', version: i.version }));
  updater.on('error', (e) => sendUpdate({ status: 'error', error: String(e?.message || e).slice(0, 160) }));
  const check = () => updater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 20 * 60 * 1000);
}
// On launch (after a reboot, next day…): if a new version is out, show a small "Atualizando…"
// window, download it (only the changed blocks), install silently and reopen already updated.
// No answer within 6 s, no update, or an error → open the app normally.
const SPLASH = `<html><body style="margin:0;background:#0E0F12;color:#EEF0F3;font:600 16px 'Segoe UI',sans-serif;display:grid;place-items:center;height:100vh;-webkit-app-region:drag">
  <div style="text-align:center"><div style="color:#C8F25A;font-weight:800;letter-spacing:.2em;margin-bottom:10px">BANDO</div>
  <div id="t">Procurando atualização…</div>
  <div style="margin:12px auto 0;width:220px;height:4px;background:#1C1F26;border-radius:2px;overflow:hidden"><i id="b" style="display:block;height:100%;width:0;background:#C8F25A"></i></div></div></body></html>`;
function updateBeforeStart() {
  return new Promise((resolve) => {
    const { autoUpdater } = require('electron-updater');
    let splash = null, done = false, slow = null;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(fast); clearTimeout(slow);
      autoUpdater.removeAllListeners();
      splash?.destroy();
      resolve();
    };
    const show = (text, pct) => {
      if (!splash) {
        splash = new BrowserWindow({ width: 340, height: 150, frame: false, resizable: false, backgroundColor: '#0E0F12', icon: path.join(__dirname, 'renderer', 'icon.png') });
        splash.loadURL('data:text/html,' + encodeURIComponent(SPLASH));
      }
      splash.webContents.executeJavaScript(`document.getElementById('t').textContent = ${JSON.stringify(text)}; ${pct != null ? `document.getElementById('b').style.width = '${pct}%';` : ''}`).catch(() => {});
    };
    autoUpdater.autoDownload = true;
    autoUpdater.on('update-not-available', finish);
    autoUpdater.on('error', finish);
    autoUpdater.on('update-available', (i) => { clearTimeout(fast); show(`Atualizando pra versão ${i.version}…`, 0); slow = setTimeout(finish, 180000); });
    autoUpdater.on('download-progress', (p) => show(`Atualizando… ${Math.round(p.percent)}%`, Math.round(p.percent)));
    autoUpdater.on('update-downloaded', (i) => { show('Pronto! Abrindo…', 100); setTimeout(() => { markInstall(i.version); updateBridge.start(); autoUpdater.quitAndInstall(true, true); }, 400); });
    const fast = setTimeout(finish, 6000);
    autoUpdater.checkForUpdates().catch(finish);
  });
}

ipcMain.handle('update:state', () => updateState);
ipcMain.handle('update:check', async () => {
  if (!updater) return updateState;
  try { await updater.checkForUpdates(); } catch (e) { sendUpdate({ status: 'error', error: String(e?.message || e).slice(0, 160) }); }
  return updateState;
});
// Once: a second click used to reset electron-updater's own "already called" flag, and on quit its
// install-on-quit started a second installer without --force-run (the app didn't reopen).
let installing = false;
ipcMain.handle('update:install', () => {
  if (installing || updateState.status !== 'ready') return;
  installing = true;
  markInstall(updateState.version);
  updateBridge.start();
  updater.quitAndInstall(true, true);
});

// ---------- macOS self-update (unsigned app) ----------
// Squirrel.Mac needs a Developer ID signature, so it can't update Bando. Instead (09/12: Mac users
// "updated" by downloading the dmg in the browser and kept running the old app): download the zip
// the CI builds next to the dmg, check size + sha256, unpack it with ditto, and hand the swap to a
// detached shell script that waits for this process to exit, replaces the .app, clears quarantine
// and opens the new one. A file downloaded by the app itself gets no quarantine flag anyway.
let macInstalling = false;
const UPDATE_SERVER = 'https://bando.ej061222.workers.dev';
// Written by the swap script when even the admin swap failed (macOS App Management can block it):
// the next update offer on this version goes straight to the dmg link instead of looping.
const MAC_FAIL = path.join(app.getPath('userData'), 'mac-update-failed');
let macSwapFailed = false;
if (process.platform === 'darwin') {
  try {
    const failed = require('fs').statSync(MAC_FAIL);
    const a = JSON.parse(require('fs').readFileSync(ATTEMPT, 'utf8'));
    macSwapFailed = a.from === app.getVersion() && failed.mtimeMs >= a.at;
    if (!macSwapFailed) require('fs').unlinkSync(MAC_FAIL);
  } catch {}
}
ipcMain.handle('update:macFailed', () => macSwapFailed);
ipcMain.handle('update:macInstall', async (_, server) => {
  if (process.platform !== 'darwin' || !app.isPackaged || profile) return { ok: false, error: 'Só no app instalado do Mac' };
  if (macInstalling) return { ok: false, error: 'Já está atualizando', manual: true };
  if (macSwapFailed) return { ok: false, error: 'O macOS não deixou trocar o app sozinho: baixa e arrasta pra Aplicativos' };
  const fs = require('fs'), fsp = fs.promises, crypto = require('crypto');
  const { execFile, spawn } = require('child_process');
  const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, (e) => (e ? rej(e) : res())));
  // The update always comes from the official server, never from whatever server the renderer is
  // logged in to (a friend's server, or a compromised page, would otherwise install any app it wants:
  // the zip and its sha256 come from the same place). Only a local test server (http://localhost) is
  // accepted besides it: test/mac-update.mjs.
  let base = new URL(UPDATE_SERVER);
  try {
    const u = new URL(String(server || ''));
    if (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) base = u;
  } catch {}
  // /Applications/Bando.app from .../Bando.app/Contents/MacOS/Bando
  const bundle = path.resolve(app.getPath('exe'), '../../..');
  if (!bundle.endsWith('.app') || /\/AppTranslocation\/|^\/Volumes\//.test(bundle)) {
    return { ok: false, error: 'Arrasta o Bando pra pasta Aplicativos e abre de lá, depois atualiza', manual: true };
  }
  macInstalling = true;
  const progress = (percent) => win?.webContents.send('update:state', { ...updateState, status: 'downloading', percent });
  // 30 s with no new bytes = give up (a stalled stream used to keep "Já está atualizando" until restart).
  const ctl = new AbortController();
  let idle = setTimeout(() => ctl.abort(), 30000);
  const alive = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort(), 30000); };
  let dir = null, out = null;
  try {
    const net = require('electron').net;
    const info = await (await net.fetch(new URL('/download/info', base).href, { cache: 'no-store' })).json();
    const z = info?.mac?.zip;
    if (!z?.sha256 || !z.size) throw new Error('Essa versão ainda não tem atualização automática pro Mac');
    dir = await fsp.mkdtemp(path.join(app.getPath('temp'), 'bando-update-'));
    const zip = path.join(dir, 'Bando-Mac.zip');
    const r = await net.fetch(new URL('/download/mac-zip', base).href, { cache: 'no-store', signal: ctl.signal });
    if (!r.ok || !r.body) throw new Error('Download falhou (' + r.status + ')');
    const hash = crypto.createHash('sha256');
    out = fs.createWriteStream(zip);
    let got = 0, lastPct = -1;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      got += value.byteLength;
      if (got > z.size) throw new Error('Download maior que o esperado');
      hash.update(value);
      if (!out.write(value)) await new Promise((res) => out.once('drain', res));
      const pct = Math.floor((got * 100) / z.size);
      if (pct !== lastPct) { lastPct = pct; progress(pct); }
    }
    await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
    if (got !== z.size || hash.digest('hex') !== z.sha256) throw new Error('Arquivo baixado não confere, tenta de novo');
    const unpacked = path.join(dir, 'new');
    await run('/usr/bin/ditto', ['-x', '-k', zip, unpacked]);
    const newApp = path.join(unpacked, 'Bando.app');
    await fsp.access(path.join(newApp, 'Contents', 'MacOS'));
    clearTimeout(idle);
    // The bundle must BE the advertised version and newer than this one: a stale zip published under
    // a new label (or an old one replayed) would otherwise "update" into a loop or a downgrade.
    const bundleVersion = await new Promise((res) => execFile('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(newApp, 'Contents', 'Info.plist')], (e, so) => res(e ? '' : String(so).trim())));
    const newer = (a, b) => { const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); return false; };
    if (bundleVersion !== String(info.mac.version) || !newer(bundleVersion, app.getVersion())) throw new Error(`Pacote de atualização errado (${bundleVersion || '?'}), tenta mais tarde`);
    const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
    const script = path.join(dir, 'swap.sh');
    // Waits for this pid to exit (max ~60 s), swaps the bundle, falls back to an admin prompt when
    // the Applications folder isn't writable, and always reopens whatever is in place.
    await fsp.writeFile(script, `#!/bin/sh
PID=${process.pid}; APP=${q(bundle)}; NEW=${q(newApp)}; DIR=${q(dir)}; FAIL=${q(MAC_FAIL)}
i=0; while kill -0 "$PID" 2>/dev/null && [ $i -lt 120 ]; do sleep 0.5; i=$((i+1)); done
# The old bundle is only removed after the new one is fully in place; any failure puts it back.
swap() {
  rm -rf "$APP.old" || return 1
  mv "$APP" "$APP.old" || return 1
  if /usr/bin/ditto "$NEW" "$APP"; then rm -rf "$APP.old"; return 0; fi
  rm -rf "$APP"; mv "$APP.old" "$APP"; return 1
}
if ! swap; then
  # Applications not writable by this user: the same steps as admin (paths passed as arguments).
  /usr/bin/osascript -e 'on run argv
    set a to quoted form of item 1 of argv
    set n to quoted form of item 2 of argv
    do shell script "rm -rf " & a & ".old && mv " & a & " " & a & ".old && if /usr/bin/ditto " & n & " " & a & "; then rm -rf " & a & ".old; else rm -rf " & a & "; mv " & a & ".old " & a & "; exit 1; fi" with administrator privileges
  end run' "$APP" "$NEW" || touch "$FAIL"
fi
/usr/bin/xattr -cr "$APP" 2>/dev/null
/usr/bin/open "$APP"
rm -rf "$DIR"
`, { mode: 0o755 });
    markInstall(info.mac.version);
    progress(100);
    spawn('/bin/sh', [script], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.exit(0), 300);
    return { ok: true };
  } catch (e) {
    clearTimeout(idle);
    try { out?.destroy(); } catch {}
    if (dir) fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    macInstalling = false;
    sendUpdate({ status: 'manual' });
    return { ok: false, error: String(e?.message || e).slice(0, 160) };
  }
});

app.on('browser-window-focus', () => win?.flashFrame(false));
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
// The overlay is a window too, so check the main one itself (on macOS closing destroys it).
app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else win.show(); });
