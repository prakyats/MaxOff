import type { Locator, Page, Route } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  admin,
  approvalRow,
  at,
  away,
  calmTeam,
  clearApprovals,
  clientName,
  emailOf,
  expectSteady,
  fact,
  handedIn,
  hoursAgo,
  ids,
  isPhone,
  late,
  makeTask,
  openToday,
  owner,
  PASSWORD,
  PEOPLE,
  type Person,
  PREFIX,
  reviewSheet,
  tab,
  tapAndBack,
  today,
} from "./calm-day";
import {
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
} from "./helpers";
import { addISTDays, formatShortDay, systemClock } from "../src/core/time";
import { dayHours, hhmm } from "./working-hours-day";

/**
 * The calm Today (owner 22 Dec 2026): the Owner's rows are a name and one fact, an Admin's a name,
 * when and who, and the Crew's My Day everything they need. **Whatever a row no longer says is one tap
 * in, and Back returns to the same place**: every such tap is made here, for the three roles, at 1280,
 * 375 and 430 px (installed on the phones), with what opens checked for the fact itself, never only
 * for the address.
 *
 * It runs in the working-hours projects (playwright.config.ts `WORKING_HOURS_SPECS`: alone, one test
 * at a time, each width on its own database in CI): the Owner's Today is shared, five rows at most, so
 * beside other specs a row could be behind "+n more"; and a late start needs the organisation's hours
 * on. Each project adds three people and a client of its own and removes them again.
 */

calmTeam();

/**
 * Whatever leads under Tasks is fetched ahead only after the bar's own Tasks (`tab-prefetch-gate.ts`): sent
 * before it, "+2 more of your own tasks" changed the name the service worker keeps the Tasks outline under,
 * and the first tap on Tasks after a cold opening waited for it (24 Dec 2026). The bar's fetch is held here.
 */
async function expectTasksFirst(first: Page): Promise<void> {
  // A window of its own, with no service worker: that would answer the fetches before they can be held.
  const context = await first
    .context()
    .browser()!
    .newContext({
      storageState: await first.context().storageState(),
      viewport: first.viewportSize(),
      baseURL: new URL(first.url()).origin,
      serviceWorkers: "block",
    });
  const page = await context.newPage();
  const sent: string[] = [];
  const held: Route[] = [];
  await page.route("**/tasks**", (route) => {
    const headers = route.request().headers();
    const ahead = headers["next-router-prefetch"] ?? headers["next-router-segment-prefetch"];
    if (!ahead) return route.fallback();
    const { pathname } = new URL(route.request().url());
    sent.push(pathname);
    if (pathname === "/tasks" && held.length === 0) held.push(route);
    else return route.fallback();
  });
  await page.goto(first.url());
  await expect.poll(() => sent.includes("/tasks"), "the bar's Tasks is asked for").toBe(true);
  await page.locator('[data-slot="today-see-all-my-tasks"]').scrollIntoViewIfNeeded();
  // Long enough for every row on the screen to have asked, had it not waited.
  await page.waitForTimeout(1_000);
  expect(sent.filter((path) => path.startsWith("/tasks/"))).toEqual([]);
  for (const route of held) await route.fallback();
  await expect.poll(() => sent.includes("/tasks/all"), "then it goes").toBe(true);
  await context.close();
}

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("people's rows: a first name and what decides it; the rest is one tap in", async ({
    page,
  }, info) => {
    await clearApprovals();
    // The hours around the run's own clock: Anika starts late, then asks to leave early.
    const now = new Date(systemClock().getTime() + 330 * 60_000);
    const hours = dayHours(now.getUTCHours() * 60 + now.getUTCMinutes(), 40, 120);
    await serviceUpdate("org_settings?org_id=not.is.null", {
      working_hours_on: true,
      work_start_time: hhmm(hours.start),
      work_end_time: hhmm(hours.end),
      late_grace_minutes: hours.grace,
    });
    const anika = emailOf(info, "anika");
    await rpcAs(anika, PASSWORD, "attendance_start_day", {});
    await rpcAs(anika, PASSWORD, "attendance_late_reason", { reason: "Flat tyre on the bridge" });
    await rpcAs(anika, PASSWORD, "attendance_ask_leave_early", {
      reason: "Taking my brother to the airport",
    });
    await serviceInsert("attendance_days", {
      member_id: ids.bhavin,
      work_date: addISTDays(today, -2),
      state: "pending_review",
      final_status: "absent",
      proposed_by_system: true,
    });
    await rpcAs(emailOf(info, "chitra"), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: addISTDays(today, 20),
      end_date: addISTDays(today, 22),
      reason: "A family function out of town",
    });
    const [category] = await serviceSelect<{ id: string; name: string }>(
      "list_items?list_key=eq.expense_category&archived_at=is.null&select=id,name&order=position&limit=1",
    );
    await rpcAs(emailOf(info, "bhavin"), PASSWORD, "expense_claim_submit", {
      expense_date: addISTDays(today, -1),
      amount: 385,
      category_id: category!.id,
      note: "Cab to the venue and back",
    });

    await openToday(page, info);
    const rows = page.locator('[data-slot="today-approval-rows"] > li');
    await expect(rows).toHaveCount(5);
    await expectSteady(page, "today-approval-rows");

    // Leaving early: when, and why, beside its Approve (put back 23 Dec 2026).
    const early = rows.filter({
      has: page.locator('[data-slot="approval-kind"]', { hasText: "Leaving early" }),
    });
    await expect(early.locator('[data-slot="approval-title"]')).toHaveText("Anika");
    expect(await fact(early)).toMatch(
      /^Leaving early · \d{1,2}(:\d{2})? (am|pm) · “Taking my brother to the airport”$/,
    );
    await tapAndBack(page, early.locator('[data-slot="approval-row-open"]'), {
      opens: /\/approvals#early-leave$/,
      shows: async () => {
        await expect(page.locator("main")).toContainText("Taking my brother to the airport");
      },
    });

    // Anika's late start: the time. The rest of the day is in its panel.
    const day = rows.filter({ hasText: "started" });
    await expect(day.locator('[data-slot="approval-title"]')).toHaveText("Anika");
    const started = await fact(day);
    expect(started).toMatch(/^Present · started \d{1,2}(:\d{2})? (am|pm)$/);
    await tapAndBack(page, day.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        // The whole name and day: what was chosen, when it started, the comp leave.
        for (const [label, value] of [
          [`${PEOPLE.anika} chose`, "Present"],
          ["Started", started.replace("Present · started ", "")],
          ["Comp leave", "None"],
        ] as const) {
          const line = reviewSheet(page)
            .locator("dt", { hasText: label })
            .locator("xpath=following-sibling::dd[1]");
          await expect(line, label).toHaveText(value);
        }
      },
    });

    // A proposed absence: which day. Whole name, week and Correct are in its panel.
    const absent = rows.filter({ hasText: "Absent (proposed)" });
    expect(await fact(absent)).toBe(
      `Absent (proposed) · ${formatShortDay(addISTDays(today, -2), today)}`,
    );
    await tapAndBack(page, absent.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText(PEOPLE.bhavin);
        await expect(reviewSheet(page).getByRole("button", { name: "Correct…" })).toBeVisible();
      },
    });

    // Leave: the dates. The reason is in its panel.
    const leave = approvalRow(page, "Chitra");
    await expect(leave.locator('[data-slot="approval-title"]')).toHaveText("Chitra");
    expect(await fact(leave)).toMatch(/^Leave · [A-Z][a-z]{2} \d/);
    await expect(leave).not.toContainText("family function");
    await tapAndBack(page, leave.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText("A family function out of town");
        await expect(reviewSheet(page)).toContainText(PEOPLE.chitra);
      },
    });

    // An expense: how much, what for, the day it was spent and that it has no receipt. What it was is
    // in its panel.
    const claim = rows.filter({ hasText: "₹385" });
    expect(await fact(claim)).toBe(
      `Expense · ₹385 · ${category!.name} · ${formatShortDay(addISTDays(today, -1), today)} · No receipt`,
    );
    await expect(claim).not.toContainText("Cab");
    await tapAndBack(page, claim.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText("Cab to the venue and back");
        await expect(reviewSheet(page)).toContainText("Spent on");
      },
    });

    // Attendance: how many are late or didn't start. Who, and why, is one tap in.
    await tapAndBack(page, page.locator('[data-slot="today-attendance-row"] a'), {
      opens: /\/today\/people$/,
      shows: async () => {
        // By their id: the row says the first name (owner 23 Dec 2026).
        const anikas = page.locator(`[data-slot="people-board"] li[data-member="${ids.anika}"]`);
        await expect(anikas).toContainText(/^A.*Anika.*Late \d/);
      },
    });
    await expectNoHorizontalScroll(page);
    await clearApprovals();
  });

  test("a leave's day always shows beside its Approve, however long its words, on a 360 px phone too", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "a phone's width");
    await clearApprovals();
    const day = addISTDays(today, 40);
    const half = (who: Person, more: Record<string, unknown>) =>
      serviceInsert<{ id: string }>("leave_requests", {
        member_id: ids[who],
        type: "half_day",
        state: "submitted",
        start_date: day,
        end_date: day,
        source: "form",
        ...more,
      });
    // The longest words a leave row has: a split day, a comp half day, and a change to one.
    const pair = crypto.randomUUID();
    await half("anika", { half: "afternoon", credit_days: 0.5, pair_id: pair });
    await half("anika", { half: "morning", pair_id: pair });
    await half("bhavin", { half: "afternoon", credit_days: 0.5 });
    const original = await serviceInsert<{ id: string }>("leave_requests", {
      member_id: ids.chitra,
      type: "leave",
      state: "approved",
      start_date: day,
      end_date: day,
      source: "form",
      decided_at: systemClock().toISOString(),
      decided_by: await memberIdOf(owner.email),
    });
    await half("chitra", { half: "afternoon", credit_days: 0.5, supersedes_id: original.id });
    try {
      await page.setViewportSize({ width: 360, height: 740 });
      await openToday(page, info);
      for (const [name, what] of [
        ["Anika", "½ comp (afternoon) + ½ leave"],
        ["Bhavin", "Half day · comp (afternoon off)"],
        ["Chitra", "Change to half day · comp (afternoon off)"],
      ] as const) {
        const row = approvalRow(page, name);
        expect(await fact(row)).toBe(`Leave · ${what} · ${formatShortDay(day, today)}`);
        // Every line of it on screen: nothing behind an ellipsis.
        expect(
          await row
            .locator('[data-slot="approval-detail"]')
            .evaluate((el) => el.parentElement!.scrollHeight - el.parentElement!.clientHeight),
          `${name}'s words are whole`,
        ).toBeLessThanOrEqual(1);
        await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
      }
      await expectNoHorizontalScroll(page);
    } finally {
      await serviceDelete(
        `leave_requests?member_id=in.(${ids.anika},${ids.bhavin},${ids.chitra})&state=eq.submitted`,
      );
    }
  });

  test("tasks: the name and the deadline; who handed it in, their note and the place are in the panel and the task", async ({
    page,
  }, info) => {
    await clearApprovals();
    const headshots = await makeTask("portraits at the library", [ids.anika], at(3, "18:00"), {
      client_id: ids.client,
      event_date: addISTDays(today, 3),
      event_start_at: at(3, "15:00"),
      event_end_at: at(3, "17:00"),
      location: "Garden Lane, first floor",
    });
    await handedIn(info, headshots, "anika", "Every portrait, in two crops.");
    await makeTask("plan the January shoots", [await memberIdOf(owner.email)], at(0, "23:59"), {
      by: "owner",
      description: "Which clients first, and who edits.",
    });
    await serviceInsert("attendance_days", {
      member_id: ids.chitra,
      work_date: addISTDays(today, -1),
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: at(-1, "14:05"),
      started_at: at(-1, "14:05"),
    });

    await openToday(page, info);
    // An earlier day still waiting: which day, and when they started (put back 23 Dec 2026).
    expect(await fact(approvalRow(page, "Chitra"))).toBe(
      `Present · ${formatShortDay(addISTDays(today, -1), today)}, started 2:05 pm`,
    );
    const task = approvalRow(page, `${PREFIX}portraits at the library`);
    expect(await fact(task)).toMatch(/^Due [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/);
    await expect(task).not.toContainText(/Admin|Garden Lane|Calm Lantern/);
    await expectSteady(page, "today-approval-rows");
    await tapAndBack(page, task.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText("Admin approved · needs you");
        await expect(reviewSheet(page)).toContainText(new RegExp(`Handed in\\s*${PEOPLE.anika}, `));
        await expect(reviewSheet(page)).toContainText("Every portrait, in two crops.");
      },
    });
    // The place and the client, on the task itself, from the panel; Back returns to Today.
    await task.locator('[data-slot="approval-row-open"]').click();
    await reviewSheet(page).getByRole("link", { name: "Open the task" }).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${headshots}$`));
    await expect(page.locator("main")).toContainText("Garden Lane, first floor");
    await expect(page.locator("main")).toContainText(clientName(info));
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await hydrated(page);
    if (await reviewSheet(page).isVisible()) await page.goBack();
    await expect(page).toHaveURL(/\/today$/);

    // The Owner's own task: its name and when; the brief is on its page.
    const own = page.locator('[data-slot="today-my-task-row"]').filter({ hasText: "plan the" });
    await expect(own.locator('[data-slot="approval-detail"]')).toHaveText("Due today, 11:59 pm");
    await tapAndBack(page, own.getByRole("link"), {
      opens: /\/tasks\/[0-9a-f-]+$/,
      shows: async () => {
        await expect(page.locator("main")).toContainText("Which clients first, and who edits.");
      },
    });
    await clearApprovals();
  });

  test("Attention: a name and what is wrong, and who has not noted it; the rest is one tap in", async ({
    page,
  }, info) => {
    await clearApprovals();
    // The hourly job marks everyone it can't reach, at whatever minute this runs: marked now, the list is
    // as long at the end as at the start.
    await serviceRest("rpc/reachability_check", { method: "POST", body: "{}" });
    const grade = await makeTask("colour grade the intro", [ids.bhavin], at(3, "18:00"), {
      client_id: ids.client,
    });
    await late(grade, 1);
    // Two more late ones, so Attention is long enough to fold: the emails' line must not go with it.
    for (const title of ["sort the raw files", "name the folders"]) {
      await late(await makeTask(title, [ids.bhavin], at(3, "18:00")), 1);
    }
    // Not noted past the Owner's escalation (its clock starts at the later of the two moments).
    const [settings] = await serviceSelect<{ ack_escalate_owner_hours: number }>(
      "org_settings?select=ack_escalate_owner_hours",
    );
    const long = hoursAgo((settings?.ack_escalate_owner_hours ?? 72) + 2);
    const quiet = await makeTask("label the drives", [ids.anika, ids.bhavin], at(4, "18:00"), {
      noted: false,
    });
    await serviceUpdate(`task_assignees?task_id=eq.${quiet}`, { assigned_at: long });
    await serviceUpdate(`task_reminder_arms?task_id=eq.${quiet}`, { armed_at: long });
    // On leave on the day a task of theirs is due; and someone nobody can reach.
    await away("chitra", addISTDays(today, 1));
    const clash = await makeTask("thumbnails for the reels", [ids.chitra], at(1, "18:00"));
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceDelete(`member_reachability?member_id=eq.${ids.anika}`);
    await serviceInsert("member_reachability", {
      member_id: ids.anika,
      org_id: org!.id,
      state: "no_subscription",
      since: hoursAgo(72),
    });
    // An Admin behind on a deliverable, and an email held back by the per-person limit.
    const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
      client_id: ids.client,
      name: "Calm café reels",
      recurrence: "one_time",
      stages: ["Shoot"],
      items: ["Calm late reel"],
      delivery_date: addISTDays(today, 9),
    });
    const [item] = await serviceSelect<{ id: string }>(
      `project_items?project_id=eq.${project}&select=id`,
    );
    await rpcAs(admin.email, admin.password, "item_update", {
      item_id: item!.id,
      changes: { planned_date: addISTDays(today, -2) },
    });
    const notice = await serviceInsert<{ id: string }>("notifications", {
      org_id: org!.id,
      recipient_id: ids.bhavin,
      kind: "end_day_reminder",
      title: "Held back for the calm Today",
    });
    await serviceInsert("notification_deliveries", {
      notification_id: notice.id,
      channel: "email",
      state: "skipped_cap",
      last_error: "member_cap",
    });
    try {
      await openToday(page, info);
      const attention = page.locator('[data-slot="today-risk-rows"]:visible');
      const all = attention.locator("summary");
      /** Behind "See all" when more than five are wrong: opened in place, no history. */
      const see = async (row: Locator): Promise<Locator | undefined> => {
        await expect(row).toHaveCount(1);
        if (await row.isVisible()) return undefined;
        await all.click();
        await expect(row).toBeVisible();
        return all;
      };
      const risk = (title: string) =>
        attention.locator('[data-slot="risk-row"]').filter({ hasText: title });

      const overdue = risk("colour grade the intro");
      await expect(overdue.locator('[data-slot="approval-waiting"]')).toHaveText(/ late$/);
      await expect(overdue.getByRole("link")).not.toContainText("Calm Lantern");
      await tapAndBack(page, overdue.getByRole("link"), {
        opens: new RegExp(`/tasks/${grade}$`),
        shows: async () => {
          await expect(page.locator("main")).toContainText(PEOPLE.bhavin);
          await expect(page.locator("main")).toContainText(clientName(info));
        },
      });

      const unnoted = risk("label the drives");
      const unnotedIn = await see(unnoted);
      await expect(unnoted.locator('[data-slot="approval-waiting"]')).toHaveText(
        /^(Anika|Bhavin) \+1 not noted · \d/,
      );
      await tapAndBack(page, unnoted.getByRole("link"), {
        behind: unnotedIn,
        opens: new RegExp(`/tasks/${quiet}$`),
        shows: async () => {
          await expect(page.locator("main")).toContainText(PEOPLE.anika);
        },
      });

      const away = risk("thumbnails for the reels");
      const awayIn = await see(away);
      await expect(away.locator('[data-slot="approval-waiting"]')).toHaveText(
        "Chitra on leave tomorrow",
      );
      await tapAndBack(page, away.getByRole("link"), {
        behind: awayIn,
        opens: new RegExp(`/tasks/${clash}$`),
        shows: async () => {
          await expect(page.locator("main")).toContainText(PEOPLE.chitra);
        },
      });

      const unreachable = attention
        .locator('[data-slot="risk-row"][data-kind="unreachable"]')
        .filter({ hasText: "Anika" });
      const unreachableIn = await see(unreachable);
      await expect(unreachable.locator('[data-slot="approval-waiting"]')).toHaveText(
        /^Can't be reached · [1-9]\d* open tasks?$/,
      );
      await tapAndBack(page, unreachable.getByRole("link"), {
        behind: unreachableIn,
        opens: /\/settings\/notifications$/,
        shows: async () => {
          await expect(page.locator("main")).toContainText(PEOPLE.anika);
        },
      });

      const adminBehind = attention.locator('[data-slot="today-behind-row"]').first();
      await expect(adminBehind.locator('[data-slot="approval-waiting"]')).toHaveText(/ overdue$/);
      await tapAndBack(page, adminBehind.getByRole("link"), {
        opens: /\/reports\/client-work\?view=admin$/,
        shows: async () => {
          await expect(page.locator("main")).toContainText(clientName(info));
        },
      });

      // The emails held back are in Settings › Notifications (owner 23 Dec 2026), never here.
      await expect(attention).not.toContainText(/held back/);
    } finally {
      await serviceDelete(`notification_deliveries?notification_id=eq.${notice.id}`);
      await serviceDelete(`notifications?id=eq.${notice.id}`);
      await serviceDelete(`member_reachability?member_id=eq.${ids.anika}`);
    }
  });

  test("the week and Team today: when, the name and who booked them; the place is one tap in", async ({
    page,
  }, info) => {
    await clearApprovals();
    const crew = [ids.anika, ids.bhavin, ids.chitra];
    const shoot = await makeTask("new range shoot", crew, at(0, "23:59"), {
      client_id: ids.client,
      event_date: today,
      event_start_at: at(0, "23:00"),
      // To the day's last minute: booked, not yet free again, at whatever hour the test runs.
      event_end_at: at(0, "23:59"),
      location: "Temple Road",
    });
    // The Admin booked the Owner too.
    const self = await memberIdOf(owner.email);
    await makeTask("meet the venue", [self], at(0, "23:59"), {
      event_date: today,
      event_start_at: at(0, "23:00"),
      event_end_at: at(0, "23:59"),
    });
    // Handed in, for the Admin to check: nothing else on the Owner's Today says so.
    const check = await makeTask("rough cut of the intro", [ids.bhavin], at(1, "18:00"));
    await rpcAs(emailOf(info, "bhavin"), PASSWORD, "task_submit_done", {
      task_id: check,
      note: "First cut, two minutes.",
    });
    // Bhavin is on it too, on a half day; Anika is away from today to the day after tomorrow; Chitra has
    // asked for today off.
    await away("bhavin", today, "half_day");
    await away("anika", today, "leave", addISTDays(today, 2));
    await rpcAs(emailOf(info, "chitra"), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: today,
      end_date: today,
    });
    await openToday(page, info);
    const team = page.locator('[data-slot^="team-today"]:visible').first();
    const wordsOf = (who: Person) =>
      team
        .locator(`[data-slot="team-today-line"][data-member="${ids[who]}"]`)
        .locator('[data-slot="team-today-words"]');
    // When, and who booked them (the Admin made it); the type is for a screen reader and on hover.
    const booked = "Shoot / Site Visit 11 – 11:59 pm · booked by Local A";
    await expect(wordsOf("chitra")).toHaveText(booked);
    // Away and still booked: the line says both. A request still waiting is the sign beside the name.
    await expect(wordsOf("bhavin")).toHaveText(`${booked} · half day`);
    await expect(wordsOf("anika")).toHaveText(`${booked} · on leave`);
    // The Owner's own line while they are booked: by whom, and until when (put back 23 Dec 2026).
    await expect(
      team.locator(
        `[data-slot="team-today-line"][data-member="${self}"] [data-slot="team-today-words"]`,
      ),
    ).toHaveText(booked);
    const asked = team.locator('[data-slot="team-today-line"] [data-slot="leave-waiting"]');
    await expect(asked).toHaveCount(1);
    await expect(
      team
        .locator(`[data-slot="team-today-line"][data-member="${ids.chitra}"]`)
        .locator('[data-slot="leave-waiting"]'),
    ).toBeVisible();
    await expect(team).not.toContainText("Temple Road");
    await tapAndBack(page, team.locator('[data-slot="team-today-calendar"]'), {
      opens: new RegExp(`/calendar\\?view=day&date=${today}$`),
      shows: async () => {
        const main = page.locator("main");
        await expect(main).toContainText("Temple Road");
        // The calm Calendar's Day (owner 22 Dec 2026): who, when, and "by" whom.
        await expect(main.locator('[data-slot="calendar-booking"]:visible').first()).toContainText(
          /by (Local|you)/,
        );
      },
    });

    const week = page.locator('[data-slot="today-events"]:visible');
    const event = week.locator('[data-slot="week-row"]').filter({ hasText: "new range shoot" });
    await expect(event.locator('[data-slot="week-row-when"]')).toHaveText("11 pm");
    await expect(event).not.toContainText("Temple Road");
    // Away for days: today is Team today's, and the week has her from tomorrow, until when.
    const gone = week
      .locator(`[data-slot="week-day"][data-date="${addISTDays(today, 1)}"]`)
      .locator('[data-slot="week-row"][data-kind="leave"]')
      .filter({ hasText: /^On leave\s*Anika until [A-Z][a-z]{2} \d{1,2}$/ });
    await expect(gone).toHaveCount(1);
    await tapAndBack(page, event.getByRole("link"), {
      opens: new RegExp(`/tasks/${shoot}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Temple Road");
        await expect(page.locator("main")).toContainText(clientName(info));
      },
    });

    // What an Admin still has to check stays in the week; once checked it is in Needs you, said once.
    const cut = `${PREFIX}rough cut of the intro`;
    await expect(week.locator('[data-slot="week-row"]').filter({ hasText: cut })).toHaveCount(1);
    await expect(approvalRow(page, cut)).toHaveCount(0);
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: check,
      decision: "approved",
    });
    await openToday(page, info);
    await expect(approvalRow(page, cut)).toHaveCount(1);
    await expect(week.locator('[data-slot="week-row"]').filter({ hasText: cut })).toHaveCount(0);

    // The revenue line: masked until Show, and its words open Revenue, whose own back says Today.
    await tapAndBack(page, page.locator('[data-slot="today-revenue-open"]'), {
      opens: /\/reports\/revenue$/,
      shows: async () => {
        await expect(page.locator('[data-slot="page-header"]').first()).toContainText("Revenue");
      },
    });
    await clearApprovals();
  });

  test("long lists: +n more, +n more of your own tasks, See all and See the week, each counted right", async ({
    page,
  }, info) => {
    await clearApprovals();
    const names = Object.keys(PEOPLE) as Person[];
    // Seven requests waiting, on days far apart, so none is folded into another.
    for (let n = 0; n < 7; n += 1) {
      await rpcAs(emailOf(info, names[n % 3]!), PASSWORD, "leave_submit", {
        type: "leave",
        start_date: addISTDays(today, 40 + n * 3),
        end_date: addISTDays(today, 40 + n * 3),
      });
    }
    const self = await memberIdOf(owner.email);
    for (const title of ["sign the lease", "call the lawyer"]) {
      await makeTask(title, [self], at(0, "23:59"), { by: "owner" });
    }
    // Seven late tasks, more than Attention's five: one since early today, the rest from days before.
    for (let n = 0; n < 7; n += 1) {
      const id = await makeTask(`late work ${n}`, [ids.anika], at(3, "18:00"));
      await late(id, n, n === 0 ? "00:01" : "18:00");
    }
    // Nine deadlines in the week ahead: more than its six rows.
    for (let n = 0; n < 9; n += 1) {
      await makeTask(`week work ${n}`, [ids.bhavin], at(1 + (n % 5), "18:00"));
    }
    await openToday(page, info);
    const list = page.locator('[data-slot="today-approval-rows"]');
    const decisions = list.locator('[data-slot="approval-row"], [data-slot="approval-person-row"]');
    await expect(decisions).toHaveCount(5);
    const heading = Number(
      (await page.locator("#today-approvals-title").innerText()).match(/· (\d+)/)?.[1],
    );
    expect(heading).toBe(7);
    const shown = Number(await list.getAttribute("data-shown-items"));
    const more = page.locator('[data-slot="today-see-all-approvals"]');
    await expect(more).toHaveText(`+${heading - shown} more`);
    // Both links are the card's last rows, the Owner's own tasks after the approvals.
    const own = page.locator('[data-slot="today-see-all-my-tasks"]');
    await expect(own).toHaveText("+2 more of your own tasks");
    await expectTasksFirst(page);
    expect(
      await list.evaluate((el) =>
        [...el.children].slice(-2).map((child) => child.getAttribute("data-slot")),
      ),
    ).toEqual(["today-see-all-approvals", "today-see-all-my-tasks"]);

    // Attention: five late tasks, then See all in place, adding no history.
    const attention = page.locator('[data-slot="today-risk-rows"]:visible');
    const lateRows = attention.locator('[data-slot="risk-row"]:visible');
    const summary = attention.locator("summary");
    const total = Number((await summary.innerText()).match(/^See all (\d+)$/)?.[1]);
    expect(total).toBeGreaterThanOrEqual(7);
    const before = await page.evaluate(() => history.length);
    await summary.click();
    await expect.poll(() => lateRows.count()).toBeGreaterThanOrEqual(7);
    // Every line it counts is there. Both from one moment: Today re-reads itself, and somebody who can't be
    // reached since then is one more line and one more in the number.
    const uncounted = () =>
      attention.evaluate((card) => {
        const said = card.querySelector("summary")?.textContent?.match(/See all (\d+)/)?.[1];
        const lines = [
          ...card.querySelectorAll('[data-slot="risk-row"], [data-slot="today-behind-row"]'),
        ].filter((line) => line.checkVisibility());
        return lines.length - Number(said);
      });
    await expect.poll(uncounted).toBe(0);
    await expect(summary.locator("span:visible")).toHaveText("Show fewer");
    expect(await page.evaluate(() => history.length)).toBe(before);

    // The week: six rows, then See the week; what is late is said once, in Attention, also when it was
    // due today, the week's own first day.
    await expect(attention).toContainText(`${PREFIX}late work 0`);
    const week = page.locator('[data-slot="today-events"]:visible');
    await expect(week.locator('[data-slot="week-row"]')).toHaveCount(6);
    await expect(week).not.toContainText("late work");
    await expect(week.locator('[data-slot="today-see-the-week"]')).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Each opens the whole list, and back returns.
    await own.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/tasks/all\\?person=${self}$`));
    for (const title of ["sign the lease", "call the lawyer"]) {
      await expect(page.locator("main")).toContainText(`${PREFIX}${title}`);
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await hydrated(page);
    await more.getByRole("link").click();
    // Every one of them is on screen, the ones Today cut included: nothing behind "Show all".
    await expect(page).toHaveURL(/\/approvals\?all=all$/);
    const leave = page.locator('[data-slot="approval-group"][data-group="leave"]');
    await expect(leave.locator('[data-slot="approval-count"]')).toHaveText("7");
    await expect(leave.locator('[data-slot="approval-row"]')).toHaveCount(7);
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await hydrated(page);
    await week.locator('[data-slot="today-see-the-week"] a').click();
    await expect(page).toHaveURL(/\/calendar\?view=week$/);
    await clearApprovals();
  });

  test("the pages Today opens go back to Today, and to their own parent from anywhere else", async ({
    page,
  }, info) => {
    if (isPhone(info)) await runInstalled(page);
    const back = page.locator('[data-slot="page-back"]:visible');
    const says = async (label: string) => {
      if (isPhone(info)) await expect(back).toHaveAttribute("aria-label", `Back to ${label}`);
      else await expect(back).toHaveText(label);
    };
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="today-revenue-open"]').click();
    await expect(page).toHaveURL(/\/reports\/revenue$/);
    await hydrated(page);
    await says("Today");
    await back.click();
    await expect(page).toHaveURL(/\/today$/);

    // From Reports the same page goes back to Reports.
    await page.goto("/reports");
    await hydrated(page);
    await page.locator('main a[href="/reports/revenue"]').first().click();
    await expect(page).toHaveURL(/\/reports\/revenue$/);
    await hydrated(page);
    await says("Reports");
    // Opened directly, each goes to its own parent.
    for (const [path, label] of [
      ["/reports/client-work?view=admin", "Reports"],
      ["/settings/thresholds", "Settings"],
      ["/settings/notifications", "Settings"],
    ] as const) {
      await page.goto(path);
      await hydrated(page);
      await says(label);
    }
  });
});

test.describe("an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("name, when and who; the client, the place, the project and its stages are one tap in", async ({
    page,
  }, info) => {
    const overdue = await makeTask("colour grade the intro", [ids.bhavin], at(3, "18:00"), {
      client_id: ids.client,
    });
    await late(overdue, 1);
    // Three people, none has noted it: past the Admin's escalation time.
    const shoot = await makeTask(
      "new range shoot",
      [ids.anika, ids.bhavin, ids.chitra],
      // The shoot's end, as New task sets it: its time says the deadline too.
      at(1, "13:00"),
      {
        noted: false,
        client_id: ids.client,
        event_date: addISTDays(today, 1),
        event_start_at: at(1, "11:00"),
        event_end_at: at(1, "13:00"),
        location: "Temple Road",
      },
    );
    await serviceUpdate(`task_assignees?task_id=eq.${shoot}`, { assigned_at: hoursAgo(30) });
    const mine = await makeTask("monthly planning", [ids.admin], at(0, "23:59"), {
      by: "owner",
      description: "Keep the list of dates ready.",
    });
    const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
      client_id: ids.client,
      name: "Calm December reels",
      recurrence: "one_time",
      stages: ["Shoot", "Edit"],
      items: Array.from({ length: 7 }, (_, n) => `Calm reel ${n}`),
      delivery_date: addISTDays(today, 9),
    });
    const items = await serviceSelect<{ id: string; title: string }>(
      `project_items?project_id=eq.${project}&select=id,title&order=title`,
    );
    for (const { id } of items) {
      await rpcAs(admin.email, admin.password, "item_update", {
        item_id: id,
        changes: { planned_date: today },
      });
    }

    await openToday(page, info);
    const needs = page.locator('[data-slot="today-needs-you"]:visible');
    const row = (scope: Locator, title: string) =>
      scope.locator('[data-slot="task-row"]').filter({ hasText: `${PREFIX}${title}` });

    // Late: when it was due, and whose. The client is on the task.
    const lateRow = row(needs, "colour grade the intro");
    await expect(lateRow.locator('[data-slot="task-row-meta"]')).toHaveText(
      /^Due [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, 6 pm · Bhavin$/,
    );
    await expect(lateRow.locator('[data-slot="badge"]')).toHaveText(/ late$/);
    await tapAndBack(page, lateRow.getByRole("link"), {
      opens: new RegExp(`/tasks/${overdue}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText(clientName(info));
      },
    });

    // Not noted: when it is, who still has to note it, and for how long. The place is on the task.
    const unnoted = row(needs, "new range shoot");
    await expect(unnoted.locator('[data-slot="task-row-meta"]')).toHaveText(
      /^Tomorrow · 11 am – 1 pm · \w+, \w+ \+1$/,
    );
    await expect(unnoted.locator('[data-slot="badge"]')).toHaveText("Not noted · 30 h");
    await tapAndBack(page, unnoted.getByRole("link"), {
      opens: new RegExp(`/tasks/${shoot}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Temple Road");
        for (const who of Object.values(PEOPLE)) {
          await expect(page.locator("main")).toContainText(who);
        }
      },
    });

    // The Admin's own: when, with no state chip (it is on the task).
    const own = row(page.locator('[data-slot="today-my-tasks"]:visible'), "monthly planning");
    await expect(own.locator('[data-slot="badge"]')).toHaveCount(0);
    await tapAndBack(page, own.getByRole("link"), {
      opens: new RegExp(`/tasks/${mine}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Keep the list of dates ready.");
      },
    });

    // Client work: the deliverable, the client and when; its project and stages are in its panel.
    const work = page.locator('[data-slot="today-client-work"]:visible');
    const list = work.locator('[data-slot="today-client-work-rows"]');
    await expect(list).toHaveAttribute("data-ready", "");
    await expect(work.locator('[data-slot="today-client-item"]')).toHaveCount(5);
    const reel = work
      .locator('[data-slot="today-client-item"]')
      .filter({ hasText: "Calm reel" })
      .first();
    await expect(reel).toContainText(clientName(info));
    await expect(reel).not.toContainText("Calm December reels");
    await expectSteady(page, "today-client-work");
    await tapAndBack(page, reel.getByRole("button").first(), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText("Calm December reels");
        await expect(reviewSheet(page)).toContainText("Shoot");
        await expect(reviewSheet(page)).toContainText("0/2");
      },
    });
    // The rest behind the card's last row, whose page goes back to Today.
    const all = work.locator('[data-slot="today-see-all-items"]');
    await expect(all).toHaveText(/^See all \d+$/);
    await tapAndBack(page, all.getByRole("link"), {
      opens: /\/clients\/items$/,
      shows: async () => {
        await expect(page.locator("main")).toContainText("Calm reel 6");
        await hydrated(page);
        const back = page.locator('[data-slot="page-back"]:visible');
        if (isPhone(info)) await expect(back).toHaveAttribute("aria-label", "Back to Today");
        else await expect(back).toHaveText("Today");
      },
    });

    // My clients: what is late first, then both counts, the summary the owner asked for (17 Dec 2026).
    // The Owner's Attention above leaves one more deliverable on this client when the whole file runs.
    const projects = await serviceSelect<{ id: string }>(
      `projects?client_id=eq.${ids.client}&select=id`,
    );
    const deliverables = await serviceSelect<{ id: string }>(
      `project_items?project_id=in.(${projects.map(({ id }) => id).join(",")})&select=id`,
    );
    expect(deliverables.length).toBeGreaterThanOrEqual(items.length);
    const client = page
      .locator('[data-slot="today-client-row"]:visible')
      .filter({ hasText: clientName(info) });
    await expect(client.locator('[data-slot="today-client-counts"]')).toHaveText(
      `1 overdue · 2 open tasks · Deliverables 0/${deliverables.length} done`,
    );
    await tapAndBack(page, client.getByRole("link"), {
      opens: new RegExp(`/clients/${ids.client}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Calm December reels");
      },
    });

    // The week, and the Calendar from Team today.
    const event = page
      .locator('[data-slot="today-events"]:visible [data-slot="week-row"]')
      .filter({ hasText: "new range shoot" });
    await expect(event.locator('[data-slot="week-row-when"]')).toHaveText("11 am");
    await tapAndBack(page, event.getByRole("link"), {
      opens: new RegExp(`/tasks/${shoot}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("Temple Road");
      },
    });
    // Their own comp leave says so, never plain leave (put back 23 Dec 2026).
    const comp = await serviceInsert<{ id: string }>("leave_requests", {
      member_id: ids.admin,
      type: "comp_leave",
      state: "approved",
      start_date: addISTDays(today, 1),
      end_date: addISTDays(today, 3),
      source: "form",
      decided_at: systemClock().toISOString(),
      decided_by: await memberIdOf(owner.email),
    });
    try {
      await openToday(page, info);
      await expect(
        page
          .locator('[data-slot="today-events"]:visible [data-slot="week-row"][data-kind="leave"]')
          .filter({ hasText: /^Comp leave\s*You until / }),
      ).toHaveCount(1);
    } finally {
      await serviceDelete(`leave_requests?id=eq.${comp.id}`);
    }
    // Never money on an Admin's Today, and never another's attendance.
    await expect(page.locator("main")).not.toContainText(/₹|Revenue/);
    await expect(page.locator('[data-slot="today-attendance-row"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await serviceDelete(`project_items?project_id=eq.${project}`).catch(() => undefined);
  });
});

test.describe("the Crew", () => {
  test("everything they need on the row; the whole brief, the held task and their day one tap in", async ({
    page,
  }, info) => {
    const brief =
      "Two cameras, one on a slider.\nFilm the opening talk from start to end, the group picture and the awards, then five short upright clips to post the same day. Carry the clip-on mics and a second charger. Check with the office before you film any staff, and send a rough cut tonight. The files go in the usual folder, named by scene.";
    const film = await makeTask(
      "founders day film",
      [ids.bhavin, ids.anika, ids.chitra],
      at(0, "23:59"),
      {
        client_id: ids.client,
        description: brief,
        event_date: today,
        event_start_at: at(0, "23:00"),
        event_end_at: at(0, "23:45"),
        location: "Garden Lane, first floor",
      },
    );
    const visit = await makeTask("workshop visit", [ids.anika], at(2, "18:00"), {
      client_id: ids.client,
      event_date: addISTDays(today, 2),
      event_start_at: at(2, "16:00"),
      event_end_at: at(2, "17:00"),
      location: "MG Road",
    });
    const long = "send the October originals to the archive drive";
    await late(await makeTask(long, [ids.anika], at(3, "18:00")), 1);
    const held = await makeTask("drone permit", [ids.anika], at(4, "18:00"));
    await rpcAs(admin.email, admin.password, "task_hold", {
      task_id: held,
      reason: "Waiting for the permit office",
    });

    // A new joiner's first sign-in lands on the welcome screen; My Day is one tap from there.
    await signIn(page, emailOf(info, "anika"), PASSWORD);
    await openToday(page, info, "/my-day");
    const row = page
      .locator('[data-slot="my-day-group-due_today"]:visible [data-slot="task-row"]')
      .filter({ hasText: "founders day film" });
    // When, where and for whom, then who is on it too and what to hand in; a deadline that is not the
    // shoot's end is said beside its time.
    await expect(row.locator('[data-slot="task-row-meta"]')).toHaveText(
      `Today · 11 – 11:45 pm · due 11:59 pm · Garden Lane, first floor · ${clientName(info)}`,
    );
    const note = row.locator('[data-slot="task-row-note"]');
    await expect(note).toContainText("With Bhavin, Chitra · Two cameras, one on a slider. Film");
    // At most two lines, none of it cut in the middle of a word by us.
    expect(
      await note.evaluate((el) =>
        Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
      ),
    ).toBeLessThanOrEqual(2);
    await tapAndBack(page, row.getByRole("link"), {
      opens: new RegExp(`/tasks/${film}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("named by scene.");
        await expect(page.locator("main")).toContainText(PEOPLE.bhavin);
      },
    });

    // A long name is whole beside its two chips, on a phone too: the Crew's rows cut nothing they need.
    const name = page
      .locator('[data-slot="my-day-group-overdue"]:visible [data-slot="list-row-title"]')
      .filter({ hasText: long });
    await expect(name).toHaveText(`${PREFIX}${long}`);
    expect(
      await name.evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1,
      ),
      "the name is not cut",
    ).toBe(true);

    // The week says from when until when, where and for whom, and nothing the list beside it says; no
    // label and no arrow on its lines (as drawn on 23 Dec 2026).
    const week = page.locator('[data-slot="my-day-events"]:visible');
    await expect(week).not.toContainText("founders day film");
    const event = week.locator('[data-slot="week-row"]').filter({ hasText: "workshop visit" });
    await expect(event.locator('[data-slot="week-row-when"]')).toHaveText("4 – 5 pm");
    await expect(event.locator('[data-slot="week-row-detail"]')).toHaveText(
      `MG Road · ${clientName(info)}`,
    );
    await expect(week.locator('[data-slot="week-row"] svg')).toHaveCount(0);
    await tapAndBack(page, event.getByRole("link"), {
      opens: new RegExp(`/tasks/${visit}$`),
      shows: async () => {
        await expect(page.locator("main")).toContainText("MG Road");
      },
    });
    await tapAndBack(page, page.locator('[data-slot="my-day-on-hold"]'), {
      opens: /\/tasks\/all\?state=on_hold$/,
      shows: async () => {
        await expect(page.locator("main")).toContainText("drone permit");
      },
    });
    await tapAndBack(page, week.locator('[data-slot="open-calendar"]'), {
      opens: /\/calendar/,
      shows: async () => {
        const todays = page.locator("main").getByText("founders day film").locator("visible=true");
        await expect(todays.first()).toBeVisible();
      },
    });
    await tapAndBack(page, page.locator('[data-slot="attendance-strip"]').getByRole("link"), {
      opens: /\/leave\/attendance$/,
      shows: async () => {
        await expect(page.locator('[data-slot="page-header"]').first()).toBeVisible();
      },
    });
    // Marked Done, it leaves the list and does not come back in the week as one still to come.
    await rpcAs(emailOf(info, "bhavin"), PASSWORD, "task_submit_done", {
      task_id: film,
      note: "All in the folder.",
    });
    await openToday(page, info, "/my-day");
    await expect(week.locator('[data-slot="week-row"]')).toHaveCount(1);
    await expect(event).toBeVisible();
    await expect(page.locator("main")).not.toContainText("founders day film");
    // Never the team, another's work or money.
    await expect(page.locator('[data-slot^="team-today"]')).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("₹");
    await expectNoHorizontalScroll(page);
  });
});

/**
 * A block's rows come in a file of their own. When it does not load (a weak signal, or a deploy took it
 * away) only that block says so, with Try again, and the rest of Today stays; it used to replace the
 * whole page with "MaxOff was updated" (22 Dec 2026).
 */
test.describe("a block of Today's whose file does not load", () => {
  // Blocked, so every script request reaches the route.
  test.use({ serviceWorkers: "block" });
  // After every check: a script still on its way when the test ends has nothing left to answer.
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  /**
   * From now on the block's own file does not arrive: every script holding `marker` (the build makes a
   * copy for the page and one for Try again) is dropped, as a weak signal does, or gone, as after a
   * deploy. The answer says when the signal is back.
   */
  async function lose(page: Page, marker: string, how: "dropped" | "gone"): Promise<() => void> {
    // The route stays and lets everything through once the signal is back: taken away (`unroute`), it lets go of
    // the requests whose answers are still on their way, and those then find them already handled.
    let lost = true;
    await page.route("**/_next/static/chunks/**", async (route) => {
      const response = await route.fetch();
      if (!lost || !(await response.text()).includes(marker)) return route.fulfill({ response });
      if (how === "dropped") return route.abort("connectionreset");
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    });
    return () => {
      lost = false;
    };
  }

  /** Today without that file: the block says so, and nothing else is lost or replaced. */
  async function losesOnly(page: Page, says: string): Promise<Locator> {
    await page.goto("/today");
    await hydrated(page);
    const lost = page.locator('[data-slot="rows-lost"]');
    await expect(lost).toHaveCount(1);
    await expect(lost.getByRole("alert")).toHaveText(says);
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="app-updated"]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/today$/);
    await expectNoHorizontalScroll(page);
    return lost;
  }

  /** Once a deploy really happened, the update card shows too, over the same page. */
  async function announcesANewVersion(page: Page, marker: string): Promise<void> {
    const back = await lose(page, marker, "gone");
    await page.route("**/api/deployment", (route) =>
      route.fulfill({ json: { id: "a-newer-build" } }),
    );
    await page.goto("/today");
    await expect(page.locator('[data-slot="app-updated"]')).toBeVisible();
    await expect(page.locator('[data-slot="rows-lost"]')).toHaveCount(1);
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    back();
  }

  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("the leave requests' file: their line says so, the other approvals stay, Try again brings them", async ({
      page,
    }, info) => {
      await clearApprovals();
      await serviceInsert("attendance_days", {
        member_id: ids.bhavin,
        work_date: addISTDays(today, -3),
        state: "pending_review",
        final_status: "absent",
        proposed_by_system: true,
      });
      for (const [who, from] of [
        ["anika", 20],
        ["chitra", 24],
      ] as const) {
        await rpcAs(emailOf(info, who), PASSWORD, "leave_submit", {
          type: "leave",
          start_date: addISTDays(today, from),
          end_date: addISTDays(today, from + 1),
        });
      }
      // The group's own words in the built file; its heading is chosen there (a person's page says "Needs you").
      const file = 'id:"leave",heading';
      await openToday(page, info);
      await expect(approvalRow(page, "Chitra")).toBeVisible();

      const back = await lose(page, file, "dropped");
      const lost = await losesOnly(page, "Couldn't load 2 leave requests.");
      // The heading still counts all three, and the attendance day beside them is there to approve.
      await expect(page.locator("#today-approvals-title")).toContainText("· 3");
      await expect(
        approvalRow(page, "Bhavin").getByRole("button", { name: "Approve" }),
      ).toBeEnabled();
      await expect(page.locator('[data-slot="today-attendance-row"]')).toBeVisible();
      // Still no signal: it says so again, and stays.
      const again = lost.getByRole("button", { name: "Try again" });
      await again.click();
      await expect(again).toBeEnabled();
      await expect(lost).toHaveCount(1);

      back();
      await again.click();
      for (const who of ["Anika", "Chitra"]) {
        await expect(approvalRow(page, who).getByRole("button", { name: "Approve" })).toBeEnabled();
      }
      await expect(lost).toHaveCount(0);
      // Another screen and back, twice over: what Try again brought is kept, nothing to try again.
      for (const comesBack of [() => page.goBack(), () => tab(page, "Today").click()]) {
        await tab(page, "Tasks").click();
        await expect(page).toHaveURL(/\/tasks(\?|$)/);
        await hydrated(page);
        await comesBack();
        await expect(page).toHaveURL(/\/today$/);
        await expect(approvalRow(page, "Chitra")).toBeVisible();
        await expect(lost).toHaveCount(0);
      }

      await announcesANewVersion(page, file);
      await clearApprovals();
    });
  });

  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("Client work's file: its card says so, the rest stays, Try again brings it", async ({
      page,
    }, info) => {
      const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
        client_id: ids.client,
        name: "Calm weak signal",
        recurrence: "one_time",
        stages: ["Shoot"],
        items: ["Calm lost reel"],
        delivery_date: addISTDays(today, 9),
      });
      const [item] = await serviceSelect<{ id: string }>(
        `project_items?project_id=eq.${project}&select=id`,
      );
      await rpcAs(admin.email, admin.password, "item_update", {
        item_id: item!.id,
        changes: { planned_date: today },
      });
      const file = "today-client-work-rows";
      await openToday(page, info);
      const rows = page.locator(`[data-slot="${file}"]`);
      await expect(rows).toContainText("Calm lost reel");

      const back = await lose(page, file, "dropped");
      const lost = await losesOnly(page, "Couldn't load your client work.");
      await expect(page.locator('[data-slot="attendance-strip"]')).toBeVisible();
      await expect(page.locator('[data-slot^="team-today"]:visible').first()).toBeVisible();
      back();
      await lost.getByRole("button", { name: "Try again" }).click();
      await expect(rows).toContainText("Calm lost reel");
      await expect(lost).toHaveCount(0);

      await announcesANewVersion(page, file);
      await serviceDelete(`project_items?project_id=eq.${project}`).catch(() => undefined);
    });
  });
});

test.describe("the Crew, with nothing ahead", () => {
  test("a laptop's column says so in one quiet line, on My Day and on Tasks; under the list it is left out", async ({
    page,
  }, info) => {
    // Nothing at all in the next seven days: no task of theirs, and no holiday of the organisation's.
    const soon = `holidays?date=gte.${today}&date=lte.${addISTDays(today, 6)}`;
    const holidays = await serviceSelect<Record<string, unknown>>(`${soon}&select=*`);
    if (holidays.length > 0) await serviceDelete(soon);
    const nothing = page.locator('[data-slot="week-empty"]');
    /** Where My Day's list stands, across: the column beside it must not move it. */
    const list = async () => {
      const box = await page.locator('[data-slot="my-day"]').boundingBox();
      return { x: box!.x, width: box!.width };
    };
    try {
      await signIn(page, emailOf(info, "chitra"), PASSWORD);
      for (const [path, slot] of [
        ["/tasks", "tasks-week"],
        ["/my-day", "my-day-events"],
      ] as const) {
        await openToday(page, info, path);
        const week = page.locator(`[data-slot="${slot}"]`);
        if (isPhone(info)) {
          await expect(week).toBeHidden();
          continue;
        }
        await expect(week.getByRole("heading", { name: "This week" })).toBeVisible();
        await expect(week.getByRole("link", { name: "Calendar" })).toBeVisible();
        await expect(nothing).toHaveText("Nothing else this week.");
        expect((await nothing.boundingBox())!.height, "as tall as one row").toBe(44);
        // A narrow window has one column: under the list the line would say nothing new.
        const size = page.viewportSize()!;
        await page.setViewportSize({ width: 900, height: size.height });
        await expect(week).toBeHidden();
        await page.setViewportSize(size);
        await expect(week).toBeVisible();
      }
      const quiet = await list();

      // Something ahead: its row takes the line's place, and the list beside it stays where it was.
      await makeTask("rough cut", [ids.chitra], at(3, "18:00"));
      await openToday(page, info, "/my-day");
      await expect(page.locator('[data-slot="my-day-events"] [data-slot="week-row"]')).toHaveCount(
        1,
      );
      await expect(nothing).toHaveCount(0);
      expect(await list()).toEqual(quiet);
    } finally {
      for (const holiday of holidays) await serviceInsert("holidays", holiday);
    }
  });
});

test.describe("very large text on a phone", () => {
  for (const role of ["owner", "admin"] as const) {
    test.describe(role, () => {
      test.use({ storageState: storageStateFor(role) });
      test("no name, time or fact is cut off or broken into letters at 200 %", async ({
        page,
      }, info) => {
        test.skip(!isPhone(info), "a phone's large text");
        await makeTask(
          "new range shoot at the riverside studio",
          [ids.anika, ids.chitra],
          at(0, "23:59"),
          {
            event_date: today,
            event_start_at: at(0, "23:00"),
            event_end_at: at(0, "23:45"),
            location: "Temple Road",
          },
        );
        // Someone on it is away that day: Attention's line, an Admin's issue with its whole reason.
        await away("chitra", today);
        await openToday(page, info);
        await expect(
          page.locator('[data-slot="risk-row"]:visible').filter({ hasText: "on leave" }),
        ).toHaveCount(1);
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        await expectNoHorizontalScroll(page);
        // Every word on the page's own lists: inside its card, and never one letter to a line.
        const wrong = await page
          .locator(
            [
              '[data-slot="approval-title"]',
              '[data-slot="approval-detail"]',
              '[data-slot="team-today-words"]',
              '[data-slot="week-row-title"]',
              '[data-slot="today-attendance-fact"]',
              '[data-slot="attendance-status"]',
              '[data-slot="risk-detail"]',
              '[data-slot="today-client-counts"]',
            ]
              .map((slot) => `main ${slot}`)
              .join(", "),
          )
          .evaluateAll((els) =>
            els
              .filter((el) => el.getClientRects().length > 0)
              .flatMap((el) => {
                const box = el.getBoundingClientRect();
                const card = (
                  el.closest("ul, [data-slot='attendance-strip']") ?? el
                ).getBoundingClientRect();
                // Only what is seen: a name for a screen reader is one clipped pixel, however long.
                const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                let words = "";
                let right = 0;
                while (texts.nextNode()) {
                  const text = texts.currentNode;
                  if (text.parentElement?.closest(".sr-only")) continue;
                  words += text.textContent ?? "";
                  const range = document.createRange();
                  range.selectNodeContents(text);
                  for (const rect of range.getClientRects()) right = Math.max(right, rect.right);
                }
                words = words.trim();
                const lines = box.height / parseFloat(getComputedStyle(el).lineHeight);
                const problems = [
                  right > card.right + 1 ? "runs past its card" : "",
                  words.length > 6 && words.length / lines < 3 ? "broken into letters" : "",
                ].filter(Boolean);
                return problems.map((problem) => `"${words.slice(0, 40)}" ${problem}`);
              }),
          );
        expect(wrong).toEqual([]);
      });
    });
  }
});
