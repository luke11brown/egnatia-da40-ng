import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Compass, Home, Layers, Route, Spline, Check, Eye } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from '@/components/ui/button';
import { CHART, fromChart, toChart, fmtLatLon, type LatLon } from '@/lib/vfr/geo';
import { leg } from '@/lib/vfr/nav';
import { findPoint, randomLeg } from '@/lib/vfr/legExercise';
import { ChartTools, NM_PX, PX_PER_MM, type Dividers, type Placed } from '@/components/vfr/ChartTools';
import { LegPanel } from '@/components/vfr/LegPanel';
import { TeachPanel, type Success } from '@/components/vfr/TeachPanel';
import { nudgeTool, type Grab, type Highlight } from '@/lib/vfr/teach';
import iso from '@/data/vfr/si-2026-isogonals.json';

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
  const [map, setMap] = useState<L.Map | null>(null);
  const [protractor, setProtractor] = useState<Placed | null>(null);
  const [dividers, setDividers] = useState<Dividers | null>(null);
  const [params, setParams] = useSearchParams();
  const [checked, setChecked] = useState(false);
  const [teach, setTeach] = useState(false);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [held, setHeld] = useState(false); // a tool is being dragged
  // Teach me: a step just went right — green for the student's own work, neutral when Show me did it (n restarts the animation)
  const [flash, setFlash] = useState<{ n: number; kind: Success } | null>(null);
  const flashTimer = useRef(0);
  const onSuccess = useCallback((kind: Success) => {
    setFlash((f) => ({ n: (f?.n ?? 0) + 1, kind }));
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 1500);
  }, []);
  // the tool last taken hold of, for fine moves from the keyboard
  const [active, setActive] = useState<'protractor' | 'dividers' | null>(null);
  const onProtractor = useCallback((p: Placed) => { setProtractor(p); setActive('protractor'); }, []);
  const onDividers = useCallback((d: Dividers) => { setDividers(d); setActive('dividers'); }, []);
  const nudge = useCallback((tool: 'protractor' | 'dividers', dx: number, dy: number, dRot: number) => {
    if (tool === 'protractor') setProtractor((p) => (p ? nudgeTool(p, dx, dy, dRot) : p));
    else setDividers((d) => (d ? nudgeTool(d, dx, dy, dRot) : d));
    setActive(tool);
  }, []);
  // Teach me: bring a box into view clear of the step panel (beside it on a wide screen, above it on a phone)
  const fitClear = useCallback((a: { x: number; y: number }, b: { x: number; y: number }) => {
    if (!map) return;
    const size = map.getSize(), wide = size.x > 900;
    map.fitBounds(L.latLngBounds([map.unproject([a.x, a.y], CHART.maxZoom), map.unproject([b.x, b.y], CHART.maxZoom)]),
      wide ? { paddingTopLeft: [400, 8], paddingBottomRight: [8, 8] } : { paddingTopLeft: [8, 8], paddingBottomRight: [8, Math.round(size.y * 0.55)] });
  }, [map]);
  // a Teach me step's tool is the one the keys move
  useEffect(() => {
    if (grab?.startsWith('protractor')) setActive('protractor');
    else if (grab === 'dividers-carry') setActive('dividers');
  }, [grab]);
  // arrows move the tool 0.5 mm (Shift: 2 mm); [ and ] turn it 0.5° (Shift: 2°). Not while typing in a field.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (!active || t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.shiftKey ? 2 : 0.5;
      const m: Record<string, [number, number, number]> = {
        ArrowLeft: [-k, 0, 0], ArrowRight: [k, 0, 0], ArrowUp: [0, -k, 0], ArrowDown: [0, k, 0],
        '[': [0, 0, -k], ']': [0, 0, k], '{': [0, 0, -k], '}': [0, 0, k],
      };
      const d = m[e.key];
      if (!d) return;
      e.preventDefault();
      nudge(active, d[0], d[1], d[2]);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active, nudge]);
  const hlLayer = useRef<L.LayerGroup | null>(null);
  const legLayer = useRef<L.LayerGroup | null>(null);
  const legIds = params.get('leg')?.split('~') ?? [];
  const from = legIds.length === 2 ? findPoint(legIds[0]) : undefined;
  const to = legIds.length === 2 ? findPoint(legIds[1]) : undefined;
  const newLeg = () => {
    const [a, b] = randomLeg();
    setChecked(false);
    setTeach(false);
    setParams({ leg: `${a.id}~${b.id}` });
  };
  const closeLeg = () => { setChecked(false); setTeach(false); setParams({}); };
  const centre = (): Placed | null => {
    if (!map) return null;
    const c = map.project(map.getCenter(), CHART.maxZoom);
    return { x: c.x, y: c.y, rot: 0 };
  };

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
    legLayer.current = L.layerGroup().addTo(map);
    hlLayer.current = L.layerGroup().addTo(map);
    // room to pan any corner of the sheet into the middle of the screen
    map.setMaxBounds(bounds.pad(0.6));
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
    setMap(map);
    return () => { ro.disconnect(); map.remove(); layers.current = null; legLayer.current = null; setMap(null); };
  }, []);

  // the leg as deck 3 constructs a route: a 2 cm circle round each point, a solid black line between the
  // circles, the mid-point marked across the line in red dashes; after checking, the meridian through the
  // mid-point in blue
  useEffect(() => {
    const g = legLayer.current;
    if (!map || !g) return;
    g.clearLayers();
    if (!from || !to) return;
    const at = (c: { x: number; y: number }) => map.unproject([c.x, c.y], CHART.maxZoom);
    const A = toChart(from), B = toChart(to);
    const len = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
    const r = 10 * PX_PER_MM, units = 2 ** CHART.maxZoom; // circle radius in chart px; map units per chart px
    // line widths are pencil widths on the paper (mm), so they grow with the chart when zoomed in, with a
    // floor so they stay visible when zoomed out
    const styled: { layer: L.Path; mm: number; min: number; dash?: [number, number] }[] = [];
    const add = (layer: L.Path, mm: number, min: number, dash?: [number, number]) => { styled.push({ layer, mm, min, dash }); layer.addTo(g); };
    [A, B].forEach((c) => add(L.circle(at(c), { radius: r / units, color: '#111', fill: false, interactive: false }), 0.4, 2));
    add(L.polyline([at({ x: A.x + ux * r, y: A.y + uy * r }), at({ x: B.x - ux * r, y: B.y - uy * r })], { color: '#111', interactive: false }), 0.5, 2.5);
    const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, t = 6 * PX_PER_MM;
    add(L.polyline([at({ x: M.x - uy * t, y: M.y + ux * t }), at({ x: M.x + uy * t, y: M.y - ux * t })], { color: '#eb0000', interactive: false }), 0.35, 2, [3, 2]);
    if (checked) {
      const m = leg(from, to).mid;
      const ll = (p: LatLon) => at(toChart(p));
      add(L.polyline([ll({ lat: m.lat - 0.12, lon: m.lon }), ll({ lat: m.lat + 0.12, lon: m.lon })], { color: '#1e50c8', interactive: false }), 0.35, 2, [4, 2.5]);
    }
    const restyle = () => {
      const k = PX_PER_MM * 2 ** (map.getZoom() - CHART.maxZoom); // screen px per mm of paper
      styled.forEach(({ layer, mm, min, dash }) => {
        const w = Math.max(min, mm * k);
        layer.setStyle({ weight: w, dashArray: dash ? `${dash[0] * Math.max(k, min / mm)} ${dash[1] * Math.max(k, min / mm)}` : undefined });
      });
    };
    restyle();
    map.on('zoomend', restyle);
    return () => { map.off('zoomend', restyle); };
  }, [map, from, to, checked]);

  // Teach me, reading the course: the leg continued past both ends, laid over the protractor like a ruler
  const guide = useMemo(() => {
    if (highlight !== 'extend' || !from || !to) return null;
    const A = toChart(from), B = toChart(to), M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const k = (90 * PX_PER_MM) / Math.hypot(B.x - A.x, B.y - A.y);
    return { a: { x: M.x - (B.x - A.x) * k, y: M.y - (B.y - A.y) * k }, b: { x: M.x + (B.x - A.x) * k, y: M.y + (B.y - A.y) * k } };
  }, [highlight, from, to]);

  // Teach me: what the current step is about, drawn over the chart
  useEffect(() => {
    const g = hlLayer.current;
    if (!map || !g) return;
    g.clearLayers();
    if (!from || !to || !highlight) return;
    const at = (c: { x: number; y: number }) => map.unproject([c.x, c.y], CHART.maxZoom);
    const A = toChart(from), B = toChart(to), M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const units = 2 ** CHART.maxZoom, amber = '#f59e0b';
    if (highlight === 'leg') L.polyline([at(A), at(B)], { color: amber, weight: 12, opacity: 0.35, interactive: false }).addTo(g);
    if (highlight === 'mid') L.circle(at(M), { radius: (5 * PX_PER_MM) / units, color: amber, weight: 4, fill: false, interactive: false }).addTo(g);
    if (highlight === 'ends') [A, B].forEach((c) => L.circle(at(c), { radius: (2.5 * PX_PER_MM) / units, color: amber, weight: 4, fill: false, interactive: false }).addTo(g));
    if (highlight === 'meridian') {
      const m = leg(from, to).mid;
      const ll = (p: LatLon) => at(toChart(p));
      L.polyline([ll({ lat: m.lat - 0.2, lon: m.lon }), ll({ lat: m.lat + 0.2, lon: m.lon })], { color: '#1e50c8', weight: 3, dashArray: '10 6', interactive: false }).addTo(g);
    }
    if (highlight === 'printed') {
      const m = leg(from, to).mid, lon = Math.round(m.lon * 4) / 4;
      const ll = (p: LatLon) => at(toChart(p));
      L.polyline([ll({ lat: m.lat - 0.3, lon }), ll({ lat: m.lat + 0.3, lon })], { color: amber, weight: 10, opacity: 0.45, interactive: false }).addTo(g);
    }
    if (highlight === 'isogonals') {
      const v = leg(from, to).variation.between;
      (iso.lines as { variationE: number; points: number[][] }[]).filter((l) => v.includes(l.variationE)).forEach((l) =>
        L.polyline(l.points.map(([x, y]) => at({ x, y })), { color: amber, weight: 10, opacity: 0.45, interactive: false }).addTo(g));
      L.circle(at(M), { radius: (2.5 * PX_PER_MM) / units, color: amber, weight: 4, fill: false, interactive: false }).addTo(g);
    }
  }, [map, from, to, highlight]);

  // a new leg: bring both ends into view
  useEffect(() => {
    if (!map || !from || !to) return;
    const ll = (p: LatLon) => { const c = toChart(p); return map.unproject([c.x, c.y], CHART.maxZoom); };
    map.fitBounds(L.latLngBounds([ll(from), ll(to)]), { padding: [60, 60] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, from?.id, to?.id]);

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
        {map && (
          <ChartTools map={map} protractor={protractor} dividers={dividers} onProtractor={onProtractor} onDividers={onDividers} guide={guide} grab={grab} onHolding={setHeld} />
        )}
        {flash && (
            <div key={flash.n} className={`${flash.kind === 'ok' ? 'vfr-ok' : 'vfr-shown'} pointer-events-none absolute inset-0 z-[700]`} role="status" aria-live="polite">
              {flash.kind === 'ok' ? (
                <div className="vfr-ok-pop absolute left-1/2 top-[18%] flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2 text-lg font-semibold text-white shadow-lg">
                  <Check className="h-5 w-5" strokeWidth={3} /> Correct!
                </div>
              ) : (
                <div className="vfr-ok-pop absolute left-1/2 top-[18%] flex items-center gap-2 rounded-full bg-sky-700 px-4 py-1.5 font-semibold text-white shadow-lg">
                  <Eye className="h-4 w-4" /> That is how it is done. Now you try.
                </div>
              )}
            </div>
        )}
        <div className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1">
          <div className="flex flex-wrap justify-end gap-1">
            <Button size="sm" variant={from ? 'default' : 'secondary'} className="shadow" onClick={() => (from ? closeLeg() : newLeg())} aria-pressed={!!from}>
              <Route className="h-4 w-4 sm:mr-1.5" />
              <span className="sr-only sm:not-sr-only">Leg exercise</span>
            </Button>
            <Button size="sm" variant={protractor ? 'default' : 'secondary'} className="shadow" onClick={() => setProtractor(protractor ? null : centre())} aria-pressed={!!protractor}>
              <Compass className="h-4 w-4 sm:mr-1.5" />
              <span className="sr-only sm:not-sr-only">Protractor</span>
            </Button>
            <Button size="sm" variant={dividers ? 'default' : 'secondary'} className="shadow"
              onClick={() => { const c = centre(); setDividers(dividers || !c ? null : { a: { x: c.x - 3 * NM_PX, y: c.y }, b: { x: c.x + 3 * NM_PX, y: c.y } }); }} aria-pressed={!!dividers}>
              <Spline className="h-4 w-4 sm:mr-1.5" />
              <span className="sr-only sm:not-sr-only">Dividers</span>
            </Button>
            <Button size="sm" variant="secondary" className="shadow" onClick={() => setPanel(!panel)} aria-expanded={panel}>
              <Layers className="h-4 w-4 sm:mr-1.5" />
              <span className="sr-only sm:not-sr-only">Layers</span>
            </Button>
          </div>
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
        {from && to && (
          <div className="absolute bottom-2 left-2 z-[1000] max-h-[50%] sm:max-h-[55%] w-[min(380px,calc(100%-16px))] overflow-auto rounded-md border bg-card p-3 shadow-lg">
            {teach ? (
              <TeachPanel key={`${from.id}~${to.id}`} from={from} to={to} protractor={protractor} dividers={dividers} held={held}
                setProtractor={setProtractor} setDividers={setDividers} onHighlight={setHighlight} onGrab={setGrab} onSuccess={onSuccess} onNudge={nudge}
                onFit={fitClear}
                onExit={() => setTeach(false)} onOwn={newLeg} />
            ) : (
              <LegPanel key={`${from.id}~${to.id}`} from={from} to={to} checked={checked} onCheck={() => setChecked(true)} onNew={newLeg} onClose={closeLeg} onTeach={() => setTeach(true)} />
            )}
          </div>
        )}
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
