import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, RefreshCw, CheckCircle2, XCircle, ChevronDown, ChevronUp, Eye, EyeOff, Calculator as CalcIcon } from 'lucide-react';
import { Calculator } from '@/components/practice/Calculator';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Cr3Figure } from '@/components/practice/Cr3Figure';
import { ChartPad } from '@/components/practice/ChartPad';
import { drills, type Drill, type Exercise, type Step, type TableView } from '@/lib/practice';

function fmt(v: number, dp: number): string {
  return v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }).replace(/^-/, '−');
}

/** accepts −, – and - as the minus sign, and a decimal comma */
function parse(t: string): number {
  const v = t.trim().replace(/[−–]/g, '-').replace(',', '.');
  return v === '' ? NaN : Number(v);
}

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

function AfmTable({ t, reveal }: { t: TableView; reveal: boolean }) {
  const hit = (r: number, c: number) => reveal && t.highlight.some(([hr, hc]) => hr === r && hc === c);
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
      <table className="border-collapse text-xs tabular-nums">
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
            {t.cols.map((c) => (
              <th key={c} colSpan={per} className={`${th} whitespace-nowrap`}>{c}</th>
            ))}
          </tr>
          {sub > 0 && (
            <tr>
              {t.cols.flatMap((c) => t.sub.map((x) => (
                <th key={c + x} className={`${th} font-normal`}>{x}</th>
              )))}
            </tr>
          )}
        </thead>
        <tbody>
          {t.rows.map((row, r) => (
            <tr key={r} className={row.lead[0] !== null && r > 0 ? 'border-t-2 border-foreground/60' : ''}>
              {row.lead.map((l, k) => (l === null ? null : (
                <th key={k} rowSpan={span(r, k)} className={`${th} whitespace-nowrap text-left ${k === 0 ? 'text-sm' : 'font-normal'}`}>{l}</th>
              )))}
              {row.cells.map((cell, c) => (
                <td
                  key={c}
                  className={`whitespace-nowrap border border-foreground/30 px-2 py-1 text-center ${(c % per) === 0 && c > 0 ? 'border-l-foreground/60' : ''} ${cell === '' ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(0,0,0,0.25)_6px_7px)]' : ''} ${hit(r, c) ? 'bg-amber-200 font-semibold dark:bg-amber-700' : ''}`}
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

function ExerciseCard({ ex, onNew, onCr3, cr3Open, taskMin, setTaskMin, ansHidden, setAnsHidden, calcOpen, onCalc, twoCol }: {
  ex: Exercise; onNew: () => void; onCr3: () => void; cr3Open: boolean; taskMin: boolean; setTaskMin: (v: boolean) => void;
  ansHidden: boolean; setAnsHidden: (v: boolean) => void; calcOpen: boolean; onCalc: () => void; twoCol: boolean;
}) {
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

  const stepRow = (s: Step, i: number, at = 'page') => (
    <div key={s.label} className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label htmlFor={`${at}-step-${i}`} className="w-full text-sm sm:w-72">{s.label}</label>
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
          <span className="w-20 text-sm text-muted-foreground">{s.unit}</span>
        </>
      )}
      {marked[i] && <Mark s={s} j={judged[i]} />}
      {reveal && (
        <span className="text-sm text-muted-foreground">
          {s.choices
            ? `answer: ${s.choices[s.answer]}${s.from && judged[i].expected !== s.answer ? `; from your own earlier answers: ${s.choices[judged[i].expected]}` : ''}`
            : `answer ${fmt(s.answer, s.dp)} ${s.unit} (accepted ± ${fmt(s.tol, s.dp)})${s.from && Math.abs(judged[i].expected - s.answer) > 1e-9 ? `; from your own earlier answers: ${fmt(judged[i].expected, s.dp)}` : ''}`}
        </span>
      )}
    </div>
  );

  const given = (
    <ul className="list-disc space-y-0.5 pl-5 text-sm">
      {ex.given.map((g) => <li key={g}>{g}</li>)}
    </ul>
  );
  const nAns = ex.steps.length - (cc ? 1 : 0);
  const task = (at: string) => (
    <div className="space-y-3">
      {given}
      {!ansHidden && (
        <div className="space-y-2">
          {ex.steps.map((s, i) => (cc && i === cc.step ? null : stepRow(s, i, at)))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={calcOpen ? 'default' : 'outline'} onClick={onCalc} aria-pressed={calcOpen}>
          <CalcIcon className="mr-1 h-4 w-4" />Calculator
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setAnsHidden(!ansHidden)} aria-expanded={!ansHidden}>
          {ansHidden ? <><Eye className="mr-1 h-4 w-4" />Show answer fields ({nAns})</> : <><EyeOff className="mr-1 h-4 w-4" />Hide answer fields</>}
        </Button>
        <Button type="submit" size="sm">Check</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setReveal(true)}>Show answer and working</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onNew}>
          <RefreshCw className="mr-2 h-4 w-4" />
          New exercise
        </Button>
      </div>
    </div>
  );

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
  const rulesEl = ex.rules && (
    <div className="rounded-lg border bg-muted/40 p-3">
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {ex.rules.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
  const cr3El = ex.links && (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={onCr3}>
        {cr3Open ? 'Close the CR-3' : 'Open the CR-3 beside this task'}
      </Button>
    </div>
  );
  const factorsEl = ex.factors && (
    <div className="max-w-full overflow-x-auto">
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
  const chooseEl = cc && <div className="space-y-3">{stepRow(ex.steps[cc.step], cc.step)}</div>;
  const chartEl = chart
    ? <ChartPad key={chart.image} c={chart} reveal={reveal} task={task('full')} />
    : cc && <p className="rounded border border-dashed p-6 text-center text-sm text-muted-foreground">Pick the graph first.</p>;
  const tablesEl = ex.tables.length > 0 && (
    <div className="flex flex-wrap gap-6">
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
    // large screen: the task on the left, what you read from on the right; each column scrolls on its own
    const col = 'sticky top-3 max-h-[calc(100vh-1.5rem)] space-y-5 overflow-y-auto';
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{ex.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-6" onSubmit={submit}>
            <div className={`${col} pr-2`}>
              {task('page')}
              {rulesEl}
              {cr3El}
              {noteEl}
              {workingEl}
            </div>
            <div className={col}>
              {factorsEl}
              {chooseEl}
              {chartEl}
              {tablesEl}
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
          {factorsEl}
          {chooseEl}
          {chartEl}
          {tablesEl}
          {noteEl}
        </form>
        {workingEl && <div className="mt-5">{workingEl}</div>}
      </CardContent>
    </Card>
  );
}

const GROUPS: { id: Drill['group']; name: string }[] = [
  { id: 'calc', name: 'Calculation and CR-3' },
  { id: 'afm', name: 'AFM tables (DA40 NG)' },
  { id: 'graph', name: 'CAP graphs' },
];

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

export function PracticePage() {
  const [drillId, setDrillId] = useState(drills[0].id);
  const [seed, setSeed] = useState(randomSeed);
  const drill = drills.find((d) => d.id === drillId)!;
  const ex = useMemo(() => drill.generate(seed), [drill, seed]);
  const [cr3Open, setCr3Open] = useState(false);
  const [taskMin, setTaskMin] = useState(false);
  const [ansHidden, setAnsHidden] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const calc = calcOpen && <Calculator onClose={() => setCalcOpen(false)} />;
  const split = cr3Open && !!ex.links;
  const wide = useWide();
  const twoCol = wide && !split && (!!ex.chart || !!ex.chartChoice || ex.tables.length > 0);
  const pick = (id: string) => { setDrillId(id); setSeed(randomSeed()); };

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
          <Button variant="ghost" size="sm" asChild>
            <Link to="/">
              <Home className="mr-2 h-4 w-4" />
              Home
            </Link>
          </Button>
        </div>
      </header>

      <main className={`mx-auto space-y-4 px-4 py-6 ${twoCol ? 'max-w-[1700px]' : 'max-w-5xl'}`}>
        <label className="block sm:hidden">
          <span className="mb-1 block text-sm font-medium">Exercise</span>
          <select
            value={drillId}
            onChange={(e) => pick(e.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            {GROUPS.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {drills.filter((d) => d.group === g.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="hidden space-y-2 sm:block">
          {GROUPS.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-2">
              <span className="w-48 shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.name}</span>
              {drills.filter((d) => d.group === g.id).map((d) => (
                <Button key={d.id} size="sm" variant={d.id === drillId ? 'default' : 'outline'} onClick={() => pick(d.id)}>
                  {d.name}
                </Button>
              ))}
            </div>
          ))}
        </div>
        <ExerciseCard key={`${drillId}-${seed}`} ex={ex} onNew={() => setSeed(randomSeed())} onCr3={() => setCr3Open((o) => !o)} cr3Open={split} taskMin={taskMin} setTaskMin={setTaskMin} ansHidden={ansHidden} setAnsHidden={setAnsHidden} calcOpen={calcOpen} onCalc={() => setCalcOpen((o) => !o)} twoCol={twoCol} />
        <p className="text-xs text-muted-foreground">
          For training only. Always use the approved flight manual of your aeroplane.
        </p>
      </main>
    </div>
  );

  if (!split) return <>{page}{calc}</>;
  // CR-3 beside the task: left/right on a large screen, top/bottom on a small one
  const side = ex.links?.[0]?.side ?? 'wind';
  return (
    <div className="flex h-screen flex-col lg:flex-row">
      <div className="h-1/2 overflow-y-auto lg:h-full lg:w-1/2">{page}</div>
      <div className="relative h-1/2 border-t lg:h-full lg:w-1/2 lg:border-l lg:border-t-0">
        <Button size="sm" variant="secondary" className="absolute right-2 top-2 z-10" onClick={() => setCr3Open(false)}>Close</Button>
        {calc}
        <iframe key={side} title="CR-3 flight computer" src={`${import.meta.env.BASE_URL}#/cr3?side=${side}&embed=1`} className="h-full w-full" />
      </div>
    </div>
  );
}
