const { contextBridge, ipcRenderer } = require('electron');

// Live PC sound without Bando's own playback through the main process capture (app/native-audio.js).
// A MessagePort can't cross the context bridge: it reaches the page through window.postMessage
// (Electron's documented way), tagged with the request id; app/renderer/live-audio.js waits for it.
let nativeSeq = 0;
ipcRenderer.on('audio:native:port', (e, r) => {
  window.postMessage({ bandoNativeAudio: { id: r?.id, ok: !!r?.ok, error: r?.error || null } }, '*', r?.ok ? e.ports : []);
});
function requestNativeAudio(opts) {
  const id = `na-${Date.now()}-${++nativeSeq}`;
  // opts.pid: "Só do jogo" (only that process tree); checked again in the main process.
  ipcRenderer.send('audio:native:start', id, opts && Number.isInteger(opts.pid) ? { pid: opts.pid } : undefined);
  return id;
}
contextBridge.exposeInMainWorld('bando', {
  profile: (process.argv.find((a) => a.startsWith('--perfil=')) || '').split('=')[1] || '',
  screenSources: () => ipcRenderer.invoke('screen:sources'),
  screenAccess: () => ipcRenderer.invoke('screen:access'),
  screenSettings: () => ipcRenderer.invoke('screen:openSettings'),
  screenSystemPicker: (want) => ipcRenderer.invoke('screen:systemPicker', want),
  selectScreen: (sel) => ipcRenderer.invoke('screen:select', sel),
  metrics: () => ipcRenderer.invoke('app:metrics'),
  idle: () => ipcRenderer.invoke('app:idle'),
  readAsset: (name) => ipcRenderer.invoke('asset:read', name),
  micAccess: () => ipcRenderer.invoke('mic:access'),
  micSettings: () => ipcRenderer.invoke('mic:openSettings'),
  copy: (text) => ipcRenderer.invoke('clip:write', text),
  boost: (on) => ipcRenderer.send('perf:boost', !!on),
  hotkeys: {
    set: (cfg) => ipcRenderer.send('hotkeys:set', cfg),
    record: () => ipcRenderer.invoke('hotkeys:record'),
    cancel: () => ipcRenderer.invoke('hotkeys:cancel'),
    status: () => ipcRenderer.invoke('hotkeys:status'),
    permission: () => ipcRenderer.invoke('hotkeys:permission'),
    label: (b) => ipcRenderer.invoke('hotkeys:label', b),
    log: (s) => ipcRenderer.send('hotkeys:log', s),
    on: (fn) => ipcRenderer.on('hotkey', (_, ev) => fn(ev)),
  },
  audioExcludable: () => ipcRenderer.invoke('audio:excludable'),
  nativeAudio: {
    supported: () => ipcRenderer.invoke('audio:native:supported'),
    request: requestNativeAudio,
    pidOf: (sourceId) => ipcRenderer.invoke('audio:pidOf', String(sourceId || '')),
  },
  ytPlaylist: (listId) => ipcRenderer.invoke('yt:playlist', listId),
  soundFromLink: (url) => ipcRenderer.invoke('sound:fromLink', String(url ?? '')),
  soundClipLink: () => ipcRenderer.invoke('sound:clipLink'),
  activity: {
    scan: (opts) => ipcRenderer.invoke('activity:scan', opts),
    windows: () => ipcRenderer.invoke('activity:windows'),
    covers: () => ipcRenderer.invoke('activity:covers'),
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    macInstall: (server) => ipcRenderer.invoke('update:macInstall', String(server || '')),
    macFailed: () => ipcRenderer.invoke('update:macFailed'),
    on: (fn) => ipcRenderer.on('update:state', (_, s) => fn(s)),
  },
  overlay: (state) => ipcRenderer.send('overlay:state', state),
  overlayPreview: () => ipcRenderer.send('overlay:preview'),
  overlayArrange: () => ipcRenderer.send('overlay:arrange'),
  onOverlayPos: (fn) => ipcRenderer.on('overlay:pos', (_, p) => fn(p)),
  attention: (title, body, flash = true) => ipcRenderer.send('app:attention', { title, body, flash }),
  badge: (count) => ipcRenderer.send('app:badge', count),
  platform: process.platform,
  version: (process.argv.find((a) => a.startsWith('--versao=')) || '').split('=')[1] || '0.0.0',
});
