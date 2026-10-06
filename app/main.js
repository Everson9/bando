// Electron main process. Kept deliberately small: one window, no extra helper windows,
// talks to the hosted Bando server (Cloudflare), see web/.
const { app, BrowserWindow, ipcMain, desktopCapturer, session, shell, Notification, clipboard } = require('electron');
const path = require('path');

const profile = (process.argv.find((a) => a.startsWith('--perfil=')) || '').split('=')[1];
if (profile) app.setPath('userData', path.join(app.getPath('appData'), 'bando-perfil-' + profile));

// Performance: GPU video encode (Media Foundation) for camera/screen, no media-key/session services,
// and let screen share try the hardware encoder instead of Chromium's forced software path.
app.commandLine.appendSwitch('enable-features', [
  'WebRtcHideLocalIpsWithMdns', 'AllowWgcScreenCapturer', 'AllowWgcWindowCapturer',
  'MediaFoundationH264Encoding', 'MediaFoundationH264CbpEncoding', 'UseMediaFoundationVideoEncodeAcceleratorForH264',
  'RtcHardwareVideoEncoding', 'MediaFoundationVideoEncodeAccelerator', 'PlatformH264Encoder',
].join(','));
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,SpareRendererForSitePerProcess,WebRtcScreenshareSwEncoding,CalculateNativeWinOcclusion');
// A game covering the window must not throttle capture/encode of the live.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // radio player
app.commandLine.appendSwitch('force-fieldtrials', 'WebRTC-Video-MinVideoBitrate/Enabled,br:1000kbps/');

// One window only (unless running a test profile): opening the shortcut again just focuses it,
// instead of leaving a hidden second instance that blocks the installer.
const gotLock = !!profile || app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

let win = null;
let pendingSource = null; // { id, audio } chosen in our own picker before getDisplayMedia()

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
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (_, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    if (input.type === 'keyDown' && (input.control || input.meta) && input.key.toLowerCase() === 'r') win.webContents.reload();
  });
}

app.whenReady().then(async () => {
  if (!gotLock) return; // second copy: the first one was focused, nothing to open
  app.setAppUserModelId('com.bando.app');

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_, permission, cb) => cb(['media', 'notifications', 'clipboard-read', 'display-capture', 'fullscreen'].includes(permission)));
  ses.setPermissionCheckHandler(() => true);

  // getDisplayMedia() in the renderer lands here. The renderer already chose the source
  // in its own picker (thumbnails), so we just hand it over.
  ses.setDisplayMediaRequestHandler(async (_, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      const chosen = sources.find((s) => s.id === pendingSource?.id) || sources[0];
      const wantAudio = pendingSource?.audio && process.platform === 'win32';
      pendingSource = null;
      callback(wantAudio ? { video: chosen, audio: 'loopback' } : { video: chosen });
    } catch (e) {
      console.error(e);
      callback({});
    }
  });

  createWindow();
  setupUpdater();
});

ipcMain.handle('screen:sources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: true,
  });
  return sources
    .filter((s) => !/^Bando/.test(s.name))
    .map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.id.startsWith('screen') ? 'screen' : 'window',
      thumb: s.thumbnail.isEmpty() ? null : s.thumbnail.toDataURL(),
      icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null,
    }));
});

ipcMain.handle('screen:select', (_, sel) => { pendingSource = sel; });

// While live, ask Windows for a bit more CPU priority so the game doesn't starve capture/encode.
ipcMain.on('perf:boost', (_, on) => {
  const os = require('os');
  const level = on ? os.constants.priority.PRIORITY_ABOVE_NORMAL : os.constants.priority.PRIORITY_NORMAL;
  for (const m of app.getAppMetrics()) { try { os.setPriority(m.pid, level); } catch {} }
});
// navigator.clipboard is blocked in the sandboxed renderer; copy through the main process.
ipcMain.handle('clip:write', (_, text) => { clipboard.writeText(String(text).slice(0, 10000)); return true; });

// WASM for the noise suppressor (fetch() can't read file:// URLs in the renderer).
const ASSETS = new Set(['rnnoise.wasm', 'rnnoise_simd.wasm']);
ipcMain.handle('asset:read', async (_, name) => {
  if (!ASSETS.has(name)) throw new Error('asset not allowed');
  const buf = await require('fs').promises.readFile(path.join(__dirname, 'renderer', 'vendor', 'noise', name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});

ipcMain.handle('app:metrics', () => {
  const metrics = app.getAppMetrics();
  let ram = 0, cpu = 0;
  for (const m of metrics) {
    ram += m.memory.workingSetSize; // KB
    cpu += m.cpu.percentCPUUsage;
  }
  return { ramMB: Math.round(ram / 1024), cpu: Math.round(cpu * 10) / 10, processes: metrics.length };
});

ipcMain.on('app:attention', (_, { title, body } = {}) => {
  if (!win || win.isFocused()) return;
  win.flashFrame(true);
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
const canAutoUpdate = app.isPackaged && process.platform === 'win32';
let updater = null;
let updateState = { status: canAutoUpdate ? 'idle' : 'manual' };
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
ipcMain.handle('update:state', () => updateState);
ipcMain.handle('update:check', async () => {
  if (!updater) return updateState;
  try { await updater.checkForUpdates(); } catch (e) { sendUpdate({ status: 'error', error: String(e?.message || e).slice(0, 160) }); }
  return updateState;
});
ipcMain.handle('update:install', () => { if (updateState.status === 'ready') updater.quitAndInstall(true, true); });

app.on('browser-window-focus', () => win?.flashFrame(false));
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); else win?.show(); });
