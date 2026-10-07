// Dev-only: print GPU video encode status + idle RAM of the real app window.
const { app, BrowserWindow } = require('electron');
const { quiet, quietShow, pickScreen } = require('./_quiet');
const path = require('path');
if (process.argv.includes('--blocklist-off')) app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.whenReady().then(async () => {
  const w = quietShow(new BrowserWindow(quiet({ width: 1280, height: 780, show: true, webPreferences: { preload: path.join(__dirname, '..', 'app', 'preload.js'), sandbox: true, contextIsolation: true, spellcheck: false } })));
  w.loadFile(path.join(__dirname, '..', 'app', 'renderer', 'index.html'));
  await new Promise((r) => setTimeout(r, 3000));
  const st = app.getGPUFeatureStatus();
  console.log('gpu status:', JSON.stringify(st));
  const info = await app.getGPUInfo('complete').catch(() => ({}));
  console.log('gpu devices:', JSON.stringify(info.gpuDevice?.map((d) => ({ v: d.vendorId, d: d.deviceId, active: d.active, name: d.deviceString, drv: d.driverVersion }))));
  console.log('vea profiles:', JSON.stringify((info.videoEncodeAcceleratorSupportedProfile || info.auxAttributes?.videoEncodeAcceleratorSupportedProfile || []).slice?.(0, 6) ?? 'n/a'));
  await new Promise((r) => setTimeout(r, 5000));
  const m = app.getAppMetrics();
  console.log(`idle RAM ${Math.round(m.reduce((a, x) => a + x.memory.workingSetSize, 0) / 1024)} MB | private ${Math.round(m.reduce((a, x) => a + (x.memory.privateBytes || 0), 0) / 1024)} MB |`, m.map((x) => x.type + ':' + Math.round(x.memory.workingSetSize / 1024)).join(' '));
  app.quit();
});
