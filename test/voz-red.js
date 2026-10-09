// RED on the mic over a direct link (.specs/planos/voz-rede-ruim.md): two local RTCPeerConnections
// in a hidden, muted Electron window, the same codec order and SDP munge the app uses. Checks the mic
// negotiates red/48000 with Opus inside, the live's PC sound stays plain Opus (also on a transceiver
// that carried the mic before), the munge keeps the red line intact, and packets really flow.
// Run: npx electron test/voz-red.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const rtc = pathToFileURL(path.join(__dirname, '..', 'app', 'renderer', 'rtc.js')).href;
const page = `<!doctype html><meta charset="utf-8"><script type="module">
globalThis.AudioWorkletNode ||= class {};
const { audioCodecOrder, mungeSdp } = await import(${JSON.stringify(rtc)});
const out = [];
const ok = (c, label, extra = '') => out.push({ c: !!c, label, extra });
try {
  const caps = RTCRtpReceiver.getCapabilities('audio').codecs;
  ok(caps.some((c) => c.mimeType.toLowerCase() === 'audio/red'), 'o Chromium do app tem audio/red');
  const order = (red) => audioCodecOrder(caps, red);
  ok(order(true)[0].mimeType.toLowerCase() === 'audio/red', 'mic: red primeiro');
  ok(order(false)[0].mimeType.toLowerCase() === 'audio/opus', 'live: opus primeiro');
  ok(audioCodecOrder(caps.filter((c) => c.mimeType.toLowerCase() !== 'audio/red'), true) === null, 'sem red: não mexe');

  const ctx = new AudioContext();
  const tone = () => { const o = ctx.createOscillator(), d = ctx.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; };
  const mic = tone(), live = tone();
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
  b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
  const tm = a.addTransceiver(mic.getAudioTracks()[0], { direction: 'sendonly', streams: [mic] });
  tm.setCodecPreferences(order(true));
  const tl = a.addTransceiver(live.getAudioTracks()[0], { direction: 'sendonly', streams: [live] });
  tl.setCodecPreferences(order(false));
  const nego = async () => {
    const o = await a.createOffer();
    await a.setLocalDescription({ type: 'offer', sdp: mungeSdp(o.sdp) });
    await b.setRemoteDescription(a.localDescription);
    const an = await b.createAnswer();
    await b.setLocalDescription({ type: 'answer', sdp: mungeSdp(an.sdp) });
    await a.setRemoteDescription(b.localDescription);
  };
  await nego();
  const sec = (sdp, mid) => sdp.split('\\r\\nm=').find((s) => s.includes('a=mid:' + mid + '\\r\\n')) || '';
  const first = (s) => { const pt = s.split('\\r\\n')[0].split(' ')[3]; return (new RegExp('a=rtpmap:' + pt + ' ([^/]+)/').exec(s) || [])[1]; };
  const ans = a.remoteDescription.sdp;
  ok(/^red$/i.test(first(sec(ans, tm.mid))), 'resposta: mic negociou red', first(sec(ans, tm.mid)));
  ok(/^opus$/i.test(first(sec(ans, tl.mid))), 'resposta: live negociou opus', first(sec(ans, tl.mid)));
  const redPt = /a=rtpmap:(\\d+) red\\/48000/.exec(sec(ans, tm.mid))?.[1];
  const opusPt = /a=rtpmap:(\\d+) opus\\/48000/.exec(sec(ans, tm.mid))?.[1];
  ok(new RegExp('a=fmtp:' + redPt + ' ' + opusPt + '/' + opusPt).test(sec(a.localDescription.sdp, tm.mid)), 'munge mantém o fmtp do red', redPt + ' ' + opusPt);
  ok(/maxaveragebitrate=128000.*useinbandfec=1/.test(sec(a.localDescription.sdp, tm.mid)), 'munge ainda põe FEC no opus');

  await new Promise((r) => setTimeout(r, 2500));
  const codecOf = async (tr) => { let mime = null, pk = 0, by = 0; (await a.getStats(tr.sender.track)).forEach((s, _, m) => { if (s.type === 'outbound-rtp') { pk = s.packetsSent; by = s.bytesSent; mime = m.get(s.codecId)?.mimeType; } }); return { mime, pk, bpp: Math.round(by / pk) }; };
  const sm = await codecOf(tm), sl = await codecOf(tl);
  // The stats name the codec inside RED (opus): the proof is the size, the previous frame rides along.
  ok(sm.pk > 50 && sm.bpp > sl.bpp * 1.5, 'mic manda pacotes red (com o quadro anterior dentro)', JSON.stringify(sm) + ' x live ' + sl.bpp);
  ok(/opus/i.test(sl.mime || '') && sl.pk > 50, 'live manda pacotes opus', JSON.stringify(sl));

  // A transceiver that carried the mic, reused for the live's sound (#addStream's ownIdle path).
  tm.sender.replaceTrack(live.getAudioTracks()[0]);
  tm.setCodecPreferences(order(false));
  await nego();
  ok(/^opus$/i.test(first(sec(a.remoteDescription.sdp, tm.mid))), 'transceiver do mic reaproveitado pra live volta pro opus', first(sec(a.remoteDescription.sdp, tm.mid)));
  a.close(); b.close(); ctx.close();
} catch (e) { ok(false, 'erro', String(e && e.stack || e)); }
document.title = 'DONE:' + JSON.stringify(out);
</script>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, webSecurity: false } });
  win.webContents.setAudioMuted(true);
  const fs = require('fs'), os = require('os');
  const file = path.join(os.tmpdir(), 'bando-voz-red.html');
  fs.writeFileSync(file, page);
  const timer = setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 30000);
  win.webContents.on('page-title-updated', (_, t) => {
    if (!t.startsWith('DONE:')) return;
    clearTimeout(timer);
    let fails = 0;
    for (const r of JSON.parse(t.slice(5))) { console.log((r.c ? 'PASS ' : 'FAIL ') + r.label + (r.extra ? '  ' + r.extra : '')); if (!r.c) fails++; }
    console.log(fails ? `${fails} falha(s)` : 'tudo certo');
    app.exit(fails ? 1 : 0);
  });
  win.loadFile(file);
});
