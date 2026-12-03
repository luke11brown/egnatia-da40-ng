#!/usr/bin/env python3
"""Digitise CAP 697 MEP1 Figure 3.6 (fuel, time and distance to descend, page index 31) from the PDF's own
vector paths. OAT -> up to the pressure-altitude curve (sea level = the panel's bottom edge) -> across to the
fuel, time and distance lines -> down to the one shared scale (0 to 80). Read twice (cruise, destination), subtract.
Upright mapping as the other CAP figures: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Run: python3 tools/digitise_cap697_f36.py <CAP697.pdf>"""
import json, sys, pathlib
import pymupdf as fitz
from PIL import Image

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
X_MIN, X_MAX, Y_MIN, Y_MAX = 77.0, 519.3, 236.2, 739.7      # inside the figure frame (75.7, 234.9, 520.6, 741.0)
P = lambda x, y: [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]

def bez(s, n=32):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out

def fit(pts):
    n = len(pts); sx = sum(v for v, _ in pts); sy = sum(c for _, c in pts)
    sxx = sum(v*v for v, _ in pts); sxy = sum(v*c for v, c in pts)
    b = (n*sxy - sx*sy) / (n*sxx - sx*sx); return (sy - b*sx) / n, b

pg = fitz.open(PDF)[31]
main = [d for d in pg.get_drawings() if round(d.get('width') or 0, 2) == 0.81 and len(d['items']) == 16]
assert len(main) == 1
it = main[0]['items']
assert [i[0] for i in it] == ['c'] * 10 + ['l', 'l'] + ['c'] * 4
seg = lambda i: bez([[p.x, p.y] for p in i[1:5]])
pa_curves = [seg(i) for i in it[:10]] + [seg(it[15])]          # 22,000 ... 4,000, then 2,000
pa_vals = list(range(22000, 3999, -2000)) + [2000]
fuel, time, dist = seg(it[12]), seg(it[13]), seg(it[14])
SL_X = 488.5                                                   # panel bottom = sea level = zero on the scale lines
assert abs(fuel[0][0] - SL_X) < 0.5 and abs(dist[0][0] - SL_X) < 0.5
words = pg.get_text('words')
sgn = lambda t: int(t.replace('+', ''))
isnum = lambda t: t.replace('+', '').lstrip('-').isdigit()
band = [w for w in words if isnum(w[4]) and 494 < w[0] < 497]
oat = fit([(sgn(w[4]), (w[1] + w[3]) / 2) for w in band if (w[1] + w[3]) / 2 > 500])
scl = fit([(sgn(w[4]), (w[1] + w[3]) / 2) for w in band if (w[1] + w[3]) / 2 < 470])
print('oat fit', oat, 'scale fit', scl)
# sanity: the CAP's own example drops (page y 335.8 distance, 412.4 time, 439.2 fuel) read 45, 16, 6
for y, v in ((335.8, 45), (412.4, 16), (439.2, 6)):
    assert abs((y - scl[0]) / scl[1] - v) < 0.3, (y, v)
ax = lambda f, v0, v1: {"px0": P(0, f[0] + f[1] * v0)[0], "v0": v0, "px1": P(0, f[0] + f[1] * v1)[0], "v1": v1}
model = {
    "id": "cap697_fig36", "title": "CAP 697, MEP1, Figure 3.6: fuel, time and distance to descend",
    "image": "charts/cap697_fig36.png",
    "credit": "© Civil Aviation Authority. CAP 697, Section 3 (MEP1), Figure 3.6. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "oat": ax(oat, -40, 40), "scale": ax(scl, 0, 80),
    "slY": P(SL_X, 0)[1],
    "paCurves": [{"pa": 0, "pts": [P(SL_X, 725), P(SL_X, 500)]}] + [{"pa": v, "pts": [P(x, y) for x, y in c]} for v, c in zip(pa_vals, pa_curves)],
    "fuel": [P(x, y) for x, y in fuel], "time": [P(x, y) for x, y in time], "distance": [P(x, y) for x, y in dist],
}
(ROOT / "src/data/charts/cap697_fig36.json").write_text(json.dumps(model))
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
im.save(ROOT / "public/charts/cap697_fig36.png", optimize=True)
print("ok", model["size"], im.size)
