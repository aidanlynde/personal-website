#!/usr/bin/env python3
"""Contact sheets from journey-tools/shots.mjs output: journey-shots/sheet_<variant>.jpg and frame0_vs_photo.jpg."""
import os, sys
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SH = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else 'journey-shots')
STOPS = ['lake', 'shore', 'base', 'ridge', 'summit']

def row(ims, h):
    ims = [i.resize((round(i.width * h / i.height), h), Image.LANCZOS) for i in ims]
    r = Image.new('RGB', (sum(i.width for i in ims) + 10 * (len(ims) - 1), h), (255, 255, 255)); x = 0
    for i in ims: r.paste(i, (x, 0)); x += i.width + 10
    return r

for v in sorted(d for d in os.listdir(SH) if os.path.isdir(os.path.join(SH, d))):
    rows = []
    for size, h in (('phone', 900), ('desktop', 300)):
        fs = [os.path.join(SH, v, size, f'{i}-{n}.png') for i, n in enumerate(STOPS)]
        if all(os.path.exists(f) for f in fs):
            rows.append(row([Image.open(f).convert('RGB') for f in fs], h))
    if not rows: continue
    W = max(r.width for r in rows)
    out = Image.new('RGB', (W, sum(r.height for r in rows) + 10 * (len(rows) - 1)), (255, 255, 255)); y = 0
    for r in rows: out.paste(r, (0, y)); y += r.height + 10
    out.save(os.path.join(SH, f'sheet_{v}.jpg'), quality=88); print(os.path.join(SH, f'sheet_{v}.jpg'))

photo = os.path.join(ROOT, 'journey-handoff/reference/photo_stellisee.jpg')
f0 = [os.path.join(SH, v, 'phone', '0-lake.png') for v in ('A', 'B', 'C')]
if os.path.exists(photo) and all(os.path.exists(f) for f in f0):
    row([Image.open(photo).convert('RGB')] + [Image.open(f).convert('RGB') for f in f0], 1000).save(
        os.path.join(SH, 'frame0_vs_photo.jpg'), quality=90)
    print(os.path.join(SH, 'frame0_vs_photo.jpg'))
