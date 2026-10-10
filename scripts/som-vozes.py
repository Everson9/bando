"""Fighter vocal effects (grunts, pain, shouts), male and female, through edge-tts neural voices + ffmpeg.

No speech: only interjections (effort, pain, jump, knockout, power shout, victory laugh), several takes each,
so the game can pick one at random. Each take is trimmed, compressed and gets a touch of room.
Voices: pt-BR-AntonioNeural (masculino), pt-BR-FranciscaNeural (feminino); plus a deep male variant for the
big fighters (Balestrin, Peter).

Usage: python scripts/som-vozes.py
Output: assets/jogo-luta/som/vozes/<genero>/<tipo>-<n>.ogg
"""
import asyncio
import shutil
import subprocess
import tempfile
from pathlib import Path

import edge_tts

OUT = Path(__file__).resolve().parent.parent / 'assets' / 'jogo-luta' / 'som' / 'vozes'

VOZES = {
    'masculino': ('pt-BR-AntonioNeural', '+0Hz'),
    'masculino-grave': ('pt-BR-AntonioNeural', '-28Hz'),
    'feminino': ('pt-BR-FranciscaNeural', '+0Hz'),
}

# type -> list of (text, rate, extra pitch). Short interjections only.
TIPOS = {
    'esforco':  [('Rá!', '+20%', 0), ('Hã!', '+20%', 0), ('Iá!', '+25%', 2), ('Hup!', '+20%', 0), ('Uff!', '+15%', -2)],
    'golpe-forte': [('Raaá!', '+10%', 0), ('Hiaaá!', '+5%', 2), ('Huáá!', '+10%', -2)],
    'poder':    [('Haaaaaaá!', '-10%', 0), ('Hiyaaaaá!', '-5%', 3), ('Raaaaaah!', '-10%', -2)],
    'dor':      [('Ai!', '+20%', 0), ('Ugh!', '+15%', -2), ('Uh!', '+20%', 0), ('Argh!', '+10%', -1), ('Ah!', '+25%', 2)],
    'dor-forte': [('Aaaah!', '+0%', 0), ('Urgh!', '+5%', -2), ('Uáá!', '+5%', 1)],
    'pulo':     [('Hup!', '+25%', 2), ('Hã!', '+25%', 0), ('Ep!', '+25%', 3)],
    'nocaute':  [('Aaaaaaaaah!', '-20%', 0), ('Nããããão!', '-15%', -1), ('Uuuuugh...', '-25%', -3)],
    'vitoria':  [('Rá rá rá!', '+0%', 0), ('Yeeah!', '+0%', 2), ('Hehe!', '+10%', 1)],
}


async def tts(text, voice, rate, pitch, out):
    await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(out))


def hz(base, extra):
    return f'{int(base.replace("Hz", "")) + extra * 4:+d}Hz'


def process(src, dst):
    # Trim silence on both ends, tighten dynamics, small room, 15 ms fade at the end, normalize.
    af = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,'
          'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,'
          'acompressor=threshold=-20dB:ratio=4:attack=5:release=80:makeup=4,'
          'aecho=0.8:0.6:40|70:0.18|0.10,areverse,afade=t=in:d=0.015,areverse,loudnorm=I=-14:TP=-1.5')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(src), '-af', af, '-ar', '44100', '-ac', '1',
                    '-c:a', 'libvorbis', '-q:a', '5', str(dst)], check=True)


async def main():
    if not shutil.which('ffmpeg'):
        raise SystemExit('ffmpeg não encontrado no PATH')
    n = 0
    with tempfile.TemporaryDirectory() as tmp:
        for genero, (voice, base) in VOZES.items():
            for tipo, takes in TIPOS.items():
                for i, (text, rate, extra) in enumerate(takes, 1):
                    raw = Path(tmp) / f'{genero}-{tipo}-{i}.mp3'
                    dst = OUT / genero / f'{tipo}-{i}.ogg'
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    await tts(text, voice, rate, hz(base, extra), raw)
                    process(raw, dst)
                    n += 1
            print(f'{genero}: ok')
    print(f'{n} vozes em {OUT}')


asyncio.run(main())
