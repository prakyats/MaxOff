import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  hydrated,
  removeTasksTitled,
  rpcAs,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";
import { bookingTime } from "../src/core/lib/booking-words";
import {
  addISTDays,
  formatIST,
  istDayStart,
  istInstant,
  systemClock,
  todayIST,
} from "../src/core/time";

/**
 * People for Admins (v6.5, the approved sample S3, 20 Dec 2026): the Admin's People says each
 * person's day in words ("Today": a booking with its type's colour and who booked it, free, away,
 * "Leave requested") and their next booking after today, however far ahead ("Next booked"). On a
 * phone both sit under the role line, wrapped, and the ⋯ sheet adds them. Freelancers are never part
 * of availability ("—" in the table, left out on a phone; owner, 20 Dec 2026). The Owner's People is
 * unchanged.
 *
 * Proof against the clock: today's booking spans the moment the test runs (from half an hour before
 * to an hour after, inside today), so it is the line's "now" booking at any hour; the next one is
 * three days ahead, 11 am to 1 pm, its deadline that evening (never already past). The person is
 * each project's own `Test Avatar (<project>)`, whom no other spec books; the freelancer is the
 * project's `Test Task Freelancer`. The pure rules (leave and its day back, half day, the Owner never
 * "Free") are unit-tested in `people-days.test.ts`.
 */

const SHOOT = "Shoot / Site Visit";

const prefixOf = (info: TestInfo) => `People v65 ${info.project.name} `;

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

async function memberId(name: string): Promise<string> {
  const [row] = await serviceSelect<{ id: string }>(
    `members?full_name=eq.${encodeURIComponent(name)}&select=id`,
  );
  if (!row) throw new Error(`no seeded ${name}`);
  return row.id;
}

async function fixture(info: TestInfo) {
  const prefix = prefixOf(info);
  await removeTasksTitled(prefix);
  const project = info.project.name;
  const person = `Test Avatar (${project})`;
  const freelancer = `Test Task Freelancer (${project})`;
  const personId = await memberId(person);
  const today = todayIST();
  const later = addISTDays(today, 3);
  const { from, to } = aroundNow(today);
  const type = await taskTypeId(SHOOT);
  const book = (title: string, day: string, start: string, end: string, deadline: string) =>
    rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title,
      description: null,
      task_type_id: type,
      client_id: null,
      priority: "medium",
      due_at: deadline,
      assignee_ids: [personId],
      primary_owner_id: personId,
      approving_admin_id: null,
      stages: [],
      event_date: day,
      event_start_at: start,
      event_end_at: end,
      location: null,
    });
  const nowStart = istInstant(today, from as "10:00");
  const nowEnd = istInstant(today, to as "11:00");
  const nextStart = istInstant(later, "11:00");
  const nextEnd = istInstant(later, "13:00");
  await book(`${prefix}today`, today, nowStart, nowEnd, istInstant(addISTDays(today, 1), "18:00"));
  await book(`${prefix}later`, later, nextStart, nextEnd, istInstant(later, "18:00"));
  return {
    prefix,
    person,
    freelancer,
    today: `${SHOOT} ${bookingTime({ startAt: nowStart, endAt: nowEnd })} · booked by Owner`,
    next: `${formatIST(istDayStart(later), "EEE d")} · ${SHOOT} ${bookingTime({ startAt: nextStart, endAt: nextEnd })} · booked by Owner`,
  };
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

/** The phone shows ten cards, then "Show more" (a view control): tap it until `card` is there. */
async function revealCard(page: Page, card: Locator): Promise<void> {
  // A tap before hydration does nothing: wait for the shell first.
  await hydrated(page);
  // The cards stream in after the shell: `isVisible` does not wait, so wait for them first, or the
  // loop below would find no "Show 10 more" yet and stop.
  await expect(
    page.locator('[data-slot="data-cards"] [data-slot="data-card"]').first(),
  ).toBeVisible();
  const more = page.locator('[data-slot="data-cards-more"]');
  for (let tries = 0; tries < 20 && !(await card.isVisible()); tries += 1) {
    if (!(await more.isVisible())) break;
    const before = await page.locator('[data-slot="data-card"]').count();
    await more.click();
    await expect
      .poll(() => page.locator('[data-slot="data-card"]').count())
      .toBeGreaterThan(before);
  }
}

test.describe("People for Admins (v6.5 S3)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("laptop: Today says the day in words and Next booked the next booking; a freelancer has —", async ({
    page,
  }, info) => {
    test.skip(isPhone(page), "the table is the laptop path");
    const fx = await fixture(info);
    await page.goto("/people");
    const table = page.locator('[data-slot="data-table"]');
    await expect(table.getByRole("columnheader", { name: "Today", exact: true })).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Next booked", exact: true }),
    ).toBeVisible();

    const row = table.getByRole("row", { name: new RegExp(escape(fx.person)) });
    const today = row.locator('[data-slot="people-today"]');
    await expect(today).toHaveAttribute("data-kind", "booked");
    await expect(today).toHaveText(fx.today);
    await expect(row.locator('[data-slot="people-next"]')).toHaveText(fx.next);

    const freelancer = table.getByRole("row", { name: new RegExp(escape(fx.freelancer)) });
    await expect(freelancer.locator('[data-slot="people-today-cell"]')).toHaveText("—");
    await expect(freelancer.locator('[data-slot="people-next-cell"]')).toHaveText("—");
    await removeTasksTitled(fx.prefix);
  });

  test("phone: the lines under the role, no status dot for an active person, the ⋯ sheet adds them", async ({
    page,
  }, info) => {
    test.skip(!isPhone(page), "the cards are the phone path");
    const fx = await fixture(info);
    await page.goto("/people");
    const cards = page.locator('[data-slot="data-cards"]');
    const card = cards.locator('[data-slot="data-card"]').filter({ hasText: fx.person });
    await revealCard(page, card);
    await expect(card.locator('[data-slot="people-today"]')).toHaveText(fx.today);
    await expect(card.locator('[data-slot="people-next"]')).toHaveText(`Next: ${fx.next}`);
    // The day lines replace the trailing status dot of an active person.
    await expect(card.locator('[data-slot="status-dot"]')).toHaveCount(0);
    // Wrapped, never cut: the line is not clipped to one row of text.
    const clipped = await card
      .locator('[data-slot="people-next"]')
      .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped, "the Next line wraps").toBe(false);

    const freelancer = cards.locator('[data-slot="data-card"]').filter({ hasText: fx.freelancer });
    await revealCard(page, freelancer);
    await expect(freelancer).toBeVisible();
    await expect(freelancer.locator('[data-slot="people-today"]')).toHaveCount(0);
    await expect(freelancer.locator('[data-slot="people-next"]')).toHaveCount(0);

    await page.getByRole("button", { name: `More for ${fx.person}` }).click();
    const sheet = page.locator('[data-slot="detail-sheet"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-slot="people-sheet-today"]')).toContainText("Today");
    await expect(sheet.locator('[data-slot="people-sheet-today"]')).toContainText(fx.today);
    await expect(sheet.locator('[data-slot="people-sheet-next"]')).toContainText(fx.next);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/people$/);
    await removeTasksTitled(fx.prefix);
  });
});

test.describe("People for the Owner (unchanged)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("no Today or Next booked, at any width", async ({ page }) => {
    await page.goto("/people");
    if (isPhone(page)) {
      await expect(page.locator('[data-slot="data-card"]').first()).toBeVisible();
    } else {
      await expect(page.getByRole("columnheader", { name: "Email" })).toBeVisible();
    }
    await expect(page.getByRole("columnheader", { name: "Today", exact: true })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Next booked", exact: true })).toHaveCount(
      0,
    );
    await expect(page.locator('[data-slot="people-today"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="people-next"]')).toHaveCount(0);
  });
});

/** A name as a literal in a pattern (the project's name has parentheses). */
function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
