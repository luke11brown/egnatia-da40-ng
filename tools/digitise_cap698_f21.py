#!/usr/bin/env python3
"""Digitise CAP 698 SEP1 Figure 2.1 (take-off distance, flaps up) from the PDF's own vector paths.
Writes src/data/charts/cap698_fig21.json (polylines in image pixels) and public/charts/cap698_fig21.png.
Image orientation: upright (the PDF page is rotated). Pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Run: python3 tools/digitise_cap698_f21.py <CAP698.pdf>"""
import json, sys, pathlib
import pymupdf as fitz

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0                       # px per pt (216 dpi)
X_MIN, X_MAX, Y_MIN, Y_MAX = 75.0, 520.0, 105.0, 712.0   # page clip (pt): the chart and its axis labels

def P(x, y):                  # page pt -> image px
    return [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]

def bez(s, n=24):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out

doc = fitz.open(PDF); pg = doc[16]
dr = pg.get_drawings()
g = [d for d in dr if round(d.get('width') or 0, 2) == 0.74 and len(d['items']) == 42][0]
segs = []
for it in g['items']:
    if it[0] == 'l': segs.append([[it[1].x, it[1].y], [it[2].x, it[2].y]])
    elif it[0] == 'c': segs.append(bez([[p.x, p.y] for p in it[1:5]]))

def band(lo, hi):             # segments whose y-range lies inside [lo, hi]
    return [s for s in segs if all(lo - 1 <= p[1] <= hi + 1 for p in s)]

# Each family is sorted so polylines run from the reference line outwards (decreasing page y = rightwards).
def norm(s):
    return s if s[0][1] > s[-1][1] else s[::-1]

obst  = sorted((norm(s) for s in band(146, 220)), key=lambda s: s[0][0])
wind  = [norm(s) for s in band(237, 294)]
head  = sorted((s for s in wind if s[-1][1] < 260), key=lambda s: s[0][0])
tail  = sorted((s for s in wind if s[-1][1] >= 260), key=lambda s: s[0][0])
mass  = sorted((norm(s) for s in band(330, 487.5)), key=lambda s: s[0][0])
pacur = [s for s in band(520, 690) if not (s[0][0] < 380 and s[-1][0] > 440)]
isa   = [s for s in band(520, 690) if (s[0][0] < 380 and s[-1][0] > 440) or (s[-1][0] < 380 and s[0][0] > 440)]
pacur = sorted((s if s[0][1] > s[-1][1] else s[::-1] for s in pacur), key=lambda s: -s[0][0])   # SL first
assert (len(obst), len(head), len(tail), len(mass), len(pacur)) == (9, 9, 9, 8, 6), (len(obst), len(head), len(tail), len(mass), len(pacur))

# Axes (page pt). Distance: chart bottom x=490.1 is 0 ft, grid 3.685 pt per 100 ft (8000 ft at x=195.3).
DIST0, DIST8000 = 490.1, 195.3
# OAT: -40 °C on the left edge y=698.8; +15 °C at y=597.0 (CAP's worked example line).
OAT_A, OAT_B = (698.8, -40.0), (597.0, 15.0)
# Mass: reference line y=487.0 = 3650 lb; 2800 lb at y=330.3.
MASS_A, MASS_B = (487.0, 3650.0), (330.3, 2800.0)
# Wind: reference line y=293.6 = 0 kt; 30 kt head at y=238.4.
WIND_A, WIND_B = (293.6, 0.0), (238.4, 30.0)
# Obstacle: reference line y=220.0 = 0 ft; 50 ft at y=146.5.
OBS_A, OBS_B = (220.0, 0.0), (146.5, 50.0)

def lin(a, b):      # value <-> page y mapping, as image px X
    (ya, va), (yb, vb) = a, b
    return {"px0": P(0, ya)[0], "v0": va, "px1": P(0, yb)[0], "v1": vb}

pl = lambda s: [P(x, y) for x, y in s]
model = {
    "id": "cap698_fig21",
    "title": "CAP 698, SEP1, Figure 2.1: take-off distance, flaps up",
    "image": "charts/cap698_fig21.png",
    "credit": "© Civil Aviation Authority. CAP 698, Section 2 (SEP1), Figure 2.1. Reproduced as training material for students.",
    "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
    "distance": {"py0": P(DIST0, 0)[1], "v0": 0, "py1": P(DIST8000, 0)[1], "v1": 8000},
    "oat": lin(OAT_A, OAT_B), "mass": lin(MASS_A, MASS_B), "wind": lin(WIND_A, WIND_B), "obstacle": lin(OBS_A, OBS_B),
    "paCurves": [{"pa": pa, "pts": pl(s)} for pa, s in zip([0, 2000, 4000, 6000, 8000, 10000], pacur)],
    "massGuides": [pl(s) for s in mass], "headGuides": [pl(s) for s in head],
    "tailGuides": [pl(s) for s in tail], "obstacleGuides": [pl(s) for s in obst],
}
out = ROOT / "src/data/charts"; out.mkdir(parents=True, exist_ok=True)
(out / "cap698_fig21.json").write_text(json.dumps(model))

# Image: render the clip and turn it upright with the same mapping.
from PIL import Image
pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
(ROOT / "public/charts").mkdir(parents=True, exist_ok=True)
im.save(ROOT / "public/charts/cap698_fig21.png", optimize=True)
print("ok", model["size"], im.size)
