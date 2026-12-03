import json, re, subprocess, sys
"""Extract the DA40 NG AFM (Doc. 6.01.15-E Rev. 3) performance tables from the PDF text layer.
Usage: python3 tools/extract_afm_tables.py <AFM.pdf>  -> tools/afm_rev3_tables.json
src/lib/afmData.test.ts compares every app table cell with this file."""
A = sys.argv[1]
txt = lambda p: subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), '-layout', A, '-'], capture_output=True, text=True).stdout
num = lambda s: [float(x) for x in re.findall(r'(?<![\w.])\d+(?:\.\d+)?(?![\w.])', s)]
out = {}
def dist(pages, key):
    res = {}
    for p in pages:
        t = txt(p); w = int(re.search(r'-\s*(\d{4}) kg', t).group(1))
        gr, d50 = [], []
        for ln in t.splitlines():
            if 'Ground Roll' in ln: v = num(ln.split('Ground Roll')[1]); gr.append(v[:-1] + [None] * (7 - len(v)))
            elif '15 m / 50 ft' in ln: v = num(ln.split('50 ft')[1]); d50.append(v[:-1] + [None] * (7 - len(v)))
        res[w] = [[None if a is None else [a, b] for a, b in zip(g, d)] for g, d in zip(gr, d50)]
    out[key] = res
dist(range(203, 207), 'takeoff'); dist(range(220, 224), 'landing')
# cruise climb
cc = {}
for p in (211, 212):
    t = txt(p); rows = []; weights = re.findall(r'(\d{4}) / \d{4}', t)
    for ln in t.splitlines():
        s = ln.replace('%', ' ').strip()
        m = re.match(r'^(SL|\d{4,5})\s', s)
        if not m or 'Weight' in s or 'RPM' in s or re.search(r'\d{4} / \d{4}', s): continue
        v = num(s)
        vals = v[:-1] if m.group(1) == 'SL' else v[2:-1]
        rows.append(vals + [None] * (8 - len(vals)))
    for i, w in enumerate(weights): cc[int(w)] = rows[i * 10:(i + 1) * 10]
out['climb'] = cc
# cruise
t = txt(217); cr = []
for ln in t.splitlines():
    v = num(ln.replace('%', ' '))
    if len(v) >= 15 and any(x in (92, 75, 60, 45, 50, 89, 90, 85, 80, 79, 84) for x in v[-15:]): cr.append(v[-15:])
out['cruise'] = cr
json.dump(out, open(__import__('pathlib').Path(__file__).parent / 'afm_rev3_tables.json', 'w'))
print('ok')
