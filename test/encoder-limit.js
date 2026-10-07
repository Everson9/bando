// How many hardware H.264 encodes this PC's GPU runs at once (each friend watching a live, and each
// friend seeing the camera, is one more encode). N local WebRTC loopbacks send the same animated
// canvas; we read which encoder each one got and the fps it reaches. No server needed.
// Run: npx electron test/encoder-limit.js
const { app, BrowserWindow } = require('electron');
const { quiet, quietShow, pickScreen } = require('./_quiet');

app.commandLine.appendSwitch('enable-features', ['MediaFoundationH264Encoding', 'MediaFoundationH264CbpEncoding', 'UseMediaFoundationVideoEncodeAcceleratorForH264',
  'RtcHardwareVideoEncoding', 'MediaFoundationVideoEncodeAccelerator', 'PlatformH264Encoder'].join(','));
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const PAGE = `<body style="margin:0;background:#000"><canvas id=c width=1280 height=720></canvas><script>
const x = c.getContext('2d'); let t = 0;
(function f() { t++; for (let i = 0; i < 32; i++) { x.fillStyle = 'hsl(' + ((t * 3 + i * 11) % 360) + ',80%,50%)'; x.fillRect((i * 40 + t * 7) % 1280, 0, 40, 720); }
  x.fillStyle = '#fff'; x.font = 'bold 100px sans-serif'; x.fillText(t, 500, 400); requestAnimationFrame(f); })();
const track = c.captureStream(60).getVideoTracks()[0];
async function run(n, width, height, fps, bitrate, codec) {
  const pairs = [];
  for (let i = 0; i < n; i++) {
    const a = new RTCPeerConnection(), b = new RTCPeerConnection();
    a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
    b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
    const tr = a.addTransceiver(track.clone(), { direction: 'sendonly' });
    const caps = RTCRtpSender.getCapabilities('video').codecs.filter((c) => c.mimeType === 'video/' + codec);
    tr.setCodecPreferences(caps);
    const p = tr.sender.getParameters(); p.encodings[0].maxBitrate = bitrate; p.encodings[0].maxFramerate = fps; p.degradationPreference = 'maintain-framerate';
    b.addTransceiver('video', { direction: 'recvonly' });
    await a.setLocalDescription(); await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(); await a.setRemoteDescription(b.localDescription);
    await tr.sender.setParameters(p).catch(() => {});
    pairs.push({ a, b, sender: tr.sender });
  }
  await new Promise((r) => setTimeout(r, 4000));
  const before = await Promise.all(pairs.map(async (q) => { let f = 0; (await q.sender.getStats()).forEach((s) => { if (s.type === 'outbound-rtp') f = s.framesEncoded; }); return f; }));
  await new Promise((r) => setTimeout(r, 5000));
  const out = await Promise.all(pairs.map(async (q, i) => { let f = 0, impl = '', w = 0; (await q.sender.getStats()).forEach((s) => { if (s.type === 'outbound-rtp') { f = s.framesEncoded; impl = s.encoderImplementation || ''; w = s.frameWidth; } }); return { fps: Math.round((f - before[i]) / 5), hw: /MediaFoundation|Accelerator/.test(impl), impl: impl.slice(0, 40), w }; }));
  pairs.forEach((q) => { q.a.close(); q.b.close(); });
  return out;
}
window.run = run;
</script></body>`;

app.whenReady().then(async () => {
  const w = quietShow(new BrowserWindow(quiet({ width: 1300, height: 760, show: true, webPreferences: { backgroundThrottling: false } })));
  await w.loadURL('data:text/html,' + encodeURIComponent(PAGE));
  await new Promise((r) => setTimeout(r, 1000));
  const cases = (process.env.CASES || '1,2,3,4,6,8').split(',').map(Number);
  for (const n of cases) {
    const r = await w.webContents.executeJavaScript(`run(${n}, 1280, 720, 60, 5000000, 'H264')`);
    const hw = r.filter((x) => x.hw).length;
    console.log(`720p60 H.264 x${n}: ${hw} na placa de vídeo, ${n - hw} no processador · fps: ${r.map((x) => x.fps).join(' ')} · ${[...new Set(r.map((x) => x.impl))].join(' | ')}`);
  }
  app.quit();
});
