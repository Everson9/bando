"""Keyboard leak test (09/10): the loud, short sounds a loudness gate lets through.

Clean speech (work/clean/c*.wav) + synthetic key clicks (5-25 ms decaying noise bursts, 6-14 per
second, -30..-18 dBFS peaks, a burst of typing in the speaker's pauses too). Runs the chains given
on the command line over these mixes and reports, per chain:
  - leak dB: energy in the speaker's pauses (where the clicks are alone), relative to the speech level
  - speech dB: speech energy kept in the active parts, relative to the clean input
Usage: python keyboard.py current_rec app_vadgate ...   (configs from run.py)
"""
import glob, os, subprocess, sys
import numpy as np, soundfile as sf

sys.path.insert(0, os.path.dirname(__file__))
W = 'work'; SR = 48000
rng = np.random.default_rng(7)

def clicks(n):
    y = np.zeros(n)
    t = 0
    while t < n:
        t += int(SR / rng.uniform(6, 14))
        L = int(SR * rng.uniform(0.005, 0.025))
        if t + L >= n: break
        burst = rng.standard_normal(L) * np.exp(-np.linspace(0, 6, L))
        y[t:t + L] += burst / np.max(np.abs(burst)) * 10 ** (rng.uniform(-30, -18) / 20)
    return y

os.makedirs(f'{W}/kb/mix', exist_ok=True)
for c in sorted(glob.glob(f'{W}/clean/c[0-9].wav')):
    x = sf.read(c)[0]
    sf.write(f'{W}/kb/mix/{os.path.basename(c)[:-4]}_kb.wav', (x + clicks(len(x))).astype(np.float32), SR, subtype='FLOAT')

# run.py runs as a script on import, so its table is read as text here.
src = open('run.py', encoding='utf-8').read()
start = src.index('CONFIGS = {') + 10
CONFIGS = eval(src[start: src.index('\n}\n', start) + 2])
WRTC_BIN = os.path.abspath('wrtc/target/release/wrtcns' + ('.exe' if os.name == 'nt' else ''))
mixes = sorted(glob.glob(f'{W}/kb/mix/*.wav'))
rows = []
for name in sys.argv[1:]:
    opts, stages, _ = CONFIGS[name]
    stage = f'{W}/kb/w_' + (opts or 'none').replace(',', '_').replace('=', '')
    if not os.path.isdir(stage): subprocess.run([WRTC_BIN, stage, opts or 'none'] + mixes, check=True, capture_output=True)
    out = f'{W}/kb/out/{name}'
    if stages: subprocess.run(['node', 'chain.mjs', stage, out, stages], check=True, capture_output=True)
    else: out = stage
    leak, keep = [], []
    for m in mixes:
        ci = os.path.basename(m).split('_')[0]
        act = np.load(f'{W}/clean/{ci}_act.npy').astype(bool)
        clean = sf.read(f'{W}/clean/{ci}.wav')[0]
        y = np.fromfile(f'{out}/{os.path.basename(m)[:-4]}.f32', dtype=np.float32)[:len(clean)]
        a = np.repeat(act, int(np.ceil(len(y) / len(act))))[:len(y)] if len(act) != len(y) else act[:len(y)]
        sp = np.mean(y[a] ** 2) + 1e-12
        leak.append(10 * np.log10(np.mean(y[~a] ** 2) / sp + 1e-12))
        keep.append(10 * np.log10(sp / (np.mean(clean[:len(y)][a] ** 2) + 1e-12)))
    rows.append((name, np.mean(leak), np.mean(keep)))
print('| config | leak dB (clicks in pauses, vs speech; lower = less leak) | speech level vs clean dB |')
print('|---|---|---|')
for n, l, k in rows: print(f'| {n} | {l:.1f} | {k:.1f} |')
