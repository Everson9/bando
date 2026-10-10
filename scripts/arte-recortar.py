"""Cut animation sheets into game frames.

Each sheet in assets/personagens/<slug>/folhas/<acao>.png is a 3x2 grid (1536x1024, 512x512 cells).
For every cell: magenta background becomes transparent (with despill on the edges), the figure is
scaled by one factor per character (taken from the idle sheet) and placed on a 512x512 canvas with
the sheet's ground line at y=480 and the feet centered at x=256.

Usage: python scripts/arte-recortar.py <slug> [<slug>...]     (no slug = every character)
Output: assets/personagens/<slug>/<acao>/<slug>_<acao>_01.png ... _06.png
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent / 'assets' / 'personagens'
COLS, ROWS = 3, 2
FRAME = 512
GROUND_Y = 480
HEIGHT = {'balestrin': 420, 'peter-griffin': 420, 'bob-esponja': 300}
DEFAULT_HEIGHT = 380


def key_out(cell):
    """RGBA array with magenta removed and magenta fringe despilled."""
    a = np.asarray(cell.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # How magenta a pixel is: red and blue high, green low.
    magenta = np.clip((np.minimum(r, b) - g) / 255.0, 0, 1)
    alpha = np.clip((0.75 - magenta) / 0.35, 0, 1)
    # Edge pixels keep a magenta tint from anti-aliasing: pull red/blue down to green there.
    spill = np.maximum(np.minimum(r, b) - g, 0) * (alpha < 1)
    # Drop specks and slivers of neighbouring frames: keep blobs at least 3% the size of the biggest one.
    labels, n = ndimage.label(alpha > 0.1)
    if n > 1:
        sizes = ndimage.sum(np.ones_like(alpha), labels, range(1, n + 1))
        # Blobs touching the cell border are slivers of the next frame (a shoe tip from the row above),
        # so they need to be bigger (15% of the biggest) to stay.
        edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
        on_edge = np.isin(np.arange(1, n + 1), edge)
        big = sizes == sizes.max()
        ok = big | (sizes >= sizes.max() * np.where(on_edge, 0.15, 0.03))
        keep = np.isin(labels, 1 + np.nonzero(ok)[0])
        alpha = alpha * keep
    return np.dstack([r - spill, g, b - spill, alpha * 255]).clip(0, 255).astype(np.uint8)


def bbox(rgba):
    ys, xs = np.nonzero(rgba[..., 3] > 32)
    if len(ys) == 0:
        return None
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def feet_x(rgba, box):
    """Horizontal center of the lowest 8% of the figure (where the feet are)."""
    x0, y0, x1, y1 = box
    band = rgba[max(y1 - max(int((y1 - y0) * 0.08), 4), y0):y1, x0:x1, 3] > 32
    xs = np.nonzero(band)[1]
    return x0 + (xs.mean() if len(xs) else (x1 - x0) / 2)


def cells(sheet):
    w, h = sheet.size
    cw, ch = w / COLS, h / ROWS
    for i in range(COLS * ROWS):
        c, r = i % COLS, i // COLS
        yield sheet.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))


def character_scale(slug, folhas):
    """One scale per character, so frames don't jump in size between actions."""
    ref = folhas / 'idle.png'
    if not ref.exists():
        return 1.0
    heights = []
    for cell in cells(Image.open(ref)):
        box = bbox(key_out(cell))
        if box:
            heights.append(box[3] - box[1])
    if not heights:
        return 1.0
    return HEIGHT.get(slug, DEFAULT_HEIGHT) / float(np.median(heights))


def cut(slug):
    folhas = ROOT / slug / 'folhas'
    sheets = sorted(folhas.glob('*.png')) if folhas.exists() else []
    if not sheets:
        print(f'{slug}: sem folhas em {folhas}')
        return
    scale = character_scale(slug, folhas)
    for sheet_path in sheets:
        acao = sheet_path.stem
        frames = []
        for cell in cells(Image.open(sheet_path)):
            rgba = key_out(cell)
            frames.append((rgba, bbox(rgba)))
        boxes = [b for _, b in frames if b]
        if not boxes:
            print(f'{slug}/{acao}: folha vazia')
            continue
        ground = max(b[3] for b in boxes)  # lowest foot in the sheet = the floor
        out_dir = ROOT / slug / acao
        out_dir.mkdir(parents=True, exist_ok=True)
        for n, (rgba, box) in enumerate(frames, 1):
            canvas = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
            if box:
                x0, y0, x1, y1 = box
                fig = Image.fromarray(rgba).crop(box)
                fig = fig.resize((max(1, round(fig.width * scale)), max(1, round(fig.height * scale))), Image.LANCZOS)
                fx = (feet_x(rgba, box) - x0) * scale
                # Feet at the center, unless that pushes a wide pose (flying back, lying down) off the canvas.
                left = min(max(round(FRAME / 2 - fx), 0), max(FRAME - fig.width, 0))
                top = round(GROUND_Y - (ground - y0) * scale)
                canvas.paste(fig, (left, top), fig)  # paste accepts negative offsets and clips
            canvas.save(out_dir / f'{slug}_{acao}_{n:02d}.png')
        print(f'{slug}/{acao}: {len(frames)} quadros')


if __name__ == '__main__':
    slugs = sys.argv[1:] or sorted(p.name for p in ROOT.iterdir() if p.is_dir())
    for s in slugs:
        cut(s)
