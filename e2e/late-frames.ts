import type { Page } from "@playwright/test";

/**
 * What held the page up during a tap, in the browser's own words (its Long Animation Frames): the
 * timing specs' reds (`phone-inp`, `instant-skeleton`) come once in many runs and leave no trace of
 * what ran in those milliseconds, so the red says it itself. Read only, never a gate.
 */

type Ran = { at: number; ms: number; what: string };
type Watched = { __ran: Ran[] };

/** The parts of a Long Animation Frame entry read here (not in TypeScript's DOM types yet). */
type LongFrameEntry = PerformanceEntry & {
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
    const w = window as unknown as Watched;
    w.__ran = [];
    new PerformanceObserver((list) => {
      for (const { scripts } of list.getEntries() as LongFrameEntry[]) {
        for (const script of scripts) {
          const file = script.sourceURL.split("/").pop()?.split("?")[0] || "inline";
          const layout = Math.round(script.forcedStyleAndLayoutDuration);
          w.__ran.push({
            at: script.startTime,
            ms: script.duration,
            what:
              `${script.invoker.replace(/https?:\/\/[^/]+|\?\S*/g, "")} ` +
              `${file}:${script.sourceFunctionName}@${script.sourceCharPosition}` +
              (layout >= 5 ? ` (forced layout ${layout} ms)` : ""),
          });
        }
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  });
}

/**
 * Every script of 5 ms or more that ran between two moments of the page's clock, as
 * "started + lasted, what": the start counts from the first moment. Only frames of 50 ms or more
 * are reported by the browser, so "nothing long" means no such frame.
 */
export async function ranBetween(page: Page, from: number, to: number): Promise<string> {
  const ran = await page.evaluate(() => (window as unknown as Watched).__ran);
  return (
    ran
      .filter((script) => script.ms >= 5 && script.at < to && script.at + script.ms > from)
      .map((s) => `${Math.round(s.at - from)}+${Math.round(s.ms)} ms ${s.what}`)
      .join(" | ") || "nothing long"
  );
}
