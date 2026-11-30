import { describe, expect, it } from "vitest";

import { parseDigestPayload } from "./digest-content";
import {
  behindLine,
  decisionsLine,
  escalatedWords,
  morningSections,
  parseMorningPayload,
  renderMorningEmail,
  yesterdayLine,
} from "./morning-message-content";

const RAVI = "00000000-0000-4000-8000-000000000001";

function payload(over: Record<string, unknown> = {}) {
  return {
    version: 2,
    date: "2026-11-30",
    yesterday: "2026-11-29",
    decisions: {
      total: 4,
      attendance: 3,
      early_leave: 0,
      extra_work: 0,
      leave: 0,
      expense_claims: 0,
      tasks: 1,
    },
    behind: [
      { admin_id: RAVI, name: "Ravi", overdue: 3, escalated: 2, told_at: "x", told_days: 2 },
      { admin_id: null, name: null, overdue: 1, escalated: 0, told_at: null, told_days: null },
    ],
    tasks_overdue: 2,
    yesterday_line: {
      in: 5,
      absent: 1,
      on_leave: 0,
      waiting: 0,
      deliverables_done: 12,
      tasks_completed: 3,
    },
    held_back: [],
    unreachable: { count: 0, names: [], more: 0 },
    ...over,
  };
}

describe("the morning message (v3.1 one truth, spec §B)", () => {
  it("parses a version-2 payload only; a digest queued before keeps its own renderer", () => {
    expect(parseMorningPayload(payload())).not.toBeNull();
    expect(parseMorningPayload({ ...payload(), version: undefined })).toBeNull();
    expect(parseDigestPayload(payload())).toBeNull();
  });

  it("says the decisions, who is behind with what was escalated, and one line on yesterday", () => {
    const parsed = parseMorningPayload(payload())!;
    expect(decisionsLine(4)).toBe("4 decisions wait for you");
    expect(decisionsLine(1)).toBe("1 decision waits for you");
    expect(decisionsLine(0)).toBe("Nothing waits for you");
    expect(behindLine(parsed.behind[0]!)).toBe("Ravi: 3 overdue");
    expect(escalatedWords(parsed.behind[0]!)).toBe("2 escalated (told 2 days ago)");
    expect(behindLine(parsed.behind[1]!)).toBe("No Admin (yours): 1 overdue");
    expect(escalatedWords(parsed.behind[1]!)).toBeNull();
    expect(escalatedWords({ ...parsed.behind[0]!, told_days: 1 })).toBe(
      "2 escalated (told yesterday)",
    );
    expect(yesterdayLine(parsed.yesterday_line)).toBe("5 in, 1 absent, 12 deliverables done");
    expect(morningSections(parsed).map((s) => s.heading)).toEqual([
      "4 decisions wait for you",
      "Who is behind",
      "Yesterday",
    ]);
  });

  it("emails it with the escalated words in red, links to each home, and never an amount", () => {
    const email = renderMorningEmail(parseMorningPayload(payload())!, "https://app.example");
    expect(email.subject).toBe("Good morning · Mon 30 Nov");
    expect(email.text).toContain("Ravi: 3 overdue · 2 escalated (told 2 days ago)");
    expect(email.text).toContain("Tasks: 2 overdue");
    expect(email.html).toMatch(
      /<strong style="color:#[0-9a-f]{6}">2 escalated \(told 2 days ago\)<\/strong>/,
    );
    expect(email.text).toContain(encodeURIComponent("/today"));
    expect(email.text).not.toMatch(/₹|amount:|client item/i);
  });
});
