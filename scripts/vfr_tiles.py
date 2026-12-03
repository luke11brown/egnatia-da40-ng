"""Cut a rendered VFR chart into a Leaflet CRS.Simple tile pyramid (WebP).

Usage: python scripts/vfr_tiles.py <chart.png rendered at 300 dpi> <out dir> [max zoom=6]
Zoom zmax is the full-resolution render; every level below halves it. Tiles 256 px,
<out>/<z>/<x>/<y>.webp. Edge tiles are padded with white to a full 256 px: Leaflet stretches every tile to the tile size.
"""
import os, sys, json
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
zmax = int(sys.argv[3]) if len(sys.argv) > 3 else 6
T = 256
im = Image.open(src).convert('RGB')
W, H = im.size
n = 0
for z in range(zmax, -1, -1):
    if z < zmax:
        im = im.resize(((im.width + 1) // 2, (im.height + 1) // 2), Image.LANCZOS)
    for x in range((im.width + T - 1) // T):
        d = os.path.join(out, str(z), str(x)); os.makedirs(d, exist_ok=True)
        for y in range((im.height + T - 1) // T):
            tile = Image.new('RGB', (T, T), 'white')
            tile.paste(im.crop((x * T, y * T, min((x + 1) * T, im.width), min((y + 1) * T, im.height))), (0, 0))
            tile.save(os.path.join(d, f'{y}.webp'), 'WEBP', quality=80, method=6)
            n += 1
    print('zoom', z, im.size, flush=True)
json.dump({'width': W, 'height': H, 'tile': T, 'maxZoom': zmax}, open(os.path.join(out, 'pyramid.json'), 'w'))
print(n, 'tiles')
