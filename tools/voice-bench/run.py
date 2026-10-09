"""Run every candidate chain over work/stage/noisy -> work/out/<cfg>/*.f32.

Chrome's getUserMedia processing (WebRTC APM: high-pass, AGC, NS) is reproduced with the
sonora crate (wrtc/), then the AudioWorklet stages run in Node (chain.mjs).
Chromium enables the APM high-pass filter whenever echoCancellation is on, so every chain
that models Bando starts with WebRTC 'hpf'.
"""
import glob, json, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

W = 'work'
WRTC_BIN = os.path.abspath('wrtc/target/release/wrtcns' + ('.exe' if os.name == 'nt' else ''))  # also runs on a Windows PC
# name: (webrtc opts or None, worklet stages or None, description)
CONFIGS = {
    'noisy':          (None, None, 'unprocessed mic signal (reference)'),
    'rnnoise_only':   (None, 'rnnoise', 'RNNoise alone, no Chrome processing (pure denoiser)'),
    'current_rec':    ('hpf,agc', 'rnnoise,hardgate', 'TODAY Recomendado: Chrome HPF+AGC -> RNNoise -> hard gate -50 dB'),
    'current_open':   ('hpf,agc', 'rnnoise', 'TODAY mic aberto: Chrome HPF+AGC -> RNNoise'),
    'current_leve':   ('hpf,agc,ns=high', 'hardgate', 'TODAY Leve: Chrome HPF+AGC+NS -> hard gate'),
    'chrome_ns':      ('hpf,ns=high', None, 'Chrome HPF+NS(high), AGC off, nothing else'),
    'fix_a':          ('hpf', 'hpf,rnnoise_vad,softgate_vad', 'AGC off, +HPF 90 Hz, RNNoise, soft VAD gate'),
    'fix_b_mod':      ('hpf,ns=moderate', 'rnnoise_vad,softgate_vad', 'AGC off, Chrome NS moderate -> RNNoise -> soft VAD gate'),
    'gtcrn':          ('hpf', 'gtcrn', 'AGC off, GTCRN (sapphi 0.4.1, 48k mode)'),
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
    # Bando's chain as shipped (Chrome APM high-pass from echoCancellation, DFN3 lim 24, AGC, gate -50):
    # 0.2.32 vs 0.2.33 (background cut + up to +32 dB) and the cut's two knobs (near margin / cut depth).
    'prod_0232':      ('hpf', 'dfn3_lim24,agc0232,hardgate', 'SHIPPED 0.2.32: DFN3 lim 24 -> AGC (no background cut, max +24) -> gate -50'),
    'prod_0233':      ('hpf', 'dfn3_lim24,bagc,hardgate', '0.2.33: DFN3 lim 24 -> AGC with background cut (near 20 dB, cut 14 dB) -> gate -50'),
    'bagc_nocut':     ('hpf', 'dfn3_lim24,bagc_n200_c14,hardgate', '0.2.33 AGC with the background cut off (isolates it)'),
    'bagc_n15_c14':   ('hpf', 'dfn3_lim24,bagc_n15_c14,hardgate', '0.2.33, near margin 15 dB'),
    'bagc_n25_c14':   ('hpf', 'dfn3_lim24,bagc_n25_c14,hardgate', '0.2.33, near margin 25 dB'),
    'bagc_n20_c8':    ('hpf', 'dfn3_lim24,bagc_n20_c8,hardgate', '0.2.33, cut 8 dB'),
    'bagc_n20_c20':   ('hpf', 'dfn3_lim24,bagc_n20_c20,hardgate', '0.2.33, cut 20 dB'),
    # the gate: today's hard gate (copy or silence per 128-sample block) vs a soft one with ramps (5 ms
    # open, release over 200 ms, hold), same -50/-56 thresholds, floor -20 / -30 dB instead of silence.
    'prod_0233_soft20': ('hpf', 'dfn3_lim24,bagc,sgr_-50_-56_250_-20', '0.2.33 with a soft gate (hold 250 ms, floor -20 dB)'),
    'prod_0233_soft30': ('hpf', 'dfn3_lim24,bagc,sgr_-50_-56_250_-30', '0.2.33 with a soft gate (hold 250 ms, floor -30 dB)'),
    'prod_0233_nogate': ('hpf', 'dfn3_lim24,bagc', '0.2.33 with no gate (DFN + AGC only)'),
    # 09/10: background leak ON TOP of today's engine (0.2.25 chain, Chrome AGC stays on).
    'cur_sgr20':      ('hpf,agc', 'rnnoise,sgr_-50_-56_250_-20', 'TODAY with a soft gate (same -50/-56, hold 250 ms, floor -20 dB)'),
    'cur_sgr30':      ('hpf,agc', 'rnnoise,sgr_-50_-56_250_-30', 'TODAY with a soft gate, floor -30 dB'),
    'cur_sgr40':      ('hpf,agc', 'rnnoise,sgr_-50_-56_250_-40', 'TODAY with a soft gate, floor -40 dB'),
    'cur_g45':        ('hpf,agc', 'rnnoise,sgr_-45_-51_220_-80', 'TODAY, gate at -45/-51 (near-hard)'),
    'cur_vadgate':    ('hpf,agc', 'rnnoise_vad,sgv_0.5_0.2_300_-30', 'TODAY, gate keyed by RNNoise voice probability, floor -30 dB'),
    'cur_vadgate20':  ('hpf,agc', 'rnnoise_vad,sgv_0.5_0.2_300_-20', 'TODAY, VAD-keyed gate, floor -20 dB'),
    'cur_hpf90':      ('hpf,agc', 'hpf,rnnoise,hardgate', 'TODAY + extra 90 Hz high-pass before RNNoise'),
    'cur_nsmod':      ('hpf,agc,ns=moderate', 'rnnoise,hardgate', 'TODAY + Chrome NS moderate before RNNoise'),
    'app_vadgate':    ('hpf,agc', 'rnnoise_vad,appvadgate', 'APP CANDIDATE: today + the app VAD gate (voice AND above -50 dB, floor -30)'),
    'app_vadgate20':  ('hpf,agc', 'rnnoise_vad,appvadgate_-20', 'APP CANDIDATE, floor -20 dB'),
    'app_vadgate40':  ('hpf,agc', 'rnnoise_vad,appvadgate_-40', 'APP CANDIDATE, floor -40 dB'),
    'app_vadgate_s60': ('hpf,agc', 'rnnoise_vad,appvadgate_-30_-60', 'APP CANDIDATE, sensitivity -60 dB (most sensitive users)'),
    # diagnostics: is the WebRTC APM path itself transparent?
    'apm_none':       ('none', None, 'DIAG: WebRTC APM with every block off'),
    'apm_hpf':        ('hpf', None, 'DIAG: WebRTC APM high-pass only'),
}
# usage:
#   python run.py quality [cfg,cfg,...]   produce work/out/<cfg>/*.f32 for all files (parallel)
#   python run.py timing  [cfg,cfg,...]   CPU timing only, strictly sequential, on a 12-file subset
MODE = sys.argv[1] if len(sys.argv) > 1 else 'quality'
names = [n for n in CONFIGS if len(sys.argv) < 3 or not sys.argv[2] or n in sys.argv[2].split(',')]

def sh(cmd):
    print('+', ' '.join(cmd), flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-3000:], r.stderr[-3000:], file=sys.stderr)
        raise RuntimeError(f'failed: {cmd[:4]}')
    return r.stdout

mixes = sorted(glob.glob(f'{W}/mix/*.wav'))
wrtc_sets = sorted({CONFIGS[n][0] for n in names if CONFIGS[n][0]})
def wdir(opts): return f'{W}/stage/w_' + opts.replace(',', '_').replace('=', '')

if MODE == 'quality':
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda o: sh([WRTC_BIN, wdir(o), o] + mixes), wrtc_sets))
    # Clean speech through the linear part of the APM (none / hpf): reference for a fair SI-SDR
    # on chains that start with Chrome's processing (the APM's band-split + HPF change phase).
    cleans = sorted(glob.glob(f'{W}/clean/c[0-9]*.wav'))
    for opts in ('none', 'hpf'):
        sh([WRTC_BIN, f'{W}/clean_ref/{opts}', opts] + cleans)

    def run_cfg(name):
        opts, stages, desc = CONFIGS[name]
        out = f'{W}/out/{name}'
        src = wdir(opts) if opts else f'{W}/stage/noisy'
        if stages:
            try: sh(['node', 'chain.mjs', src, out, stages])
            except RuntimeError as e: return name, dict(error=str(e), desc=desc)
        else:
            shutil.copytree(src, out, dirs_exist_ok=True)
        return name, dict(desc=desc, webrtc=opts, stages=stages)
    with ThreadPoolExecutor(4) as ex:
        res = dict(ex.map(run_cfg, names))
    json.dump(res, open(f'{W}/configs.json', 'w'), indent=1)
    print('done; failed:', [n for n, r in res.items() if 'error' in r])

else:
    # 12 files (6 clips x 2 noises, SNR 5 dB), one process at a time, nothing else running
    TSUB = [m for m in mixes if m.endswith('_snr5.wav') and ('_pc_fan_' in m or '_ac_unit_' in m)]
    os.makedirs(f'{W}/tsub/noisy', exist_ok=True)
    for m in TSUB:
        b = os.path.basename(m)[:-4]
        shutil.copy(f'{W}/stage/noisy/{b}.f32', f'{W}/tsub/noisy/{b}.f32')
    wt = {o: json.loads(sh([WRTC_BIN, f'{W}/tsub/w', o] + TSUB).strip().splitlines()[-1]) for o in wrtc_sets}
    timing = {}
    for name in names:
        opts, stages, _ = CONFIGS[name]
        t = [wt[opts]] if opts else []
        if stages:
            try:
                sh(['node', 'chain.mjs', f'{W}/tsub/noisy', f'{W}/tsub/out_{name}', stages])
                t += json.load(open(f'{W}/tsub/out_{name}/_timing.json'))
            except RuntimeError as e:
                t = [dict(stage='error', error=str(e))]
        timing[name] = t
    lscpu = subprocess.run(['lscpu'], capture_output=True, text=True).stdout
    timing['_cpu'] = next((l.split(':', 1)[1].strip() for l in lscpu.splitlines() if 'Model name' in l), '?')
    timing['_node'] = subprocess.run(['node', '-v'], capture_output=True, text=True).stdout.strip()
    os.makedirs('results', exist_ok=True)
    json.dump(timing, open('results/timing.json', 'w'), indent=1)
    print(json.dumps(timing, indent=1))
