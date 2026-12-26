import { describe, expect, it } from "vitest";

import type { DriveLink } from "../domain/drive-links";
import {
  cardSays,
  pageCame,
  type PageFollows,
  pageFollows,
  standing,
} from "../domain/page-follows";

const READ = { taskOpen: true, drive: "connected", copying: "Day 1 is still copying." };
const LINK = {
  id: "1",
  state: "copying",
  problem: null,
  started: true,
  stuck: false,
  missing: false,
  cleanup: null,
} as DriveLink;
const one = (patch: Partial<DriveLink>, read: Partial<typeof READ> | { copying: null } = {}) =>
  standing({ ...READ, ...read }, [{ ...LINK, ...patch }]);

describe("what the page's own parts hang on", () => {
  it("is the same through every step of a copy", () => {
    for (const patch of [
      { state: "checking" },
      { state: "counting", files: 40 },
      { state: "verifying", filesCopied: 118 },
      { problem: "daily_limit" },
    ] as const)
      expect(one(patch)).toBe(one({}));
  });

  it("changes when a link begins to wait, ends or needs somebody, or when there is another", () => {
    const said = [
      one({}),
      one({ state: "ready", started: false }),
      one({ state: "done" }),
      one({ state: "partly" }),
      one({ state: "failed", problem: "no_room" }),
      one({ state: "left_out" }),
      one({ state: "left_out", cleanup: "untrash" }),
      one({ stuck: true }),
      one({ missing: true }),
      standing(READ, []),
      standing(READ, [LINK, { ...LINK, id: "2" }]),
    ];
    expect(new Set(said).size).toBe(said.length);
  });

  it("changes when Mark done waits for nothing any more: Drive is off, the copier stands still, the task is handed in", () => {
    const said = [one({}), one({}, { copying: null }), one({}, { drive: "needs_reconnect" })];
    expect(new Set([...said, one({}, { taskOpen: false })]).size).toBe(4);
  });
});

/** The card reads itself, in order; what it has the page read again for. */
function reads(now: PageFollows, says: readonly string[]): { now: PageFollows; asked: string[] } {
  const asked: string[] = [];
  for (const each of says) {
    const answer = cardSays(now, each);
    now = answer.next;
    if (answer.read) asked.push(each);
  }
  return { now, asked };
}

describe("when the page is read again", () => {
  it("once for each thing it doesn't know, however often the card reads itself meanwhile", () => {
    const { asked } = reads(pageFollows("copying"), [
      "copying",
      "in",
      "in",
      "in",
      "partly",
      "partly",
    ]);
    expect(asked).toEqual(["in", "partly"]);
  });

  it("not once the page has caught up, and again when the same thing happens another time", () => {
    // Check again on a private link, as often as somebody likes: it is looked at, and private once more.
    let now = pageFollows("private");
    for (let tap = 0; tap < 6; tap += 1) {
      now = pageCame(now, "looking"); // The tap's own answer brought the page.
      const after = reads(now, ["private"]);
      expect(after.asked).toEqual(["private"]);
      now = pageCame(after.now, "private");
      expect(reads(now, ["private"]).asked).toEqual([]);
    }
  });

  it("again when it came with something older than the card knows", () => {
    const first = reads(pageFollows("copying"), ["in"]);
    const late = pageCame(first.now, "copying");
    expect(reads(late, ["in"]).asked).toEqual(["in"]);
  });

  it("not for ever where the two never agree", () => {
    let now = pageFollows("a");
    let asked = 0;
    for (let turn = 0; turn < 10; turn += 1) {
      const after = reads(now, ["b"]);
      asked += after.asked.length;
      now = pageCame(after.now, "a");
    }
    expect(asked).toBe(3);
  });
});
