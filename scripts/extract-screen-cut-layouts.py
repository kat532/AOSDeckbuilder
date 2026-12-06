#!/usr/bin/env python3
"""Decorative Screen Panel cut layouts (owner, 6 Dec 2026: product accuracy is the priority).

Models the cut-out layout of RDI's free-form Decorative Screen Panels (Sprig, Sanibel, Freesia, River Rock) from the
product drawings in RDI's 2026 catalog (p. 94 of the print numbering, PDF page 48) so the app draws the pattern the
customer receives. Only the panel's cut geometry is stored (solid intervals per row, as fractions of the panel width);
no catalog image is embedded. Usage:
  python3 scripts/extract-screen-cut-layouts.py <catalog.pdf> > catalog/library-v1.2/rdi-screen-cut-layouts.json
"""
import json, subprocess, sys, tempfile, os
import numpy as np
from PIL import Image

PDF = sys.argv[1]
tmp = tempfile.mkdtemp()
subprocess.run(['pdftoppm', '-f', '48', '-l', '48', '-r', '600', '-png', PDF, os.path.join(tmp, 'p')], check=True)
im = Image.open(os.path.join(tmp, 'p-48.png')).convert('L'); s = im.size[0] / 1840
# swatch boxes on the catalog spread (points at 1840 px width); panel ids; rows sampled across the panel height
SW = {'rdi-screen--sprig-2x4': (612, 339, 794, 436, 112), 'rdi-screen--sanibel-2x4': (108, 470, 290, 566, 112),
      'rdi-screen--freesia-2x4': (612, 470, 794, 566, 112), 'rdi-screen--sanibel-3x6': (251, 818, 433, 914, 160),
      'rdi-screen--river-rock-3x6': (454, 818, 635, 914, 160)}
B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
enc = lambda v: B36[v // 36] + B36[v % 36]
out = {'source': 'RDI 2026 Product Catalog (RDI25-D-520401), Decorative Screen Panels page (print p. 94): product drawings',
       'method': 'Panel outline located from its solid border; each sampled row lists the solid (uncut) intervals as thousandths of the panel width. Geometry only — no image stored.',
       'note': 'Replace with RDI\'s own cut files (DXF/vector) if RDI supplies them.', 'panels': {}}
for pid, (x0, y0, x1, y1, n) in SW.items():
    a = np.array(im.crop(tuple(int(v * s) for v in (x0, y0, x1, y1))))
    dark = a < 128
    rows = np.where(dark.mean(1) > .6)[0]; cols = np.where(dark.mean(0) > .6)[0]
    p = a[rows.min():rows.max() + 1, cols.min():cols.max() + 1]
    h, w = p.shape; lines = []
    for j in range(n + 1):  # rows at band boundaries, top (j=0) to bottom (j=n)
        r = min(h - 1, int(round(j * (h - 1) / n)))
        solid = p[r] < 128; segs = []; k = 0
        while k < w:
            if solid[k]:
                st = k
                while k < w and solid[k]: k += 1
                segs.append((round(st * 1000 / w), round(k * 1000 / w)))
            else: k += 1
        lines.append(''.join(enc(min(999, a_)) + enc(min(1000, b_) if b_ < 1296 else 1295) for a_, b_ in segs))
    out['panels'][pid] = {'rows': n, 'aspect': round(w / h, 3), 'data': '|'.join(lines)}
json.dump(out, sys.stdout, indent=1)
