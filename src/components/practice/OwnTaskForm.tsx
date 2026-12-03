import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseNumber } from '@/lib/calc';
import { readFields, type Drill, type Params } from '@/lib/practice';

const range = (min?: number, max?: number) =>
  min !== undefined && max !== undefined
    ? `${min.toLocaleString('en-GB').replace(/^-/, '−')} to ${max.toLocaleString('en-GB').replace(/^-/, '−')}`
    : '';

/**
 * "Enter your own task": the exercise's inputs, filled with the current numbers. Answers and working are then
 * worked from these numbers. Not a <form>: it sits inside the answers form.
 */
export function OwnTaskForm({ drill, start, error0, onUse, onCancel }: {
  drill: Drill; start: Record<string, string>; error0?: string; onUse: (p: Params) => void; onCancel: () => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>(start);
  const [errors, setErrors] = useState<string[]>(error0 ? [error0] : []);

  const use = () => {
    const { p, errors: es } = readFields(drill.fields, vals, parseNumber);
    if (es.length) { setErrors(es); return; }
    const ex = drill.build(p);
    if (typeof ex === 'string') { setErrors([ex]); return; }
    onUse(p);
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-sky-300 bg-sky-50/60 p-3 dark:border-sky-800 dark:bg-sky-950/30"
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); use(); } }}
    >
      <p className="text-sm font-semibold">Your own task</p>
      <p className="text-xs text-muted-foreground">Change any number. The answers and the working are then worked from your numbers.</p>
      {drill.fields.map((f) => {
        const id = `own-${f.key}`;
        return (
          <div key={f.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <label htmlFor={id} className="w-full text-sm sm:w-48">{f.label}</label>
            {f.options ? (
              <select
                id={id}
                value={vals[f.key] ?? ''}
                onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}
                className="h-8 rounded-md border bg-background px-2 text-sm"
              >
                {!f.options.some((o) => o.value === vals[f.key]) && <option value="">choose…</option>}
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <>
                <Input
                  id={id}
                  inputMode={f.signed ? 'text' : 'decimal'}
                  autoComplete="off"
                  value={vals[f.key] ?? ''}
                  onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}
                  className="h-8 w-28"
                />
                <span className="text-sm text-muted-foreground">{f.unit}</span>
                <span className="text-xs text-muted-foreground">{f.optional ? `optional, ${range(f.min, f.max)}` : range(f.min, f.max)}</span>
              </>
            )}
          </div>
        );
      })}
      <div aria-live="polite">
        {errors.length > 0 && (
          <ul className="list-disc space-y-0.5 rounded border border-red-300 bg-red-50 py-1.5 pl-6 pr-2 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
            {errors.map((e, k) => <li key={k}>{e}</li>)}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={use}>Use these numbers</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
