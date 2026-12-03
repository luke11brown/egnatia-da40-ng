import { useSyncExternalStore } from 'react';

/**
 * Tours for the practice page. One tour at a time, held in a small module store so the page, the graph and the
 * calculator can each start their own without passing props around.
 * - A step's target is "sel1|sel2": the first VISIBLE match is used, looked up again on every update, so a
 *   remounted element is followed. A step whose target is gone is skipped; with none left, the tour ends.
 * - The tour owns Escape and the arrow keys (not while typing). A click on the dim area does nothing, and the
 *   highlighted element cannot be clicked mid-tour, so the layout cannot change under the tour.
 */

export interface PracticeStep { target: string; title: string; content: string }

type State = { id: string; steps: PracticeStep[]; i: number } | null;
let state: State = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const snapshot = () => state;

// "seen" survives reloads; with storage blocked (private mode) it is kept for this page load
const memSeen = new Set<string>();
const KEY = (id: string) => `da40ng-practice-tour-${id}-v1`;
export function tourSeen(id: string): boolean {
  if (memSeen.has(id)) return true;
  try { return localStorage.getItem(KEY(id)) === '1'; } catch { return false; }
}
function markSeen(id: string) {
  memSeen.add(id);
  try { localStorage.setItem(KEY(id), '1'); } catch { /* in memory only */ }
  emit();
}

export function findVisible(target: string): HTMLElement | null {
  for (const sel of target.split('|')) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (el.getClientRects().length > 0 && r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/** start a tour; steps without a visible target now are left out. Returns false if nothing is left. */
export function startTour(id: string, steps: PracticeStep[]): boolean {
  const live = steps.filter((s) => findVisible(s.target));
  if (live.length === 0) return false;
  state = { id, steps: live, i: 0 };
  dir = 1;
  markSeen(id);
  emit();
  return true;
}
export const tourActive = () => state !== null;
export function stopTour() { state = null; emit(); }
let dir = 1;
/** the way the student last moved, so a step whose target has gone is skipped in that direction */
export const lastDir = () => dir;
export function go(d: number) {
  if (!state) return;
  dir = d < 0 ? -1 : 1;
  const n = state.i + d;
  if (n < 0) { dir = 1; return; }               // nothing before: a gone first step is then skipped forward
  if (n >= state.steps.length) return stopTour();
  state = { ...state, i: n };
  emit();
}

export function useTour() { return useSyncExternalStore(subscribe, snapshot, snapshot); }
/** re-renders when a tour is seen, for the "new" dot on the help buttons */
export function useSeen(id: string) { return useSyncExternalStore(subscribe, () => tourSeen(id), () => true); }

// ── the tours ─────────────────────────────────────────────────────

export const PAGE_TOUR: PracticeStep[] = [
  { target: '[data-tour="pr-tabs"]|[data-tour="pr-select"]', title: 'Pick an exercise',
    content: 'Choose a group, then an exercise. Every exercise has new numbers. "New exercise" gives you another one.' },
  { target: '[data-tour="pr-given"]', title: 'The task',
    content: 'Everything you are given. It stays in view while you scroll. The rules for this exercise are in the grey box.' },
  { target: '[data-tour="pr-own"]', title: 'Your own numbers',
    content: '"Enter your own task" lets you change the numbers, for example to the ones from your next flight. The answers and the working are then worked from them. "Copy link" gives a link that opens this same task for someone else.' },
  { target: '[data-tour="pr-answers"]', title: 'Your answers',
    content: 'Work from top to bottom. If an earlier answer is correct, the next ones are checked from your number; if it is wrong, from the right number. A decimal comma is fine.' },
  { target: '[data-tour="pr-calc"]', title: 'Calculator',
    content: 'Opens a calculator next to the task. You can type a whole sum, for example 625 × 1.1.' },
  { target: '[data-tour="pr-check"]', title: 'Check',
    content: 'Tells you for each answer if it is correct, too high or too low. Enter does the same. The right numbers stay hidden.' },
  { target: '[data-tour="pr-reveal"]', title: 'Show answer and working',
    content: 'After you press it, the answer appears under each field and the full working below. "Hide answer fields" gives you more room. The ? in the page header starts this tour again.' },
];

export const GRAPH_TOUR: PracticeStep[] = [
  { target: '[data-tour="pr-choose"]', title: 'Pick the graph',
    content: 'Its ASSOCIATED CONDITIONS box must match your task.' },
  { target: '[data-tour="pr-graph"]', title: 'Draw your reading',
    content: 'Click to place a point. The thin guide lines help you see if a line is level or upright. To end a line: double-click, tap the last point again, or press Enter.' },
  { target: '[data-tour="pr-graph-tools"]', title: 'Undo, Clear, Full screen',
    content: 'Full screen lets you zoom. Inside it: Draw places points, Move drags the graph, Fit resets the view. Your task stays with you there.' },
  { target: '[data-tour="pr-legend"]', title: 'What the lines mean',
    content: 'Dashed black lines and the EXAMPLE box are the CAP\'s own example, not your task. After "Show answer", the correct reading is drawn in red.' },
];

export const TABLE_TOUR: PracticeStep[] = [
  { target: '[data-tour="pr-afm"]', title: 'Use the table like paper',
    content: 'Point at a cell to follow its row and column. Click a cell to mark it: mark the four corners when you interpolate. Click a heading to shade a whole row or column.' },
  { target: '[data-tour="pr-table-hint"]', title: 'Check the cells you used',
    content: 'After "Show answer", the cells the answer comes from turn amber. Your marked cells keep a blue outline. "Clear marks" removes your marks.' },
  { target: '[data-tour="pr-factors"]', title: 'Correction factors',
    content: 'From the AFM. Apply them one after another: they multiply.' },
];

export const CALC_TOUR: PracticeStep[] = [
  { target: '[data-tour="calc-input"]', title: 'Type the whole sum',
    content: 'For example 1,750 − 1,612 or 87 ÷ √0.8. The result shows as you type. Numbers can have thousands commas, as in the task.' },
  { target: '[data-tour="calc-keys"]', title: 'Keypad',
    content: 'Made for touch screens, but it works with the mouse too. Enter or = keeps the sum in a list above it (the last five). Tap a line in that list to add its result to your sum.' },
  { target: '[data-tour="calc-head"]', title: 'Move it out of the way',
    content: 'On a large screen, drag this bar to move the calculator; on a phone it stays at the bottom. "Minimise" folds it; × closes it.' },
];
