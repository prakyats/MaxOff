import { reportLazyFailure } from "@/core/ui/lazy/lazy-failed";

/**
 * The parts a page loads after itself take turns (phone INP, 26 Nov 2026; ported and made safe for
 * long lists and slow networks 22 Dec 2026, fix-taps-text).
 *
 * `AfterPage` and the live bell each `import()` a chunk once the page has hydrated. Started side by
 * side, their evaluations landed in one busy stretch right under a phone's first taps: the
 * Realtime client alone is one 35–75 ms task at CPU ×4, date-fns with the first time-zone
 * formatter 60–95 ms, and each part's own render follows. So they go **one at a time**: each turn
 * waits for an idle moment, and the next one for the turn before it to have loaded.
 *
 * Taking turns costs a slow network a little: a part whose chunk could have come beside another's
 * now asks after it. Three rules keep that small:
 *
 * - **What someone may tap goes first** (`rank`): a part whose stand-in is on screen (More, a ⋯,
 *   the ⓘ), then the parts that draw nothing yet, then the live bell.
 * - **One loader, one turn** (`key`): forty rows' ⋯ menus are one chunk, not forty turns.
 * - **Nobody waits past `wait`**, counted from when the part asked: a chunk still on its way over a
 *   slow network, or a page that is never idle, holds no other part back longer than that. A turn
 *   itself ends after `TURN_WAIT_MS`, so a download that hangs holds back nobody who asks later.
 */

/** The longest a part waits for its turn, and the longest a turn lasts. */
export const TURN_WAIT_MS = 2_000;
/** Where the browser cannot say when it is idle (Safari): a short wait after the page instead. */
const NO_IDLE_WAIT_MS = 200;
/** The same, between two turns. */
const NO_IDLE_GAP_MS = 50;

/** 0: its stand-in can be tapped; 1: it draws nothing until it arrives; 2: the live bell. */
export type TurnRank = 0 | 1 | 2;

type Part = {
  load: () => unknown;
  key: unknown;
  rank: TurnRank;
  asked: number;
  timer: number;
};

let waiting: Part[] = [];
/** An idle moment is asked for, or the turn's own chunks are still on their way. */
let taking = false;

function whenIdle(run: () => void, asked: number): void {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run);
    return;
  }
  const since = performance.now() - asked;
  window.setTimeout(run, Math.max(NO_IDLE_GAP_MS, NO_IDLE_WAIT_MS - since));
}

function leave(part: Part): void {
  window.clearTimeout(part.timer);
  waiting = waiting.filter((other) => other !== part);
}

/** Loads a part now, its turn or not; settles when its import has (a failed one too). */
async function start(part: Part): Promise<void> {
  leave(part);
  try {
    await part.load();
  } catch (error) {
    // The part keeps its stand-in and the ones behind it still get their turn. The window is told,
    // so a file an older deploy no longer serves brings up "MaxOff was updated" (`lazy-failed.ts`).
    reportLazyFailure(error);
  }
}

function nextTurn(): void {
  const oldest = waiting[0];
  if (taking || !oldest) return;
  taking = true;
  whenIdle(() => {
    const first = waiting.reduce<Part | undefined>(
      (best, part) => (best === undefined || part.rank < best.rank ? part : best),
      undefined,
    );
    // Nobody left: each has gone (its screen was left) or loaded at its own deadline.
    const turn = first ? waiting.filter((part) => part.key === first.key) : [];
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      window.clearTimeout(limit);
      taking = false;
      nextTurn();
    };
    const limit = window.setTimeout(end, TURN_WAIT_MS);
    void Promise.all(turn.map(start)).then(end);
  }, oldest.asked);
}

/**
 * Runs `load` (an `import()` and what follows it) in its turn; the returned function gives the turn
 * up. `key` is what is loaded: parts with the same key share one turn.
 */
export function inTurn(
  load: () => unknown,
  { key = load, rank = 1, wait = TURN_WAIT_MS }: { key?: unknown; rank?: TurnRank; wait?: number },
): () => void {
  const part: Part = { load, key, rank, asked: performance.now(), timer: 0 };
  part.timer = window.setTimeout(() => void start(part), wait);
  waiting.push(part);
  nextTurn();
  return () => leave(part);
}
