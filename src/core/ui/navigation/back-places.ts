/**
 * Where each screen was left by a push, for the back that returns to it (ARCHITECTURE §14.2 g;
 * v7.0, 22 Dec 2026).
 *
 * This was the browser's and Next's to do, and they do it while the list is still in the router's
 * memory. Anything saved on the screen opened from it empties that memory (Task Noted, a message),
 * and so does reading a screen again after 30 s: the list is then fetched anew, its short loading
 * outline stands there first, and the list came in at the top (every time on `main` 3fce092f,
 * `e2e/motion.spec.ts`). So the place is kept here too, and held until the list is in
 * (`hold-scroll.ts`).
 *
 * Each place is used once, and an address pushed to again starts afresh. Tabs keep their own
 * (`shell/tab-scroll.ts`).
 */

/** How many are kept: a back stack is short, and the oldest go first. */
export const KEPT_PLACES = 20;

export class BackPlaces {
  private readonly places = new Map<string, number>();

  /** `from` was scrolled to `y` as a push left it for `to`. */
  pushed(from: string, y: number, to: string): void {
    this.places.delete(from);
    this.places.set(from, Math.max(0, Math.round(y)));
    this.places.delete(to);
    for (const oldest of this.places.keys()) {
      if (this.places.size <= KEPT_PLACES) break;
      this.places.delete(oldest);
    }
  }

  /** Where `address` was left, once. */
  take(address: string): number | undefined {
    const y = this.places.get(address);
    this.places.delete(address);
    return y;
  }
}
