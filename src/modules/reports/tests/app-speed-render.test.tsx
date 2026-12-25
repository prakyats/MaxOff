import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../components/app-speed-row", () => ({
  AppSpeedRow: ({ row, children }: { row: ReactNode; children: ReactNode }) => (
    <>
      {row}
      {children}
    </>
  ),
}));

import type { ReactNode } from "react";

import type { ISODate } from "@/core/time";

import { AppSpeedReport } from "../components/app-speed";
import type { SpeedScreen } from "../domain/app-speed";

const TODAY = "2026-12-23" as ISODate;
const screen = (over: Partial<SpeedScreen> = {}): SpeedScreen => ({
  key: "/tasks",
  name: "Tasks",
  ms: 190,
  before: 205,
  since: "2026-12-21" as ISODate,
  days: Array.from({ length: 14 }, () => 190),
  ...over,
});
const text = (screens: SpeedScreen[], laptops: SpeedScreen[] = []) =>
  renderToStaticMarkup(
    <AppSpeedReport
      speed={{ phones: { all: null, screens }, laptops: { all: null, screens: laptops } }}
      today={TODAY}
    />,
  ).replace(/<[^>]+>/g, " ");

describe("App speed, drawn", () => {
  it("says there are no timings yet, and when there will be", () => {
    const html = text([]);
    expect(html.match(/No timings yet/g)).toHaveLength(1);
    expect(html).toContain("The team’s phones and laptops send their times");
    expect(html).toContain("opened 20 times in the last 7 days.");
  });

  it("keeps phones and laptops apart, and says so in the one that has nothing yet", () => {
    const only = text([], [screen()]);
    expect(only).toContain("The team’s phones send their times");
    expect(only).not.toContain("The team’s laptops send their times");
    expect(only.indexOf("Phones")).toBeLessThan(only.indexOf("Laptops"));
    const both = text([screen()], [screen({ ms: 110 })]);
    expect(both).not.toContain("No timings yet");
    expect(both).toMatch(/Phones .*190 ms.* Laptops .*110 ms/);
  });

  it("says a screen's first release has nothing before it, and draws no change", () => {
    const html = text([screen({ before: null })]);
    expect(html).toContain("nothing to compare with yet");
    expect(html).not.toMatch(/faster|slower|same/);
  });

  it("says the last 7 days where no release has enough, and compares them with nothing", () => {
    const alone = text([screen({ since: null, before: null })]);
    expect(alone).toContain("In the last 7 days");
    expect(alone).toContain("On the team’s phones, in the last 7 days.");
    expect(alone).not.toMatch(/release|compare|faster|slower|before/);
    // Beside a screen with a release of its own the line says it too (once for a phone, once for a laptop).
    const calendar = screen({ key: "/calendar", name: "Calendar", since: null, before: null });
    const beside = text([screen(), calendar]);
    expect(beside.match(/(?<!the) last 7 days /g)).toHaveLength(2);
    expect(beside).toContain("15 ms faster");
  });

  it("says so when no day had openings enough", () => {
    expect(text([screen({ days: Array.from({ length: 14 }, () => null) })])).toContain(
      "No day has enough openings to say.",
    );
  });

  it("says a time over the limit in words too, and one at the limit is not", () => {
    expect(text([screen({ ms: 301 })])).toContain("over the limit");
    expect(text([screen({ ms: 300 })])).not.toContain("over the limit");
  });
});
