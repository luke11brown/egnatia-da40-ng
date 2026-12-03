import { useState, useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FlightComputer } from "@/components/cr3/FlightComputer";
import type {
  Annotation,
  DrawMode,
  AnnotateAction,
} from "@/components/cr3/FlightComputer";
import { useZoomPan } from "@/hooks/useZoomPan";
import {
  RefreshCw as FlipIcon,
  RotateCcw,
  Home,
  ZoomIn,
  ZoomOut,
  MousePointer,
  Circle,
  Minus,
  Eraser,
  Trash2,
  Pencil,
  Hand,
} from "lucide-react";

type Side = "calculator" | "wind";

const INITIAL_ROTATIONS: Record<string, number> = {
  "calc-rear": 0,
  "calc-inner": 0,
  "calc-cursor": 0,
  "wind-rear": 0,
  "wind-inner": 0,
  "wind-overlay": 0,
  "wind-center": 0,
};

// Tall screen: controls under the dial; the dial takes the height the controls leave (measured, not guessed).
// Wide and short (phone on its side, the half-height split pane): dial on the left, controls beside it.
// Where space is tight the buttons go icon-only.
function computeLayout(ctrlH: number | null) {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const LABEL = 20 + 24; // side label + page padding
  const est = (compact: boolean) => ctrlH ?? (compact ? 150 : 210);
  const stackedFull = Math.min(w - 32, h - LABEL - est(false), 600);
  const sideways =
    h < 640 && w > h * 0.8 && stackedFull < Math.min(h - 48, 600) * 0.85;
  if (sideways) {
    const compact = w < 640;
    const ctrl = compact ? 104 : 290;
    return {
      size: Math.max(160, Math.min(h - 48, w - ctrl - 52, 600)),
      sideways,
      compact,
    };
  }
  const compact = w < 480 && h - LABEL - 210 < w - 32;
  return {
    size: Math.max(160, Math.min(w - 32, h - LABEL - est(compact) - 8, 600)),
    sideways,
    compact,
  };
}

function useViewportSize(ctrlH: number | null) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const handler = () => setTick((t) => t + 1);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  return computeLayout(ctrlH);
}

const btnClass =
  "flex items-center gap-1.5 rounded-lg bg-zinc-700 px-3 py-2 text-sm font-medium text-zinc-100 transition hover:bg-zinc-600 active:bg-zinc-500";

let nextId = 1;

export function CR3Page() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // ?side=wind opens on the wind side; ?embed=1 is the pane beside a practice task (no HOME button)
  const embedded = params.get("embed") === "1";
  const [side, setSide] = useState<Side>(
    params.get("side") === "wind" ? "wind" : "calculator",
  );
  const [rotations, setRotations] = useState(INITIAL_ROTATIONS);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [drawMode, setDrawMode] = useState<DrawMode>("rotate");
  // the controls' real height under the dial, so the dial never pushes them off screen
  const [ctrlEl, setCtrlEl] = useState<HTMLDivElement | null>(null);
  const [ctrlH, setCtrlH] = useState<number | null>(null);
  useEffect(() => {
    if (!ctrlEl) return;
    const ro = new ResizeObserver(() =>
      setCtrlH(Math.ceil(ctrlEl.getBoundingClientRect().height)),
    );
    ro.observe(ctrlEl);
    return () => ro.disconnect();
  }, [ctrlEl]);
  const { size, sideways, compact } = useViewportSize(ctrlH);
  const {
    state: zoom,
    reset: resetZoom,
    zoomIn,
    zoomOut,
    zoomAt,
    panBy,
    transform,
    maxScale,
  } = useZoomPan(size);

  // pan (Hand tool, or two fingers) and pinch / Ctrl+wheel zoom on the dial; a plain wheel scrolls the page
  const viewRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ d: number; cx: number; cy: number } | null>(null);
  const centreOf = (r: DOMRect) => ({
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
  });
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const c = centreOf(el.getBoundingClientRect());
      zoomAt(Math.exp(-e.deltaY * 0.002), e.clientX - c.x, e.clientY - c.y);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);
  const twoFinger = () => {
    const [a, b] = [...pointers.current.values()];
    return {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
    };
  };
  const onViewDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      gesture.current = twoFinger();
      e.stopPropagation(); // the second finger is a gesture, not a disc grab
    }
  };
  const onViewMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.current && pointers.current.size >= 2) {
      e.stopPropagation();
      const g = twoFinger();
      const c = centreOf(viewRef.current!.getBoundingClientRect());
      panBy(g.cx - gesture.current.cx, g.cy - gesture.current.cy);
      if (gesture.current.d > 0)
        zoomAt(g.d / gesture.current.d, g.cx - c.x, g.cy - c.y);
      gesture.current = g;
    } else if (drawMode === "pan" && e.buttons) {
      panBy(e.clientX - prev.x, e.clientY - prev.y);
    }
  };
  const onViewUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
  };

  const handleRotate = useCallback((key: string, angle: number) => {
    setRotations((prev) => ({ ...prev, [key]: angle }));
  }, []);

  const handleAnnotate = useCallback((action: AnnotateAction) => {
    if (action.action === "add") {
      setAnnotations((prev) => [
        ...prev,
        { ...action.ann, id: `a${nextId++}` } as Annotation,
      ]);
    } else {
      setAnnotations((prev) => prev.filter((a) => a.id !== action.id));
    }
  }, []);

  const handleFlip = () => {
    setSide((s) => (s === "calculator" ? "wind" : "calculator"));
    setDrawMode("rotate");
  };

  const handleReset = () => {
    setRotations(INITIAL_ROTATIONS);
    resetZoom();
  };

  const label = side === "calculator" ? "Calculator Side" : "Wind Side";
  const isZoomed = zoom.scale > 1;

  return (
    <div
      className={`flex h-dvh items-center overflow-auto bg-zinc-900 py-3 select-none ${
        sideways ? "flex-row justify-center gap-4 px-3" : "flex-col"
      }`}
    >
      <div
        className={`flex shrink-0 flex-col items-center ${sideways ? "" : "mt-auto"}`}
      >
        <div className="mb-1 text-xs font-medium tracking-wide text-zinc-400 uppercase">
          {label}
          {isZoomed && (
            <span className="ml-2 text-zinc-500">
              {Math.round(zoom.scale * 100)}%
            </span>
          )}
        </div>

        {/* Flight computer viewport — clips overflow when zoomed */}
        <div
          ref={viewRef}
          className="relative shrink-0 overflow-hidden"
          style={{ width: size, height: size, touchAction: "none" }}
          onPointerDownCapture={onViewDown}
          onPointerMoveCapture={onViewMove}
          onPointerUpCapture={onViewUp}
          onPointerCancelCapture={onViewUp}
        >
          <div
            style={{
              width: size,
              height: size,
              transform,
              transformOrigin: "center",
            }}
          >
            <FlightComputer
              side={side}
              rotations={rotations}
              onRotate={handleRotate}
              size={size}
              annotations={annotations}
              drawMode={drawMode}
              onAnnotate={handleAnnotate}
            />
          </div>
        </div>
      </div>

      {/* Controls — always on top */}
      <div
        ref={setCtrlEl}
        className={`flex shrink-0 flex-col items-center ${sideways ? (compact ? "w-[104px]" : "max-w-[290px]") : "mb-auto"}`}
      >
        <div
          className={`relative z-50 mt-3 flex items-center gap-2 rounded-xl py-2  ${compact ? "px-1" : "px-3"}`}
        >
          <button
            onClick={zoomOut}
            disabled={zoom.scale <= 1}
            className={btnClass + " disabled:opacity-30"}
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          {!compact && (
            <span className="w-12 text-center text-xs text-zinc-400">
              {Math.round(zoom.scale * 100)}%
            </span>
          )}
          <button
            onClick={zoomIn}
            disabled={zoom.scale >= maxScale}
            className={btnClass + " disabled:opacity-30"}
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        {
          <div className="relative z-50 mt-2 flex flex-wrap items-center justify-center gap-1 rounded-xl px-2 py-1.5 ">
            {[
              {
                mode: "rotate" as DrawMode,
                icon: MousePointer,
                label: "Rotate",
              },
              { mode: "pan" as DrawMode, icon: Hand, label: "Move" },
              { mode: "pen" as DrawMode, icon: Pencil, label: "Pen" },
              { mode: "dot" as DrawMode, icon: Circle, label: "Dot" },
              { mode: "line" as DrawMode, icon: Minus, label: "Line" },
              { mode: "erase" as DrawMode, icon: Eraser, label: "Erase" },
            ].map(({ mode, icon: Icon, label }) => (
              <button
                key={mode}
                title={label}
                aria-label={label}
                onClick={() => setDrawMode(mode)}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  drawMode === mode
                    ? "bg-blue-600 text-white"
                    : "bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {!compact && label}
              </button>
            ))}
            {annotations.some((a) => a.side === side) && (
              <button
                onClick={() =>
                  setAnnotations((prev) => prev.filter((a) => a.side !== side))
                }
                title="Clear the marks on this side"
                aria-label="Clear"
                className="flex items-center gap-1 rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {!compact && "Clear"}
              </button>
            )}
          </div>
        }

        <div className="relative z-50 mt-3 flex flex-wrap justify-center gap-3 rounded-xl px-3 py-2 ">
          <button
            onClick={handleFlip}
            className={btnClass}
            title="Flip to the other side"
            aria-label="Flip"
          >
            <FlipIcon className="h-4 w-4" />
            {!compact && "FLIP"}
          </button>
          <button
            onClick={handleReset}
            className={btnClass}
            title="Reset discs and zoom"
            aria-label="Reset"
          >
            <RotateCcw className="h-4 w-4" />
            {!compact && "RESET"}
          </button>
          {!embedded && (
            <button onClick={() => navigate("/")} className={btnClass}>
              <Home className="h-4 w-4" />
              {!compact && "HOME"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
