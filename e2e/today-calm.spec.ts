import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  expectNoHorizontalScroll,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  removeClientFixture,
  removeFixturePerson,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  scrollByHand,
  scrollPlace,
  serviceDelete,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  streamedHeights,
  taskTypeId,
  USERS,
} from "./helpers";
import { addISTDays, formatShortDay, istInstant, systemClock, todayIST } from "../src/core/time";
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

const PASSWORD = "today-calm-local-password";
const PEOPLE = {
  // First names nobody else on the seeded team has, so each row shows the first name alone.
  anika: "Anika Raghavan",
  bhavin: "Bhavin Mehrotra",
  chitra: "Chitra Lakshminarayanan",
} as const;
type Person = keyof typeof PEOPLE;

const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);
const emailOf = (info: TestInfo, who: Person) => `calm-${who}-${info.project.name}@maxoff.local`;
const clientName = (info: TestInfo) => `Calm Lantern House (${info.project.name})`;
const PREFIX = "Calm ";
const today = todayIST();
const owner = USERS.owner;
const admin = USERS.admin;
const at = (days: number, clock: string) => istInstant(addISTDays(today, days), clock as "18:00");
const hoursAgo = (hours: number) =>
  new Date(systemClock().getTime() - hours * 3_600_000).toISOString();

const ids = {} as Record<Person | "admin" | "client", string>;

/** Everything waiting for the Owner, decided, so a test's own rows are all that Needs you holds. */
async function clearApprovals(): Promise<void> {
  const decide = (name: string, args: Record<string, unknown>) =>
    rpcAs(owner.email, owner.password, name, args);
  const waiting = (path: string) => serviceSelect<{ id: string }>(`${path}&select=id`);
  for (const { id } of await waiting("early_leave_requests?state=in.(waiting,left_unanswered)")) {
    await decide("early_leave_decide", { request_id: id, decision: "approve" });
  }
  for (const { id } of await waiting("attendance_days?state=eq.pending_review")) {
    await decide("attendance_decide", { day_id: id, decision: "approve" });
  }
  for (const { id } of await waiting("leave_requests?state=eq.submitted")) {
    await decide("leave_decide", { request_id: id, decision: "reject", reason: "Cleared" });
  }
  for (const { id } of await waiting("extra_work_notes?state=eq.submitted")) {
    await decide("extra_work_note_decide", { note_id: id, decision: "no_comp_leave" });
  }
  for (const { id } of await waiting("expense_claims?state=eq.submitted")) {
    await decide("expense_claim_decide", { claim_id: id, decision: "reject", reason: "Cleared" });
  }
  for (const { id } of await waiting("tasks?state=eq.admin_approved")) {
    await decide("task_review", { task_id: id, decision: "approved" });
  }
}

/** A task made by `by`, its people having noted it unless `noted` is false. */
async function makeTask(
  title: string,
  who: string[],
  due: string,
  more: Record<string, unknown> & { noted?: boolean; by?: "owner" | "admin" } = {},
): Promise<string> {
  const { noted = true, by = "admin", ...rest } = more;
  const maker = by === "owner" ? owner : admin;
  const id = await rpcAs<string>(maker.email, maker.password, "task_create", {
    title: `${PREFIX}${title}`,
    description: null,
    task_type_id: await taskTypeId(rest.event_date ? "Shoot / Site Visit" : "Normal"),
    client_id: null,
    priority: "medium",
    due_at: due,
    assignee_ids: who,
    primary_owner_id: who[0],
    approving_admin_id: null,
    ...rest,
  });
  for (const member of noted ? who : []) {
    await serviceUpdate(`task_assignees?task_id=eq.${id}&member_id=eq.${member}`, {
      acknowledged_at: systemClock().toISOString(),
      acknowledged_by: member,
    });
  }
  return id;
}

/** Into the past, as time passing would (creating a task already late is refused). */
async function late(id: string, days: number, clock = "18:00"): Promise<void> {
  await rpcAs(admin.email, admin.password, "task_update_assignment", {
    task_id: id,
    changes: { due_at: at(-days, clock) },
  });
}

/** One of the three on approved leave, or a half day, from `date`; taken off again after each test. */
async function away(
  who: Person,
  date: string,
  type: "leave" | "half_day" = "leave",
  until: string = date,
) {
  await serviceInsert("leave_requests", {
    member_id: ids[who],
    type,
    state: "approved",
    start_date: date,
    end_date: until,
    source: "form",
    decided_at: systemClock().toISOString(),
    decided_by: await memberIdOf(owner.email),
  });
}

/** Hands a task in as its person, then checks it as the Admin: it now waits for the Owner. */
async function handedIn(info: TestInfo, id: string, who: Person, note: string): Promise<void> {
  await rpcAs(emailOf(info, who), PASSWORD, "task_submit_done", { task_id: id, note });
  await rpcAs(admin.email, admin.password, "task_review", { task_id: id, decision: "approved" });
}

/**
 * One tap from Today and back: `target` is tapped where it is, `shows` checks the fact the row no
 * longer says, and Back lands on the same screen at the same place. `sheet` is what a tap opens over
 * Today; without it the tap goes to a page (`opens`). `behind` is the "See all" the row stood under: that
 * list is folded again when Back returns, as it always was.
 */
async function tapAndBack(
  page: Page,
  target: Locator,
  {
    opens,
    sheet,
    shows,
    behind,
  }: { opens?: RegExp; sheet?: Locator; shows: () => Promise<void>; behind?: Locator | undefined },
): Promise<void> {
  const home = new URL(page.url()).pathname;
  await expect(target).toHaveCount(1);
  const tapped = await scrollByHand(page, target);
  await target.click();
  if (sheet) await expect(sheet).toBeVisible();
  if (opens) await expect(page).toHaveURL(opens);
  await shows();
  await page.goBack();
  if (sheet) await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${home}$`));
  await hydrated(page);
  if (behind) {
    await expect(behind).toBeVisible();
    return;
  }
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place on the screen",
    })
    .toBeLessThanOrEqual(2);
}

/** Today (My Day for the Crew), installed on a phone, with its rows' own code in. */
async function openToday(page: Page, info: TestInfo, path = "/today"): Promise<void> {
  if (isPhone(info)) await runInstalled(page);
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

/**
 * A list has the same height in the server's first flush as with its rows in (X5): the loading rows
 * hold the rows' own words, so a name or a fact that wraps on a phone moves nothing when they arrive.
 */
async function expectSteady(page: Page, slot: string): Promise<void> {
  const { firstFlush, allIn } = await streamedHeights(page, "/today", slot);
  expect(firstFlush, `${slot} in the first flush, then with its rows in`).toBe(allIn);
}

/** A tab in the bar (the sidebar on a laptop). */
const tab = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).filter({ visible: true }).first();

/** An approval row by its name (`CompactLine`'s title). */
const approvalRow = (page: Page, title: string) =>
  page
    .locator('[data-slot="today-approval-rows"] > li')
    .filter({ has: page.locator('[data-slot="approval-title"]', { hasText: title }) });
const factOf = (row: Locator) =>
  row.locator('[data-slot="approval-kind"], [data-slot="approval-detail"]');
/** A row's one fact as read: the kind and the detail joined, spaces plain. */
async function fact(row: Locator): Promise<string> {
  const parts = await factOf(row).allTextContents();
  return parts.join(" · ").replace(/\s/g, " ");
}
const reviewSheet = (page: Page) => page.locator('[data-slot="review-sheet"]');

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, info) => {
  await removeTasksTitled(PREFIX);
  await removeClientFixture(clientName(info));
  for (const who of Object.keys(PEOPLE) as Person[]) {
    const person = await inviteFixturePerson(emailOf(info, who), PEOPLE[who]);
    await acceptFixtureInvite(person.id, emailOf(info, who), PASSWORD);
    // On the team for a month: a first day has no attendance and no set hours.
    await serviceUpdate(`members?id=eq.${person.id}`, { joined_at: at(-30, "10:00") });
    ids[who] = person.id;
  }
  ids.admin = await memberIdOf(admin.email);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: clientName(info),
    admin_id: ids.admin,
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
  ids.client = client.id;
});

test.afterEach(async () => {
  await removeTasksTitled(PREFIX);
  for (const who of Object.keys(PEOPLE) as Person[]) {
    await serviceDelete(`leave_requests?member_id=eq.${ids[who]}&state=eq.approved`);
  }
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: false,
    work_start_time: "10:00",
    work_end_time: "18:00",
    late_grace_minutes: 15,
  });
});

test.afterAll(async ({}, info) => {
  await removeClientFixture(clientName(info));
  for (const who of Object.keys(PEOPLE) as Person[]) await removeFixturePerson(emailOf(info, who));
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("people's rows: a first name and one fact; the reason, the note and the day are one tap in", async ({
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

    // Leaving early: when. The reason is on Approvals' own row.
    const early = rows.filter({
      has: page.locator('[data-slot="approval-kind"]', { hasText: "Leaving early" }),
    });
    await expect(early.locator('[data-slot="approval-title"]')).toHaveText("Anika");
    expect(await fact(early)).toMatch(/^Leaving early · \d{1,2}(:\d{2})? (am|pm)$/);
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

    // An expense: how much and what for. The day and what it was are in its panel.
    const claim = rows.filter({ hasText: "₹385" });
    expect(await fact(claim)).toMatch(/^Expense · ₹385 · .+/);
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
        await expect(
          page.locator('[data-slot="board-row"]').filter({ hasText: PEOPLE.anika }),
        ).toContainText("“Flat tyre on the bridge”");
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
        ["Anika", "½ comp + ½ leave"],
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

    await openToday(page, info);
    const task = approvalRow(page, `${PREFIX}portraits at the library`);
    expect(await fact(task)).toMatch(/^Due [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/);
    await expect(task).not.toContainText(/Admin|Garden Lane|Calm Lantern/);
    await expectSteady(page, "today-approval-rows");
    await tapAndBack(page, task.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        await expect(reviewSheet(page)).toContainText("Admin approved · needs you");
        await expect(reviewSheet(page)).toContainText(`Done by ${PEOPLE.anika}`);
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

  test("Attention: a name and what is wrong; who, why and which limit are one tap in", async ({
    page,
  }, info) => {
    await clearApprovals();
    // The hourly job marks everyone it can't reach, at whatever minute this runs: marked now, the list is
    // as long at the end as at the start (and long enough for "See all").
    await serviceRest("rpc/reachability_check", { method: "POST", body: "{}" });
    const grade = await makeTask("colour grade the intro", [ids.bhavin], at(3, "18:00"), {
      client_id: ids.client,
    });
    await late(grade, 1);
    // Not noted past the Owner's escalation (its clock starts at the later of the two moments).
    const [settings] = await serviceSelect<{ ack_escalate_owner_hours: number }>(
      "org_settings?select=ack_escalate_owner_hours",
    );
    const long = hoursAgo((settings?.ack_escalate_owner_hours ?? 72) + 2);
    const quiet = await makeTask("label the drives", [ids.anika], at(4, "18:00"), { noted: false });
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
    // An Admin behind on a deliverable, and emails held back by the per-person limit.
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
      await expect(unnoted.locator('[data-slot="approval-waiting"]')).toHaveText(/^Not noted · /);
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

      const emails = attention.locator('[data-slot="risk-emails-held"]');
      const emailsIn = await see(emails);
      // What held it back: the limit itself, which can be changed there.
      const [limit] = await serviceSelect<{ email_daily_cap_per_member: number }>(
        "org_settings?select=email_daily_cap_per_member",
      );
      await tapAndBack(page, emails.getByRole("link"), {
        behind: emailsIn,
        opens: /\/settings\/thresholds$/,
        shows: async () => {
          await expect(page.locator("main")).toContainText(
            `up to ${limit!.email_daily_cap_per_member} emails a day`,
          );
        },
      });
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
        await expect(main).toContainText(/booked by/);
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

    // The revenue line: masked until Show, and its words open Revenue, whose own back says Today.
    await tapAndBack(page, page.locator('[data-slot="today-revenue-open"]'), {
      opens: /\/reports\/revenue$/,
      shows: async () => {
        await expect(page.locator('[data-slot="page-header"]').first()).toContainText("Revenue");
      },
    });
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
    await expect(lateRows).toHaveCount(
      total - (await attention.locator('[data-slot="today-behind-row"]').count()),
    );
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
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(
      page.locator('[data-slot="approval-group"][data-group="leave"] [data-slot="approval-row"]'),
    ).toHaveCount(7);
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

    // The week says until when, where and for whom, and nothing the list beside it says.
    const week = page.locator('[data-slot="my-day-events"]:visible');
    await expect(week).not.toContainText("founders day film");
    const event = week.locator('[data-slot="week-row"]').filter({ hasText: "workshop visit" });
    await expect(event.locator('[data-slot="week-row-detail"]')).toHaveText(
      `until 5 pm · MG Road · ${clientName(info)}`,
    );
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

  /**
   * From now on the block's own file does not arrive: every script holding `marker` (the build makes a
   * copy for the page and one for Try again) is dropped, as a weak signal does, or gone, as after a
   * deploy. The answer says when the signal is back.
   */
  async function lose(
    page: Page,
    marker: string,
    how: "dropped" | "gone",
  ): Promise<() => Promise<void>> {
    const scripts = "**/_next/static/chunks/**";
    await page.route(scripts, async (route) => {
      const response = await route.fetch();
      if (!(await response.text()).includes(marker)) return route.fulfill({ response });
      if (how === "dropped") return route.abort("connectionreset");
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    });
    return () => page.unroute(scripts);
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
    await back();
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
      const file = 'heading:"Leave"';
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

      await back();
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
      await back();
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
