/**
 * When a task's page is read again for its pasted Drive links (v5.5, ARCHITECTURE §10a). Pure (ADR-0011).
 *
 * The card reads itself every few seconds. What Mark done says, the ways to add files and the folder in Drive are the
 * page's own, and follow only when the page is read. Both say in one line where things stand (`standing`): while the
 * page's line isn't the card's, the page is read again.
 */
import type { DriveLink } from "./drive-links";

/** What a read says besides the links themselves, as the page's own parts need it. */
type Read = {
  taskOpen: boolean;
  drive: string;
  /** What Mark done waits for among the links, in words. */
  copying: string | null;
};

/**
 * What the page's own parts hang on: where each link stands, what Mark done waits for, and whether Drive is
 * connected. A link on its way stands in one place, whether it is looked at, counted or copied: they say the same.
 */
export function standing(read: Read, links: readonly DriveLink[]): string {
  return [
    read.taskOpen,
    read.drive,
    read.copying,
    ...links.map(({ id, state, problem, started, stuck, missing, cleanup }) => {
      const moves = ["checking", "counting", "copying", "verifying"].includes(state);
      return [id, started, stuck, missing, cleanup, moves ? "moves" : `${state} ${problem}`].join();
    }),
  ].join(" | ");
}

export type PageFollows = {
  /** What the page said when it last came. */
  page: string;
  /** What the card knew when it had the page read again; null once the two agree. */
  asked: string | null;
  /** The page has come since then. */
  came: boolean;
  tries: number;
};

export const pageFollows = (page: string): PageFollows => ({
  page,
  asked: null,
  came: true,
  tries: 0,
});

/** The page came: asked for, or by itself. One that says what it was asked for has caught up. */
export const pageCame = (now: PageFollows, says: string): PageFollows =>
  says === now.asked ? pageFollows(says) : { ...now, page: says, came: true };

/** Enough for a page that was read a moment too early. One that never agrees isn't read for ever. */
const MOST_TRIES = 3;

/** The card read itself: is the page to be read again? Once for each thing it doesn't know yet. */
export function cardSays(now: PageFollows, says: string): { next: PageFollows; read: boolean } {
  if (says === now.page) return { next: pageFollows(says), read: false };
  const again = now.asked === says;
  if (again && (!now.came || now.tries >= MOST_TRIES)) return { next: now, read: false };
  return {
    next: { ...now, asked: says, came: false, tries: again ? now.tries + 1 : 1 },
    read: true,
  };
}
