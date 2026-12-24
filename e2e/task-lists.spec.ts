import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  addISTDays,
  formatIST,
  istDayStart,
  istInstant,
  istWeekday,
  systemClock,
  todayIST,
} from "../src/core/time";

import {
  expectBackStack,
  expectPageOnTop,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The task lists, 4C (task 4.5; PRODUCT §4.6 "Tasks tab, first glance", §4.7 "Approvals", Kickoff
 * 4 decisions 5, 16, 17, 18; ADR-0013): Staff "My tasks" in its five groups with the Tasks badge,
 * a coordinator's freelancer's task "for Asha"; the Admin's "Needs you" (overdue, not noted past
 * the escalation time, the tasks waiting for their check), the open tasks and the full list with
 * each filter;
 * the Admin's Approvals group (Approve with Undo, Approve all, a change request with a reason)
 * and the Approvals badge; installed at 375 and 430px, the back order of every new screen, sheet
 * and view control, and the screens at 130% and 200% text. What each role's rows say since the calm
 * pages (owner, 22 Dec 2026) is in `tasks-calm.spec.ts`, which has the Owner's Tasks to itself.
 *
 * One set of people per project (`list-{staff,coord,admin}-<project>@maxoff.local` and the list
 * coordinator's freelancer, `supabase/seed.sql`). The tests of a project share them, so they run
 * in order, and each one removes the project's tasks first (one title prefix).
 */

test.describe.configure({ mode: "serial" });

const PASSWORD = "list-local-password";
/**
 * An event's time as the app says it (`bookingTime`): "2 – 4 pm" (compact, the owner's 20 Dec 2026
 * decision), or "2 – 4 pm" as before it.
 */
// \s: a time range and "·" are held together with non-breaking spaces (keepTogether).
const TWO_TO_FOUR = /2(:00)?(\spm)?\s–\s4(:00)?\spm/;
const TEN_TO_ELEVEN = /10(:00)?(\sam)?\s–\s11(:00)?\sam/;
/** A name as a literal inside a RegExp. */
function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
/** A late task's chip, in Today's words (PP-tasks-2): "3 h late", "2 days late". */
const LATE_CHIP = /\d+ (min|h|days?) late/;

const FREELANCER_IDS: Record<string, string> = {
  desktop: "40000000-0000-4000-8000-000000000004",
  mobile: "40000000-0000-4000-8000-000000000005",
  "mobile-lg": "40000000-0000-4000-8000-000000000006",
};

function people(info: TestInfo) {
  const project = info.project.name;
  return {
    staff: { email: `list-staff-${project}@maxoff.local`, name: `Test List Staff (${project})` },
    coord: {
      email: `list-coord-${project}@maxoff.local`,
      name: `Test List Coordinator (${project})`,
    },
    admin: { email: `list-admin-${project}@maxoff.local`, name: `Test List Admin (${project})` },
    freelancer: {
      id: FREELANCER_IDS[project] as string,
      name: `Test List Freelancer (${project})`,
    },
  };
}

function prefixOf(info: TestInfo): string {
  return `List ${info.project.name} `;
}

/** A weekday (Mon–Fri) at least `offset` days from today, IST, never 2 Oct (a seeded holiday). */
function workingDay(offset: number): string {
  let day = addISTDays(todayIST(), offset);
  while (istWeekday(day) === 0 || istWeekday(day) === 6 || day === "2026-10-02") {
    day = addISTDays(day, 1);
  }
  return day;
}

/**
 * The first `count` event days from today to six days ahead (v6.5 S2's window) that are working
 * days: never the configured weekly off (the global setup keeps today a working day) nor 2 Oct (a
 * seeded holiday). With at most two weekly offs a week there are always enough.
 */
async function eventDays(count: number): Promise<string[]> {
  const [settings] = await serviceSelect<{ weekly_off_days: number[] }>(
    "org_settings?select=weekly_off_days&limit=1",
  );
  const offDays = settings?.weekly_off_days ?? [0];
  const days: string[] = [];
  for (let offset = 0; offset <= 6 && days.length < count; offset += 1) {
    const day = addISTDays(todayIST(), offset);
    if (!offDays.includes(istWeekday(day)) && !day.endsWith("-10-02")) days.push(day);
  }
  if (days.length < count) throw new Error("not enough working days in the next week");
  return days;
}

type Created = {
  title: string;
  assignees: string[];
  due: string;
  type?: string;
  clientId?: string;
  more?: Record<string, unknown>;
};

/** `task_create` as an Admin (the task routes to them, kickoff 4 decision 2). */
async function adminCreates(admin: string, args: Created): Promise<string> {
  return rpcAs<string>(admin, PASSWORD, "task_create", {
    title: args.title,
    description: null,
    task_type_id: args.type ?? (await taskTypeId("Normal")),
    client_id: args.clientId ?? null,
    priority: "medium",
    due_at: args.due,
    assignee_ids: args.assignees,
    primary_owner_id: args.assignees[0],
    approving_admin_id: null,
    ...(args.more ?? {}),
  });
}

function rowOf(page: Page, title: string): Locator {
  return page.locator(`[data-slot="task-row"]:visible`).filter({ hasText: title });
}

/** The header's back control (§14.2 k): "Back to Tasks" on a phone, the parent's name above. */
function backControl(page: Page): Locator {
  return page.locator('[data-slot="page-back"]:visible');
}

function section(page: Page, slot: string): Locator {
  return page.locator(`[data-slot="${slot}"]:visible`);
}

function navBadge(page: Page, info: TestInfo, key: string): Locator {
  const nav =
    info.project.name === "desktop"
      ? page.locator(`[data-slot="sidebar"] [data-nav="${key}"]`)
      : page.locator(`[data-slot="bottom-nav"] [data-nav="${key}"]`);
  return nav.locator('[data-slot="nav-badge"]');
}

async function pickFilter(page: Page, id: string, option: string): Promise<void> {
  await page.locator(`[data-filter="${id}"]:visible`).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test.describe("the task lists, the flows", () => {
  // The flows prove behaviour, which 55px of width does not change: 1280 and 375px only.
  test.skip(({ viewport }) => viewport?.width === 430, "flows run at 1280 and 375px");

  test("Staff: My tasks in its groups, the Tasks badge, and a row opens the task", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const [staffId, adminEmail] = [await memberIdOf(who.staff.email), who.admin.email];
    const later = istInstant(workingDay(30), "18:00");
    const noted = async (taskId: string) =>
      rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: taskId });

    const notNoted = await adminCreates(adminEmail, {
      title: `${prefix}to note`,
      assignees: [staffId],
      due: later,
    });
    const changes = await adminCreates(adminEmail, {
      title: `${prefix}to fix`,
      assignees: [staffId],
      due: later,
    });
    await rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: changes });
    await rpcAs(adminEmail, PASSWORD, "task_review", {
      task_id: changes,
      decision: "rejected",
      reason: "Brighter colours",
    });
    const upcoming = await adminCreates(adminEmail, {
      title: `${prefix}upcoming`,
      assignees: [staffId],
      due: istInstant(workingDay(31), "18:00"),
    });
    await noted(upcoming);
    const overdue = await adminCreates(adminEmail, {
      title: `${prefix}late`,
      assignees: [staffId],
      due: later,
    });
    await noted(overdue);
    // A later edit may move the deadline anywhere (kickoff 4 decision 4): into the past.
    await rpcAs(adminEmail, PASSWORD, "task_update_assignment", {
      task_id: overdue,
      changes: { due_at: istInstant(addISTDays(todayIST(), -2), "18:00") },
    });
    const reviewing = await adminCreates(adminEmail, {
      title: `${prefix}handed in`,
      assignees: [staffId],
      due: later,
    });
    await rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: reviewing });
    // Due today: only while today still has a deadline ahead (never within a run's last hour).
    const tonight = istInstant(todayIST(), "23:30");
    const dueToday = Date.parse(tonight) - systemClock().getTime() > 3_600_000;
    if (dueToday) {
      const today = await adminCreates(adminEmail, {
        title: `${prefix}today`,
        assignees: [staffId],
        due: tonight,
      });
      await noted(today);
    }

    await signIn(page, who.staff.email, PASSWORD);
    await page.goto("/tasks");
    await expect(pageHeader(page)).toHaveText(/My tasks/);
    await expect(section(page, "tasks-group-not_noted")).toContainText(`${prefix}to note`);
    await expect(section(page, "tasks-group-changes_requested")).toContainText(`${prefix}to fix`);
    await expect(section(page, "tasks-group-upcoming")).toContainText(`${prefix}upcoming`);
    await expect(section(page, "tasks-group-overdue")).toContainText(`${prefix}late`);
    await expect(rowOf(page, `${prefix}late`)).toContainText(LATE_CHIP);
    if (dueToday) {
      await expect(section(page, "tasks-group-due_today")).toContainText(`${prefix}today`);
    }
    // The groups in the owner's order (Kickoff 4 decision 25): Overdue before Due today.
    await expect
      .poll(() =>
        page
          .locator('[data-slot^="tasks-group-"]:visible')
          .evaluateAll((groups) => groups.map((group) => group.getAttribute("data-slot"))),
      )
      .toEqual([
        "tasks-group-not_noted",
        "tasks-group-changes_requested",
        "tasks-group-overdue",
        ...(dueToday ? ["tasks-group-due_today"] : []),
        "tasks-group-upcoming",
      ]);
    // Handed in: one count row into the full list, not a group of rows.
    await expect(rowOf(page, `${prefix}handed in`)).toHaveCount(0);
    await expect(section(page, "tasks-with-reviewers")).toHaveText(/1 task with the reviewers/);
    // The badge (decision 16): not noted + changes requested, each task once.
    await expect(navBadge(page, info, "tasks")).toHaveText(/2/);
    // No New task for Staff; the rows open the task (a drill-down) and back returns.
    await expect(page.getByRole("button", { name: "New task" })).toHaveCount(0);
    await rowOf(page, `${prefix}to note`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${notNoted}$`));
    await page.getByRole("button", { name: "Task Noted" }).click();
    await expect(page.getByRole("button", { name: "Task Noted" })).toHaveCount(0);
    await backControl(page).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(section(page, "tasks-group-not_noted")).toHaveCount(0);
    await expect(navBadge(page, info, "tasks")).toHaveText(/1/);
    // The count row opens the full list on its filter.
    await section(page, "tasks-with-reviewers").click();
    await expect(page).toHaveURL(/\/tasks\/all\?state=review$/);
    await expect(pageHeader(page)).toHaveText(/All my tasks/);
    await expect(page.getByText(`${prefix}handed in`).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText(`${prefix}upcoming`).filter({ visible: true })).toHaveCount(0);
  });

  test("a coordinator's list mixes in their freelancer's task, for them", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    await adminCreates(who.admin.email, {
      title: `${prefix}freelance edit`,
      assignees: [who.freelancer.id],
      due: istInstant(workingDay(30), "18:00"),
    });
    await signIn(page, who.coord.email, PASSWORD);
    await page.goto("/tasks");
    const row = rowOf(page, `${prefix}freelance edit`);
    await expect(section(page, "tasks-group-not_noted")).toContainText(`${prefix}freelance edit`);
    await expect(row).toContainText(`For ${who.freelancer.name}`);
    await expect(row).toContainText(`${who.freelancer.name} (freelancer)`);
    await expect(navBadge(page, info, "tasks")).toHaveText(/1/);

    // Their shoot, noted for them: under Upcoming alone, and it says whose it is there too.
    const [day] = (await eventDays(1)) as [string];
    const shoot = await adminCreates(who.admin.email, {
      title: `${prefix}freelance shoot`,
      assignees: [who.freelancer.id],
      due: istInstant(workingDay(8), "18:00"),
      type: await taskTypeId("Shoot / Site Visit"),
      more: {
        event_date: day,
        event_start_at: istInstant(day, "14:00"),
        event_end_at: istInstant(day, "16:00"),
        location: "Riverside Cafe",
      },
    });
    await rpcAs(who.coord.email, PASSWORD, "task_acknowledge", {
      task_id: shoot,
      on_behalf_of: who.freelancer.id,
    });
    await page.reload();
    await hydrated(page);
    const shootRow = rowOf(page, `${prefix}freelance shoot`);
    await expect(shootRow).toHaveCount(1);
    await expect(section(page, "tasks-upcoming")).toContainText(`${prefix}freelance shoot`);
    await expect(shootRow.locator('[data-slot="task-row-meta"]')).toContainText(
      new RegExp(`Riverside Cafe\\s·\\s${escaped(who.freelancer.name)}\\s\\(freelancer\\)`),
    );
    await expect(shootRow.locator('[data-slot="task-row-note"]')).toHaveText(
      `For ${who.freelancer.name}`,
    );
    await removeTasksTitled(prefix);
  });

  test("an Admin: Needs you with the task to check, the open tasks and every filter of the full list", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const clientName = `List client ${info.project.name}`;
    await removeClientFixture(clientName);
    const [staffId, adminId] = await Promise.all([
      memberIdOf(who.staff.email),
      memberIdOf(who.admin.email),
    ]);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name: clientName,
      admin_id: adminId,
      state: "active",
      activated_at: systemClock().toISOString(),
    });
    const later = istInstant(workingDay(32), "18:00");
    const admin = who.admin.email;

    const late = await adminCreates(admin, {
      title: `${prefix}overdue`,
      assignees: [staffId],
      due: later,
    });
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: late });
    await rpcAs(admin, PASSWORD, "task_update_assignment", {
      task_id: late,
      changes: { due_at: istInstant(addISTDays(todayIST(), -1), "18:00") },
    });
    const quiet = await adminCreates(admin, {
      title: `${prefix}quiet`,
      assignees: [staffId],
      due: later,
    });
    // Assigned five hours ago, still not noted: past the Admin's escalation time (4 h).
    await serviceUpdate(`task_assignees?task_id=eq.${quiet}`, {
      assigned_at: new Date(systemClock().getTime() - 5 * 3_600_000).toISOString(),
    });
    const meeting = await adminCreates(admin, {
      title: `${prefix}meeting`,
      assignees: [staffId],
      due: later,
      type: await taskTypeId("Meeting"),
      more: { event_date: workingDay(32) },
    });
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: meeting });
    const handed = await adminCreates(admin, {
      title: `${prefix}to check`,
      assignees: [staffId],
      due: later,
    });
    await rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: handed, note: "Done" });
    await adminCreates(admin, {
      title: `${prefix}freelance`,
      assignees: [who.freelancer.id],
      due: later,
    });
    await rpcAs(who.coord.email, PASSWORD, "task_acknowledge", {
      task_id: (
        await serviceSelect<{ id: string }>(
          `tasks?title=eq.${encodeURIComponent(`${prefix}freelance`)}&select=id`,
        )
      )[0]?.id,
      on_behalf_of: who.freelancer.id,
    });
    const labelled = await adminCreates(admin, {
      title: `${prefix}labelled`,
      assignees: [staffId],
      due: later,
      clientId: client.id,
    });
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: labelled });

    await signIn(page, admin, PASSWORD);
    await page.goto("/tasks");
    await expect(pageHeader(page)).toHaveText(/Tasks/);
    const needs = section(page, "tasks-needs-you");
    await expect(needs).toContainText(`${prefix}overdue`);
    // W5 (V3): the Overdue chip alone says it; the row no longer repeats "Past its deadline".
    await expect(rowOf(page, `${prefix}overdue`)).toContainText(LATE_CHIP);
    await expect(rowOf(page, `${prefix}overdue`)).not.toContainText("Past its deadline");
    await expect(rowOf(page, `${prefix}quiet`)).toContainText(
      `${who.staff.name} hasn't noted it · 5 h`,
    );
    // The task waiting for the Admin's check is a row here, with its state (owner, 22 Dec 2026):
    // no line beside it says it again.
    const toCheck = rowOf(page, `${prefix}to check`);
    await expect(needs.locator('[data-slot="task-row"]')).toHaveCount(3);
    await expect(needs).toContainText(`${prefix}to check`);
    await expect(toCheck).toHaveCount(1);
    await expect(toCheck).toContainText("Waiting for check");
    // The heading counts its rows: these three, and the row for anyone's suggestions to decide.
    await expect
      .poll(async () => {
        const rows = needs.locator('[data-slot="task-row"], [data-slot="tasks-requests-waiting"]');
        return `Needs you · ${await rows.count()}` === (await needs.locator("h2").innerText());
      })
      .toBe(true);
    await expect(page.locator('[data-slot="tasks-to-approve"]')).toHaveCount(0);
    const open = section(page, "tasks-open");
    for (const title of ["meeting", "freelance", "labelled"]) {
      await expect(open).toContainText(`${prefix}${title}`);
    }
    // Listed once: a task under Needs you is not repeated among the open tasks.
    for (const title of ["overdue", "quiet", "to check"]) {
      await expect(open).not.toContainText(`${prefix}${title}`);
    }
    // The Approvals badge carries the task waiting for the Admin's check (decision 16).
    await expect(navBadge(page, info, "approvals")).toHaveText(/1/);

    // The full list, one tap deeper, with each filter (view controls: the URL is replaced).
    await section(page, "tasks-see-all").click();
    await expect(page).toHaveURL(/\/tasks\/all$/);
    await expect(pageHeader(page)).toHaveText(/All tasks/);
    const visibleTitles = async () =>
      (await page.getByRole("link").filter({ hasText: prefix }).allInnerTexts())
        .map((text) => text.split("\n")[0]?.replace(prefix, "").trim())
        .filter(Boolean)
        .sort();
    await expect
      .poll(visibleTitles)
      .toEqual(["freelance", "labelled", "meeting", "overdue", "quiet", "to check"].sort());
    await pickFilter(page, "state", "With the reviewers");
    await expect(page).toHaveURL(/\/tasks\/all\?state=review$/);
    await expect.poll(visibleTitles).toEqual(["to check"]);
    await pickFilter(page, "state", "Open");
    await pickFilter(page, "overdue", "Overdue");
    await expect.poll(visibleTitles).toEqual(["overdue"]);
    await pickFilter(page, "overdue", "Any deadline");
    await pickFilter(page, "person", who.freelancer.name);
    await expect.poll(visibleTitles).toEqual(["freelance"]);
    await pickFilter(page, "person", "Anyone");
    await pickFilter(page, "client", clientName);
    await expect.poll(visibleTitles).toEqual(["labelled"]);
    await pickFilter(page, "client", "Any client");
    await pickFilter(page, "type", "Meeting");
    await expect.poll(visibleTitles).toEqual(["meeting"]);
    await pickFilter(page, "type", "Any type");
    await pickFilter(page, "engagement", "Freelancers");
    await expect.poll(visibleTitles).toEqual(["freelance"]);
    await pickFilter(page, "engagement", "Employees and freelancers");
    await expect(page).toHaveURL(/\/tasks\/all$/);
    await backControl(page).click();
    await expect(page).toHaveURL(/\/tasks$/);

    // Its row opens the task, with what was handed in; Approvals has it too, where it is decided.
    await toCheck.click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${handed}$`));
    await expect(page.locator("main")).toContainText("Waiting for check");
    await backControl(page).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.goto("/approvals");
    await expect(page.locator('[data-slot="approval-group"][data-group="tasks"]')).toContainText(
      `${prefix}to check`,
    );
  });

  test("an Admin's Approvals: Approve with Undo, Approve all, and a change request with a reason", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    const due = istInstant(workingDay(33), "18:00");
    const ids: Record<string, string> = {};
    for (const name of ["fix", "one", "all a", "all b"]) {
      const id = await adminCreates(who.admin.email, {
        title: `${prefix}${name}`,
        assignees: [staffId],
        due,
      });
      await rpcAs(who.staff.email, PASSWORD, "task_submit_done", {
        task_id: id,
        note: `Cut: https://drive.example/${name.replace(" ", "-")}`,
      });
      ids[name] = id;
    }
    const stateOf = async (id: string | undefined) =>
      (await serviceSelect<{ state: string }>(`tasks?id=eq.${id}&select=state`))[0]?.state;

    await signIn(page, who.admin.email, PASSWORD);
    await page.goto("/approvals");
    const group = page.locator('[data-slot="approval-group"][data-group="tasks"]');
    await expect(group.locator('[data-slot="approval-count"]')).toHaveText("4");
    await expect(navBadge(page, info, "approvals")).toHaveText(/4/);

    // Review → the hand-in's link, then Request changes with a reason (one task, a reason).
    const row = (name: string) =>
      group.locator('[data-slot="approval-row"]').filter({ hasText: `${prefix}${name}` });
    await row("fix").getByRole("button", { name: "Review" }).click();
    const sheet = page.locator('[data-slot="review-sheet"]');
    await expect(sheet.getByRole("link", { name: "https://drive.example/fix" })).toBeVisible();
    await sheet.getByRole("button", { name: "Request changes…" }).click();
    const reason = page.getByRole("dialog", { name: /Request changes to/ });
    await reason.getByLabel("What needs to change").fill("The intro is too long");
    await reason.getByRole("button", { name: "Request changes" }).click();
    await expect(reason).toBeHidden();
    await expect.poll(() => stateOf(ids.fix)).toBe("changes_requested");
    await expect(row("fix")).toHaveCount(0);

    // Approve: the row fades with Undo. The send waits out the Undo window, or goes at once when
    // the app goes to the background (2.4's delayed send, as owner-review.spec proves): the spec
    // sends it that way instead of waiting on the clock (4C review S4).
    // From the review sheet (v4.7.2, the Owner's audit: the task panel had no Approve): Forest
    // Approve beside a neutral Request changes, and it takes the row's own path, Undo included.
    await row("one").getByRole("button", { name: "Review" }).click();
    await expect(sheet.getByRole("button", { name: "Request changes…" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
    const sheetApprove = sheet.locator('[data-slot="review-approve"]');
    await expect(sheetApprove).toHaveAttribute("data-variant", "approve");
    await sheetApprove.click();
    await expect(sheet).toBeHidden();
    await expectPageOnTop(page);
    await expect(page.getByText(`Checked ${prefix}one: on to the Owner`)).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => stateOf(ids.one)).toBe("admin_approved");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    // Approve all confirms with the count and approves only (decision 5).
    await expect(group.getByRole("button", { name: "Approve all 2" })).toBeVisible();
    await group.getByRole("button", { name: "Approve all 2" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Approve all 2 tasks?" });
    await confirm.getByRole("button", { name: /^Approve 2/ }).click();
    await expect.poll(() => stateOf(ids["all a"])).toBe("admin_approved");
    await expect.poll(() => stateOf(ids["all b"])).toBe("admin_approved");
    await expect(page.getByText("Nothing waiting. You're clear.")).toBeVisible();
    // PP-admin-2: the Admin's empty state opens the tasks with the reviewers.
    const toCheck = page.getByRole("link", { name: "Tasks to check" });
    await expect(toCheck).toHaveAttribute("href", "/tasks/all?state=review");
    await toCheck.click();
    await expect(page).toHaveURL(/\/tasks\/all\?state=review$/);
  });

  test("Upcoming shoots and visits (S2): Admins and the Crew, never the Owner; listed once; each row its time and place", async ({
    page,
  }, info) => {
    // v6.5 S2 (owner 19 Dec 2026): the open event tasks the viewer sees from today to six days
    // ahead, soonest first; for Admins between Needs you and Open tasks, for the Crew first in My
    // tasks; listed once (the Crew keep "Not noted"); for every role an event task's row says its
    // day, time and place instead of "Due …", and its deadline too when that is not its end (23 Dec
    // 2026); All tasks' column is "When".
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const [staffId, coordId] = [
      await memberIdOf(who.staff.email),
      await memberIdOf(who.coord.email),
    ];
    const [first, second] = (await eventDays(2)) as [string, string];
    // Set by hand, days after the shoot and the visit: their rows say it beside the time.
    const due = istInstant(workingDay(8), "18:00");
    const dueWords = `due ${formatIST(istDayStart(workingDay(8)), "EEE d MMM")}, 6 pm`;
    const ownDeadline = escaped(dueWords).replaceAll(" ", "\\s");
    const shootType = await taskTypeId("Shoot / Site Visit");
    const cafe = await adminCreates(who.admin.email, {
      title: `${prefix}cafe shoot`,
      assignees: [staffId],
      due,
      type: shootType,
      more: {
        event_date: first,
        event_start_at: istInstant(first, "14:00"),
        event_end_at: istInstant(first, "16:00"),
        location: "Riverside Cafe",
      },
    });
    // Noted: without the section it would sit under the Crew's Due today or Upcoming.
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: cafe });
    const meeting = await adminCreates(who.admin.email, {
      title: `${prefix}team meeting`,
      assignees: [staffId],
      // Its end, as New task sets it: the time says it alone.
      due: istInstant(second, "11:00"),
      type: await taskTypeId("Meeting"),
      more: {
        event_date: second,
        event_start_at: istInstant(second, "10:00"),
        event_end_at: istInstant(second, "11:00"),
      },
    });
    // Not noted for five hours: past the Admin's escalation time, so it needs the Admin.
    await serviceUpdate(`task_assignees?task_id=eq.${meeting}`, {
      assigned_at: new Date(systemClock().getTime() - 5 * 3_600_000).toISOString(),
    });
    await adminCreates(who.admin.email, {
      title: `${prefix}site visit`,
      assignees: [coordId],
      due,
      type: shootType,
      more: { event_date: second, location: "Harbour Road" },
    });
    const far = workingDay(20);
    await adminCreates(who.admin.email, {
      title: `${prefix}far shoot`,
      assignees: [staffId],
      due: istInstant(far, "18:00"),
      type: shootType,
      more: { event_date: far, location: "Hill Studio" },
    });
    const titles = (slot: string) =>
      section(page, slot)
        .locator('[data-slot="task-row-title"]')
        .allInnerTexts()
        .then((texts) => texts.filter((text) => text.startsWith(prefix)));
    const metaOf = (slot: string, title: string) =>
      section(page, slot)
        .locator('[data-slot="task-row"]')
        .filter({ hasText: title })
        .locator('[data-slot="task-row-meta"]');

    // An Admin: the section between Needs you and Open tasks, soonest first (an all-day one
    // before a timed one on its day); a row's one line is the time, a deadline of its own, the place
    // and the people.
    await signIn(page, who.admin.email, PASSWORD);
    await page.goto("/tasks");
    await expect
      .poll(() => titles("tasks-upcoming"))
      .toEqual([`${prefix}cafe shoot`, `${prefix}site visit`]);
    const cafeLine = metaOf("tasks-upcoming", `${prefix}cafe shoot`);
    await expect(cafeLine).toContainText(
      new RegExp(
        `${TWO_TO_FOUR.source}\\s·\\s${ownDeadline}\\s·\\sRiverside Cafe\\s·\\s${escaped(who.staff.name)}`,
      ),
    );
    // An empty place is left out.
    await expect(metaOf("tasks-upcoming", `${prefix}site visit`)).toContainText(
      new RegExp(`All day\\s·\\s${ownDeadline}\\s·\\sHarbour Road\\s·\\s`),
    );
    const needsBox = await section(page, "tasks-needs-you").boundingBox();
    const upcomingBox = await section(page, "tasks-upcoming").boundingBox();
    const openBox = await section(page, "tasks-open").boundingBox();
    expect(needsBox!.y).toBeLessThan(upcomingBox!.y);
    expect(upcomingBox!.y).toBeLessThan(openBox!.y);
    // Listed once: Open tasks leaves Upcoming's out and keeps the shoot beyond six days, its row
    // led by its day and place; the one that needs the Admin is under Needs you alone (owner, 22 Dec
    // 2026), its time too, and an empty place left out.
    const open = section(page, "tasks-open");
    await expect(open).toContainText(`${prefix}far shoot`);
    for (const title of ["cafe shoot", "team meeting", "site visit"]) {
      await expect(open).not.toContainText(`${prefix}${title}`);
    }
    const farLine = metaOf("tasks-open", `${prefix}far shoot`);
    await expect(farLine).toContainText("All day · Hill Studio");
    await expect(farLine).not.toContainText(/due/i);
    const needsLine = metaOf("tasks-needs-you", `${prefix}team meeting`);
    await expect(needsLine).toContainText(
      new RegExp(`${TEN_TO_ELEVEN.source}\\s·\\s${escaped(who.staff.name)}`),
    );
    await expect(needsLine).not.toContainText(/due/i);
    await expect(rowOf(page, `${prefix}team meeting`)).toHaveCount(1);

    // All tasks: the column is "When", an event's cell its day, time and place; no client is "—".
    await section(page, "tasks-see-all").click();
    await expect(page).toHaveURL(/\/tasks\/all$/);
    await page.getByRole("searchbox", { name: "Search tasks" }).fill(`${prefix}cafe shoot`);
    if (info.project.name === "desktop") {
      await expect(page.getByRole("columnheader", { name: "When" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Deadline" })).toHaveCount(0);
      const tableRow = page.getByRole("row").filter({ hasText: `${prefix}cafe shoot` });
      // The event's words, then the deadline on a line of its own.
      await expect(tableRow).toContainText(
        new RegExp(`${TWO_TO_FOUR.source}\\s·\\sRiverside Cafe${ownDeadline}`),
      );
      await expect(tableRow).toContainText("—");
      await expect(tableRow).not.toContainText("No client");
    } else {
      await expect(
        page
          .getByRole("link")
          .filter({ hasText: `${prefix}cafe shoot` })
          .filter({ visible: true }),
      ).toContainText(
        new RegExp(`${TWO_TO_FOUR.source}\\s·\\s${ownDeadline}\\s·\\sRiverside Cafe`),
      );
    }

    // The Owner: no section on Tasks; All tasks says the event's time and place all the same.
    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/tasks");
    await expect(pageHeader(page)).toHaveText(/Tasks/);
    await expect(section(page, "tasks-team")).toBeVisible();
    await expect(page.locator('[data-slot="tasks-upcoming"]')).toHaveCount(0);
    await page.goto("/tasks/all");
    await page.getByRole("searchbox", { name: "Search tasks" }).fill(`${prefix}team meeting`);
    await expect(
      page
        .locator(":is(tr, a):visible")
        .filter({ hasText: `${prefix}team meeting` })
        .first(),
    ).toContainText(TEN_TO_ELEVEN);

    // The Crew: their own shoots and visits first, the meeting also under "Not noted" (where they
    // note it, its time in place of the deadline), the noted shoot nowhere else.
    await page.context().clearCookies();
    await signIn(page, who.staff.email, PASSWORD);
    await page.goto("/tasks");
    await expect
      .poll(() => titles("tasks-upcoming"))
      .toEqual([`${prefix}cafe shoot`, `${prefix}team meeting`]);
    await expect(section(page, "tasks-group-not_noted")).toContainText(`${prefix}team meeting`);
    const notNotedLine = metaOf("tasks-group-not_noted", `${prefix}team meeting`);
    await expect(notNotedLine).toContainText(TEN_TO_ELEVEN);
    await expect(notNotedLine).not.toContainText(/due/i);
    for (const group of ["due_today", "upcoming", "overdue", "changes_requested"]) {
      await expect(
        page
          .locator(`[data-slot="tasks-group-${group}"]`)
          .filter({ hasText: `${prefix}cafe shoot` }),
      ).toHaveCount(0);
    }
    // A row opens the task; back returns to My tasks, the section in place.
    await rowOf(page, `${prefix}cafe shoot`).first().click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${cafe}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(section(page, "tasks-upcoming")).toBeVisible();

    // The shoot's row says both, as the Admin's.
    await expect(metaOf("tasks-upcoming", `${prefix}cafe shoot`)).toContainText(
      new RegExp(`${TWO_TO_FOUR.source}\\s·\\s${ownDeadline}\\s·\\sRiverside Cafe`),
    );

    // My Day: the not-noted meeting's row says its time, not "Due …".
    await page.goto("/my-day");
    const myDayLine = metaOf("my-day-group-not_noted", `${prefix}team meeting`);
    await expect(myDayLine).toContainText(TEN_TO_ELEVEN);
    await expect(myDayLine).not.toContainText(/due/i);

    // Noted, it needs nobody: the Admin has it under Upcoming again, and nowhere else.
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: meeting });
    await page.context().clearCookies();
    await signIn(page, who.admin.email, PASSWORD);
    await page.goto("/tasks");
    await expect
      .poll(() => titles("tasks-upcoming"))
      .toEqual([`${prefix}cafe shoot`, `${prefix}site visit`, `${prefix}team meeting`]);
    await expect(rowOf(page, `${prefix}team meeting`)).toHaveCount(1);
    // Leave no bookings behind: later specs read these days' Busy lists.
    await removeTasksTitled(prefix);
  });

  test("a long address goes on under its time: every column of All tasks stays on the page, and no list is wider than it", async ({
    page,
  }, info) => {
    // The Owner's walk, 23 Dec 2026: one long unbroken address stretched "When", and the columns after it
    // were cut off with no way to reach them.
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const [day] = (await eventDays(1)) as [string];
    const address = `${"SeaViewTowersBlockCNorthWingBehindTheOldLighthouseRoad".repeat(3)}`.slice(
      0,
      120,
    );
    const title = `${prefix}long address`;
    const clientName = `Thiruvananthapuram Constructions ${info.project.name}`;
    await removeClientFixture(clientName);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name: clientName,
      admin_id: await memberIdOf(who.admin.email),
      state: "active",
      activated_at: systemClock().toISOString(),
    });
    await adminCreates(who.admin.email, {
      title,
      assignees: [await memberIdOf(who.staff.email)],
      due: istInstant(workingDay(8), "18:00"),
      type: await taskTypeId("Shoot / Site Visit"),
      clientId: client.id,
      more: {
        event_date: day,
        event_start_at: istInstant(day, "14:00"),
        event_end_at: istInstant(day, "16:00"),
        location: address,
      },
    });
    // A second one says two things in State: how late, and the state.
    const late = await adminCreates(who.admin.email, {
      title: `${prefix}long since due`,
      assignees: [await memberIdOf(who.staff.email)],
      due: istInstant(workingDay(8), "18:00"),
    });
    await serviceUpdate(`tasks?id=eq.${late}`, {
      due_at: istInstant(addISTDays(todayIST(), -12), "18:00"),
    });
    await signIn(page, who.admin.email, PASSWORD);
    const laptop = info.project.name === "desktop";
    for (const width of laptop ? [1280, 1024] : [375]) {
      await page.setViewportSize({ width, height: laptop ? 800 : 812 });
      await page.goto("/tasks/all");
      await expectSettled(page);
      await page.getByRole("searchbox", { name: "Search tasks" }).fill(`${prefix}long`);
      if (laptop) {
        await expect(page.getByRole("row").filter({ hasText: /1[12] days late/ })).toBeVisible();
        const row = page.getByRole("row").filter({ hasText: title });
        await expect(row).toContainText(address);
        const table = page.getByRole("table", { name: "Tasks" });
        const card = await table.evaluate((el) => el.closest(".border-border")!.clientWidth);
        expect(
          await table.evaluate((el) => el.scrollWidth),
          `${width}: the table is as wide as its card`,
        ).toBeLessThanOrEqual(card);
        const heads = page.getByRole("columnheader");
        await expect(heads).toHaveText([
          "Task",
          "State",
          "When",
          "Primary owner",
          "Client",
          "Type",
        ]);
        const cut = await row
          .locator("td")
          .evaluateAll((cells) =>
            cells
              .filter((cell) => cell.scrollWidth > cell.clientWidth)
              .map((cell) => cell.textContent),
          );
        expect(cut, `${width}: a cell's words stay inside it`).toEqual([]);
        const broken = await row.locator("td").evaluateAll((cells, address) => {
          const found: string[] = [];
          for (const cell of cells) {
            const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
              const text = walker.currentNode as Text;
              for (const word of text.data.matchAll(/\S+/g)) {
                if (address.includes(word[0]) || word[0].includes(address)) continue;
                const range = document.createRange();
                range.setStart(text, word.index);
                range.setEnd(text, word.index + word[0].length);
                const lines = new Set(
                  [...range.getClientRects()].map((box) => Math.round(box.top)),
                );
                if (lines.size > 1) found.push(word[0]);
              }
            }
          }
          return found;
        }, address);
        expect(broken, `${width}: a word in two pieces`).toEqual([]);
      }
      for (const path of ["/tasks/all", "/tasks", "/today"]) {
        await page.goto(path);
        await expectSettled(page);
        await expectNoHorizontalScroll(page);
      }
      // The Calendar says the place on a day's line: whole, inside the screen. (Its names never break, and
      // the test people's are longer than any: the page's own width is `calendar.spec.ts`'s.)
      for (const view of ["", "&view=week", "&view=day"]) {
        await page.goto(`/calendar?date=${day}${view}`);
        await expectSettled(page);
        const past = await page.getByText(address).evaluateAll((places) =>
          places
            .filter((place) => place.checkVisibility())
            .filter((place) => {
              const box = place.getBoundingClientRect();
              const cut = place.clientWidth > 0 && place.scrollWidth > place.clientWidth + 1;
              return box.right > innerWidth || cut;
            })
            .map((place) => place.outerHTML.slice(0, 120)),
        );
        expect(past, `${width}: ${view || "the month"}: the place stays inside`).toEqual([]);
      }
    }
    await removeTasksTitled(prefix);
    await removeClientFixture(clientName);
  });
});

test.describe("the task lists, installed: back and large text", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, "the installed app is a phone");

  test("Tasks: a row and the full list are drill-downs; a filter replaces; back goes home", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    const taskId = await adminCreates(who.admin.email, {
      title: `${prefix}layers`,
      assignees: [staffId],
      due: istInstant(workingDay(34), "18:00"),
    });
    await runInstalled(page);
    await signIn(page, who.admin.email, PASSWORD);
    await expect(page).toHaveURL(/\/today$/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);

    await rowOf(page, `${prefix}layers`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expectBackStack(page, [{ url: /\/tasks$/ }]);

    await section(page, "tasks-see-all").click();
    await expect(page).toHaveURL(/\/tasks\/all$/);
    await pickFilter(page, "state", "Any state");
    await expect(page).toHaveURL(/\/tasks\/all\?state=all$/);
    await pickFilter(page, "overdue", "Overdue");
    await expect(page).toHaveURL(/\/tasks\/all\?state=all&overdue=overdue$/);
    // The filters' select sheets and the view changes add nothing: one back leaves the list.
    await expectBackStack(page, [{ url: /\/tasks$/ }, { url: /\/today$/ }]);
  });

  test("Tasks: an Upcoming shoot's row is a drill-down; back returns to Tasks", async ({
    page,
  }, info) => {
    // v6.5 S2: the section adds no layer and no view control; its row opens the task.
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    const [day] = (await eventDays(1)) as [string];
    const taskId = await adminCreates(who.admin.email, {
      title: `${prefix}upcoming shoot`,
      assignees: [staffId],
      due: istInstant(workingDay(8), "18:00"),
      type: await taskTypeId("Shoot / Site Visit"),
      more: { event_date: day, location: "Studio" },
    });
    await runInstalled(page);
    await signIn(page, who.admin.email, PASSWORD);
    await expect(page).toHaveURL(/\/today$/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await section(page, "tasks-upcoming")
      .locator('[data-slot="task-row"]')
      .filter({ hasText: `${prefix}upcoming shoot` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expectBackStack(page, [{ url: /\/tasks$/ }, { url: /\/today$/ }]);
    await removeTasksTitled(prefix);
  });

  test("Staff: the reviewers' count row and All my tasks are drill-downs; back goes to My Day", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    const handed = await adminCreates(who.admin.email, {
      title: `${prefix}with the reviewers`,
      assignees: [staffId],
      due: istInstant(workingDay(34), "18:00"),
    });
    await rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: handed });
    await runInstalled(page);
    await signIn(page, who.staff.email, PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    const tasks = /\/tasks$/;
    await expect(page).toHaveURL(tasks);

    // The count row opens the full list on its filter: a drill-down, back returns to My tasks.
    await section(page, "tasks-with-reviewers").click();
    await expect(page).toHaveURL(/\/tasks\/all\?state=review$/);
    await expect(pageHeader(page)).toHaveText(/All my tasks/);
    await expectBackStack(page, [{ url: tasks }]);

    await section(page, "tasks-see-all").click();
    await expect(page).toHaveURL(/\/tasks\/all$/);
    await pickFilter(page, "state", "With the reviewers");
    await expect(page).toHaveURL(/\/tasks\/all\?state=review$/);
    await expectBackStack(page, [{ url: tasks }, { url: /\/my-day$/ }]);
  });

  test("Approvals: the task's Review sheet, its reason dialog and Approve all's question close on back", async ({
    page,
  }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    for (const name of ["a", "b"]) {
      const id = await adminCreates(who.admin.email, {
        title: `${prefix}back ${name}`,
        assignees: [staffId],
        due: istInstant(workingDay(35), "18:00"),
      });
      await rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: id });
    }
    await runInstalled(page);
    await signIn(page, who.admin.email, PASSWORD);
    await page.goto("/approvals");
    const url = /\/approvals$/;
    const group = page.locator('[data-slot="approval-group"][data-group="tasks"]');

    await group.getByRole("button", { name: "Review" }).first().click();
    const sheet = page.locator('[data-slot="review-sheet"]');
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Request changes…" }).click();
    const reason = page.getByRole("dialog", { name: /Request changes to/ });
    await expect(reason).toBeVisible();
    await expectBackStack(page, [
      { closes: reason, url },
      { closes: sheet, url },
    ]);

    await group.getByRole("button", { name: "Approve all 2" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Approve all 2 tasks?" });
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [{ closes: confirm, url }]);
    await expect(group.locator('[data-slot="approval-count"]')).toHaveText("2");
  });

  test("a row with two long chips says its name whole, the chips one over the other and › beside it, the due time whole", async ({
    page,
  }, info) => {
    // The v1.8 design gate's follow-up (23 Oct): at 375 and 430 the chips cut the due time, a
    // chip's word wrapped and › dropped to a line of its own. The one row anatomy (`ListRow`).
    // Since 22 Dec 2026 (the owner: "let the admin see the full … task name on the phone") the name
    // wraps, so two chips stand one over the other and leave it its room.
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    // v3.1 one truth: a task handed in waits for a decision and is never late, so the two long chips
    // come from a task sent back past its deadline: "Changes requested" and its lateness.
    const title = `${prefix}sent back late, with a title long enough to be cut on a phone`;
    const late = await adminCreates(who.admin.email, {
      title,
      assignees: [staffId],
      due: istInstant(workingDay(30), "18:00"),
    });
    await rpcAs(who.staff.email, PASSWORD, "task_acknowledge", { task_id: late });
    await rpcAs(who.admin.email, PASSWORD, "task_update_assignment", {
      task_id: late,
      changes: { due_at: istInstant(addISTDays(todayIST(), -1), "18:00") },
    });
    await rpcAs(who.staff.email, PASSWORD, "task_submit_done", {
      task_id: late,
      note: "Done",
      late_reason: "Waited for the files",
    });
    await rpcAs(who.admin.email, PASSWORD, "task_review", {
      task_id: late,
      decision: "rejected",
      reason: "Brighter colours, please",
    });
    await signIn(page, who.admin.email, PASSWORD);
    await page.goto("/tasks");
    const row = rowOf(page, title).first();
    await expect(row).toBeVisible();
    await expect(row.locator('[data-slot="badge"]')).toHaveCount(2);

    const geometry = await row.evaluate((li) => {
      const edges = (el: Element | null) => {
        const rect = el?.getBoundingClientRect();
        return rect
          ? { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
          : null;
      };
      const name = li.querySelector<HTMLElement>('[data-slot="task-row-title"]');
      const words = document.createRange();
      if (name) words.selectNodeContents(name);
      const lines = [...words.getClientRects()];
      const meta = li.querySelector<HTMLElement>('[data-slot="task-row-meta"]');
      // The due time is the meta line's first part: "Due Mon 26 Oct, 6 pm". Its words are held
      // together in spans of their own, so the part ends in whichever text it reaches.
      const due = (meta?.textContent ?? "").split(/\s·\s/)[0] ?? "";
      const range = document.createRange();
      if (meta) {
        range.setStart(meta, 0);
        const texts = document.createTreeWalker(meta, NodeFilter.SHOW_TEXT);
        for (let left = due.length; texts.nextNode();) {
          const text = texts.currentNode as Text;
          if (left <= text.length) {
            range.setEnd(text, left);
            break;
          }
          left -= text.length;
        }
      }
      return {
        name:
          lines.length > 0
            ? {
                top: Math.min(...lines.map((line) => line.top)),
                bottom: Math.max(...lines.map((line) => line.bottom)),
              }
            : null,
        nameRight: Math.max(...lines.map((line) => line.right)),
        nameCut: name ? name.scrollWidth > name.clientWidth + 1 : true,
        open: edges(li.querySelector('[data-slot="list-row-open"]')),
        chips: [...li.querySelectorAll('[data-slot="badge"]')].map((el) => edges(el)),
        labelLines: [...li.querySelectorAll('[data-slot="status-badge-label"]')].map(
          (el) => new Set([...el.getClientRects()].map((rect) => Math.round(rect.top))).size,
        ),
        due,
        dueRight: range.getBoundingClientRect().right,
        metaRight: meta?.getBoundingClientRect().right ?? 0,
        metaTop: meta?.getBoundingClientRect().top ?? 0,
      };
    });
    const nameBox = geometry.name;
    const open = geometry.open;
    const [first, second] = geometry.chips;
    expect(nameBox, "the name").not.toBeNull();
    expect(open, "the ›").not.toBeNull();
    if (!nameBox || !open || !first || !second) return;
    expect(geometry.nameCut, "the name is whole").toBe(false);
    expect(geometry.nameRight, "the name keeps clear of the chips").toBeLessThanOrEqual(
      Math.min(first.left, second.left) + 0.5,
    );
    // Centred beside the name, as in the approved picture, never on a line of its own.
    const centre = (open.top + open.bottom) / 2;
    expect(centre, "› stands beside the name").toBeGreaterThanOrEqual(nameBox.top);
    expect(centre, "› stands beside the name").toBeLessThanOrEqual(nameBox.bottom);
    expect(second.top, "the chips stand one over the other").toBeGreaterThanOrEqual(first.bottom);
    expect(Math.abs(first.right - second.right), "both at the row's right").toBeLessThan(1);
    expect(geometry.labelLines, "each chip's word is one line").toEqual([1, 1]);
    for (const chip of geometry.chips) {
      expect(chip?.bottom ?? Infinity, "the chips sit above the meta line").toBeLessThanOrEqual(
        geometry.metaTop + 1,
      );
    }
    expect(geometry.due).toMatch(/^Due .*\d(?::\d\d)?\s[ap]m$/);
    expect(geometry.dueRight, `"${geometry.due}" is whole`).toBeLessThanOrEqual(
      geometry.metaRight + 0.5,
    );

    // The whole row opens, chips included (X3 (d)): a status chip is positioned (its dot), and
    // painted above the row's stretched link it took the tap, which then did nothing.
    const chipHits = await row.evaluate((li) =>
      [...li.querySelectorAll<HTMLElement>('[data-slot="badge"]')].flatMap((chip) => {
        const rect = chip.getBoundingClientRect();
        return [0.15, 0.5, 0.85].map((x) => {
          const hit = document.elementFromPoint(
            rect.left + rect.width * x,
            rect.top + rect.height / 2,
          );
          return hit?.closest('[data-slot="list-row-opener"]')
            ? "row"
            : (hit?.getAttribute("data-slot") ?? hit?.tagName ?? "nothing");
        });
      }),
    );
    expect(chipHits.length, "the row has chips to tap (not vacuous)").toBeGreaterThan(0);
    expect(chipHits, "a tap on a chip lands on the row").toEqual(chipHits.map(() => "row"));
    // A tap where the first chip's dot is: the point, not the element (the row's link is on top).
    const dot = await row.locator('[data-slot="status-badge-dot"]').first().boundingBox();
    expect(dot, "the chip's dot").not.toBeNull();
    await page.mouse.click(dot!.x + dot!.width / 2, dot!.y + dot!.height / 2);
    await expect(page).toHaveURL(new RegExp(`/tasks/${late}$`));
  });

  test("Tasks, the full list and Approvals fit at 130% and 200% text", async ({ page }, info) => {
    const prefix = prefixOf(info);
    await removeTasksTitled(prefix);
    const who = people(info);
    const staffId = await memberIdOf(who.staff.email);
    const id = await adminCreates(who.admin.email, {
      title: `${prefix}a long task title that has to wrap on a small phone, twice over`,
      assignees: [who.freelancer.id, staffId],
      due: istInstant(workingDay(36), "18:00"),
    });
    await adminCreates(who.admin.email, {
      title: `${prefix}handed in, with a title long enough to wrap`,
      assignees: [staffId],
      due: istInstant(workingDay(36), "18:00"),
    }).then((handed) => rpcAs(who.staff.email, PASSWORD, "task_submit_done", { task_id: handed }));
    // One word wider than the phone, as a file's name is: it breaks, and the page stays as wide as it is.
    await adminCreates(who.admin.email, {
      title: `${prefix}${"final_cut_v12_".repeat(6)}mp4`,
      assignees: [staffId],
      due: istInstant(workingDay(36), "18:00"),
    });
    await serviceUpdate(`task_assignees?task_id=eq.${id}`, {
      assigned_at: new Date(systemClock().getTime() - 30 * 3_600_000).toISOString(),
    });
    for (const [email, password, paths] of [
      [who.admin.email, PASSWORD, ["/tasks", "/tasks/all", "/approvals"]],
      [who.coord.email, PASSWORD, ["/tasks", "/tasks/all"]],
      [USERS.owner.email, USERS.owner.password, ["/tasks"]],
    ] as const) {
      await signIn(page, email, password);
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
        for (const scale of [130, 200]) {
          await page.evaluate((percent) => {
            document.documentElement.style.fontSize = `${percent}%`;
          }, scale);
          await expectFits(page);
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
      }
      await page.context().clearCookies();
    }
  });
});

async function expectFits(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    wide: [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}${el.dataset.slot ? `[${el.dataset.slot}]` : ""}`),
  }));
  expect(overflow.wide, "nothing reaches past the right edge").toEqual([]);
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
}
