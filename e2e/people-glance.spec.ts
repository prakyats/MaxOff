import type { Page, TestInfo } from "@playwright/test";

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
    // When and who booked it; the kind is its dot's colour, a tooltip and a screen reader's word (owner
    // 23 Dec 2026), so it leads the text here and is not drawn.
    today: `${SHOOT} ${bookingTime({ startAt: nowStart, endAt: nowEnd })} · booked by Owner`,
    next: `${SHOOT} ${formatIST(istDayStart(later), "EEE d")} · ${bookingTime({ startAt: nextStart, endAt: nextEnd })} · booked by Owner`,
  };
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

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
    await expect(today.locator(".sr-only")).toHaveText(SHOOT);
    await expect(today.locator("[title]")).toHaveAttribute("title", SHOOT);
    await expect(row.locator('[data-slot="people-next"]')).toHaveText(fx.next);
    // An active person has no status, and there is no such column (owner 23 Dec 2026).
    await expect(table.getByRole("columnheader", { name: "Status", exact: true })).toHaveCount(0);
    await expect(row.locator('[data-slot="status-badge-label"]')).toHaveCount(0);

    const freelancer = table.getByRole("row", { name: new RegExp(escape(fx.freelancer)) });
    await expect(freelancer.locator('[data-slot="people-today-cell"]')).toHaveText("—");
    await expect(freelancer.locator('[data-slot="people-next-cell"]')).toHaveText("—");
    await removeTasksTitled(fx.prefix);
  });

  test("phone: the lines under the role, no status dot for an active person, the card only opens the person", async ({
    page,
  }, info) => {
    test.skip(!isPhone(page), "the cards are the phone path");
    const fx = await fixture(info);
    await page.goto("/people");
    const cards = page.locator('[data-slot="data-cards"]');
    const card = cards.locator('[data-slot="data-card"]').filter({ hasText: fx.person });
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
    await expect(freelancer).toBeVisible();
    await expect(freelancer.locator('[data-slot="people-today"]')).toHaveCount(0);
    await expect(freelancer.locator('[data-slot="people-next"]')).toHaveCount(0);

    // Nothing to do behind a ⋯ for an Admin, so there is none, and nobody is behind "Show more".
    await expect(page.locator('[data-slot="data-card-more"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="data-cards-more"]')).toHaveCount(0);
    await card.locator('[data-slot="data-card-link"]').click();
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    await removeTasksTitled(fx.prefix);
  });
});

// Sent in pieces, the outline was left out of every third cold open: React puts a list that is ready in the
// place of an outline that is still coming. One piece is always sent first.
for (const role of ["owner", "admin"] as const) {
  test(`the ${role}'s People sends its outline in one piece, before the list`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: storageStateFor(role) });
    try {
      for (let open = 0; open < 3; open += 1) {
        const html = await (await context.request.get("/people")).text();
        const outline = html.indexOf('aria-label="Loading People"');
        expect(outline, "the outline is in the page").toBeGreaterThan(-1);
        // It stands in the first piece itself since 24 Dec 2026 (no other loading screen around it): whole,
        // before whatever follows in a hidden box of its own.
        const later = html.indexOf('<div hidden id="S:');
        expect(later, "the list comes in a later piece").toBeGreaterThan(outline);
        const rows = html.slice(outline, later).split("loading-row").length - 1;
        expect(rows, "eight cards and eight table rows, none of them later").toBe(16);
      }
    } finally {
      await context.close();
    }
  });
}

test.describe("People for the Owner", () => {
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

  test("laptop: Name · Status · Joined order the list; joined says the day; Name is its own order", async ({
    page,
  }) => {
    test.skip(isPhone(page), "the table is the laptop path");
    // The words are buttons of their own: inside the table's sort button React redrew the whole list, and
    // a tap in that moment was lost.
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/people");
    await hydrated(page);
    const table = page.locator('[data-slot="data-table"]');
    const words = table.locator('[data-slot="people-order"]');
    await expect(words).toHaveText("Name·Status·Joined");
    const names = () => table.locator("tbody tr td:first-child .font-semibold").allTextContents();
    const own = await names();
    const word = (label: string) => words.getByRole("button", { name: `Order by ${label}` });
    await expect(word("name")).toHaveAttribute("aria-pressed", "true");

    // Joined: the newest first, each row with its day; a second tap turns it round.
    await word("joined").click();
    await expect(word("joined")).toHaveAttribute("aria-pressed", "true");
    const lines = table.locator("tbody tr td:first-child p.text-xs");
    await expect(lines.first()).toHaveText(/(joined|invited|added) \d{1,2} \w{3} \d{4}$/);
    const days = async () =>
      (await lines.allTextContents()).map((line) =>
        Date.parse(`${/\d{1,2} \w{3} \d{4}$/.exec(line)?.[0]} UTC`),
      );
    const newest = await days();
    expect(newest).toHaveLength(own.length);
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    await word("joined").click();
    await expect.poll(days).toEqual([...newest].sort((a, b) => a - b));

    // Status, then back to the list's own order, whose rows say no day.
    await word("status").click();
    await expect(word("status")).toHaveAttribute("aria-pressed", "true");
    await word("name").click();
    await expect.poll(names).toEqual(own);
    await expect(lines.filter({ hasText: /joined \d/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

/** A name as a literal in a pattern (the project's name has parentheses). */
function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
