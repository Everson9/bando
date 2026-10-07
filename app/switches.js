// Chromium command-line switches of the app, in one place so the tests that measure media behaviour
// (test/sim-live-rede.js) run with exactly the product's flags. Must be applied before app ready.
//
// Feature names checked against Electron 44.7.0 / Chromium 152 (strings in electron.exe + Chromium
// source). Unknown names are silently ignored by Chromium, so a rename makes a flag a no-op:
// - MediaFoundationH264CbpEncoding was renamed PlatformH264CbpEncoding (blink webrtc_util.cc), still
//   DISABLED by default on Windows: without it the hardware H.264 encoder can't take WebRTC's
//   constrained-baseline profile and the GPU live path is lost.
// - AllowWgcScreenCapturer / AllowWgcWindowCapturer: removed. Chromium now decides itself (WGC for
//   screens from Windows 11 24H2, desktop_capture_device.cc), no switch left.
// - MediaFoundationH264Encoding, UseMediaFoundationVideoEncodeAcceleratorForH264,
//   RtcHardwareVideoEncoding, PlatformH264Encoder: did not exist even in Electron 33 (dropped).
// - MediaFoundationVideoEncodeAccelerator: still there and enabled by default; kept, harmless.
function apply(app) {
  // Performance: GPU video encode (Media Foundation) for camera/screen, no media-key/session services,
  // and let screen share try the hardware encoder instead of Chromium's forced software path.
  app.commandLine.appendSwitch('enable-features', [
    'WebRtcHideLocalIpsWithMdns', 'PlatformH264CbpEncoding', 'MediaFoundationVideoEncodeAccelerator',
  ].join(','));
  // RestrictOwnAudioAddChromiumBack: the live's no-echo PC sound (restrictOwnAudio, app/capture.js)
  // removes every Bando process from the capture at the OS level, and this feature then mixes back
  // the sound of every Bando window/frame except the capturing document. Off, so nothing Bando plays
  // (call voices, radio iframe, other windows) goes back into the live (test/live-audio-echo.js).
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,SpareRendererForSitePerProcess,WebRtcScreenshareSwEncoding,CalculateNativeWinOcclusion,RestrictOwnAudioAddChromiumBack');
  // A game covering the window must not throttle capture/encode of the live.
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // radio player
  // No global min-bitrate field trial: it held every video encoder above 1 Mbps and blocked congestion
  // recovery on weak uplinks. The live's floor comes from the SDP (x-google-min-bitrate in mungeSdp).
}

module.exports = { apply };
