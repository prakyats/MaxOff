import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import { CrewLists } from "../components/crew-lists";
import { WeekTable } from "../components/week-table";
import { emptyDay } from "../domain/calendar";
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
      hidden: true,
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
    const week = renderToStaticMarkup(<Week others />);
    expect(rows(week, "calendar-week-leave")).toEqual(AWAY);
  });
});

describe("the Week's lines for an Admin", () => {
  it("say someone else's booking, but not with Client work chosen; who is away and free stays", () => {
    expect(words(renderToStaticMarkup(<Week others />))).toContain(
      "2 – 4 pm booked by Vikram Ravi",
    );
    const client = renderToStaticMarkup(<Week others={false} />);
    expect(client).not.toContain("booked by");
    expect(rows(client, "calendar-week-leave")).toEqual(AWAY);
    expect(words(client)).toContain("0 free");
  });
});

function Week({ others }: { others: boolean }) {
  return (
    <WeekTable
      days={[emptyDay(DAY)]}
      today="2026-11-13"
      label="9 – 15 Nov 2026"
      crewOf={() => crew}
      nameOf={first}
      person={null}
      others={others}
      scope="admin"
      onDay={() => undefined}
    />
  );
}
