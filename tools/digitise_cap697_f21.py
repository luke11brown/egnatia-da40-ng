#!/usr/bin/env python3
"""Digitise CAP 697 SEP1 Figure 2.1 (time, fuel and distance to climb) from the PDF's own vector paths (page index 16).
Upright mapping as the CAP 698 figures: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
OAT -> pressure-altitude curves (SL is the panel's bottom edge) -> across to the initial-mass curves ->
down to the three scales. Time is linear; the fuel and distance scales are not, so they are read
from their own tick marks (piecewise linear).
Run: python3 tools/digitise_cap697_f21.py <CAP697.pdf>"""
import json, sys, pathlib
import pymupdf as fitz

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
X_MIN, X_MAX, Y_MIN, Y_MAX = 82.0, 517.0, 93.4, 735.0
def P(x, y): return [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]
def bez(s, n=32):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out
doc = fitz.open(PDF); pg = doc[16]; dr = pg.get_drawings()
main = [d for d in dr if round(d.get('width') or 0, 2) == 0.8 and len(d['items']) == 13]
ticks = [d for d in dr if len(d['items']) == 44]
assert len(main) == 1 and len(ticks) == 1
items = main[0]['items']
curves = [bez([[p.x, p.y] for p in it[1:5]]) for it in items if it[0] == 'c']
pa = curves[:8]          # 16,000 ... 2,000 ft
mass = curves[8:]        # 2,600, 3,000, 3,400, 3,650 lb
assert all(max(p[1] for p in c) > 400 for c in pa) and all(max(p[1] for p in c) < 300 for c in mass)
SL_X = 410.7             # panel bottom edge = sea level = zero time
# OAT axis: least squares over the printed labels
words = [w for w in pg.get_text('words')]
def fit(pts):
    n = len(pts); sx = sum(v for v, _ in pts); sy = sum(c for _, c in pts)
    sxx = sum(v*v for v, _ in pts); sxy = sum(v*c for v, c in pts)
    b = (n*sxy - sx*sy) / (n*sxx - sx*sx); return (sy - b*sx) / n, b, n
num = lambda t: t.replace(',', '').lstrip('-').isdigit()
oat = fit([(int(w[4]), (w[1]+w[3])/2) for w in words if num(w[4]) and 415 < (w[0]+w[2])/2 < 425 and (w[1]+w[3])/2 > 380])
time = fit([(int(w[4]), (w[1]+w[3])/2) for w in words if num(w[4]) and 415 < (w[0]+w[2])/2 < 425 and (w[1]+w[3])/2 < 300])
print('oat fit', oat, 'time fit', time)
# fuel and distance: major ticks (long, 9.4 pt) in each column, bottom (0) upwards
major = lambda x0: sorted({round(it[1].y, 1) for it in ticks[0]['items'] if it[0] == 'l' and abs(min(it[1].x, it[2].x) - x0) < 1 and abs(it[1].x - it[2].x) > 8 and abs(it[1].y - it[2].y) < 0.5}, reverse=True)
fuel_y = major(446.0); dist_y = major(485.3)
print('fuel ticks', len(fuel_y), 'distance ticks', len(dist_y))
assert len(fuel_y) == 12 and len(dist_y) == 9
ax = lambda f, v0, v1: {"px0": P(0, f[0] + f[1]*v0)[0], "v0": v0, "px1": P(0, f[0] + f[1]*v1)[0], "v1": v1}
model = {
    "id": "cap697_fig21", "title": "CAP 697, SEP1, Figure 2.1: time, fuel and distance to climb",
    "image": "charts/cap697_fig21.png",
    "credit": "© Civil Aviation Authority. CAP 697, Section 2 (SEP1), Figure 2.1. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "oat": ax(oat, -50, 60), "time": ax(time, 0, 40),
    "fuel": [[P(0, y)[0], v] for v, y in enumerate(fuel_y)],
    "distance": [[P(0, y)[0], 10 * v] for v, y in enumerate(dist_y)],
    "slY": P(SL_X, 0)[1], "scaleY": P(494.7, 0)[1],
    "paCurves": [{"pa": 0, "pts": [P(SL_X, 680), P(SL_X, 380)]}] + [{"pa": v, "pts": [P(x, y) for x, y in c]} for v, c in zip(range(2000, 16001, 2000), reversed(pa))],
    "massCurves": [{"mass": m, "pts": [P(x, y) for x, y in c]} for m, c in zip([2600, 3000, 3400, 3650], mass)],
}
(ROOT / "src/data/charts/cap697_fig21.json").write_text(json.dumps(model))
from PIL import Image
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
im.save(ROOT / "public/charts/cap697_fig21.png", optimize=True)
print("ok", model["size"], im.size)
