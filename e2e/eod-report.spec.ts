import type { TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  pageLive,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { addISTDays, formatIST, istDayStart, istInstant, todayIST } from "../src/core/time";

/**
 * The end-of-day report (6.5; Kickoff 6 decisions 16–18; WORKFLOWS §8a): Reports → End of day
 * lists today (live, so far) and yesterday (live until the End-day cutoff, then its saved row),
 * then the saved history; a day's report shows attendance, decisions, tasks, approvals and
 * tomorrow's events, never money. The job that saves a day runs in pg_cron, not in this stack
 * (pgTAP 64 proves it), so the saved path is checked with a row the spec writes itself. The Owner
 * only (`reports.all`); on an installed phone the list is a drill-down from Reports and a report
 * from the list (ARCHITECTURE §14.2 b, k), checked at 375 and 430px.
 */

const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** A past date of this project's own, so the parallel projects never write the same row. */
function savedDate(info: TestInfo): string {
  const offset = { desktop: 20, mobile: 21, "mobile-lg": 22 }[info.project.name] ?? 23;
  return addISTDays(todayIST(), -offset);
}

const KIRAN = "10000000-0000-4000-8000-000000000003";

/** A saved report as the job writes it: counts, names, times and titles, no amount anywhere. */
function savedReport(date: string) {
  return {
    date,
    day_off: { holiday: null, weekly_off: false },
    attendance: {
      counts: {
        present: 1,
        on_leave: 0,
        absent: 0,
        proposed_absent: 0,
        waiting: 0,
        end_not_recorded: 1,
        overtime: 0,
      },
      people: [
        {
          member_id: KIRAN,
          name: "Local Staff",
          status: "present",
          waiting: false,
          proposed: false,
          started_at: istInstant(date, "09:30"),
          ended_at: null,
          end_not_recorded: true,
          overtime: false,
          overtime_reason: null,
        },
      ],
    },
    decisions: {
      attendance: 1,
      leave: { approved: 0, rejected: 0 },
      comp_leave: { granted: 0, revoked: 0, reviewed: 0 },
      expense_claims: 2,
    },
    tasks: {
      completed: { count: 0, freelance: 0, more: 0, items: [] },
      handed_in: { count: 0, freelance: 0, more: 0, items: [] },
      overdue: { count: 0, freelance: 0, more: 0, items: [] },
      cancelled: { count: 0, freelance: 0, more: 0, items: [] },
      created: { count: 0, freelance: 0, more: 0, items: [] },
    },
    approvals: [],
    tomorrow: { date: addISTDays(date, 1), events: [] },
  };
}

async function writeSavedReport(date: string, strip?: Record<string, number>): Promise<void> {
  await serviceDelete(`eod_reports?report_date=eq.${date}`);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await serviceInsert("eod_reports", {
    org_id: org?.id,
    report_date: date,
    data: strip ? { ...savedReport(date), version: 2, strip } : savedReport(date),
    generated_at: istInstant(addISTDays(date, 1), "05:00"),
  });
}

test.describe("Reports → End of day, as the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("lists today live and yesterday, opens today's report live, and a saved day as saved", async ({
    page,
  }, info) => {
    const date = savedDate(info);
    await writeSavedReport(date);
    try {
      await page.goto("/reports");
      await pageLive(page);
      await page.locator('[data-slot="report-link"]').filter({ hasText: "End of day" }).click();
      await expect(page).toHaveURL(/\/reports\/end-of-day$/);
      await expect(pageHeader(page)).toContainText("End of day");
      const today = page.locator(`[data-slot="eod-list-row"][data-date="${todayIST()}"]`);
      await expect(today).toContainText("Today");
      await expect(today).toContainText("Live");
      const yesterday = page.locator(
        `[data-slot="eod-list-row"][data-date="${addISTDays(todayIST(), -1)}"]`,
      );
      await expect(yesterday).toContainText("Yesterday");
      await expect(yesterday).toHaveAttribute("data-state", /yesterday_live|saved|missing/);
      // v3.13: the saved day is a cell in its month's calendar (reached through the month arrows).
      const month = date.slice(0, 7);
      if (month !== todayIST().slice(0, 7)) {
        await page.goto(`/reports/end-of-day?month=${month}`);
        await hydrated(page);
      }
      const saved = page.locator(`[data-slot="eod-day"][data-date="${date}"]`);
      await expect(saved).toHaveAttribute("data-state", "saved");
      await page.goto("/reports/end-of-day");
      await pageLive(page);

      // Today, live: the note, the attendance line, no money anywhere.
      await today.click();
      await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
      // As drawn (owner's walk, 10 Dec 2026): the date only; the note says it is live.
      await expect(page.locator('[data-slot="eod-date"]')).toHaveText(
        formatIST(istDayStart(todayIST()), "EEE d MMM yyyy"),
      );
      await expect(page.locator('[data-slot="eod-live-note"]')).toContainText("Live");
      await expect(
        page.locator('[data-slot="eod-attendance-line"], [data-slot="eod-quiet"]').first(),
      ).toBeVisible();
      expect(await page.locator("main").textContent()).not.toMatch(/₹|\d+\.\d{2}\b/);

      // A saved day shows its row as written: never recomputed, never money.
      await page.goto(`/reports/end-of-day/${date}`);
      await expect(page.locator('[data-slot="eod-live-note"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="eod-saved-note"]')).toContainText("Saved");
      await expect(page.locator('[data-slot="eod-attendance-line"]')).toContainText(
        "1 present · 0 on leave · 0 absent · 1 end not recorded",
      );
      // Owner, 10 Dec 2026: each row opens its details in a sheet; back closes the sheet only.
      await hydrated(page);
      await page.locator('[data-slot="eod-attendance-row"]').click();
      const people = page.locator('[data-slot="eod-attendance-row-sheet"]');
      const person = people.locator('[data-slot="eod-person"]').filter({ hasText: "Local Staff" });
      await expect(person).toContainText("Started 9:30 am");
      await expect(person).toContainText("End of day not recorded");
      await page.goBack();
      await expect(people).toHaveCount(0);
      await page.locator('[data-slot="eod-decisions-row"]').click();
      await expect(
        page.locator('[data-slot="eod-decisions-row-sheet"] [data-slot="eod-decision-lines"]'),
      ).toContainText("2 expense claims decided");
      await page.goBack();
      expect(await page.locator("main").textContent()).not.toMatch(/₹|\d+\.\d{2}\b/);

      // A day that has not come.
      await page.goto(`/reports/end-of-day/${addISTDays(todayIST(), 3)}`);
      await expect(page.getByText("That day hasn't come yet")).toBeVisible();
    } finally {
      await serviceDelete(`eod_reports?report_date=eq.${date}`);
    }
  });

  // v7.2 (owner, 23 Dec 2026: a saved report is "kept, and marked Late cleared").
  test("a Late cleared after the report was saved: marked there, and the saved row stays as it was", async ({
    page,
  }, info) => {
    const date = addISTDays(savedDate(info), -10);
    const memberId = await memberIdOf(`reach-staff-${info.project.name}@maxoff.local`);
    const attendance = savedReport(date).attendance;
    const late = {
      ...attendance.people[0]!,
      started_at: istInstant(date, "10:31"),
      end_not_recorded: false,
      late_minutes: 31,
    };
    const data = {
      ...savedReport(date),
      attendance: {
        counts: { ...attendance.counts, in: 2, late: 2, end_not_recorded: 0 },
        people: [
          { ...late, name: "Meera Late", late_reason: "Traffic at the bridge" },
          { ...late, name: "Ravi Signal", member_id: memberId, late_reason: "No network" },
        ],
      },
    };
    const line = page.locator('[data-slot="eod-attendance-line"]');
    // This day alone: `reachability.spec` signs in as the same person.
    const clear = async () => {
      const own = `attendance_days?member_id=eq.${memberId}&work_date=eq.${date}`;
      for (const { id } of await serviceSelect<{ id: string }>(`${own}&select=id`)) {
        await serviceDelete(`attendance_events?attendance_day_id=eq.${id}`);
      }
      await serviceDelete(own);
    };
    await clear();
    await writeSavedReport(date);
    try {
      await serviceUpdate(`eod_reports?report_date=eq.${date}`, { data });
      const [before] = await serviceSelect<object>(`eod_reports?report_date=eq.${date}`);
      const day = await serviceInsert<{ id: string }>("attendance_days", {
        member_id: memberId,
        work_date: date,
        is_day_off: false,
        state: "pending_review",
        submitted_choice: "present",
        started_at: istInstant(date, "10:31"),
        late_minutes: 31,
        late_reason: "No network",
        offline_tried_at: istInstant(date, "10:04"),
        offline_clock_off_seconds: 0,
        offline_in_time: true,
      });
      await page.goto(`/reports/end-of-day/${date}`);
      await expect(line).toHaveText("In 2 · 2 late (Meera Late, 10:31 am; Ravi Signal, 10:31 am)");

      await rpcAs(USERS.owner.email, USERS.owner.password, "attendance_clear_late", {
        day_id: day.id,
      });
      await page.reload();
      await pageLive(page);
      await expect(line).toHaveText(
        "In 2 · 1 late (Meera Late, 10:31 am) · 1 Late cleared (Ravi Signal)",
      );
      await expect(page.locator('[data-slot="eod-saved-note"]')).toContainText("Saved");
      await page.locator('[data-slot="eod-attendance-row"]').click();
      const people = page.locator('[data-slot="eod-attendance-row-sheet"]');
      const person = (name: string) =>
        people.locator('[data-slot="eod-person"]').filter({ hasText: name });
      await expect(person("Ravi Signal")).toContainText("Late cleared, was 31 min: “No network”");
      await expect(person("Meera Late")).toContainText("Late 31 min: “Traffic at the bridge”");
      await expect(person("Meera Late")).not.toContainText("cleared");
      await page.goBack();
      await expect(people).toHaveCount(0);
      expect(await serviceSelect(`eod_reports?report_date=eq.${date}`), "never rewritten").toEqual([
        before,
      ]);
    } finally {
      await clear();
      await serviceDelete(`eod_reports?report_date=eq.${date}`);
    }
  });

  test("today's report has the Client work section: an item done today under its Admin", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the 375 and desktop runs cover it");
    const client = `EOD client work (${info.project.name})`;
    const title = `EOD reel (${info.project.name})`;
    await removeClientFixture(client);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const row = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name: client,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: row.id });
    const projectId = await rpcAs<string>(
      USERS.admin.email,
      USERS.admin.password,
      "project_create",
      {
        client_id: row.id,
        name: "EOD reels",
        recurrence: "monthly",
        stages: [],
        items: [title],
      },
    );
    const [item] = await serviceSelect<{ id: string }>(
      `project_items?project_id=eq.${projectId}&select=id`,
    );
    await rpcAs(USERS.admin.email, USERS.admin.password, "item_mark_done", { item_id: item!.id });
    try {
      await page.goto(`/reports/end-of-day/${todayIST()}`);
      await hydrated(page);
      const section = page.locator('[data-slot="eod-client-work"]');
      await expect(section).toBeVisible();
      // v3.1: one row per Admin with the By Admin status; its deliverables open in a sheet.
      const row = section
        .locator('[data-slot="eod-client-admin"]')
        .filter({ hasText: "Local Admin" });
      await expect(row.locator('[data-slot="pace-status"]')).toBeVisible();
      await expect(row.locator('[data-slot="eod-client-admin-line"]')).toContainText(
        /\d+ done · \d+ overdue/,
      );
      await expect(row.locator('[data-slot="eod-admin-bar"]')).toBeVisible();
      const item = page
        .locator('[data-slot="eod-client-admin-sheet"] [data-slot="eod-client-item"]')
        .filter({ hasText: title });
      await expect(item).toHaveCount(0);
      await row.click();
      await expect(item).toBeVisible();
      expect(await section.textContent()).not.toMatch(/₹|\d+\.\d{2}\b/);
    } finally {
      await removeClientFixture(client);
    }
  });

  test("v3.1: the strip, one row each, no Approved group, and every target at least 44 px", async ({
    page,
  }) => {
    await page.goto(`/reports/end-of-day/${todayIST()}`);
    await hydrated(page);
    // The report streams in after the shell is live, and React parks it in a hidden copy outside
    // `main` before it takes the loading screen's place: until then the strip's words are found
    // and none of its rows are (CI: 3, 19 and 22 Dec 2026).
    await expectSettled(page);
    const strip = page.locator('main [data-slot="eod-strip"]');
    if ((await strip.count()) === 0) {
      await expect(page.locator('main [data-slot="eod-quiet"]')).toBeVisible();
      return;
    }
    await expect(strip).toBeVisible();
    for (const label of [
      "Deliverables done",
      "Overdue now",
      "Tasks completed",
      "Waiting in Approvals",
    ]) {
      await expect(strip).toContainText(label);
    }
    await expect(page.locator("main")).not.toContainText("Approved ·");
    // No accidental taps (spec rule 6): every row, tile and fold is at least 44 px tall.
    const targets = page.locator(
      'main [data-slot^="eod-strip-"], main [data-slot="eod-report"] button[data-slot]',
    );
    const count = await targets.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      const box = await targets.nth(i).boundingBox();
      if (box) expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("installed: Reports → End of day → a day's report, one back each", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await hydrated(page);
    await page.locator('[data-slot="report-link"]').filter({ hasText: "End of day" }).click();
    await expect(page).toHaveURL(/\/reports\/end-of-day$/);
    await hydrated(page);
    await page.locator(`[data-slot="eod-list-row"][data-date="${todayIST()}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
    await expectSettled(page);
    // Owner, 10 Dec 2026: a row opens a sheet; back closes only the sheet, then leaves the day.
    const row = page.locator('[data-slot="eod-report"] button[data-slot]').first();
    if ((await row.count()) > 0) {
      await row.click();
      const sheet = page.locator('[data-slot$="-row-sheet"], [data-slot="eod-client-admin-sheet"]');
      await expect(sheet).toBeVisible();
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
    }
    await expectBackStack(page, [{ url: /\/reports\/end-of-day$/ }, { url: /\/reports$/ }]);
    // The on-screen back control (§14.2 k) goes back too, adding nothing: reached the same way
    // (a `goto` here would open the day with /reports beneath it, and the control rightly goes
    // back to the entry beneath, /reports, as a full document load).
    await hydrated(page);
    await page.locator('[data-slot="report-link"]').filter({ hasText: "End of day" }).click();
    await expect(page).toHaveURL(/\/reports\/end-of-day$/);
    await hydrated(page);
    await page.locator(`[data-slot="eod-list-row"][data-date="${todayIST()}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
    await hydrated(page);
    await page.locator('[data-slot="page-back"]:visible').click();
    await expect(page).toHaveURL(/\/reports\/end-of-day$/);
    await expectBackStack(page, [{ url: /\/reports$/ }]);
  });

  test("installed: the day arrows step a day and add no history; no day after today", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await hydrated(page);
    await page.goto("/reports/end-of-day");
    await hydrated(page);
    await page.locator(`[data-slot="eod-list-row"][data-date="${todayIST()}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
    await hydrated(page);
    const arrows = page.locator('[data-slot="eod-day-arrows"]');
    await expect(arrows.getByRole("button", { name: "Next day" })).toBeDisabled();
    const previous = arrows.getByRole("link", { name: "Previous day" });
    expect((await previous.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await previous.click();
    await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${addISTDays(todayIST(), -1)}$`));
    await hydrated(page);
    await arrows.getByRole("link", { name: "Next day" }).click();
    await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${todayIST()}$`));
    await hydrated(page);
    await expectBackStack(page, [{ url: /\/reports\/end-of-day$/ }, { url: /\/reports$/ }]);
  });
});

test.describe("v3.13 End of day: the month calendar", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** A past date of this project's own for the strip day (apart from `savedDate`'s). */
  const stripDate = (info: TestInfo) =>
    addISTDays(
      todayIST(),
      -({ desktop: 30, mobile: 31, "mobile-lg": 32 }[info.project.name] ?? 33),
    );

  test("a saved day shows its three bars, cells are 44 px with 12 px text, the pace card reads", async ({
    page,
  }, info) => {
    const date = stripDate(info);
    await writeSavedReport(date, {
      deliverables_done: 3,
      tasks_completed: 6,
      overdue_now: 2,
      wait_for_you: 1,
    });
    try {
      await page.goto(`/reports/end-of-day?month=${date.slice(0, 7)}`);
      await hydrated(page);
      const cell = page.locator(`[data-slot="eod-day"][data-date="${date}"]`);
      // A day off has no bars; the fixture's day_off says working, so the bars show.
      await expect(cell).toHaveAttribute(
        "aria-label",
        /3 deliverables done, 6 tasks completed, 2 overdue at close$/,
      );
      // Measured once it is shown (a box is null while the cell is not yet visible: run 48057384040).
      await expect(cell).toBeVisible();
      const box = await cell.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      const size = await cell
        .locator("span")
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(12);
      await expect(page.locator('[data-slot="eod-pace"]')).toContainText("Deliverables done a day");
      await expect(page.locator("main")).not.toContainText("₹");
      await cell.click();
      await expect(page).toHaveURL(new RegExp(`/reports/end-of-day/${date}$`));
    } finally {
      await serviceDelete(`eod_reports?report_date=eq.${date}`);
    }
  });

  test("installed: the month arrows add no history; back leaves End of day", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await hydrated(page);
    await page.locator('[data-slot="report-link"]').filter({ hasText: "End of day" }).click();
    await expect(page).toHaveURL(/\/reports\/end-of-day$/);
    await expectSettled(page);
    const previous = page.getByRole("link", { name: "Previous month" });
    if ((await previous.count()) === 0) {
      // No saved month before this one on this stack: the arrow is disabled, nothing to page.
      await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();
      return;
    }
    await previous.click();
    await expect(page).toHaveURL(/\/reports\/end-of-day\?month=\d{4}-\d{2}$/);
    await page.getByRole("link", { name: "Next month" }).click();
    await expect(page).toHaveURL(/\/reports\/end-of-day$/);
    await previous.click();
    await expect(page).toHaveURL(/\?month=/);
    // One back: Reports, not the months paged through (§14.2: a view control adds no history).
    await expectBackStack(page, [{ url: /\/reports$/ }]);
  });
});

for (const role of ["admin", "staff"] as const) {
  test.describe(`Reports → End of day, as ${role === "staff" ? "Crew" : "an Admin"}`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("is not theirs to open", async ({ page }) => {
      await page.goto("/reports/end-of-day");
      await expect(page).toHaveURL(/\/forbidden(\?|$)/);
      await page.goto(`/reports/end-of-day/${todayIST()}`);
      await expect(page).toHaveURL(/\/forbidden(\?|$)/);
    });
  });
}
