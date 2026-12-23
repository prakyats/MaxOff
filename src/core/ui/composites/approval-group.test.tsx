import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ApprovalGroup, type ApprovalRow } from "./approval-group";
import { ApprovalListSkeleton } from "./approval-group-skeleton";

const address = { search: "" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(address.search),
}));

const rows = (count: number): ApprovalRow[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `r${i}`,
    title: `Person ${i + 1}`,
    subtitle: "Absent · Fri 18",
    approvedLabel: "Approved",
    chip: { status: "pending_review", label: "Absent (proposed)" },
  }));
const group = (props: Partial<Parameters<typeof ApprovalGroup>[0]> & { count: number }) => {
  const { count, ...rest } = props;
  return renderToStaticMarkup(
    <ApprovalGroup
      id="attendance"
      heading="Attendance"
      noun={{ one: "day", other: "days" }}
      rows={rows(count)}
      approve={() => Promise.resolve({ ok: true, data: null })}
      approveAll={() => Promise.resolve({ ok: true, data: { done: [], failed: [] } })}
      onReview={() => undefined}
      layout="list"
      {...rest}
    />,
  );
};
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const times = (html: string, part: string) => html.split(part).length - 1;
/** The solid Forest Approve buttons. */
const solid = (html: string) => (html.match(/<button[^>]*bg-approve/g) ?? []).length;

/** The Owner's Approvals (owner 22 Dec 2026, the calm rows): one line a row, long groups folded. */
describe("ApprovalGroup, the Owner's list", () => {
  it("shows the oldest three of a long group, then Show all n, counted in the heading", () => {
    const html = group({ count: 14 });
    expect(text(html)).toMatch(/^Attendance · 14 waiting Approve all… Person 1 /);
    expect(times(html, 'data-slot="approval-row"')).toBe(3);
    expect(html).toContain("Person 3");
    expect(html).not.toContain("Person 4");
    expect(text(html)).toMatch(/Show all 14$/);
  });

  it("is open in full when the link that led here names it (Today's several days absent)", () => {
    address.search = "all=attendance";
    try {
      const html = group({ count: 14 });
      expect(times(html, 'data-slot="approval-row"')).toBe(14);
      expect(html).not.toContain("approval-show-all");
      // Another group's name opens nothing here.
      address.search = "all=leave";
      expect(times(group({ count: 14 }), 'data-slot="approval-row"')).toBe(3);
      // An alert, a report and "+n more" ask for every group in full (put back 23 Dec 2026).
      address.search = "all=all";
      expect(times(group({ count: 14 }), 'data-slot="approval-row"')).toBe(14);
    } finally {
      address.search = "";
    }
  });

  it("says what the person wrote under their own row, and only there", () => {
    const [first, second] = rows(2);
    const html = group({
      count: 2,
      rows: [{ ...first!, note: "“Fever since last night”" }, second!],
    });
    expect(times(html, 'data-slot="approval-note"')).toBe(1);
    expect(text(html)).toMatch(
      /Person 1 Absent · Fri 18 “Fever since last night” Approve Person 2/,
    );
  });

  it("never folds one row alone", () => {
    const four = group({ count: 4 });
    expect(times(four, 'data-slot="approval-row"')).toBe(4);
    expect(four).not.toContain("approval-show-all");
    expect(times(group({ count: 5 }), 'data-slot="approval-row"')).toBe(3);
  });

  it("has one button a row, Approve, and nothing solid on the page", () => {
    const html = group({ count: 1 });
    expect(times(html, ">Approve<")).toBe(1);
    // One waiting: no Approve all either.
    expect(html).not.toContain("Approve all");
    expect(html).not.toContain("Review");
    expect(solid(html)).toBe(0);
    expect(solid(group({ count: 3 }))).toBe(0);
    // The state is one tap in.
    expect(html).not.toContain("(proposed)");
  });

  it("ends a row that needs its panel in ›, with no button; on Today it keeps its Review button", () => {
    const claims = (layout: "list" | "rows") =>
      renderToStaticMarkup(
        <ApprovalGroup
          id="expenses"
          heading="Expenses"
          noun={{ one: "claim", other: "claims" }}
          rows={rows(2)}
          onReview={() => undefined}
          layout={layout}
        />,
      );
    expect(claims("list")).not.toMatch(/>(Approve|Review)</);
    expect(times(claims("list"), "lucide-chevron-right")).toBe(2);
    expect(claims("rows")).not.toContain(">Approve<");
    expect(times(claims("rows"), ">Review<")).toBe(2);
    expect(claims("rows")).not.toContain("lucide-chevron-right");
  });

  it("says the kind once: in the heading here, in the row on Today, which has no heading", () => {
    expect(text(group({ count: 1, kind: "Leave" }))).not.toContain("Leave");
    const html = group({ count: 14, layout: "rows", kind: "Leave" });
    expect(times(html, 'data-slot="approval-row"')).toBe(14);
    expect(html).not.toContain("<h2");
    expect(text(html)).toContain("Leave · Absent · Fri 18");
  });
});

/** An Admin's Approvals keeps every detail in the row (owner 22 Dec 2026). */
describe("ApprovalGroup, an Admin's group", () => {
  it("has the state, Review and Approve on every row, however long, and Approve all n above", () => {
    const html = group({ count: 6, layout: "group" });
    expect(times(html, 'data-slot="approval-row"')).toBe(6);
    expect(times(html, "Absent (proposed)")).toBe(6);
    expect(times(html, ">Review<")).toBe(6);
    expect(text(html)).toMatch(/^Attendance 6 waiting Approve all 6 /);
    // The one solid button is the heading's; a single row carries it instead.
    expect(solid(html)).toBe(1);
    expect(solid(group({ count: 1, layout: "group" }))).toBe(1);
  });
});

describe("ApprovalListSkeleton", () => {
  it("draws the heading, the rows and Show all; a group that only opens has › and no button", () => {
    const list = renderToStaticMarkup(<ApprovalListSkeleton rows={3} action more />);
    expect(times(list, 'data-slot="loading-approval-row"')).toBe(3);
    expect(list).toContain("lucide-chevron-down");
    const opens = renderToStaticMarkup(<ApprovalListSkeleton rows={1} opens />);
    expect(opens).toContain("lucide-chevron-right");
    expect(opens).not.toContain("md:w-18");
  });
});
