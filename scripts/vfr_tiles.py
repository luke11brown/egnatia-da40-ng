"""Cut a rendered VFR chart layer into a Leaflet CRS.Simple tile pyramid (WebP).

Usage: python scripts/vfr_tiles.py <layer.png rendered at 300 dpi> <out dir> [--alpha] [--maxzoom 6]
Zoom maxzoom is the full-resolution render; every level below halves it. Tiles are 256 px,
<out>/<z>/<x>/<y>.webp, padded to a full tile (Leaflet stretches every tile to the tile size):
white for an opaque base layer, transparent for an --alpha overlay. An overlay writes only tiles
with something on them and lists them in <out>/tiles.json, so the page never asks for an empty one.
"""
import os, sys, json
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
alpha = '--alpha' in sys.argv
zmax = int(sys.argv[sys.argv.index('--maxzoom') + 1]) if '--maxzoom' in sys.argv else 6
T = 256
im = Image.open(src).convert('RGBA' if alpha else 'RGB')
W, H = im.size
present = []
for z in range(zmax, -1, -1):
    if z < zmax:
        im = im.resize(((im.width + 1) // 2, (im.height + 1) // 2), Image.LANCZOS)
    for x in range((im.width + T - 1) // T):
        for y in range((im.height + T - 1) // T):
            part = im.crop((x * T, y * T, min((x + 1) * T, im.width), min((y + 1) * T, im.height)))
            if alpha and part.getchannel('A').getextrema()[1] < 8:
                continue
            tile = Image.new(im.mode, (T, T), (0, 0, 0, 0) if alpha else 'white')
            tile.paste(part, (0, 0))
            d = os.path.join(out, str(z), str(x)); os.makedirs(d, exist_ok=True)
            tile.save(os.path.join(d, f'{y}.webp'), 'WEBP', quality=80, alpha_quality=90, method=6)
            present.append(f'{z}/{x}/{y}')
    print('zoom', z, im.size, flush=True)
if alpha:
    json.dump(sorted(present), open(os.path.join(out, 'tiles.json'), 'w'), separators=(',', ':'))
json.dump({'width': W, 'height': H, 'tile': T, 'maxZoom': zmax}, open(os.path.join(out, 'pyramid.json'), 'w'))
print(len(present), 'tiles written')
