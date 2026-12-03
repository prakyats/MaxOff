import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  expectBackStack,
  inviteFixturePerson,
  removeFixturePerson,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { addISTDays, systemClock, todayIST } from "../src/core/time";

/**
 * v3.4 "Reports at a glance", part 1 (owner 1–2 Dec 2026): the Owner's Reports opens on the brief
 * (this month's deliverables as a ring, four counts and the adding-up bar, the month clock, the
 * days left, and how many are stuck over 3 days, one tap to Where work is stuck); the report rows
 * carry their key number and mini bar; Revenue is the masked Today line (no figure until a tap).
 * The client page's Deliverables summary is the same ring and bar. Nothing is wider than the
 * screen at 375, 430 and 1280, at 130 % and 200 % text. An Admin's Reports has none of it. Runs on
 * desktop, mobile and mobile-lg with a client named per project.
 */

const brief = (page: Page) => page.locator('[data-slot="reports-brief"]');

/** An Active client of the seeded Admin's whose one deliverable has waited 6 days at Shoot. */
async function glanceClient(name: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
    client_id: client.id,
  });
  const project = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: client.id,
    name: `${name} project`,
    recurrence: "monthly",
    stages: ["Script", "Shoot"],
    items: ["Glance reel", "Glance post"],
  });
  const [item] = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${project}&title=eq.Glance%20reel&select=id`,
  );
  await serviceUpdate(`project_item_stage_list?item_id=eq.${item?.id}&name=eq.Script`, {
    done_at: new Date(systemClock().getTime() - 6 * 86_400_000).toISOString(),
    done_by: await memberIdOf(USERS.admin.email),
  });
  return client.id;
}

async function widthsAddUp(page: Page, bar: string): Promise<number> {
  const widths = await page
    .locator(`${bar} [data-part]`)
    .evaluateAll((spans) =>
      spans.map((span) => Number.parseFloat((span as HTMLElement).style.width)),
    );
  return widths.reduce((sum, width) => sum + width, 0);
}

async function noScrollAtLargeText(page: Page): Promise<void> {
  for (const scale of [130, 200]) {
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = `${percent}%`;
    }, scale);
    await expectNoHorizontalScroll(page);
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
}

/**
 * Owner 2 Dec 2026: every ring's label sits inside the ring's inner circle, at least 8 px from the
 * stroke, at 100, 130 and 200 % text: its box's corners within the inner radius, and each edge
 * 8 px inside it along both axes.
 */
async function ringLabelsClear(page: Page, ring = "done-ring"): Promise<void> {
  // The rings stream in with their section: measure once one is on screen.
  await expect(page.locator(`[data-slot="${ring}"]:visible`).first()).toBeVisible();
  for (const scale of [100, 130, 200]) {
    await page.evaluate((percent) => {
      document.documentElement.style.fontSize = `${percent}%`;
    }, scale);
    const rings = await page.locator(`[data-slot="${ring}"]:visible`).evaluateAll(
      (all, slot) =>
        all.map((el) => {
          const box = el.getBoundingClientRect();
          const circle = el.querySelector("circle");
          const r = Number(circle?.getAttribute("r") ?? 0);
          const stroke = Number(circle?.getAttribute("stroke-width") ?? 0);
          const inner = ((r - stroke / 2) / 100) * box.width;
          const label = el.querySelector(`[data-slot="${slot}-label"]`)!.getBoundingClientRect();
          const cx = box.left + box.width / 2;
          const cy = box.top + box.height / 2;
          const corners = [
            [label.left, label.top],
            [label.right, label.top],
            [label.left, label.bottom],
            [label.right, label.bottom],
          ].map(([x, y]) => Math.hypot(x! - cx, y! - cy));
          return {
            inner,
            corner: Math.max(...corners),
            halfWidth: label.width / 2,
            halfHeight: label.height / 2,
          };
        }),
      ring,
    );
    expect(rings.length, "a ring on screen").toBeGreaterThan(0);
    for (const ring of rings) {
      expect(ring.corner, `the label inside the ring at ${scale} %`).toBeLessThanOrEqual(
        ring.inner,
      );
      expect(ring.halfWidth, `8 px clear sideways at ${scale} %`).toBeLessThanOrEqual(
        ring.inner - 8,
      );
      expect(ring.halfHeight, `8 px clear above and below at ${scale} %`).toBeLessThanOrEqual(
        ring.inner - 8,
      );
    }
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
}

test.describe("Reports at a glance", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the brief first, the rows with their key numbers, Revenue masked; nothing too wide", async ({
    page,
  }, info) => {
    const name = `Glance client ${info.project.name}`;
    await glanceClient(name);
    try {
      await page.goto("/reports");
      await hydrated(page);
      await expectSettled(page);
      const card = brief(page);
      await expect(card.getByRole("heading", { name: /so far$/ })).toBeVisible();
      await expect(card.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        /^\d+ of \d+ done \(\d+%\)$/,
      );
      for (const part of ["overdue", "noDate", "onTrack", "held"]) {
        await expect(
          card.locator(`[data-slot="admin-card-count"][data-part="${part}"] strong`),
        ).toHaveText(/^\d+$/);
      }
      expect(
        await widthsAddUp(page, '[data-slot="reports-brief"] [data-slot="parts-bar"]'),
      ).toBeCloseTo(100);
      await expect(card.locator('[data-slot="month-clock"]')).toContainText(/\d+ not done/);
      await expect(card.locator('[data-slot="days-left"]')).toHaveText(
        /^(\d+ days left, including today|Last day of the month)$/,
      );
      // At least this spec's own deliverable waits over 3 days.
      await expect(card.locator('[data-slot="brief-stuck"]')).toHaveText(
        /^\d+\+? stuck over 3 days$/,
      );
      // Counts only: the brief holds no money.
      await expect(card).not.toContainText("₹");

      // The brief comes before the list.
      const order = await page.evaluate(() => {
        const first = document.querySelector('[data-slot="reports-brief"]');
        const list = document.querySelector('[data-slot="reports-list"]');
        return first && list
          ? first.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
          : 0;
      });
      expect(order).toBeTruthy();
      // The On hold line is folded into the brief's counts (owner 2 Dec 2026).
      await expect(page.locator('[data-slot="report-on-hold"]')).toHaveCount(0);

      const list = page.locator('[data-slot="reports-list"]');
      const key = (label: RegExp) =>
        list
          .locator('[data-slot="report-link"]', { hasText: label })
          .locator('[data-slot="report-key"]');
      await expect(key(/^Client work/)).toContainText(/^\d+ of \d+ done$|^Nothing planned$/);
      await expect(key(/^Where work is stuck/)).toHaveText(/^\d+\+? waiting$/);
      await expect(key(/^Month/)).toHaveText(/days worked$|^No working days yet$/);
      // People and End of day carry no number in part 1.
      await expect(key(/^People/)).toHaveCount(0);
      await expect(key(/^End of day/)).toHaveCount(0);
      // Revenue: the masked line; nothing of the money until a tap.
      await expect(list.locator('[data-slot="today-revenue-masked"]')).toContainText("₹ •••");
      await expect(list).not.toContainText(/₹\s?\d/);

      for (const row of await list.locator('[data-slot="report-link"]').all()) {
        expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      expect(
        (await card.locator('[data-slot="brief-stuck"]').boundingBox())?.height ?? 0,
      ).toBeGreaterThanOrEqual(44);
      await noScrollAtLargeText(page);
      await ringLabelsClear(page);

      await card.locator('[data-slot="brief-stuck"]').click();
      await expect(page).toHaveURL(/\/reports\/stages$/);
    } finally {
      await removeClientFixture(name);
    }
  });

  test("Revenue's Show reveals the month's figures in place; no history", async ({ page }) => {
    await page.goto("/reports");
    await hydrated(page);
    const entries = await page.evaluate(() => history.length);
    const list = page.locator('[data-slot="reports-list"]');
    await list.locator('[data-slot="today-revenue-toggle"]').click();
    await expect(list.locator('[data-slot="today-revenue-figures"]')).toHaveText(/₹.+ of ₹/);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("the client page's summary: the ring, its counts and the bar; nothing too wide", async ({
    page,
  }, info) => {
    const name = `Glance page client ${info.project.name}`;
    const clientId = await glanceClient(name);
    try {
      await page.goto(`/clients/${clientId}`);
      await hydrated(page);
      await expectSettled(page);
      const section = page.locator('[data-slot="client-deliverables"]');
      await expect(section.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        /^0 of 2 done \(0%\)$/,
      );
      expect(
        await widthsAddUp(page, '[data-slot="client-deliverables"] [data-slot="summary-bar"]'),
      ).toBeCloseTo(100);
      await ringLabelsClear(page);
      if (info.project.name === "desktop") {
        // At 1280 the client's tab bar is wider than the screen at 200 % text (on main before
        // v3.4, IDEAS 2026-12-02): here only the summary itself is held to the screen.
        for (const scale of [130, 200]) {
          await page.evaluate((percent) => {
            document.documentElement.style.fontSize = `${percent}%`;
          }, scale);
          const box = await section.evaluate((element) => ({
            right: element.getBoundingClientRect().right,
            viewport: document.documentElement.clientWidth,
          }));
          expect(box.right, `the summary fits at ${scale} %`).toBeLessThanOrEqual(box.viewport);
          await expect(section.locator('[data-slot="summary-glance"]')).toBeVisible();
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
      } else {
        await noScrollAtLargeText(page);
      }
    } finally {
      await removeClientFixture(name);
    }
  });

  test("installed: the stuck line opens Where work is stuck; one back returns to Reports", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "the installed app is a phone");
    const name = `Glance back client ${info.project.name}`;
    await glanceClient(name);
    try {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/reports");
      await hydrated(page);
      await brief(page).locator('[data-slot="brief-stuck"]').click();
      await expect(page).toHaveURL(/\/reports\/stages$/);
      await expectBackStack(page, [{ url: /\/reports$/ }]);
    } finally {
      await removeClientFixture(name);
    }
  });

  test("an Admin's Reports has no brief and no Revenue line", async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor("admin") });
    const page = await context.newPage();
    try {
      await page.goto("/reports");
      await hydrated(page);
      await expect(page.locator('[data-slot="report-period"]:visible')).toBeVisible();
      await expect(brief(page)).toHaveCount(0);
      await expect(page.locator('[data-slot="today-revenue"]')).toHaveCount(0);
      expect(await page.content()).not.toContain("reports-brief");
    } finally {
      await context.close();
    }
  });
});

/**
 * v3.4 addition (owner 2 Dec 2026): each By Admin card ends its month line with the next action
 * (the oldest overdue deliverable; else what is due this week and the next one; else, every open
 * one undated, "Add dates to track deadlines"), and its Overdue count shows the ones from earlier.
 * One Admin of this spec's own per case, so the card holds only its client.
 */
test.describe("By Admin: the card's next action", () => {
  test.use({ storageState: storageStateFor("owner") });

  async function caseAdmin(
    info: { project: { name: string } },
    key: string,
    dates: (string | null)[],
  ): Promise<{ name: string; client: string; cleanup: () => Promise<void> }> {
    const email = `glance-${key}-${info.project.name}@maxoff.local`;
    const name = `Glance ${key} Admin ${info.project.name}`;
    const clientName = `Glance ${key} client ${info.project.name}`;
    await removeClientFixture(clientName);
    const invited = await inviteFixturePerson(email, name, "admin");
    await acceptFixtureInvite(invited.id, email, "glance-local-password");
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name: clientName,
      admin_id: invited.id,
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
      client_id: client.id,
    });
    const project = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "project_create", {
      client_id: client.id,
      name: `${clientName} project`,
      recurrence: "monthly",
      stages: [],
      items: dates.map((_, index) => `Glance item ${index + 1}`),
    });
    for (const [index, date] of dates.entries()) {
      await serviceUpdate(
        `project_items?project_id=eq.${project}&title=eq.${encodeURIComponent(`Glance item ${index + 1}`)}`,
        { planned_date: date },
      );
    }
    return {
      name,
      client: clientName,
      cleanup: async () => {
        await removeClientFixture(clientName);
        await removeFixturePerson(email);
      },
    };
  }

  const cardOf = (page: Page, name: string) =>
    page.locator(`[data-slot="admin-work-card"][aria-label="${name}'s clients"]`);
  const byAdmin = "/reports/client-work?period=month&view=admin";

  test("overdue: the oldest one by name, red, with the ones from earlier; one tap opens it", async ({
    page,
  }, info) => {
    const today = todayIST();
    const fixture = await caseAdmin(info, "late", [addISTDays(today, -40), today]);
    try {
      await page.goto(byAdmin);
      await hydrated(page);
      const card = cardOf(page, fixture.name);
      await expect(card).toHaveAttribute("data-status", "behind");
      const action = card.locator('[data-slot="next-action"]');
      await expect(action).toHaveText(`Oldest overdue: Glance item 1 (${fixture.client}), 40 days`);
      await expect(action).toHaveClass(/text-danger/);
      // 40 days ago is always before this month: the Behind chip is explained on the card.
      await expect(card.locator('[data-slot="overdue-earlier"]')).toHaveText("· 1 from earlier");
      // Measured once laid out (a live refresh can replace the card's nodes as it settles).
      await expect
        .poll(async () => (await action.boundingBox())?.height ?? 0, { message: "44 px to tap" })
        .toBeGreaterThanOrEqual(44);
      await action.click();
      await expect(page).toHaveURL(
        /\/clients\/[0-9a-f-]{36}\/projects\/[0-9a-f-]{36}\?(cycle=[0-9a-f-]{36}&)?item=[0-9a-f-]{36}$/,
      );
      await page.goBack();
      await expect(page).toHaveURL(/view=admin$/);
    } finally {
      await fixture.cleanup();
    }
  });

  test("the Reports brief: the overdue from earlier months follow Overdue, in red", async ({
    page,
  }, info) => {
    const today = todayIST();
    // 40 days ago is always before this month: one deliverable overdue from earlier.
    const fixture = await caseAdmin(info, "earlier", [addISTDays(today, -40)]);
    try {
      await page.goto("/reports");
      await hydrated(page);
      const earlier = brief(page).locator('[data-slot="overdue-earlier"]');
      await expect(earlier).toHaveText(/^· \d+ from earlier$/);
      await expect(earlier).toHaveClass(/text-danger/);
      // The same count as Client work's "from earlier": every client's, this one's included.
      expect(Number((await earlier.textContent())?.match(/\d+/)?.[0] ?? 0)).toBeGreaterThanOrEqual(
        1,
      );
      // The words wrap inside the counts, never past the ring: the band (and so the skeleton's
      // boxes under it) keeps its height.
      const ring = await brief(page).locator('[data-slot="done-ring"]').boundingBox();
      const counts = await brief(page).locator('[data-slot="admin-card-counts"]').boundingBox();
      expect(counts?.height ?? 999).toBeLessThanOrEqual((ring?.height ?? 0) + 1);
    } finally {
      await fixture.cleanup();
    }
  });

  test("nothing overdue: what is due this week and the next one", async ({ page }, info) => {
    const today = todayIST();
    const fixture = await caseAdmin(info, "next", [addISTDays(today, 1)]);
    try {
      await page.goto(byAdmin);
      await hydrated(page);
      const card = cardOf(page, fixture.name);
      await expect(card.locator('[data-slot="next-action"]')).toHaveText(
        // Tomorrow is this week, unless today is Sunday: then nothing is due this week (advisor).
        new RegExp(
          `^(Due this week: 1 · next|Next:) Glance item 1 \\(${fixture.client}\\), tomorrow$`,
        ),
      );
      await expect(card.locator('[data-slot="next-action"]')).toHaveAttribute("href", /item=/);
      await expect(card.locator('[data-slot="overdue-earlier"]')).toHaveCount(0);
      await ringLabelsClear(page);
      // On a phone the ring and its four counts share one band (owner 2 Dec 2026).
      if (info.project.name !== "desktop") {
        const ring = await card.locator('[data-slot="done-ring"]').boundingBox();
        const counts = await card.locator('[data-slot="admin-card-counts"]').boundingBox();
        expect(ring?.width ?? 0).toBeLessThanOrEqual(90);
        expect(counts!.x).toBeGreaterThan(ring!.x + ring!.width);
        expect(counts!.y + counts!.height).toBeLessThanOrEqual(ring!.y + ring!.height + 8);
      }
    } finally {
      await fixture.cleanup();
    }
  });

  test("every open deliverable undated: add dates, words only", async ({ page }, info) => {
    const fixture = await caseAdmin(info, "undated", [null, null]);
    try {
      await page.goto(byAdmin);
      await hydrated(page);
      const action = cardOf(page, fixture.name).locator('[data-slot="next-action"]');
      await expect(action).toHaveText("Add dates to track deadlines");
      await expect(action).not.toHaveAttribute("href", /./);
      await expect(action).toHaveClass(/text-attention/);
    } finally {
      await fixture.cleanup();
    }
  });
});

/**
 * v3.6 "Reports at a glance", part 2 (advisor answers 3 Dec 2026): Revenue opens on its ring and
 * the bar of the month's money, then the last six months (one read, `revenue_months_summary`),
 * each a view of that month (no history); Month opens on the team's ring and bar, each person's
 * row with its own small bar (from `month_summary`, no new read); People opens on the day strips
 * (`report_people_days`): Week and Month, Custom only up to 31 days. Nothing is wider than the
 * screen at 130 % and 200 % text.
 */
test.describe("Reports at a glance, part 2", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("Revenue: the ring and the bar add up; six months, each a view with no history", async ({
    page,
  }) => {
    await page.goto("/reports/revenue");
    await hydrated(page);
    await expect(page.locator('[data-slot="revenue-ring"]')).toHaveAttribute(
      "aria-label",
      /achieved of .*\(\d+%\)$/,
    );
    if ((await page.locator('[data-slot="revenue-bar"] [data-part]').count()) > 0) {
      expect(await widthsAddUp(page, '[data-slot="revenue-bar"]')).toBeCloseTo(100, 0);
    }
    // The locked design (3 Dec): newest first, this month marked "So far".
    const rows = page.locator('[data-slot="revenue-month-row"]');
    await expect(rows).toHaveCount(6);
    await expect(rows.first().locator("a")).toHaveAttribute("aria-current", "page");
    await expect(rows.first().locator('[data-slot="revenue-month-state"]')).toHaveText("So far");
    await expect(page.locator('[data-slot="revenue-potential"]')).toHaveText(/^Potential ₹/);
    // A month opens in place, and the list then starts with it (the six months up to the one shown).
    const tapped = (await rows.nth(1).locator("a").getAttribute("aria-label"))?.split(":")[0] ?? "";
    const before = await page.evaluate(() => history.length);
    await rows.nth(1).locator("a").click();
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
    await expect(rows.first().locator("a")).toHaveAttribute("aria-current", "page");
    await expect(rows.first().locator("a")).toHaveAttribute(
      "aria-label",
      new RegExp(`^${tapped}:`),
    );
    expect(await page.evaluate(() => history.length), "a month is a view: no history").toBe(before);
    await ringLabelsClear(page, "revenue-ring");
    await noScrollAtLargeText(page);
  });

  test("Month: the team's ring, four counts and the bar; a day strip per person, the legend under", async ({
    page,
  }, info) => {
    const isPhone = info.project.name !== "desktop";
    await page.goto("/reports/month");
    await hydrated(page);
    const glance = page.locator('[data-slot="team-month-glance"]');
    await expect(glance.getByRole("heading", { name: /^Team · \w+ so far$/ })).toBeVisible();
    // Corrected 3 Dec: "Working day 16 of 27 · 15 gone, 12 left including today · 9 people" (on a
    // day off "15 gone, 12 left").
    await expect(glance).toContainText(
      /(Working day \d+ of \d+ · )?\d+ gone, \d+ left( including today)? · \d+ (person|people)/,
    );
    await expect(glance.locator('[data-slot="month-ring"]')).toHaveAttribute(
      "aria-label",
      /^[\d½]+ of \d+ days worked$/,
    );
    await expect(glance.locator('[data-slot="team-month-counts"] > div')).toHaveCount(4);
    for (const label of ["Leave", "Absent", "Not decided", "Half days"]) {
      await expect(glance.locator('[data-slot="team-month-counts"]')).toContainText(label);
    }
    if ((await glance.locator('[data-slot="month-bar"] [data-part]').count()) > 0) {
      expect(
        await widthsAddUp(page, '[data-slot="team-month-glance"] [data-slot="month-bar"]'),
      ).toBeLessThanOrEqual(100.5);
    }
    // Every person of the month has their strip (the read pages past PostgREST's 1000 rows), one
    // cell a day of the month, today outlined.
    const rows = page.locator('[data-slot="team-month-row"]');
    const people = await rows.count();
    expect(people).toBeGreaterThan(0);
    await expect(page.locator('[data-slot="team-month-strip"]')).toHaveCount(people);
    const today = todayIST();
    const [y, m] = today.split("-").map(Number) as [number, number];
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const strip = rows.first().locator('[data-slot="day-strip"]');
    await expect(strip.locator("[data-status]")).toHaveCount(days);
    await expect(strip.locator("[data-today]")).toHaveCount(1);
    await expect(strip).toHaveAttribute("aria-label", /: /);
    await expect(page.locator('[data-slot="day-strip-key"]')).toContainText("Not decided");
    // The 4-part bar per person is gone: the strip is the row's month.
    await expect(rows.first().locator('[data-slot="month-bar"]')).toHaveCount(0);
    // Decluttered (owner, 3 Dec): no per-kind columns; Worked "x of so far", and on a laptop the
    // header Person · the days · Worked · Also · To pay.
    await expect(page.locator('[data-slot="team-month-count"]')).toHaveCount(0);
    const worked = rows.first().locator('[data-slot="team-month-worked"]:visible');
    await expect(worked).toHaveText(/^[\d½]+ of \d+$/);
    const head = page.locator('[data-slot="team-month-head"]');
    if (isPhone) {
      await expect(head).toBeHidden();
    } else {
      await expect(head).toHaveText(
        /^Person\s*\d+–\d+ \w{3} · \d+ working days?\s*Worked\s*Also\s*To pay$/,
      );
    }
    // The legend sits inside the card, under the rows.
    await expect(
      page.locator('[data-slot="team-month-people"] [data-slot="day-strip-key"]'),
    ).toBeVisible();
    await ringLabelsClear(page, "month-ring");
    await noScrollAtLargeText(page);
  });

  // Owner rule (3 Dec 2026): any past month, through the month arrows, looks exactly like this one,
  // with no "so far" words. Two months back ("October" on 3 Dec), on each page v3.6 touches.
  test('a past month: Month, Tasks by person and Revenue show the same sections, never "so far"', async ({
    page,
  }, info) => {
    const isPhone = info.project.name !== "desktop";
    const [y, m] = todayIST().split("-").map(Number) as [number, number];
    const past = new Date(Date.UTC(y, m - 3, 1));
    const month = `${past.getUTCFullYear()}-${String(past.getUTCMonth() + 1).padStart(2, "0")}`;
    const days = new Date(Date.UTC(past.getUTCFullYear(), past.getUTCMonth() + 1, 0)).getUTCDate();
    const main = page.locator("main");

    await page.goto(`/reports/month?month=${month}`);
    await hydrated(page);
    const glance = page.locator('[data-slot="team-month-glance"]');
    await expect(glance.getByRole("heading", { name: /^Team · \w+$/ })).toBeVisible();
    await expect(glance).toContainText(/^Team · \w+\d+ working days · \d+ (person|people)/);
    await expect(glance.locator('[data-slot="month-ring"]')).toBeVisible();
    await expect(glance.locator('[data-slot="team-month-counts"] > div')).toHaveCount(4);
    const rows = page.locator('[data-slot="team-month-row"]');
    const people = await rows.count();
    expect(people).toBeGreaterThan(0);
    await expect(
      page.locator('[data-slot="team-month-strip"] [data-slot="day-strip"]'),
    ).toHaveCount(people);
    const strip = rows.first().locator('[data-slot="day-strip"]');
    await expect(strip.locator("[data-status]")).toHaveCount(days);
    await expect(strip.locator("[data-today]")).toHaveCount(0);
    await expect(strip.locator('[data-status="ahead"]')).toHaveCount(0);
    await expect(rows.first().locator('[data-slot="team-month-worked"]:visible')).toHaveText(
      /^[\d½]+ of \d+$/,
    );
    if (!isPhone) {
      await expect(page.locator('[data-slot="team-month-head"]')).toContainText(
        new RegExp(`1–${days} \\w{3} · \\d+ working days?`),
      );
    }
    await expect(page.locator('[data-slot="day-strip-key"]')).toBeVisible();
    await expect(main).not.toContainText(/so far/i);

    await page.goto(`/reports/people?period=month&at=${month}-01`);
    await hydrated(page);
    await expectSettled(page);
    await expect(page.getByRole("heading", { level: 1, name: "Tasks by person" })).toBeVisible();
    await expect(
      page.locator('[data-slot="people-block"][data-engagement="permanent"]'),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Late and overdue tasks" })).toBeVisible();
    await expect(main).not.toContainText(/so far/i);

    await page.goto(`/reports/revenue?month=${month}`);
    await hydrated(page);
    await expectSettled(page);
    await expect(page.locator('[data-slot="revenue-glance"]')).toBeVisible();
    await expect(page.locator('[data-slot="revenue-ring"]')).toBeVisible();
    for (const figure of ["achieved", "remaining", "on-hold", "closed"]) {
      await expect(page.locator(`[data-slot="revenue-${figure}"] dd`)).toHaveText(/^₹[\d,.]+$/);
    }
    await expect(page.locator('[data-slot="revenue-potential"]')).toHaveText(/^Potential ₹/);
    const months = page.locator('[data-slot="revenue-month-row"]');
    await expect(months).toHaveCount(6);
    await expect(months.first().locator("a")).toHaveAttribute("aria-current", "page");
    await expect(page.locator('[data-slot="revenue-month-state"]')).toHaveCount(0);
    await expect(main).not.toContainText(/so far/i);
  });

  test("People: tasks only, no day strips (they are on Month)", async ({ page }) => {
    await page.goto("/reports/people?period=month");
    await hydrated(page);
    // The page is "Tasks by person" (renamed 3 Dec); as drawn, its sections are headed by the
    // blocks' own "Employees" (and "Freelancers"), never the page's words again.
    await expect(page.getByRole("heading", { level: 1, name: "Tasks by person" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Tasks by person" })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 2, name: "Employees", exact: true }),
    ).toBeVisible();
    await expect(page.locator('[data-slot="day-strip"]')).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Days", exact: true })).toHaveCount(0);
  });

  test("installed: a month row leaves Revenue in one back; a Month row with its strip opens the person's month, one back returns", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await page.goto("/reports/revenue");
    await hydrated(page);
    // Two months looked at: views, never history (§14.2).
    const rows = page.locator('[data-slot="revenue-month-row"] a');
    await rows.nth(3).click();
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
    await rows.nth(2).click();
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
    await expectBackStack(page, [{ url: /\/reports$/ }]);

    await page.goto("/reports/month");
    await hydrated(page);
    await page.locator('[data-slot="team-month-row"] a').first().click();
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}\/month\?month=/);
    await expectBackStack(page, [{ url: /\/reports\/month$/ }]);
  });
});
