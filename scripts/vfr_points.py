"""Every point on the back of the Slovenian VFR chart (2026), read from the PDF's own text.

Usage: python scripts/vfr_points.py <chart back PDF> <out.json>
Tables: international and civil-military aerodromes, heliports, aerodromes (SI + neighbours), airfields,
navaids, VFR reporting points and the VFR recommended routes. Coordinates are as printed (WGS84 DMS).
The PDF stores real spaces as space characters, while some rows are letter-spaced (gaps of ~0.5 x size,
no space), so words are rebuilt from characters: break at a space, a large gap or a column boundary.
"""
import re, sys, json
import pdfplumber

SRC, OUT = sys.argv[1], sys.argv[2]
with pdfplumber.open(SRC) as pdf:
    CHARS = pdf.pages[0].chars

def words(box, cuts=()):
    x0, y0, x1, y1 = box
    cs = [c for c in CHARS if x0 <= c['x0'] < x1 and y0 <= c['top'] < y1]
    rows = []
    for c in sorted(cs, key=lambda c: (round(c['top'], 1), c['x0'])):
        for r in rows:
            if abs(r['top'] - c['top']) < 1.2: r['cs'].append(c); break
        else: rows.append({'top': c['top'], 'cs': [c]})
    out = []
    for r in rows:
        cur = None
        for c in sorted(r['cs'], key=lambda c: c['x0']):
            if c['text'] == ' ':
                if cur: out.append(cur)
                cur = None; continue
            gap = c['x0'] - cur['x1'] if cur else None
            crosses = cur and any(cur['x1'] - 0.5 <= x <= c['x0'] + 0.5 for x in cuts)
            if cur and -1 < gap < 0.8 * (c['size'] or 6) and not crosses:
                cur['text'] += c['text']; cur['x1'] = c['x1']
            else:
                if cur: out.append(cur)
                cur = {'text': c['text'], 'x0': c['x0'], 'x1': c['x1'], 'top': r['top']}
        if cur: out.append(cur)
    return out

def lines(ws):
    out = []
    for w in sorted(ws, key=lambda w: (w['top'], w['x0'])):
        if out and abs(out[-1][0] - w['top']) < 1.5: out[-1][1].append(w)
        else: out.append([w['top'], [w]])
    return [(t, ' '.join(x['text'] for x in sorted(v, key=lambda x: x['x0']))) for t, v in out]

def col(ws, x0, x1):
    return [w for w in ws if x0 <= w['x0'] < x1]

N = re.compile(r'N(\d\d)(\d\d)(\d\d)')
E_ = re.compile(r'E0?(\d\d)(\d\d)(\d\d)')
def dms(m): d, mi, s = map(int, m.groups()); return round(d + mi / 60 + s / 3600, 7)
def latlon(s):
    s = s.replace(' ', '')
    a, b = N.search(s), E_.search(s)
    return (dms(a), dms(b)) if a and b else None

points = []
def add(kind, ident, name, ll, table, **extra):
    name = re.sub(r'\b([A-Z]) ([a-z]{2,})', r'\1\2', name)  # a kerned capital printed apart: 'T rieste'
    points.append({'kind': kind, 'id': ident, 'name': name, 'lat': ll[0], 'lon': ll[1], 'table': table, **extra})

# 1. international + civil-military aerodromes, heliports: code / name over two lines, N and E over two lines
ws = words((1920, 720, 2300, 1005))
coordN = [(t, s) for t, s in lines(col(ws, 2255, 2300)) if s.startswith('N')]
coordE = [(t, s) for t, s in lines(col(ws, 2255, 2300)) if s.startswith('E')]
codes = [(t, s) for t, s in lines(col(ws, 1925, 2020))]
for i, (t, s) in enumerate(codes):
    m = re.fullmatch(r'(LJ[A-Z]{2})', s)
    if not m: continue
    name = codes[i + 1][1] if i + 1 < len(codes) else ''
    n = min(coordN, key=lambda c: abs(c[0] - t)); e = min((c for c in coordE if c[0] > n[0]), key=lambda c: c[0] - n[0])
    assert abs(n[0] - t) < 4, (s, n)
    kind = 'heliport' if s.startswith('LJH') else 'aerodrome'
    table = 'heliports' if kind == 'heliport' else ('civil-military aerodromes' if s == 'LJCE' else 'international aerodromes')
    add(kind, s, name, latlon(n[1] + e[1]), table)

# 2. aerodromes (Slovenia and neighbours): name | channel | ID | runway | location, one row each
ws = words((1990, 1075, 2380, 1340), cuts=(2085, 2140, 2213, 2278))
names, ids, locs = lines(col(ws, 1995, 2085)), lines(col(ws, 2140, 2200)), lines(col(ws, 2278, 2380))
rwys = lines(col(ws, 2200, 2278))
for t, ident in ids:
    code = ident.split()[0]
    nm = [s for tt, s in names if abs(tt - t) < 1.5]
    lo = [s for tt, s in locs if abs(tt - t) < 1.5]
    rw = [s for tt, s in rwys if abs(tt - t) < 1.5]
    if not lo: continue
    country = 'SI' if code.startswith('LJ') else {'LO': 'AT', 'LD': 'HR', 'LI': 'IT'}[code[:2]]
    add('aerodrome', code, nm[0] if nm else '', latlon(lo[0]), 'aerodromes', country=country, rwy=rw[0] if rw else '')

# 3. airfields: name (H = helicopters, * = in a CTR) | location | length | width | elevation | direction
ws = words((2400, 95, 2877, 325), cuts=(2519, 2566, 2625, 2685, 2735, 2795))
cols = {'name': (2400, 2519), 'n': (2519, 2566), 'e': (2566, 2625), 'len': (2625, 2685), 'wid': (2685, 2735), 'elev': (2735, 2795), 'dir': (2795, 2877)}
L = {k: lines(col(ws, *v)) for k, v in cols.items()}
for t, s in L['n']:
    get = lambda k: next((x for tt, x in L[k] if abs(tt - t) < 1.5), '')
    raw = get('name'); heli = raw.startswith('H ')
    name = raw[2:] if heli else raw
    ctr = name.endswith('*'); name = name.rstrip(' *')
    d = re.search(r'D = ([\d,]+)', get('len') + ' ' + get('wid'))
    add('airfield', name, name, latlon(s + get('e')), 'airfields', helicopters=heli, inCtr=ctr,
        elevationFt=int(get('elev')), direction=get('dir'),
        **({'diameterM': float(d.group(1).replace(',', '.'))} if d else {'lengthM': int(get('len')), 'widthM': int(get('wid'))}))

# 4. navaids: station | service | channel | ID | location | magnetic declination
ws = words((1495, 735, 1850, 930), cuts=(1578, 1622, 1663, 1696, 1790))
st, sv, ch, ids, loc, dec = (lines(col(ws, a, b)) for a, b in ((1495, 1578), (1578, 1622), (1622, 1663), (1663, 1696), (1696, 1790), (1790, 1850)))
for t, ident in ids:
    get = lambda L: next((x for tt, x in L if abs(tt - t) < 1.5), '')
    dd = re.match(r'(\d+)°E', get(dec))
    add('navaid', ident, get(st), latlon(get(loc)), 'navaids', service=get(sv), channel=get(ch),
        declinationE=int(dd.group(1)) if dd else None)

# 5. VFR reporting points and recommended routes: three column groups (name | location | description)
GROUPS = [((2134, 2212), (2212, 2272), (2272, 2400)), ((2400, 2480), (2480, 2540), (2540, 2635)), ((2635, 2716), (2716, 2776), (2776, 2877))]
ws = words((2100, 1395, 2877, 1998), cuts=[x for g in GROUPS for r in g for x in r])
routes = {}
for nx, cx, dx in GROUPS:
    names, coords, descs = lines(col(ws, *nx)), lines(col(ws, *cx)), lines(col(ws, *dx))
    used = set(); heading = None; prev_head = False
    for t, name in names:
        best = min(((abs(ct - t), i) for i, (ct, _) in enumerate(coords) if i not in used), default=(99, None))
        if best[0] > 3.6:
            heading = heading + ' ' + name if prev_head else name; prev_head = True; continue
        prev_head = False
        used.add(best[1]); ct, s = coords[best[1]]
        ll = latlon(s)
        if not ll: continue  # 'Nil' (LJDI Divača has no reporting points)
        nxt = min([c2 for c2, _ in coords if c2 > ct + 1.5] + [ct + 30])
        desc = ' '.join(x for dt, x in descs if ct - 1.5 < dt < nxt - 1.5)
        r = re.fullmatch(r'VFR RECOMMENDED ROUTE (\d)', heading or '')
        if r:
            routes.setdefault(int(r.group(1)), []).append({'name': name, 'lat': ll[0], 'lon': ll[1]})
        else:
            add('vrp', name, desc, ll, 'reporting points', section=heading)

# one record per reporting point; a point listed in several sections keeps them all
vrps = {}
for p in [p for p in points if p['kind'] == 'vrp']:
    k = p['id']
    if k in vrps:
        assert (vrps[k]['lat'], vrps[k]['lon']) == (p['lat'], p['lon']), f'{k}: two different positions'
        vrps[k]['sections'].append(p['section'])
        vrps[k]['name'] = vrps[k]['name'] or p['name']
    else:
        vrps[k] = {**p, 'sections': [p['section']]}; del vrps[k]['section']
points = [p for p in points if p['kind'] != 'vrp'] + list(vrps.values())
# Found by putting every point on the front of the chart and looking (2026-12-03). These stay in the data,
# but no exercise uses them until the instructor confirms them against the AIP.
FINDINGS = {
    'LJHI': 'The back prints N46 32 39, in the Austrian Alps. The LJHI symbol on the front is at Izola, '
            'N45 32 39: the latitude on the back looks like a typo.',
    'SON1': 'The position on the back is 1.8 NM north-north-east of the SON1 symbol on the front.',
    'KFT': 'Listed on the back, not drawn on the front.', 'BRZ': 'Listed on the back, not drawn on the front.',
    'PIS': 'Listed on the back, not drawn on the front.', 'ZAG': 'Listed on the back, not drawn on the front.',
}
for p in points:
    if p['id'] in FINDINGS:
        p['exclude'] = FINDINGS[p['id']]
assert all(any(p['id'] == k for p in points) for k in FINDINGS)

json.dump({'source': 'Slovenia Control, VFR chart of the Republic of Slovenia 1:250 000, 12th edition 2026, back',
           'isogonals': {'epoch': 2026, 'annualChangeE': 0.1},
           'points': points, 'routes': [{'number': k, 'points': v} for k, v in sorted(routes.items())]},
          open(OUT, 'w'), ensure_ascii=False, indent=1)
from collections import Counter
print(Counter(p['kind'] for p in points), {k: len(v) for k, v in routes.items()})
