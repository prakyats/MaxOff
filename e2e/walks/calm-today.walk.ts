import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { formatIST, istDayStart } from "../../src/core/time";
import { expectNoHorizontalScroll, hydrated, scrollByHand, scrollPlace } from "../helpers";
import { asMember } from "./as-member";
import { SHOOT } from "./calm-today-items";
import { HOME, justLooking } from "./role";

/**
 * The calm Today (owner 22 Dec 2026), walked as a person does on its branch preview
 * (docs/handoff/calm-today-owner-walk-script.md), as the walk's role (`WALK_ROLE`), at the laptop
 * width and at 375 px, with real taps on the phone. Staging's data is whatever it is, so the walk
 * opens **every kind of row that is there**, checks its words and what opens, and goes Back to the same
 * place; it changes nothing and says how many of each kind it opened (kinds and counts only: CI's logs
 * are public). A kind with no row that day is covered by `today-calm.spec.ts`, which makes its own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");

const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

/** Says what was walked, in the report and the log. */
function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

/** Opens `target` with a tap where it is, checks what opened, then Back to the same place on `home`. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  opened: () => Promise<void>,
): Promise<void> {
  const home = page.url();
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await opened();
  await page.goBack();
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  await expect(page).toHaveURL(home);
  await hydrated(page);
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place",
    })
    .toBeLessThanOrEqual(2);
}

const sheet = (page: Page) => page.locator('[data-slot="review-sheet"]:visible').first();
const words = (locator: Locator) =>
  locator.evaluate((el) => (el.textContent ?? "").replace(/\u00a0/g, " ").trim());

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

test("the first screen: calm rows, each opening what it left out, and Back to the same place", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/");
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
  await justLooking(page);
  const main = page.locator("main");
  await expectNoHorizontalScroll(page);

  if (ROLE === "owner") {
    // Needs you: a name and one fact, one outlined button (none where the panel decides); the panel
    // says the rest.
    const rows = main.locator('[data-slot="today-approval-rows"] > li');
    const kinds = new Map<string, number>();
    for (let at = 0; at < (await rows.count()); at += 1) {
      const row = rows.nth(at);
      const kind = (await row.getAttribute("data-group")) ?? (await row.getAttribute("data-slot"))!;
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      if ((kinds.get(kind) ?? 0) > 1) continue;
      const opener = row.locator(
        '[data-slot="approval-row-open"], [data-slot="routine-days-open"], a',
      );
      await expect(row.getByRole("button", { name: /^(Approve|Approve all…)$/ })).toHaveCount(
        /^(today-|approval-person|extra-work|expenses)/.test(kind) ? 0 : 1,
      );
      await openAndBack(page, info, opener.first(), async () => {
        if (kind === "routine-days-row") {
          await expect(page.getByRole("dialog")).toContainText("started on time");
        } else if (/^(attendance|leave|extra-work|expenses|tasks)$/.test(kind)) {
          await expect(sheet(page)).toBeVisible();
        } else {
          await expect(page).not.toHaveURL(/\/today$/);
          await hydrated(page);
        }
      });
    }
    for (const [kind, count] of kinds) walked(info, `Needs you, ${kind}`, count);

    // Attention: a name and what is wrong with it.
    const risks = main.locator('[data-slot="today-attention"]:visible li:visible');
    const seen = new Set<string>();
    for (let at = 0; at < (await risks.count()); at += 1) {
      const row = risks.nth(at);
      const kind = (await row.getAttribute("data-kind")) ?? (await row.getAttribute("data-slot"))!;
      if (seen.has(kind) || (await row.locator("a").count()) === 0) continue;
      seen.add(kind);
      await openAndBack(page, info, row.locator("a").first(), async () => {
        await expect(page).not.toHaveURL(/\/today$/);
        await hydrated(page);
      });
    }
    walked(info, `Attention (${[...seen].join(", ") || "nothing wrong"})`, await risks.count());

    // Attendance: one line; everyone by name is one tap in.
    const attendance = main.locator('[data-slot="today-attendance-row"] a');
    expect(await words(attendance)).toMatch(/^Attendance(Day off|\d+ in)/);
    await openAndBack(page, info, attendance, async () => {
      await expect(page).toHaveURL(/\/today\/people$/);
      await expect(page.locator('[data-slot^="people-board"]').first()).toBeVisible();
    });

    // The month's revenue: masked until Show, masked again after Hide and on every open.
    const revenue = main.locator('[data-slot="today-revenue"]');
    const masked = /₹ ••• of ₹ •••/;
    await expect(revenue).toContainText(masked);
    await scrollByHand(page, revenue);
    await press(info, revenue.locator('[data-slot="today-revenue-toggle"]'));
    await expect(revenue.locator('[data-slot="today-revenue-figures"]')).toHaveText(
      /^₹\d.* of ₹\d/,
    );
    await press(info, revenue.locator('[data-slot="today-revenue-toggle"]'));
    await expect(revenue).toContainText(masked);
  }

  if (ROLE === "admin") {
    // The strip is the Admin's own day; it is read here, never started.
    await expect(main.locator('[data-slot="attendance-strip"]')).toBeVisible();
    for (const [slot, name] of [
      ["today-needs-you", "Needs you"],
      ["today-my-tasks", "My tasks"],
      ["today-my-clients", "My clients"],
      ["today-issues", "Issues"],
    ] as const) {
      const links = main.locator(`[data-slot="${slot}"]:visible li a`);
      const count = await links.count();
      if (count > 0) {
        await openAndBack(page, info, links.first(), async () => {
          await expect(page).not.toHaveURL(/\/today$/);
          await hydrated(page);
        });
      }
      walked(info, name, count);
    }
    // Client work: the client and when; the project and the stages are in the panel.
    const items = main.locator('[data-slot="today-client-item"]:visible');
    const count = await items.count();
    if (count > 0) {
      await expect(main.locator('[data-slot="today-client-work-rows"]')).toHaveAttribute(
        "data-ready",
        "",
      );
      await openAndBack(page, info, items.first().getByRole("button").first(), async () => {
        await expect(sheet(page).locator("dl > div").first()).toContainText("Project");
      });
    }
    walked(info, "Client work", count);
    await expect(main).not.toContainText(/₹|Revenue/);
  }

  if (ROLE === "staff") {
    const rows = main.locator('[data-slot^="my-day-group-"] [data-slot="task-row"]:visible');
    const count = await rows.count();
    if (count > 0) {
      await openAndBack(page, info, rows.first().getByRole("link").first(), async () => {
        await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
        await hydrated(page);
      });
    }
    walked(info, "My Day's tasks", count);
    walked(info, "with who is on it", await rows.filter({ hasText: "With " }).count());
    const held = main.locator('[data-slot="my-day-on-hold"]');
    if ((await held.count()) > 0) {
      await openAndBack(page, info, held, async () => {
        await expect(page).toHaveURL(/state=on_hold/);
      });
    }
    await expect(page.locator('[data-slot^="team-today"]')).toHaveCount(0);
    await expect(main).not.toContainText("₹");
  }

  if (ROLE !== "staff") {
    const team = main.locator('[data-slot^="team-today"]:visible').first();
    const lines = team.locator('[data-slot="team-today-line"]:visible');
    walked(info, "Team today's lines", await lines.count());
    await openAndBack(page, info, team.locator('[data-slot="team-today-calendar"]'), async () => {
      await expect(page).toHaveURL(/\/calendar\?view=day&date=\d{4}-\d{2}-\d{2}/);
      await hydrated(page);
    });
  }

  // This week: when, and the name.
  const week = main.locator(
    `[data-slot="${ROLE === "staff" ? "my-day-events" : "today-events"}"]:visible`,
  );
  const events = week.locator('[data-slot="week-row"] a');
  const eventCount = (await week.count()) > 0 ? await events.count() : 0;
  if (eventCount > 0) {
    await openAndBack(page, info, events.first(), async () => {
      await expect(page).toHaveURL(/\/(tasks\/|calendar)/);
      await hydrated(page);
    });
  }
  walked(info, "This week's lines", eventCount);
  expect(errors, "no script on the way threw").toEqual([]);
});

test("the walk's own shoot and leave are where the walk script says", async ({ page }, info) => {
  await open(page, "/");
  await justLooking(page);
  const api = await asMember(page);
  const [shoot] = await api<{ id: string; client_id: string | null }[]>(
    `tasks?title=eq.${encodeURIComponent(SHOOT)}&state=not.in.(completed,cancelled)&select=id,client_id&limit=1`,
  );
  test.skip(!shoot, "not made yet: run calm-today-items as admin, then as staff");
  const main = page.locator("main");
  const inWeek = main
    .locator('[data-slot="today-events"]:visible [data-slot="week-row"]')
    .filter({ hasText: SHOOT });
  const booked = main
    .locator('[data-slot="team-today-line"][data-kind="booked"]:visible')
    .filter({ hasText: /4\s–\s6\spm\s·\sbooked\sby/ });

  if (ROLE === "staff") {
    // Everything to turn up and deliver: when, where, for whom, who else, what to hand in.
    const row = main.locator('[data-slot="task-row"]:visible').filter({ hasText: SHOOT });
    await expect(row).toHaveCount(1);
    const said = await words(row);
    expect(said).toMatch(/Today · 4 – 6 pm · Temple Road, second floor · \S/);
    expect(said).toMatch(/With \S.* · Ten product photos on the terrace/);
    await expect(
      main.locator('[data-slot="my-day-events"] [data-slot="week-row"]').filter({ hasText: SHOOT }),
      "the week does not say it again",
    ).toHaveCount(0);
    return;
  }
  await expect(inWeek).toHaveCount(1);
  await expect(inWeek).toContainText("4 pm");
  await expect(booked.first()).toBeVisible();
  if (ROLE === "admin") {
    const mine = main
      .locator('[data-slot="today-my-tasks"]:visible [data-slot="task-row"]')
      .filter({ hasText: SHOOT });
    await expect(mine).toHaveCount(1);
    expect(await words(mine)).toMatch(/Today · 4 – 6 pm/);
    await expect(mine).toContainText("Note it");
    return;
  }
  const [leave] = await api<{ start_date: string; end_date: string }[]>(
    `leave_requests?reason=like.${encodeURIComponent("WALK calm*")}&state=eq.submitted&select=start_date,end_date&limit=1`,
  );
  expect(leave, "the leave waits: run calm-today-items as staff").toBeDefined();
  const day = (date: string) => formatIST(istDayStart(date), "EEE d");
  const asked = main
    .locator('[data-slot="today-approval-rows"] > li:visible')
    .filter({ hasText: new RegExp(day(leave!.start_date).replace(" ", "\\s")) });
  await expect(asked).toHaveCount(1);
  expect(await words(asked)).toMatch(/Leave ?· ?/);
  await openAndBack(
    page,
    info,
    asked.locator('[data-slot="approval-row-open"]').first(),
    async () => {
      await expect(sheet(page)).toContainText("WALK calm: my cousin's wedding");
    },
  );
});

test("the pages Today opens go back to Today by their own back control", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "By Admin, Revenue and the people's list are the Owner's");
  for (const target of [
    '[data-slot="today-attendance-row"] a',
    '[data-slot="today-revenue-open"]',
    '[data-slot="today-behind-row"] a',
  ]) {
    await open(page, "/today");
    const link = page.locator(`main ${target}`).first();
    if ((await link.count()) === 0) continue;
    await scrollByHand(page, link);
    await press(info, link);
    await expect(page).not.toHaveURL(/\/today$/);
    await hydrated(page);
    const back = page.locator('[data-slot="page-back"]:visible');
    if (phone(info)) await expect(back).toHaveAttribute("aria-label", "Back to Today");
    else await expect(back).toHaveText("Today");
    await press(info, back);
    await expect(page).toHaveURL(/\/today$/);
  }
});

test("the guide says what the screen shows", async ({ page }) => {
  await open(page, "/me/guide");
  await justLooking(page);
  const topic = ROLE === "staff" ? "Read My Day" : "Read your Today screen";
  await page.getByText(topic, { exact: true }).first().click();
  const main = page.locator("main");
  await expect(main).toContainText(
    ROLE === "owner"
      ? "Every line is a name and the one fact that decides it"
      : ROLE === "admin"
        ? "Each line is what it is, when, and who has it"
        : "Each task says what you need to turn up and deliver",
  );
});
