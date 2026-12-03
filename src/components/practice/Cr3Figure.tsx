import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Cr3Layer, Cr3Mark, Cr3Steps } from '@/lib/cr3wind';

const BASE = `${import.meta.env.BASE_URL}cr3/`;
const LAYERS = ['wind-rear', 'wind-inner', 'wind-overlay', 'wind-center'] as const;
const READ = '#e5484d';
const SET = '#f59e0b';

function Mark({ m }: { m: Cr3Mark }) {
  const col = m.style === 'set' ? SET : READ;
  const dash = m.style === 'set' ? '14 9' : undefined;
  if (m.k === 'dot') return <circle cx={m.x} cy={m.y} r={m.r} fill={READ} stroke="#fff" strokeWidth={3} />;
  if (m.k === 'ring') return <circle cx={m.x} cy={m.y} r={m.r} fill="none" stroke={col} strokeWidth={6} strokeDasharray={dash} />;
  return <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke={col} strokeWidth={6} strokeDasharray={dash} />;
}

/** The CR-3 wind side, preset to the exercise, one step of the method at a time. */
export function Cr3Figure({ cr3 }: { cr3: Cr3Steps }) {
  const [i, setI] = useState(0);
  const st = cr3.steps[i].state;
  const rot = (l: string) => st.rot[l as Cr3Layer] ?? 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {cr3.steps.map((_, k) => (
          <Button key={k} type="button" size="sm" variant={k === i ? 'default' : 'outline'} onClick={() => setI(k)}>
            Step {k + 1}
          </Button>
        ))}
        <span className="mx-1 h-6 w-px bg-border" />
        <Button type="button" size="sm" variant="outline" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
        <Button type="button" size="sm" variant="outline" disabled={i === cr3.steps.length - 1} onClick={() => setI(i + 1)}>Next</Button>
      </div>
      <p className="text-sm">{cr3.steps[i].caption}</p>
      <div className="relative aspect-square w-full max-w-[560px] overflow-hidden rounded-full">
        {LAYERS.map((l) => (
          <img
            key={l}
            src={`${BASE}${l}.png`}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full select-none"
            style={{ transform: `rotate(${rot(l)}deg)` }}
          />
        ))}
        <svg viewBox="0 0 1250 1250" className="pointer-events-none absolute inset-0 h-full w-full" aria-label="CR-3 wind side with the readings marked">
          {(['wind-rear', 'wind-inner', 'wind-overlay'] as const).map((l) => (
            <g key={l} transform={`rotate(${rot(l)} 625 625)`}>
              {st.marks.filter((m) => m.layer === l).map((m, k) => <Mark key={k} m={m} />)}
            </g>
          ))}
        </svg>
      </div>
      <p className="flex flex-wrap gap-x-4 text-xs text-foreground">
        <span><svg width="28" height="10" className="mr-1 inline-block align-middle" aria-hidden><line x1="2" y1="5" x2="26" y2="5" stroke={SET} strokeWidth="4" strokeDasharray="6 4" /></svg>What you set.</span>
        <span><svg width="28" height="10" className="mr-1 inline-block align-middle" aria-hidden><line x1="2" y1="5" x2="26" y2="5" stroke={READ} strokeWidth="4" /></svg>What you read.</span>
      </p>
    </div>
  );
}
