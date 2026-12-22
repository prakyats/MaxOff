import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PeopleBoard, TodayAttendanceRow } from "../components/today-board";
import { summariseToday, type TodayPerson } from "../domain/review";

/** Everyone today and the one attendance line that opens it (owner 22 Dec 2026, the calm Today). */
function person(memberId: string, over: Partial<TodayPerson> = {}): TodayPerson {
  return {
    memberId,
    name: `${memberId} Fullname`,
    jobTitle: "Editor",
    started: true,
    dayId: `day-${memberId}`,
    state: "pending_review",
    finalStatus: null,
    submittedChoice: "present",
    startedAt: "2026-12-22T04:20:00.000Z",
    endedAt: null,
    endNotRecorded: false,
    overtimeFlag: false,
    isDayOff: false,
    onLeave: false,
    leaveType: null,
    ...over,
  };
}
const unended = person("Joel", {
  startedAt: "2026-12-21T04:20:00.000Z",
  endNotRecorded: true,
});
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("Today's attendance line", () => {
  it("says who is in, then only what is out of the ordinary, and opens everyone", () => {
    const summary = summariseToday(
      [person("Meera"), person("Kiran", { dayId: null, state: null, startedAt: null })],
      false,
      [unended],
    );
    const html = renderToStaticMarkup(<TodayAttendanceRow summary={summary} late={1} />);
    expect(html).toContain('href="/today/people"');
    expect(words(html)).toBe("Attendance 1 in 1 not started 1 didn&#x27;t end yesterday 1 late");
    expect(html).toContain('data-fact="end_not_recorded" data-tone="danger"');
  });
});

describe("Everyone today", () => {
  const summary = summariseToday([person("Meera")], false, [unended]);

  it("lists who didn't end yesterday first, so the names Today counts are one tap in", () => {
    const html = renderToStaticMarkup(<PeopleBoard summary={summary} yesterday={[unended]} />);
    const first = html.indexOf("Didn&#x27;t end yesterday");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(html.indexOf("Meera Fullname"));
    expect(html).toContain('data-slot="board-yesterday-row"');
    // The heading says the End day is missing: the row says when they started.
    expect(words(html)).toContain("Joel Fullname Started 9:50 am");
    expect(words(html)).not.toContain("End not recorded");
    // Each group's heading names its own section.
    const ids = [...html.matchAll(/id="(board-[\w-]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opens the person's attendance, the day the board is about; someone on leave, their leave", () => {
    const away = person("Divya", {
      dayId: null,
      state: null,
      startedAt: null,
      onLeave: true,
      leaveType: "leave",
    });
    const board = summariseToday([person("Meera"), away], false, [unended]);
    const html = renderToStaticMarkup(<PeopleBoard summary={board} yesterday={[unended]} />);
    expect(html).toContain('href="/people/Meera/attendance"');
    expect(html).toContain('href="/people/Joel/attendance"');
    expect(html).toContain('href="/people/Divya/leave"');
    expect(html.match(/href="\/people\//g)).toHaveLength(3);
  });

  it("leaves the section out when everyone ended, and still says when nobody is in", () => {
    expect(renderToStaticMarkup(<PeopleBoard summary={summary} />)).not.toContain("yesterday");
    const none = summariseToday([], true);
    expect(renderToStaticMarkup(<PeopleBoard summary={none} />)).toContain(
      "Nobody has come in on this day off.",
    );
    const both = renderToStaticMarkup(<PeopleBoard summary={none} yesterday={[unended]} />);
    expect(both).toContain("Joel Fullname");
    expect(both).toContain("Nobody has come in on this day off.");
  });
});
