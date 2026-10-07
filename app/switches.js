// Chromium command-line switches of the app, in one place so the tests that measure media behaviour
// (test/sim-live-rede.js) run with exactly the product's flags. Must be applied before app ready.
function apply(app) {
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
  // No global min-bitrate field trial: it held every video encoder above 1 Mbps and blocked congestion
  // recovery on weak uplinks. The live's floor comes from the SDP (x-google-min-bitrate in mungeSdp).
}

module.exports = { apply };
