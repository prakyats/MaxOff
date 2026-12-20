import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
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
 * Team today on Today (v6.5, the approved sample S1, 19 Dec 2026, amended 20 Dec): for the Owner and
 * Admins, from member_availability() only. Three counts, one line per person (booked first, the
 * type's colour and who booked it; free; away, "Leave requested" counted in no tile), five lines then
 * "Show all N" in place (a view control: no history), "Calendar ›" to today's Day. Freelancers are
 * never on it (owner, 20 Dec 2026).
 *
 * Proof against the clock: the booking spans the moment the test runs (from half an hour before to an
 * hour after, inside today), so it is the line's "now" booking at any hour; the deadline is tomorrow,
 * never already past. The people are each project's own (`Test Day Crew (desktop)`…); lines are found
 * by member id, since many seeded people share a first name.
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

async function fixture(info: TestInfo) {
  const prefix = prefixOf(info);
  await removeTasksTitled(prefix);
  const project = info.project.name;
  const [crewId, askerId, freelancerId] = await Promise.all(
    [
      `Test Day Crew (${project})`,
      `Test Half Day (${project})`,
      `Test Task Freelancer (${project})`,
    ].map(async (name) => {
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
  await book(`${prefix}shoot`, crewId as string);
  await book(`${prefix}freelancer shoot`, freelancerId as string);
  // A leave request still waiting, today: its own "Leave requested" line, counted in no tile.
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
    crewId: crewId as string,
    askerId: askerId as string,
    freelancerId: freelancerId as string,
    today,
    time,
  };
}

/** The card on screen (the laptop's beside the list, the phone's after Needs you), opened in full. */
async function openCard(page: Page) {
  const card = page.locator('[data-slot^="team-today"]:visible').first();
  await expect(card.getByRole("heading", { name: "Team today" })).toBeVisible();
  const more = card.locator('[data-slot="team-today-more"]');
  const before = await page.evaluate(() => history.length);
  await expect(more.locator("span:visible")).toHaveText(/^Show all \d+$/);
  await more.click();
  await expect(more.locator("span:visible")).toHaveText("Show fewer");
  expect(await page.evaluate(() => history.length), "Show all adds no history").toBe(before);
  await expect(page).toHaveURL(/\/today$/);
  return card;
}

test.describe("Team today (v6.5)", () => {
  // One person and one leave request per project, so the tests take turns (each cleans up after itself).
  test.describe.configure({ mode: "serial" });
  test("an Admin: the counts, a booking now, a request waiting, no freelancer, Show all in place, Calendar", async ({
    page,
  }, info) => {
    const fx = await fixture(info);
    await signIn(page, USERS.admin.email, USERS.admin.password);
    await page.goto("/today");
    const card = await openCard(page);
    for (const label of ["Free now", "Booked today", "On leave"]) {
      await expect(card.locator('[data-slot="team-today-counts"]')).toContainText(label);
    }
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
    await expect(line(fx.askerId)).toHaveAttribute("data-kind", "requested");
    await expect(line(fx.askerId)).toContainText("Leave requested");
    await expect(line(fx.freelancerId)).toHaveCount(0);
    await expect(card.locator('[data-slot="team-today-calendar"]')).toHaveAttribute(
      "href",
      `/calendar?view=day&date=${fx.today}`,
    );
    await removeTasksTitled(fx.prefix);
    await resetAttendanceAndLeave(fx.askerId);
  });

  test("the Owner: who booked it reads you; the Owner's own Today has the card too", async ({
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
    await removeTasksTitled(fx.prefix);
    await resetAttendanceAndLeave(fx.askerId);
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
  }) => {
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
  });
});
