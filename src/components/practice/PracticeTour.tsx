import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { findVisible, go, lastDir, startTour, stopTour, useSeen, useTour, type PracticeStep } from './tourStore';

const PAD = 6;
const GAP = 10;

export function TourHost() {
  const t = useTour();
  const step = t ? t.steps[t.i] : null;
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const tip = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [tipH, setTipH] = useState(180);

  // follow the target: on step change bring it into view, then measure on every scroll / resize / tick
  useEffect(() => {
    if (!step) return;
    let gone = 0;
    const first = findVisible(step.target);
    // centre it: "nearest" can leave it under the pinned task
    first?.scrollIntoView({ block: 'center', inline: 'nearest' });
    const measure = () => {
      const el = findVisible(step.target);
      if (!el) return false;
      setRect(el.getBoundingClientRect());
      setVp({ w: window.innerWidth, h: window.innerHeight });
      return true;
    };
    const tickFn = () => {
      if (measure()) { gone = 0; return; }
      if (++gone > 3) go(lastDir());        // gone for good: skip it the way the student is moving
    };
    const update = () => { measure(); };
    const id0 = window.setTimeout(() => { setRect(null); tickFn(); }, 0);
    const tick = window.setInterval(tickFn, 250);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.clearTimeout(id0);
      window.clearInterval(tick);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [step]);

  useLayoutEffect(() => { if (tip.current) setTipH(tip.current.offsetHeight); }, [step, rect]);

  // while a tour runs the page behind is shown, not used: no Tab, typing or clicks reach it; focus comes back after
  const active = !!t;
  useEffect(() => {
    if (!active) return;
    const root = document.getElementById('root');
    const back = document.activeElement as HTMLElement | null;
    if (root) root.inert = true;
    return () => {
      if (root) root.inert = false;
      back?.focus?.({ preventScroll: true });
    };
  }, [active]);
  // leaving the page ends the tour
  useEffect(() => stopTour, []);
  useEffect(() => { if (step) next.current?.focus({ preventScroll: true }); }, [step]);

  // the tour owns Escape and the arrows while it runs (capture phase, before the graph's own keys)
  useEffect(() => {
    if (!t) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stopTour(); }
      else if (!typing && e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (!typing && e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [t]);

  if (!t || !step || !rect) return null;
  const { w, h } = vp.w ? vp : { w: window.innerWidth, h: window.innerHeight };
  const r = { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + 2 * PAD, height: rect.height + 2 * PAD };
  const tipW = Math.min(340, w - 24);
  // below the target if it fits, else above, else over the bottom of the screen
  const below = r.top + r.height + GAP;
  const above = r.top - GAP - tipH;
  const top = below + tipH <= h - 12 ? below : above >= 12 ? above : Math.max(12, h - tipH - 12);
  const left = Math.max(12, Math.min(r.left + r.width / 2 - tipW / 2, w - tipW - 12));
  const last = t.i === t.steps.length - 1;

  return createPortal(
    <>
      <svg className="fixed inset-0" style={{ zIndex: 70, width: w, height: h }} aria-hidden="true">
        <path
          d={`M0 0H${w}V${h}H0Z M${r.left} ${r.top}h${r.width}v${r.height}h${-r.width}Z`}
          fillRule="evenodd"
          className="fill-black/50"
        />
        <rect x={r.left} y={r.top} width={r.width} height={r.height} rx={6} className="fill-transparent stroke-white" strokeWidth={2} />
      </svg>
      {/* the highlighted element is shown, not used, during the tour */}
      <div className="fixed" style={{ zIndex: 70, ...r }} aria-hidden="true" />
      <div
        ref={tip}
        role="dialog"
        aria-modal="true"
        aria-labelledby="practice-tour-title"
        aria-live="polite"
        className="fixed rounded-lg border bg-card p-4 shadow-xl"
        style={{ zIndex: 80, top, left, width: tipW }}
      >
        <p id="practice-tour-title" className="text-sm font-semibold">{step.title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{step.content}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t.i + 1} of {t.steps.length}</span>
          <div className="flex gap-1.5">
            {t.i > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => go(-1)}>Back</Button>}
            <Button type="button" size="sm" variant="ghost" onClick={stopTour}>Skip tour</Button>
            <Button ref={next} type="button" size="sm" onClick={() => go(1)}>{last ? 'Done' : 'Next'}</Button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}


/** "How to use" button for one part of the page; a dot until its tour has been seen once */
export function TourButton({ id, steps, label = 'How to use', before, iconOnly }: { id: string; steps: PracticeStep[]; label?: string; before?: () => void; iconOnly?: boolean }) {
  const seen = useSeen(id);
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="relative h-7 px-2 text-xs"
      title={label}
      onClick={() => { before?.(); window.setTimeout(() => startTour(id, steps), 60); }}
    >
      <CircleHelp className={iconOnly ? 'h-4 w-4' : 'mr-1 h-4 w-4'} />{iconOnly ? <span className="sr-only">{label}</span> : label}
      {!seen && <span className="absolute right-0.5 top-0.5 h-2 w-2 animate-pulse rounded-full bg-sky-500" aria-label="new" />}
    </Button>
  );
}
