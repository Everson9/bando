// Screen-share (getDisplayMedia) handling on the main side, shared by app/main.js and
// test/live-audio-echo.js so the test runs exactly the product's handler.
const os = require('os');

// PC sound WITHOUT Bando's own playback (friends' voices, the radio), so nobody hears the call
// echoed back in the live. Electron >= 43.x/44.x turns the renderer's `restrictOwnAudio` constraint
// into Chromium's 'loopbackWithoutChrome' device (WASAPI process loopback, excluding Bando's process
// tree). Chromium only allows it on Windows 11 (media::IsRestrictOwnAudioSupported() is
// base::win::GetVersion() >= WIN11, build 22000; measured on Windows 10 19045 with Electron 44:
// the constraint is dropped and the track is plain 'loopback'). Asking for it where Chromium says
// unsupported is a "bad message" on the browser side, so the gate follows Chromium exactly. If it
// still doesn't work, the renderer falls back to the full mix (app/renderer/live-audio.js).
const EXCLUDE_MIN_BUILD = 22000;
function ownAudioExcludable(platform = process.platform, release = os.release()) {
  return platform === 'win32' && +String(release).split('.')[2] >= EXCLUDE_MIN_BUILD;
}

// Electron <= 42 rejects audio: 'loopbackWithoutChrome' in the callback ("audio must be a
// WebFrameMain, 'loopback' or 'loopbackWithMute'"): the exclusion is asked by the renderer
// constraint and the handler always answers 'loopback'.
function makeDisplayMediaHandler({ desktopCapturer, takePending, ownSourceIds = () => new Set(), platform = process.platform, onAudio = () => {} }) {
  return async (_request, callback) => {
    // Consume the pick before awaiting, so overlapping requests (or a throw) can't steal
    // or leave behind a stale selection.
    const sel = takePending();
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      const chosen = sources.find((s) => s.id === sel?.id);
      // The picked window/screen is gone (closed, id changed): never share something else.
      if (!chosen || ownSourceIds().has(chosen.id)) { callback({}); return; }
      const wantAudio = !!sel?.audio && sel.audioMode !== 'none' && platform === 'win32';
      if (wantAudio) onAudio(sel.audioMode || 'loopback');
      callback(wantAudio ? { video: chosen, audio: 'loopback' } : { video: chosen });
    } catch (e) {
      console.error(e);
      callback({});
    }
  };
}

module.exports = { ownAudioExcludable, makeDisplayMediaHandler };
