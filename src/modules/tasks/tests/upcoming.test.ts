import { describe, expect, it } from "vitest";

import { addISTDays, istInstant } from "@/core/time";

import type { EventTask } from "../domain/dashboards";
import { type MyGroup, type MyTaskItem, rowMeta, type TaskListRow } from "../domain/lists";
import type { TaskState } from "../domain/types";
import {
  dueBesideEvent,
  eventDayTime,
  eventOf,
  eventWhen,
  upcomingBesides,
  upcomingEvents,
  upcomingEventsUntil,
  upcomingFromRows,
  upcomingIds,
  upcomingLine,
  upcomingPeople,
  upcomingWhen,
  withoutUpcoming,
} from "../domain/upcoming";

const TODAY = "2026-11-16";

function row(id: string, state: TaskState = "todo", title = id): TaskListRow {
  return {
    id,
    title,
    state,
    adminStep: "required",
    priority: "medium",
    dueAt: istInstant(TODAY, "18:00"),
    clientId: null,
    taskTypeId: "shoot",
    primaryOwnerId: "p",
    approvingAdminId: null,
    createdBy: "a",
    submittedAt: null,
    createdAt: istInstant(TODAY, "09:00"),
    assignees: [],
  };
}

function event(id: string, over: Partial<EventTask> = {}): EventTask {
  return {
    id,
    title: id,
    state: "todo",
    eventDate: TODAY,
    eventStartAt: istInstant(TODAY, "14:00"),
    eventEndAt: istInstant(TODAY, "16:00"),
    location: "Studio",
    clientId: null,
    taskTypeId: "shoot",
    primaryOwnerId: "p",
    assigneeIds: ["p"],
    ...over,
  };
}

describe("upcomingEvents", () => {
  it("keeps the open event tasks from today to six days ahead, soonest first", () => {
    const events = [
      event("later", { eventDate: "2026-11-22" }),
      event("too-late", { eventDate: "2026-11-23" }),
      event("past", { eventDate: "2026-11-15" }),
      event("afternoon"),
      event("morning", {
        eventStartAt: istInstant(TODAY, "11:00"),
        eventEndAt: istInstant(TODAY, "13:00"),
      }),
      event("all-day", { eventStartAt: null, eventEndAt: null }),
      event("done"),
      event("not-in-list"),
    ];
    const rows = ["later", "too-late", "past", "afternoon", "morning", "all-day"].map((id) =>
      row(id),
    );
    rows.push(row("done", "completed"));
    expect(upcomingEvents(events, rows, TODAY).map((item) => item.row.id)).toEqual([
      "all-day",
      "morning",
      "afternoon",
      "later",
    ]);
    expect(upcomingEventsUntil(TODAY)).toBe("2026-11-22");
  });

  it("keeps a held task (its row says On hold) and gives the ids the other lists leave out", () => {
    const held = { ...row("held"), heldAt: istInstant(TODAY, "08:00") };
    const upcoming = upcomingEvents([event("held")], [held], TODAY);
    expect(upcoming).toHaveLength(1);
    expect(upcomingIds(upcoming)).toEqual(new Set(["held"]));
  });
});

describe("eventWhen: an event's day and time, without its place", () => {
  it("is what the task page says beside the place", () => {
    expect(eventWhen(event("e"), TODAY)).toBe("Today · 2 – 4 pm");
    expect(eventWhen(event("e", { eventDate: "2026-11-15", eventStartAt: null }), TODAY)).toBe(
      "Sun 15 Nov · All day",
    );
  });
});

describe("upcomingWhen (S2: the day, the time and the place)", () => {
  it("says Today, Tomorrow or the date, the time and the place; an empty place is left out", () => {
    expect(upcomingWhen(event("e"), TODAY)).toBe("Today · 2 – 4 pm · Studio");
    expect(
      upcomingWhen(event("e", { eventStartAt: null, eventEndAt: null, location: "  " }), TODAY),
    ).toBe("Today · All day");
    expect(upcomingWhen(event("e", { eventEndAt: null, location: null }), TODAY)).toBe(
      "Today · 2 – 3 pm",
    );
    expect(
      upcomingWhen(
        event("e", { eventDate: "2026-11-17", eventStartAt: null, eventEndAt: null }),
        TODAY,
      ),
    ).toBe("Tomorrow · All day · Studio");
    expect(
      upcomingWhen(
        event("e", {
          eventDate: "2026-11-21",
          eventStartAt: null,
          eventEndAt: null,
          location: null,
        }),
        TODAY,
      ),
    ).toBe("Sat 21 Nov · All day");
  });
});

describe("upcomingPeople", () => {
  const nameOf = (id: string) => ({ p: "Asha", k: "Kiran", v: "you" })[id] ?? id;
  it("names the primary owner first, two names, then +N", () => {
    expect(upcomingPeople(event("e", { assigneeIds: ["k", "p"] }), nameOf)).toBe("Asha, Kiran");
    expect(upcomingPeople(event("e", { assigneeIds: ["k", "v", "p", "x"] }), nameOf)).toBe(
      "Asha, Kiran +2",
    );
    expect(upcomingPeople(event("e", { assigneeIds: [] }), nameOf)).toBeNull();
  });
});

describe("rowMeta with an event's lead (v6.5 Q6: My Day)", () => {
  it("says the event's day, time and place in place of the deadline", () => {
    const context = {
      viewerId: "p",
      nameOf: (id: string) => id,
      engagementOf: () => undefined,
      clientName: () => "Coastal Cafe",
    };
    const shoot = { ...row("e"), clientId: "c" };
    expect(rowMeta(shoot, context, upcomingWhen(event("e"), TODAY))).toBe(
      "Today · 2 – 4 pm · Studio · Coastal Cafe",
    );
    expect(rowMeta(shoot, context)).toMatch(/^Due .* · Coastal Cafe$/);
  });
});

/** A list row carrying its event, as the list read gives it (v6.5 S2). */
function shootRow(
  id: string,
  over: Partial<NonNullable<TaskListRow["event"]>> = {},
  state: TaskState = "todo",
): TaskListRow {
  return {
    ...row(id, state),
    assignees: [
      {
        memberId: "p",
        isPrimary: true,
        assignedAt: istInstant(TODAY, "09:00"),
        acknowledgedAt: null,
        removedAt: null,
      },
      {
        memberId: "gone",
        isPrimary: false,
        assignedAt: istInstant(TODAY, "09:00"),
        acknowledgedAt: null,
        removedAt: istInstant(TODAY, "10:00"),
      },
    ],
    event: {
      date: TODAY,
      startAt: istInstant(TODAY, "14:00"),
      endAt: istInstant(TODAY, "16:00"),
      location: "Riverside Cafe",
      ...over,
    },
  };
}

/** The usual shoot: its deadline is its end. */
const endsOnTime = (
  id: string,
  over?: Partial<NonNullable<TaskListRow["event"]>>,
): TaskListRow => ({
  ...shootRow(id, over),
  dueAt: istInstant(TODAY, "16:00"),
});

describe("eventOf and eventDayTime (S2: every role's rows)", () => {
  it("reads a row's event with its active people; a task with no event has none", () => {
    expect(eventOf(shootRow("s"))).toMatchObject({
      id: "s",
      eventDate: TODAY,
      location: "Riverside Cafe",
      assigneeIds: ["p"],
    });
    expect(eventOf(row("plain"))).toBeNull();
    expect(eventOf({ ...row("plain"), event: null })).toBeNull();
  });

  it("leads with the day, time and place for an event, nothing for any other task", () => {
    const lead = (shoot: TaskListRow) => eventDayTime(shoot, TODAY, { place: true });
    expect(lead(endsOnTime("s"))).toBe("Today · 2 – 4 pm · Riverside Cafe");
    expect(lead(endsOnTime("s", { location: null }))).toBe("Today · 2 – 4 pm");
    expect(lead(row("plain"))).toBeUndefined();
  });

  it("leaves the place out on an Admin's Today (owner 22 Dec 2026: name, when, who)", () => {
    expect(eventDayTime(endsOnTime("s"), TODAY)).toBe("Today · 2 – 4 pm");
    expect(eventDayTime(shootRow("s", { startAt: null, endAt: null }), TODAY)).toBe(
      "Today · All day",
    );
    expect(eventDayTime(row("plain"), TODAY)).toBeUndefined();
  });

  it("says a deadline that is not the event's end beside its time (Today, My Day, Tasks)", () => {
    const due = (dueAt: string, over: Partial<NonNullable<TaskListRow["event"]>> = {}) => ({
      ...shootRow("s", over),
      dueAt,
    });
    const said = (dueAt: string, over?: Partial<NonNullable<TaskListRow["event"]>>) =>
      dueBesideEvent(due(dueAt, over), TODAY);
    // The deadline is the shoot's end (2 – 4 pm): its time says it.
    expect(said(istInstant(TODAY, "16:00"))).toBeNull();
    // A start with no end is an hour long.
    expect(said(istInstant(TODAY, "15:00"), { endAt: null })).toBeNull();
    // Set by hand, or a meeting from before a deadline followed its event.
    expect(said(istInstant(TODAY, "18:00"))).toBe("due 6 pm");
    const monday = { date: "2026-11-09" };
    expect(said(istInstant("2026-11-09", "18:00"), monday)).toBe("due 6 pm");
    expect(said(istInstant(TODAY, "18:00"), monday)).toBe("due today, 6 pm");
    expect(said(istInstant(addISTDays(TODAY, 1), "18:00"))).toBe("due tomorrow, 6 pm");
    expect(said(istInstant("2026-11-19", "18:00"))).toBe("due Thu 19 Nov, 6 pm");
    // An all-day event says its day; only another day's deadline is news.
    const allDay = { startAt: null, endAt: null };
    expect(said(istInstant(TODAY, "18:00"), allDay)).toBeNull();
    expect(said(istInstant("2026-11-19", "18:00"), allDay)).toBe("due Thu 19 Nov, 6 pm");
    expect(
      dueBesideEvent({ ...row("plain"), dueAt: istInstant(TODAY, "18:00") }, TODAY),
    ).toBeNull();

    // My Day's and Tasks' rows have the place last, an Admin's Today leaves it out.
    const late = due(istInstant(TODAY, "18:00"));
    expect(eventDayTime(late, TODAY, { place: true })).toBe(
      "Today · 2 – 4 pm · due 6 pm · Riverside Cafe",
    );
    expect(eventDayTime(late, TODAY)).toBe("Today · 2 – 4 pm · due 6 pm");
  });
});

describe("upcomingFromRows and upcomingLine (S2: the section's rows)", () => {
  it("lists the open event rows from today to six days ahead, soonest first", () => {
    const rows = [
      shootRow("later", { date: "2026-11-20" }),
      shootRow("past", { date: "2026-11-15" }),
      shootRow("too-late", { date: "2026-11-23" }),
      shootRow("today"),
      shootRow("done", {}, "completed"),
      row("plain"),
    ];
    expect(upcomingFromRows(rows, TODAY).map((item) => item.row.id)).toEqual(["today", "later"]);
  });

  it("says the day, time, place and people on one line, and a deadline that is not the end", () => {
    const line = (shoot: TaskListRow) => {
      const [item] = upcomingFromRows([shoot], TODAY);
      return item && upcomingLine(item, TODAY, (id) => (id === "p" ? "Ravi Kumar" : id));
    };
    expect(line(endsOnTime("s"))).toBe("Today · 2 – 4 pm · Riverside Cafe · Ravi Kumar");
    // The footage is due two hours after the shoot.
    expect(line(shootRow("s"))).toBe("Today · 2 – 4 pm · due 6 pm · Riverside Cafe · Ravi Kumar");
    const meeting = shootRow("m", {
      date: "2026-11-17",
      startAt: istInstant("2026-11-17", "10:00"),
      endAt: istInstant("2026-11-17", "11:00"),
      location: null,
    });
    expect(line({ ...meeting, dueAt: istInstant("2026-11-17", "11:00") })).toBe(
      "Tomorrow · 10 – 11 am · Ravi Kumar",
    );
  });
});

describe("upcomingBesides (owner, 22 Dec 2026: an Admin's shoot that needs them stands once)", () => {
  const rows = ["late", "not-noted", "fine"].map((id) => row(id));
  const upcoming = upcomingEvents(
    rows.map((entry) => event(entry.id)),
    rows,
    TODAY,
  );
  const ids = (list: ReturnType<typeof upcomingBesides>) => list.map((item) => item.row.id);

  it("leaves out what is under Needs you, and has it again once it needs nobody", () => {
    expect(ids(upcomingBesides(upcoming, new Set(["late", "not-noted", "elsewhere"])))).toEqual([
      "fine",
    ]);
    expect(ids(upcomingBesides(upcoming, new Set(["late"])))).toEqual(["fine", "not-noted"]);
    expect(upcomingBesides(upcoming, new Set())).toEqual(upcoming);
  });
});

describe("withoutUpcoming (S2: the Crew's lists, listed once)", () => {
  const part = { self: true, forIds: [], notNoted: [] };
  const item = (id: string): MyTaskItem => ({ row: row(id), part });
  const groups = (): Record<MyGroup, MyTaskItem[]> => ({
    not_noted: [item("shoot-a"), item("note-me")],
    changes_requested: [item("shoot-b"), item("fix-me")],
    overdue: [item("shoot-c")],
    due_today: [item("shoot-d"), item("today")],
    upcoming: [item("shoot-e"), item("later")],
    with_reviewers: [item("shoot-f")],
  });
  const ids = (list: MyTaskItem[]) => list.map((entry) => entry.row.id);

  it("takes Upcoming's shoots out of every group but Not noted", () => {
    const onUpcoming = new Set(["shoot-a", "shoot-b", "shoot-c", "shoot-d", "shoot-e", "shoot-f"]);
    const left = withoutUpcoming(groups(), onUpcoming);
    expect(ids(left.not_noted)).toEqual(["shoot-a", "note-me"]);
    expect(ids(left.changes_requested)).toEqual(["fix-me"]);
    expect(ids(left.overdue)).toEqual([]);
    expect(ids(left.due_today)).toEqual(["today"]);
    expect(ids(left.upcoming)).toEqual(["later"]);
    // A count that opens All tasks on its filter, not a list of rows: it keeps them.
    expect(ids(left.with_reviewers)).toEqual(["shoot-f"]);
  });

  it("changes nothing with no shoots ahead", () => {
    expect(withoutUpcoming(groups(), new Set())).toEqual(groups());
  });
});
