import type { Page } from "@playwright/test";

/**
 * What held the page up during a tap, in the browser's own words (its Long Animation Frames): the
 * timing specs' reds (`phone-inp`, `instant-skeleton`) come once in many runs and leave no trace of
 * what ran in those milliseconds, so the red says it itself. Read only, never a gate.
 */

type Ran = { at: number; ms: number; what: string };
/** A late frame: its scripts, and what drawing it took (style, layout and paint, no script's). */
type Late = { at: number; ms: number; drawing: number; ran: Ran[] };
type Watched = { __late?: Late[] };

/** The parts of a Long Animation Frame entry read here (not in TypeScript's DOM types yet). */
type LongFrameEntry = PerformanceEntry & {
  styleAndLayoutStart: number;
  scripts: (PerformanceEntry & {
    invoker: string;
    sourceURL: string;
    sourceFunctionName: string;
    sourceCharPosition: number;
    forcedStyleAndLayoutDuration: number;
  })[];
};

/** Starts watching, before any script of the page runs. */
export async function watchLateFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const late: Late[] = [];
    (window as unknown as Watched).__late = late;
    new PerformanceObserver((list) => {
      for (const frame of list.getEntries() as LongFrameEntry[]) {
        const end = frame.startTime + frame.duration;
        late.push({
          at: frame.startTime,
          ms: frame.duration,
          drawing: frame.styleAndLayoutStart > 0 ? end - frame.styleAndLayoutStart : 0,
          ran: frame.scripts.map((script) => {
            const file = script.sourceURL.split("/").pop()?.split("?")[0] || "inline";
            const layout = Math.round(script.forcedStyleAndLayoutDuration);
            return {
              at: script.startTime,
              ms: script.duration,
              what:
                `${script.invoker.replace(/https?:\/\/[^/]+|\?\S*/g, "")} ` +
                `${file}:${script.sourceFunctionName}@${script.sourceCharPosition}` +
                (layout >= 5 ? ` (forced layout ${layout} ms)` : ""),
            };
          }),
        });
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  });
}

/**
 * What the page did between two moments of its clock, as "started + lasted, what", the start counted
 * from the first moment: every script of 5 ms or more in a late frame, and a late frame's drawing.
 * The browser reports frames of 50 ms or more, so "no late frame" says the page itself was free: then
 * look at a timer, the network or the machine, not only at the machine.
 */
export async function ranBetween(page: Page, from: number, to: number): Promise<string> {
  const late = await page
    .evaluate(() => (window as unknown as Watched).__late ?? null)
    // Only an explanation: a page already on its way elsewhere never fails the test for it.
    .catch(() => null);
  if (late === null) return "not known";
  const during = (part: { at: number; ms: number }) => part.at < to && part.at + part.ms > from;
  const parts = late.filter(during).flatMap((frame) => [
    ...frame.ran.filter((script) => script.ms >= 5),
    ...(frame.drawing >= 5
      ? [
          {
            at: frame.at + frame.ms - frame.drawing,
            ms: frame.drawing,
            what: "drawing the frame",
          },
        ]
      : []),
  ]);
  return (
    parts
      .filter(during)
      .sort((a, b) => a.at - b.at)
      .map(({ at, ms, what }) => `${Math.round(at - from)}+${Math.round(ms)} ms ${what}`)
      .join(" | ") || (late.some(during) ? "a late frame with nothing long in it" : "no late frame")
  );
}
