#!/usr/bin/env python3
"""Pre-compute where each CR-3 disc image is opaque, so the page can tell which disc is under the pointer
without reading canvas pixels (Firefox and privacy settings may randomise canvas read-back).
A disc counts as holdable over its whole outline, holes filled, like the real clear plastic.
Output: src/data/cr3_masks.json  {layer: {n, bits(base64, row-major, 1 = opaque)}}"""
import json, base64, pathlib
from PIL import Image, ImageDraw
ROOT = pathlib.Path(__file__).resolve().parents[1]; N = 250
out = {}
for f in sorted((ROOT / 'public/cr3').glob('*.png')):
    a = Image.open(f).convert('RGBA').getchannel('A').resize((N, N), Image.Resampling.BOX)
    # a clear plastic disc is mostly transparent in its image: the part you can hold is its whole outline,
    # so fill everything the outside cannot reach (flood fill from the border through transparent pixels)
    m = a.point(lambda v: 255 if v > 40 else 0)
    pad = Image.new('L', (N + 2, N + 2), 0); pad.paste(m, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    filled = pad.crop((1, 1, N + 1, N + 1)).point(lambda v: 0 if v == 128 else 255)
    bits = bytearray((N * N + 7) // 8)
    for i, v in enumerate(filled.getdata()):
        if v: bits[i >> 3] |= 1 << (i & 7)
    out[f.stem] = {"n": N, "bits": base64.b64encode(bytes(bits)).decode()}
    print(f.stem, sum(bin(b).count('1') for b in bits))
(ROOT / 'src/data/cr3_masks.json').write_text(json.dumps(out))
