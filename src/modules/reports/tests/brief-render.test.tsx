import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/reports",
  useRouter: () => ({ push: () => undefined, prefetch: () => undefined }),
}));

import { ReportsBrief, ReportsBriefSkeleton } from "../components/brief";
import { EMPTY_BOARD } from "../domain/owner-reports";

describe("the Reports brief's empty state (advisor review, #199)", () => {
  it("draws the skeleton's boxes: the header, the ring band, the bar, the clock and the stuck row", () => {
    const empty = renderToStaticMarkup(
      <ReportsBrief totals={EMPTY_BOARD} stuck={0} month="December" share={10} daysLeft={28} />,
    );
    const skeleton = renderToStaticMarkup(<ReportsBriefSkeleton month="December" daysLeft={28} />);
    // The skeleton's boxes, in its order: the ring band, the bar, the clock, the stuck row.
    expect(skeleton).toContain("rounded-full size-[5.5rem]");
    for (const slot of ["done-ring", "parts-bar", "month-clock", "brief-stuck"]) {
      expect(empty, slot).toContain(`data-slot="${slot}"`);
    }
    const order = ["done-ring", "parts-bar", "month-clock", "brief-stuck"].map((slot) =>
      empty.indexOf(`data-slot="${slot}"`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(empty).toContain("Nothing planned yet this month");
    expect(empty).toContain('data-slot="month-clock"');
    expect(empty).toContain('data-slot="brief-stuck"');
  });
});

describe("the Reports brief's overdue from earlier (owner walk, 3 Dec 2026)", () => {
  const month = { ...EMPTY_BOARD, planned: 4, done: 1, onTrack: 3 };
  it("adds the ones from earlier periods after Overdue, in red", () => {
    const html = renderToStaticMarkup(
      <ReportsBrief
        totals={{ ...month, overdueOutside: 20 }}
        stuck={0}
        month="December"
        share={10}
        daysLeft={28}
      />,
    );
    expect(html).toContain('data-slot="overdue-earlier">· 20 from earlier</span>');
    expect(html).toMatch(/class="text-danger[^"]*"[^>]*data-slot="overdue-earlier"/);
  });
  it("shows them even when nothing is planned this month", () => {
    const html = renderToStaticMarkup(
      <ReportsBrief
        totals={{ ...EMPTY_BOARD, overdueOutside: 2 }}
        stuck={0}
        month="December"
        share={10}
        daysLeft={28}
      />,
    );
    expect(html).toContain('data-slot="overdue-earlier">· 2 from earlier</span>');
    expect(html).not.toContain("Nothing planned yet this month");
  });
  it("says nothing more when none are from earlier", () => {
    const html = renderToStaticMarkup(
      <ReportsBrief totals={month} stuck={0} month="December" share={10} daysLeft={28} />,
    );
    expect(html).not.toContain("overdue-earlier");
  });
});
