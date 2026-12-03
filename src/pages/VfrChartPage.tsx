import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from '@/components/ui/button';
import { CHART, fromChart, fmtLatLon, type LatLon } from '@/lib/vfr/geo';

const TILES = `${import.meta.env.BASE_URL}vfr/si-2026/{z}/{x}/{y}.webp`;

/** The Slovenian VFR chart, sharp at any zoom, with the latitude and longitude under the pointer or finger. */
export function VfrChartPage() {
  const box = useRef<HTMLDivElement>(null);
  const [here, setHere] = useState<LatLon | null>(null);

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
    L.tileLayer(TILES, {
      tileSize: CHART.tile,
      maxNativeZoom: CHART.maxZoom,
      minNativeZoom: 0,
      bounds,
      noWrap: true,
      keepBuffer: 4,
    }).addTo(map);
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
    return () => { ro.disconnect(); map.remove(); };
  }, []);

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
      <div ref={box} className="vfr-map relative min-h-0 flex-1" style={{ touchAction: 'none', background: '#fff' }} aria-label="VFR chart of Slovenia" />
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t bg-card px-4 py-1.5 text-xs">
        <span className="tabular-nums" aria-live="polite">
          {here ? fmtLatLon(here) : 'Point at the chart (or tap it) to see its latitude and longitude.'}
        </span>
        <span className="text-muted-foreground">© Slovenia Control. Not for navigation; for training only.</span>
      </footer>
    </div>
  );
}
