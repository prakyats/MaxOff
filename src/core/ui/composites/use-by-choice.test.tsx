import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { compLastDays, UseByChoice } from "./use-by-choice";

describe("compLastDays (v5.1.0: this month's last day and the next one's)", () => {
  it.each([
    ["2026-12-30", "2026-12-31", "2027-01-31"],
    ["2026-12-31", "2026-12-31", "2027-01-31"],
    ["2027-01-01", "2027-01-31", "2027-02-28"],
    ["2027-01-31", "2027-01-31", "2027-02-28"],
    ["2028-01-15", "2028-01-31", "2028-02-29"],
    ["2027-02-28", "2027-02-28", "2027-03-31"],
  ])("on %s: %s and %s", (today, first, second) => {
    expect(compLastDays(today)).toEqual([first, second]);
  });
});

describe("UseByChoice", () => {
  it("shows both dates in one group, the given one chosen", () => {
    const html = renderToStaticMarkup(
      <UseByChoice
        dates={["2026-12-31", "2027-01-31"]}
        value="2026-12-31"
        onChange={() => undefined}
      />,
    );
    expect(html).toContain("<legend");
    expect(html).toContain("Use by");
    expect(html).toContain("31 Dec");
    expect(html).toContain("31 Jan");
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/checked="" value="2026-12-31"|value="2026-12-31" checked=""/);
  });
});
