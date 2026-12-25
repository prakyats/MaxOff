import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => undefined }) }));

import { istInstant } from "@/core/time";

import { CalmDay } from "../components/calm-day";
import { CrewLists } from "../components/crew-lists";
import { DayLines } from "../components/day-lines";
import { WeekTable } from "../components/week-table";
import { type DueItem, emptyDay, type EventItem } from "../domain/calendar";
import { type CrewDay } from "../domain/crew";

/** The calm Calendar's lists as drawn (owner, 22 Dec 2026), for what no seeded day has. */
const DAY = "2026-11-14";
const crew: CrewDay = {
  busy: [
    {
      memberId: "k",
      name: "Ravi Kumar",
      when: "2 – 4 pm",
      startAt: istInstant(DAY, "14:00"),
      allDay: false,
      typeName: "Shoot",
      color: "#f5a524",
      bookedBy: "booked by Vikram Deshpande",
    },
  ],
  onLeave: [
    { memberId: "a", name: "Arjun Rao", kind: "half", waiting: true },
    { memberId: "d", name: "Divya Nair", kind: "full", waiting: true },
    { memberId: "m", name: "Meera Nair", kind: "half" },
  ],
  requested: [],
  free: [],
  people: 4,
};
const first = (name: string) => name.split(" ")[0] ?? name;
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const rows = (html: string, slot: string) => {
  const cell = html.split(`data-slot="${slot}"`)[1]?.split("</ul>")[0] ?? "";
  return [...cell.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((match) => words(match[1] ?? ""));
};
const AWAY = ["Arjun · Half day Leave requested", "Divya Leave requested", "Meera · Half day"];

describe("someone away who has asked for more that day", () => {
  it("has the hourglass beside their leave, in the Day's lists and in the Week", () => {
    const day = renderToStaticMarkup(<CrewLists crew={crew} nameOf={first} />);
    expect(rows(day, "calendar-on-leave")).toEqual(AWAY);
    const week = renderToStaticMarkup(<Week />);
    expect(rows(week, "calendar-week-leave")).toEqual(AWAY);
  });
});

const shoot = (over: Partial<EventItem> = {}): EventItem => ({
  kind: "event",
  id: "shoot",
  title: "Range shoot",
  date: DAY,
  startAt: istInstant(DAY, "11:00"),
  endAt: istInstant(DAY, "13:00"),
  location: null,
  clientName: null,
  typeName: "Shoot",
  color: "#f5a524",
  rank: 0,
  completed: false,
  people: ["Karthikeyan Balasubramanian", "Meera Nair"],
  ...over,
});
const free = (...names: string[]) => names.map((name) => ({ memberId: name, name }));

describe("the Week's lines", () => {
  it("say every booking, whatever is filtered: when, by whom and who", () => {
    expect(words(renderToStaticMarkup(<Week />))).toContain("2 – 4 pm booked by Vikram Ravi");
  });

  it("a finished event is quiet and ticked; one still to come is not", () => {
    const line = (event: EventItem) =>
      /<li data-slot="calendar-week-event".*?<\/li>/.exec(
        renderToStaticMarkup(<Week events={[event]} />),
      )![0];
    const done = line(shoot({ completed: true }));
    expect(done).toContain('data-slot="calendar-done"');
    expect(done).toContain('data-completed=""');
    expect(words(done)).toBe("11 am – 1 pm Done: Range shoot Karthikeyan, Meera");
    const ahead = line(shoot());
    expect(ahead).not.toContain("calendar-done");
    expect(words(ahead)).toBe("11 am – 1 pm Range shoot Karthikeyan, Meera");
  });

  it("names are never cut: they break after a comma, never inside one", () => {
    const html = renderToStaticMarkup(<Week events={[shoot()]} nameOf={(name) => name} />);
    const people = /<span data-slot="calendar-week-people" class="([^"]*)">([^<]*)</.exec(html)!;
    expect(people[1]).not.toContain("truncate");
    expect(people[2]).toBe("Karthikeyan\u00a0Balasubramanian, Meera\u00a0Nair");
  });
});

describe("the Day's lines for what is due, once the day is past", () => {
  const due = (id: string, over: Partial<DueItem> = {}): DueItem => ({
    kind: "due",
    id,
    title: id,
    dueAt: istInstant(DAY, "18:00"),
    owner: "Ravi Kumar",
    color: "#7c5cff",
    ...over,
  });

  it("are red when late; never while a Drive link pasted in time is still being copied, or on hold (v5.5)", () => {
    const html = renderToStaticMarkup(
      <DayLines
        day={{
          date: DAY,
          due: [due("late"), due("copying", { copying: true }), due("held", { held: true })],
        }}
        lines={[]}
        today="2026-11-15"
        nameOf={first}
      />,
    );
    const tones = [...html.matchAll(/data-task="([^"]*)" data-tone="([^"]*)"/g)];
    expect(tones.map(([, id, tone]) => [id, tone])).toEqual([
      ["late", "overdue"],
      ["copying", "due"],
      ["held", "due"],
    ]);
  });
});

describe("the Week's Free", () => {
  const cell = (people: CrewDay["free"], of = 9, away: Partial<CrewDay> = {}) => {
    const html = renderToStaticMarkup(
      <Week crew={{ ...crew, free: people, people: of, ...away }} />,
    );
    return words(
      html
        .split('data-slot="calendar-week-free"')[1]!
        .split("</td>")[0]!
        .replace(/^[^>]*>/, ""),
    );
  };

  it("names one or two, counts more, and is a dash with nobody", () => {
    expect(cell([])).toBe("— Nobody free");
    expect(cell(free("Asha Rao"))).toBe("Asha");
    expect(cell(free("Asha Rao", "Kiran Rao"))).toBe("Asha Kiran");
    expect(cell(free("Asha Rao", "Kiran Rao", "Joel Dsouza"))).toBe("3 free");
    const none = { onLeave: [], requested: [] };
    expect(cell(free("Asha Rao", "Kiran Rao"), 2, none)).toBe("All");
  });

  it('never says "All" beside someone away: who has since left can be, with everyone here free', () => {
    const three = free("Asha Rao", "Kiran Rao", "Joel Dsouza");
    expect(cell(three, 3)).toBe("3 free");
    expect(cell(three, 3, { onLeave: [], requested: free("Meera Nair") })).toBe("3 free");
  });
});

describe("a day with nothing of its own", () => {
  const day = (who: Partial<CrewDay>, layout: "phone" | "laptop", filtered = false) => {
    const html = renderToStaticMarkup(
      <CalmDay
        day={emptyDay(DAY)}
        today="2026-11-13"
        crew={{ busy: [], onLeave: [], requested: [], free: free("Asha Rao"), people: 4, ...who }}
        nameOf={first}
        filtered={filtered}
        layout={layout}
        headingId="day"
      />,
    );
    return /data-slot="calendar-empty-day"[^>]*>([^<]*)</.exec(html)?.[1] ?? null;
  };

  it('never says "Nothing on this day." beside someone booked, away or asking for leave', () => {
    for (const layout of ["phone", "laptop"] as const) {
      expect(day({}, layout)).toBe("Nothing on this day.");
    }
    // Beside them the laptop says whose day is empty (its column is never blank); the phone's lists
    // are right under it.
    for (const who of [
      { busy: crew.busy },
      { onLeave: crew.onLeave },
      { requested: free("Meera Nair") },
    ]) {
      expect(day(who, "laptop")).toBe("Nothing of yours on this day.");
      expect(day(who, "phone")).toBeNull();
    }
    expect(day({ onLeave: crew.onLeave }, "laptop", true)).toBe("Nothing matches your filters.");
  });
});

function Week({
  events = [],
  crew: who = crew,
  nameOf = first,
}: {
  events?: EventItem[];
  crew?: CrewDay;
  nameOf?: (name: string) => string;
}) {
  return (
    <WeekTable
      days={[{ ...emptyDay(DAY), events }]}
      today="2026-11-13"
      label="9 – 15 Nov 2026"
      crewOf={() => who}
      nameOf={nameOf}
      onDay={() => undefined}
    />
  );
}
