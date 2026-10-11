"""Packs each fighter's frames into WebP atlas pages for the game (plan .specs/planos/jogo-luta.md).

Every 512x512 frame is trimmed to its opaque pixels, scaled to 75% and packed (shelf packing) into pages of at
most 4096x4096. The JSON keeps, per action and frame, the page, the rectangle and the offset of the trimmed
rectangle relative to the frame's pivot (256, 480), in original 512-frame pixels, so the game draws it exactly
where the full frame would have been.

Usage: python scripts/luta-atlas.py <slug> [<slug>...]
Output: assets/jogo-luta/final/personagens/<slug>/atlas-<n>.webp + atlas.json
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'personagens'
OUT = ROOT / 'assets' / 'jogo-luta' / 'final' / 'personagens'
ESCALA = 0.75
PAGINA = 4096
PAD = 2


def acoes(slug):
    return sorted(d.name for d in (SRC / slug).iterdir() if d.is_dir() and d.name not in ('folhas', 'logs'))


def build(slug):
    itens = []
    for acao in acoes(slug):
        for n in range(1, 7):
            f = SRC / slug / acao / f'{slug}_{acao}_{n:02d}.png'
            im = Image.open(f).convert('RGBA')
            a = np.asarray(im)[..., 3]
            ys, xs = np.nonzero(a > 4)
            if len(ys) == 0:
                x0 = y0 = 0; x1 = y1 = 1
            else:
                x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            corte = im.crop((x0, y0, x1, y1))
            w, h = max(1, round((x1 - x0) * ESCALA)), max(1, round((y1 - y0) * ESCALA))
            itens.append({'acao': acao, 'i': n - 1, 'img': corte.resize((w, h), Image.LANCZOS), 'ox': int(x0 - 256), 'oy': int(y0 - 480), 'ow': int(x1 - x0), 'oh': int(y1 - y0)})
    # shelf packing, tallest first
    itens.sort(key=lambda t: -t['img'].height)
    paginas, x, y, prat = [[]], 0, 0, 0
    for t in itens:
        w, h = t['img'].size
        if x + w + PAD > PAGINA:
            x, y, prat = 0, y + prat + PAD, 0
        if y + h + PAD > PAGINA:
            paginas.append([]); x, y, prat = 0, 0, 0
        t['p'], t['x'], t['y'] = len(paginas) - 1, x, y
        paginas[-1].append(t)
        x += w + PAD; prat = max(prat, h)
    dst = OUT / slug
    dst.mkdir(parents=True, exist_ok=True)
    for old in dst.glob('atlas-*.webp'):
        old.unlink()
    total = 0
    for p, lst in enumerate(paginas):
        W = max(t['x'] + t['img'].width for t in lst)
        H = max(t['y'] + t['img'].height for t in lst)
        page = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        for t in lst:
            page.paste(t['img'], (t['x'], t['y']))
        fp = dst / f'atlas-{p}.webp'
        page.save(fp, 'WEBP', quality=86, method=4)
        total += fp.stat().st_size
    quadros = {}
    for t in itens:
        quadros.setdefault(t['acao'], [None] * 6)[t['i']] = [t['p'], t['x'], t['y'], t['img'].width, t['img'].height, t['ox'], t['oy'], t['ow'], t['oh']]
    meta = {'slug': slug, 'paginas': len(paginas), 'quadros': quadros}
    (dst / 'atlas.json').write_text(json.dumps(meta, separators=(',', ':')), encoding='utf-8')
    print(f'{slug}: {len(itens)} quadros, {len(paginas)} página(s), {total / 1e6:.2f} MB')


for s in sys.argv[1:]:
    build(s)
