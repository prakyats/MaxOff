import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ApprovalRowSkeletons } from "./approval-group-skeleton";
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
    // A screen reader hears the separator too: the kind and the fact never run together.
    expect(html({ kind: "Leave", title: "Meera", detail: "Leave · Thu 24" })).not.toContain(
      "aria-hidden",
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

  it("says why a decision was not taken under the row's own fact, in full and politely", () => {
    const row = { title: "Meera", detail: "Absent · Fri 18", person: true };
    const out = html({ ...row, error: "Someone decided it first." });
    // Which day it was stays on the row.
    expect(text({ ...row, error: "Someone decided it first." })).toBe(
      "MeeraAbsent · Fri 18Someone decided it first.",
    );
    const error = out.slice(out.indexOf('data-slot="approval-error"'));
    expect(error).toContain('role="status"');
    expect(error).not.toContain("line-clamp");
    expect(html(row)).not.toContain("approval-error");
  });

  it("reads what the person wrote on a quiet line of its own, in full, above any error", () => {
    const row = { title: "Meera", detail: "31 min late · Mon 21", person: true };
    const note = "“Metro stopped at Andheri.”";
    const out = html({ ...row, note });
    expect(text({ ...row, note })).toBe(`Meera31 min late · Mon 21${note}`);
    const line = out.slice(out.indexOf('data-slot="approval-note"'));
    expect(line).toContain("text-muted-foreground");
    expect(line).not.toContain("line-clamp");
    expect(text({ ...row, note, error: "Someone decided it first." })).toBe(
      `Meera31 min late · Mon 21${note}Someone decided it first.`,
    );
    // Nothing written, no second line.
    expect(html(row)).not.toContain("approval-note");
  });

  it("lets a person's fact take the lines its day needs, a task's two", () => {
    const fact = (person: boolean) =>
      html({ title: "x", detail: "Half day · comp (afternoon off) · Wed 30 Dec", person })
        .split('data-slot="approval-detail"')[0]!
        .split("<span")
        .at(-2);
    expect(fact(true)).toContain("line-clamp-4");
    expect(fact(false)).toContain("line-clamp-2");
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

/** A loading row takes the row's own lines where the page knows its words (X5; 22 Dec 2026). */
describe("ApprovalRowSkeletons", () => {
  const html = (props: Parameters<typeof ApprovalRowSkeletons>[0]) =>
    renderToStaticMarkup(<>{ApprovalRowSkeletons(props)}</>);

  it("draws a number of rows for a loading screen, with no words", () => {
    const out = html({ rows: 2, avatars: true });
    expect(out.split('data-slot="loading-approval-row"')).toHaveLength(3);
    expect(out.replace(/<[^>]+>/g, "")).toBe("");
  });

  it("holds each row's own words and its button's, hidden from everyone", () => {
    const words = {
      title: "A reel with a name so long that it wraps on a phone",
      detail: "Due today, 6 pm",
      waiting: { label: "Waiting 1 day", tone: "attention" as const },
    };
    const out = html({ rows: [{ ...words, button: "Approve" }], avatars: true });
    // The very same line the row will draw, so it wraps in the same places.
    const line = renderToStaticMarkup(<CompactLine {...words} />);
    expect(out).toContain(line.slice(line.indexOf('data-slot="approval-title"')));
    expect(out).toContain(">Approve</span>");
    expect(out).toContain("**:text-transparent!");
    expect(out.startsWith('<li aria-hidden="true"')).toBe(true);
  });
});
