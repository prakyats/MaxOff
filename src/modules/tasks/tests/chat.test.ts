import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import type { TaskActivityEntry } from "../domain/activity";
import {
  type ChatEvent,
  type ChatGroup,
  type ChatMessage,
  chatRows,
  firstUnreadId,
  GROUP_GAP_MS,
  mergeMessages,
  type Outgoing,
  stillOutgoing,
} from "../domain/chat";
import { chatDayLabel, chatEvents, chatMessages } from "../domain/chat-feed";

const TODAY = "2026-10-22";
const ME = "00000000-0000-4000-8000-000000000001";
const ASHA = "00000000-0000-4000-8000-000000000002";
const RAVI = "00000000-0000-4000-8000-000000000003";
const NAMES = { [ME]: "Prishit Shah", [ASHA]: "Asha Rao", [RAVI]: "Ravi" };

let next = 0;
function comment(authorId: string, at: string, body = "hi", onBehalfOf: string | null = null) {
  next += 1;
  return { id: `c${String(next).padStart(3, "0")}`, authorId, onBehalfOf, body, createdAt: at };
}

function messages(...rows: ReturnType<typeof comment>[]): ChatMessage[] {
  return chatMessages(rows, {
    viewerId: ME,
    names: NAMES,
    faces: { [ASHA]: { id: ASHA, name: "Asha Rao", avatarFileId: "file-1" } },
    today: TODAY,
  });
}

const at = (day: string, time: string) => istInstant(day, time);
const groups = (rows: ReturnType<typeof chatRows>) =>
  rows.filter((row): row is ChatGroup => row.kind === "group");

describe("chat day dividers", () => {
  it("say Today, Yesterday, then the weekday and date (the year only when it differs)", () => {
    expect(chatDayLabel("2026-10-22", TODAY)).toBe("Today");
    expect(chatDayLabel("2026-10-21", TODAY)).toBe("Yesterday");
    expect(chatDayLabel("2026-10-20", TODAY)).toBe("Tue 20 Oct");
    expect(chatDayLabel("2025-12-29", TODAY)).toBe("Mon 29 Dec 2025");
  });

  it("split the feed by IST day: 11:50 pm and 12:10 am are two days", () => {
    const rows = chatRows(
      messages(comment(ASHA, at("2026-10-21", "23:50")), comment(ASHA, at("2026-10-22", "00:10"))),
      [],
      { newFrom: null, complete: true },
    );
    expect(rows.map((row) => (row.kind === "day" ? row.label : row.kind))).toEqual([
      "Yesterday",
      "group",
      "Today",
      "group",
    ]);
  });

  it("come once a day, however many groups that day holds", () => {
    const rows = chatRows(
      messages(
        comment(ASHA, at(TODAY, "09:00")),
        comment(ME, at(TODAY, "09:01")),
        comment(ASHA, at(TODAY, "09:02")),
      ),
      [],
      { newFrom: null, complete: true },
    );
    expect(rows.filter((row) => row.kind === "day")).toHaveLength(1);
    expect(groups(rows)).toHaveLength(3);
  });
});

describe("chat grouping", () => {
  it("groups one person's consecutive messages within five minutes, the time once at the end", () => {
    const rows = chatRows(
      messages(
        comment(ASHA, at(TODAY, "19:58"), "True"),
        comment(ASHA, at(TODAY, "19:59"), "Yes yes"),
        comment(ASHA, at(TODAY, "20:03"), "Will do"),
      ),
      [],
      { newFrom: null, complete: true },
    );
    const [group] = groups(rows);
    expect(groups(rows)).toHaveLength(1);
    expect(group?.messages.map((message) => message.body)).toEqual(["True", "Yes yes", "Will do"]);
    expect(group?.time).toBe("8:03 pm");
    expect(group?.author).toBe("Asha Rao");
    expect(group?.face).toEqual({ id: ASHA, name: "Asha Rao", avatarFileId: "file-1" });
  });

  it("starts a new group after more than five minutes, or when someone else writes", () => {
    const rows = chatRows(
      messages(
        comment(ASHA, at(TODAY, "10:00")),
        comment(ASHA, at(TODAY, "10:05")),
        comment(ASHA, at(TODAY, "10:11")),
        comment(ME, at(TODAY, "10:12")),
        comment(ASHA, at(TODAY, "10:13")),
      ),
      [],
      { newFrom: null, complete: true },
    );
    expect(GROUP_GAP_MS).toBe(5 * 60_000);
    expect(groups(rows).map((group) => [group.own, group.messages.length])).toEqual([
      [false, 2],
      [false, 1],
      [true, 1],
      [false, 1],
    ]);
  });

  it("keeps a coordinator's own and their messages for a freelancer apart (the pair is the writer)", () => {
    const rows = chatRows(
      messages(
        comment(ME, at(TODAY, "10:00"), "mine"),
        comment(ME, at(TODAY, "10:01"), "for Asha", ASHA),
      ),
      [],
      { newFrom: null, complete: true },
    );
    expect(groups(rows).map((group) => group.author)).toEqual(["You", "You for Asha Rao"]);
  });

  it("breaks a group at the red New line and at a task event", () => {
    const list = messages(
      comment(ASHA, at(TODAY, "10:00")),
      comment(ASHA, at(TODAY, "10:01")),
      comment(ASHA, at(TODAY, "10:02")),
      comment(ASHA, at(TODAY, "10:04")),
    );
    const event: ChatEvent = {
      id: "9",
      text: "Asha Rao noted the task · 10:03 am",
      at: at(TODAY, "10:03"),
      atMs: Date.parse(at(TODAY, "10:03")),
      day: TODAY,
      dayLabel: "Today",
      time: "10:03 am",
      handIn: false,
    };
    const rows = chatRows(list, [event], { newFrom: list[1]?.id ?? null, complete: true });
    expect(rows.map((row) => row.kind)).toEqual(["day", "group", "new", "group", "event", "group"]);
  });
});

describe("chat events and earlier pages", () => {
  it("leaves out events older than the oldest message held while earlier messages remain", () => {
    const list = messages(comment(ASHA, at(TODAY, "12:00")));
    const event = (time: string, handIn = false): ChatEvent => ({
      id: time,
      text: time,
      handIn,
      at: at(TODAY, time),
      atMs: Date.parse(at(TODAY, time)),
      day: TODAY,
      dayLabel: "Today",
      time,
    });
    const shown = (rows: ReturnType<typeof chatRows>) =>
      rows.flatMap((row) => (row.kind === "event" ? [row.event.id] : []));
    const events = [event("10:30"), event("11:00", true), event("13:00")];
    expect(shown(chatRows(list, events, { newFrom: null, complete: false }))).toEqual(["13:00"]);
    // The whole conversation: every one of them, also those from before its first message.
    expect(shown(chatRows(list, events, { newFrom: null, complete: true }))).toEqual([
      "10:30",
      "11:00",
      "13:00",
    ]);
    // Nobody has written yet: the small ones never stand alone in an empty chat.
    expect(shown(chatRows([], events, { newFrom: null, complete: true }))).toEqual(["11:00"]);
    expect(chatRows([], [event("10:30")], { newFrom: null, complete: true })).toEqual([]);
  });

  it("merges an earlier page with the latest once each, oldest first", () => {
    const a = messages(comment(ASHA, at(TODAY, "09:00")), comment(ASHA, at(TODAY, "09:10")));
    const b = messages(comment(ME, at(TODAY, "10:00")));
    const merged = mergeMessages(a, [...b, a[1] as ChatMessage]);
    expect(merged.map((message) => message.atMs)).toEqual(
      [...a, ...b].map((message) => message.atMs),
    );
  });

  it("finds the first unread: someone else's, after the reader's last read", () => {
    const list = [
      comment(ASHA, at(TODAY, "09:00")),
      comment(ME, at(TODAY, "09:05")),
      comment(ASHA, at(TODAY, "09:10")),
    ];
    expect(firstUnreadId(list, null, ME)).toBe(list[0]?.id);
    expect(firstUnreadId(list, at(TODAY, "09:00"), ME)).toBe(list[2]?.id);
    expect(firstUnreadId(list, at(TODAY, "09:10"), ME)).toBeNull();
  });
});

describe("chat's quiet event lines", () => {
  const entry = (overrides: Partial<TaskActivityEntry>): TaskActivityEntry => ({
    id: 1,
    actorId: ASHA,
    onBehalfOfId: null,
    entity: "tasks",
    action: "updated",
    old: {},
    new: {},
    meta: {},
    at: at(TODAY, "15:11"),
    ...overrides,
  });
  const people = { viewerId: ME, names: NAMES, today: TODAY };

  it("say who noted the task, a moved deadline and a reminder sent; nothing else", () => {
    const events = chatEvents(
      [
        entry({ id: 1, entity: "task_assignees", action: "acknowledged" }),
        entry({
          id: 2,
          actorId: ME,
          meta: { fields: ["due_at"] },
          new: { due_at: at("2026-10-23", "18:00") },
          at: at(TODAY, "16:00"),
        }),
        entry({
          id: 3,
          action: "reminder_sent",
          meta: { recipients: [RAVI] },
          at: at(TODAY, "17:00"),
        }),
        entry({ id: 4, meta: { fields: ["title"] }, new: { title: "New name" } }),
        entry({ id: 5, action: "created" }),
      ],
      people,
    );
    expect(events.map((event) => event.text)).toEqual([
      "Asha Rao noted the task · 3:11 pm",
      "Deadline moved to Fri 23 Oct, 6 pm by you",
      "Asha Rao sent Ravi a reminder · 5 pm",
    ]);
  });

  it("say who started the work and handed it in, which version, and when it was late", () => {
    const events = [
      entry({ id: 1, action: "started", at: at(TODAY, "09:52") }),
      entry({ id: 2, action: "submitted", meta: { version: 1 }, at: at(TODAY, "13:40") }),
      entry({
        id: 3,
        actorId: ME,
        action: "submitted",
        meta: { version: 2, late: true },
        at: at(TODAY, "19:05"),
      }),
      entry({ id: 4, action: "admin_approved", at: at(TODAY, "19:30") }),
    ];
    expect(chatEvents(events, people).map((event) => event.text)).toEqual([
      "Asha Rao started · 9:52 am",
      "Asha Rao handed it in · 1:40 pm",
      "You handed in v2 late · 7:05 pm",
    ]);
    // A type that takes no hand-in (a meeting): it is just done.
    expect(chatEvents(events, people, { hasHandin: false }).map((event) => event.text)).toEqual([
      "Asha Rao started · 9:52 am",
      "Asha Rao marked it done · 1:40 pm",
      "You marked it done late · 7:05 pm",
    ]);
    expect(chatEvents(events, people).map((event) => event.handIn)).toEqual([false, true, true]);
  });

  it("names the pair when a coordinator noted for a freelancer", () => {
    const [event] = chatEvents(
      [
        entry({
          entity: "task_assignees",
          action: "acknowledged",
          actorId: RAVI,
          onBehalfOfId: ASHA,
        }),
      ],
      people,
    );
    expect(event?.text).toBe("Ravi for Asha Rao noted the task · 3:11 pm");
  });

  it("gives a writer outside the faces read their name for initials, without a photo", () => {
    const [message] = messages(comment(RAVI, at(TODAY, "10:00")));
    expect(message?.face).toEqual({ id: RAVI, name: "Ravi", avatarFileId: null });
  });
});

describe("stillOutgoing (v7.0: one's own messages until the saved one is here)", () => {
  const ms = (time: string) => Date.parse(at(TODAY, time));
  const mine = (body: string, after: string, key = body): Outgoing => ({
    key,
    body,
    onBehalfOf: null,
    afterMs: ms(after),
    savedId: null,
  });

  it("goes once one's own saved message with the same words is in the feed", () => {
    const sent = [mine("On my way ", "10:00")];
    expect(stillOutgoing(sent, messages(comment(ASHA, at(TODAY, "10:01"), "On my way")))).toEqual(
      sent,
    );
    expect(stillOutgoing(sent, messages(comment(ME, at(TODAY, "10:02"), "On my way")))).toEqual([]);
  });

  it("gives way to the message it was saved as, whatever its words came out as", () => {
    const [saved] = messages(comment(ME, at(TODAY, "10:02"), "See you at 5"));
    const sent = [{ ...mine("See  you at 5", "10:00"), savedId: saved!.id }];
    expect(stillOutgoing(sent, [])).toEqual(sent);
    expect(stillOutgoing(sent, [saved!])).toEqual([]);
    // The same words sent again, their answer lost: that message is not this one's.
    const again = [
      { ...mine("See you at 5", "10:00"), savedId: saved!.id },
      mine("See you at 5", "10:00", "b"),
    ];
    expect(stillOutgoing(again, [saved!]).map((message) => message.key)).toEqual(["b"]);
  });

  it("is not taken for the same words said before it was sent", () => {
    const sent = [mine("ok", "10:00")];
    expect(stillOutgoing(sent, messages(comment(ME, at(TODAY, "09:00"), "ok")))).toEqual(sent);
  });

  it("gives each of two alike a saved one of its own", () => {
    const sent = [mine("ok", "10:00", "first"), mine("ok", "10:00", "second")];
    const one = messages(comment(ME, at(TODAY, "10:01"), "ok"));
    expect(stillOutgoing(sent, one).map((message) => message.key)).toEqual(["second"]);
    const both = [...one, ...messages(comment(ME, at(TODAY, "10:02"), "ok"))];
    expect(stillOutgoing(sent, both)).toEqual([]);
  });
});
