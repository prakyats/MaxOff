import { expect, test } from "@playwright/test";

import { assertStagingTarget, stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { addISTDays, formatIST, istDayStart, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";

/**
 * What the Owner's walk of the month close needs on staging (docs/handoff/month-close-saves-reports.md).
 * Staging's last two months were closed before this release, and a closed month never opens again. So the
 * one before last is corrected here and last month by taps in `month-close`: each then keeps its reports,
 * and one day, one task and one deliverable of last month change, so Month close names who moved. The
 * month before those two is made for the Owner to close.
 *
 * And for Extra work on a phone (docs/handoff/today-client-counts.md): a day off the Crew worked, which
 * the Owner counted as worked, the longest answer a note gets.
 *
 * Run as `staff` (the note), as `owner`, then `month-close` as `owner`, then this as `owner` again (the
 * changes). Each run makes only what is missing, and all of it through the member's own session, so the
 * app's own rules decide. The exception is the month to close: see `monthToClose`.
 */
const WHY = "WALK month close · changed after the close, for the Owner's walk";
const NOTE = "WALK month close · covered a shoot on a day off";
const thisMonth = `${todayIST().slice(0, 8)}01`;
const monthBefore = (month: string) => `${addISTDays(month, -1).slice(0, 8)}01`;
const last = monthBefore(thisMonth);
const earlier = monthBefore(last);
const toClose = monthBefore(earlier);
const nameOf = (month: string) => formatIST(istDayStart(month), "MMMM");

type Report = "team" | "people" | "client_work";
type CloseRead = {
  closed: boolean;
  can_close: boolean;
  /** Null until the month's reports are saved. */
  changed_reports: Record<Report, { name: string }[]> | null;
};
const read = (api: Api, month: string) => api<CloseRead>("rpc/month_close_read", { month });

const notes = (api: Api) =>
  api<{ id: string; state: string }[]>(
    `extra_work_notes?note=eq.${encodeURIComponent(NOTE)}&select=id,state`,
  );

test.skip(({ isMobile }) => isMobile, "made once, at the laptop width");

test("a day off the Crew worked: their note, for the Owner to answer", async ({ page }) => {
  test.skip(process.env.WALK_ROLE !== "staff", "written as the Crew");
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

/**
 * A month of the past, which the app never makes: its row and one deliverable are written with the staging
 * key, on the test project alone and named "Walk test"; the deliverable is finished and both amounts are set
 * through the app, as the Owner. Refused anywhere but staging before the first write. A second run finds the
 * two rows and adds none.
 */
async function monthToClose(api: Api): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL;
  assertStagingTarget({ base: process.env.WALK_BASE ?? "", supabaseUrl, role: "owner" });
  const { service } = stagingClients({
    supabaseUrl,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const write = async (table: string, row: Record<string, unknown>): Promise<string> => {
    const { data, error } = await service.from(table).insert(row).select("id").single();
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data as { id: string }).id;
  };

  const projects = await api<
    {
      id: string;
      org_id: string;
      name: string;
      cycles: { id: string; period_start: string | null }[];
    }[]
  >(
    "projects?recurrence=eq.monthly&state=in.(open,in_progress)&held_at=is.null&order=created_at&select=id,org_id,name,cycles:project_cycles(id,period_start)",
  );
  const tests = projects.filter(({ name }) => /^test ?\d*$/i.test(name));
  const monthOf = (project: (typeof tests)[number]) =>
    project.cycles.find(({ period_start }) => period_start === toClose)?.id;
  const project = tests.find(monthOf) ?? tests[0];
  expect(project, "staging has a running monthly project named Test, or Test1").toBeDefined();
  const { id: project_id, org_id } = project!;

  const cycle_id =
    monthOf(project!) ??
    (await write("project_cycles", {
      org_id,
      project_id,
      period_start: toClose,
      period_end: addISTDays(earlier, -1),
      label: `${formatIST(istDayStart(toClose), "MMMM yyyy")} · Walk test`,
      // Started by hand: a scheduled month would tell the client's Admin that it is ready.
      generated_by: "manual",
    }));
  const title = "Walk test deliverable";
  const [made] = await api<{ id: string; state: string }[]>(
    `project_items?cycle_id=eq.${cycle_id}&title=eq.${encodeURIComponent(title)}&select=id,state`,
  );
  const item_id =
    made?.id ??
    (await write("project_items", {
      org_id,
      project_id,
      cycle_id,
      origin_cycle_id: cycle_id,
      title,
      position: "a0",
      planned_date: `${toClose.slice(0, 8)}15`,
    }));

  if ((made?.state ?? "open") === "open") await api("rpc/item_mark_done", { item_id });
  if ((await read(api, toClose)).can_close) return;
  await api("rpc/item_value_set", { item_id, value: 20000 });
  await api("rpc/billing_set_cycle_amount", { cycle_id, amount: 20000 });
}

test.describe("for the Owner's walk", () => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "made as the Owner");

  test("the Crew's note is answered: a comp leave, and the day counts as worked", async ({
    page,
  }) => {
    const api = await asMember(page);
    for (const { id, state } of await notes(api))
      if (state === "submitted")
        await api("rpc/extra_work_note_decide", {
          note_id: id,
          decision: "grant",
          days: 1,
          mark_day_worked: true,
        });
    expect(
      (await notes(api)).map(({ state }) => state),
      "run this as `staff` first: the note",
    ).toEqual(["reviewed"]);
  });

  test(`${nameOf(earlier)} keeps every report, by a correction`, async ({ page }) => {
    const api = await asMember(page);
    const now = await read(api, earlier);
    test.skip(!now.closed, "it isn't closed");
    if (now.changed_reports === null)
      await api("rpc/month_correct", {
        month: earlier,
        note: "Keeping every report of this month.",
      });
    expect((await read(api, earlier)).changed_reports).not.toBeNull();
  });

  test(`${nameOf(toClose)} is there for the Owner to close, and Reports says so`, async ({
    page,
  }) => {
    const api = await asMember(page);
    test.skip((await read(api, toClose)).closed, "closed already");
    await monthToClose(api);
    expect((await read(api, toClose)).can_close).toBe(true);

    await page.goto("/reports");
    await hydrated(page);
    const row = page.locator('[data-slot="report-month-close"][data-state="due"]');
    await expect(row).toHaveAttribute("data-month", toClose.slice(0, 7));
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/reports/close/${toClose.slice(0, 7)}$`));
    await hydrated(page);
    await expect(page.locator('[data-slot="month-close-button"]')).toBeVisible();
  });

  /** Whether anybody has moved in a report since last month was last saved. */
  async function moved(api: Api, report: Report): Promise<boolean> {
    const { changed_reports } = await read(api, last);
    test.skip(changed_reports === null, "`month-close` saves last month's reports first, by taps");
    return changed_reports![report].length > 0;
  }

  test(`a day of ${nameOf(last)} changes after it`, async ({ page }) => {
    const api = await asMember(page);
    if (await moved(api, "team")) return;
    const { report: team } = await api<{ report: { id: string }[] }>("rpc/month_saved_report", {
      month: last,
      report: "team",
    });
    const days = await api<{ id: string; final_status: string | null }[]>(
      `attendance_days?work_date=gte.${last}&work_date=lt.${thisMonth}&is_day_off=is.false&member_id=in.(${team.map(({ id }) => id).join(",")})&select=id,final_status&order=work_date.desc`,
    );
    // A day worked, else one never decided, else one off.
    const day = ["present", null, "absent"]
      .map((status) => days.find(({ final_status }) => final_status === status))
      .find((one) => one !== undefined);
    expect(day, `staging has a working day of ${last} to change`).toBeDefined();
    await api("rpc/attendance_decide", {
      day_id: day!.id,
      decision: "correct",
      status: day!.final_status === "absent" ? "present" : "absent",
      reason: WHY,
    });
    expect(await moved(api, "team")).toBe(true);
  });

  test(`a task of ${nameOf(last)} changes after it`, async ({ page }) => {
    const api = await asMember(page);
    if (await moved(api, "people")) return;
    const [owner] = await api<{ id: string }[]>("members?role=eq.owner&select=id&limit=1");
    const [from, to] = [last, thisMonth].map((day) => istDayStart(day).toISOString());
    const done = (when: string) =>
      api<{ id: string }[]>(
        `tasks?state=eq.completed&${when}=gte.${from}&${when}=lt.${to}&primary_owner_id=neq.${owner!.id}&archived_at=is.null&select=id&order=${when}.desc&limit=1`,
      );
    // One finished in the month, else one due in it and finished later.
    const task = (await done("completed_at"))[0] ?? (await done("due_at"))[0];
    expect(task, `staging has a finished task of ${last} to reopen`).toBeDefined();
    await api("rpc/task_reopen", { task_id: task!.id, reason: WHY });
    expect(await moved(api, "people")).toBe(true);
  });

  test(`a deliverable of ${nameOf(last)} changes after it`, async ({ page }) => {
    const api = await asMember(page);
    if (await moved(api, "client_work")) return;
    const items = await api<
      {
        id: string;
        state: string;
        planned_date: string | null;
        project: { delivery_date: string | null };
        cycle: { period_end: string | null; billing: { cycle_amount: number | null } | null };
      }[]
    >(
      `project_items?state=in.(open,done,approved)&or=(planned_date.is.null,and(planned_date.gte.${last},planned_date.lt.${thisMonth}))&project.state=in.(open,in_progress)&project.held_at=is.null&select=id,state,planned_date,project:projects!inner(delivery_date),cycle:project_cycles!project_items_cycle_id_fkey(period_end,billing:cycle_billing(cycle_amount))`,
    );
    const own = items.filter(({ planned_date, cycle, project }) => {
      const day = planned_date ?? cycle.period_end ?? project.delivery_date;
      return day !== null && day >= last && day < thisMonth;
    });
    // A finished one is sent back, one with an amount first (Revenue moves too); else an open one is finished.
    const done = own.filter(({ state }) => state !== "open");
    const item = done.find(({ cycle }) => cycle.billing?.cycle_amount) ?? done[0] ?? own[0];
    expect(item, `staging has a deliverable of ${last} to change`).toBeDefined();
    if (item!.state === "open") await api("rpc/item_mark_done", { item_id: item!.id });
    else await api("rpc/item_reopen", { item_id: item!.id, reason: WHY });
    expect(await moved(api, "client_work")).toBe(true);
  });

  test(`Month close names who moved in ${nameOf(last)}`, async ({ page }) => {
    await moved(await asMember(page), "team");
    await page.goto(`/reports/close/${last.slice(0, 7)}`);
    await hydrated(page);
    for (const report of ["team", "people", "client_work"])
      await expect(
        page.locator(`[data-slot="month-close-report"][data-report="${report}"]`),
      ).toBeVisible();
  });
});
