import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShowFirst } from "../components/blocks";
import { AttentionRows } from "../components/day-blocks";
import type { Risk } from "../domain/today";

/** What the page's address says (`KeptDetails`). */
const address = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(address.search),
}));
afterEach(() => {
  address.search = "";
});

/** The Owner's Attention: one card, a name and what is wrong with it (owner 22 Dec 2026). */
const TODAY = "2026-12-22";
const NOW = new Date("2026-12-22T05:50:00.000Z"); // 11:20 IST
const names: Record<string, string> = { asha: "Asha", arjun: "Arjun", kiran: "Kiran" };
const nameOf = (id: string) => names[id] ?? "Someone";
const faceOf = (id: string) =>
  names[id] ? { id, name: `${names[id]} Fullname`, avatarFileId: null } : undefined;

const late = (id: string, dueAt: string): Risk => ({
  kind: "overdue",
  taskId: id,
  title: `Task ${id}`,
  ownerId: "arjun",
  dueAt,
});

const rows = (over: Partial<Parameters<typeof AttentionRows>[0]> = {}) =>
  renderToStaticMarkup(
    <AttentionRows
      ownerId="owner"
      behind={[]}
      risks={[]}
      held={null}
      nameOf={nameOf}
      faceOf={faceOf}
      today={TODAY}
      now={NOW}
      {...over}
    />,
  );
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("AttentionRows", () => {
  it("puts the Admins behind first, then late work, then the emails held back", () => {
    const html = rows({
      behind: [{ adminId: "asha", overdue: 2 }],
      risks: [late("a", "2026-12-21T12:30:00.000Z")],
      held: { orgCap: 3, memberCap: 0 },
    });
    const order = ["Asha&#x27;s clients", "Task a", "risk-emails-held"].map((part) =>
      html.indexOf(part),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(words(html)).toContain("2 overdue");
    expect(words(html)).toContain("17 h late");
    expect(words(html)).toContain("3 emails held back today");
    // No emails held: no row for them.
    expect(rows({ held: { orgCap: 0, memberCap: 0 } })).not.toContain("risk-emails-held");
  });

  it("names whom a late task is with for a screen reader, since the row shows only their photo", () => {
    const html = rows({ risks: [late("a", "2026-12-21T12:30:00.000Z")] });
    expect(html).toContain('<span class="sr-only">, Arjun Fullname</span>');
    expect(html).toContain('title="Arjun Fullname"');
    // Whoever is the row's own title is not said again.
    const person = rows({ behind: [{ adminId: "asha", overdue: 1 }] });
    expect(person).not.toContain("sr-only");
  });

  it("opens the task, By Admin or the settings each row is about", () => {
    const html = rows({
      behind: [{ adminId: "asha", overdue: 2 }],
      risks: [late("a", "2026-12-21T12:30:00.000Z")],
      held: { orgCap: 3, memberCap: 0 },
    });
    for (const href of ["/reports/client-work?view=admin", "/tasks/a", "/settings/thresholds"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });
});

describe("ShowFirst: See all, only when it hides two or more", () => {
  const list = (count: number) =>
    renderToStaticMarkup(
      <ShowFirst
        rows={Array.from({ length: count }, (_, i) => (
          <li key={i}>row {i}</li>
        ))}
        shown={5}
        label="Issues"
        slot="rows"
      />,
    );

  it("shows six rows in full, and seven as five and a See all", () => {
    expect(list(5)).not.toContain("See all");
    expect(list(6)).not.toContain("See all");
    expect(list(7)).toContain("See all 7");
  });

  it("is folded at first, and open again on the way back to an address that says so", () => {
    expect(list(7)).not.toMatch(/<details[^>]*\sopen/);
    address.search = "all=other,rows";
    expect(list(7)).toMatch(/<details[^>]*\sopen/);
  });
});
