"""Score every work/out/<cfg>/*.f32 against the clean reference.

Per file: lag (algorithmic delay, from cross-correlation with the clean speech), SI-SDR and
its improvement over the unprocessed mix, PESQ-WB and STOI (16 kHz, as the standards
require), DNSMOS P.835 SIG/BAK/OVRL (16 kHz, no reference), residual noise in pauses
(relative to the speech level, gain-invariant), and two sanity flags: passthrough (output
is basically the input) and silent.
Writes results/results.json, results/results.md and results/wav/ (listening samples).
"""
import glob, json, os, sys, platform, subprocess
import numpy as np, soundfile as sf
from scipy.signal import resample_poly, fftconvolve
from scipy.ndimage import binary_erosion
from multiprocessing import Pool

SR = 48000
W = 'work'; R = 'results'
os.makedirs(f'{R}/wav', exist_ok=True)
CFG = json.load(open(f'{W}/configs.json')) if os.path.exists(f'{W}/configs.json') else {}
FILES = sorted(os.path.basename(f)[:-4] for f in glob.glob(f'{W}/mix/*.wav'))
MAXLAG = int(0.2 * SR)

def f32(p): return np.fromfile(p, dtype='<f4').astype(np.float64)
def lag_of(y, c):
    r = fftconvolve(np.concatenate([y, np.zeros(MAXLAG)])[:len(c) + MAXLAG], c[::-1], mode='full')
    r = r[len(c) - 1:len(c) - 1 + MAXLAG]
    return int(np.argmax(r))
def align(y, lag, n): return np.concatenate([y[lag:], np.zeros(n)])[:n]
def sisdr(est, ref):
    a = np.dot(est, ref) / (np.dot(ref, ref) + 1e-12); t = a * ref; e = est - t
    return 10 * np.log10(np.sum(t ** 2) / (np.sum(e ** 2) + 1e-12))

def job(args):
    cfg, n = args
    try: from pesq import pesq  # needs a C compiler on Windows; without it PESQ is NaN, the rest still runs
    except ImportError: pesq = None
    from pystoi import stoi
    ci = n.split('_')[0]
    c = sf.read(f'{W}/clean/{ci}.wav')[0]
    act = np.load(f'{W}/clean/{ci}_act.npy')
    x = f32(f'{W}/stage/noisy/{n}.f32')
    y = f32(f'{W}/out/{cfg}/{n}.f32')
    out = dict(cfg=cfg, file=n, noise='_'.join(n.split('_')[1:-1]), snr=int(n.split('snr')[1]))
    if np.sqrt(np.mean(y ** 2)) < 1e-5:
        out.update(silent=True); return out
    lag = lag_of(y, c); y = align(y, lag, len(c)); x = x[:len(c)]
    out['lag_ms'] = lag / SR * 1000
    out['sisdr'] = sisdr(y, c); out['sisdr_in'] = sisdr(x, c); out['sisdr_i'] = out['sisdr'] - out['sisdr_in']
    # passthrough check: how much of the output is NOT explained by a scaled copy of the input
    xa = x[:len(y)]; a = np.dot(y, xa) / (np.dot(xa, xa) + 1e-12)
    out['diff_from_input_db'] = 10 * np.log10(np.sum((y - a * xa) ** 2) / (np.sum(y ** 2) + 1e-12) + 1e-12)
    pause = binary_erosion(~act, iterations=int(0.25 * SR))       # pauses, >=250 ms from speech
    g = np.dot(y[act], c[act]) / np.dot(c[act], c[act])           # gain the chain applied to speech
    out['speech_gain_db'] = 20 * np.log10(abs(g) + 1e-12)
    out['resid_db'] = 10 * np.log10(np.mean(y[pause] ** 2) / (g * g * np.mean(c[act] ** 2)) + 1e-12)
    # same, but relative to the output's own level while speaking (immune to phase changes
    # that make the projection gain g look small)
    out['resid_out_db'] = 10 * np.log10(np.mean(y[pause] ** 2) / (np.mean(y[act] ** 2) + 1e-20) + 1e-12)
    # SI-SDR against clean speech sent through the same linear APM path (none/hpf), so the
    # APM band-split/HPF phase change is not counted as "noise"
    wo = CFG[cfg].get('webrtc') or ''
    refk = 'hpf' if 'hpf' in wo.split(',') else ('none' if wo else None)
    if refk:
        cr = f32(f'{W}/clean_ref/{refk}/{ci}.f32')
        yr = f32(f'{W}/out/{cfg}/{n}.f32')
        lr = lag_of(yr, cr[:len(c)]); out['sisdr_ref'] = sisdr(align(yr, lr, len(c)), np.concatenate([cr, np.zeros(len(c))])[:len(c)])
    else:
        out['sisdr_ref'] = out['sisdr']
    out['sisdr_i_ref'] = out['sisdr_ref'] - out['sisdr_in']
    gp = f'{W}/out/{cfg}/_gate.json'
    if os.path.exists(gp):
        out['gate_open'] = json.load(open(gp)).get(n)
        out['speech_frac'] = float(act.mean())
    yn = np.clip(y / max(1.0, np.abs(y).max()), -1, 1)
    c16 = resample_poly(c, 1, 3); y16 = resample_poly(yn, 1, 3)
    try: out['pesq'] = pesq(16000, c16, y16, 'wb') if pesq else float('nan')
    except Exception as e: out['pesq'] = float('nan')
    out['stoi'] = stoi(c16, y16, 16000, extended=False)
    try:
        from speechmos import dnsmos
        d = dnsmos.run(np.clip(y16, -1, 1).astype(np.float32), sr=16000)
        out.update(sig=float(d['sig_mos']), bak=float(d['bak_mos']), ovrl=float(d['ovrl_mos']))
    except Exception as e:
        out['dnsmos_err'] = repr(e)[:200]
    return out

def nanmean(v):
    v = [x for x in v if x is not None and not (isinstance(x, float) and np.isnan(x))]
    return float(np.mean(v)) if v else float('nan')

def apm_diag():
    out = []
    for refk in ('none', 'hpf'):
        vals = []
        for cp in sorted(glob.glob(f'{W}/clean/c[0-9].wav')):
            ci = os.path.basename(cp)[:-4]; c = sf.read(cp)[0]
            cr = f32(f'{W}/clean_ref/{refk}/{ci}.f32'); lg = lag_of(cr, c)
            vals.append(sisdr(align(cr, lg, len(c)), c)); lags = lg
        out.append(f'- APM[{refk}] on clean: SI-SDR {np.mean(vals):.1f} dB, lag {lags / SR * 1000:.2f} ms')
    return out

def write_wavs(cfgs):
    # listening samples: 3 clips x SNR 5 dB, different speakers and noises
    picks = [n for n in ('c0_pc_fan_snr5', 'c3_desk_fan_snr5', 'c4_ac_window_snr5', 'c1_laptop_fan_snr5') if n in FILES][:3]
    for n in picks:
        ci = n.split('_')[0]
        sf.write(f'{R}/wav/{n}__0_clean.wav', sf.read(f'{W}/clean/{ci}.wav')[0], SR, subtype='PCM_16')
        for c in cfgs:
            y = f32(f'{W}/out/{c}/{n}.f32')
            sf.write(f'{R}/wav/{n}__{c}.wav', np.clip(y, -1, 1), SR, subtype='PCM_16')

# usage:
#   python metrics.py rows            score this shard's configs -> results/rows.json + wav/
#   python metrics.py report <dir>    merge every <dir>/**/rows.json + timing.json -> results.md/json
if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'rows'
    if mode == 'rows':
        cfgs = [c for c, r in CFG.items() if 'error' not in r]
        jobs = [(c, n) for c in cfgs for n in FILES]
        with Pool(os.cpu_count()) as p:
            rows = p.map(job, jobs, chunksize=4)
        write_wavs(cfgs)
        json.dump(dict(rows=rows, configs=CFG, diag=apm_diag(), sources=json.load(open(f'{W}/sources.json'))),
                  open(f'{R}/rows.json', 'w'))
        print('rows:', len(rows)); sys.exit(0)

    src = sys.argv[2]
    rows, CFG, diag, sources = [], {}, None, None
    for p in sorted(glob.glob(f'{src}/**/rows.json', recursive=True)):
        d = json.load(open(p)); rows += d['rows']; CFG.update(d['configs']); diag = diag or d['diag']; sources = d['sources']
    tp = glob.glob(f'{src}/**/timing.json', recursive=True)
    TIM = json.load(open(tp[0])) if tp else {}
    cpu_model = TIM.pop('_cpu', '?'); node_v = TIM.pop('_node', '?')
    order = list(TIM)  # run.py CONFIGS order
    cfgs = [c for c in order if c in CFG and 'error' not in CFG[c]] + [c for c in CFG if c not in order and 'error' not in CFG[c]]
    for c in cfgs: CFG[c]['timing'] = [s for s in TIM.get(c, []) if 'ms_per_10ms' in s]
    FILES = sorted({r['file'] for r in rows})

    agg = {}
    EXTRA = ('bgvoice', 'lowfan')   # 0.2.33 sets: reported in their own table, kept out of the fan/AC means
    for c in cfgs:
        ex = [r for r in rows if r['cfg'] == c and r['noise'] in EXTRA]
        rs = [r for r in rows if r['cfg'] == c and r['noise'] not in EXTRA]
        t = CFG[c]['timing']
        a = dict(desc=CFG[c]['desc'], n=len(rs),
                 silent=sum(1 for r in rs if r.get('silent')),
                 passthrough=sum(1 for r in rs if r.get('diff_from_input_db', 0) < -30) if c != 'noisy' else None,
                 cpu_ms_per_10ms=round(sum(s['ms_per_10ms'] for s in t), 4),
                 worst_block_ms=max([s.get('worst_block_ms', 0) for s in t] or [0]),
                 p99_block_ms=max([s.get('p99_block_ms', 0) for s in t] or [0]),
                 timing=t)
        for k in ('sisdr', 'sisdr_i', 'sisdr_ref', 'sisdr_i_ref', 'pesq', 'stoi', 'sig', 'bak', 'ovrl', 'resid_db', 'resid_out_db',
                  'lag_ms', 'speech_gain_db', 'diff_from_input_db', 'gate_open', 'speech_frac'):
            a[k] = nanmean([r.get(k) for r in rs])
            for snr in (0, 5, 10):
                a[f'{k}@{snr}'] = nanmean([r.get(k) for r in rs if r['snr'] == snr])
        a['by_noise_ovrl@5'] = {nz: nanmean([r.get('ovrl') for r in rs if r['snr'] == 5 and r['noise'] == nz])
                                for nz in sorted({r['noise'] for r in rs})}
        a['by_noise_sig@5'] = {nz: nanmean([r.get('sig') for r in rs if r['snr'] == 5 and r['noise'] == nz])
                               for nz in sorted({r['noise'] for r in rs})}
        a['dnsmos_errors'] = sorted({r['dnsmos_err'] for r in rs if 'dnsmos_err' in r})[:3]
        for k in ('pesq', 'stoi', 'sig', 'ovrl', 'resid_out_db', 'speech_gain_db'):
            for snr in (10, 15, 20):
                a[f'bg_{k}@{snr}'] = nanmean([r.get(k) for r in ex if r['noise'] == 'bgvoice' and r['snr'] == snr])
            a[f'low_{k}'] = nanmean([r.get(k) for r in ex if r['noise'] == 'lowfan'])
        agg[c] = a

    json.dump(dict(cpu=cpu_model, node=node_v, summary=agg, rows=rows, sources=sources),
              open(f'{R}/results.json', 'w'), indent=1)

    f = lambda v, d=2: '—' if v is None or (isinstance(v, float) and np.isnan(v)) else f'{v:.{d}f}'
    L = [f'# Bando voice-bench results', '', f'Timing CPU (GitHub runner): {cpu_model} — Node {node_v}',
         f'{len(FILES)} noisy files (6 clips x 6 fan/AC noises x SNR 0/5/10 dB), 48 kHz mono.', '',
         '## Quality (mean over all files; SI-SDRi split by input SNR)', '',
         '| config | SI-SDRi 0/5/10 dB (APM-matched ref) | SI-SDRi vs raw clean | PESQ-WB | STOI | DNSMOS SIG | BAK | OVRL | pause noise dB (vs own speech) | lag ms | CPU ms/10ms | worst 128-blk ms | flags |',
         '|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    for c, a in agg.items():
        flags = []
        if a['silent']: flags.append(f"SILENT x{a['silent']}")
        if a['passthrough']: flags.append(f"PASSTHROUGH x{a['passthrough']}")
        if a['dnsmos_errors']: flags.append('dnsmos err')
        L.append(f"| **{c}** | {f(a['sisdr_i_ref@0'],1)} / {f(a['sisdr_i_ref@5'],1)} / {f(a['sisdr_i_ref@10'],1)} | {f(a['sisdr_i'],1)} | {f(a['pesq'])} | {f(a['stoi'],3)} | "
                 f"{f(a['sig'])} | {f(a['bak'])} | {f(a['ovrl'])} | {f(a['resid_out_db'],1)} | {f(a['lag_ms'],1)} | {f(a['cpu_ms_per_10ms'],3)} | "
                 f"{f(a['worst_block_ms'],2)} | {' '.join(flags)} |")
    L += ['', '## What each config is', ''] + [f'- **{c}**: {a["desc"]}' for c, a in agg.items()]
    noises = sorted(next(iter(agg.values()))['by_noise_ovrl@5'])
    L += ['', '## DNSMOS OVRL (SIG in brackets) per noise, SNR 5 dB', '', '| config | ' + ' | '.join(noises) + ' |', '|---|' + '---|' * len(noises)]
    for c, a in agg.items():
        L.append(f'| {c} | ' + ' | '.join(f"{f(a['by_noise_ovrl@5'][nz])} ({f(a['by_noise_sig@5'][nz])})" for nz in noises) + ' |')
    L += ['', '## PESQ / DNSMOS OVRL by input SNR', '', '| config | PESQ 0/5/10 | OVRL 0/5/10 | pause noise dB 0/5/10 |', '|---|---|---|---|']
    for c, a in agg.items():
        L.append(f"| {c} | {f(a['pesq@0'])} / {f(a['pesq@5'])} / {f(a['pesq@10'])} | {f(a['ovrl@0'])} / {f(a['ovrl@5'])} / {f(a['ovrl@10'])} | "
                 f"{f(a['resid_out_db@0'],1)} / {f(a['resid_out_db@5'],1)} / {f(a['resid_out_db@10'],1)} |")
    L += ['', '## Background voice (another person 10/15/20 dB under the speaker) and a quiet mic (-20 dB, PC fan SNR 10)', '',
          "pause dB = the background voice left in the speaker's pauses, relative to the speaker in the output (lower = less leak). "
          'PESQ/STOI/SIG judge the speaker (higher = the speaker kept intact).', '',
          '| config | pause dB bg 10/15/20 | PESQ bg 10/15/20 | STOI bg 10/15/20 | SIG bg 10/15/20 | quiet mic: PESQ | STOI | out level dB | pause dB |', '|---|---|---|---|---|---|---|---|---|']
    for c, a in agg.items():
        if np.isnan(a.get('bg_pesq@15', float('nan'))) and np.isnan(a.get('low_pesq', float('nan'))): continue
        L.append(f"| {c} | {f(a['bg_resid_out_db@10'],1)} / {f(a['bg_resid_out_db@15'],1)} / {f(a['bg_resid_out_db@20'],1)} | "
                 f"{f(a['bg_pesq@10'])} / {f(a['bg_pesq@15'])} / {f(a['bg_pesq@20'])} | {f(a['bg_stoi@10'],3)} / {f(a['bg_stoi@15'],3)} / {f(a['bg_stoi@20'],3)} | "
                 f"{f(a['bg_sig@10'])} / {f(a['bg_sig@15'])} / {f(a['bg_sig@20'])} | {f(a['low_pesq'])} | {f(a['low_stoi'],3)} | {f(a['low_speech_gain_db'],1)} | {f(a['low_resid_out_db'],1)} |")
    L += ['', '## CPU per stage (runner CPU, one thread)', '', '| config | stage | ms per 10 ms (mean) | p99 128-block ms | worst 128-block ms |', '|---|---|---|---|---|']
    for c, a in agg.items():
        for s in a['timing']:
            L.append(f"| {c} | {s['stage']} | {f(s['ms_per_10ms'],4)} | {f(s.get('p99_block_ms', s.get('p99_ms_per_10ms')),3)} | {f(s.get('worst_block_ms', s.get('worst_ms_per_10ms')),3)} |")
    # diagnostics
    L += ['', '## Diagnostics', '', 'Clean speech through the WebRTC APM linear path (should be ~transparent; SI-SDR vs raw clean, higher = more transparent):', '']
    L += diag or []
    L += ['', 'Soft-gate open fraction (gate should be open about as often as speech is present, plus hold):', '']
    for c, a in agg.items():
        if not np.isnan(a.get('gate_open', float('nan'))):
            L.append(f"- {c}: open {a['gate_open'] * 100:.0f}% of the time, speech present {a['speech_frac'] * 100:.0f}%; "
                     f"open at SNR 0/5/10: {a['gate_open@0'] * 100:.0f}/{a['gate_open@5'] * 100:.0f}/{a['gate_open@10'] * 100:.0f}%")
    L += ['', 'Notes: CPU ms/10ms divided by 10 = share of one core. AudioWorklet budget per 128-sample block is 2.667 ms.',
          'WebRTC APM rows are timed per 10 ms frame (worst column = worst 10 ms frame), worklet rows per 128-sample block.',
          'pause noise dB = residual energy in speech pauses relative to the speech level (lower = quieter background).',
          'lag ms = measured delay of the output vs the clean speech (whole chain).']
    open(f'{R}/results.md', 'w').write('\n'.join(L) + '\n')
    print(open(f'{R}/results.md').read())
