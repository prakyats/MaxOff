import { createClient } from "@supabase/supabase-js";
import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import { HOLD_PROXY_URL } from "./hold-proxy-config";
import {
  approvalRowOf,
  expectBackStack,
  expectSettled,
  holdNextRefresh,
  hydrated,
  memberIdOf,
  openApprovals,
  openReview,
  pageHeader,
  removeClientFixture,
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  streamedHeights,
  supabaseAuth,
  taskTypeId,
  USERS,
} from "./helpers";
import {
  addISTDays,
  formatIST,
  istInstant,
  istWeekday,
  systemClock,
  todayIST,
} from "../src/core/time";
import { OWNER_WEEK_ROWS } from "../src/modules/dashboards/domain/week";

/**
 * The day screens (6A; Kickoff 6 decisions 1–12, 22, 23): Crew's My Day under the attendance
 * strip, the Owner's Today (Needs you → Attention → attendance and revenue in a line each, the full
 * board one tap deeper), the Admin's Today and work report, the Owner's today line on a person, live updates
 * through the bell's Realtime client, and RLS holding for Realtime. Each project has its own Crew
 * member and Admin (`day-<role>-<project>`, the seed), so the projects never share one; the Owner
 * is shared, so the Owner's checks look for this project's own rows, never a count. On a phone
 * the installed back order of every new screen and view control (ARCHITECTURE §14.2) is checked
 * at 375 and 430px.
 */

const PASSWORD = "day-local-password";
/** A late task's chip, in Today's words (PP-tasks-2): "3 h late", "2 days late". */
const LATE_CHIP = /\d+ (min|h|days?) late/;

function crew(info: TestInfo): string {
  return `day-staff-${info.project.name}@maxoff.local`;
}
function admin(info: TestInfo): string {
  return `day-admin-${info.project.name}@maxoff.local`;
}
function crewName(info: TestInfo): string {
  return `Test Day Crew (${info.project.name})`;
}
function prefixOf(info: TestInfo): string {
  return `Day ${info.project.name} `;
}

/** A weekday (Mon–Fri) at least `offset` days from today, IST, never 2 Oct (a seeded holiday). */
function workingDay(offset: number): string {
  return workingDayFrom(addISTDays(todayIST(), offset));
}

/** `day` itself when it is a working day, else the next one. */
function workingDayFrom(day: string): string {
  let at = day;
  while (istWeekday(at) === 0 || istWeekday(at) === 6 || at === "2026-10-02") {
    at = addISTDays(at, 1);
  }
  return at;
}

/**
 * The working day after `day`. Two `workingDay` offsets can land on the same Monday (on an IST
 * Friday, 1, 2 and 3 all do), so a span that must cover two days takes its end from here.
 */
function nextWorkingDay(day: string): string {
  return workingDayFrom(addISTDays(day, 1));
}

const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** `task_create` as this project's Admin (the task routes to them, kickoff 4 decision 2). */
async function adminCreates(
  info: TestInfo,
  args: {
    title: string;
    assignees: string[];
    due: string;
    type?: string;
    more?: Record<string, unknown>;
  },
): Promise<string> {
  return rpcAs<string>(admin(info), PASSWORD, "task_create", {
    title: args.title,
    description: null,
    task_type_id: args.type ?? (await taskTypeId("Normal")),
    client_id: null,
    priority: "medium",
    due_at: args.due,
    assignee_ids: args.assignees,
    primary_owner_id: args.assignees[0],
    approving_admin_id: null,
    ...(args.more ?? {}),
  });
}

/** Moves a task's deadline (an Admin edit, audited), e.g. into the past. */
async function moveDue(info: TestInfo, taskId: string, dueAt: string): Promise<void> {
  await rpcAs(admin(info), PASSWORD, "task_update_assignment", {
    task_id: taskId,
    changes: { due_at: dueAt },
  });
}

function hoursAgo(hours: number): string {
  return new Date(systemClock().getTime() - hours * 3_600_000).toISOString();
}

function section(page: Page, slot: string): Locator {
  return page.locator(`[data-slot="${slot}"]:visible`);
}

function taskRow(page: Page, title: string): Locator {
  return page.locator('[data-slot="task-row"]:visible').filter({ hasText: title });
}

/** The person's own reachability as the hourly job records it (5.4), set for a check. */
async function setReachability(memberId: string, state: string, sinceHours: number) {
  await serviceUpdate(`member_reachability?member_id=eq.${memberId}`, {
    state,
    since: hoursAgo(sinceHours),
  });
}

test.describe.configure({ mode: "serial" });

test.describe("Crew: My Day (6.1)", () => {
  test("the strip first, then the exception rows, This week, a quiet Suggest a task", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const crewId = await memberIdOf(crew(info));
    const later = istInstant(workingDay(5), "18:00");

    const notNoted = await adminCreates(info, {
      title: `${prefix}not noted`,
      assignees: [crewId],
      due: later,
    });
    const overdue = await adminCreates(info, {
      title: `${prefix}overdue`,
      assignees: [crewId],
      due: later,
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: overdue });
    await moveDue(info, overdue, istInstant(addISTDays(todayIST(), -1), "18:00"));
    const upcoming = await adminCreates(info, {
      title: `${prefix}upcoming`,
      assignees: [crewId],
      due: istInstant(addISTDays(todayIST(), 3), "18:00"),
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: upcoming });
    const tomorrow = addISTDays(todayIST(), 1);
    const shoot = await adminCreates(info, {
      title: `${prefix}shoot`,
      assignees: [crewId],
      due: istInstant(addISTDays(todayIST(), 2), "18:00"),
      type: await taskTypeId("Shoot / Site Visit"),
      more: {
        event_date: tomorrow,
        event_start_at: istInstant(tomorrow, "10:00"),
        event_end_at: istInstant(tomorrow, "12:00"),
        location: "Studio 3",
      },
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: shoot });
    // Due today with someone else, and a brief with a pasted address: what they need to deliver.
    const withAdmin = await adminCreates(info, {
      title: `${prefix}due today`,
      assignees: [crewId, await memberIdOf(admin(info))],
      due: later,
      more: {
        description: "10 product photos.\nLike this https://example.com/very/long/address one.",
      },
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: withAdmin });
    await moveDue(info, withAdmin, istInstant(todayIST(), "23:59"));

    await signIn(page, crew(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);

    // The strip is the first thing under the title bar (ROADMAP 6.1).
    const strip = page.locator('[data-slot="attendance-strip"]');
    await expect(strip).toBeVisible();
    const notNotedSection = section(page, "my-day-group-not_noted");
    const overdueSection = section(page, "my-day-group-overdue");
    await expect(notNotedSection).toContainText(`${prefix}not noted`);
    await expect(overdueSection).toContainText(`${prefix}overdue`);
    // In the Tasks tab's order: Not noted above Overdue, both under the strip.
    const stripBox = await strip.boundingBox();
    const notNotedBox = await notNotedSection.boundingBox();
    const overdueBox = await overdueSection.boundingBox();
    expect(stripBox!.y).toBeLessThan(notNotedBox!.y);
    expect(notNotedBox!.y).toBeLessThan(overdueBox!.y);
    // Their row says who is with them and what to hand in (owner 22 Dec 2026): the brief in one run
    // of words, a pasted address as "(link)"; the whole of it is on the task's page.
    const dueToday = section(page, "my-day-group-due_today")
      .locator('[data-slot="task-row"]')
      .filter({ hasText: `${prefix}due today` });
    await expect(dueToday.locator('[data-slot="task-row-note"]')).toHaveText(
      `With Test Day Admin (${info.project.name}) · 10 product photos. Like this (link) one.`,
    );
    // Upcoming is never exception rows (decision 1): since V5b (major change 1, FINAL 8) it is
    // named in This week, by its day and time, opening the task.
    await expect(taskRow(page, `${prefix}upcoming`)).toHaveCount(0);
    const week = section(page, "my-day-events");
    const upcomingRow = week
      .locator('[data-slot="week-row"][data-kind="due"]')
      .filter({ hasText: `${prefix}upcoming` });
    if ((await upcomingRow.count()) === 0) {
      // The week is past its cap (five days, eight rows) with other work: "See the week".
      await expect(week.locator('[data-slot="today-see-the-week"]')).toBeVisible();
    } else {
      await expect(upcomingRow.locator('[data-slot="week-row-when"]')).toHaveText("Due 6 pm");
      await expect(upcomingRow.getByRole("link")).toHaveAttribute("href", `/tasks/${upcoming}`);
    }
    // Tomorrow's shoot as an event row in Tomorrow's block: from when until when, the title, and the
    // place under it (owner 22 Dec 2026: the Crew see everything they need to turn up).
    const event = week
      .locator(`[data-slot="week-day"][data-date="${tomorrow}"] [data-slot="week-row"]`)
      .filter({ hasText: `${prefix}shoot` });
    await expect(event.locator('[data-slot="week-row-when"]')).toHaveText("10 am – 12 pm");
    await expect(event.locator('[data-slot="week-row-detail"]')).toHaveText("Studio 3");
    // Nothing twice: the week leaves out what the list beside it says.
    for (const said of ["due today", "not noted", "overdue"]) {
      await expect(week).not.toContainText(`${prefix}${said}`);
    }
    await expect(event.getByRole("link")).toHaveAttribute("href", `/tasks/${shoot}`);
    // PP-crew-2: Suggest a task is a quiet link at the foot; no sign-out row (decision 3).
    const suggest = page.locator('[data-slot="suggest-task"]');
    await expect(suggest).toHaveAttribute("data-variant", "ghost");
    await expect(suggest).toHaveAttribute("data-quiet", "");
    await expect(page.locator("main")).not.toContainText(/Sign out/i);

    // A row opens the task.
    await taskRow(page, `${prefix}not noted`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${notNoted}$`));
  });

  test("nothing waiting: the empty line, and a holiday-free week says nothing more", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    // The Admin is never given a task in this file: their My Day has no exception rows.
    await removeTasksTitled(prefixOf(info));
    await signIn(page, admin(info), PASSWORD);
    await page.goto("/my-day");
    await expect(page.locator('[data-slot="my-day-empty"]')).toHaveText("Nothing needs you today.");
  });

  test("the Owner has no day: My Day sends them to Today", async ({ page, reloadGuard }, info) => {
    test.skip(info.project.name !== "desktop", "one check is enough");
    await signIn(page, USERS.owner.email, USERS.owner.password);
    // Today, the Owner's home, never No access (the Owner's re-check, 19 Dec 2026). The redirect is
    // answered after the shell has streamed, so Next finishes it as a document load.
    reloadGuard.allow(/\/today$/);
    await page.goto("/my-day");
    await expect(page).toHaveURL(/\/today$/);
  });

  test("a tap while My Day re-reads moves to its screen without loading the page in full", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the title bar's bell is the phone's");
    const prefix = prefixOf(info);
    const crewId = await memberIdOf(crew(info));
    const id = await adminCreates(info, {
      title: `${prefix}heard`,
      assignees: [crewId],
      due: istInstant(workingDay(6), "18:00"),
    });
    await signIn(page, crew(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-live-dashboard", "on");
    const refresh = await holdNextRefresh(page, "/my-day");
    // A change to their own task lands: the screen re-reads, and that re-read is held.
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: id });
    await refresh.held;
    await page.locator('[data-slot="header-bell"]:visible').click();
    refresh.release();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(pageHeader(page)).toContainText(/alerts|notifications/i);
    await hydrated(page);
  });

  test("a change heard just before leaving My Day never re-reads the screen it moved to", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    const crewId = await memberIdOf(crew(info));
    // Realtime's frames as they arrive, and the screen fetches of My Day (when each went out and
    // whether it was answered), in one order.
    let order = 0;
    const frames: { at: number; text: string }[] = [];
    page.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        const text = String(payload);
        if (text.includes("postgres_changes")) frames.push({ at: ++order, text });
      });
    });
    const myDay: { at: number; answered: boolean }[] = [];
    page.on("request", (request) => {
      const headers = request.headers();
      if (
        headers["rsc"] === "1" &&
        !headers["next-router-prefetch"] &&
        new URL(request.url()).pathname === "/my-day"
      ) {
        const entry = { at: ++order, answered: false };
        myDay.push(entry);
        void request.response().then(() => (entry.answered = true));
      }
    });
    await signIn(page, crew(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-live", "on");
    await expect(page.locator("html")).toHaveAttribute("data-live-dashboard", "on");
    // The task is made once the page listens, and its own notice is heard and re-read here first.
    // Realtime reads the database's log in order (and behind, under load), so once this notice's
    // frame has come no older change is still on its way to land after the tap (2 Dec 2026).
    const id = await adminCreates(info, {
      title: `${prefix}left`,
      assignees: [crewId],
      due: istInstant(workingDay(6), "18:00"),
    });
    const frameOf = (table: string, event: string) =>
      frames.find(
        ({ text }) =>
          text.includes(`"${table}"`) && text.includes(`"${event}"`) && text.includes(id),
      );
    await expect.poll(() => frameOf("notifications", "INSERT") !== undefined).toBe(true);
    const notice = frameOf("notifications", "INSERT")!.at;
    await expect.poll(() => myDay.some((fetch) => fetch.at > notice && fetch.answered)).toBe(true);
    // Every screen fetch of /leave from the tap on: the move's own, and any re-read after it.
    const fetches: string[] = [];
    page.on("request", (request) => {
      const headers = request.headers();
      if (
        headers["rsc"] === "1" &&
        !headers["next-router-prefetch"] &&
        new URL(request.url()).pathname === "/leave"
      )
        fetches.push(request.url());
    });
    // A change to their own task is heard on the day screen's channel (the acknowledgement: an
    // UPDATE of their task_assignees row), and the screen is left before its re-read is due.
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: id });
    await expect.poll(() => frameOf("task_assignees", "UPDATE") !== undefined).toBe(true);
    await page.locator('a[href="/leave"]:visible').first().click();
    await expect(page).toHaveURL(/\/leave$/);
    await expect(pageHeader(page)).toContainText(/leave/i);
    // Past the re-read's moment (400 ms after the event) and its answer.
    await page.waitForTimeout(1_500);
    expect(fetches, "the move's own fetch, and no re-read after it").toHaveLength(1);
  });

  test("installed: My Day → a task → one back lands on My Day", async ({ page }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const prefix = prefixOf(info);
    await removeTasksTitled(`${prefix}back`);
    const crewId = await memberIdOf(crew(info));
    const id = await adminCreates(info, {
      title: `${prefix}back`,
      assignees: [crewId],
      due: istInstant(workingDay(6), "18:00"),
    });
    await runInstalled(page);
    await signIn(page, crew(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);
    await taskRow(page, `${prefix}back`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${id}$`));
    await expectBackStack(page, [{ url: /\/my-day$/ }]);
  });
});

test.describe("the Owner's Today (6.2)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("Needs you first, then Attention (the overdue task), then attendance and revenue, and the week (22 Dec 2026)", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const crewId = await memberIdOf(crew(info));
    const late = await adminCreates(info, {
      title: `${prefix}late for the Owner`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: late });
    // Late since early today: a deadline of the week's own first day, which the week must leave out.
    await moveDue(info, late, istInstant(todayIST(), "00:01"));
    // A task due today: a deadline row in This week.
    const dueToday = await adminCreates(info, {
      title: `${prefix}due today`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await moveDue(info, dueToday, istInstant(todayIST(), "23:00"));
    // Approved leave on two working days this week: This week's one grouped leave row.
    await resetAttendanceAndLeave(crewId);
    const request = await rpcAs<string>(crew(info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: workingDay(1),
      end_date: nextWorkingDay(workingDay(1)),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
      request_id: request,
      decision: "approve",
    });

    await page.goto("/today");
    await hydrated(page);
    // Needs you (the approvals; with none waiting, its one quiet line), then Attention (only when
    // something is red: here the overdue task), then attendance and the month's revenue, a line
    // each. On a phone Team today comes after Attention and This week is last; from an 896 px
    // content width (a 1280 px laptop) both are the right column (major change 1), checked after.
    const always = [
      ':is([data-slot="today-approvals"], [data-slot="today-approvals-empty"])',
      '[data-slot="today-attention"]',
      '[data-slot="today-glance"]',
    ];
    const order = isPhone(info)
      ? [
          always[0]!,
          always[1]!,
          '[data-slot="team-today-narrow"]',
          always[2]!,
          '[data-slot="today-events"]',
        ]
      : always;
    await expect(page.locator('[data-slot="today-attention"]:visible').first()).toBeVisible();
    let previous = -1;
    for (const selector of order) {
      // The shown copy: React reveals a streamed section in batches, and until then the only
      // copy is the hidden one it streamed in (see `pageHeader`).
      const shown = page.locator(`${selector}:visible`).first();
      if (!always.includes(selector) && (await shown.count()) === 0) continue;
      await expect(shown, selector).toBeVisible();
      const box = await shown.boundingBox();
      expect(box, selector).not.toBeNull();
      expect(box!.y, `${selector} comes after the one before`).toBeGreaterThan(previous);
      previous = box!.y;
    }
    if (!isPhone(info)) {
      // The laptop's right column: This week starts at the main column's top, right of it.
      const main = await page.locator('[data-slot="owner-today"]').boundingBox();
      const week = await page.locator('[data-slot="day-week"]').boundingBox();
      expect(main).not.toBeNull();
      expect(week).not.toBeNull();
      expect(week!.x).toBeGreaterThanOrEqual(main!.x + main!.width);
      expect(Math.abs(week!.y - main!.y)).toBeLessThanOrEqual(1);
    }
    // No "Needs you" list of people: the attendance line carries them (decision 24).
    await expect(page.locator('[data-slot="today-needs-you"]')).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("Everyone's in.");
    // PP-today-1: the date line under the title ("Thursday, 22 October").
    const dateWords = new RegExp(
      `^${new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(Date.parse(`${todayIST()}T06:30:00Z`)).replace(/ /, ", ")}`,
    );
    if (isPhone(info)) await expect(page.locator('[data-slot="day-date"]')).toHaveText(dateWords);
    else await expect(pageHeader(page).locator("p").first()).toHaveText(dateWords);
    // Nothing that has no data yet (decision 4): no item approvals or client progress, and no
    // revenue but v2.5's own line at the end (R5), its amounts masked (`revenue-daily.spec`).
    const outsideTheLine = await page.locator("main").evaluate((main) => {
      const copy = main.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[data-slot="today-revenue"]').forEach((line) => line.remove());
      return copy.textContent ?? "";
    });
    expect(outsideTheLine).not.toMatch(/revenue|client progress|coming soon/i);
    await expect(page.locator('[data-slot="today-revenue-masked"]:visible')).toContainText("₹ •••");

    // The overdue task is a risk row (the first five, or behind "See all").
    const risk = page
      .locator('[data-slot="risk-row"]')
      .filter({ hasText: `${prefix}late for the Owner` });
    await expect(risk).toHaveCount(1);
    // A name and what is wrong with it (owner 22 Dec 2026): the task and how late it is. Whom it is
    // with is their photo, said to a screen reader and in the tooltip; the rest is on the task.
    await expect(risk.locator('[data-slot="approval-title"]')).toHaveText(
      `${prefix}late for the Owner, ${crewName(info)}`,
    );
    await expect(risk.locator('[data-slot="approval-title"] .sr-only')).toHaveText(
      `, ${crewName(info)}`,
    );
    await expect(risk.getByRole("link")).toHaveAttribute("title", crewName(info));
    await expect(risk.locator('[data-slot="person-avatar"]')).toHaveCount(1);
    const wrong = risk.locator('[data-slot="approval-waiting"]');
    await expect(wrong, "an overdue row's dot is red").toHaveAttribute("data-tone", "danger");
    await expect(wrong).toHaveText(/^\d+ (min|h|days?) late$/);
    await expect(risk.locator('[data-slot="approval-detail"]')).toHaveCount(0);
    // Every risk row alike: the title, one dot with its words (red or amber, never colour alone),
    // then ›; no chip and no icon but the chevron.
    const riskRows = page.locator('[data-slot="risk-row"]:visible');
    for (let index = 0; index < (await riskRows.count()); index++) {
      const row = riskRows.nth(index);
      await expect(row.locator('[data-slot="badge"], [data-slot="status-dot"]')).toHaveCount(0);
      await expect(row.locator("svg")).toHaveCount(1);
      const alert = row.locator('[data-slot="approval-waiting"]');
      await expect(alert).toHaveCount(1);
      await expect(alert).toHaveText(/\S/);
      expect(await alert.getAttribute("data-tone")).toMatch(/^(danger|attention)$/);
    }

    // This week as an agenda (owner 22 Dec 2026: "a task name is enough"): a block per day with
    // something in it, each row when, then the name; no chip, no place and no ›. This project's Crew
    // member's leave is one grouped row, never "1 on leave" a day. What the page already says is
    // left out: late work is Attention's, who is away today is Team today's.
    const week = section(page, "today-events");
    await expect(week.locator('[data-slot="week-day"]').first()).toBeVisible();
    const labels = await week.locator('[data-slot="week-day-label"]').allInnerTexts();
    for (const label of labels) {
      expect(label).toMatch(/^(Today|Tomorrow|[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2})$/);
    }
    const todayBlock = week.locator(`[data-slot="week-day"][data-date="${todayIST()}"]`);
    // No block for a day with nothing left to say (after 11 pm IST this test's task is late).
    if ((await todayBlock.count()) > 0) {
      await expect(todayBlock.locator('[data-slot="week-day-label"]')).toHaveText("Today");
    }
    // This test's task due today is a row by name (PP-today-4), unless the shared week is already
    // at its cap: a day lists its holiday, leave and events before its deadlines, and the Owner's
    // week shows at most OWNER_WEEK_ROWS rows (`week.ts`), so on a database where other specs put
    // more than that in today, today's deadlines are behind "See the week" (proved 2 Nov: nine
    // approved leaves today hid the row). The cut is then what is checked.
    const due = todayBlock
      .locator('[data-slot="week-row"][data-kind="due"]')
      .filter({ hasText: `${prefix}due today` });
    // Once 11 pm IST has passed (a late run) the task is overdue: Attention's, no longer the week's.
    if (systemClock().getTime() > Date.parse(istInstant(todayIST(), "23:00"))) {
      await expect(due).toHaveCount(0);
      await expect(
        page.locator('[data-slot="risk-row"]').filter({ hasText: `${prefix}due today` }),
      ).toHaveCount(1);
    } else if ((await due.count()) === 0) {
      await expect(todayBlock.locator('[data-slot="week-row"]')).toHaveCount(OWNER_WEEK_ROWS);
      await expect(week.locator('[data-slot="today-see-the-week"]')).toBeVisible();
    } else {
      await expect(due).toHaveCount(1);
      // A deadline's time column says so: "Due 11 pm".
      await expect(due.locator('[data-slot="week-row-when"]')).toHaveText("Due 11 pm");
      await expect(due.locator('[data-slot="week-row-title"]')).toHaveText(`${prefix}due today`);
      await expect(due.getByRole("link")).toHaveAttribute("href", `/tasks/${dueToday}`);
    }
    // The late task is said once, in Attention.
    await expect(week).not.toContainText(`${prefix}late for the Owner`);
    const rows = week.locator('[data-slot="week-row"]');
    expect(await rows.count()).toBeLessThanOrEqual(OWNER_WEEK_ROWS);
    for (let index = 0; index < (await rows.count()); index++) {
      const row = rows.nth(index);
      await expect(row.locator('[data-slot="week-row-when"]')).toHaveText(
        /^(Holiday|On leave|Half day|All day|\d{1,2}(?::\d{2})? (am|pm)|Due \d{1,2}(:\d{2})? (am|pm))$/,
      );
      await expect(row.locator('[data-slot="week-row-title"]')).toHaveText(/\S/);
      await expect(row.locator('svg, [data-slot="badge"]')).toHaveCount(0);
      const kind = await row.getAttribute("data-kind");
      if (kind === "event" || kind === "due") {
        await expect(row.getByRole("link")).toHaveAttribute("href", /^\/tasks\//);
      }
    }
    // The leave row sits in its first day's block, right after any holiday, so it shows unless
    // the shared week is already past its cap (five days, six rows), which says "See the week".
    const leaveBlock = week.locator(`[data-slot="week-day"][data-date="${workingDay(1)}"]`);
    if ((await leaveBlock.count()) === 0) {
      await expect(week.locator('[data-slot="today-see-the-week"]')).toBeVisible();
    }
    const leaveRows = week
      .locator('[data-slot="week-row"][data-kind="leave"]')
      .filter({ hasText: crewName(info) });
    if ((await leaveRows.count()) === 0) {
      // Cut inside the block (its other rows came first): the rest is behind "See the week".
      await expect(week.locator('[data-slot="today-see-the-week"]')).toBeVisible();
    } else {
      await expect(leaveRows).toHaveCount(1);
      await expect(leaveRows.locator('[data-slot="week-row-when"]')).toHaveText("On leave");
      // The person and the span's end in one line, the leave said once.
      const name = crewName(info).replace(/[()]/g, "\\$&");
      await expect(leaveRows.locator('[data-slot="week-row-title"]')).toHaveText(
        new RegExp(`^${name} until \\S`),
      );
    }
    await expect(week).not.toContainText(/\d+ on leave/);
    // Team today beside it has the way to the Calendar; the week ends in "See the week" when cut.
    await expect(week.locator('[data-slot="open-calendar"]')).toHaveCount(0);

    // v3.2: no "Today's tasks" line (nothing twice: the deadlines are in This week, the overdue in
    // Attention).
    await expect(page.locator('[data-slot="today-tasks-due"]')).toHaveCount(0);
    await resetAttendanceAndLeave(crewId);
  });

  test("Needs you: a name and its one fact, one button each, how long it waited only from a day; +n more only when cut (22 Dec 2026)", async ({
    page,
  }, info) => {
    const crewId = await memberIdOf(crew(info));
    await resetAttendanceAndLeave(crewId);
    // Something waits for the Owner: this project's own leave request, far off the week.
    await rpcAs(crew(info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: workingDay(40),
      end_date: workingDay(40),
    });
    try {
      if (isPhone(info)) await runInstalled(page);
      await page.goto("/today");
      await hydrated(page);
      // The list has the same height in the server's first flush as with all its rows in (X5,
      // loading-screens:790: it streamed empty, then its rows pushed the card down): each group's
      // fallback traces its rows.
      const { firstFlush, allIn } = await streamedHeights(page, "/today", "today-approval-rows");
      expect(firstFlush, "Needs you's list in the first flush, then with all its rows in").toBe(
        allIn,
      );
      const needs = section(page, "today-approvals");
      await expect(needs).toBeVisible();
      // No heading per kind: the groups' rows share one list.
      await expect(needs.locator('[data-slot="approval-group"]')).toHaveCount(0);
      const rows = needs.locator(
        '[data-slot="today-approval-rows"] [data-slot="approval-row"]:visible',
      );
      await expect(rows.first()).toBeVisible();
      const shown = await rows.count();
      expect(shown).toBeGreaterThan(0);
      expect(shown).toBeLessThanOrEqual(5);
      // Every row measured in one pass over the page as it is: another project's fixtures come and
      // go on the shared Owner's Today (a live refresh redraws the list), so the rows are read
      // together, never one locator at a time.
      const measured = await rows.evaluateAll((els) =>
        els.map((row) => {
          const middle = (el: Element | null) => {
            if (!el) return null;
            const box = el.getBoundingClientRect();
            return box.height > 0 ? box.top + box.height / 2 : null;
          };
          const buttons = [...row.querySelectorAll<HTMLElement>("[data-variant]")];
          const waited = row.querySelector<HTMLElement>('[data-slot="approval-waiting"]');
          const detail = row.querySelector('[data-slot="approval-detail"]');
          return {
            group: row.getAttribute("data-group"),
            // A row from 26 rem wide is one line (`CompactLine`): a laptop's.
            wide:
              (row.querySelector('[data-slot="approval-row-open"] > span')?.clientWidth ?? 0) >=
              26 * 16,
            kind: row.querySelector('[data-slot="approval-kind"]')?.textContent?.trim() ?? "",
            buttons: buttons.map((button) => ({
              label: button.innerText.trim(),
              variant: button.getAttribute("data-variant"),
              height: button.getBoundingClientRect().height,
              middle: middle(button),
            })),
            title: middle(row.querySelector('[data-slot="approval-title"]')),
            detail: detail
              ? { text: detail.textContent?.trim() ?? "", middle: middle(detail) }
              : null,
            waited: waited
              ? { words: waited.innerText.trim(), tone: waited.getAttribute("data-tone") }
              : null,
          };
        }),
      );
      for (const row of measured) {
        // The kind's words. v1.9 W4 Q2: early-leave requests too ("Leaving early", "Left early"),
        // first. An attendance day, extra work and a task have none: their own words say it ("Absent
        // (proposed) · Mon 21", "Overtime 2 h · Sun 20", "Due Mon 21 Dec").
        expect(["Leaving early", "Left early", "", "Leave", "Expense"]).toContain(row.kind);
        // One button: Approve, or Review where the decision needs the review. Outlined and neutral in
        // every row, Approve and Review alike: no solid button repeated down the list (owner
        // 2026-10-09, ARCHITECTURE §14.1), and a 44px target on a phone.
        expect(row.buttons).toHaveLength(1);
        const [button] = row.buttons;
        expect(button?.label).toBe(
          row.group === "extra-work" || row.group === "expenses" ? "Review" : "Approve",
        );
        expect(button?.variant).toBe("secondary");
        if (isPhone(info)) {
          expect(button?.height ?? 0, `${button?.label} is a 44px target`).toBeGreaterThanOrEqual(
            44,
          );
        }
        // The name and its one fact: side by side where the row is wide, the fact under the name on
        // a phone (owner 22 Dec 2026); the button beside both.
        expect(row.title, "the name is on screen").not.toBeNull();
        expect(row.detail?.text ?? "").toMatch(/\S/);
        if (row.group === "tasks") expect(row.detail?.text ?? "").toMatch(/^Due \S/);
        const drop = (row.detail?.middle ?? Number.NaN) - (row.title ?? Number.NaN);
        if (row.wide) {
          expect(Math.abs(drop), "the fact on the name's own line").toBeLessThanOrEqual(2);
        } else {
          expect(drop, "the fact on the line under the name").toBeGreaterThanOrEqual(12);
        }
        expect(
          Math.abs((button?.middle ?? Number.NaN) - (row.title ?? Number.NaN)),
          "the button beside the words",
        ).toBeLessThanOrEqual(24);
        // How long it has waited: only from a day, amber from one, red from three, in words that
        // say it is a wait (a leave row's "1 day" read as its length).
        if (row.waited) {
          const match = row.waited.words.match(/^Waiting (\d+) days?$/);
          expect(match, row.waited.words).not.toBeNull();
          expect(row.waited.tone).toBe(Number(match?.[1]) >= 3 ? "danger" : "attention");
        }
      }
      // One solid button per layer (§14.1): none in the list.
      await expect(
        needs.locator(
          '[data-variant="strong"], [data-variant="primary"], [data-variant="approve"]',
        ),
      ).toHaveCount(0);
      // At most five decision rows (a folded row counts once), then "+n more" only when the list is
      // cut, the card's last row; n is never more than the heading's count.
      const total = Number(
        (await page.locator("#today-approvals-title").innerText()).match(/· (\d+)/)?.[1],
      );
      const decisionRows = await needs
        .locator(
          '[data-slot="today-approval-rows"] > li:not([data-slot="today-my-task-row"], [data-slot^="today-see-all-"])',
        )
        .count();
      expect(decisionRows).toBeLessThanOrEqual(5);
      const moreLink = page.locator('[data-slot="today-see-all-approvals"]:visible');
      if ((await moreLink.count()) > 0) {
        expect(decisionRows, "cut only at five rows").toBe(5);
        const n = Number((await moreLink.innerText()).match(/^\+(\d+) more$/)?.[1]);
        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThan(total);
      } else {
        expect(total, "nothing cut: every waiting item is on Today").toBeGreaterThanOrEqual(shown);
      }

      if (isPhone(info)) {
        // A tap on the row opens its review; back closes it and stays on Today (§14.2 a). (An
        // early-leave row opens Approvals instead: the first row of another kind.)
        await needs
          .locator(
            '[data-slot="today-approval-rows"] [data-slot="approval-row"]:not([data-group^="early-leave"])',
          )
          .first()
          .locator('[data-slot="approval-row-open"]')
          .click();
        const sheet = page.locator('[data-slot="review-sheet"]');
        await expect(sheet).toBeVisible();
        await expectBackStack(page, [{ closes: sheet, url: /\/today$/ }]);
      }
    } finally {
      await resetAttendanceAndLeave(crewId);
    }
  });

  test("a tap the moment Today is live never loads the whole document, even with the approvals' chunk late (X5)", async ({
    page,
  }, info) => {
    const crewId = await memberIdOf(crew(info));
    await resetAttendanceAndLeave(crewId);
    await rpcAs(crew(info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: workingDay(41),
      end_date: workingDay(41),
    });
    // The approvals preview's code (its rows' `approval-row` slot) lands 3 s after the rest: a
    // weak network. Its own boundary keeps the wait to its rows; without one, everything up to
    // the page's boundary waits for it, and a tap there loads the whole document (`me-lazy.tsx`).
    let late = 0;
    await page.route("**/_next/static/chunks/*.js*", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('"approval-row"')) {
        late += 1;
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
      await route.fulfill({ response, body });
    });
    let documents = 0;
    await page.goto("/today", { waitUntil: "commit" });
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.resourceType() === "document") documents += 1;
    });
    await expect(page.locator("html")).toHaveAttribute("data-chrome", /.*/);
    await page.locator('[data-slot="today-attendance-row"] a').click();
    await expect(page).toHaveURL(/\/today\/people/);
    await expectSettled(page);
    expect(late, "the preview's chunk was held").toBeGreaterThan(0);
    expect(documents, "the tap was the app's, not a whole-document load").toBe(0);
  });

  test("Needs you folds a person's several waiting days into one row; the count is the Approvals badge's (L8; v3.2)", async ({
    page,
  }, info) => {
    const crewId = await memberIdOf(crew(info));
    await resetAttendanceAndLeave(crewId);
    // Three old working days the 23:59 job proposed as absent (the oldest waiting, so shown first).
    const days = [workingDay(-200), workingDay(-197), workingDay(-194)].filter(
      (day, index, all) => all.indexOf(day) === index,
    );
    for (const day of days) {
      await serviceInsert("attendance_days", {
        member_id: crewId,
        work_date: day,
        state: "pending_review",
        final_status: "absent",
        proposed_by_system: true,
      });
    }
    try {
      await page.goto("/today");
      await hydrated(page);
      const needs = section(page, "today-approvals");
      const folded = needs.locator('[data-slot="approval-person-row"]', {
        hasText: crewName(info),
      });
      await expect(folded).toHaveCount(1);
      await expect(folded.locator('[data-slot="approval-detail"]')).toHaveText(
        `${days.length} days proposed absent`,
      );
      await expect(folded).toContainText("Review");
      // It opens Approvals with every one of those days in view.
      await expect(folded.getByRole("link")).toHaveAttribute("href", "/approvals?all=attendance");
      // No single row for those days remains.
      await expect(
        needs.locator('[data-slot="approval-row"]', { hasText: crewName(info) }),
      ).toHaveCount(0);
      // v3.2 (one truth spec §A, replacing B2's row count): the heading's number is the Approvals
      // badge's, every waiting item counted (the folded row's days each), capped at 99+.
      const total = Number(
        (await page.locator("#today-approvals-title").innerText()).match(/· (\d+)/)?.[1],
      );
      const badge = /^\s*(\d+\+?)/.exec(
        (await page
          .locator('[data-nav="approvals"] [data-slot="nav-badge"]:visible')
          .first()
          .textContent()) ?? "",
      )?.[1];
      expect(total).toBeGreaterThanOrEqual(days.length);
      expect(badge).toBe(total > 99 ? "99+" : String(total));
      await folded.getByRole("link").click();
      await expect(page).toHaveURL(/\/approvals\?all=attendance$/);
      // Every one of those days is there, however many others wait.
      await expect(approvalRowOf(page, "attendance", crewId)).toHaveCount(days.length);
    } finally {
      await resetAttendanceAndLeave(crewId);
    }
  });

  test("Attendance is one line: who is in, then only what is out of the ordinary, whole at every width (22 Dec 2026)", async ({
    page,
  }, info) => {
    const crewId = await memberIdOf(crew(info));
    const yesterday = addISTDays(todayIST(), -1);
    await resetAttendanceAndLeave(crewId);
    // Yesterday this project's Crew member started and never ended (the red fact, from the End-day
    // cutoff on); today they have not started (the amber one).
    await serviceInsert("attendance_days", {
      member_id: crewId,
      work_date: yesterday,
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: istInstant(yesterday, "09:00"),
      started_at: istInstant(yesterday, "09:00"),
      end_not_recorded: true,
    });
    try {
      await page.goto("/today");
      await hydrated(page);
      // The shown copy: React reveals a streamed section in batches, and until then the only copy
      // is the hidden one it streamed in (see `pageHeader`), with no boxes to measure.
      const row = page.locator('[data-slot="today-attendance-row"]:visible');
      await expect(row).toBeVisible();
      const facts = row.locator('[data-slot="today-attendance-fact"]');
      await expect(facts.first()).toHaveText(/^\d+ in$/);
      await expect(facts.first()).toHaveAttribute("data-tone", "neutral");
      const shown = await facts.evaluateAll((els) =>
        els.map((el) => {
          const box = el.getBoundingClientRect();
          const line = el.closest("li")!.getBoundingClientRect();
          return {
            key: el.getAttribute("data-fact"),
            tone: el.getAttribute("data-tone"),
            words: el.textContent?.trim() ?? "",
            dot: el.querySelectorAll("[aria-hidden]").length,
            lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)),
            inside: box.left >= line.left && box.right <= line.right,
          };
        }),
      );
      // Only these, in this order, each above zero; colour never alone (a dot goes with the words).
      const order = ["day_off", "in", "not_chosen", "absent", "end_not_recorded", "late"];
      expect(shown.map((fact) => fact.key)).toEqual(
        order.filter((key) => shown.some((fact) => fact.key === key)),
      );
      expect(shown.find((fact) => fact.key === "not_chosen")).toMatchObject({
        tone: "attention",
        words: expect.stringMatching(/^[1-9]\d* not started$/),
      });
      for (const fact of shown) {
        expect(fact.dot, `${fact.words}: a dot only when it asks for a look`).toBe(
          fact.tone === "neutral" ? 0 : 1,
        );
        expect(fact.lines, `${fact.words} on one line`).toBe(1);
        expect(fact.inside, `${fact.words} inside the card`).toBe(true);
      }
      // Leave is Team today's and the days waiting are Needs you's: neither is said again here.
      await expect(row).not.toContainText(/leave|wait/i);
      // The days not ended yesterday, from the End-day cutoff on (the Owner's setting).
      const [settings] = await serviceSelect<{ end_day_cutoff_time: string }>(
        "org_settings?select=end_day_cutoff_time",
      );
      const nowIST = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).format(systemClock());
      const unended = shown.find((fact) => fact.key === "end_not_recorded");
      if (nowIST >= (settings?.end_day_cutoff_time ?? "05:00:00")) {
        expect(unended).toMatchObject({
          tone: "danger",
          words: expect.stringMatching(/^[1-9]\d* didn't end yesterday$/),
        });
      } else {
        expect(unended).toBeUndefined();
      }
      // One target, a whole row, to everyone.
      const link = row.getByRole("link");
      await expect(link).toHaveAttribute("href", "/today/people");
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    } finally {
      await resetAttendanceAndLeave(crewId);
    }
  });

  test('a task waiting for the Owner after the Admin\'s check reads "Admin approved · needs you", never "Checked"; on Tasks, "To approve"', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "one check is enough: the Owner is shared");
    const prefix = prefixOf(info);
    await removeTasksTitled(`${prefix}checked`);
    const crewId = await memberIdOf(crew(info));
    const id = await adminCreates(info, {
      title: `${prefix}checked`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: id });
    await rpcAs(crew(info), PASSWORD, "task_submit_done", { task_id: id });
    await rpcAs(admin(info), PASSWORD, "task_review", { task_id: id, decision: "approved" });
    try {
      // The task's page and its panel on Approvals say what it asks of the Owner.
      await page.goto(`/tasks/${id}`);
      const glance = page.locator('[data-slot="task-glance"]');
      await expect(glance).toContainText("Admin approved · needs you");
      await expect(glance).not.toContainText("Checked");
      await openApprovals(page);
      const row = page
        .locator('[data-slot="approval-group"][data-group="tasks"] [data-slot="approval-row"]')
        .filter({ hasText: `${prefix}checked` });
      await expect(await openReview(row)).toContainText("Admin approved · needs you");
      // The full list says the same.
      await page.goto("/tasks/all?state=review");
      const listed = page
        .locator('[data-slot="data-card"]:visible, [data-slot="table-row"]:visible')
        .filter({ hasText: `${prefix}checked` });
      await expect(listed).toContainText("Admin approved · needs you");
      // B3: on Tasks it sits under Needs you, never under Open tasks; B2: the heading counts
      // exactly the rows the section shows (task rows and link rows).
      await page.goto("/tasks");
      const needs = section(page, "tasks-needs-you");
      const needsRow = needs
        .locator('[data-slot="task-row"]')
        .filter({ hasText: `${prefix}checked` });
      // One fact and what it asks, once (owner, 22 Dec 2026): the deadline and "To approve"; who
      // checked it and whose it is are on the task's page (above) and in Approvals.
      await expect(needsRow.locator('[data-slot="approval-waiting"]')).toHaveText("To approve");
      await expect(needsRow.locator('[data-slot="approval-detail"]')).toHaveText(
        /^Due [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/,
      );
      await expect(needsRow).not.toContainText(/Admin approved|Waiting for your approval/);
      // Counted as rows, so the claim holds when Open tasks has nothing else and draws no section
      // at all (FINAL 1): the old `not.toContainText` on a missing section failed whenever the
      // database had no other open task (X5, dashboards:765).
      await expect(
        page
          .locator('[data-slot="tasks-open"] [data-slot="task-row"]')
          .filter({ hasText: `${prefix}checked` }),
      ).toHaveCount(0);
      await expect
        .poll(async () => {
          await page.reload();
          const heading = (await needs.locator("h2").innerText()).match(/· (\d+)/)?.[1];
          const rows = await needs
            .locator(
              '[data-slot="task-row"], [data-slot="tasks-to-approve"], [data-slot="tasks-requests-waiting"]',
            )
            .count();
          return Number(heading ?? 0) === rows;
        })
        .toBe(true);
    } finally {
      await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
        task_id: id,
        decision: "approved",
      });
    }
  });

  test("the attendance line opens everyone, and a group is one more tap", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="today-attendance-row"] a').click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await expect(pageHeader(page)).toContainText("Everyone today");
    const filter = page.locator('[data-slot="people-filter"]');
    await expect(filter.locator('[aria-current="page"]')).toHaveText("Everyone");
    await expect(page.locator('[data-slot="people-board"] h2').first()).toBeVisible();
    await hydrated(page);
    await filter.getByRole("link", { name: "Not started" }).click();
    await expect(page).toHaveURL(/\/today\/people\?group=not_chosen$/);
    await expect(filter.locator('[aria-current="page"]')).toHaveText("Not started");
    await expect(
      page.locator('[data-slot="people-board"] h2, [data-slot="people-board-empty"]').first(),
    ).toBeVisible();
  });

  test("yesterday's End day not recorded: the red fact from the cutoff, and who it is one tap in (decision 24, amended)", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const crewId = await memberIdOf(crew(info));
    const yesterday = addISTDays(todayIST(), -1);
    await resetAttendanceAndLeave(crewId);
    // Yesterday this project's Crew member started and never ended; the Owner has not decided it.
    await serviceInsert("attendance_days", {
      member_id: crewId,
      work_date: yesterday,
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: istInstant(yesterday, "09:00"),
      started_at: istInstant(yesterday, "09:00"),
      end_not_recorded: true,
    });
    // The count shows from the End-day cutoff (the Owner's setting) through the rest of today;
    // before it yesterday can still be ended. Both sides are the rule, so the check follows the
    // clock it runs at.
    const [settings] = await serviceSelect<{ end_day_cutoff_time: string }>(
      "org_settings?select=end_day_cutoff_time",
    );
    const nowIST = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(systemClock());
    const afterCutoff = nowIST >= (settings?.end_day_cutoff_time ?? "05:00:00");
    const row = page.locator('[data-slot="board-row"]').filter({ hasText: crewName(info) });

    await page.goto("/today");
    await hydrated(page);
    const fact = page.locator(
      '[data-slot="today-attendance-row"] [data-slot="today-attendance-fact"][data-fact="end_not_recorded"]',
    );
    const yesterdayRow = page
      .locator('[data-slot="board-yesterday-row"]')
      .filter({ hasText: crewName(info) });
    if (afterCutoff) {
      await expect(fact).toBeVisible();
      await expect(fact).toHaveAttribute("data-tone", "danger");
      await expect(fact).toHaveText(/^[1-9]\d* didn't end yesterday$/);
      // One tap in: who, first on the board, under the words tapped (owner 22 Dec 2026).
      await page.locator('[data-slot="today-attendance-row"] a').click();
      await expect(page).toHaveURL(/\/today\/people$/);
      const first = page.locator('[data-slot="people-board"] section').first();
      await expect(first.locator("h2")).toHaveText(/^Didn't end yesterday [1-9]\d*$/);
      await expect(yesterdayRow).toContainText("Started 9 am");
      await expect(yesterdayRow).toContainText("Present");
      // The group's own view says the same with its day.
      await hydrated(page);
      await page
        .locator('[data-slot="people-filter"]')
        .getByRole("link", { name: "End not recorded" })
        .click();
      await expect(page).toHaveURL(/\/today\/people\?group=end_not_recorded$/);
      await expect(page.locator('[data-slot="people-yesterday"]')).toContainText("Yesterday");
      await expect(yesterdayRow).toHaveCount(0);
      // Yesterday's state: waiting for the Owner, Present, started and no end.
      await expect(row).toContainText("Started 9 am");
      await expect(row).toContainText("End not recorded");
      await expect(row).toContainText("Present");
      await expect(
        page.locator('[data-slot="people-board"] section').filter({ has: row }).locator("h2"),
      ).toContainText("Waiting for a decision");
      // Once the Owner decides the day it drops off.
      const [day] = await serviceSelect<{ id: string }>(
        `attendance_days?member_id=eq.${crewId}&work_date=eq.${yesterday}&select=id`,
      );
      await rpcAs(USERS.owner.email, USERS.owner.password, "attendance_decide", {
        day_id: day?.id,
        decision: "approve",
      });
      await page.reload();
      // The board itself, streamed in: `loading.tsx` draws the same filter, and while the page
      // arrives React keeps the streamed copy hidden beside it (two filters for a moment; CI
      // 2026-10-16), so the check waits for the skeleton to go and reads the chosen group.
      await expectSettled(page);
      await expect(page.locator('[data-slot="people-filter"] [aria-current="page"]')).toHaveText(
        "End not recorded",
      );
      await expect(row).toHaveCount(0);
      await page.goto("/today/people");
      await expectSettled(page);
      await expect(yesterdayRow).toHaveCount(0);
    } else {
      await page.goto("/today/people?group=end_not_recorded");
      await expect(page.locator('[data-slot="people-yesterday"]')).toContainText("Yesterday");
      await expect(row).toHaveCount(0);
      await page.goto("/today/people");
      await expectSettled(page);
      await expect(yesterdayRow).toHaveCount(0);
    }
    await resetAttendanceAndLeave(crewId);
  });

  test("emails held back today name their limit and open Thresholds (decision 23)", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "one check is enough: the Owner is shared");
    const crewId = await memberIdOf(crew(info));
    const [member] = await serviceSelect<{ org_id: string }>(
      `members?id=eq.${crewId}&select=org_id`,
    );
    const notification = await serviceInsert<{ id: string }>("notifications", {
      org_id: member!.org_id,
      recipient_id: crewId,
      kind: "end_day_reminder",
      title: "Held back for the dashboards spec",
    });
    await serviceInsert("notification_deliveries", {
      notification_id: notification.id,
      channel: "email",
      state: "skipped_cap",
      last_error: "member_cap",
    });
    try {
      await page.goto("/today");
      const row = page.locator('[data-slot="risk-emails-held"]');
      await expect(row).toContainText(/[1-9]\d* emails? held back today/);
      await expect(row.locator('[data-slot="approval-detail"]')).toContainText(
        /by the per-person limit \(change it in Thresholds\)/i,
      );
      await expect(row.getByRole("link")).toHaveAttribute("href", "/settings/thresholds");
    } finally {
      await serviceDelete(`notification_deliveries?notification_id=eq.${notification.id}`);
      await serviceDelete(`notifications?id=eq.${notification.id}`);
    }
  });

  test("a Crew member who can't be reached on open work is a risk row (5.4's 48 hours)", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    const crewId = await memberIdOf(crew(info));
    await adminCreates(info, {
      title: `${prefix}unreachable work`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await setReachability(crewId, "no_subscription", 72);
    try {
      await page.goto("/today");
      // The person as the title, then what is wrong and how much waits on it (22 Dec 2026).
      const row = page
        .locator('[data-slot="risk-row"][data-kind="unreachable"]')
        .filter({ hasText: crewName(info) });
      await expect(row).toHaveCount(1);
      await expect(row.locator('[data-slot="approval-title"]')).toHaveText(crewName(info));
      await expect(row.locator('[data-slot="approval-waiting"]')).toHaveText(
        /^Can't be reached · [1-9]\d* open tasks?$/,
      );
      await expect(row.getByRole("link")).toHaveAttribute("href", "/settings/notifications");
    } finally {
      await setReachability(crewId, "no_subscription", 0);
    }
  });

  test("live: a task going overdue elsewhere appears without a reload", async ({ page }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    const crewId = await memberIdOf(crew(info));
    await page.goto("/today");
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-live-dashboard", "on");
    await page.evaluate(() => {
      (window as unknown as { stayed?: boolean }).stayed = true;
    });
    const id = await adminCreates(info, {
      title: `${prefix}live overdue`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: id });
    await moveDue(info, id, istInstant(addISTDays(todayIST(), -1), "18:00"));
    await expect(
      page.locator('[data-slot="risk-row"]').filter({ hasText: `${prefix}live overdue` }),
    ).toHaveCount(1);
    expect(
      await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed),
      "the page was never reloaded",
    ).toBe(true);
  });

  test("installed: the attendance line → the board → a filter → one back lands on Today", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="today-attendance-row"] a').click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await hydrated(page);
    // A filter is a view control: it replaces the entry.
    await page
      .locator('[data-slot="people-filter"]')
      .getByRole("link", { name: "Not started" })
      .click();
    await expect(page).toHaveURL(/\/today\/people\?group=not_chosen$/);
    await page.locator('[data-slot="people-filter"]').getByRole("link", { name: "Absent" }).click();
    await expect(page).toHaveURL(/\/today\/people\?group=absent$/);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("installed: the attendance line → the board → the on-screen back → Today", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="today-attendance-row"] a').click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await hydrated(page);
    await page.locator('[data-slot="page-back"]:visible').click();
    await expect(page).toHaveURL(/\/today$/);
    // The back control went back: nothing of the board is left beneath Today.
    await page.goForward();
    await expect(page).toHaveURL(/\/today\/people$/);
  });

  test("a person's page starts with their today, for the Owner only (decision 7)", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const crewId = await memberIdOf(crew(info));
    await page.goto(`/people/${crewId}/leave`);
    const line = page.locator('[data-slot="person-today"]');
    await expect(line).toBeVisible();
    await expect(line).toContainText(/Today|Not expected today/);
    // Above the tabs.
    const tabs = page.locator('[data-slot="person-tabs"]:visible');
    await expect(tabs).toBeVisible();
    const lineBox = await line.boundingBox();
    const tabsBox = await tabs.boundingBox();
    expect(lineBox!.y).toBeLessThan(tabsBox!.y);
  });
});

test.describe("the Admin's Today (6.3)", () => {
  test("strip → Needs you → My tasks → the week → Issues, on the tasks they run", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const crewId = await memberIdOf(crew(info));
    await resetAttendanceAndLeave(crewId);
    const later = istInstant(workingDay(5), "18:00");
    const late = await adminCreates(info, {
      title: `${prefix}admin overdue`,
      assignees: [crewId],
      due: later,
    });
    await rpcAs(crew(info), PASSWORD, "task_acknowledge", { task_id: late });
    await moveDue(info, late, istInstant(addISTDays(todayIST(), -1), "18:00"));
    const quiet = await adminCreates(info, {
      title: `${prefix}admin not noted`,
      assignees: [crewId],
      due: later,
    });
    // Assigned five hours ago, still not noted: past the Admin's escalation time (4 h).
    await serviceUpdate(`task_assignees?task_id=eq.${quiet}`, { assigned_at: hoursAgo(5) });
    // The Crew member is on approved leave on another task's deadline day.
    const leaveDay = workingDay(9);
    await adminCreates(info, {
      title: `${prefix}admin on leave`,
      assignees: [crewId],
      due: istInstant(leaveDay, "18:00"),
    });
    const request = await rpcAs<string>(crew(info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: leaveDay,
      end_date: leaveDay,
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
      request_id: request,
      decision: "approve",
    });

    await signIn(page, admin(info), PASSWORD);
    await expect(page).toHaveURL(/\/today$/);
    await hydrated(page);
    await expect(page.locator('[data-slot="attendance-strip"]')).toBeVisible();
    // A name, when and who, with one chip that says why the row is here (owner 22 Dec 2026).
    const needs = section(page, "today-needs-you");
    const needsRow = (title: string) =>
      needs.locator('[data-slot="task-row"]').filter({ hasText: `${prefix}${title}` });
    const overdueRow = needsRow("admin overdue");
    await expect(overdueRow.locator('[data-slot="badge"]')).toHaveText(
      new RegExp(`^${LATE_CHIP.source}$`),
    );
    await expect(overdueRow.locator('[data-slot="task-row-meta"]')).toHaveText(
      `Due ${formatIST(istInstant(addISTDays(todayIST(), -1), "18:00"), "EEE d MMM")}, 6 pm · ${crewName(info)}`,
    );
    // Not noted: whoever has to note it, and for how long, in the chip; no second line.
    const quietRow = needsRow("admin not noted");
    await expect(quietRow.locator('[data-slot="badge"]')).toHaveText(/^Not noted · \d+ h$/);
    await expect(quietRow.locator('[data-slot="task-row-meta"]')).toHaveText(
      new RegExp(`^Due \\S.* · ${crewName(info).replace(/[()]/g, "\\$&")}$`),
    );
    await expect(quietRow.locator('[data-slot="task-row-note"]')).toHaveCount(0);
    // Issues: the leave on a deadline day, on a task they created.
    const issue = page
      .locator('[data-slot="risk-row"]')
      .filter({ hasText: `${prefix}admin on leave` });
    await expect(issue).toHaveCount(1);
    await expect(issue).toContainText(`${crewName(info)} is on leave`);
    // Never money, never another person's attendance decision on this screen.
    await expect(page.locator("main")).not.toContainText(/₹|Revenue/);
    await resetAttendanceAndLeave(crewId);
  });

  test('My clients: a Paused client says "· Paused" beside its name, an Active one nothing (B9)', async ({
    page,
  }, info) => {
    // A local fixture only (never staging or production): two clients this project's Admin runs,
    // made Active by the Owner, one of them then Paused. Removed again at the end.
    const paused = `Test Day Paused Client (${info.project.name})`;
    const active = `Test Day Active Client (${info.project.name})`;
    const adminId = await memberIdOf(admin(info));
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const ids: Record<string, string> = {};
    for (const name of [paused, active]) {
      await removeClientFixture(name);
      const row = await serviceInsert<{ id: string }>("clients", {
        org_id: org?.id,
        name,
        admin_id: adminId,
      });
      ids[name] = row.id;
      await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
        client_id: row.id,
      });
    }
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_pause", {
      client_id: ids[paused],
    });

    await signIn(page, admin(info), PASSWORD);
    await expect(page).toHaveURL(/\/today$/);
    await hydrated(page);
    const rows = section(page, "today-my-clients").locator('[data-slot="today-client-row"]');
    const pausedRow = rows.filter({ hasText: paused });
    await expect(pausedRow).toHaveCount(1);
    await expect(pausedRow.locator('[data-slot="today-client-state"]')).toHaveText("· Paused");
    await expect(pausedRow).toContainText(`${paused} · Paused`);
    const activeRow = rows.filter({ hasText: active });
    await expect(activeRow).toHaveCount(1);
    await expect(activeRow.locator('[data-slot="today-client-state"]')).toHaveCount(0);

    await removeClientFixture(paused);
    await removeClientFixture(active);
  });
});

test.describe("the Admin's Reports (v3.14, locked page 13)", () => {
  test("their clients' card, where deliverables sit, the task tiles and who is loaded; never money", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    await signIn(page, admin(info), PASSWORD);
    await page.goto("/reports");
    await hydrated(page);
    // As drawn: the page opens on this month.
    await expect(page.locator('[data-slot="report-period-label"]:visible')).toHaveText(
      "This month",
    );
    const card = page.locator('[data-slot="admin-my-clients"]');
    await expect(card.getByRole("heading", { level: 2 })).toHaveText(/^Your clients · \w+$/);
    await expect(card.locator('[data-slot="pace-status"]')).toBeVisible();
    await expect(card.locator('[data-slot="admin-my-facts"]')).toContainText("You approve in");
    await expect(card.locator('[data-slot="admin-stuck"]')).toContainText(/stuck over 3 days/);
    // The Owner's words (owner 23 Dec 2026): not "Rework", not "Acknowledgement lag".
    await expect(card.page().locator('[data-slot="admin-tile-rework"]')).toContainText(
      "Sent back for changes",
    );
    await expect(card.page().locator('[data-slot="admin-tile-ack"]')).toContainText(
      "Task Noted after",
    );
    for (const slot of [
      "admin-deliverables-sit",
      "admin-tile-rework",
      "admin-tile-ack",
      "admin-tile-overdue",
      "admin-tile-on-time",
      "admin-load",
    ]) {
      await expect(page.locator(`[data-slot="${slot}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-slot="admin-tile-overdue"]')).toHaveAttribute(
      "href",
      "/tasks/all?overdue=overdue",
    );
    // Never money, attendance or leave (invariant 2, `reports.scoped`).
    await expect(page.locator('[data-slot="admin-reports"]')).not.toContainText("₹");
    await expect(page.locator('[data-slot="landing-team"]')).toHaveCount(0);
    // The custom range: two dates and Show.
    await page
      .locator('[data-slot="report-period"]:visible')
      .getByRole("link", { name: "Custom" })
      .click();
    await expect(page.locator('[data-slot="custom-range"]')).toBeVisible();
  });

  test("installed: a week, a week back, Month: one back leaves the report", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    await runInstalled(page);
    await signIn(page, admin(info), PASSWORD);
    await page.goto("/reports");
    await hydrated(page);
    // v3.14: the page opens on this month (as drawn); a week, a week back, then Month again.
    const period = page.locator('[data-slot="report-period"]:visible');
    await period.getByRole("link", { name: "Week" }).click();
    await expect(page).toHaveURL(/period=week/);
    await page.getByRole("link", { name: "Previous week" }).click();
    await expect(page.locator('[data-slot="report-period-label"]:visible')).not.toHaveText(
      "This week",
    );
    await expect(page.locator('[data-slot="admin-my-clients"]')).toBeVisible();
    await period.getByRole("link", { name: "Month" }).click();
    await expect(page).toHaveURL(/period=month/);
    // A tile is a drill-down: back returns to the same Reports, then one more leaves it.
    await page.locator('[data-slot="admin-tile-overdue"]').click();
    await expect(page).toHaveURL(/\/tasks\/all\?overdue=overdue$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/reports\?period=month/);
    await expect(page.locator('[data-slot="admin-my-clients"]')).toBeVisible();
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });
});

test.describe("Realtime holds RLS (Kickoff 6 decision 8)", () => {
  test("Crew hear only their own tasks; an Admin no one else's day or leave", async ({}, info) => {
    test.skip(info.project.name !== "desktop", "one check is enough");
    const prefix = prefixOf(info);
    await removeTasksTitled(`${prefix}rt `);
    const crewId = await memberIdOf(crew(info));
    const adminId = await memberIdOf(admin(info));
    await resetAttendanceAndLeave(crewId);
    await resetAttendanceAndLeave(adminId);
    const { apikey, url } = supabaseAuth();
    const tokenOf = async (email: string) => {
      const answer = await fetch(`${url}/token?grant_type=password`, {
        method: "POST",
        headers: { apikey, "content-type": "application/json" },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
      expect(answer.ok, `sign-in for ${email}`).toBe(true);
      return ((await answer.json()) as { access_token: string }).access_token;
    };
    type Heard = { table: string; row: Record<string, unknown> };
    const listen = async (email: string, tables: string[]) => {
      const token = await tokenOf(email);
      const client = createClient(HOLD_PROXY_URL, apikey, { accessToken: async () => token });
      await client.realtime.setAuth();
      const heard: Heard[] = [];
      let channel = client.channel(`rls-${email}`);
      // Inserts and updates, what the app listens to (a DELETE is not checked against RLS by
      // Realtime and carries the id alone; nothing in these tables is ever deleted outside the
      // local fixtures, invariant 9).
      for (const table of tables) {
        for (const event of ["INSERT", "UPDATE"] as const) {
          channel = channel.on("postgres_changes", { event, schema: "public", table }, (change) =>
            heard.push({ table, row: change.new as Record<string, unknown> }),
          );
        }
      }
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED") resolve();
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
        });
      });
      return { client, heard };
    };
    const crewSide = await listen(crew(info), ["tasks"]);
    const adminSide = await listen(admin(info), ["attendance_days", "leave_requests"]);
    try {
      // A task the Crew member is on, and one they are not (the Admin's own).
      const theirs = await adminCreates(info, {
        title: `${prefix}rt theirs`,
        assignees: [crewId],
        due: istInstant(workingDay(5), "18:00"),
      });
      const notTheirs = await adminCreates(info, {
        title: `${prefix}rt not theirs`,
        assignees: [await memberIdOf(USERS.staff.email)],
        due: istInstant(workingDay(5), "18:00"),
      });
      // The Admin's own day and leave, and the Crew member's.
      await rpcAs(admin(info), PASSWORD, "attendance_start_day", {});
      await rpcAs(crew(info), PASSWORD, "attendance_start_day", {});
      const day = workingDay(12);
      await rpcAs(crew(info), PASSWORD, "leave_submit", {
        type: "leave",
        start_date: day,
        end_date: day,
      });
      await rpcAs(admin(info), PASSWORD, "leave_submit", {
        type: "leave",
        start_date: day,
        end_date: day,
      });

      await expect.poll(() => crewSide.heard.map((event) => event.row.id)).toContain(theirs);
      await expect
        .poll(() => adminSide.heard.filter((event) => event.table === "attendance_days").length)
        .toBeGreaterThan(0);
      await expect
        .poll(() => adminSide.heard.filter((event) => event.table === "leave_requests").length)
        .toBeGreaterThan(0);
      // Nothing else arrives late.
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      expect(crewSide.heard.map((event) => event.row.id)).not.toContain(notTheirs);
      expect(
        adminSide.heard.filter((event) => event.row.member_id !== adminId),
        "an Admin hears no one else's attendance or leave",
      ).toEqual([]);
    } finally {
      await crewSide.client.removeAllChannels();
      await adminSide.client.removeAllChannels();
      await resetAttendanceAndLeave(crewId);
      await resetAttendanceAndLeave(adminId);
    }
  });
});

test.describe("the Owner's Today: a leave clash in Attention (owner amendment 1 Dec)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a task due on a day its person is on approved leave (today or tomorrow) is an Attention row, only while present", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    // The clash is looked for today and tomorrow (`leaveRisks`); the next working day is one of
    // them except at a weekend.
    const day = workingDay(0);
    test.skip(day > addISTDays(todayIST(), 1), "no working day today or tomorrow");
    const prefix = `${prefixOf(info)}clash `;
    await removeTasksTitled(prefix);
    const crewId = await memberIdOf(crew(info));
    await resetAttendanceAndLeave(crewId);
    const task = await adminCreates(info, {
      title: `${prefix}while away`,
      assignees: [crewId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await moveDue(info, task, istInstant(day, "23:59"));
    try {
      await page.goto("/today");
      await hydrated(page);
      const clash = page
        .locator(
          '[data-slot="today-attention"]:visible [data-slot="risk-row"][data-kind="on_leave"]',
        )
        .filter({ hasText: `${prefix}while away` });
      // Not on leave yet: no row.
      await expect(clash).toHaveCount(0);
      const request = await rpcAs<string>(crew(info), PASSWORD, "leave_submit", {
        type: "leave",
        start_date: day,
        end_date: day,
      });
      await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
        request_id: request,
        decision: "approve",
      });
      await page.reload();
      await hydrated(page);
      await expect(clash).toHaveCount(1);
      // Past Attention's first five rows it is behind "Show all" (a shared run's other risks).
      if (!(await clash.isVisible())) {
        await page.locator('[data-slot="today-risk-rows-more"]:visible > summary').click();
      }
      await expect(clash).toBeVisible();
      await expect(clash.getByRole("link")).toHaveAttribute("href", `/tasks/${task}`);
    } finally {
      await resetAttendanceAndLeave(crewId);
      await removeTasksTitled(prefix);
    }
  });
});

test.describe("the Owner's Today: the Owner's own tasks (owner amendment 1 Dec)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("due today: a Needs-you row with its deadline; overdue: under Attention only, never both; none not due yet; gone once done", async ({
    page,
  }, info) => {
    const prefix = `${prefixOf(info)}mine `;
    await removeTasksTitled(prefix);
    const ownerId = await memberIdOf(USERS.owner.email);
    const late = await adminCreates(info, {
      title: `${prefix}late`,
      assignees: [ownerId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await moveDue(info, late, istInstant(addISTDays(todayIST(), -1), "18:00"));
    const due = await adminCreates(info, {
      title: `${prefix}due`,
      assignees: [ownerId],
      due: istInstant(workingDay(5), "18:00"),
    });
    await moveDue(info, due, istInstant(todayIST(), "23:59"));
    const ahead = await adminCreates(info, {
      title: `${prefix}ahead`,
      assignees: [ownerId],
      due: istInstant(workingDay(6), "18:00"),
    });

    await page.goto("/today");
    await hydrated(page);
    // No "My tasks" section: the one due today is a row in Needs you, opening the task.
    await expect(page.locator('[data-slot="today-my-tasks"]')).toHaveCount(0);
    const needs = page.locator('[data-slot="today-approvals"]:visible');
    const dueRow = needs.locator('[data-slot="today-my-task-row"]').filter({
      hasText: `${prefix}due`,
    });
    // One budget of five rows for the block, approvals first (M3): on a run whose Owner has five
    // or more decisions waiting, the own tasks are behind "+n more of your own tasks" instead, one
    // of the card's last rows (owner 22 Dec 2026).
    await expect(needs.locator('[data-slot="today-approval-rows"]')).toBeVisible();
    const rows = await needs
      .locator('[data-slot="today-approval-rows"] > li:not([data-slot^="today-see-all"])')
      .count();
    expect(rows).toBeLessThanOrEqual(5);
    if ((await dueRow.count()) === 0) {
      expect(rows, "the own task is cut only when the five rows are full").toBe(5);
      await expect(needs.locator('[data-slot="today-see-all-my-tasks"]')).toHaveText(
        /^\+\d+ more of your own tasks$/,
      );
    } else {
      await expect(dueRow).toHaveCount(1);
      await expect(dueRow).toContainText("Due today, 11:59 pm");
      await expect(dueRow.getByRole("link")).toHaveAttribute("href", `/tasks/${due}`);
      // Open, not decide: no button on it.
      await expect(dueRow.getByRole("button")).toHaveCount(0);
    }
    // The overdue one is red, so it is in Attention, once, and not in Needs you.
    const attention = page.locator('[data-slot="today-attention"]:visible');
    const lateRow = attention
      .locator('[data-slot="risk-row"]')
      .filter({ hasText: `${prefix}late` });
    await expect(lateRow).toHaveCount(1);
    await expect(lateRow.getByRole("link")).toHaveAttribute("href", `/tasks/${late}`);
    await expect(needs).not.toContainText(`${prefix}late`);
    // A task not due yet is in neither.
    await expect(needs).not.toContainText(`${prefix}ahead`);
    await expect(attention).not.toContainText(`${prefix}ahead`);

    // Done by the Owner (it completes), then back on Today: it is gone.
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_submit_done", {
      task_id: late,
      late_reason: "Waited for the files",
    });
    await page.reload();
    await hydrated(page);
    await expect(
      page.locator('[data-slot="risk-row"]:visible').filter({ hasText: `${prefix}late` }),
    ).toHaveCount(0);
    await removeTasksTitled(prefix);
    expect(ahead).toBeTruthy();
  });
});
