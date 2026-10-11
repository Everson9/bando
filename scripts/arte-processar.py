"""Turns the raw generated images (scripts/arte-assets.json, under assets/jogo-luta/) into game-ready files under
assets/jogo-luta/final/ (plan .specs/planos/jogo-luta.md).

- bg (stages, screens): WebP, quality 85, same size.
- sprite / prop (texts, HUD, portraits, props): magenta keyed out, trimmed to the content + 8 px, WebP with alpha.
- sheet (3x2 effects): cut into 6 cells of 512x512; magenta keyed out, or for light effects (fundo = preto) the
  brightness becomes alpha (black = transparent) so they can be drawn with additive blending; WebP with alpha.
  hud-icones is a sheet too (6 icons).
Only re-processes files whose source is newer than the output.

Usage: python scripts/arte-processar.py [<id prefix>...]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from importlib import import_module  # noqa: E402
key_out = import_module('arte-recortar').key_out  # same magenta keying as the fighters

OUT = ROOT / 'assets' / 'jogo-luta' / 'final'


def black_to_alpha(cell):
    a = np.asarray(cell.convert('RGB')).astype(np.float32)
    alpha = a.max(axis=2)
    alpha = np.clip((alpha - 40) * (255 / 200), 0, 255)            # crush the dark haze (generator leaves ~20-35)
    safe = np.maximum(alpha, 1)[..., None] / 255
    rgb = np.clip(a / safe, 0, 255)                                 # un-premultiply so colors stay bright
    return np.dstack([rgb, alpha]).astype(np.uint8)


def dark_to_alpha(cell):
    """Opaque art the generator drew over a dark or glowing background instead of magenta: the background is
    grown from the cell's border through smooth color steps (a glow is a gradient), and stops at the drawing's
    outlines, which are sharp edges."""
    a = np.asarray(cell.convert('RGB')).astype(np.int16)
    h, w, _ = a.shape
    fundo = np.zeros((h, w), bool)
    fundo[0, :] = fundo[-1, :] = True; fundo[:, 0] = fundo[:, -1] = True
    def passo(dst, src, adst, asrc):
        return src & (np.abs(adst - asrc).sum(axis=2) < 24)
    while True:
        g = fundo.copy()
        g[1:, :] |= passo(g[1:, :], fundo[:-1, :], a[1:, :], a[:-1, :])
        g[:-1, :] |= passo(g[:-1, :], fundo[1:, :], a[:-1, :], a[1:, :])
        g[:, 1:] |= passo(g[:, 1:], fundo[:, :-1], a[:, 1:], a[:, :-1])
        g[:, :-1] |= passo(g[:, :-1], fundo[:, 1:], a[:, :-1], a[:, 1:])
        if (g == fundo).all():
            break
        fundo = g
    alpha = np.where(fundo, 0, 255).astype(np.uint8)
    return np.dstack([a.astype(np.uint8), alpha])


def trim(rgba, pad=8):
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    if len(ys) == 0:
        return rgba
    y0, y1 = max(0, ys.min() - pad), min(rgba.shape[0], ys.max() + 1 + pad)
    x0, x1 = max(0, xs.min() - pad), min(rgba.shape[1], xs.max() + 1 + pad)
    return rgba[y0:y1, x0:x1]


def novo(src, dst):
    return not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime


def processar(it):
    src = ROOT / it['dest']
    if not src.exists():
        return 'falta'
    rel = Path(it['dest']).relative_to('assets/jogo-luta')
    kind = it['kind']
    if kind == 'bg':
        dst = (OUT / rel).with_suffix('.webp')
        if not novo(src, dst):
            return 'ok'
        dst.parent.mkdir(parents=True, exist_ok=True)
        Image.open(src).convert('RGB').save(dst, 'WEBP', quality=85, method=6)
        return 'feito'
    if kind in ('sprite', 'prop'):
        dst = (OUT / rel).with_suffix('.webp')
        if not novo(src, dst):
            return 'ok'
        dst.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(trim(key_out(Image.open(src)))).save(dst, 'WEBP', quality=90, method=6)
        return 'feito'
    # sheet: 6 cells
    folder = OUT / rel.with_suffix('')
    first = folder / f'{folder.name}_01.webp'
    if not novo(src, first):
        return 'ok'
    folder.mkdir(parents=True, exist_ok=True)
    im = Image.open(src)
    w, h = im.size
    cw, ch = w / 3, h / 2
    for i in range(6):
        c, r = i % 3, i // 3
        cell = im.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))).resize((512, 512), Image.LANCZOS)
        fundo = it.get('fundo')
        rgba = black_to_alpha(cell) if fundo == 'preto' else dark_to_alpha(cell) if fundo == 'escuro' else key_out(cell)
        Image.fromarray(rgba).save(folder / f'{folder.name}_{i + 1:02d}.webp', 'WEBP', quality=88, method=6)
    return 'feito'


def main():
    items = json.loads((ROOT / 'scripts' / 'arte-assets.json').read_text(encoding='utf-8'))
    want = sys.argv[1:]
    cont = {}
    for it in items:
        if want and not any(it['id'].startswith(w) for w in want):
            continue
        r = processar(it)
        cont[r] = cont.get(r, 0) + 1
        if r == 'falta':
            print('falta', it['id'])
    size = sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file()) / 1e6 if OUT.exists() else 0
    print(cont, f'final/ = {size:.1f} MB')


main()
