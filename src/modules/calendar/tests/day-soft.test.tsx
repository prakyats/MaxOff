import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));

import { DaySoft } from "../components/day-soft";
import { type CalendarDay, emptyDay } from "../domain/calendar";
import { buildCrew, type CrewDay, crewOn } from "../domain/crew";

/** The day opened from the month on a laptop (Soft), where a leave request waits (owner, 24 Dec 2026). */
const DAY = "2026-11-14";
const crew: CrewDay = {
  busy: [],
  onLeave: [{ memberId: "m", name: "Meera Nair", kind: "half" }],
  requested: [{ memberId: "k", name: "Karthik Bhat" }],
  free: [{ memberId: "a", name: "Asha Rao" }],
  people: 3,
};
const asks: CalendarDay["leave"] = [
  {
    kind: "leave",
    memberId: "k",
    name: "Karthik Bhat",
    date: DAY,
    label: "On leave",
    half: false,
    pending: true,
    own: false,
  },
];

const words = (day: Partial<CalendarDay>, who: CrewDay | null) =>
  renderToStaticMarkup(
    <DaySoft day={{ ...emptyDay(DAY), ...day }} today="2026-11-13" crew={who} twoParts={false} />,
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("a leave request that waits, in the laptop's day window", () => {
  it("stands once, under On leave, with the hourglass, and is no label over the day", () => {
    const html = renderToStaticMarkup(
      <DaySoft
        day={{ ...emptyDay(DAY), leave: asks }}
        today="2026-11-13"
        crew={crew}
        twoParts={false}
      />,
    );
    expect(html).not.toContain('data-slot="calendar-leave"');
    expect(html.match(/data-slot="calendar-leave-requested"/g)).toHaveLength(1);
    expect(words({ leave: asks }, crew)).toBe(
      "On leave Meera Nair · Half day, Karthik Bhat Leave requested Free Asha Rao",
    );
  });
});

describe("the lines of the laptop's day window", () => {
  const at = (time: string) => `${DAY}T${time}:00+05:30`;
  const event = (startAt: string, endAt: string | null): CalendarDay["events"][number] => ({
    kind: "event",
    id: "e",
    title: "Studio shoot",
    date: DAY,
    startAt: at(startAt),
    endAt: endAt ? at(endAt) : null,
    location: null,
    clientName: null,
    typeName: "Shoot",
    color: "blue",
    rank: 0,
    completed: false,
    people: ["Ravi Kumar"],
  });
  const due: CalendarDay["due"] = [
    {
      kind: "due",
      id: "d",
      title: "Send the cut",
      dueAt: at("12:30"),
      owner: "Asha Rao",
      color: "blue",
    },
  ];
  const free: CrewDay = { ...crew, onLeave: [], requested: [] };
  const drawn = (day: Partial<CalendarDay>, who: CrewDay | null) =>
    renderToStaticMarkup(
      <DaySoft day={{ ...emptyDay(DAY), ...day }} today="2026-11-13" crew={who} twoParts={false} />,
    );

  it("Everyone is available stands last, after the work, and after Nothing on this day", () => {
    expect(words({ due }, free)).toBe(
      "Tasks · 1 Due 12:30 pm Send the cut Asha Rao Everyone is available",
    );
    expect(words({}, free)).toBe("Nothing on this day. Everyone is available");
  });

  it("an event without an end: the Owner and Admins read its hour, as Busy says; the Crew its start", () => {
    const events = [event("14:00", null)];
    expect(words({ events }, crew)).toContain("Tasks · 1 2 – 3 pm Studio shoot");
    expect(words({ events }, null)).toContain("Tasks · 1 2 pm Studio shoot");
  });

  it("a task of yesterday is late in red, but not one on hold or one whose files are still being copied", () => {
    const tone = (item: Partial<CalendarDay["due"][number]>) =>
      /data-tone="(\w+)"/.exec(
        renderToStaticMarkup(
          <DaySoft
            day={{ ...emptyDay(DAY), due: [{ ...due[0]!, ...item }] }}
            today="2026-11-15"
            crew={null}
            twoParts={false}
          />,
        ),
      )?.[1];
    expect(tone({})).toBe("overdue");
    expect(tone({ held: true })).toBe("due");
    expect(tone({ copying: true })).toBe("due");
  });

  it("a time never breaks before am or pm", () => {
    const html = drawn({ events: [event("09:30", "13:30")], due }, null);
    expect(html).toContain("9:30\u00a0am – 1:30\u00a0pm");
    expect(html).toMatch(/whitespace-nowrap[^>]*>Due 12:30 pm</);
  });

  it("a waiting name keeps its hourglass and its comma: neither stands alone or starts a line", () => {
    const requested = [
      { memberId: "k", name: "Karthik Bhat" },
      { memberId: "r", name: "Kiran Rao" },
    ];
    const names = [
      ...drawn({}, { ...crew, onLeave: [], requested }).matchAll(/<li[^>]*>(.*?)<\/li>/g),
    ]
      .map((match) => match[1] ?? "")
      .slice(0, 2);
    expect(names[0]).toMatch(
      /^Karthik <span class="whitespace-nowrap">Bhat<span[^>]*data-slot="leave-waiting".*<\/span>,<\/span> $/,
    );
    expect(names[1]).toMatch(
      /^Kiran <span class="whitespace-nowrap">Rao<span[^>]*data-slot="leave-waiting".*<\/span><\/span>$/,
    );
  });
});

describe("somebody who has left the team, in the laptop's day window (owner, 24 Dec 2026)", () => {
  const person = (id: string, name: string) => ({ id, name });
  const source = (scope: "owner" | "admin") =>
    buildCrew({
      scope,
      viewerId: "o",
      owner: person("o", "Owner"),
      people: [person("a", "Asha Rao")],
      left: [{ ...person("t", "Tara Shah"), leftOn: "2026-11-15" }],
      types: [],
      nameOf: () => null,
      fallbackColor: "gray",
      events: [],
      leave: ["2026-11-14", "2026-11-16"].map((date) => ({
        memberId: "t",
        type: "leave" as const,
        startDate: date,
        endDate: date,
        pending: false,
      })),
      availability: scope === "admin" ? [] : null,
    })!;

  it("the Owner's names them on leave on a day before they left, and nobody after it", () => {
    expect(words({}, crewOn(source("owner"), DAY))).toBe("On leave Tara Shah Free Asha Rao");
    expect(words({}, crewOn(source("owner"), "2026-11-16"))).toBe(
      "Nothing on this day. Everyone is available",
    );
  });

  it("an Admin's never names them: the day says it is empty, never nothing at all", () => {
    expect(words({ leave: asks }, crewOn(source("admin"), DAY))).toBe(
      "Nothing on this day. Everyone is available",
    );
  });
});
