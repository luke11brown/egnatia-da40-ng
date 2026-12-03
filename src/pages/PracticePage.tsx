import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Home, RefreshCw, CheckCircle2, XCircle, ChevronDown, ChevronUp, Eye, EyeOff, CircleHelp, Calculator as CalcIcon, PencilLine, Link2 } from 'lucide-react';
import { Calculator } from '@/components/practice/Calculator';
import { parseNumber } from '@/lib/calc';
import { TourButton, TourHost } from '@/components/practice/PracticeTour';
import { PAGE_TOUR, TABLE_TOUR, startTour, tourActive, tourSeen } from '@/components/practice/tourStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Cr3Figure } from '@/components/practice/Cr3Figure';
import { ChartPad } from '@/components/practice/ChartPad';
import { drills, type Drill, type Exercise, type Params, type Step, type TableView } from '@/lib/practice';
import { OwnTaskForm } from '@/components/practice/OwnTaskForm';
import { readLink, taskLink } from '@/lib/practiceLink';

function fmt(v: number, dp: number): string {
  return v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }).replace(/^-/, '−');
}

/** accepts −, – and - as the minus sign, and a decimal comma */
// answers are read exactly like numbers in the calculator (1,750 = 1750; 1,5 = 1.5)
const parse = parseNumber;

interface Judged { ok: boolean; empty: boolean; v: number; expected: number }

/** Mark every step; later steps are worked from the student's own accepted entries. */
function judge(steps: Step[], vals: string[]): Judged[] {
  const own: number[] = [];
  return steps.map((s, i) => {
    const v = parse(vals[i]);
    const expected = s.from ? s.from(own) : s.answer;
    const empty = Number.isNaN(v);
    const ok = !empty && (s.choices ? v === expected : Math.abs(v - expected) <= s.tol);
    own[i] = ok ? v : s.answer;
    return { ok, empty, v, expected };
  });
}

const toggle = <T,>(set: Set<T>, ks: T[]) => {
  const n = new Set(set);
  const on = ks.every((k) => n.has(k));
  ks.forEach((k) => (on ? n.delete(k) : n.add(k)));
  return n;
};

/**
 * An AFM table you can work on like paper: hover shades the row and column under the pointer, a click marks a
 * cell (several allowed, e.g. the four corners for interpolation), a click on a heading shades a whole row or column.
 */
function AfmTable({ t, reveal }: { t: TableView; reveal: boolean }) {
  const hit = (r: number, c: number) => reveal && t.highlight.some(([hr, hc]) => hr === r && hc === c);
  const [cells, setCells] = useState<Set<string>>(() => new Set());
  const [rows, setRows] = useState<Set<number>>(() => new Set());
  const [cols, setCols] = useState<Set<number>>(() => new Set());
  const [hover, setHover] = useState<[number, number] | null>(null);
  const any = cells.size + rows.size + cols.size > 0;
  const range = (a: number, n: number) => Array.from({ length: n }, (_, k) => a + k);
  const cellBg = (r: number, c: number) => {
    if (hit(r, c)) return 'bg-amber-200 font-semibold dark:bg-amber-700';
    if (cells.has(`${r},${c}`)) return 'bg-sky-200 font-semibold dark:bg-sky-800';
    if (rows.has(r) || cols.has(c)) return 'bg-sky-200/60 dark:bg-sky-900';
    if (hover && (hover[0] === r || hover[1] === c)) return 'bg-sky-100/70 dark:bg-sky-950';
    return '';
  };
  const sub = t.sub.length;
  const per = Math.max(1, sub);
  const span = (r: number, k: number) => {
    let n = 1;
    while (r + n < t.rows.length && t.rows[r + n].lead[k] === null) n++;
    return n;
  };
  const th = 'border border-foreground/60 px-2 py-1 font-semibold';
  return (
    <div className="max-w-full overflow-x-auto">
      <div className="mb-1 flex min-h-8 flex-wrap items-center gap-2 text-xs text-muted-foreground" data-tour="pr-table-hint">
        <span>Click a cell to mark it; click a heading to shade its row or column.</span>
        <TourButton id="table" steps={TABLE_TOUR} label="How to use the table" />
        {any && (
          <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => { setCells(new Set()); setRows(new Set()); setCols(new Set()); }}>
            Clear marks
          </Button>
        )}
      </div>
      <table data-tour="pr-afm" className="select-none border-collapse text-xs tabular-nums" onMouseLeave={() => setHover(null)}>
        <thead>
          <tr>
            <th colSpan={t.lead.length + t.cols.length * per} className={`${th} bg-muted text-sm`}>{t.title}</th>
          </tr>
          <tr>
            <th colSpan={t.lead.length + t.cols.length * per} className={`${th} bg-muted font-normal`}>
              <div className="flex flex-wrap justify-center gap-x-6">{t.meta.map((m) => <span key={m}>{m}</span>)}</div>
            </th>
          </tr>
          <tr>
            {t.lead.map((h) => (
              <th key={h} rowSpan={sub ? 3 : 2} className={`${th} whitespace-nowrap`}>{h}</th>
            ))}
            <th colSpan={t.cols.length * per} className={th}>{t.group}</th>
          </tr>
          <tr>
            {t.cols.map((c, j) => (
              <th
                key={c}
                colSpan={per}
                className={`${th} cursor-pointer whitespace-nowrap hover:bg-sky-50 dark:hover:bg-sky-950/50 ${range(j * per, per).every((k) => cols.has(k)) ? 'bg-sky-100 dark:bg-sky-950' : ''}`}
                onClick={() => setCols((s) => toggle(s, range(j * per, per)))}
              >
                {c}
              </th>
            ))}
          </tr>
          {sub > 0 && (
            <tr>
              {t.cols.flatMap((c, j) => t.sub.map((x, k) => (
                <th
                  key={c + x}
                  className={`${th} cursor-pointer font-normal hover:bg-sky-50 dark:hover:bg-sky-950/50 ${cols.has(j * per + k) ? 'bg-sky-100 dark:bg-sky-950' : ''}`}
                  onClick={() => setCols((s) => toggle(s, [j * per + k]))}
                >
                  {x}
                </th>
              )))}
            </tr>
          )}
        </thead>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r} className={row.lead[0] !== null && r > 0 ? 'border-t-2 border-foreground/60' : ''}>
              {row.lead.map((l, k) => (l === null ? null : (
                <th
                  key={k}
                  rowSpan={span(r, k)}
                  className={`${th} cursor-pointer whitespace-nowrap text-left hover:bg-sky-50 dark:hover:bg-sky-950/50 ${k === 0 ? 'text-sm' : 'font-normal'} ${range(r, span(r, k)).every((x) => rows.has(x)) ? 'bg-sky-100 dark:bg-sky-950' : ''}`}
                  onClick={() => setRows((s) => toggle(s, range(r, span(r, k))))}
                >
                  {l}
                </th>
              )))}
              {row.cells.map((cell, c) => (
                <td
                  key={c}
                  onMouseEnter={() => setHover([r, c])}
                  onClick={() => cell !== '' && setCells((s) => toggle(s, [`${r},${c}`]))}
                  className={`whitespace-nowrap border border-foreground/30 px-2 py-1 text-center ${(c % per) === 0 && c > 0 ? 'border-l-foreground/60' : ''} ${cell === '' ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(0,0,0,0.25)_6px_7px)]' : `cursor-pointer ${cellBg(r, c)}`} ${cells.has(`${r},${c}`) ? 'outline outline-2 -outline-offset-2 outline-sky-600' : ''}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {t.note && <p className="mt-1 text-xs text-muted-foreground">{t.note}</p>}
    </div>
  );
}

function Mark({ s, j }: { s: Step; j: Judged }) {
  if (j.empty) return <span className="text-sm text-muted-foreground">no answer</span>;
  if (j.ok) return <span className="flex items-center gap-1 text-sm"><CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden />correct</span>;
  const hint = s.choices ? 'not this one' : j.v > j.expected ? 'too high' : 'too low';
  return <span className="flex items-center gap-1 text-sm"><XCircle className="h-5 w-5 text-red-600" aria-hidden />{hint}</span>;
}

function Choice({ s, i, value, onPick }: { s: Step; i: number; value: string; onPick: (i: number, v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={s.label}>
      {s.choices!.map((c, k) => (
        <Button key={c} type="button" size="sm" role="radio" aria-checked={value === String(k)} variant={value === String(k) ? 'default' : 'outline'} onClick={() => onPick(i, String(k))}>
          {c}
        </Button>
      ))}
    </div>
  );
}

const asText = (p: Params) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)]));

function ExerciseCard({ ex, drill, own, linkOpen, onOwn, onNew, onCr3, cr3Open, taskMin, setTaskMin, ansHidden, setAnsHidden, calcOpen, onCalc, twoCol }: {
  ex: Exercise; drill: Drill; own: boolean; linkOpen?: { raw: Record<string, string>; error: string }; onOwn: (p: Params) => void;
  onNew: () => void; onCr3: () => void; cr3Open: boolean; taskMin: boolean; setTaskMin: (v: boolean) => void;
  ansHidden: boolean; setAnsHidden: (v: boolean) => void; calcOpen: boolean; onCalc: () => void; twoCol: boolean;
}) {
  const [editing, setEditing] = useState(!!linkOpen);
  const [linkShown, setLinkShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = taskLink(drill, ex.params);
  const copy = async () => {
    // the link is always shown to copy by hand: the clipboard can be refused, or never answer
    setLinkShown(true);
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    catch { /* the link box is there */ }
  };
  const [vals, setVals] = useState<string[]>(() => ex.steps.map(() => ''));
  const [marked, setMarked] = useState<boolean[]>(() => ex.steps.map(() => false));
  const [reveal, setReveal] = useState(false);
  const workingRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const judged = judge(ex.steps, vals);

  useEffect(() => {
    if (!reveal) return;
    // after the layout settles (revealing can swap the graph above), go straight to the working
    const t = window.setTimeout(() => {
      const w = workingRef.current;
      if (!w) return;
      w.style.scrollMarginTop = `${(pinRef.current?.offsetHeight ?? 0) + 12}px`;
      w.scrollIntoView({ block: 'start' });
    }, 150);
    return () => window.clearTimeout(t);
  }, [reveal]);

  const set = (i: number, v: string) => {
    setVals((vs) => vs.map((x, k) => (k === i ? v : x)));
    setMarked((ms) => ms.map((m, k) => (k === i ? false : m)));
  };

  const cc = ex.chartChoice;
  const picked = cc ? parse(vals[cc.step]) : NaN;
  const chart = cc ? (reveal ? cc.charts[ex.steps[cc.step].answer] : Number.isNaN(picked) ? null : cc.charts[picked]) : ex.chart;

  const stepRow = (s: Step, i: number, at = 'page') => {
    const own = s.from && (s.choices ? judged[i].expected !== s.answer : Math.abs(judged[i].expected - s.answer) > 1e-9);
    const val = (v: number) => (s.choices ? s.choices[v] : `${fmt(v, s.dp)} ${s.unit}`);
    return (
      <div key={s.label}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={`${at}-step-${i}`} className="w-full text-sm sm:w-60">{s.label}</label>
          {s.choices ? (
            <Choice s={s} i={i} value={vals[i]} onPick={set} />
          ) : (
            <>
              <Input
                id={`${at}-step-${i}`}
                inputMode={s.signed ? 'text' : 'decimal'}
                autoComplete="off"
                value={vals[i]}
                onChange={(e) => set(i, e.target.value)}
                className="h-8 w-28"
              />
              <span className="w-16 text-sm text-muted-foreground">{s.unit}</span>
            </>
          )}
          {marked[i] && <Mark s={s} j={judged[i]} />}
        </div>
        {reveal && (
          // the answer sits right under its own field
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm sm:pl-[15.5rem]">
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-950 dark:bg-amber-900 dark:text-amber-50">
              Answer: {val(s.answer)}
            </span>
            {!s.choices && <span className="text-xs text-muted-foreground">accepted ± {fmt(s.tol, s.dp)}</span>}
            {own && <span className="text-xs text-muted-foreground">from your own earlier answers: {val(judged[i].expected)}</span>}
          </div>
        )}
      </div>
    );
  };


  const given = (
    <ul className="list-disc space-y-0.5 pl-5 text-sm">
      {ex.given.map((g, k) => <li key={k}>{g}</li>)}
    </ul>
  );
  const nAns = ex.steps.length - (cc ? 1 : 0);
  const task = (at: string) => {
    // tour anchors only on the copy in the page, not on the one floating over the full-screen graph
    const tg = (n: string) => (at === 'page' ? n : undefined);
    if (at === 'page' && editing) {
      return (
        <OwnTaskForm
          drill={drill}
          start={linkOpen?.raw ?? asText(ex.params)}
          error0={linkOpen?.error}
          onUse={onOwn}
          onCancel={() => setEditing(false)}
        />
      );
    }
    return (
    <div className="space-y-3">
      {at === 'page' && (
        <div className="flex flex-wrap items-center gap-1" data-tour="pr-own">
          {own && <span className="mr-1 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-900 dark:bg-sky-900 dark:text-sky-50">Your own task</span>}
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEditing(true)}>
            <PencilLine className="mr-1 h-4 w-4" />Enter your own task
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={copy}>
            <Link2 className="mr-1 h-4 w-4" />{copied ? 'Link copied' : 'Copy link'}
          </Button>
          {linkShown && (
            <Input readOnly value={link} aria-label="Link to this task" className="h-7 w-full text-xs" onFocus={(e) => e.target.select()} autoFocus />
          )}
        </div>
      )}
      <div data-tour={tg('pr-given')}>{given}</div>
      {!ansHidden && (
        <div className="space-y-2" data-tour={tg('pr-answers')}>
          {ex.steps.map((s, i) => (cc && i === cc.step ? null : stepRow(s, i, at)))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={calcOpen ? 'default' : 'outline'} onClick={onCalc} aria-pressed={calcOpen} data-tour={tg('pr-calc')}>
          <CalcIcon className="mr-1 h-4 w-4" />Calculator
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setAnsHidden(!ansHidden)} aria-expanded={!ansHidden} data-tour={tg('pr-hide')}>
          {ansHidden ? <><Eye className="mr-1 h-4 w-4" />Show answer fields ({nAns})</> : <><EyeOff className="mr-1 h-4 w-4" />Hide answer fields</>}
        </Button>
        <Button type="submit" size="sm" data-tour={tg('pr-check')}>Check</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setReveal(true)} data-tour={tg('pr-reveal')}>Show answer and working</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onNew}>
          <RefreshCw className="mr-2 h-4 w-4" />
          New exercise
        </Button>
      </div>
    </div>
    );
  };

  const pinEl = (
    // the task stays in view while the page scrolls; it can be folded to one line
    <div ref={pinRef} className="sticky top-0 z-20 -mx-6 border-b bg-card px-6 py-2 shadow-sm">
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold">Task</p>
        {taskMin && <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{ex.given.join(' · ')}</p>}
        <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 px-2" onClick={() => setTaskMin(!taskMin)} aria-expanded={!taskMin}>
          {taskMin ? <><ChevronDown className="mr-1 h-4 w-4" />Show</> : <><ChevronUp className="mr-1 h-4 w-4" />Minimise</>}
        </Button>
      </div>
      {!taskMin && <div className="max-h-[45vh] overflow-y-auto pb-1 pt-1">{task('page')}</div>}
    </div>
  );
  const rulesEl = !!ex.rules?.length && (
    <div className="rounded-lg border bg-muted/40 p-3">
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {ex.rules.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
  const cr3El = ex.links && (
    <div className="flex flex-wrap gap-2" data-tour="pr-cr3">
      <Button type="button" size="sm" variant="outline" onClick={onCr3}>
        {cr3Open ? 'Close the CR-3' : 'Open the CR-3 beside this task'}
      </Button>
    </div>
  );
  const factorsEl = ex.factors && (
    <div className="max-w-full overflow-x-auto" data-tour="pr-factors">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr><th colSpan={2} className="border border-foreground/60 bg-muted px-3 py-1.5 text-left">{ex.factors.title}</th></tr>
          <tr>
            <th className="border border-foreground/60 px-3 py-1 text-left">Condition</th>
            <th className="border border-foreground/60 px-3 py-1 text-left">Correction</th>
          </tr>
        </thead>
        <tbody>
          {ex.factors.rows.map(([c, f]) => (
            <tr key={c}>
              <td className="border border-foreground/30 px-3 py-1 align-top">{c}</td>
              <td className="border border-foreground/30 px-3 py-1">{f}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted-foreground">{ex.factors.note}</p>
      <p className="text-xs text-muted-foreground">{ex.factors.method}</p>
    </div>
  );
  const chooseEl = cc && <div className="space-y-3" data-tour="pr-choose">{stepRow(ex.steps[cc.step], cc.step)}</div>;
  const chartEl = chart
    ? <ChartPad key={chart.image} c={chart} reveal={reveal} task={task('full')} />
    : cc && <p className="rounded border border-dashed p-6 text-center text-sm text-muted-foreground">Pick the graph first.</p>;
  const tablesEl = ex.tables.length > 0 && (
    <div className="flex flex-wrap gap-6" data-tour="pr-table">
      {ex.tables.map((t) => <AfmTable key={t.title} t={t} reveal={reveal} />)}
    </div>
  );
  const noteEl = (
    <p className="text-xs text-muted-foreground">
      Round as you normally would: an answer close to the exact value is accepted. Later answers are checked against your own earlier answers, so one reading carries through.
    </p>
  );
  const workingEl = reveal && (
    <div ref={workingRef} className="scroll-mt-4 rounded-lg border bg-muted/40 p-4">
      <p className="mb-2 text-sm font-medium">Working</p>
      {ex.cr3 && <div className="mb-4"><Cr3Figure cr3={ex.cr3} /></div>}
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {ex.working.map((w) => <li key={w}>{w}</li>)}
      </ol>
    </div>
  );
  const submit = (e: React.FormEvent) => { e.preventDefault(); setMarked(ex.steps.map(() => true)); };

  if (twoCol) {
    // large screen: the task stays on the left while the page scrolls the graph or table on the right
    const col = 'space-y-5';
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{ex.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-6" onSubmit={submit}>
            <div className={`${col} sticky top-3 max-h-[calc(100vh-1.5rem)] overflow-y-auto pr-2`}>
              {task('page')}
              {rulesEl}
              {cr3El}
              {noteEl}
              {workingEl}
            </div>
            <div className={col}>
              {chooseEl}
              {chartEl}
              {tablesEl}
              {factorsEl}
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{ex.title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={submit}>
          {pinEl}
          {rulesEl}
          {cr3El}
          {chooseEl}
          {chartEl}
          {tablesEl}
          {factorsEl}
          {noteEl}
        </form>
        {workingEl && <div className="mt-5">{workingEl}</div>}
      </CardContent>
    </Card>
  );
}

/** exercise groups: one tab each; the tab says what the exercise is from, so the names can be short */
const TABS: { id: string; name: string; of: (d: Drill) => boolean }[] = [
  { id: 'calc', name: 'CR-3 and calculation', of: (d) => d.group === 'calc' },
  { id: 'afm', name: 'AFM tables (DA40 NG)', of: (d) => d.group === 'afm' },
  { id: 'cap698', name: 'CAP 698 graphs', of: (d) => d.group === 'graph' && !d.id.startsWith('cap697') },
  { id: 'cap697', name: 'CAP 697 graphs', of: (d) => d.id.startsWith('cap697') },
];
const SHORT: Record<string, string> = {
  altitude: 'Pressure, density, true altitude', wind: 'Wind components', wca: 'Wind correction angle',
  takeoff: 'Take-off', landing: 'Landing', climb: 'Climb', cruise: 'Cruise, range, endurance',
  'cap-takeoff': 'Take-off', 'cap-climb': 'Climb', 'cap-landing': 'Landing',
  'cap697-climb': 'Time, fuel, distance to climb', 'cap697-range': 'Range', 'cap697-endurance': 'Endurance',
  'cap697-descent': 'Descent (MEP1)',
};
const short = (d: Drill) => SHORT[d.id] ?? d.name;

/** two columns from about 1,024 px wide */
function useWide() {
  const q = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const randomSeed = () => 1 + Math.floor(Math.random() * 100000);

/** a shared link (#/practice?ex=…&pa=…): the task, or the form open with what was in the link and why it cannot be worked */
function fromLink(sp: URLSearchParams) {
  const d = drills.find((x) => x.id === sp.get('ex'));
  if (!d) return null;
  return { drillId: d.id, ...readLink(d, (k) => sp.get(k)) };
}

export function PracticePage() {
  const [sp, setSp] = useSearchParams();
  const [linked] = useState(() => fromLink(sp));
  const [drillId, setDrillId] = useState(linked?.drillId ?? drills[0].id);
  const [seed, setSeed] = useState(randomSeed);
  // an own task (typed or from a link) replaces the random numbers until "New exercise" or another exercise is picked
  const [ownTask, setOwnTask] = useState<{ p: Params; n: number } | null>(linked && 'params' in linked ? { p: linked.params, n: 0 } : null);
  const [linkOpen, setLinkOpen] = useState(linked && 'error' in linked ? { raw: linked.raw, error: linked.error } : undefined);
  // a link opened while the page is already open: apply it. Then take it out of the address so a reload or Back does not bring it back.
  const [seenLink, setSeenLink] = useState(() => sp.toString());
  if (sp.has('ex') && sp.toString() !== seenLink) {
    setSeenLink(sp.toString());
    const l = fromLink(sp);
    if (l) {
      setDrillId(l.drillId);
      setSeed(randomSeed());
      if ('params' in l) { setOwnTask((o) => ({ p: l.params, n: (o?.n ?? 0) + 1 })); setLinkOpen(undefined); }
      else { setOwnTask(null); setLinkOpen({ raw: l.raw, error: l.error }); }
    }
  }
  if (!sp.has('ex') && seenLink) setSeenLink('');   // the same link may be opened again later
  useEffect(() => { if (sp.has('ex')) setSp({}, { replace: true }); }, [sp, setSp]);
  const drill = drills.find((d) => d.id === drillId)!;
  const ex = useMemo(() => {
    if (ownTask) { const e = drill.build(ownTask.p); if (typeof e !== 'string') return e; }
    return drill.generate(seed);
  }, [drill, seed, ownTask]);
  const tab = TABS.find((g) => g.of(drill))!;
  const [cr3Open, setCr3Open] = useState(false);
  const [taskMin, setTaskMin] = useState(false);
  const [ansHidden, setAnsHidden] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const calc = calcOpen && <Calculator onClose={() => setCalcOpen(false)} />;
  const split = cr3Open && !!ex.links;
  const wide = useWide();
  const twoCol = wide && !split && (!!ex.chart || !!ex.chartChoice || ex.tables.length > 0);
  const pick = (id: string) => { setDrillId(id); setSeed(randomSeed()); setOwnTask(null); setLinkOpen(undefined); };
  const newRandom = () => { setSeed(randomSeed()); setOwnTask(null); setLinkOpen(undefined); };
  const useOwn = (p: Params) => { setOwnTask((o) => ({ p, n: (o?.n ?? 0) + 1 })); setLinkOpen(undefined); };
  // the page tour needs the task open and the answer fields shown
  const pageTour = () => {
    setTaskMin(false);
    setAnsHidden(false);
    window.setTimeout(() => startTour('page', PAGE_TOUR), 80);
  };
  // first visit only, and only at a quiet moment: nothing being typed, no full screen, no CR-3 beside the task
  useEffect(() => {
    if (tourSeen('page')) return;
    const id = window.setTimeout(() => {
      const a = document.activeElement;
      const typing = !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName);
      if (tourActive() || split || typing || linkOpen || document.querySelector('[data-fullscreen], [data-calc]')) return;
      setTaskMin(false);
      setAnsHidden(false);
      window.setTimeout(() => startTour('page', PAGE_TOUR), 80);
    }, 900);
    return () => window.clearTimeout(id);
  }, [drillId, seed, split, linkOpen]);

  const page = (
    <div className={split ? 'bg-background' : 'min-h-screen bg-background'}>
      <header className="border-b bg-card">
        <div className={`mx-auto flex items-center ${twoCol ? "max-w-[1700px]" : "max-w-5xl"} justify-between gap-2 px-4 py-4`}>
          <div>
            <h1 className="text-xl font-bold">Performance practice</h1>
            <p className="text-sm text-muted-foreground">
              Diamond DA40 NG tables (AFM Doc. #6.01.15-E Rev.3, Chapter 5) and CAP 697 and CAP 698 graphs. New numbers every time.
            </p>
          </div>
          <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={pageTour} aria-label="Tour of this page" title="Tour of this page">
            <CircleHelp className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/">
              <Home className="mr-2 h-4 w-4" />
              Home
            </Link>
          </Button>
          </div>
        </div>
      </header>

      <main className={`mx-auto space-y-4 px-4 py-6 ${twoCol ? 'max-w-[1700px]' : 'max-w-5xl'}`}>
        <label className="block sm:hidden" data-tour="pr-select">
          <span className="mb-1 block text-sm font-medium">Exercise</span>
          <select
            value={drillId}
            onChange={(e) => pick(e.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            {TABS.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {drills.filter(g.of).map((d) => <option key={d.id} value={d.id}>{short(d)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="hidden space-y-2 sm:block" data-tour="pr-tabs">
          <div role="tablist" aria-label="Exercise groups" className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1">
            {TABS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={g.id === tab.id}
                onClick={() => g.id !== tab.id && pick(drills.find(g.of)!.id)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${g.id === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {g.name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-1 gap-y-1">
            {drills.filter(tab.of).map((d) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={d.id === drillId}
                onClick={() => pick(d.id)}
                className={`border-b-2 px-3 py-1.5 text-sm transition-colors ${d.id === drillId ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {short(d)}
              </button>
            ))}
          </div>
        </div>
        <ExerciseCard key={ownTask ? `${drillId}-own-${ownTask.n}` : `${drillId}-${seed}`} ex={ex} drill={drill} own={!!ownTask} linkOpen={linkOpen} onOwn={useOwn} onNew={newRandom} onCr3={() => setCr3Open((o) => !o)} cr3Open={split} taskMin={taskMin} setTaskMin={setTaskMin} ansHidden={ansHidden} setAnsHidden={setAnsHidden} calcOpen={calcOpen} onCalc={() => setCalcOpen((o) => !o)} twoCol={twoCol} />
        <p className="text-xs text-muted-foreground">
          For training only. Always use the approved flight manual of your aeroplane.
        </p>
      </main>
    </div>
  );

  // one tree shape with or without the CR-3 beside the task, so opening it keeps typed answers, marks and the calculator
  // (CR-3: left/right on a large screen, top/bottom on a small one)
  const side = ex.links?.[0]?.side ?? 'wind';
  return (
    <div className={split ? 'flex h-screen flex-col lg:flex-row' : undefined}>
      <div className={split ? 'h-1/2 overflow-y-auto lg:h-full lg:w-1/2' : undefined}>{page}</div>
      {split && (
        <div className="relative h-1/2 border-t lg:h-full lg:w-1/2 lg:border-l lg:border-t-0">
          <Button size="sm" variant="secondary" className="absolute right-2 top-2 z-10" onClick={() => setCr3Open(false)}>Close</Button>
          <iframe key={side} title="CR-3 flight computer" src={`${import.meta.env.BASE_URL}#/cr3?side=${side}&embed=1`} className="h-full w-full" />
        </div>
      )}
      {calc}
      <TourHost />
    </div>
  );
}
