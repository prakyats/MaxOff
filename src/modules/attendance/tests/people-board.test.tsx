import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TodayAttendanceRow } from "../components/today-board";
import { PeopleBoard } from "../components/people-board";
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
  type Props = Parameters<typeof PeopleBoard>[0];
  const board = (people: TodayPerson[], over: Partial<Props> = {}, isDayOff = false) =>
    renderToStaticMarkup(
      <PeopleBoard
        summary={summariseToday(people, isDayOff, over.yesterday ?? [])}
        yesterday={[]}
        yesterdayDate="2026-12-21"
        hours={{}}
        workEnd="18:30"
        names={{}}
        faces={{}}
        {...over}
      />,
    );
  const away = person("Divya", {
    dayId: null,
    state: null,
    submittedChoice: null,
    startedAt: null,
    onLeave: true,
    leaveType: "leave",
  });

  it("lists who didn't end yesterday first, so the names Today counts are one tap in", () => {
    const html = board([person("Meera")], { yesterday: [unended], names: { Joel: "Joel M" } });
    expect(words(html)).toBe(
      "Didn&#x27;t end yesterday · 1 JF Joel M Started 9:50 am In · 1 MF Meera Fullname 9:50 am",
    );
    expect(html).toContain('data-slot="board-yesterday-row"');
    // Each group's heading names its own section.
    const ids = [...html.matchAll(/id="(board-[\w-]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opens attendance, a leave once it is leave, and yesterday's day in its own month", () => {
    const html = board([person("Meera"), away], {
      yesterday: [unended],
      yesterdayDate: "2026-11-30",
    });
    expect(html).toContain('href="/people/Meera/attendance"');
    expect(html).toContain('href="/people/Divya/leave"');
    expect(html).toContain('href="/people/Joel/attendance?month=2026-11&amp;day=2026-11-30"');
    expect(html.match(/href="\/people\//g)).toHaveLength(3);
  });

  it("opens the attendance of somebody who chose leave this morning, with the hourglass", () => {
    const chose = person("Sana", { submittedChoice: "comp_leave", startedAt: null });
    const html = board([chose]);
    expect(html).toContain('href="/people/Sana/attendance"');
    expect(words(html)).toBe("On leave · 1 SF Sana Fullname Editor · Comp leave Waiting");
  });

  it("says when nobody is in, whoever didn't end yesterday", () => {
    expect(board([person("Meera")])).not.toContain("yesterday");
    expect(words(board([]))).toBe("Nobody to show yet.");
    const off = board([], { yesterday: [unended] }, true);
    expect(off).toContain("Nobody has come in on this day off.");
    expect(off).toContain("Joel Fullname");
  });
});
