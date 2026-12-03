import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Delete, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { evaluate, show } from '@/lib/calc';
import { TourButton } from './PracticeTour';
import { CALC_TOUR } from './tourStore';

const KEYS = [
  ['C', '(', ')', '⌫'],
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '−'],
  ['0', '.', '√', '+'],
];

const media = (q: string) => typeof window !== 'undefined' && window.matchMedia(q).matches;

/**
 * Floating calculator: type a whole sum, see the result as you type, Enter keeps it on the tape.
 * Draggable on a large screen; a bottom sheet on a phone. Sits above the full-screen graph.
 */
export function Calculator({ onClose }: { onClose: () => void }) {
  const [expr, setExpr] = useState('');
  const [tape, setTape] = useState<{ expr: string; result: string }[]>([]);
  const [min, setMin] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [phone, setPhone] = useState(() => media('(max-width: 639px)'));
  const touch = media('(pointer: coarse)');
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const tapeEnd = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const value = evaluate(expr);

  useEffect(() => {
    const on = () => setPhone(media('(max-width: 639px)'));
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useEffect(() => { if (!touch) input.current?.focus(); }, [touch]);
  useEffect(() => { tapeEnd.current?.scrollIntoView({ block: 'nearest' }); }, [tape]);

  const keep = () => {
    if (value === null) return;
    const r = show(value);
    setTape((t) => [...t, { expr, result: r }].slice(-5));
    setExpr(r.replace('−', '-'));
  };
  const press = (k: string) => {
    if (k === 'C') setExpr('');
    else if (k === '⌫') setExpr((e) => e.slice(0, -1));
    else if (k === '=') keep();
    else setExpr((e) => e + (k === '−' ? '-' : k));
    if (!touch) input.current?.focus();
  };

  const style: React.CSSProperties = phone
    ? { left: 0, right: 0, bottom: 0 }
    : pos ? { left: pos.x, top: pos.y } : { left: 12, bottom: 12 };

  return (
    <div
      ref={box}
      data-calc
      className={`fixed z-[60] border bg-card shadow-xl ${phone ? 'rounded-t-xl' : 'w-[320px] rounded-lg'}`}
      style={style}
    >
      <div
        data-tour="calc-head"
        className={`flex select-none items-center gap-2 border-b px-3 py-1.5 ${phone ? '' : 'cursor-move touch-none'}`}
        onPointerDown={(e) => {
          if (phone || (e.target as HTMLElement).closest('button')) return;
          const r = box.current!.getBoundingClientRect();
          drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const w = box.current!.offsetWidth, h = box.current!.offsetHeight;
          setPos({
            x: Math.min(window.innerWidth - w, Math.max(0, e.clientX - drag.current.dx)),
            y: Math.min(window.innerHeight - h, Math.max(0, e.clientY - drag.current.dy)),
          });
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <p className="text-sm font-semibold">Calculator</p>
        {(min || phone) && value !== null && <span className="truncate text-base font-semibold tabular-nums">= {show(value)}</span>}
        <span className="ml-auto"><TourButton id="calc" steps={CALC_TOUR} label="How to use the calculator" iconOnly before={() => setMin(false)} /></span>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setMin(!min)} aria-expanded={!min}>
          {min ? <><ChevronUp className="mr-1 h-4 w-4" />Show</> : <><ChevronDown className="mr-1 h-4 w-4" />Minimise</>}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onClose} aria-label="Close the calculator">
          <X className="h-4 w-4" />
        </Button>
      </div>

      {!min && (
        <div className={phone ? 'space-y-1.5 p-2' : 'space-y-2 p-3'}>
          {tape.length > 0 && (
            <div className={`${phone ? 'max-h-12 overflow-y-auto' : ''} space-y-0.5 text-sm tabular-nums`} aria-label="Earlier sums">
              {tape.map((t, k) => (
                <button
                  key={k}
                  type="button"
                  className="block w-full rounded px-1 text-right text-muted-foreground hover:bg-muted"
                  title="Tap to use this result"
                  onClick={() => press(t.result.replace('−', '-'))}
                >
                  {t.expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')} = <span className="font-semibold text-foreground">{t.result}</span>
                </button>
              ))}
              <div ref={tapeEnd} />
            </div>
          )}
          <input
            ref={input}
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); keep(); }
              else if (e.key === 'Escape') { e.stopPropagation(); setExpr(''); }
            }}
            inputMode={touch ? 'none' : 'decimal'}
            autoComplete="off"
            spellCheck={false}
            aria-label="Sum"
            data-tour="calc-input"
            placeholder="e.g. 625 × 1.1 × 1.15"
            className="h-9 w-full rounded-md border bg-background px-2 text-right text-base tabular-nums"
          />
          {!phone && (
            <p className="h-6 text-right text-lg font-semibold tabular-nums" aria-live="polite">
              {value !== null ? `= ${show(value)}` : ''}
            </p>
          )}
          <div className="grid grid-cols-4 gap-1.5" data-tour="calc-keys">
            {KEYS.flat().map((k) => (
              <Button
                key={k}
                type="button"
                variant={/[0-9.]/.test(k) ? 'outline' : 'secondary'}
                className={`h-9 text-base`}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => press(k)}
                aria-label={k === '⌫' ? 'Delete' : k}
              >
                {k === '⌫' ? <Delete className="h-4 w-4" /> : k}
              </Button>
            ))}
            <Button type="button" className="col-span-4 h-9 text-base" onPointerDown={(e) => e.preventDefault()} onClick={() => press('=')}>
              =
            </Button>
          </div>
          {!phone && <p className="text-xs text-muted-foreground">Type the whole sum; Enter keeps it above. Tap an earlier result to use it again.</p>}
        </div>
      )}
    </div>
  );
}
