// Dev-only live benchmark, no server needed: an animated window (60 fps), screen capture → live
// pipe → local WebRTC loopback (H.264) → receiver stats. Compares the frame pipe, the old <video>
// pipe and the raw capture track.  Run: npx electron test/live-bench.js [seconds]
const { app, BrowserWindow, session, desktopCapturer } = require('electron');
const { quiet, quietShow, pickScreen } = require('./_quiet');
const path = require('path');

app.commandLine.appendSwitch('enable-features', ['MediaFoundationH264Encoding', 'MediaFoundationH264CbpEncoding', 'UseMediaFoundationVideoEncodeAcceleratorForH264',
  'RtcHardwareVideoEncoding', 'MediaFoundationVideoEncodeAccelerator', 'PlatformH264Encoder', 'AllowWgcScreenCapturer'].join(','));
app.commandLine.appendSwitch('disable-features', 'WebRtcScreenshareSwEncoding,CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

const seconds = +process.argv.find((a) => /^\d+$/.test(a)) || 10;
app.whenReady().then(async () => {
  session.defaultSession.setDisplayMediaRequestHandler(async (_, cb) => {
    const s = await desktopCapturer.getSources({ types: ['screen'] });
    cb({ video: pickScreen(s) });
  });
  // Moving content covering most of the primary screen, like a game.
  const anim = quietShow(new BrowserWindow(quiet({ x: 0, y: 0, width: 1600, height: 900, show: true, frame: false, alwaysOnTop: true, webPreferences: { backgroundThrottling: false } })));
  anim.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;overflow:hidden;background:#000"><canvas id=c width=1600 height=900></canvas><script>
    const x = c.getContext('2d'); let t = 0;
    (function f() { t++; for (let i = 0; i < 40; i++) { x.fillStyle = 'hsl(' + ((t * 3 + i * 9) % 360) + ',80%,50%)'; x.fillRect((i * 40 + t * 7) % 1600, 0, 40, 900); }
      x.fillStyle = '#fff'; x.font = 'bold 120px sans-serif'; x.fillText(t, 600, 480); requestAnimationFrame(f); })();
  </script></body>`));
  const w = quietShow(new BrowserWindow(quiet({ x: 1000, y: 600, width: 500, height: 300, show: true, webPreferences: { backgroundThrottling: false } })));
  await w.loadFile(path.join(__dirname, 'bench.html'));
  await new Promise((r) => setTimeout(r, 1500));
  const modes = (process.env.MODES || 'frame,video,raw').split(',');
  const res = await w.webContents.executeJavaScript(`window.bench(${JSON.stringify(modes)}, ${seconds})`);
  for (const r of res) console.log('BENCH', JSON.stringify(r));
  app.quit();
});
