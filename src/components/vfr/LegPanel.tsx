import { useMemo, useState } from 'react';
import { Check, Copy, GraduationCap, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseNumber } from '@/lib/calc';
import { leg, fmtCourse, fmtVar, angleDiff } from '@/lib/vfr/nav';
import { label, KIND, mark, parseCourse, parseVariation, TOL, type ChartPoint, type Marks } from '@/lib/vfr/legExercise';

const dm = (v: number) => {
  const d = Math.floor(Math.abs(v)), m = Math.round((Math.abs(v) - d) * 60);
  return `${d}°${m ? `${String(m).padStart(2, '0')}′` : ''} ${v >= 0 ? 'E' : 'W'}`;
};

type Key = 'tc' | 'dist' | 'var' | 'mc';
const FIELDS: { key: Key; label: string; unit: string; hint: string; mode: 'decimal' | 'text' }[] = [
  { key: 'tc', label: 'True course (TC)', unit: '°T', hint: 'e.g. 038', mode: 'decimal' },
  { key: 'dist', label: 'Distance', unit: 'NM', hint: 'e.g. 27', mode: 'decimal' },
  { key: 'var', label: 'Variation (VAR)', unit: '', hint: 'e.g. +4.5 E', mode: 'text' },
  { key: 'mc', label: 'Magnetic course (MC)', unit: '°M', hint: 'e.g. 034', mode: 'decimal' },
];

/** The leg exercise: measure TC and distance on the chart, read the variation, work out MC. */
export function LegPanel({ from, to, checked, onCheck, onNew, onClose, onTeach }: {
  from: ChartPoint; to: ChartPoint; checked: boolean; onCheck: () => void; onNew: () => void; onClose: () => void; onTeach: () => void;
}) {
  const l = useMemo(() => leg(from, to), [from, to]);
  const [vals, setVals] = useState<Record<Key, string>>({ tc: '', dist: '', var: '', mc: '' });
  const [marks, setMarks] = useState<Marks | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  const check = () => {
    const a = { tc: parseCourse(vals.tc), dist: parseNumber(vals.dist), var: parseVariation(vals.var), mc: parseCourse(vals.mc) };
    const bad = FIELDS.filter((f) => !Number.isFinite(a[f.key])).map((f) => f.label);
    if (bad.length) { setErr(`Please enter: ${bad.join(', ')}.`); return; }
    setErr('');
    setMarks(mark(l, a, { course: fmtCourse, var: fmtVar }));
    onCheck();
  };
  const copy = () => {
    navigator.clipboard?.writeText(window.location.href).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  const grid = angleDiff(l.gridCourse, l.trueCourse);

  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">Leg exercise</h2>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={onNew}><RefreshCw className="mr-1 h-3.5 w-3.5" />New leg</Button>
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={copy}>{copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy link'}</Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onClose} aria-label="Close the exercise"><X className="h-4 w-4" /></Button>
        </div>
      </div>
      <Button size="sm" variant="outline" className="w-full" onClick={onTeach}>
        <GraduationCap className="mr-1.5 h-4 w-4" />
        Teach me: step by step, with checks
      </Button>
      <p>
        From <b>{label(from)}</b> <span className="text-muted-foreground">({KIND[from.kind]})</span> to{' '}
        <b>{label(to)}</b> <span className="text-muted-foreground">({KIND[to.kind]})</span>. The route is drawn as in the lesson: a circle round each point, a black line between them, the mid-point marked in red.
      </p>
      <details className="rounded border px-2 py-1 text-xs">
        <summary className="cursor-pointer font-medium">How to measure</summary>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>Turn on the <b>protractor</b>. Put its centre hole on the leg's mid-point. Turn it (red N handle) until its N–S line lies along a meridian, with N up. Read the true course where the leg crosses the outer scale, in the direction you fly.</li>
          <li>Turn on the <b>dividers</b>. Put one point on each end of the leg. Then carry them by the hinge onto a meridian, turn them along it with the red knob, and count the minutes of latitude between the points: 1′ = 1 NM.</li>
          <li>Read the <b>variation</b> from the blue isogonic lines (marked e.g. 4° 45′ E). Between two lines, estimate.</li>
          <li>Work out <b>MC</b>: T = M + VAR, so M = T − VAR. East is +, west is −.</li>
        </ol>
      </details>
      <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); check(); }}>
        {FIELDS.map((f) => {
          const m = marks?.[f.key];
          return (
            <div key={f.key}>
              <div className="flex items-center gap-2">
                <label htmlFor={`leg-${f.key}`} className="w-40 shrink-0">{f.label}</label>
                <Input id={`leg-${f.key}`} inputMode={f.mode} autoComplete="off" placeholder={f.hint} value={vals[f.key]}
                  onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} className="h-8 w-24" />
                <span className="text-muted-foreground">{f.unit}</span>
                {m && (m.ok ? <span className="font-semibold text-emerald-700 dark:text-emerald-400">✓</span> : <span className="font-semibold text-red-700 dark:text-red-400">✗</span>)}
              </div>
              {m && (
                <p className={`ml-2 text-xs ${m.ok ? 'text-muted-foreground' : 'text-red-800 dark:text-red-300'}`}>
                  Chart: {m.answer}{m.note ? `. ${m.note}` : ''}
                </p>
              )}
            </div>
          );
        })}
        {err && <p className="text-xs text-red-700 dark:text-red-300" aria-live="polite">{err}</p>}
        <Button type="submit" size="sm">Check</Button>
      </form>
      {checked && marks && (
        <div className="space-y-1 rounded border bg-muted/40 p-2 text-xs">
          <p className="font-semibold">Working</p>
          <p><b>TC {fmtCourse(l.trueCourse)}</b>: the leg against the meridian through its mid-point (dashed blue line). Measured against the edge of the sheet you would get {fmtCourse(l.gridCourse)}{grid >= 0.5 ? `, ${grid.toFixed(1)}° out: on this chart the meridians are not parallel to the sheet's edge` : ''}.</p>
          <p><b>Distance {l.distanceNm.toFixed(1)} NM</b> (allowed ±{TOL.distance(l.distanceNm).toFixed(1)} NM).</p>
          <p><b>VAR {fmtVar(l.variation.value)}</b>: the middle of the leg lies between the {dm(l.variation.between[0])} and {dm(l.variation.between[1])} isogonic lines, about {Math.round(l.variation.fraction * 10) / 10 === 0 ? 'on the first' : `${Math.round(l.variation.fraction * 100)} % of the way across`}. Chart epoch 2026, changing 0.1° E a year.</p>
          <p><b>MC</b> = TC − VAR = {fmtCourse(l.trueCourse)} − ({fmtVar(l.variation.value)}) = <b>{fmtCourse(l.magneticCourse)}</b>.</p>
          <p className="text-muted-foreground">Allowed: courses ±{TOL.course}°, variation ±{TOL.variation}°.</p>
        </div>
      )}
    </div>
  );
}
