#!/usr/bin/env python3
"""Digitise CAP 698 SEP1 Figure 2.3 (climb) from the PDF's own vector paths (page index 20).
Upright mapping as the other CAP 698 figures: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Panels, left to right: OAT -> pressure-altitude lines; mass (reference 3650 lb) -> rate of climb scale;
gradient panel: reference line at TAS 140 kt, guides to the TAS, gradient scale on the right edge (TAS 90 kt).
Axes are least-squares fits over the printed tick labels.
Run: python3 tools/digitise_cap698_f23.py <CAP698.pdf>"""
import json, sys, pathlib
import pymupdf as fitz

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
X_MIN, X_MAX, Y_MIN, Y_MAX = 75.0, 520.0, 100.0, 725.0
def P(x, y): return [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]
def bez(s, n=24):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out
doc = fitz.open(PDF); pg = doc[20]; dr = pg.get_drawings()
grp = [d for d in dr if round(d.get('width') or 0, 2) == 0.75 and len(d['items']) == 32]
assert len(grp) == 1
segs = []
for it in grp[0]['items']:
    if it[0] == 'l': segs.append([[it[1].x, it[1].y], [it[2].x, it[2].y]])
    elif it[0] == 'c': segs.append(bez([[p.x, p.y] for p in it[1:5]]))

MASS_REF_Y, GRAD_REF_Y, GRAD_EDGE_Y = 828 / -2 + 842, 1298 / -2 + 842, 1440 / -2 + 842   # page y of the panel edges
ymin = lambda s: min(p[1] for p in s); ymax = lambda s: max(p[1] for p in s)
pa_isa = [s for s in segs if ymin(s) > 440 and abs(s[0][1] - s[-1][1]) > 1]            # OAT panel lines
mass_ref = [s for s in segs if abs(s[0][1] - s[-1][1]) < 1]
mass = [s for s in segs if MASS_REF_Y - 1 <= ymax(s) <= MASS_REF_Y + 1 and ymin(s) > GRAD_REF_Y + 5 and abs(s[0][1] - s[-1][1]) > 1]
grad = [s for s in segs if ymax(s) <= GRAD_REF_Y + 1]
def out_from(s, yref): return s if abs(s[0][1] - yref) < abs(s[-1][1] - yref) else s[::-1]
mass = sorted((out_from(s, MASS_REF_Y) for s in mass), key=lambda s: s[0][0])
grad = sorted((out_from(s, GRAD_REF_Y) for s in grad), key=lambda s: s[0][0])
# the ISA line crosses the pressure-altitude lines; it is the one whose ends straddle the others most steeply
def slope(s): return (s[-1][0] - s[0][0]) / (s[-1][1] - s[0][1])
isa = max(pa_isa, key=lambda s: abs(slope(s)))
pa = [s for s in pa_isa if s is not isa]
# order the pressure-altitude lines: at a given OAT, SL gives the highest rate of climb (smallest page x)
def x_at(s, y):
    (x0, y0), (x1, y1) = s[0], s[-1]
    return x0 + (y - y0) / (y1 - y0) * (x1 - x0)
pa.sort(key=lambda s: x_at(s, 600))
print('counts pa, mass, grad, ref:', len(pa), len(mass), len(grad), len(mass_ref))
assert (len(pa), len(mass), len(grad)) == (9, 8, 13), (len(pa), len(mass), len(grad))

words = pg.get_text('words')
def fit(vals, xlo, xhi, ylo, yhi, use):
    pts = []
    for w in words:
        x0, y0, x1, y1, t = w[:5]; t2 = t.replace(',', '')
        cx, cy = (x0+x1)/2, (y0+y1)/2
        if t2.lstrip('-').isdigit() and int(t2) in vals and xlo <= cx <= xhi and ylo <= cy <= yhi:
            pts.append((int(t2), cy if use == 'y' else cx))
    n = len(pts); sx = sum(v for v, _ in pts); sy = sum(c for _, c in pts)
    sxx = sum(v*v for v, _ in pts); sxy = sum(v*c for v, c in pts)
    b = (n*sxy - sx*sy) / (n*sxx - sx*sx); a = (sy - b*sx) / n
    return a, b, n
oat = fit(range(-50, 61, 10), 490, 510, 440, 690, 'y')
ms = fit(range(2600, 3601, 200), 490, 510, 200, 440, 'y')
roc = fit(range(0, 1401, 100), 200, 500, 190, 220, 'x')
tas = fit(range(90, 141, 10), 485, 510, 110, 205, 'y')
grd = fit(range(1, 15), 80, 470, 100, 120, 'x')
print('fits', oat, ms, roc, tas, grd)
print('mass ref 3650 lb at page y', ms[0] + ms[1]*3650, 'drawn at', MASS_REF_Y)
print('TAS 140 at page y', tas[0] + tas[1]*140, 'ref drawn at', GRAD_REF_Y, '; TAS 90 at', tas[0] + tas[1]*90, 'edge', GRAD_EDGE_Y)
def ax_y(f, v0, v1): a, b, _ = f; return {"px0": P(0, a + b*v0)[0], "v0": v0, "px1": P(0, a + b*v1)[0], "v1": v1}
def ax_x(f, v0, v1): a, b, _ = f; return {"py0": P(a + b*v0, 0)[1], "v0": v0, "py1": P(a + b*v1, 0)[1], "v1": v1}
pl = lambda s: [P(x, y) for x, y in s]
model = {
    "id": "cap698_fig23", "title": "CAP 698, SEP1, Figure 2.3: climb",
    "image": "charts/cap698_fig23.png",
    "credit": "© Civil Aviation Authority. CAP 698, Section 2 (SEP1), Figure 2.3. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "oat": ax_y(oat, -50, 60), "mass": ax_y(ms, 3650, 2600), "tas": ax_y(tas, 140, 90),
    "roc": ax_x(roc, 0, 1400), "gradient": ax_x(grd, 1, 14),
    "massRefX": P(0, MASS_REF_Y)[0], "rocAxisX": P(0, roc[0])[0] if False else P(0, GRAD_REF_Y + 26.5)[0],
    "gradRefX": P(0, GRAD_REF_Y)[0], "gradEdgeX": P(0, GRAD_EDGE_Y)[0],
    "paCurves": [{"pa": v, "pts": pl(s)} for v, s in zip(range(0, 16001, 2000), pa)],
    "massGuides": [pl(s) for s in mass], "gradGuides": [pl(s) for s in grad],
}
(ROOT / "src/data/charts/cap698_fig23.json").write_text(json.dumps(model))
from PIL import Image
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
im.save(ROOT / "public/charts/cap698_fig23.png", optimize=True)
print("ok", model["size"], im.size)
