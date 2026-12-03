import { useState, useCallback } from 'react';

interface ZoomPanState {
  scale: number;
  /** offset of the dial's centre from the viewport's centre, in screen pixels */
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 1.25;

/** keep the zoomed dial covering the whole viewport (no empty edges) */
function clamp(s: ZoomPanState, size: number): ZoomPanState {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s.scale));
  const m = (size * (scale - 1)) / 2;
  return { scale, x: Math.max(-m, Math.min(m, s.x)), y: Math.max(-m, Math.min(m, s.y)) };
}

export function useZoomPan(size: number) {
  const [state, setState] = useState<ZoomPanState>({ scale: 1, x: 0, y: 0 });

  const reset = useCallback(() => setState({ scale: 1, x: 0, y: 0 }), []);

  /** zoom by a factor, keeping the point (px, py) — relative to the viewport centre — where it is */
  const zoomAt = useCallback(
    (factor: number, px = 0, py = 0) =>
      setState((s) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s.scale * factor));
        const k = scale / s.scale;
        return clamp({ scale, x: px - (px - s.x) * k, y: py - (py - s.y) * k }, size);
      }),
    [size],
  );
  const zoomIn = useCallback(() => zoomAt(ZOOM_STEP), [zoomAt]);
  const zoomOut = useCallback(() => zoomAt(1 / ZOOM_STEP), [zoomAt]);
  const panBy = useCallback((dx: number, dy: number) => setState((s) => clamp({ ...s, x: s.x + dx, y: s.y + dy }, size)), [size]);

  const transform = `translate(${state.x}px, ${state.y}px) scale(${state.scale})`;
  return { state, reset, zoomIn, zoomOut, zoomAt, panBy, transform, maxScale: MAX_SCALE };
}
