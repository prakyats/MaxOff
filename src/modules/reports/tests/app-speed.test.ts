import { describe, expect, it } from "vitest";

import { SHARED_SCREENS } from "@/core/observability/screen-speed";

import {
  beforeWords,
  daysLabel,
  lineNote,
  SCREEN_NAMES,
  sinceWords,
  slowestFirst,
  speedAnswer,
  speedAnswerSub,
  speedChange,
  speedRange,
  speedScale,
  type SpeedScreen,
  speedShare,
} from "../domain/app-speed";

const at = (name: string, ms: number, before: number | null = ms): SpeedScreen => ({
  key: name,
  name,
  ms,
  before,
  since: "2026-12-21",
  days: [],
});
/** No release has openings enough: the last 7 days together. */
const together = (name: string, ms: number): SpeedScreen => ({
  ...at(name, ms, null),
  since: null,
});

describe("the screens' names", () => {
  it("cover every timed screen and no other, each name once", () => {
    expect(Object.keys(SCREEN_NAMES).sort()).toEqual([...SHARED_SCREENS].sort());
    expect(new Set(Object.values(SCREEN_NAMES)).size).toBe(SHARED_SCREENS.length);
  });
});

describe("the answer", () => {
  it("names what is slow, and says how the others do", () => {
    const screens = [at("Calendar", 340, 295), at("Reports", 240), at("Today", 180)];
    expect(speedAnswer(screens)).toBe("Calendar is slow");
    expect(speedAnswerSub(screens)).toBe(
      "The other 2 open in under 300 ms. On the team’s phones, against the release before.",
    );
    expect(speedAnswerSub(screens.slice(0, 2))).toMatch(/^The other one opens in under 300 ms\./);
  });

  it("lets every screen together speak where no single one can yet, and never against its own row", () => {
    const screens = [at("Calendar", 240), at("Today", 180)];
    // Just after a slow release: together 20 openings, no screen alone.
    expect(speedAnswer(screens, at("All screens", 340))).toBe("All screens together are slow");
    expect(speedAnswerSub(screens, at("All screens", 340))).toMatch(
      /opened 20 times in the last 7 days\.$/,
    );
    expect(speedAnswer([], at("All screens", 200))).toBe("All screens together are fast");
    // A slow screen is named, and a fast whole changes nothing.
    expect(speedAnswer([at("Calendar", 400), ...screens], at("All screens", 340))).toBe(
      "Calendar is slow",
    );
    expect(speedAnswer(screens, at("All screens", 210))).toBe("Every screen is fast");
  });

  it("says every screen is fast at the limit itself", () => {
    const screens = [at("Calendar", 300), at("Today", 180)];
    expect(speedAnswer(screens)).toBe("Every screen is fast");
    expect(speedAnswerSub(screens)).toMatch(/^All 2 open in under 300 ms\./);
    expect(speedAnswerSub([at("Today", 180)])).toMatch(/^It opens in under 300 ms\./);
  });

  it("joins up to three, counts more, and never calls a client or a person slow", () => {
    const client = at("A client", 400);
    expect(speedAnswer([client])).toBe("A client’s page is slow");
    expect(speedAnswer([at("Calendar", 500), client])).toBe(
      "Calendar and a client’s page are slow",
    );
    expect(speedAnswer([at("Calendar", 500), at("A person’s profile", 450), client])).toBe(
      "Calendar, a person’s profile and a client’s page are slow",
    );
    const four = ["Calendar", "Tasks", "Today", "People"].map((name) => at(name, 400));
    expect(speedAnswer(four)).toBe("4 screens are slow");
    expect(speedAnswerSub(four)).toMatch(/^None opens in under 300 ms\./);
  });

  it("says the last 7 days where no screen has a release of its own", () => {
    const screens = [together("Calendar", 338), together("Tasks", 222), together("Today", 180)];
    expect(speedAnswer(screens)).toBe("Calendar is slow");
    expect(speedAnswerSub(screens)).toBe(
      "The other 2 open in under 300 ms. On the team’s phones, in the last 7 days.",
    );
    // One has: the line's own note tells the others apart, and nothing is said of a release for them.
    expect(speedAnswerSub([at("Calendar", 331, null), ...screens.slice(1)])).toMatch(
      /On the team’s phones; nothing to compare with yet\.$/,
    );
  });

  it("says so when there is no release before", () => {
    expect(speedAnswerSub([at("Today", 180, null), at("Tasks", 200, null)])).toBe(
      "All 2 open in under 300 ms. On the team’s phones; nothing to compare with yet.",
    );
  });
});

describe("a screen's line", () => {
  it("says the change in words", () => {
    expect(speedChange(at("a", 340, 295))).toBe("45 ms slower");
    expect(speedChange(at("a", 210, 222))).toBe("12 ms faster");
    expect(speedChange(at("a", 190, 190))).toBe("as before");
    expect(speedChange(at("a", 190, null))).toBeNull();
    expect(speedChange(at("a", 2_340, 295))).toBe("2,045 ms slower");
  });

  it("never calls a time of the last 7 days faster or slower, and marks it beside a release's own", () => {
    expect(lineNote(at("a", 340, 295), true)).toBe("45 ms slower");
    expect(lineNote(at("a", 340, null), true)).toBeNull();
    expect(lineNote(together("a", 340), true)).toBe("last 7 days");
    // Where every line is of the last 7 days, the page's own line says it once.
    expect(lineNote(together("a", 340), false)).toBeNull();
  });

  it("puts the slowest first", () => {
    const names = slowestFirst([at("Today", 180), at("People", 205), at("Clients", 205)]);
    expect(names.map(({ name }) => name)).toEqual(["Clients", "People", "Today"]);
  });

  it("draws the limit at three quarters, further left when a screen is slower", () => {
    expect(speedShare(300, speedScale([at("a", 340)]))).toBe(75);
    expect(speedShare(300, speedScale([at("a", 600)]))).toBe(50);
    expect(speedShare(4_000, speedScale([at("a", 4_000)]))).toBe(100);
    expect(speedScale([])).toBe(400);
  });
});

describe("the panel", () => {
  it("dates the release while its day is kept", () => {
    expect(sinceWords("2026-12-21", "2026-12-23")).toBe("Since the release of 21 Dec");
    expect(sinceWords("2026-11-25", "2026-12-23")).toBe("Since the release of 25 Nov");
    expect(sinceWords("2026-11-24", "2026-12-23")).toBe("In the last 30 days");
    expect(sinceWords(null, "2026-12-23")).toBe("In the last 7 days");
    expect(beforeWords("2026-11-25", "2026-12-23")).toBe("Before that release");
    expect(beforeWords("2026-11-24", "2026-12-23")).toBe("The release before");
  });

  it("gives the days' range, leaving out those with too few openings", () => {
    const today = "2026-12-23";
    expect(speedRange([null, 287, 344, null], today)).toBe("287 to 344 ms");
    expect(speedRange([340, 340], today)).toBe("340 ms");
    expect(speedRange([null, null], today)).toBeNull();
    // One day alone is named: the figure stands under the first day's date.
    expect(speedRange([null, 340], today)).toBe("340 ms today");
    expect(speedRange([340, null, null], today)).toBe("340 ms on 21 Dec");
    expect(daysLabel([287, 344, null], today)).toBe(
      "The last 14 days: 287 to 344 ms, over the limit on 1 day",
    );
    expect(daysLabel([287], today)).toBe("The last 14 days: 287 ms today, no day over the limit");
  });
});
