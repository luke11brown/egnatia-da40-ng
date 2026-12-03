#!/usr/bin/env python3
"""Digitise CAP 698 SEP1 Figure 2.4 (landing) from the PDF's own vector paths (page index 23).
Same schema and image mapping as digitise_cap698_f21.py: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Writes src/data/charts/cap698_fig24.json and public/charts/cap698_fig24.png.
Run: python3 tools/digitise_cap698_f24.py <CAP698.pdf>"""
import json, sys, pathlib
import pymupdf as fitz

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
X_MIN, X_MAX, Y_MIN, Y_MAX = 95.0, 500.0, 85.0, 740.0

def P(x, y):
    return [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]

def bez(s, n=24):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out

doc = fitz.open(PDF); pg = doc[23]; dr = pg.get_drawings()
def segs_of(d):
    out = []
    for it in d['items']:
        if it[0] == 'l': out.append([[it[1].x, it[1].y], [it[2].x, it[2].y]])
        elif it[0] == 'c': out.append(bez([[p.x, p.y] for p in it[1:5]]))
    return out
def pick(width, n, ylo, yhi):
    c = [d for d in dr if round(d.get('width') or 0, 2) == width and len(d['items']) == n
         and d['rect'].y0 >= ylo - 1 and d['rect'].y1 <= yhi + 1]
    assert len(c) == 1, (width, n, len(c)); return segs_of(c[0])

obst_g = pick(0.72, 8, 122, 186)            # obstacle guides
wind_g = pick(0.96, 10, 247, 489)           # wind ref, mass ref, head + tail guides
mix    = pick(0.72, 14, 311, 572)           # mass guides (2 segments each) + pressure-altitude lines

def out_from(s, yref):                      # orient a polyline so it starts at the reference line (page y = yref)
    return s if abs(s[0][1] - yref) < abs(s[-1][1] - yref) else s[::-1]

# obstacle guides: start at the obstacle reference line (page y 185.0)
obst = sorted((out_from(s, 185.0) for s in obst_g), key=lambda s: s[0][0])
# wind: drop the two vertical reference lines; head guides go to 30 kt (page y ~206), tail guides stop near 10 kt
wl = [s for s in wind_g if abs(s[0][1] - s[-1][1]) > 1]
wl = [out_from(s, 268.6) for s in wl]
head = sorted((s for s in wl if s[-1][1] < 215), key=lambda s: s[0][0])
tail = sorted((s for s in wl if s[-1][1] >= 215), key=lambda s: s[0][0])
# mass guides: pairs of segments in y 311..488, joined
ms = [out_from(s, 488.0) for s in mix if max(p[1] for p in s) <= 489]
starts = [s for s in ms if abs(s[0][1] - 488.0) < 2]
mass = []
for a in starts:
    b = min((s for s in ms if s is not a), key=lambda s: abs(s[0][0] - a[-1][0]) + abs(s[0][1] - a[-1][1]))
    mass.append(a + b[1:])
mass.sort(key=lambda s: s[0][0])
# pressure-altitude lines: the six long lines in y 529..572; SL is the lowest (largest page x)
pa = [s for s in mix if max(p[1] for p in s) > 489]
pa = sorted(pa, key=lambda s: -max(p[0] for p in s))
assert (len(obst), len(head), len(tail), len(mass), len(pa)) == (8, 4, 4, 4, 6), (len(obst), len(head), len(tail), len(mass), len(pa))

# Axes, page pt (grid every 41.77 pt). Distance: x 456.7 = 0 ft, x 206.1 = 3000 ft.
DIST0, DIST3000 = 456.7, 206.1
OAT_A, OAT_B = (728.1, -40.0), (540.1, 50.0)
MASS_A, MASS_B = (488.0, 3650.0), (310.5, 2800.0)
WIND_A, WIND_B = (268.6, 0.0), (206.1, 30.0)
OBS_A, OBS_B = (185.0, 0.0), (122.6, 50.0)
def lin(a, b):
    (ya, va), (yb, vb) = a, b
    return {"px0": P(0, ya)[0], "v0": va, "px1": P(0, yb)[0], "v1": vb}
pl = lambda s: [P(x, y) for x, y in s]
model = {
    "id": "cap698_fig24",
    "title": "CAP 698, SEP1, Figure 2.4: landing",
    "image": "charts/cap698_fig24.png",
    "credit": "© Civil Aviation Authority. CAP 698, Section 2 (SEP1), Figure 2.4. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "distance": {"py0": P(DIST0, 0)[1], "v0": 0, "py1": P(DIST3000, 0)[1], "v1": 3000},
    "oat": lin(OAT_A, OAT_B), "mass": lin(MASS_A, MASS_B), "wind": lin(WIND_A, WIND_B), "obstacle": lin(OBS_A, OBS_B),
    "massRef": 3650,
    "paCurves": [{"pa": v, "pts": pl(s)} for v, s in zip([0, 2000, 4000, 6000, 8000, 10000], pa)],
    "massGuides": [pl(s) for s in mass], "headGuides": [pl(s) for s in head],
    "tailGuides": [pl(s) for s in tail], "obstacleGuides": [pl(s) for s in obst],
}
(ROOT / "src/data/charts/cap698_fig24.json").write_text(json.dumps(model))
from PIL import Image
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
im.save(ROOT / "public/charts/cap698_fig24.png", optimize=True)
print("ok", model["size"], im.size)
