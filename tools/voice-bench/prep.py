"""Download speech + fan/AC noise and build the noisy test set.

Output (work/):
  clean/cK.wav           clean reference, float32 48 kHz mono, active speech at -26 dBFS
  clean/cK_act.npy       boolean speech-activity mask (sample level)
  mix/cK_<noise>_snrS.wav  noisy mixture, float32 48 kHz mono
Everything is 48 kHz mono float32: the same rate the Bando AudioContext runs at.
"""
import glob, json, os, re, subprocess, sys, urllib.request, zipfile
import numpy as np, soundfile as sf

SR = 48000
W = 'work'
os.makedirs(f'{W}/dl', exist_ok=True); os.makedirs(f'{W}/clean', exist_ok=True); os.makedirs(f'{W}/mix', exist_ok=True); os.makedirs(f'{W}/stage/noisy', exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (bando voice-bench)'}

# Clean speech: VCTK / Valentini "clean_testset_wav" (48 kHz studio speech). License CC BY 4.0.
VCTK = 'https://datashare.ed.ac.uk/bitstream/handle/10283/2791/clean_testset_wav.zip'
# Fan / AC noise: Freesound, all CC0 (public domain). id -> short name. Preview MP3 URL is
# scraped from the sound page (the HQ preview is public, no API key needed).
NOISES = {
    555790: 'pc_fan',        # savvytoo - "PC fan noise"
    868380: 'laptop_fan',    # cb9382 - "Macbook Fans"
    529339: 'room_fan',      # zawmbbeh - "My room, and its noisy fan"
    732459: 'desk_fan',      # Yanqooba - "Fan noise"
    625419: 'ac_window',     # abhisheky948 - "Household Air Conditioner Window Mounted 02"
    648721: 'ac_unit',       # itinerantmonk108 - "Air Conditioner.wav"
}

def get(url, dst):
    if os.path.exists(dst) and os.path.getsize(dst) > 0: return
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(dst + '.part', 'wb') as f:
                while True:
                    b = r.read(1 << 20)
                    if not b: break
                    f.write(b)
            os.replace(dst + '.part', dst); return
        except Exception as e:
            print('retry', url, e, file=sys.stderr)
    raise SystemExit(f'download failed: {url}')

def decode48k(src):
    """ffmpeg -> float32 48 kHz mono (ffmpeg's soxr-quality resampler)."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

# ---- speech
zp = f'{W}/dl/clean_testset_wav.zip'
get(VCTK, zp)
with zipfile.ZipFile(zp) as z:
    names = sorted(n for n in z.namelist() if n.endswith('.wav'))
    def utt(n):
        with z.open(n) as f:
            x, sr = sf.read(f)
        assert sr == SR, f'{n}: {sr} Hz'
        return x
    by_spk = {}
    for n in names:
        m = re.search(r'(p\d+)_(\d+)\.wav$', n)
        if m: by_spk.setdefault(m.group(1), []).append(n)
    # 3 clips per speaker (p232 male, p257 female), each = 3 utterances with pauses (~10 s,
    # long enough for DNSMOS's 9 s window without looping).
    clips = []
    for spk in ('p232', 'p257'):
        lst = by_spk[spk]
        step = len(lst) // 10
        picks = [lst[i * step] for i in range(1, 10)]
        clips += [picks[0:3], picks[3:6], picks[6:9]]

rng = np.random.default_rng(7)
TARGET = 10 ** (-26 / 20)   # active speech RMS -26 dBFS (typical headset mic level)
def sil(s): return np.zeros(int(s * SR))
cleans = []
with zipfile.ZipFile(zp) as z:
    for i, trio in enumerate(clips):
        parts, act = [sil(0.8)], [np.zeros(int(0.8 * SR), bool)]
        for n in trio:
            with z.open(n) as f: x = sf.read(f)[0]
            # trim leading/trailing room silence so the activity mask is honest
            e = np.convolve(x ** 2, np.ones(480) / 480, 'same'); th = e.max() * 10 ** (-45 / 10)
            idx = np.where(e > th)[0]; x = x[idx[0]:idx[-1]]
            parts += [x, sil(0.7)]; act += [np.ones(len(x), bool), np.zeros(int(0.7 * SR), bool)]
        c = np.concatenate(parts); a = np.concatenate(act)
        c *= TARGET / np.sqrt(np.mean(c[a] ** 2))
        sf.write(f'{W}/clean/c{i}.wav', c.astype(np.float32), SR, subtype='FLOAT')
        np.save(f'{W}/clean/c{i}_act.npy', a)
        cleans.append((c, a))

# ---- noise
noise_meta = {}
for sid, name in NOISES.items():
    page = urllib.request.urlopen(urllib.request.Request(f'https://freesound.org/s/{sid}/', headers=UA), timeout=60).read().decode('utf8', 'ignore')
    m = re.search(r'https://cdn\.freesound\.org/previews/\d+/\d+_\d+-hq\.mp3', page)
    if not m: raise SystemExit(f'no preview for {sid}')
    lic = 'CC0' if 'publicdomain/zero' in page else 'UNKNOWN'
    dst = f'{W}/dl/{name}.mp3'; get(m.group(0), dst)
    x = decode48k(dst)
    x = x[int(0.5 * SR):len(x) - int(0.5 * SR)]   # drop fade in/out
    x -= x.mean()
    noise_meta[name] = dict(freesound_id=sid, url=f'https://freesound.org/s/{sid}/', preview=m.group(0), license=lic, seconds=round(len(x) / SR, 1))
    need = max(len(c) for c, _ in cleans) + SR
    if len(x) < need:  # loop with a 50 ms crossfade
        fade = int(0.05 * SR); ramp = np.linspace(0, 1, fade)
        y = x.copy()
        while len(y) < need:
            y = np.concatenate([y[:-fade], y[-fade:] * (1 - ramp) + x[:fade] * ramp, x[fade:]])
        x = y
    noise_meta[name]['_sig'] = x

for i, (c, a) in enumerate(cleans):
    sp = np.mean(c[a] ** 2)
    for name, meta in noise_meta.items():
        nz = meta['_sig']
        st = rng.integers(0, len(nz) - len(c)); seg = nz[st:st + len(c)]
        for snr in (0, 5, 10):
            g = np.sqrt(sp / (np.mean(seg ** 2) * 10 ** (snr / 10)))
            mix = c + g * seg
            if np.abs(mix).max() > 0.99: raise SystemExit(f'clip c{i} {name} {snr}')
            sf.write(f'{W}/mix/c{i}_{name}_snr{snr}.wav', mix.astype(np.float32), SR, subtype='FLOAT')
            mix.astype('<f4').tofile(f'{W}/stage/noisy/c{i}_{name}_snr{snr}.f32')

for m in noise_meta.values(): m.pop('_sig')
json.dump(dict(speech=dict(source=VCTK, license='CC BY 4.0', clips=clips), noise=noise_meta),
          open(f'{W}/sources.json', 'w'), indent=1)
print('mixes:', len(glob.glob(f'{W}/mix/*.wav')), 'clips:', len(cleans))
