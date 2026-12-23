import { describe, expect, it, vi } from "vitest";

import { addISTDays, istInstant } from "@/core/time";

import { ownWeek, type OwnWeekRead } from "./own-week";

// The barrels carry the modules' reads; only their pure rules run here.
vi.mock("server-only", () => ({}));

const TODAY = "2026-12-22";
const TOMORROW = addISTDays(TODAY, 1);
type Event = OwnWeekRead[0][number];

function shoot(id: string, state: Event["state"], date = TODAY): Event {
  return {
    id,
    title: id,
    state,
    eventDate: date,
    eventStartAt: istInstant(date, "11:00"),
    eventEndAt: istInstant(date, "13:00"),
    location: "Temple Road",
    clientId: "cafe",
    taskTypeId: "shoot",
    primaryOwnerId: "meera",
    assigneeIds: ["meera"],
  };
}

const none = {
  not_noted: [],
  changes_requested: [],
  overdue: [],
  due_today: [],
  upcoming: [],
  with_reviewers: [],
};
const week = (events: Event[], said?: ReadonlySet<string>) =>
  ownWeek({
    read: [events, [], []],
    viewerId: "meera",
    own: [],
    groups: none,
    nameOf: (id) => id,
    today: TODAY,
    clientName: () => "Corner Café",
    ...(said ? { said } : {}),
  })
    .blocks.flatMap((block) => block.rows)
    .map((row) => row.title);

describe("My Day's This week: what else is still to come", () => {
  it("a shoot marked Done has left the list and does not come back as one to come", () => {
    const events = [
      shoot("handed in", "submitted"),
      shoot("approved by the Admin", "admin_approved"),
      shoot("done", "completed"),
      shoot("sent back", "changes_requested"),
      shoot("tomorrow's", "todo", TOMORROW),
    ];
    expect(week(events, new Set())).toEqual(["sent back", "tomorrow's"]);
  });

  it("leaves out what the list beside it says", () => {
    const events = [shoot("on the list", "in_progress"), shoot("tomorrow's", "todo", TOMORROW)];
    expect(week(events, new Set(["on the list"]))).toEqual(["tomorrow's"]);
  });

  it("the Tasks tab's week, with no list named, keeps every event of the days", () => {
    const events = [shoot("done", "completed"), shoot("tomorrow's", "todo", TOMORROW)];
    expect(week(events)).toEqual(["done", "tomorrow's"]);
  });

  it("says from when until when, where and for which client", () => {
    const { blocks } = ownWeek({
      read: [[shoot("menu shoot", "todo", TOMORROW)], [], []],
      viewerId: "meera",
      own: [],
      groups: none,
      nameOf: (id) => id,
      today: TODAY,
      clientName: () => "Corner Café",
      said: new Set(),
    });
    expect(blocks[0]?.rows[0]).toMatchObject({
      when: "11\u00a0am – 1\u00a0pm",
      title: "menu shoot",
      detail: "Temple Road · Corner Café",
    });
  });

  it("their own leave keeps its sentence", () => {
    const leave: OwnWeekRead[2] = [
      { ...({} as OwnWeekRead[2][number]), type: "leave", startDate: TODAY, endDate: "2026-12-24" },
    ];
    const { blocks } = ownWeek({
      read: [[], [], leave],
      viewerId: "meera",
      own: [],
      groups: none,
      nameOf: (id) => id,
      today: TODAY,
      clientName: () => null,
    });
    expect(blocks[0]?.rows[0]).toMatchObject({
      when: "All day",
      title: "You're on leave · until Thu 24",
    });
  });
});
