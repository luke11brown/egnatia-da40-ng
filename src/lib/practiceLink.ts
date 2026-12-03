import { parseNumber } from './calc';
import { readFields, type Drill, type Params } from './practice';

/** the share link for a task: readable keys, plain minus signs, the fields' own order */
export function taskLink(drill: Drill, p: Params): string {
  const q = new URLSearchParams([['ex', drill.id]]);
  for (const f of drill.fields) if (p[f.key] !== undefined && p[f.key] !== '') q.set(f.key, String(p[f.key]));
  return `${window.location.origin}${window.location.pathname}#/practice?${q.toString()}`;
}

/** read a shared link: the task, or what was in it and why it cannot be worked */
export function readLink(drill: Drill, get: (k: string) => string | null): { params: Params } | { raw: Record<string, string>; error: string } {
  const raw: Record<string, string> = {};
  for (const f of drill.fields) { const v = get(f.key); if (v !== null) raw[f.key] = v; }
  const { p, errors } = readFields(drill.fields, raw, parseNumber);
  if (errors.length) return { raw, error: errors.join(' ') };
  const ex = drill.build(p);
  return typeof ex === 'string' ? { raw, error: ex } : { params: p };
}
