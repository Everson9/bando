const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bando', {
  profile: (process.argv.find((a) => a.startsWith('--perfil=')) || '').split('=')[1] || '',
  screenSources: () => ipcRenderer.invoke('screen:sources'),
  selectScreen: (sel) => ipcRenderer.invoke('screen:select', sel),
  metrics: () => ipcRenderer.invoke('app:metrics'),
  readAsset: (name) => ipcRenderer.invoke('asset:read', name),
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
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    on: (fn) => ipcRenderer.on('update:state', (_, s) => fn(s)),
  },
  overlay: (state) => ipcRenderer.send('overlay:state', state),
  attention: (title, body, flash = true) => ipcRenderer.send('app:attention', { title, body, flash }),
  badge: (count) => ipcRenderer.send('app:badge', count),
  platform: process.platform,
  version: (process.argv.find((a) => a.startsWith('--versao=')) || '').split('=')[1] || '0.0.0',
});
