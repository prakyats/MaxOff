import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  expectBackStack,
  inviteFixturePerson,
  memberIdOf,
  removeFixturePerson,
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  signIn,
  taskTypeId,
  USERS,
} from "./helpers";
import { addISTDays, istInstant, systemClock, timeRange, todayIST } from "../src/core/time";

/**
 * Team today on Today (v6.5, the approved sample S1, 19 Dec 2026, amended 20 Dec; calmer since the
 * owner's 22 Dec 2026): for the Owner and Admins, from member_availability() only. One line a person
 * booked (the type's colour, then when; an Admin also reads who booked them) or away ("Leave
 * requested" among them), everyone free all day on one line; no counts: the names are the counts. Five
 * lines, then "Show all N" in place (a view control: no history), "Calendar ›" to today's Day.
 * Freelancers are never on it (owner, 20 Dec 2026).
 *
 * Proof against the clock: the booking spans the moment the test runs (from half an hour before to an
 * hour after, inside today), so it is the line's "now" booking at any hour; the deadline is tomorrow,
 * never already past. The people are each project's own, the booked one this file's alone
 * (`bookedPerson`); lines are found by member id, since many seeded people share a first name.
 */

const SHOOT = "Shoot / Site Visit";

const prefixOf = (info: TestInfo) => `Team v65 ${info.project.name} `;

/** A line's words as seen: without the screen-reader-only type name. */
const seen = (line: Locator) =>
  line.locator('[data-slot="team-today-words"]').evaluate((el) =>
    [...el.childNodes]
      .filter((node) => !(node instanceof HTMLElement && node.classList.contains("sr-only")))
      .map((node) => node.textContent ?? "")
      .join("")
      // Non-breaking spaces keep a time range and "·" together (keepTogether); compare words.
      .replace(/\u00a0/g, " "),
  );

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** "HH:MM" in IST for an instant. */
function istClock(instant: Date): string {
  const ist = new Date(instant.getTime() + 330 * 60 * 1000);
  return `${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}`;
}

/** A booking around now, inside today (IST): from 30 minutes before to an hour after, clamped. */
function aroundNow(today: string): { from: string; to: string } {
  const now = systemClock().getTime();
  const start = new Date(
    Math.max(new Date(istInstant(today, "00:00")).getTime(), now - 30 * 60_000),
  );
  const end = new Date(Math.min(new Date(istInstant(today, "23:59")).getTime(), now + 60 * 60_000));
  return { from: istClock(start), to: istClock(end) };
}

/**
 * Whom these tests book, and no other spec's person: a booking is a notice to them, which re-reads the
 * screen they have open, and `dashboards.spec` counts what the seeded "Test Day Crew" reads (23 Dec 2026).
 */
const bookedPerson = (info: TestInfo) => ({
  email: `team-today-booked-${info.project.name}@maxoff.local`,
  name: `Test Team Booked (${info.project.name})`,
});

async function fixture(info: TestInfo) {
  const prefix = prefixOf(info);
  await removeTasksTitled(prefix);
  const project = info.project.name;
  const booked = bookedPerson(info);
  const { id: crewId } = await inviteFixturePerson(booked.email, booked.name);
  await acceptFixtureInvite(crewId, booked.email, ROW_PASSWORD);
  const [askerId, freelancerId] = await Promise.all(
    [`Test Half Day (${project})`, `Test Task Freelancer (${project})`].map(async (name) => {
      const [row] = await serviceSelect<{ id: string }>(
        `members?full_name=eq.${encodeURIComponent(name)}&select=id`,
      );
      if (!row) throw new Error(`no seeded ${name}`);
      return row.id;
    }),
  );
  await resetAttendanceAndLeave(askerId as string);
  const today = todayIST();
  const { from, to } = aroundNow(today);
  const type = await taskTypeId(SHOOT);
  const book = (title: string, who: string) =>
    rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title,
      description: null,
      task_type_id: type,
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(today, 1), "18:00"),
      assignee_ids: [who],
      primary_owner_id: who,
      approving_admin_id: null,
      stages: [],
      event_date: today,
      event_start_at: istInstant(today, from as "10:00"),
      event_end_at: istInstant(today, to as "11:00"),
      location: null,
    });
  await book(`${prefix}shoot`, crewId);
  await book(`${prefix}freelancer shoot`, freelancerId as string);
  // A leave request still waiting, today: a line of its own, with the hourglass.
  await serviceInsert("leave_requests", {
    member_id: askerId,
    type: "leave",
    start_date: today,
    end_date: today,
    source: "form",
  });
  const time = timeRange(istInstant(today, from as "10:00"), istInstant(today, to as "11:00"));
  return {
    prefix,
    crewId,
    askerId: askerId as string,
    freelancerId: freelancerId as string,
    today,
    time,
  };
}

/** The card on screen (the laptop's beside the list, the phone's after Needs you), every line in view. */
async function openCard(page: Page) {
  const card = page.locator('[data-slot^="team-today"]:visible').first();
  await expect(card.getByRole("heading", { name: "Team today" })).toBeVisible();
  const more = card.locator('[data-slot="team-today-more"]');
  // Cut only when it hides two lines or more, which depends on who else is booked right now.
  if ((await more.count()) > 0) {
    await more.click();
    await expect(more.locator("span:visible")).toHaveText("Show fewer");
  }
  return card;
}

const ROW_PASSWORD = "team-today-local-password";
/** Each test's own seven, so two of them can run side by side. */
type Crowd = "browser" | "installed";
const SEVEN = [1, 2, 3, 4, 5, 6, 7] as const;
const rowEmail = (info: TestInfo, of: Crowd, n: number) =>
  `team-today-${of}-${n}-${info.project.name}@maxoff.local`;
/** Not under `prefixOf`, whose tasks another test here removes as it starts. */
const crowdTitle = (info: TestInfo, of: Crowd) => `Crowd v65 ${info.project.name} ${of}`;

/**
 * Seven people of this test's own, booked together around now: more lines than the card shows, so
 * "Show all" is there whoever else is on the team. The last two are folded: one is on leave today, the
 * other has asked for it. Removed again by `removeCrowd`.
 */
async function crowd(info: TestInfo, of: Crowd): Promise<string[]> {
  const ids = await Promise.all(
    SEVEN.map(async (n) => {
      const email = rowEmail(info, of, n);
      const { id } = await inviteFixturePerson(email, `Test Row ${n} ${of} (${info.project.name})`);
      await acceptFixtureInvite(id, email, ROW_PASSWORD);
      return id;
    }),
  );
  const today = todayIST();
  const { from, to } = aroundNow(today);
  await rpcAs(USERS.owner.email, USERS.owner.password, "task_create", {
    title: crowdTitle(info, of),
    description: null,
    task_type_id: await taskTypeId(SHOOT),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(today, 1), "18:00"),
    assignee_ids: ids,
    primary_owner_id: ids[0],
    approving_admin_id: null,
    stages: [],
    event_date: today,
    event_start_at: istInstant(today, from as "10:00"),
    event_end_at: istInstant(today, to as "11:00"),
    location: null,
  });
  const leave = { type: "leave", start_date: today, end_date: today };
  await serviceInsert("leave_requests", {
    member_id: ids[5],
    ...leave,
    state: "approved",
    source: "owner",
    decided_by: await memberIdOf(USERS.owner.email),
    decided_at: systemClock().toISOString(),
  });
  await serviceInsert("leave_requests", { member_id: ids[6], ...leave, source: "form" });
  return ids;
}

async function removeCrowd(info: TestInfo, of: Crowd) {
  await removeTasksTitled(crowdTitle(info, of));
  await Promise.all(SEVEN.map((n) => removeFixturePerson(rowEmail(info, of, n))));
}

test.describe("Team today (v6.5; calmer since 22 Dec 2026)", () => {
  // One person and one leave request per project, so the tests take turns (each cleans up after itself).
  test.describe.configure({ mode: "serial" });
  test.afterAll(async ({}, info) => removeFixturePerson(bookedPerson(info).email));

  test("an Admin: a booking now and who made it, a request waiting, the free on one line, no freelancer, no counts, Calendar", async ({
    page,
  }, info) => {
    const fx = await fixture(info);
    await signIn(page, USERS.admin.email, USERS.admin.password);
    await page.goto("/today");
    const card = await openCard(page);
    // The names are the counts: no tiles over them.
    await expect(card).not.toContainText(/Free now|Booked today/);
    const line = (id: string) => card.locator(`[data-slot="team-today-line"][data-member="${id}"]`);
    await expect(line(fx.crewId)).toHaveAttribute("data-kind", "booked");
    // The type's name is not shown (its colour dot says it); it stays for screen readers and the
    // tooltip (owner 20 Dec 2026).
    await expect(seen(line(fx.crewId))).resolves.toBe(`${fx.time} · booked by Owner`);
    await expect(line(fx.crewId).locator(".sr-only")).toHaveText("Shoot / Site Visit");
    await expect(line(fx.crewId).locator('[data-slot="team-today-words"]')).toHaveAttribute(
      "title",
      new RegExp(`Shoot / Site Visit ${escapeRegExp(fx.time)} · booked by Owner$`),
    );
    // A request still waiting is the amber hourglass beside the name (owner 22 Dec 2026): the words
    // are on hover and for a screen reader, never on the line.
    await expect(line(fx.askerId)).toHaveAttribute("data-kind", "requested");
    const waiting = line(fx.askerId).locator('[data-slot="leave-waiting"]');
    await expect(waiting.locator("svg")).toBeVisible();
    await expect(waiting).toHaveAttribute("title", "Leave requested");
    await expect(waiting.locator(".sr-only")).toHaveText("Leave requested");
    await expect(line(fx.askerId).locator('[data-slot="team-today-words"]')).toHaveCount(0);
    await expect(line(fx.freelancerId)).toHaveCount(0);
    // Everyone free all day shares one line, each named (the seeded Admin, booked for nothing).
    const free = card.locator('[data-slot="team-today-line"][data-kind="free"]:not([data-member])');
    await expect(free).toHaveCount(1);
    await expect(free).toContainText("Free all day · ");
    const [self] = await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(USERS.admin.email)}&select=full_name`,
    );
    await expect(free.getByTitle(self!.full_name, { exact: true })).toHaveCount(1);
    await expect(free.getByTitle(bookedPerson(info).name, { exact: true })).toHaveCount(0);
    await expect(card.locator('[data-slot="team-today-calendar"]')).toHaveAttribute(
      "href",
      `/calendar?view=day&date=${fx.today}`,
    );
    await removeTasksTitled(fx.prefix);
    await resetAttendanceAndLeave(fx.askerId);
  });

  test("the Owner: a name, when and who booked them; the rest is one tap in, on the Calendar's day", async ({
    page,
  }, info) => {
    const fx = await fixture(info);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/today");
    const card = await openCard(page);
    const line = card.locator(`[data-slot="team-today-line"][data-member="${fx.crewId}"]`);
    await expect(seen(line)).resolves.toBe(`${fx.time} · booked by you`);
    await expect(
      card.locator(`[data-slot="team-today-line"][data-member="${fx.freelancerId}"]`),
    ).toHaveCount(0);
    await card.locator('[data-slot="team-today-calendar"]').click();
    await expect(page).toHaveURL(new RegExp(`/calendar\\?view=day&date=${fx.today}$`));
    // The Day says it under Booked: who, when, and by whom (the calm Calendar, 22 Dec 2026).
    await expect(
      page.locator(`[data-slot="calendar-booking"][data-member="${fx.crewId}"]:visible`),
    ).toContainText("by you");
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await removeTasksTitled(fx.prefix);
    await resetAttendanceAndLeave(fx.askerId);
  });

  test("more people than it shows: five lines, then Show all in place, adding no history", async ({
    page,
  }, info) => {
    try {
      const ids = await crowd(info, "browser");
      await signIn(page, USERS.owner.email, USERS.owner.password);
      await page.goto("/today");
      const card = page.locator('[data-slot^="team-today"]:visible').first();
      const more = card.locator('[data-slot="team-today-more"]');
      // The fold says how many are free and who is away among those it hides: nothing else on Today does.
      const says = more.locator("> span:visible");
      await expect(says).toHaveText(/^Show\sall\s\d+\s·\s\d+\sfree\s·\s\d+\son\sleave/);
      await expect(says.locator('[data-slot="leave-waiting"]')).toBeVisible();
      const shown = card.locator('[data-slot="team-today-line"]:visible');
      await expect(shown).toHaveCount(5);
      const before = await page.evaluate(() => history.length);
      await more.click();
      await expect(more.locator("span:visible")).toHaveText("Show fewer");
      for (const id of ids) {
        await expect(
          card.locator(`[data-slot="team-today-line"][data-member="${id}"]`),
        ).toBeVisible();
      }
      expect(await page.evaluate(() => history.length), "Show all adds no history").toBe(before);
      await expect(page).toHaveURL(/\/today$/);
      await more.click();
      await expect(shown).toHaveCount(5);
    } finally {
      await removeCrowd(info, "browser");
    }
  });

  test("the Crew have no Team today", async ({ page }) => {
    await signIn(page, USERS.staff.email, USERS.staff.password);
    await page.goto("/my-day");
    await expect(page.locator('[data-slot^="team-today"]')).toHaveCount(0);
  });
});

test.describe("Team today, installed (§14.2)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, "the installed app is a phone");

  test("Show all opens in place; Calendar is a drill-down; back returns to Today", async ({
    page,
  }, info) => {
    try {
      await crowd(info, "installed");
      await runInstalled(page);
      await signIn(page, USERS.admin.email, USERS.admin.password);
      await expect(page).toHaveURL(/\/today$/);
      const card = page.locator('[data-slot="team-today-narrow"]');
      await expect(card).toBeVisible();
      const more = card.locator('[data-slot="team-today-more"]');
      const before = await page.evaluate(() => history.length);
      await more.click();
      await expect(more.locator("span:visible")).toHaveText("Show fewer");
      expect(await page.evaluate(() => history.length)).toBe(before);
      await card.locator('[data-slot="team-today-calendar"]').click();
      await expect(page).toHaveURL(/\/calendar\?view=day&date=/);
      await expectBackStack(page, [{ url: /\/today$/ }]);
    } finally {
      await removeCrowd(info, "installed");
    }
  });
});
