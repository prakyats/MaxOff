import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { istInstant } from "@/core/time";
import { needsYou, needsYouSummary, openByDeadline, type TaskListRow } from "@/modules/tasks";

import { OwnerTasks } from "./owner-tasks";

// The barrels carry the modules' reads; only their rows and words are used here.
vi.mock("server-only", () => ({}));

/** The Owner's Tasks page as drawn (owner, 22 Dec 2026), for what no shared test data can hold still. */
const TODAY = "2026-12-22";
const NOW = new Date(istInstant(TODAY, "12:00"));
const OWNER = { id: "owner", role: "owner" as const, coordinates: [] };
const HOURS = { ackEscalateHours: 4, ackEscalateOwnerHours: 24 };
const NAMES: Record<string, string> = {
  ravi: "Ravi Kumar",
  kiran: "Kiran Rao",
  meera: "Meera Shah",
};

type Person = { id: string; askedAt?: string; noted?: boolean };

function task(id: string, over: Partial<TaskListRow> = {}, people: Person[] = [{ id: "ravi" }]) {
  return {
    id,
    title: id,
    state: "in_progress",
    adminStep: "required",
    priority: "medium",
    dueAt: istInstant("2026-12-24", "18:00"),
    clientId: null,
    taskTypeId: "normal",
    primaryOwnerId: people[0]!.id,
    approvingAdminId: "admin",
    createdBy: "admin",
    submittedAt: null,
    createdAt: istInstant("2026-12-20", "10:00"),
    assignees: people.map(({ id: memberId, askedAt, noted = true }, index) => ({
      memberId,
      isPrimary: index === 0,
      assignedAt: askedAt ?? istInstant("2026-12-20", "10:00"),
      acknowledgedAt: noted ? istInstant("2026-12-20", "11:00") : null,
      removedAt: null,
    })),
    ...over,
  } as TaskListRow;
}

/** The page over these rows, as `page.tsx` hands it over. */
function page(rows: TaskListRow[], requests = 0): string {
  const needs = needsYou(rows, OWNER, NOW, HOURS, { toCheck: true });
  return renderToStaticMarkup(
    <OwnerTasks
      needs={needs}
      summary={needsYouSummary({ needs, toDecide: 0, links: [requests] })}
      requests={requests}
      open={openByDeadline(rows, new Set(needs.map((item) => item.row.id)))}
      shown={15}
      held={null}
      today={TODAY}
      now={NOW}
      unread={{}}
      faceOf={(id) => ({ id, name: NAMES[id] ?? "Someone", avatarFileId: null })}
    />,
  );
}

/** One task's row, its tags left out. */
function lineOf(html: string, id: string): string {
  const row = new RegExp(`<li[^>]*data-task="${id}"[^>]*>(.*?)</li>`, "s").exec(html)?.[1] ?? "";
  return (
    row
      .replace(/<svg.*?<\/svg>/gs, "")
      .replace(/<[^>]+>/g, " ")
      // The deadline's own spaces don't break; read here as plain ones.
      .replace(/\s+/g, " ")
      .trim()
  );
}

describe("the Owner's Tasks", () => {
  it("says there are no open tasks whenever there are none, also while a suggestion waits", () => {
    expect(page([])).toContain("No open tasks");
    const suggested = page([], 2);
    expect(suggested).toContain("2 suggested tasks");
    expect(suggested).toContain("No open tasks");
    expect(suggested).toContain("Give out work with New task.");
    // A task that needs the Owner is an open one.
    expect(page([task("late", { dueAt: istInstant("2026-12-20", "18:00") })])).not.toContain(
      "No open tasks",
    );
  });

  it("a task handed in whose day has gone by says it waits for its check; no other line does", () => {
    const past = istInstant("2026-12-21", "18:00");
    const html = page([
      task("handed", { state: "submitted", dueAt: past }),
      task("handed-urgent", { state: "submitted", dueAt: past, priority: "urgent" }),
      task("handed-early", { state: "submitted" }),
      task("going-on"),
    ]);
    expect(html).toContain('data-date="2026-12-21"');
    expect(lineOf(html, "handed")).toMatch(/^Due 6 pm handed , Ravi Kumar Waiting for check$/);
    expect(lineOf(html, "handed-urgent")).toMatch(/Urgent Waiting for check$/);
    expect(lineOf(html, "handed-early")).toMatch(/^Due 6 pm handed-early , Ravi Kumar$/);
    expect(lineOf(html, "going-on")).toMatch(/^Due 6 pm going-on , Ravi Kumar$/);
  });

  it("not noted: whoever has waited longest leads the row, and for how long", () => {
    const html = page([
      task("shoot", { dueAt: istInstant("2026-12-25", "18:00") }, [
        // The one who marks it done has noted it; the other two haven't, 26 h and 50 h.
        { id: "ravi" },
        { id: "kiran", askedAt: istInstant("2026-12-21", "10:00"), noted: false },
        { id: "meera", askedAt: istInstant("2026-12-20", "10:00"), noted: false },
      ]),
    ]);
    const line = lineOf(html, "shoot");
    expect(line).toContain("Meera Shah");
    expect(line).not.toContain("Ravi Kumar");
    expect(line).toContain("Not noted · 2 days");
    expect(line).toContain("Due Fri 25 Dec");
  });

  it("a shoot still to come says when it is; one that is over, its deadline", () => {
    const due = istInstant("2026-12-25", "18:00");
    const askedAt = istInstant("2026-12-20", "10:00");
    const shoot = (date: string) => ({
      date,
      startAt: istInstant(date, "14:00"),
      endAt: istInstant(date, "16:00"),
      location: "Riverside Cafe",
    });
    const html = page([
      task("tomorrow", { dueAt: due, event: shoot("2026-12-23") }, [
        { id: "ravi", askedAt, noted: false },
      ]),
      task("over", {
        state: "admin_approved",
        dueAt: istInstant("2026-12-21", "16:00"),
        event: shoot("2026-12-21"),
      }),
    ]);
    expect(lineOf(html, "tomorrow")).toContain("Tomorrow, 2 pm · due Fri 25 Dec");
    expect(lineOf(html, "over")).toMatch(/Due Mon 21 Dec.*To approve$/);
    expect(html).not.toContain("Riverside Cafe");
  });
});
