// Screen capture with the PC sound, trying the mode without Bando's own playback first.
// Used by rtc.js (startScreen / switchScreen) and by test/live-audio-echo.js.
//
// Modes, in order:
//   'exclude'  : PC sound minus Bando (restrictOwnAudio -> WASAPI process loopback). No call echo.
//   'loopback' : the whole PC mix (friends hear the call echoed back, delayed).
//   'none'     : no PC sound, video only (as before when audio capture failed).
// A mode "fails" when getDisplayMedia throws, brings no audio track, or the audio track is not
// 'live' / ends within `settleMs` (process loopback that the OS refuses dies right after start).
// 'exclude' that Chromium silently turned into the full mix counts as 'loopback' (fallback).

export const SCREEN_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 };

function audioFor(mode) {
  if (mode === 'none') return false;
  // suppressLocalAudioPlayback stays off: it would mute the shared app for the sharer.
  return mode === 'exclude' ? { ...SCREEN_AUDIO, restrictOwnAudio: true } : { ...SCREEN_AUDIO };
}

// Resolves true if the track is still live after ms (false as soon as it ends).
function staysLive(track, ms) {
  if (!track || track.readyState !== 'live') return Promise.resolve(false);
  return new Promise((resolve) => {
    const t = setTimeout(() => { track.removeEventListener('ended', end); resolve(track.readyState === 'live'); }, ms);
    const end = () => { clearTimeout(t); resolve(false); };
    track.addEventListener('ended', end, { once: true });
  });
}

// opts: { sourceId, video (constraints), audio (bool), excludable (bool), forceMode?, settleMs?,
//         select: (sel) => Promise, gdm?: (constraints) => Promise<MediaStream> }
// Returns { stream, audioMode, fellBack, tried: [{ mode, error? }] }.
// fellBack: the no-echo mode was available but did not work, so this live carries the echo (or no sound).
export async function captureScreen(opts) {
  const { sourceId, video, audio, excludable, forceMode, settleMs = 1000, select } = opts;
  const gdm = opts.gdm || ((c) => navigator.mediaDevices.getDisplayMedia(c));
  const modes = !audio ? ['none'] : forceMode ? [forceMode] : excludable ? ['exclude', 'loopback'] : ['loopback'];
  const tried = [];
  let lastErr = null;
  for (const mode of modes) {
    try {
      await select({ id: sourceId, audio: mode !== 'none', audioMode: mode });
      const stream = await gdm({ video, audio: audioFor(mode) });
      if (mode === 'none') { tried.push({ mode }); return { stream, audioMode: 'none', fellBack: false, tried }; }
      const at = stream.getAudioTracks()[0];
      let got = mode;
      // Chromium drops restrictOwnAudio where it can't honour it and hands the full mix instead:
      // the track then says deviceId 'loopback' / restrictOwnAudio false. That's a working
      // loopback capture, kept as is (no second capture), but it is a fallback.
      if (at && mode === 'exclude') {
        const s = at.getSettings?.() || {};
        if (!(s.restrictOwnAudio === true || s.deviceId === 'loopbackWithoutChrome')) got = 'loopback';
      }
      const ok = got === 'exclude' ? await staysLive(at, settleMs) : !!at && at.readyState === 'live';
      if (ok) {
        tried.push(got === mode ? { mode } : { mode, error: 'exclusion not honoured' });
        return { stream, audioMode: got, fellBack: !!excludable && !forceMode && got !== 'exclude', tried };
      }
      tried.push({ mode, error: at ? 'audio track ended' : 'no audio track' });
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      lastErr = e;
      tried.push({ mode, error: String(e?.message || e?.name || e) });
    }
  }
  if (!audio) throw lastErr;
  // PC sound failed in every mode: go live without it rather than not at all.
  await select({ id: sourceId, audio: false, audioMode: 'none' });
  const stream = await gdm({ video, audio: false });
  tried.push({ mode: 'none' });
  return { stream, audioMode: 'none', fellBack: !!excludable && !forceMode, tried };
}
