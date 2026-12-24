import { describe, expect, it } from "vitest";

import {
  forgetOfflineTry,
  offlineTryReason,
  readOfflineTry,
  rememberOfflineTry,
  startTry,
  type TryStorage,
} from "../domain/offline-tries";
import { lateReasonSchema, startDaySchema } from "../domain/schemas";

const ist = (text: string) => new Date(`${text}+05:30`);

function phone(): { storage: () => TryStorage; kept: Map<string, string> } {
  const kept = new Map<string, string>();
  const storage: TryStorage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
  return { storage: () => storage, kept };
}

describe("a Start day tapped with no network (v7.2)", () => {
  it("keeps the day's first try; a later one changes nothing", () => {
    const { storage } = phone();
    rememberOfflineTry(storage, "asha", ist("2026-12-24T09:52:10"));
    rememberOfflineTry(storage, "asha", ist("2026-12-24T10:05:00"));
    expect(readOfflineTry(storage, "asha", ist("2026-12-24T10:22:00"))).toBe(
      ist("2026-12-24T09:52:10").toISOString(),
    );
  });

  it("says nothing of another day, by the day in India", () => {
    const { storage } = phone();
    // 00:10 IST on the 24th is still the 23rd by UTC.
    rememberOfflineTry(storage, "asha", ist("2026-12-24T00:10:00"));
    expect(readOfflineTry(storage, "asha", ist("2026-12-24T23:50:00"))).not.toBeNull();
    expect(readOfflineTry(storage, "asha", ist("2026-12-25T00:05:00"))).toBeNull();
    // The new day's first try takes its place.
    rememberOfflineTry(storage, "asha", ist("2026-12-25T09:40:00"));
    expect(readOfflineTry(storage, "asha", ist("2026-12-25T10:30:00"))).toBe(
      ist("2026-12-25T09:40:00").toISOString(),
    );
  });

  it("is one person's: a phone two people sign in on lends nobody the other's", () => {
    const { storage } = phone();
    rememberOfflineTry(storage, "asha", ist("2026-12-24T09:52:00"));
    expect(readOfflineTry(storage, "joel", ist("2026-12-24T10:22:00"))).toBeNull();
    forgetOfflineTry(storage, "joel");
    expect(readOfflineTry(storage, "asha", ist("2026-12-24T10:22:00"))).not.toBeNull();
    forgetOfflineTry(storage, "asha");
    expect(readOfflineTry(storage, "asha", ist("2026-12-24T10:22:00"))).toBeNull();
  });

  it("remembers nothing, and breaks nothing, where the phone keeps nothing", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    expect(() => rememberOfflineTry(blocked, "asha", ist("2026-12-24T09:52:00"))).not.toThrow();
    expect(readOfflineTry(blocked, "asha", ist("2026-12-24T10:22:00"))).toBeNull();
    expect(() => forgetOfflineTry(blocked, "asha")).not.toThrow();
  });

  it("reads something else under its key as nothing", () => {
    const { storage, kept } = phone();
    kept.set("maxoff:start-day-try:asha", "yesterday");
    expect(readOfflineTry(storage, "asha", ist("2026-12-24T10:22:00"))).toBeNull();
  });

  it("fills the late sheet's reason, by the phone's clock and saying so", () => {
    expect(offlineTryReason(ist("2026-12-24T09:52:40").toISOString())).toBe(
      "No network. First tried 9:52 am (phone time)",
    );
  });
});

describe("a start on its way (v7.2)", () => {
  const TAP = ist("2026-12-24T10:10:00");
  const LATER = ist("2026-12-24T10:20:00");
  const start = (from: ReturnType<typeof phone>, at: Date) =>
    startTry(from.storage, "asha", at, at);
  const kept = (from: ReturnType<typeof phone>) => readOfflineTry(from.storage, "asha", LATER);

  it("is kept before the request goes: an app closed while it waits has not lost it", () => {
    const asha = phone();
    expect(start(asha, TAP).offlineTry, "an ordinary first start carries nothing").toBeNull();
    expect(kept(asha)).toBe(TAP.toISOString());
  });

  it("stays when no answer came, and goes along with the next one, by the clock it is sent at", () => {
    const asha = phone();
    start(asha, TAP).failed(true);
    const again = start(asha, LATER);
    expect(again.offlineTry).toEqual({
      triedAt: TAP.toISOString(),
      phoneNow: LATER.toISOString(),
    });
    again.answered(null);
    expect(kept(asha), "used").toBeNull();
  });

  it("is used up by a start saved before its answer was lost", () => {
    const asha = phone();
    rememberOfflineTry(asha.storage, "asha", TAP);
    start(asha, LATER).answered("INVALID_STATE");
    expect(kept(asha)).toBeNull();
  });

  it("goes when the server did answer, unless one was kept before this tap", () => {
    const asha = phone();
    start(asha, TAP).answered("INTERNAL");
    expect(kept(asha), "that tap reached MaxOff").toBeNull();
    start(asha, TAP).failed(false); // Signed out: an answer too.
    expect(kept(asha)).toBeNull();

    rememberOfflineTry(asha.storage, "asha", TAP);
    start(asha, LATER).answered("INTERNAL");
    start(asha, LATER).failed(false);
    expect(kept(asha), "the earlier one still says when they first tried").toBe(TAP.toISOString());
  });
});

describe("what goes with the start", () => {
  const offlineTry = {
    triedAt: "2026-12-24T04:22:10.000Z",
    phoneNow: "2026-12-24T04:52:00.000Z",
  };

  it("carries the try beside the reason", () => {
    expect(startDaySchema.parse({ lateReason: " Rain ", offlineTry })).toEqual({
      lateReason: "Rain",
      offlineTry,
    });
    expect(startDaySchema.parse({})).toEqual({ lateReason: null, offlineTry: null });
  });

  it("goes with a reason added later too, when the saved start didn't bring it", () => {
    expect(lateReasonSchema.parse({ reason: " Rain ", offlineTry })).toEqual({
      reason: "Rain",
      offlineTry,
    });
    expect(lateReasonSchema.parse({ reason: "Rain" }).offlineTry).toBeNull();
    expect(
      lateReasonSchema.parse({ reason: "Rain", offlineTry: "x" as never }).offlineTry,
    ).toBeNull();
  });

  it("drops a try that makes no sense: it never stands in the way of a start", () => {
    for (const bad of [{ triedAt: "9:52", phoneNow: "now" }, { triedAt: 5 }, "x", 7]) {
      expect(startDaySchema.parse({ offlineTry: bad as never }).offlineTry).toBeNull();
    }
  });
});
