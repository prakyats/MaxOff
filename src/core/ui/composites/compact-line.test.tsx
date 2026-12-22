import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CompactLine, RowMark } from "./compact-line";

/** The Owner's Today row: a name and the one fact that decides it (owner 22 Dec 2026). */
describe("CompactLine", () => {
  const html = (props: Parameters<typeof CompactLine>[0]) =>
    renderToStaticMarkup(<CompactLine {...props} />);
  const text = (props: Parameters<typeof CompactLine>[0]) =>
    html(props)
      .replace(/<[^>]+>/g, "")
      .replace(/\u00a0/g, " ");

  it("says the kind once when the fact starts with it", () => {
    expect(text({ kind: "Leave", title: "Meera", detail: "Leave · Thu 24 – Sat 26" })).toBe(
      "MeeraLeave · Thu 24 – Sat 26",
    );
    expect(text({ kind: "Leaving early", title: "Arjun", detail: "4:30 pm" })).toBe(
      "ArjunLeaving early · 4:30 pm",
    );
    // A kind alone has no separator after it, and a title alone has nothing after it.
    expect(text({ kind: "Leave", title: "Meera", detail: "" })).toBe("MeeraLeave");
    expect(text({ title: "5 days, all on time" })).toBe("5 days, all on time");
  });

  it("shows a wait only from a day, in words beside its dot", () => {
    const row = { title: "Meera", detail: "Leave · Thu 24" };
    expect(html({ ...row, waiting: { label: "Waiting 5 h", tone: "muted" } })).not.toContain(
      "approval-waiting",
    );
    const day = html({ ...row, waiting: { label: "Waiting 1 day", tone: "attention" } });
    expect(day).toContain('data-tone="attention"');
    expect(day).toContain("Waiting 1 day");
    // An approved row, waiting out its Undo, says so.
    expect(text({ ...row, waiting: { label: "Approved", tone: "muted" } })).toContain("Approved");
  });

  it("draws each part once: no second copy for the other width", () => {
    const out = html({
      title: "Meera",
      detail: "Leave · Thu 24 – Sat 26",
      waiting: { label: "Waiting 1 day", tone: "attention" },
      person: true,
    });
    for (const slot of ["approval-title", "approval-detail", "approval-waiting"]) {
      expect(out.split(`data-slot="${slot}"`)).toHaveLength(2);
    }
  });

  it("never cuts a refusal short, and says it politely", () => {
    const out = html({ title: "Meera", detail: "Someone decided it first.", detailError: true });
    expect(out).toContain('role="status"');
    expect(out).toContain('data-slot="approval-error"');
    // Only the title is limited to two lines.
    expect(out.split("line-clamp-2")).toHaveLength(2);
  });

  it("keeps a date span whole when the fact wraps", () => {
    expect(html({ title: "Meera", detail: "Leave · Thu 24 – Sat 26" })).toContain(
      '<span class="whitespace-nowrap">Thu 24</span>',
    );
  });

  it("puts a mark in the photo's place when a row is about no one person", () => {
    const out = html({ title: "5 days, all on time", lead: <RowMark>x</RowMark> });
    expect(out.indexOf('data-slot="row-mark"')).toBeLessThan(out.indexOf("5 days"));
    expect(out).toContain('aria-hidden="true"');
  });
});
