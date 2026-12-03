"""The isogonic lines printed on the front of the Slovenian VFR chart (2026), as chart pixels at 300 dpi.

Usage: python scripts/vfr_isogonals.py <chart front PDF> <out.json>
They are the only thin (0.57 pt) dark-blue paths that cross most of the sheet. Their labels are outlined
text, so the values were read off the chart by eye (2026-12-03): from south-west to east 4°30' E, 4°45' E,
5°00' E; the back gives epoch 2026, annual change 0.1° E.
"""
import sys, json
import pdfplumber
VALUES = [4.5, 4.75, 5.0]  # west to east, as labelled on the chart
with pdfplumber.open(sys.argv[1]) as pdf:
    pg = pdf.pages[0]
    lines = [o['pts'] for o in pg.curves + pg.lines
             if o['bottom'] - o['top'] > 500 and round(o.get('linewidth') or 0, 2) == 0.57
             and tuple(round(c, 2) for c in o['stroking_color']) == (0.18, 0.19, 0.57)]
assert len(lines) == 3, f'expected 3 isogonic lines, found {len(lines)}'
k = 300 / 72
lines.sort(key=lambda l: sum(x for x, _ in l) / len(l) - sum(y for _, y in l) / len(l))  # south-west first
json.dump({'epoch': 2026, 'annualChangeE': 0.1, 'units': 'chart pixels at 300 dpi',
           'lines': [{'variationE': v, 'points': [[round(x * k, 2), round(y * k, 2)] for x, y in l]}
                     for v, l in zip(VALUES, lines)]}, open(sys.argv[2], 'w'), indent=1)
print([(v, [tuple(round(c) for c in p) for p in l]) for v, l in zip(VALUES, lines)])
