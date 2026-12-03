import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, Layers } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from '@/components/ui/button';
import { CHART, fromChart, fmtLatLon, type LatLon } from '@/lib/vfr/geo';

const ROOT = `${import.meta.env.BASE_URL}vfr/si-2026`;

/**
 * The chart's own layers (Illustrator optional content groups). Airspace is drawn with a Multiply blend,
 * so it is not an overlay: it is burnt into a second version of the base map, and its switch swaps
 * the base. The others are transparent overlays that hold only the tiles with something on them.
 */
const OVERLAYS = [
  { id: 'aerodromes', label: 'Aerodromes' },
  { id: 'routes', label: 'VFR routes' },
  { id: 'other', label: 'Other aeronautical' },
  { id: 'frame', label: 'Frame' },
] as const;
type OverlayId = (typeof OVERLAYS)[number]['id'];
type Shown = { airspace: boolean } & Record<OverlayId, boolean>;
const ALL_ON: Shown = { airspace: true, aerodromes: true, routes: true, other: true, frame: true };

/** A tile layer that draws only the tiles listed in its tiles.json (overlays are mostly empty). */
function sparseLayer(id: string, opts: L.TileLayerOptions) {
  const have = new Set<string>();
  const Sparse = L.TileLayer.extend({
    createTile(this: L.TileLayer, c: L.Coords, done: L.DoneCallback) {
      if (!have.has(`${c.z}/${c.x}/${c.y}`)) {
        const el = document.createElement('div');
        window.setTimeout(() => done(undefined, el), 0);
        return el;
      }
      return L.TileLayer.prototype.createTile.call(this, c, done);
    },
  }) as unknown as new (url: string, o: L.TileLayerOptions) => L.TileLayer;
  const layer = new Sparse(`${ROOT}/${id}/{z}/{x}/{y}.webp`, opts);
  fetch(`${ROOT}/${id}/tiles.json`)
    .then((r) => r.json())
    .then((list: string[]) => { list.forEach((k) => have.add(k)); layer.redraw(); })
    .catch(() => { /* overlay stays empty */ });
  return layer;
}

/** The Slovenian VFR chart, sharp at any zoom, layer by layer, with the latitude and longitude under the pointer or finger. */
export function VfrChartPage() {
  const box = useRef<HTMLDivElement>(null);
  const layers = useRef<{ map: L.Map; base: L.TileLayer; baseAir: L.TileLayer; over: Record<OverlayId, L.TileLayer> } | null>(null);
  const [here, setHere] = useState<LatLon | null>(null);
  const [shown, setShown] = useState<Shown>(ALL_ON);
  const [panel, setPanel] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, {
      crs: L.CRS.Simple,
      minZoom: 1,
      maxZoom: CHART.maxZoom + 1,
      // whole levels only: tiles drawn pixel for pixel, so no seams between them
      zoomSnap: 1,
      zoomDelta: 1,
      attributionControl: false,
    });
    const px = (x: number, y: number) => map.unproject([x, y], CHART.maxZoom);
    const bounds = L.latLngBounds(px(0, CHART.height), px(CHART.width, 0));
    const opts: L.TileLayerOptions = { tileSize: CHART.tile, maxNativeZoom: CHART.maxZoom, minNativeZoom: 0, bounds, noWrap: true, keepBuffer: 4 };
    const base = L.tileLayer(`${ROOT}/base/{z}/{x}/{y}.webp`, opts);
    const baseAir = L.tileLayer(`${ROOT}/base-airspace/{z}/{x}/{y}.webp`, opts);
    const over = Object.fromEntries(OVERLAYS.map((o) => [o.id, sparseLayer(o.id, opts)])) as Record<OverlayId, L.TileLayer>;
    layers.current = { map, base, baseAir, over };
    map.setMaxBounds(bounds.pad(0.05));
    map.fitBounds(bounds);
    map.setMinZoom(map.getZoom());
    const at = (e: L.LeafletMouseEvent) => {
      const p = map.project(e.latlng, CHART.maxZoom);
      setHere(p.x < 0 || p.y < 0 || p.x > CHART.width || p.y > CHART.height ? null : fromChart({ x: p.x, y: p.y }));
    };
    map.on('mousemove', at);
    map.on('click', at);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); map.remove(); layers.current = null; };
  }, []);

  // show / hide layers; the order of adding keeps base under the overlays, overlays in chart order
  useEffect(() => {
    const l = layers.current;
    if (!l) return;
    const want = shown.airspace ? l.baseAir : l.base;
    const other = shown.airspace ? l.base : l.baseAir;
    if (l.map.hasLayer(other)) l.map.removeLayer(other);
    if (!l.map.hasLayer(want)) { want.addTo(l.map); want.bringToBack(); }
    OVERLAYS.forEach((o, i) => {
      const t = l.over[o.id];
      t.setZIndex(10 + i);
      if (shown[o.id] && !l.map.hasLayer(t)) t.addTo(l.map);
      if (!shown[o.id] && l.map.hasLayer(t)) l.map.removeLayer(t);
    });
  }, [shown]);

  // listed top to bottom, as the chart PDF lists its own layers: the top one is drawn last
  const toggles: { id: keyof Shown; label: string }[] = [...[...OVERLAYS].reverse(), { id: 'airspace', label: 'Airspace' }];

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1700px] items-center justify-between gap-2 px-4 py-3">
          <div>
            <h1 className="text-xl font-bold">VFR chart Slovenia</h1>
            <p className="text-sm text-muted-foreground">
              VFR aeronautical chart of the Republic of Slovenia, 1:250 000, edition 2026.
            </p>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/">
              <Home className="mr-2 h-4 w-4" />
              Home
            </Link>
          </Button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        <div ref={box} className="absolute inset-0" style={{ touchAction: 'none', background: '#fff' }} aria-label="VFR chart of Slovenia" />
        <div className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1">
          <Button size="sm" variant="secondary" className="shadow" onClick={() => setPanel(!panel)} aria-expanded={panel}>
            <Layers className="mr-1.5 h-4 w-4" />
            Layers
          </Button>
          {panel && (
            <div className="w-48 space-y-1 rounded-md border bg-card p-2 text-sm shadow">
              {toggles.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={shown[t.id]} onChange={(e) => setShown({ ...shown, [t.id]: e.target.checked })} />
                  {t.label}
                </label>
              ))}
              <label className="flex items-center gap-2 text-muted-foreground">
                <input type="checkbox" checked disabled />
                Base map
              </label>
              <div className="flex gap-2 border-t pt-1.5 text-xs">
                <button type="button" className="underline" onClick={() => setShown(ALL_ON)}>All</button>
                <button type="button" className="underline" onClick={() => setShown({ airspace: false, aerodromes: false, routes: false, other: false, frame: false })}>Map only</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t bg-card px-4 py-1.5 text-xs">
        <span className="tabular-nums" aria-live="polite">
          {here ? fmtLatLon(here) : 'Point at the chart (or tap it) to see its latitude and longitude.'}
        </span>
        <span className="text-muted-foreground">© Slovenia Control. Not for navigation; for training only.</span>
      </footer>
    </div>
  );
}
