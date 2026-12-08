import { describe, expect, it } from "vitest";

import {
  ACTIVITY_CAP,
  ageWords,
  buildEverything,
  byUrgency,
  defaultMode,
  type EverythingInput,
  exportFileName,
  sizeWords,
  TASK_CAP,
  type TaskLine,
} from "../domain/everything";

const AS_OF = "2026-12-03T15:00:00.000Z"; // 8:30 pm IST

function input(overrides: Partial<EverythingInput> = {}): EverythingInput {
  return {
    asOf: AS_OF,
    mode: "full",
    since: null,
    today: {
      isDayOff: null,
      started: 5,
      present: 4,
      onLeave: 1,
      absent: 0,
      waiting: 1,
      notStarted: 0,
      late: 2,
      leftEarly: 0,
      overtime: 1,
      tasksCompleted: 3,
      deliverablesDone: 6,
      overdueNow: 2,
    },
    waiting: [],
    tasks: [],
    dueTomorrow: 0,
    clients: [],
    stuck: [],
    stuckTotal: 0,
    unplannedClients: 0,
    workingDays: { month: 26, soFar: 3 },
    team: [],
    expenses: [],
    revenue: null,
    tomorrow: { date: "2026-12-04", events: [] },
    changes: [],
    changesCapped: false,
    ...overrides,
  };
}

function task(title: string, dueAt: string, overdue = false, held = false): TaskLine {
  return { title, owner: "Person A", dueAt, overdue, held, state: "In progress", client: null };
}

describe("the master export's words", () => {
  it("says how long something has waited", () => {
    expect(ageWords("2026-12-03T14:30:00.000Z", AS_OF)).toBe("under an hour");
    expect(ageWords("2026-12-03T10:00:00.000Z", AS_OF)).toBe("5 hours");
    expect(ageWords("2026-12-01T15:00:00.000Z", AS_OF)).toBe("2 days");
  });

  it("orders tasks overdue first, then by deadline, held last", () => {
    const sorted = byUrgency([
      task("held", "2026-12-01T00:00:00Z", false, true),
      task("later", "2026-12-09T00:00:00Z"),
      task("overdue", "2026-12-02T00:00:00Z", true),
      task("sooner", "2026-12-05T00:00:00Z"),
    ]);
    expect(sorted.map((row) => row.title)).toEqual(["overdue", "sooner", "later", "held"]);
  });

  it("defaults to Full when suggested or never exported, else Since my last export", () => {
    expect(defaultMode({ lastAt: null, suggestFull: false })).toBe("full");
    expect(defaultMode({ lastAt: AS_OF, suggestFull: true })).toBe("full");
    expect(defaultMode({ lastAt: AS_OF, suggestFull: false })).toBe("since_last");
  });

  it("names the file by the IST moment and sizes the text", () => {
    expect(exportFileName("2026-12-18T10:30:00.000Z")).toBe("maxoff-2026-12-18-1600-IST.md");
    expect(exportFileName("2026-12-03T19:00:00.000Z")).toBe("maxoff-2026-12-04-0030-IST.md");
    expect(sizeWords("abc")).toBe("3 bytes");
    expect(sizeWords("x".repeat(51_200))).toBe("50 KB");
  });
});

describe("buildEverything", () => {
  it("opens with the time, the mode, the prompt and the glossary, then the nine sections in order", () => {
    const text = buildEverything(input());
    expect(text.startsWith("# MaxOff · everything as of Thu 3 Dec 2026, 8:30 pm IST")).toBe(true);
    expect(text).toContain("Mode: Full · first export");
    expect(text).toContain(
      "> You are my operations assistant. From this, tell me what to do tomorrow, what is pending and what is slipping.",
    );
    expect(text).toContain("## How to read this");
    const order = [
      "## 1. Today so far",
      "## 2. Waiting for you (0)",
      "## 3. Tasks (0 open",
      "## 4. Client work this month",
      "## 5. The team's month",
      "## 6. Expenses to pay",
      "## 7. Revenue this month",
      "## 8. Tomorrow (Fri 4 Dec)",
      "## 9. What changed in the last 7 days (0)",
    ].map((heading) => text.indexOf(heading));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("is the same text for the same input", () => {
    expect(buildEverything(input())).toBe(buildEverything(input()));
  });

  it("caps tasks at 200, most urgent first, with a +n more line", () => {
    const tasks = Array.from({ length: TASK_CAP + 5 }, (_, i) =>
      task(
        `Task ${String(i).padStart(3, "0")}`,
        `2026-12-${String(10 + (i % 15)).padStart(2, "0")}T06:00:00Z`,
      ),
    );
    tasks.push(task("Late one", "2026-11-30T06:00:00Z", true));
    const text = buildEverything(input({ tasks, dueTomorrow: 4 }));
    expect(text).toContain("## 3. Tasks (206 open · 1 overdue · 4 due tomorrow)");
    const lines = text
      .split("\n")
      .filter((line) => line.startsWith("- ") && line.includes(" · Person A · "));
    expect(lines).toHaveLength(TASK_CAP);
    expect(lines[0]).toContain("**Overdue** · Late one");
    expect(text).toContain("- +6 more tasks not listed");
  });

  it("caps changes at 150, newest first, and counts every one by kind", () => {
    const changes = Array.from({ length: ACTIVITY_CAP + 10 }, (_, i) => ({
      at: new Date(Date.parse(AS_OF) - i * 60_000).toISOString(),
      actor: "Person B",
      entity: i % 2 ? "tasks" : "leave_requests",
      action: "update",
    }));
    const text = buildEverything(
      input({ changes, mode: "since_last", since: "2026-12-02T15:00:00.000Z" }),
    );
    expect(text).toContain("## 9. What changed since Wed 2 Dec, 8:30 pm (160)");
    expect(text).toContain("- leave_requests · update: 80");
    expect(text).toContain("- tasks · update: 80");
    expect(text).toContain("- +10 more changes not listed");
    expect(text).not.toContain("Only the newest");
  });

  it("never prints a short count when the changes read was capped", () => {
    const changes = [{ at: AS_OF, actor: null, entity: "tasks", action: "update" }];
    const text = buildEverything(input({ changes, changesCapped: true }));
    expect(text).toContain("## 9. What changed in the last 7 days (1+)");
    expect(text).toContain(
      "Only the newest 1 changes were read; older ones in this window are not counted below.",
    );
  });

  it("lists what waits for the Owner, oldest first, with its age", () => {
    const text = buildEverything(
      input({
        waiting: [
          {
            kind: "leave",
            who: "Person C",
            what: "Leave 7–8 Dec",
            since: "2026-12-03T10:00:00.000Z",
          },
          { kind: "claim", who: "Person D", what: "Travel", since: "2026-12-01T15:00:00.000Z" },
        ],
      }),
    );
    const claim = text.indexOf("- Expense claim · Person D · Travel · waiting 2 days");
    const leave = text.indexOf("- Leave request · Person C · Leave 7–8 Dec · waiting 5 hours");
    expect(claim).toBeGreaterThan(0);
    expect(leave).toBeGreaterThan(claim);
  });

  it("puts clients worst first in a table whose cells never break it", () => {
    const text = buildEverything(
      input({
        clients: [
          {
            name: "Calm | Co",
            admin: null,
            planned: 4,
            done: 4,
            overdue: 0,
            overdueFromEarlier: 0,
            noDate: 0,
            onHold: 0,
          },
          {
            name: "Late Co",
            admin: "Admin A",
            planned: 6,
            done: 1,
            overdue: 2,
            overdueFromEarlier: 1,
            noDate: 1,
            onHold: 1,
          },
        ],
        stuckTotal: 3,
        unplannedClients: 1,
      }),
    );
    expect(text).toContain("- Stuck over 3 days: 3 · Active clients with nothing planned: 1");
    expect(text.indexOf("| Late Co | Admin A | 1 of 6 | 2 | 1 | 1 | 1 |")).toBeLessThan(
      text.indexOf("| Calm Co | — | 4 of 4 | 0 | 0 | 0 | 0 |"),
    );
  });

  it("shows money only when given: revenue and expenses in rupees", () => {
    const without = buildEverything(input());
    expect(without).not.toMatch(/₹\s?\d/);
    expect(without).toContain("## 7. Revenue this month\n\nNot included.");
    const text = buildEverything(
      input({
        revenue: {
          month: "2026-12-01",
          potential: 760000,
          achieved: 410000,
          remaining: 290000,
          onHold: 45000,
          closedNotAchieved: 15000,
          notPriced: 2,
        },
        expenses: [{ name: "Person E", amount: 420.5, date: "2026-11-28" }],
      }),
    );
    expect(text).toContain("December 2026:");
    expect(text).toContain("- Achieved: ₹4,10,000");
    expect(text).toContain("- Remaining (still open): ₹2,90,000");
    expect(text).toContain("1 approved claim not yet paid, ₹420.50 in all:");
    expect(text).toContain("- Person E · ₹420.50 · Sat 28 Nov");
  });
});
