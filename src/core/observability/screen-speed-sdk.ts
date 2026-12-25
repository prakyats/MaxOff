import { speedMetrics } from "./screen-speed";
import { type Opening, quietly, watchOpenings } from "./screen-speed-watch";

/** The part of the Sentry SDK the phone speed uses. */
export interface SpeedSdk<Scope = unknown> {
  metrics: {
    distribution(
      name: string,
      value: number,
      options: { unit: string; attributes: Record<string, string>; scope: Scope },
    ): void;
  };
  Scope: new () => Scope;
  flush(timeout?: number): PromiseLike<boolean>;
}

/** Openings held before they are sent anyway (they normally go when the app is put away). */
export const HELD_OPENS = 40;

/** In no order: a list in the order the screens were opened is a trail to follow. */
function shuffled<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/**
 * Sends the phone speed (`screen-speed.ts`) to Sentry, once per page load. It arrives with the
 * Sentry SDK, after the page is idle; `screen-speed-watch.ts` does the listening.
 *
 * The times are held and sent **together when the app is put away** (or at `HELD_OPENS`), so
 * they never share a weak connection with a screen that is opening. Each opening goes out under a
 * **scope of its own** and in no order: the SDK's shared scope carries the page's trace id, which
 * an error report from the same page carries beside the member id, and one scope for them all
 * would tie the screens of one sitting together.
 *
 * Returns a stop, for the tests.
 */
export function startScreenSpeed<Scope>(sdk: SpeedSdk<Scope>, version: string): () => void {
  const held: Omit<Opening, "device">[] = [];

  const send = quietly(() => {
    if (held.length === 0) return;
    for (const { screen, server, ...open } of shuffled(held.splice(0))) {
      const scope = new sdk.Scope();
      for (const { name, value, attributes } of speedMetrics(open, { screen, server, version })) {
        sdk.metrics.distribution(name, value, { unit: "millisecond", attributes, scope });
      }
    }
    // Offline, or Sentry blocked: nobody is told.
    sdk.flush(2_000).then(undefined, () => undefined);
  });

  return watchOpenings({
    // Phones only: the figures here are judged against each other from release to release.
    take({ device, ...opening }) {
      if (device !== "phone") return;
      held.push(opening);
      if (held.length >= HELD_OPENS) send();
    },
    putAway: send,
  });
}
