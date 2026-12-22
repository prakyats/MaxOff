import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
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
  serviceSelect,
  serviceUpdate,
  streamedHeights,
  taskTypeId,
  USERS,
} from "./helpers";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

/**
 * What the calm screens' specs share (owner 22 Dec 2026: `today-calm.spec.ts`,
 * `approvals-calm.spec.ts`): three people and a client of their own (`calmTeam`), the work that waits
 * for the Owner, and the tap every fact taken off a row is checked with (`tapAndBack`).
 */

export const PASSWORD = "calm-local-password";
export const PEOPLE = {
  // First names nobody else on the seeded team has, so each row shows the first name alone.
  anika: "Anika Raghavan",
  bhavin: "Bhavin Mehrotra",
  chitra: "Chitra Lakshminarayanan",
} as const;
export type Person = keyof typeof PEOPLE;

export const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);
export const emailOf = (info: TestInfo, who: Person) =>
  `calm-${who}-${info.project.name}@maxoff.local`;
export const clientName = (info: TestInfo) => `Calm Lantern House (${info.project.name})`;
export const PREFIX = "Calm ";
export const today = todayIST();
export const owner = USERS.owner;
export const admin = USERS.admin;
export const at = (days: number, clock: string) =>
  istInstant(addISTDays(today, days), clock as "18:00");
export const hoursAgo = (hours: number) =>
  new Date(systemClock().getTime() - hours * 3_600_000).toISOString();

export const ids = {} as Record<Person | "admin" | "client", string>;

/** Everything waiting for the Owner, decided, so a test's own rows are all that Needs you holds. */
export async function clearApprovals(): Promise<void> {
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
export async function makeTask(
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
export async function late(id: string, days: number, clock = "18:00"): Promise<void> {
  await rpcAs(admin.email, admin.password, "task_update_assignment", {
    task_id: id,
    changes: { due_at: at(-days, clock) },
  });
}

/** One of the three on approved leave, or a half day, from `date`; taken off again after each test. */
export async function away(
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
export async function handedIn(
  info: TestInfo,
  id: string,
  who: Person,
  note: string,
): Promise<void> {
  await rpcAs(emailOf(info, who), PASSWORD, "task_submit_done", { task_id: id, note });
  await rpcAs(admin.email, admin.password, "task_review", { task_id: id, decision: "approved" });
}

/**
 * One tap from Today and back: `target` is tapped where it is, `shows` checks the fact the row no
 * longer says, and Back lands on the same screen at the same place. `sheet` is what a tap opens over
 * Today; without it the tap goes to a page (`opens`). `behind` is the "See all" the row stood under: that
 * list is folded again when Back returns, as it always was.
 */
export async function tapAndBack(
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
export async function openToday(page: Page, info: TestInfo, path = "/today"): Promise<void> {
  if (isPhone(info)) await runInstalled(page);
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

/**
 * A list has the same height in the server's first flush as with its rows in (X5): the loading rows
 * hold the rows' own words, so a name or a fact that wraps on a phone moves nothing when they arrive.
 */
export async function expectSteady(page: Page, slot: string): Promise<void> {
  const { firstFlush, allIn } = await streamedHeights(page, "/today", slot);
  expect(firstFlush, `${slot} in the first flush, then with its rows in`).toBe(allIn);
}

/** A tab in the bar (the sidebar on a laptop), whatever count stands on it. */
export const tab = (page: Page, name: string) =>
  page.locator("nav").getByRole("link").filter({ hasText: name, visible: true }).first();

/** An approval row by its name (`CompactLine`'s title). */
export const approvalRow = (page: Page, title: string) =>
  page
    .locator('[data-slot="today-approval-rows"] > li')
    .filter({ has: page.locator('[data-slot="approval-title"]', { hasText: title }) });
export const factOf = (row: Locator) =>
  row.locator('[data-slot="approval-kind"], [data-slot="approval-detail"]');
/** A row's one fact as read: the kind and the detail joined, spaces plain. */
export async function fact(row: Locator): Promise<string> {
  const parts = await factOf(row).allTextContents();
  return parts.join(" · ").replace(/\s/g, " ");
}
export const reviewSheet = (page: Page) => page.locator('[data-slot="review-sheet"]');

/**
 * Three people and a client for the spec, made once and removed again; each test leaves no task and no
 * approved leave behind, and the organisation's hours off. One test at a time: they share the Owner's
 * lists.
 */
export function calmTeam(): void {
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
    for (const who of Object.keys(PEOPLE) as Person[])
      await removeFixturePerson(emailOf(info, who));
  });
}
