/**
 * Each tab root keeps its own scroll (ARCHITECTURE §14.2 g, task 2.7b), installed only, like the
 * rest of `tab-history`: leave Today halfway down, look at Approvals, come back, and Today is
 * where you left it, as in a native app with a bottom bar.
 *
 * Drill-down is not handled here: back from a detail is a history move, and `navigation/back-places.ts`
 * keeps the list's place. Both are put back by `holdScroll` (`navigation/hold-scroll.ts`).
 *
 * Module state, like `pushedFromHome`: a reload starts every tab at the top, which is what a
 * reload means.
 */
const positions = new Map<string, number>();

/** Remembers where `tab` was scrolled to, as it is left. */
export function saveTabScroll(tab: string, y: number): void {
  positions.set(tab, Math.max(0, Math.round(y)));
}

/** Where `tab` was left, once: a second arrival without leaving again starts from the top. */
export function takeTabScroll(tab: string): number | undefined {
  const y = positions.get(tab);
  positions.delete(tab);
  return y;
}
