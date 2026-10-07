"""Run every candidate chain over work/stage/noisy -> work/out/<cfg>/*.f32.

Chrome's getUserMedia processing (WebRTC APM: high-pass, AGC, NS) is reproduced with the
sonora crate (wrtc/), then the AudioWorklet stages run in Node (chain.mjs).
Chromium enables the APM high-pass filter whenever echoCancellation is on, so every chain
that models Bando starts with WebRTC 'hpf'.
"""
import glob, json, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

W = 'work'
WRTC_BIN = 'wrtc/target/release/wrtcns'
# name: (webrtc opts or None, worklet stages or None, description)
CONFIGS = {
    'noisy':          (None, None, 'unprocessed mic signal (reference)'),
    'rnnoise_only':   (None, 'rnnoise', 'RNNoise alone, no Chrome processing (pure denoiser)'),
    'current_rec':    ('hpf,agc', 'rnnoise,hardgate', 'TODAY Recomendado: Chrome HPF+AGC -> RNNoise -> hard gate -50 dB'),
    'current_open':   ('hpf,agc', 'rnnoise', 'TODAY mic aberto: Chrome HPF+AGC -> RNNoise'),
    'current_leve':   ('hpf,agc,ns=high', 'hardgate', 'TODAY Leve: Chrome HPF+AGC+NS -> hard gate'),
    'chrome_ns':      ('hpf,ns=high', None, 'Chrome HPF+NS(high), AGC off, nothing else'),
    'fix_a':          ('hpf', 'hpf,rnnoise_vad,softgate_vad', 'AGC off, +HPF 90 Hz, RNNoise, soft VAD gate'),
    'fix_b':          ('hpf,ns=high', 'rnnoise_vad,softgate_vad', 'AGC off, Chrome NS high -> RNNoise -> soft VAD gate'),
    'fix_b_mod':      ('hpf,ns=moderate', 'rnnoise_vad,softgate_vad', 'AGC off, Chrome NS moderate -> RNNoise -> soft VAD gate'),
    'speex':          ('hpf', 'speex', 'AGC off, Speex preprocessor (sapphi 0.4.1)'),
    'gtcrn':          ('hpf', 'gtcrn', 'AGC off, GTCRN (sapphi 0.4.1, 48k mode)'),
    'gtcrn_soft':     ('hpf', 'gtcrn,softgate_rms', 'AGC off, GTCRN -> soft RMS gate'),
    'dfn3':           ('hpf', 'dfn3', 'AGC off, DeepFilterNet3 WASM, no attenuation limit'),
    'dfn3_lim24':     ('hpf', 'dfn3_lim24', 'AGC off, DeepFilterNet3 WASM, attenuation limit 24 dB'),
    'dfn3_lim18':     ('hpf', 'dfn3_lim18', 'AGC off, DeepFilterNet3 WASM, attenuation limit 18 dB'),
    # proposed combos (round 3)
    'rnn_noagc':      ('hpf', 'rnnoise', 'AGC off, RNNoise, no gate (isolates the AGC effect vs current_open)'),
    'fix_a2':         ('hpf', 'hpf,rnnoise_vad,sgv_0.5_0.2_300_-20', 'AGC off, +HPF 90, RNNoise, tuned soft VAD gate (0.5/0.2, hold 300 ms, floor -20 dB)'),
    'rnn_sgr':        ('hpf', 'hpf,rnnoise,sgr_-55_-61_300_-20', 'AGC off, +HPF 90, RNNoise, soft RMS gate (-55/-61 dBFS, hold 300 ms, floor -20 dB)'),
    'dfn3_rec':       ('hpf', 'hpf,dfn3_lim24', 'PROPOSED: AGC off, +HPF 90, DFN3 lim 24 dB, no gate'),
    'dfn3_rec_gate':  ('hpf', 'hpf,dfn3_lim24,sgr_-55_-61_300_-20', 'PROPOSED + soft RMS gate'),
    'dfn3_agc':       ('hpf,agc', 'dfn3_lim24', 'DFN3 lim 24 dB with Chrome AGC left on'),
    # denoiser-only rows (no Chrome APM in front): apples-to-apples with rnnoise_only
    'gtcrn_raw':      (None, 'gtcrn', 'GTCRN alone, no Chrome processing'),
    'speex_raw':      (None, 'speex', 'Speex alone, no Chrome processing'),
    'dfn3_lim24_raw': (None, 'dfn3_lim24', 'DeepFilterNet3 lim 24 dB alone, no Chrome processing'),
    # diagnostics: is the WebRTC APM path itself transparent?
    'apm_none':       ('none', None, 'DIAG: WebRTC APM with every block off'),
    'apm_hpf':        ('hpf', None, 'DIAG: WebRTC APM high-pass only'),
}
only = sys.argv[1:]  # optional subset

def sh(cmd):
    print('+', ' '.join(cmd), flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-3000:], r.stderr[-3000:], file=sys.stderr)
        raise RuntimeError(f'failed: {cmd[:4]}')
    return r.stdout

mixes = sorted(glob.glob(f'{W}/mix/*.wav'))
wrtc_sets = sorted({c[0] for n, c in CONFIGS.items() if c[0] and (not only or n in only)})

def run_wrtc(opts):
    d = f'{W}/stage/w_' + opts.replace(',', '_').replace('=', '')
    if os.path.exists(f'{d}/_timing.json'): return opts, d
    out = sh([WRTC_BIN, d, opts] + mixes)
    json.dump([json.loads(out.strip().splitlines()[-1])], open(f'{d}/_timing.json', 'w'))
    return opts, d

with ThreadPoolExecutor(1) as ex:  # sequential on purpose: clean CPU timing
    wdirs = dict(ex.map(run_wrtc, wrtc_sets))

# Clean speech through the linear part of the APM (none / hpf): reference for a fair SI-SDR
# on chains that start with Chrome's processing (the APM's band-split + HPF change phase).
cleans = sorted(glob.glob(f'{W}/clean/c[0-9]*.wav'))
cleans = [c for c in cleans if not c.endswith('_act.wav')]
for opts in ('none', 'hpf'):
    d = f'{W}/clean_ref/{opts}'
    if not os.path.exists(d): sh([WRTC_BIN, d, opts] + cleans)

def run_cfg(name):
    opts, stages, desc = CONFIGS[name]
    out = f'{W}/out/{name}'
    timing = []
    src = wdirs[opts] if opts else f'{W}/stage/noisy'
    if opts: timing += json.load(open(f'{src}/_timing.json'))
    if stages:
        try:
            sh(['node', 'chain.mjs', src, out, stages])
        except RuntimeError as e:
            return name, dict(error=str(e), desc=desc)
        timing += json.load(open(f'{out}/_timing.json'))
    else:
        shutil.copytree(src, out, dirs_exist_ok=True)
    json.dump(timing, open(f'{out}/_timing.json', 'w'))
    return name, dict(desc=desc, webrtc=opts, stages=stages, timing=timing)

names = [n for n in CONFIGS if not only or n in only]
with ThreadPoolExecutor(1) as ex:  # sequential on purpose: clean CPU timing
    res = dict(ex.map(run_cfg, names))
json.dump(res, open(f'{W}/configs.json', 'w'), indent=1)
bad = [n for n, r in res.items() if 'error' in r]
print('done; failed:', bad)
