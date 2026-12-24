import { clockWords, dayKeyWords } from "@/core/time/clock-words";

/**
 * Start day with no network (v7.2; owner 14 Nov and 23 Dec 2026): **nothing is queued, a tap counts
 * only when it reaches MaxOff**. The tap says "No network, tap again.", and the phone remembers when
 * it first tried that day, a tap that got no answer included. That goes with the start once one lands (`startDay`), as a note beside the
 * record: the phone's word, by the phone's clock, never the start, the minutes late or a figure
 * (`attendance_note_offline_try`; the Owner decides what it is worth).
 *
 * One per person, so a phone two people sign in on never lends one the other's try. The storage and
 * the instant are passed in; a phone that keeps nothing (a private window) just remembers nothing.
 */
export type TryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** What `startDay` sends: the first try, and the phone's clock as it is sent (both ISO instants). */
export type OfflineTry = { triedAt: string; phoneNow: string };

export const NO_NETWORK_MESSAGE = "No network, tap again.";

const keyOf = (memberId: string) => `maxoff:start-day-try:${memberId}`;

/** Runs `act` with the phone's storage, or gives `none` where there isn't any. */
function stored<T>(storage: () => TryStorage, act: (storage: TryStorage) => T, none: T): T {
  try {
    return act(storage());
  } catch {
    return none;
  }
}

/** The person's first try of `now`'s IST day, or null (another day's says nothing about this one). */
export function readOfflineTry(
  storage: () => TryStorage,
  memberId: string,
  now: Date,
): string | null {
  const triedAt = stored(storage, (from) => from.getItem(keyOf(memberId)), null);
  const at = triedAt ? new Date(triedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return dayKeyWords(at) === dayKeyWords(now) ? at.toISOString() : null;
}

/** Remembers a tap that couldn't reach MaxOff: the day's first one stays. */
export function rememberOfflineTry(storage: () => TryStorage, memberId: string, at: Date): void {
  if (readOfflineTry(storage, memberId, at)) return;
  stored(storage, (to) => to.setItem(keyOf(memberId), at.toISOString()), undefined);
}

/** The day has started: the try has been used. */
export function forgetOfflineTry(storage: () => TryStorage, memberId: string): void {
  stored(storage, (from) => from.removeItem(keyOf(memberId)), undefined);
}

/**
 * A start on its way, one way for the button and the late sheet: the tap is kept **before** the request
 * goes, or an app closed while it waits on a dead signal would lose it. `offlineTry` goes with it, and is
 * only what was kept before this tap: an ordinary first start carries nothing. Once the server has answered,
 * a try that was kept for this tap alone goes, and one that a start has used goes too.
 */
export function startTry(storage: () => TryStorage, memberId: string, at: Date, now: Date) {
  const before = readOfflineTry(storage, memberId, now);
  rememberOfflineTry(storage, memberId, at);
  const forget = () => forgetOfflineTry(storage, memberId);
  return {
    offlineTry: before ? { triedAt: before, phoneNow: now.toISOString() } : null,
    /** `code`: the refusal's, or null when it started. */
    answered(code: string | null) {
      // Started, by this tap or by one before it whose answer was lost (INVALID_STATE): used up.
      if (!before || code === null || code === "INVALID_STATE") forget();
    },
    /** It threw; `noAnswer`: because the server never answered. */
    failed(noAnswer: boolean) {
      if (!before && !noAnswer) forget();
    },
  };
}

/** "No network. First tried 9:52 am (phone time)": what the late sheet's reason starts from. */
export function offlineTryReason(triedAt: string): string {
  return `No network. First tried ${clockWords(new Date(triedAt))} (phone time)`;
}
