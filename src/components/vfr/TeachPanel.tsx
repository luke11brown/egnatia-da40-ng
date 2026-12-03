import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, ChevronUp, Eye, Hand, RotateCcw, RotateCw, SkipForward, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { STEPS, makeCtx, fitFor, PX_PER_MM, type Dividers, type Grab, type Highlight, type Placed } from '@/lib/vfr/teach';
import { fmtCourse, fmtVar, wrap360 } from '@/lib/vfr/nav';
import type { ChartPoint } from '@/lib/vfr/legExercise';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** How a checked step ended: right first time, right after help (a wrong try or Show me), shown, or skipped. */
type Outcome = 'first' | 'helped' | 'shown' | 'skipped';
export type Success = 'ok' | 'shown';

/** Grips that a nudge can move: the protractor, or the dividers carried by the hinge (not the single points). */
const NUDGE: Partial<Record<Grab, true>> = { 'protractor-band': true, 'protractor-n': true, 'dividers-carry': true };

const MARK: Record<Outcome, { icon: ReactNode; text: string; cls: string }> = {
  first: { icon: <Check className="h-3.5 w-3.5" />, text: 'right first time', cls: 'text-emerald-700 dark:text-emerald-400' },
  helped: { icon: <Check className="h-3.5 w-3.5" />, text: 'right after help', cls: 'text-amber-700 dark:text-amber-400' },
  shown: { icon: <Eye className="h-3.5 w-3.5" />, text: 'shown', cls: 'text-sky-700 dark:text-sky-400' },
  skipped: { icon: <SkipForward className="h-3.5 w-3.5" />, text: 'skipped', cls: 'text-muted-foreground' },
};

/** "Teach me": deck 3's method for one leg, a step at a time, each step checked from what the student did. */
export function TeachPanel({ from, to, protractor, dividers, held, setProtractor, setDividers, onHighlight, onFit, onGrab, onSuccess, onNudge, onExit, onOwn }: {
  from: ChartPoint; to: ChartPoint;
  protractor: Placed | null; dividers: Dividers | null;
  /** The student is holding a tool: judge the step only once it is put down. */
  held: boolean;
  setProtractor: (p: Placed | null) => void; setDividers: (d: Dividers | null) => void;
  onHighlight: (h: Highlight) => void; onExit: () => void; onOwn: () => void;
  /** Bring a box (chart px) into view. */
  onFit: (a: { x: number; y: number }, b: { x: number; y: number }) => void;
  /** The tool part to take hold of, while the step is not yet the student's own work. */
  onGrab: (g: Grab | null) => void;
  /** A step has just become right: by the student ('ok'), or because Show me put the tool there ('shown'). */
  onSuccess: (kind: Success) => void;
  /** Move the step's tool by mm and turn it by degrees. */
  onNudge: (tool: 'protractor' | 'dividers', dx: number, dy: number, dRot: number) => void;
}) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [tried, setTried] = useState(false);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [shown, setShown] = useState(false); // the tool is where Show me put it
  const [helped, setHelped] = useState(false); // this step had a wrong try or a Show me
  const [small, setSmall] = useState(false); // folded to its title and buttons, to free the map on a phone
  const before = useRef<{ p: Placed | null; d: Dividers | null }>({ p: null, d: null });
  const anim = useRef(0);
  const done = i >= STEPS.length;
  const step = STEPS[Math.min(i, STEPS.length - 1)];
  const ctx = useMemo(() => makeCtx(from, to, protractor, dividers, answers), [from, to, protractor, dividers, answers]);

  // a new step: its highlight on the chart, its tool laid down near the leg (placing it is the exercise), its view
  useEffect(() => {
    onHighlight(done ? null : step.highlight);
    setShown(false);
    setHelped(false);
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
  useEffect(() => () => { cancelAnimationFrame(anim.current); onHighlight(null); onGrab(null); }, [onHighlight, onGrab]);

  const typed = step.input ? { ...answers, [step.input.key]: draft } : answers;
  const result = step.check?.(step.input ? { ...ctx, answers: typed } : ctx);
  const ok = !step.check || (step.input ? tried && !!result?.ok : !held && !!result?.ok);
  // a tool step that is right only because Show me put it there; moving the tool off it makes it the student's again
  const byShow = shown && !step.input;

  // the part to grab flashes until the step is the student's own; the moment it is right, say so — praise doing, not watching
  const said = useRef(false);
  useEffect(() => { onGrab(!done && (!ok || byShow) ? step.grab ?? null : null); }, [done, ok, byShow, step, onGrab]);
  useEffect(() => {
    if (!done && step.check && ok && !said.current) { said.current = true; onSuccess(byShow ? 'shown' : 'ok'); }
    if (!ok) { said.current = false; if (shown && !anim.current) setShown(false); }
  }, [ok, done, step, byShow, shown, onSuccess]);
  useEffect(() => { said.current = false; }, [i]);

  const showMe = () => {
    const target = step.show?.(ctx);
    if (!target) return;
    cancelAnimationFrame(anim.current);
    before.current = { p: protractor, d: dividers };
    setShown(true);
    setHelped(true);
    said.current = false;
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
      anim.current = k < 1 ? requestAnimationFrame(frame) : 0;
    };
    anim.current = requestAnimationFrame(frame);
  };
  /** Put the tool back where it was before Show me, so the student can do it. */
  const tryYourself = () => {
    cancelAnimationFrame(anim.current);
    anim.current = 0;
    if (before.current.p) setProtractor(before.current.p);
    if (before.current.d) setDividers(before.current.d);
    setShown(false);
  };
  const next = (skip = false) => {
    if (step.input) setAnswers(typed);
    if (step.check) setOutcomes({ ...outcomes, [step.id]: skip ? 'skipped' : byShow ? 'shown' : helped ? 'helped' : 'first' });
    setI(i + 1);
  };
  const submit = () => {
    setTried(true);
    if (!result?.ok) setHelped(true);
  };

  if (done) {
    const l = ctx.l;
    const checked = STEPS.filter((s) => s.check);
    const first = checked.filter((s) => outcomes[s.id] === 'first').length;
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
        <p className="text-xs font-medium">How it went: {first} of {checked.length} steps right first time.</p>
        <ul className="space-y-0.5 text-xs">
          {checked.map((s) => {
            const m = MARK[outcomes[s.id] ?? 'skipped'];
            return <li key={s.id} className="flex items-center gap-1.5"><span className={m.cls}>{m.icon}</span>{s.title}: <span className={m.cls}>{m.text}</span></li>;
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onOwn}>Try one on your own</Button>
          <Button size="sm" variant="outline" onClick={() => { setAnswers({}); setOutcomes({}); setI(0); }}>Teach me again</Button>
        </div>
      </div>
    );
  }

  const nudgeTool = step.grab && NUDGE[step.grab] ? (step.tool as 'protractor' | 'dividers') : null;
  const nb = (label: string, icon: ReactNode, dx: number, dy: number, dr: number) => (
    <Button size="sm" variant="outline" className="h-7 w-7 p-0" aria-label={label} title={label} onClick={() => nudgeTool && onNudge(nudgeTool, dx, dy, dr)}>{icon}</Button>
  );

  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Teach me · step {i + 1} of {STEPS.length}</p>
          <h2 className="font-semibold">{step.title}</h2>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setSmall(!small)} aria-label={small ? 'Show the step' : 'Fold the step away'} aria-expanded={!small}>
            {small ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onExit} aria-label="Close Teach me"><X className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="h-1 w-full overflow-hidden rounded bg-muted">
        <div className="h-full bg-primary transition-all" style={{ width: `${(i / STEPS.length) * 100}%` }} />
      </div>
      {!small && <p>{step.text(ctx)}</p>}
      {nudgeTool && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-xs text-muted-foreground">Fine moves:</span>
          {nb('Move left 0.5 mm', <ArrowLeft className="h-3.5 w-3.5" />, -0.5, 0, 0)}
          {nb('Move up 0.5 mm', <ArrowUp className="h-3.5 w-3.5" />, 0, -0.5, 0)}
          {nb('Move down 0.5 mm', <ArrowDown className="h-3.5 w-3.5" />, 0, 0.5, 0)}
          {nb('Move right 0.5 mm', <ArrowRight className="h-3.5 w-3.5" />, 0.5, 0, 0)}
          {nb('Turn left 0.5°', <RotateCcw className="h-3.5 w-3.5" />, 0, 0, -0.5)}
          {nb('Turn right 0.5°', <RotateCw className="h-3.5 w-3.5" />, 0, 0, 0.5)}
          <span className="hidden w-full text-[11px] text-muted-foreground sm:block">Or the arrow keys and [ ]. Hold Shift while dragging to move slowly.</span>
        </div>
      )}
      {step.input && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label htmlFor="teach-in" className="w-full text-xs text-muted-foreground">{step.input.label}</label>
          <Input id="teach-in" autoComplete="off" inputMode={step.input.key === 'var' ? 'text' : 'decimal'} placeholder={step.input.placeholder}
            value={draft} onChange={(e) => { setDraft(e.target.value); setTried(false); }} className="h-8 w-28" />
          <span className="text-muted-foreground">{step.input.unit}</span>
          <Button type="submit" size="sm" variant="outline">Check</Button>
        </form>
      )}
      <div aria-live="polite" className="min-h-[1.25rem] text-xs">
        {step.check && ok && byShow && (
          <span className="flex flex-wrap items-center gap-2 text-sky-800 dark:text-sky-300">
            <span><Eye className="mr-1 inline h-3.5 w-3.5" />That is how it is done.</span>
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={tryYourself}><Hand className="mr-1 h-3 w-3" />Now you try</Button>
          </span>
        )}
        {step.check && ok && !byShow && <span className="font-semibold text-emerald-700 dark:text-emerald-400"><Check className="mr-1 inline h-3.5 w-3.5" />Right.</span>}
        {step.check && !ok && result?.hint && (step.input ? tried : !held) && <span className="text-amber-800 dark:text-amber-300">{result.hint}</span>}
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
