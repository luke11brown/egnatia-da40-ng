import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Eye, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { STEPS, makeCtx, fitFor, PX_PER_MM, type Dividers, type Grab, type Highlight, type Placed } from '@/lib/vfr/teach';
import { fmtCourse, fmtVar, wrap360 } from '@/lib/vfr/nav';
import type { ChartPoint } from '@/lib/vfr/legExercise';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** "Teach me": deck 3's method for one leg, a step at a time, each step checked from what the student did. */
export function TeachPanel({ from, to, protractor, dividers, setProtractor, setDividers, onHighlight, onFit, onGrab, onSuccess, onExit, onOwn }: {
  from: ChartPoint; to: ChartPoint;
  protractor: Placed | null; dividers: Dividers | null;
  setProtractor: (p: Placed | null) => void; setDividers: (d: Dividers | null) => void;
  onHighlight: (h: Highlight) => void; onExit: () => void; onOwn: () => void;
  /** The tool part to take hold of, while the step is not yet right. */
  onGrab: (g: Grab | null) => void;
  /** A step has just become right. */
  onSuccess: () => void;
  /** Bring a box (chart px) into view. */
  onFit: (a: { x: number; y: number }, b: { x: number; y: number }) => void;
}) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [tried, setTried] = useState(false);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const anim = useRef(0);
  const done = i >= STEPS.length;
  const step = STEPS[Math.min(i, STEPS.length - 1)];
  const ctx = useMemo(() => makeCtx(from, to, protractor, dividers, answers), [from, to, protractor, dividers, answers]);

  // the step's highlight on the chart; its tool laid down near the leg (not on it: placing it is the exercise)
  useEffect(() => {
    onHighlight(done ? null : step.highlight);
    if (done) return;
    const off = { x: ctx.M.x + 30 * PX_PER_MM, y: ctx.M.y + 20 * PX_PER_MM };
    if (step.tool === 'protractor' && !protractor) setProtractor({ ...off, rot: 25 });
    if (step.tool === 'dividers' && !dividers) setDividers({ a: { x: off.x - 8 * PX_PER_MM, y: off.y }, b: { x: off.x + 8 * PX_PER_MM, y: off.y } });
    // the dividers work on the leg itself: put the protractor away
    if (step.tool === 'dividers' && protractor) setProtractor(null);
    const box = fitFor(step, ctx);
    if (box) onFit(box[0], box[1]);
    setDraft(step.input ? answers[step.input.key] ?? '' : '');
    setTried(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);
  useEffect(() => () => { cancelAnimationFrame(anim.current); onHighlight(null); }, [onHighlight]);

  const typed = step.input ? { ...answers, [step.input.key]: draft } : answers;
  const result = step.check?.(step.input ? { ...ctx, answers: typed } : ctx);
  const ok = !step.check || (step.input ? tried && !!result?.ok : !!result?.ok);

  // the part to grab flashes until the step is right; the moment it is right, say so
  const shown = useRef(false);
  useEffect(() => { onGrab(!done && !ok ? step.grab ?? null : null); }, [done, ok, step, onGrab]);
  useEffect(() => { shown.current = false; }, [i]);
  useEffect(() => {
    if (!done && step.check && ok && !shown.current) { shown.current = true; onSuccess(); }
    if (!ok) shown.current = false;
  }, [ok, done, step, onSuccess]);
  useEffect(() => () => onGrab(null), [onGrab]);

  const showMe = () => {
    const target = step.show?.(ctx);
    if (!target) return;
    cancelAnimationFrame(anim.current);
    const p0 = protractor, d0 = dividers, t0 = performance.now(), T = 900;
    const frame = (t: number) => {
      const k = ease(Math.min(1, (t - t0) / T));
      if (target.protractor) {
        const s = p0 ?? target.protractor;
        setProtractor({ x: lerp(s.x, target.protractor.x, k), y: lerp(s.y, target.protractor.y, k), rot: wrap360(lerpAngle(s.rot, target.protractor.rot, k)) });
      }
      if (target.dividers) {
        const s = d0 ?? target.dividers;
        setDividers({
          a: { x: lerp(s.a.x, target.dividers.a.x, k), y: lerp(s.a.y, target.dividers.a.y, k) },
          b: { x: lerp(s.b.x, target.dividers.b.x, k), y: lerp(s.b.y, target.dividers.b.y, k) },
        });
      }
      if (k < 1) anim.current = requestAnimationFrame(frame);
    };
    anim.current = requestAnimationFrame(frame);
  };
  const next = (skip = false) => {
    if (step.input) setAnswers(typed);
    if (skip) setSkipped(new Set(skipped).add(step.id));
    setI(i + 1);
  };

  if (done) {
    const l = ctx.l;
    return (
      <div className="space-y-2 text-sm">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-semibold">Teach me: done</h2>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onExit} aria-label="Close Teach me"><X className="h-4 w-4" /></Button>
        </div>
        <p>{from.id} to {to.id}, worked as in the lesson:</p>
        <ul className="space-y-0.5 rounded border bg-muted/40 p-2 text-xs">
          <li><b>TC {fmtCourse(l.trueCourse)}</b>: measured at the mid-point, against the meridian.</li>
          <li><b>Distance {l.distanceNm.toFixed(1)} NM</b>: dividers, then minutes of latitude on a meridian.</li>
          <li><b>VAR {fmtVar(l.variation.value)}</b>: between the isogonic lines.</li>
          <li><b>MC</b> = TC − VAR = <b>{fmtCourse(l.magneticCourse)}</b> (CDMVT: T = M + VAR).</li>
        </ul>
        {skipped.size > 0 && <p className="text-xs text-muted-foreground">You skipped {skipped.size} step{skipped.size > 1 ? 's' : ''}.</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onOwn}>Try one on your own</Button>
          <Button size="sm" variant="outline" onClick={() => { setAnswers({}); setSkipped(new Set()); setI(0); }}>Teach me again</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Teach me · step {i + 1} of {STEPS.length}</p>
          <h2 className="font-semibold">{step.title}</h2>
        </div>
        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onExit} aria-label="Close Teach me"><X className="h-4 w-4" /></Button>
      </div>
      <div className="h-1 w-full overflow-hidden rounded bg-muted">
        <div className="h-full bg-primary transition-all" style={{ width: `${(i / STEPS.length) * 100}%` }} />
      </div>
      <p>{step.text(ctx)}</p>
      {step.input && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setTried(true); }}>
          <label htmlFor="teach-in" className="w-full text-xs text-muted-foreground">{step.input.label}</label>
          <Input id="teach-in" autoComplete="off" inputMode={step.input.key === 'var' ? 'text' : 'decimal'} placeholder={step.input.placeholder}
            value={draft} onChange={(e) => { setDraft(e.target.value); setTried(false); }} className="h-8 w-28" />
          <span className="text-muted-foreground">{step.input.unit}</span>
          <Button type="submit" size="sm" variant="outline">Check</Button>
        </form>
      )}
      <div aria-live="polite" className="min-h-[1.25rem] text-xs">
        {step.check && ok && <span className="font-semibold text-emerald-700 dark:text-emerald-400"><Check className="mr-1 inline h-3.5 w-3.5" />Right.</span>}
        {step.check && !ok && result?.hint && (!step.input || tried) && <span className="text-amber-800 dark:text-amber-300">{result.hint}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft className="mr-1 h-3.5 w-3.5" />Back</Button>
        {step.show && <Button size="sm" variant="outline" onClick={showMe}><Eye className="mr-1 h-3.5 w-3.5" />Show me</Button>}
        <Button size="sm" disabled={!ok} onClick={() => next()}>Next</Button>
        {!ok && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => next(true)}>Skip</button>}
      </div>
    </div>
  );
}
