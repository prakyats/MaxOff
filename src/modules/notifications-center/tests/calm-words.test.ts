import { describe, expect, it } from "vitest";

import type { InboxRow } from "@/core/notifications/inbox";

import { alertEntries } from "../domain/calm-lines";
import { calmPage } from "../domain/calm-words";

const TEAM = ["Asha Rao", "Ravi Kumar", "Ravi Shetty", "Meera Pillai", "Kiran Das", "Owner Person"];
let made = 0;

/** An alert as `app.notify()` stores it, caused by `by`. */
function stored(
  kind: string,
  title: string,
  body: string | null = null,
  { by = null, ...over }: Partial<InboxRow> & { by?: string | null } = {},
): InboxRow {
  made += 1;
  return {
    id: `alert-${made}`,
    kind,
    title,
    body,
    link: "/tasks/x",
    createdAt: "2026-12-23T05:00:00Z",
    runSize: 1,
    runKinds: [kind],
    runUnread: [`alert-${made}`],
    actor: by ? { id: `id of ${by}`, name: by, avatarFileId: null } : null,
    waiting: false,
    record: `record-${made}`,
    more: false,
    oneActor: true,
    ...over,
  };
}

const page = (rows: InboxRow[], next: { at: string; id: string } | null = null) =>
  calmPage({ rows, roster: TEAM, next });
const line = (row: InboxRow) => page([row]).rows[0]!;
/** How one alert reads alone: its title and its detail. */
const says = (...args: Parameters<typeof stored>) => {
  const { title, detail } = line(stored(...args));
  return [title, detail];
};
/** How it reads among that person's others: the line, what follows it, its own name and detail. */
const among = (...args: Parameters<typeof stored>) => {
  const told = line(stored(...args)).among;
  return told && [told.line, told.note ?? null, told.name, told.detail];
};
/** What the list draws of them: a line's title and detail, and under a line of several what it opens to. */
const list = (...rows: InboxRow[]) =>
  alertEntries(page(rows).rows).map((entry) =>
    entry.kind === "one"
      ? [entry.line.title, entry.line.detail]
      : [entry.title, entry.detail, entry.lines.map(({ title, detail }) => [title, detail])],
  );

describe("the Owner's alerts, as his list says them (owner 23 Dec 2026)", () => {
  it("a project added: who, what, for whom, and what to do; several ask for their amounts once", () => {
    const added = [
      "project_created",
      "Asha Rao added the project Launch film for Blue Kite",
      "Set the amount and billing category.",
      { by: "Asha Rao" },
    ] as const;
    expect(says(...added)).toEqual([
      "Asha added Launch film",
      "Blue Kite · Set the amount and billing category",
    ]);
    expect(among(...added)).toEqual([
      "Asha added {n} projects",
      "Set the amounts and billing categories",
      "Launch film",
      "Blue Kite",
    ]);
  });

  it("never guesses where a project's name ends", () => {
    const title = "Asha Rao added the project Reels for Diwali for Blue Kite";
    const todo = "Set the amount and billing category.";
    expect(says("project_created", title, todo, { by: "Asha Rao" })).toEqual([
      "Asha added Reels for Diwali for Blue Kite",
      "Set the amount and billing category",
    ]);
  });

  it("an Admin's approval: the hourglass says it waits, so the line doesn't", () => {
    const approved = [
      "task_admin_approved",
      "Approved by Asha Rao: Menu photos",
      "Waiting for your final approval.",
      { by: "Asha Rao", waiting: true },
    ] as const;
    expect(says(...approved)).toEqual(["Asha approved Menu photos", null]);
    expect(among(...approved)).toEqual(["Asha approved {n} tasks", null, "Menu photos", null]);
    expect(line(stored(...approved)).waiting).toBe(true);
  });

  it("a request that waits: the day, not why; once it is decided why is read here, as no page lists it", () => {
    const leave = [
      "leave_requested",
      "Meera Pillai requested leave",
      "28 Dec · A family wedding · in Pune",
    ] as const;
    const waits = { by: "Meera Pillai", waiting: true };
    expect(says(...leave, waits)).toEqual(["Meera requested leave", "28 Dec"]);
    expect(among(...leave, waits)).toEqual([
      "Meera sent {n} leave requests",
      null,
      "28 Dec",
      "Requested leave",
    ]);
    const decided = { by: "Meera Pillai" };
    expect(says(...leave, decided)).toEqual(["Meera requested leave", leave[2]]);
    expect(among(...leave, decided)).toEqual([
      "Meera sent {n} leave requests",
      null,
      "28 Dec",
      "Requested leave · A family wedding · in Pune",
    ]);
    const split = [
      "leave_requested",
      "Meera Pillai requested a full day: ½ comp + ½ leave",
      "28 Dec · comp in the morning · A family wedding",
    ] as const;
    expect(says(...split, waits)).toEqual([
      "Meera requested a full day: ½ comp + ½ leave",
      "28 Dec · comp in the morning",
    ]);
    expect(says(...split, decided)[1]).toBe(split[2]);
  });

  it("asked for, asked to cancel, asked to change: three lines, and each kind of leave named", () => {
    const meera = { by: "Meera Pillai", waiting: true };
    const asks = (what: string, body: string) =>
      stored("leave_requested", `Meera Pillai ${what}`, body, meera);
    expect(
      list(
        asks("requested leave", "28 Dec · A wedding"),
        asks("asked to cancel their leave", "11 Jan to 12 Jan"),
        asks("requested comp leave", "5 Jan"),
        asks("asked to change their a half day", "2 Feb · Only one morning"),
        asks("requested a full day: ½ comp + ½ leave", "8 Jan · comp in the morning"),
        asks("asked to cancel their a half day", "3 Feb"),
      ),
    ).toEqual([
      [
        "Meera sent 3 leave requests",
        "28 Dec, comp leave 5 Jan, ½ comp + ½ leave 8 Jan",
        [
          ["28 Dec", "Requested leave"],
          ["5 Jan", "Requested comp leave"],
          ["8 Jan · comp in the morning", "Requested a full day: ½ comp + ½ leave"],
        ],
      ],
      [
        "Meera asked to cancel 2 leaves",
        "11 Jan to 12 Jan, 3 Feb",
        [
          ["11 Jan to 12 Jan", "Asked to cancel their leave"],
          ["3 Feb", "Asked to cancel their half day"],
        ],
      ],
      ["Meera asked to change their half day", "2 Feb"],
    ]);
  });

  it("a note: what they worked on; a claim: what for and which day; leaving early: why too", () => {
    expect(
      says("extra_work_submitted", "Kiran Das added an overtime note", "19 Dec · Late edit"),
    ).toEqual(["Kiran added an overtime note", "19 Dec · Late edit"]);
    expect(
      among("extra_work_submitted", "Kiran Das worked on a day off", "20 Dec · A shoot", {
        by: "Kiran Das",
      }),
    ).toEqual([
      "Kiran added {n} extra work notes",
      null,
      "20 Dec",
      "Worked on a day off · A shoot",
    ]);
    expect(
      says("expense_submitted", "Meera Pillai added an expense claim", "Travel · 17 Dec"),
    ).toEqual(["Meera added an expense claim", "Travel · 17 Dec"]);
    expect(
      says(
        "expense_submitted",
        "Meera Pillai added an expense claim",
        "Travel · Auto with Kiran Das · 17 Dec",
      ),
    ).toEqual(["Meera added an expense claim", "Travel · Auto with Kiran Das · 17 Dec"]);
    expect(
      says(
        "early_leave_requested",
        "Kiran Das asks to leave early",
        "Not well · asked at 15:20, day ends 4 pm",
      ),
    ).toEqual(["Kiran asks to leave early", "Not well · asked at 3:20 pm, day ends 4 pm"]);
  });

  it("names on a list, each short", () => {
    expect(
      says(
        "absent_proposed",
        "2 people proposed absent",
        "Kiran Das (22 Dec), Ravi Kumar (22 Dec)",
      ),
    ).toEqual(["2 people proposed absent", "Kiran (22 Dec), Ravi K (22 Dec)"]);
    expect(
      says(
        "escalation_not_noted",
        "Not noted yet: Gallery retouch",
        "Kiran Das, Meera Pillai have not tapped Task Noted since 22 Dec, 10:30 am.",
      ),
    ).toEqual(["Not noted yet: Gallery retouch", "Kiran, Meera · since 22 Dec, 10:30 am"]);
    expect(
      says(
        "escalation_not_noted",
        "Not noted yet: Gallery retouch",
        "Kiran Das has not tapped Task Noted since 22 Dec, 10 am.",
      ),
    ).toEqual(["Not noted yet: Gallery retouch", "Kiran · since 22 Dec, 10 am"]);
  });

  it("what else waits, on one line, and a report without its numbers", () => {
    expect(
      says(
        "approval_reminder",
        "4 tasks waiting for your approval · oldest today",
        "3 leave requests waiting\n5 attendance days waiting",
      ),
    ).toEqual([
      "4 tasks waiting for your approval · oldest today",
      "3 leave requests · 5 attendance days",
    ]);
    expect(
      says(
        "approval_reminder",
        "Menu photos is waiting for your approval",
        "Urgent · waiting since 22 Dec, 10 am",
      ),
    ).toEqual(["Menu photos is waiting for your approval", "Urgent · since 22 Dec, 10 am"]);
    expect(says("eod_report_ready", "Yesterday's report is ready", "9 present, 1 task")).toEqual([
      "Yesterday's report is ready",
      null,
    ]);
  });

  it("one person who did one thing to several records", () => {
    const told: [string, string, string | null, string, string][] = [
      [
        "client_created",
        "Asha Rao added the client Blue Kite",
        null,
        "added {n} clients",
        "Blue Kite",
      ],
      [
        "item_cancelled",
        "Asha Rao cancelled Teaser",
        "Launch film · Blue Kite. Reason: Not needed",
        "cancelled {n} deliverables",
        "Teaser",
      ],
      [
        "project_completed",
        "Asha Rao completed Launch film",
        "Blue Kite",
        "completed {n} projects",
        "Launch film",
      ],
    ];
    for (const [kind, title, body, words, name] of told) {
      expect(says(kind, title, body, { by: "Asha Rao" })).toEqual([
        title.replace("Asha Rao", "Asha"),
        body,
      ]);
      expect(among(kind, title, body, { by: "Asha Rao" })).toEqual([
        `Asha ${words}`,
        null,
        name,
        body,
      ]);
    }
  });

  it("new deliverables to price: how many there are, however many alerts tell of them", () => {
    const unpriced = [
      "deliverable_not_priced",
      "Launch film: a deliverable isn't priced",
      '"Teaser" was added to December. Set its price in Billing.',
      { by: "Asha Rao" },
    ] as const;
    expect(says(...unpriced)).toEqual([unpriced[1], unpriced[2]]);
    expect(among(...unpriced)).toEqual([
      "Asha added {n} deliverables",
      "Set their prices",
      "Teaser",
      "Launch film · December",
    ]);
    const added = (runSize: number, project: string, runKinds = ["deliverable_not_priced"]) =>
      stored(
        "deliverable_not_priced",
        `${project}: a deliverable isn't priced`,
        '"Cut" was added to December. Set its price in Billing.',
        { by: "Asha Rao", runSize, runKinds },
      );
    // Live's rows say 5 and 3.
    expect(list(added(5, "Launch film"), added(3, "Reels")).map((entry) => entry[0])).toEqual([
      "Asha added 8 deliverables",
    ]);
    // The new project itself is among them: how many are deliverables isn't known, so it stands alone.
    const mixed = added(4, "Launch film", ["deliverable_not_priced", "project_created"]);
    expect(line(mixed)).toMatchObject({ among: null, count: 4 });
    // Two Admins', one after the other, in one entry: eight is nobody's own number.
    const twoPeople = { ...added(8, "Launch film"), oneActor: false };
    expect(line(twoPeople)).toMatchObject({ among: null, count: 8 });
  });
});

describe("an Admin's alerts, as their list says them", () => {
  it("a comment keeps its writer and its words, as typed", () => {
    const text = "Asha Rao said the light is good till 12.";
    expect(
      says("task_comment", "Comment on Menu photos", `Kiran Das: ${text}`, { by: "Kiran Das" }),
    ).toEqual(["Comment on Menu photos", `Kiran: ${text}`]);
    expect(
      among("task_comment", "Comment on Menu photos", `Kiran Das: ${text}`, { by: "Kiran Das" }),
    ).toEqual(["Kiran commented on {n} tasks", null, "Menu photos", text]);
    const run = { by: "Kiran Das", runSize: 3 };
    expect(says("task_comment", "Comment on Menu photos", `Kiran Das: ${text}`, run)[0]).toBe(
      "3 comments on Menu photos",
    );
    expect(among("task_comment", "Comment on Menu photos", `Kiran Das: ${text}`, run)?.[2]).toBe(
      "3 comments on Menu photos",
    );
  });

  it("a comment written for somebody else never stands among the writer's own", () => {
    const asha = { by: "Asha Rao" };
    const said = (task: string, words: string) =>
      stored("task_comment", `Comment on ${task}`, words, asha);
    expect(
      list(
        said("Menu photos", "Kiran Das (via Asha Rao): Reached"),
        said("Plan review", "Asha Rao: Looks right"),
        said("Teaser", "Asha Rao: One more cut"),
      ),
    ).toEqual([
      ["Comment on Menu photos", "Kiran (via Asha): Reached"],
      [
        "Asha commented on 2 tasks",
        "Plan review, Teaser",
        [
          ["Plan review", "Looks right"],
          ["Teaser", "One more cut"],
        ],
      ],
    ]);
  });

  it("one task told of twice is one task", () => {
    const kiran = (kind: string, title: string, body: string, record: string) =>
      stored(kind, title, body, { by: "Kiran Das", record });
    const done = (task: string, tag = "") =>
      kiran("task_submitted", `Done: ${task}`, `Kiran Das marked it Done${tag}`, task);
    // Sent back and handed in again: no "2 tasks".
    expect(list(done("Menu photos", " · v2"), done("Menu photos"))).toEqual([
      ["Done: Menu photos", "Kiran · v2"],
      ["Done: Menu photos", "Kiran"],
    ]);
    const about = (task: string, words: string) =>
      kiran("task_comment", `Comment on ${task}`, `Kiran Das: ${words}`, task);
    expect(list(about("Reel", "Three"), about("Edit", "Two"), about("Reel", "One"))).toEqual([
      [
        "Kiran commented on 2 tasks",
        "Reel, Edit",
        [
          ["Reel", "Three"],
          ["Edit", "Two"],
          ["Reel", "One"],
        ],
      ],
    ]);
  });

  it("work that came in late says so in the line of several too", () => {
    const done = (task: string, tag: string) =>
      stored("task_submitted", `Done: ${task}`, `Kiran Das marked it Done${tag}`, {
        by: "Kiran Das",
      });
    expect(
      list(done("Menu photos", " (late) · v2 · 12 files"), done("Plan review", " · 3 files")),
    ).toEqual([
      [
        "Kiran finished 2 tasks",
        "Menu photos (late), Plan review",
        [
          ["Menu photos", "late · v2 · 12 files"],
          ["Plan review", "3 files"],
        ],
      ],
    ]);
  });

  it("tasks the Owner approved are completed, not done by the Owner", () => {
    const approved = (task: string) =>
      stored("task_completed", `Completed: ${task}`, "Approved by the Owner.", {
        by: "Owner Person",
      });
    expect(list(approved("Showroom stills"))).toEqual([
      ["Completed: Showroom stills", "Approved by the Owner."],
    ]);
    expect(list(approved("Showroom stills"), approved("Menu photos"))).toEqual([
      [
        "2 tasks completed",
        "Approved by the Owner · Showroom stills, Menu photos",
        [
          ["Showroom stills", "Approved by the Owner."],
          ["Menu photos", "Approved by the Owner."],
        ],
      ],
    ]);
    // Without a check the person who did it completed it.
    const by = (task: string, tag = "") =>
      stored("task_completed", `Completed: ${task}`, `Kiran Das marked it done${tag}`, {
        by: "Kiran Das",
      });
    expect(list(by("Headshots", " (late) · v3"), by("Stills"))[0]?.slice(0, 2)).toEqual([
      "Kiran completed 2 tasks",
      "Headshots (late), Stills",
    ]);
  });

  it("lines MaxOff wrote under each other are kept apart; a comment stays as typed", () => {
    const due = "Edit A (due 24 Dec, 6 pm)\nEdit B (due 25 Dec, 11 am)";
    expect(says("reminder_before_due", "While you were away: 2 tasks are due soon", due)[1]).toBe(
      "Edit A (due 24 Dec, 6 pm) · Edit B (due 25 Dec, 11 am)",
    );
    expect(
      says("task_changes_requested", "Changes requested: Reel", "Too dark\nRedo: v1 - cut.mp4")[1],
    ).toBe("Too dark · Redo: v1 - cut.mp4");
    expect(says("task_comment", "Comment on Reel", "Kiran Das: One\nTwo")[1]).toBe(
      "Kiran: One\nTwo",
    );
  });

  it("a task done, given, changed", () => {
    expect(
      says("task_submitted", "Done: Menu photos", "Kiran Das marked it Done", { by: "Kiran Das" }),
    ).toEqual(["Done: Menu photos", "Kiran"]);
    const late = "Kiran Das marked it Done (late) · v2 · 3 files";
    expect(says("task_submitted", "Done: Menu photos", late, { by: "Kiran Das" })).toEqual([
      "Done: Menu photos",
      "Kiran (late) · v2 · 3 files",
    ]);
    expect(among("task_submitted", "Done: Menu photos", late, { by: "Kiran Das" })).toEqual([
      "Kiran finished {n} tasks",
      null,
      "Menu photos",
      "late · v2 · 3 files",
    ]);
    expect(
      says(
        "task_assigned",
        "New task: Plan review",
        "Assigned by Owner Person · due 24 Dec, 15:00",
        { by: "Owner Person" },
      ),
    ).toEqual(["New task: Plan review", "Owner · due 24 Dec, 3 pm"]);
    expect(
      among(
        "task_assigned",
        "New task: Plan review",
        "Assigned by Owner Person · due 24 Dec, 3 pm",
        {
          by: "Owner Person",
        },
      ),
    ).toEqual(["{n} new tasks from Owner", null, "Plan review", "due 24 Dec, 3 pm"]);
    expect(
      among("task_changes_requested", "Changes requested: Plan review", "Shorter, please", {
        by: "Owner Person",
      }),
    ).toEqual(["Owner asked for changes on {n} tasks", null, "Plan review", "Shorter, please"]);
    expect(
      among("task_held", "Owner Person put Plan review on hold", "The client is away", {
        by: "Owner Person",
      }),
    ).toEqual(["Owner put {n} tasks on hold", null, "Plan review", "The client is away"]);
  });

  it("a task handed on says why, and is nobody's work of that day", () => {
    const skipped = "Waiting for your final approval (the Admin step was skipped).";
    const given = "Waiting for your review (the Owner made you its approver).";
    expect(says("task_submitted", "Done: Menu photos", skipped, { by: "Owner Person" })).toEqual([
      "Done: Menu photos",
      "The Admin step was skipped",
    ]);
    expect(says("task_submitted", "Done: Menu photos", given, { by: "Owner Person" })[1]).toBe(
      "The Owner made you its approver",
    );
    expect(among("task_submitted", "Done: Menu photos", given, { by: "Owner Person" })).toBeNull();
  });

  it("a freelancer's alert ends with whom it is for, short; a task's own name is left alone", () => {
    const words = "Assigned by Owner Person · due 24 Dec, 3 pm";
    expect(says("task_assigned", "New task: Edit · for Kiran Das", words)[0]).toBe(
      "New task: Edit · for Kiran",
    );
    expect(says("task_assigned", "New task: Portrait of Kiran Das", words)[0]).toBe(
      "New task: Portrait of Kiran Das",
    );
    expect(says("task_assigned", "New task: Edit · for Kiran Das's wedding", words)[0]).toBe(
      "New task: Edit · for Kiran Das's wedding",
    );
  });

  it("deliverables without a date: whose, with their own number only when there are several", () => {
    expect(
      says(
        "deliverables_need_dates",
        "2 deliverables need a date",
        "Blue Kite 2. Set them on Today.",
      ),
    ).toEqual(["2 deliverables need a date", "Blue Kite · Set them on Today"]);
    expect(
      says(
        "deliverables_need_dates",
        "3 deliverables need a date",
        "Blue Kite 2 · Studio 54 1. Set them on Today.",
      )[1],
    ).toBe("Blue Kite 2 · Studio 54 1 · Set them on Today");
    expect(
      says("reminder_event", "Tomorrow: Night shoot", "Starts 23 Dec, 18:00 · Beach Road."),
    ).toEqual(["Tomorrow: Night shoot", "23 Dec, 6 pm · Beach Road"]);
  });

  it("the Owner's answers: one line for the same answer, which the line says", () => {
    const owner = { by: "Owner Person" };
    const day = (title: string, why: string | null = null) =>
      stored("attendance_decided", title, why, owner);
    expect(list(day("22 Dec: approved as Present"))).toEqual([
      ["22 Dec: approved as Present", null],
    ]);
    expect(
      list(
        day("22 Dec: approved as Present"),
        day("21 Dec: approved as Absent"),
        day("20 Dec: approved as Present"),
        day("19 Dec: corrected to Half day (first half off)", "Left at 1"),
        day("18 Dec: corrected to Half day (first half off)"),
        day("17 Dec: corrected to Absent"),
      ),
    ).toEqual([
      [
        "Owner approved 2 of your days as Present",
        "22 Dec, 20 Dec",
        [
          ["22 Dec", null],
          ["20 Dec", null],
        ],
      ],
      ["21 Dec: approved as Absent", null],
      [
        "Owner corrected 2 of your days to Half day (first half off)",
        "19 Dec, 18 Dec",
        [
          ["19 Dec", "Left at 1"],
          ["18 Dec", null],
        ],
      ],
      ["17 Dec: corrected to Absent", null],
    ]);
    expect(among("leave_decided", "Half day approved", "31 Dec", owner)).toEqual([
      "Owner approved {n} of your leave requests",
      null,
      "31 Dec",
      "Half day approved",
    ]);
    expect(among("leave_decided", "Leave rejected", "8 Jan · A busy week", owner)).toEqual([
      "Owner rejected {n} of your leave requests",
      null,
      "8 Jan",
      "Leave rejected · A busy week",
    ]);
    for (const other of ["Cancellation not approved", "Leave change approved"]) {
      expect(among("leave_decided", other, "8 Jan", owner), other).toBeNull();
    }
    expect(
      among("expense_decided", "Expense claim paid", "15 Dec · paid on 22 Dec", owner),
    ).toEqual(["Owner paid {n} of your expense claims", null, "15 Dec", "paid on 22 Dec"]);
    // Since 25 Dec 2026 it says what the claim was for.
    const claim = "Travel · Auto to the shoot · 24 Dec";
    expect(says("expense_decided", "Expense claim approved", claim, owner)).toEqual([
      "Expense claim approved",
      claim,
    ]);
    for (const [answer, why] of [
      ["approved", null],
      ["paid", "paid on 1 Jan"],
      ["rejected", "No receipt · ask on 28 Dec"],
    ] as const) {
      expect(
        among(
          "expense_decided",
          `Expense claim ${answer}`,
          why ? `${claim} · ${why}` : claim,
          owner,
        ),
        answer,
      ).toEqual([`Owner ${answer} {n} of your expense claims`, null, claim, why]);
    }
  });

  it("an answer to an extra work note stands alone, with every word of it: no page shows them", () => {
    const owner = { by: "Owner Person" };
    const granted = ["Comp leave granted: 1 day · use by 31 Dec", "20 Dec, day off · Thank you"];
    const reviewed = ["Your extra work note was reviewed", "19 Dec, overtime · Not this time"];
    expect(
      list(
        stored("extra_work_decided", granted[0]!, granted[1], owner),
        stored("extra_work_decided", reviewed[0]!, reviewed[1], owner),
      ),
    ).toEqual([granted, reviewed]);
  });

  it("a suggested task keeps who suggested it, and for whom, in the words that were sent", () => {
    const idea = "Suggested task: Clean the lenses";
    const forClient = "Ravi Kumar suggested it for Coral Lane Café.";
    expect(says("task_request_created", idea, "Asha Rao suggested it.")).toEqual([
      idea,
      "Asha suggested it.",
    ]);
    expect(says("task_request_created", idea, forClient)).toEqual([
      idea,
      "Ravi K suggested it for Coral Lane Café.",
    ]);
    expect(
      line(stored("task_request_created", idea, forClient, { by: "Ravi Kumar" })).among,
    ).toMatchObject({
      line: "Ravi K suggested {n} tasks",
      name: "Clean the lenses",
      detail: "for Coral Lane Café",
    });
  });

  it("the names MaxOff wrote elsewhere are short too", () => {
    const told: [string, string, string | null, string, string | null][] = [
      [
        "escalation_cycle_undecided",
        "Asha Rao has not decided December · Launch film",
        "Launch film (Blue Kite)",
        "Asha has not decided December · Launch film",
        "Launch film (Blue Kite)",
      ],
      [
        "escalation_delivery_missed",
        "Past delivery: Launch film · Asha Rao",
        "Blue Kite. Due 3 Dec, not completed. Asha Rao runs it.",
        "Past delivery: Launch film · Asha",
        "Blue Kite. Due 3 Dec, not completed. Asha runs it.",
      ],
      [
        "item_rejected",
        "Sent back: Teaser",
        "Launch film · Blue Kite. Owner Person: Too dark",
        "Sent back: Teaser",
        "Launch film · Blue Kite. Owner: Too dark",
      ],
      [
        "client_admin_assigned",
        "You now run Blue Kite",
        "Handed to you by Owner Person.",
        "You now run Blue Kite",
        "Handed to you by Owner",
      ],
      [
        "client_admin_assigned",
        "You now run 2 clients",
        "Blue Kite, Studio 54 · handed to you by Owner Person.",
        "You now run 2 clients",
        "Blue Kite, Studio 54 · handed to you by Owner.",
      ],
      [
        "tasks_handed_over",
        "3 tasks were handed to you",
        "Reel, Poster, Teaser · by Owner Person.",
        "3 tasks were handed to you",
        "Reel, Poster, Teaser · by Owner.",
      ],
      [
        "tasks_handed_over",
        "Asha Rao now leads 2 tasks you're on",
        "Reel, Poster · by Owner Person.",
        "Asha now leads 2 tasks you're on",
        "Reel, Poster · by Owner.",
      ],
      [
        "deliverables_undated_owner",
        "Asha Rao: 3 deliverables with no date for 2 working days",
        "Oldest: Teaser (Blue Kite), since 3 Dec.",
        "Asha: 3 deliverables with no date for 2 working days",
        "Oldest: Teaser (Blue Kite), since 3 Dec.",
      ],
    ];
    for (const [kind, title, body, ...expected] of told) {
      expect(says(kind, title, body), kind).toEqual(expected);
    }
  });
});

describe("names, and words that don't fit", () => {
  it("a project or a client with a colleague's name in it keeps its own", () => {
    expect(
      says(
        "item_rejected",
        "Sent back: Teaser",
        "Launch · St. Ravi Kumar Studio. Owner Person: Too dark",
      ),
    ).toEqual(["Sent back: Teaser", "Launch · St. Ravi Kumar Studio. Owner: Too dark"]);
    expect(
      says(
        "escalation_delivery_missed",
        "Past delivery: Kids · Meera Pillai · Asha Rao",
        "St. Meera Pillai School. Due 3 Dec, not completed. Asha Rao runs it.",
      ),
    ).toEqual([
      "Past delivery: Kids · Meera Pillai · Asha",
      "St. Meera Pillai School. Due 3 Dec, not completed. Asha runs it.",
    ]);
  });

  it("two people with one first name keep their initial, and a longer name isn't cut", () => {
    expect(says("leave_requested", "Ravi Kumar requested leave", "28 Dec")[0]).toBe(
      "Ravi K requested leave",
    );
    expect(
      calmPage({
        rows: [stored("leave_requested", "Ravi Kumaran requested leave", "28 Dec")],
        roster: TEAM,
        next: null,
      }).rows[0]?.title,
    ).toBe("Ravi Kumaran requested leave");
  });

  it("someone who has left is still named by the alert they caused", () => {
    expect(
      says("leave_requested", "Tara Bose requested leave", "28 Dec", { by: "Tara Bose" }),
    ).toEqual(["Tara requested leave", "28 Dec"]);
  });

  it("an unknown kind, or an old alert's other words, stay as they were stored", () => {
    expect(says("a_new_kind", "Asha Rao did something", "Asha Rao: why at 18:00")).toEqual([
      "Asha Rao did something",
      "Asha Rao: why at 6 pm",
    ]);
    expect(says("project_created", "A project was added", "Set the amount.")).toEqual([
      "A project was added",
      "Set the amount.",
    ]);
    expect(among("project_created", "A project was added", null, { by: "Asha Rao" })).toBeNull();
  });

  it("carries what the row needs: when, whether it opens, how many, unread, who", () => {
    const row = stored("task_changed", "Task changed: Edit", "Changed: Deadline", {
      by: "Asha Rao",
      runSize: 2,
      runKinds: ["task_changed", "task_comment"],
      runUnread: [],
      link: null,
    });
    expect(line(row)).toMatchObject({
      id: row.id,
      createdAt: row.createdAt,
      opens: false,
      unread: false,
      runSize: 2,
      count: 2,
      actor: { name: "Asha Rao" },
      kin: "2026-12-23|id of Asha Rao|task_changed",
      more: false,
    });
    expect(line(stored("absent_proposed", "1 person proposed absent")).kin).toBeNull();
    const next = { at: "2026-12-23T04:00:00Z", id: "older" };
    expect(page([row], next).next).toEqual(next);
  });
});
