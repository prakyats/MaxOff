import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DayColumns, ThisWeek } from "../components/day-blocks";
import type { WeekBlock } from "../domain/week";

const block: WeekBlock = {
  date: "2026-12-25",
  label: "Fri 25 Dec",
  rows: [{ key: "due-1", kind: "due", when: "6 pm", title: "Rough cut", href: "/tasks/1" }],
};
const week = (blocks: WeekBlock[], variant?: "full" | "agenda") =>
  renderToStaticMarkup(<ThisWeek blocks={blocks} hidden={0} {...(variant ? { variant } : {})} />);

describe("This week with nothing ahead", () => {
  it("the Crew's keeps its heading over one quiet line", () => {
    const html = week([]);
    expect(html).toContain("This week</h2>");
    expect(html).toMatch(/data-slot="week-empty"[^>]*><p[^>]*>Nothing else this week\.<\/p>/);
    expect(html).toContain('href="/calendar"');
    expect(html).not.toContain("week-blocks");
  });

  it("Today's agenda is not drawn: Team today fills the column", () => {
    expect(week([], "agenda")).toBe("");
  });

  it("a week with something in it has no such line", () => {
    for (const variant of ["full", "agenda"] as const) {
      const html = week([block], variant);
      expect(html).toContain("Rough cut");
      expect(html).not.toContain("week-empty");
    }
  });
});

describe("DayColumns", () => {
  const aside = (props: { laptopOnly?: boolean; besideOnly?: boolean }) =>
    /<aside[^>]*class="([^"]*)"/.exec(
      renderToStaticMarkup(<DayColumns main="the list" week="the week" {...props} />),
    )?.[1];

  it("shows the second column at every width, from a laptop's, or only beside the list", () => {
    expect(aside({})).toBe("min-w-0");
    expect(aside({ laptopOnly: true })).toBe("min-w-0 hidden md:block");
    expect(aside({ besideOnly: true })).toBe("min-w-0 hidden @min-[56rem]:block");
    // My tasks with an empty week: a narrow window's one column has no use for the line either.
    expect(aside({ laptopOnly: true, besideOnly: true })).toBe("min-w-0 hidden @min-[56rem]:block");
  });
});
