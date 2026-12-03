#!/usr/bin/env python3
"""Digitise CAP 698 SEP1 Figure 2.2 (take-off distance, flaps approach) from the PDF's own vector paths (page index 18).
Same schema and image mapping as digitise_cap698_f21.py: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Axes from the printed tick labels (least squares over every label).
Run: python3 tools/digitise_cap698_f22.py <CAP698.pdf>"""
import json, sys, pathlib
import pymupdf as fitz

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
X_MIN, X_MAX, Y_MIN, Y_MAX = 75.0, 520.0, 100.0, 729.0
def P(x, y): return [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]
def bez(s, n=24):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out
doc = fitz.open(PDF); pg = doc[18]; dr = pg.get_drawings()
def segs_of(d):
    out = []
    for it in d['items']:
        if it[0] == 'l': out.append([[it[1].x, it[1].y], [it[2].x, it[2].y]])
        elif it[0] == 'c': out.append(bez([[p.x, p.y] for p in it[1:5]]))
    return out
def pick(width, n):
    c = [d for d in dr if round(d.get('width') or 0, 2) == width and len(d['items']) == n]
    assert len(c) == 1, (width, n, len(c)); return segs_of(c[0])

pa_g = pick(0.75, 6)                 # pressure-altitude curves
main = pick(1.0, 31)                 # mass ref + mass guides + obstacle guides + wind guides
MASS_REF_Y, WIND_REF_Y, OBS_REF_Y = 496.9, 293.6, 216.3
def out_from(s, yref): return s if abs(s[0][1] - yref) < abs(s[-1][1] - yref) else s[::-1]
lines = [s for s in main if abs(s[0][1] - s[-1][1]) > 1]                 # drop the vertical mass ref line
mass = sorted((out_from(s, MASS_REF_Y) for s in lines if min(p[1] for p in s) > 320), key=lambda s: s[0][0])
obst = sorted((out_from(s, OBS_REF_Y) for s in lines if max(p[1] for p in s) < 220), key=lambda s: s[0][0])
wind = [out_from(s, WIND_REF_Y) for s in lines if 220 <= min(p[1] for p in s) and max(p[1] for p in s) < 300]
head = sorted((s for s in wind if s[-1][1] < 260), key=lambda s: s[0][0])       # head guides run to 30 kt (y ~236)
tail = sorted((s for s in wind if s[-1][1] >= 260), key=lambda s: s[0][0])
pa = sorted(pa_g, key=lambda s: -max(p[0] for p in s))                           # SL lowest on the image
assert (len(obst), len(head), len(tail), len(mass), len(pa)) == (7, 8, 8, 7, 6), (len(obst), len(head), len(tail), len(mass), len(pa))

# Axes: fit value -> page coordinate from the printed tick labels
words = pg.get_text('words')
def labels(vals, x_lo, x_hi, y_lo, y_hi, axis):
    pts = []
    for w in words:
        x0, y0, x1, y1, t = w[:5]
        t2 = t.replace(',', '')
        if t2.lstrip('-').isdigit() and int(t2) in vals and x_lo <= (x0+x1)/2 <= x_hi and y_lo <= (y0+y1)/2 <= y_hi:
            pts.append((int(t2), (y0+y1)/2 if axis == 'y' else (x0+x1)/2))
    n = len(pts); sx = sum(v for v, _ in pts); sy = sum(c for _, c in pts)
    sxx = sum(v*v for v, _ in pts); sxy = sum(v*c for v, c in pts)
    b = (n*sxy - sx*sy) / (n*sxx - sx*sx); a = (sy - b*sx) / n
    return a, b, n
oat = labels(range(-40, 61, 10), 480, 500, 515, 730, 'y')
ms = labels(range(2800, 3601, 200), 480, 500, 320, 500, 'y')
wd = labels([0, 10, 20, 30], 480, 500, 225, 300, 'y')
ds = labels(range(0, 7001, 1000), 200, 490, 110, 135, 'x')
print('fits (a, b, n):', oat, ms, wd, ds)
def lin_y(fit, v0, v1):
    a, b, _ = fit
    return {"px0": P(0, a + b*v0)[0], "v0": v0, "px1": P(0, a + b*v1)[0], "v1": v1}
pl = lambda s: [P(x, y) for x, y in s]
model = {
    "id": "cap698_fig22",
    "title": "CAP 698, SEP1, Figure 2.2: take-off distance, flaps approach",
    "image": "charts/cap698_fig22.png",
    "credit": "© Civil Aviation Authority. CAP 698, Section 2 (SEP1), Figure 2.2. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "distance": {"py0": P(ds[0], 0)[1], "v0": 0, "py1": P(ds[0] + ds[1]*7000, 0)[1], "v1": 7000},
    "oat": lin_y(oat, -40, 60), "mass": lin_y(ms, 3650, 2800), "wind": lin_y(wd, 0, 30),
    "obstacle": {"px0": P(0, OBS_REF_Y)[0], "v0": 0, "px1": P(0, 139.4)[0], "v1": 50},
    "massRef": 3650,
    "paCurves": [{"pa": v, "pts": pl(s)} for v, s in zip([0, 2000, 4000, 6000, 8000, 10000], pa)],
    "massGuides": [pl(s) for s in mass], "headGuides": [pl(s) for s in head],
    "tailGuides": [pl(s) for s in tail], "obstacleGuides": [pl(s) for s in obst],
}
(ROOT / "src/data/charts/cap698_fig22.json").write_text(json.dumps(model))
from PIL import Image
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
im.save(ROOT / "public/charts/cap698_fig22.png", optimize=True)
print("ok", model["size"], im.size, "mass ref at 3650 lb: page y", ms[0] + ms[1]*3650)
