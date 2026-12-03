#!/usr/bin/env python3
"""Digitise CAP 697 SEP1 Figure 2.4 (range, page index 21) and Figure 2.5 (endurance, page index 22)
from the PDF's own vector paths. Both: pressure altitude up the side, range / endurance along the bottom,
one line per power setting (full throttle above its knee, a fixed manifold pressure below it).
Upright mapping as the other CAP figures: pixel X = (Y_MAX - y) * K, pixel Y = (x - X_MIN) * K.
Each power line is stored from sea level upwards (page x decreasing), so it is single-valued in pressure altitude.
Run: python3 tools/digitise_cap697_f24_f25.py <CAP697.pdf>"""
import json, sys, pathlib
import pymupdf as fitz
from PIL import Image

PDF = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parents[1]
K = 3.0
doc = fitz.open(PDF)

def bez(s, n=32):
    (a, b, c, d) = s; out = []
    for k in range(n + 1):
        t = k / n; m = 1 - t
        out.append([m**3*a[i] + 3*m*m*t*b[i] + 3*m*t*t*c[i] + t**3*d[i] for i in (0, 1)])
    return out

def seg(it):
    pts = [[p.x, p.y] for p in it[1:] if hasattr(p, 'x')]
    return bez(pts) if it[0] == 'c' else pts

def join(*segs):
    """join segments into one line ordered from sea level upwards (page x decreasing)"""
    pts = [p for s in segs for p in s]
    pts.sort(key=lambda p: -p[0])
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 1e-6: out.append(p)
    return out

def fit(pts):
    n = len(pts); sx = sum(v for v, _ in pts); sy = sum(c for _, c in pts)
    sxx = sum(v*v for v, _ in pts); sxy = sum(v*c for v, c in pts)
    b = (n*sxy - sx*sy) / (n*sxx - sx*sx); return (sy - b*sx) / n, b

def build(fig, page, clip, scale_x, scale_range, lines_of, scale_name, unit, example):
    X_MIN, X_MAX, Y_MIN, Y_MAX = clip
    P = lambda x, y: [round((Y_MAX - y) * K, 1), round((x - X_MIN) * K, 1)]
    pg = doc[page]
    main = [d for d in pg.get_drawings() if round(d.get('width') or 0, 2) == 0.79 and len(d['items']) >= 9]
    assert len(main) == 1, len(main)
    items = main[0]['items']
    lines = lines_of(items)
    words = pg.get_text('words')
    num = lambda t: t.replace(',', '').isdigit()
    # pressure altitude: labels along the side (page x), SL = 0
    pa_pts = [(0 if w[4] == 'SL' else int(w[4].replace(',', '')), (w[0] + w[2]) / 2) for w in words
              if (w[4] == 'SL' or (num(w[4]) and 1000 <= int(w[4].replace(',', '')) <= 14000)) and scale_x[0] < (w[1] + w[3]) / 2 < scale_x[1]]
    assert len(pa_pts) == 15, len(pa_pts)
    pa = fit(pa_pts)
    r_pts = [(float(w[4]), (w[1] + w[3]) / 2) for w in words if w[4].replace('.', '').isdigit() and scale_range[0] < (w[0] + w[2]) / 2 < scale_range[1]]
    rng = fit(r_pts)
    print(fig, 'pa fit', pa, 'scale fit', rng, len(r_pts), 'labels')
    edge_y = max(y for _, y in r_pts) + 0.0          # not used for reading; the path starts at the grid's low edge
    sl_x = max(l[0][0] for l in lines.values())       # sea-level edge of the grid
    low_y = scale_range[2]                            # grid edge at the low end of the scale (page y)
    model = {
        "id": f"cap697_{fig}", "image": f"charts/cap697_{fig}.png",
        "credit": f"© Civil Aviation Authority. CAP 697, Section 2 (SEP1), Figure {fig[3]}.{fig[4]}. Reproduced as training material for students.",
        "size": [round((Y_MAX - Y_MIN) * K), round((X_MAX - X_MIN) * K)],
        # pressure altitude on image Y, the reading on image X
        "pa": {"py0": P(pa[0], 0)[1], "v0": 0, "py1": P(pa[0] + pa[1] * 14000, 0)[1], "v1": 14000},
        "scale": {"px0": P(0, rng[0] + rng[1] * example['lo'])[0], "v0": example['lo'], "px1": P(0, rng[0] + rng[1] * example['hi'])[0], "v1": example['hi']},
        "unit": unit, "name": scale_name,
        "edgeX": P(0, low_y)[0], "slY": P(sl_x, 0)[1],
        "lines": [{"key": k, "pts": [P(x, y) for x, y in l],
                   "knee": None if l_knee is None else round((l_knee - pa[0]) / pa[1]),
                   "top": round((l[-1][0] - pa[0]) / pa[1])}
                  for k, (l, l_knee) in ((k, v) for k, v in ((k, (lines[k], knees_of(fig, k))) for k in lines))],
    }
    (ROOT / f"src/data/charts/cap697_{fig}.json").write_text(json.dumps(model))
    pix = pg.get_pixmap(matrix=fitz.Matrix(K, K), clip=fitz.Rect(X_MIN, Y_MIN, X_MAX, Y_MAX), alpha=False)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).transpose(Image.Transpose.ROTATE_270)
    im.save(ROOT / f"public/charts/cap697_{fig}.png", optimize=True)
    print('ok', fig, model['size'], im.size, [(l['key'], l['knee'], l['top']) for l in model['lines']])

KNEES = {}
def knees_of(fig, k): return KNEES[fig].get(k)

def lines24(it):
    s = [seg(i) for i in it]
    assert it[3][0] == 'l' and len(it) == 9
    KNEES['fig24'] = {'2500': s[0][0][0], '2300': s[2][0][0], '2100': s[3][0][0]}
    return {'2500': join(s[0], s[1]), '2300': join(s[2], s[4], s[5]), '2100': join(s[3], s[6], s[7]), '2100-21': join(s[8])}

def lines25(it):
    s = [seg(i) for i in it]
    assert len(it) == 11 and all(i[0] == 'l' for i in it)
    KNEES['fig25'] = {'2500': s[3][0][0], '2300': s[6][0][0], '2100': s[9][0][0]}
    return {'2500': join(*s[0:4]), '2300': join(*s[4:7]), '2100': join(*s[7:10]), '2100-21': join(s[10])}

# clip = page rect inside the figure frame; scale_x = page-y band of the PA labels; scale_range = page-x band of the scale labels + grid low edge (page y)
build('fig24', 21, (114.5, 521.7, 160.0, 743.7), (705, 745), (478, 490, 707.5), lines24, 'Range', 'NM', {'lo': 620, 'hi': 920})
build('fig25', 22, (72.5, 523.5, 140.2, 659.4), (605, 645), (497, 510, 607.9), lines25, 'Endurance', 'h', {'lo': 3.0, 'hi': 8.0})
