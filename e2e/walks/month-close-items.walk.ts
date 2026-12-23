import { expect, test } from "@playwright/test";

import { addISTDays, istDayStart, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";

/**
 * What the Owner's walk of the month close needs on staging (docs/handoff/month-close-saves-reports.md):
 * the month before last closed, then one day, one task and one deliverable of it changed since, so
 * Month close names who moved; last month open and priced, for the Owner to close. Run as `owner`
 * three times: this (both months get an amount if they need one), then `month-close` (it closes the
 * month before last by taps), then this again (the changes). Each run makes only what is missing,
 * through the Owner's own session, so the app's own rules decide.
 *
 * And for Extra work on a phone (docs/handoff/today-client-counts.md): a day off the Crew worked, which
 * the Owner counted as worked, the longest answer a note gets. Run as `staff` first (the note), then as
 * `owner` (the answer).
 */
const WHY = "WALK month close · changed after the close, for the Owner's walk";
const NOTE = "WALK month close · covered a shoot on a day off";
const thisMonth = `${todayIST().slice(0, 8)}01`;
const monthBefore = (month: string) => `${addISTDays(month, -1).slice(0, 8)}01`;
const last = monthBefore(thisMonth);
const closed = monthBefore(last);

type CloseRead = {
  closed: boolean;
  can_close: boolean;
  changed_reports: Record<"team" | "people" | "client_work", { name: string }[]> | null;
};
const read = (api: Api, month: string) => api<CloseRead>("rpc/month_close_read", { month });

const notes = (api: Api) =>
  api<{ id: string; state: string }[]>(
    `extra_work_notes?note=eq.${encodeURIComponent(NOTE)}&select=id,state`,
  );

/** A month can be closed from the first priced one on: one cycle of it gets an amount if it can't. */
async function priced(api: Api, month: string): Promise<void> {
  const now = await read(api, month);
  if (now.closed || now.can_close) return;
  const [cycle] = await api<{ id: string }[]>(
    `project_cycles?period_start=eq.${month}&select=id&limit=1`,
  );
  expect(cycle, `staging has a project with a cycle of ${month}`).toBeDefined();
  await api("rpc/billing_set_cycle_amount", { cycle_id: cycle!.id, amount: 20000 });
  expect((await read(api, month)).can_close, `${month} can be closed`).toBe(true);
}

test("a day off the Crew worked: their note, for the Owner to answer", async ({ page }, info) => {
  test.skip(process.env.WALK_ROLE !== "staff", "written as the Crew");
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
  await page.goto("/my-day");
  await hydrated(page);
  const api = await asMember(page);
  if ((await notes(api)).length > 0) return;
  // The app knows which days were off: the last one it takes, within the seven a note may go back.
  for (let back = 1; back <= 7; back += 1) {
    const work_date = addISTDays(todayIST(), -back);
    try {
      await api("rpc/extra_work_note_submit", { kind: "day_off", work_date, note: NOTE });
      break;
    } catch (error) {
      if (!/That was a working day|You already added a note/.test(String(error))) throw error;
    }
  }
  expect(await notes(api), "a day off in the last seven, with no note yet").toHaveLength(1);
});

test("a closed month with a day, a task and a deliverable changed since, and last month open", async ({
  page,
}, info) => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "made as the Owner");
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
  await page.goto("/today");
  await hydrated(page);
  const api = await asMember(page);

  for (const { id, state } of await notes(api))
    if (state === "submitted")
      await api("rpc/extra_work_note_decide", {
        note_id: id,
        decision: "grant",
        days: 1,
        mark_day_worked: true,
      });

  await priced(api, closed);
  await priced(api, last);
  // The `month-close` walk closes it by taps; the changes come after.
  if (!(await read(api, closed)).closed) return;
  // Closed before this release: its three reports are saved by a correction.
  if ((await read(api, closed)).changed_reports === null)
    await api("rpc/month_correct", { month: closed, note: "Keeping every report of this month." });

  const moved = (await read(api, closed)).changed_reports!;
  if (moved.team.length === 0) {
    const [day] = await api<{ id: string }[]>(
      `attendance_days?work_date=gte.${closed}&work_date=lt.${last}&is_day_off=is.false&state=in.(approved,corrected)&final_status=eq.present&select=id&order=work_date.desc&limit=1`,
    );
    expect(day, `staging has a worked day in ${closed}`).toBeDefined();
    await api("rpc/attendance_decide", {
      day_id: day!.id,
      decision: "correct",
      status: "absent",
      reason: WHY,
    });
  }
  if (moved.people.length === 0) {
    const [owner] = await api<{ id: string }[]>("members?role=eq.owner&select=id&limit=1");
    const [from, to] = [closed, last].map((day) => istDayStart(day).toISOString());
    const [task] = await api<{ id: string }[]>(
      `tasks?state=eq.completed&completed_at=gte.${from}&completed_at=lt.${to}&primary_owner_id=neq.${owner!.id}&archived_at=is.null&select=id&order=completed_at.desc&limit=1`,
    );
    expect(task, `staging has a task completed in ${closed}`).toBeDefined();
    await api("rpc/task_reopen", { task_id: task!.id, reason: WHY });
  }
  if (moved.client_work.length === 0) {
    const [item] = await api<{ id: string }[]>(
      `project_items?state=in.(done,approved)&planned_date=gte.${closed}&planned_date=lt.${last}&select=id&order=planned_date.desc&limit=1`,
    );
    expect(item, `staging has a deliverable of ${closed} that is done`).toBeDefined();
    await api("rpc/item_reopen", { item_id: item!.id, reason: WHY });
  }

  // As the Owner will meet them.
  await page.goto(`/reports/close/${closed.slice(0, 7)}`);
  await hydrated(page);
  await expect(page.locator('[data-slot="month-close-closed"]')).toBeVisible();
  for (const report of ["team", "people", "client_work"])
    await expect(
      page.locator(`[data-slot="month-close-report"][data-report="${report}"]`),
    ).toBeVisible();
  await page.goto(`/reports/close/${last.slice(0, 7)}`);
  await hydrated(page);
  await expect(page.locator('[data-slot="month-close"]')).toHaveAttribute("data-state", "open");
  await expect(page.locator('[data-slot="month-close-button"]')).toBeVisible();
});
