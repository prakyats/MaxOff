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
  revenueMonthsClient,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceRest,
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

const brief = (page: Page) => page.locator('[data-slot="landing-work"]');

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

  test("the landing: four cards, each naming the page it opens; More reports; nothing too wide", async ({
    page,
  }, info) => {
    const name = `Glance client ${info.project.name}`;
    await glanceClient(name);
    try {
      await page.goto("/reports");
      await hydrated(page);
      await expectSettled(page);
      // Each card names the page its glance opens (v3.7: nothing repeats).
      for (const [slot, href, label] of [
        ["landing-work", "/reports/client-work", "Client work"],
        ["landing-tasks", "/reports/people", "Tasks by person"],
        ["landing-team", "/reports/month", "Month"],
        ["landing-money", "/reports/revenue", "Revenue"],
      ] as const) {
        const open = page.locator(`[data-slot="${slot}-open"]`);
        await expect(open).toHaveAttribute("href", href);
        await expect(open).toHaveText(label);
        expect((await open.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      // Work: the brief's glance, then its two rows.
      const work = page.locator('[data-slot="landing-work"]');
      await expect(work.getByRole("heading", { name: /so far$/ })).toBeVisible();
      await expect(work.locator('[data-slot="done-ring"]')).toHaveAttribute(
        "aria-label",
        /^\d+ of \d+ done \(\d+%\)$/,
      );
      for (const part of ["overdue", "noDate", "onTrack", "held"]) {
        await expect(
          work.locator(`[data-slot="admin-card-count"][data-part="${part}"] strong`),
        ).toHaveText(/^\d+$/);
      }
      expect(
        await widthsAddUp(page, '[data-slot="landing-work"] [data-slot="parts-bar"]'),
      ).toBeCloseTo(100);
      // The working days left under the header; the clock's caption and its not-done line.
      await expect(page.locator('[data-slot="landing-work-sub"]')).toHaveText(
        /^(\d+ working days left, including today|Last working day of the month|No working days left this month)$/,
      );
      await expect(work.locator('[data-slot="month-clock-caption"]')).toHaveText(
        /^\d+% of working days gone · \d+% done$/,
      );
      await expect(work.locator('[data-slot="month-clock"]')).toContainText(
        /\d+ not done this month/,
      );
      // At least this spec's own deliverable waits over 3 days.
      await expect(work.locator('[data-slot="work-stuck"]')).toContainText(
        /^\d+\+? stuck over 3 days/,
      );
      await expect(work.locator('[data-slot="work-stuck-page"]')).toHaveText("Where work is stuck");
      await expect(work.locator('[data-slot="work-unplanned"]')).toContainText(
        /^(\d+ clients? with nothing planned|Every active client has work planned)/,
      );
      await expect(work).not.toContainText("₹");

      // Tasks: done of due, late, on time against last month, loops, most open.
      const tasks = page.locator('[data-slot="landing-tasks"]');
      await expect(tasks.locator('[data-slot="tasks-due"]')).toHaveText(
        /^\d+ of \d+ due this month done$/,
      );
      await expect(tasks.locator('[data-slot="tasks-late"]')).toHaveText(
        /^(\d+|None) completed late this month · employees, by primary owner$/,
      );
      // The small figures: a phone's quiet lines (owner 23 Dec 2026), a laptop's boxes.
      const narrow = (page.viewportSize()?.width ?? 1280) < 768;
      const small = (card: typeof tasks, line: string, boxes: string) => {
        const [shown, hidden] = narrow ? [line, boxes] : [boxes, line];
        return expect(card.locator(`[data-slot="${hidden}"]`).first())
          .toBeHidden()
          .then(() => card.locator(`[data-slot="${shown}"]`));
      };
      await expect(await small(tasks, "tasks-line", "tasks-on-time")).toContainText(
        /(\d+%|—) ?on time/i,
      );
      await expect(await small(tasks, "tasks-line", "tasks-loops")).toContainText(
        /\d+ ?sent back for changes/i,
      );
      await expect(tasks.locator('[data-slot="tasks-most-open"]')).toContainText(
        /^(Most open: .+\s\d+|No open tasks)/,
      );
      // No "overdue now": Today holds it.
      await expect(tasks).not.toContainText(/overdue/i);

      // Team: days worked, the away line, late starts, overtime, expenses to pay.
      const team = page.locator('[data-slot="landing-team"]');
      await expect(team.locator('[data-slot="team-worked"]')).toHaveText(
        /^\S+ of \d+ days worked$/,
      );
      await expect(await small(team, "team-line", "team-late")).toContainText(/late starts?/i);
      await expect(await small(team, "team-line", "team-overtime")).toContainText(
        /overtime notes?/i,
      );
      await expect(team.locator('[data-slot="team-expenses"]')).toContainText(
        /expenses to pay|No expenses to pay/i,
      );
      // The tile for days waiting is gone (Approvals holds them).
      await expect(page.locator('[data-slot="report-strip"]')).toHaveCount(0);

      // Money: masked, nothing of the money until Show.
      const money = page.locator('[data-slot="landing-money"]');
      await expect(money.locator('[data-slot="money-hero"]')).toHaveText("₹ ••• of ₹ •••");
      await expect(money).toContainText(/Revenue achieved · \w+/);
      // v3.5's month close row, in the box v3.7 kept for it: 48 px, one link, the month only.
      const closeRow = money.locator('[data-slot="report-month-close"]');
      expect((await closeRow.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
      await expect(closeRow).toHaveAttribute("href", /^\/reports\/(close\/\d{4}-\d{2}|revenue)$/);
      await expect(closeRow.locator('[data-slot="report-month-close-text"]')).toHaveText(
        /isn't closed yet|aren't closed yet| closed \d{1,2} [A-Z][a-z]{2} · v\d+|No month waiting to close/,
      );
      await expect(money).not.toContainText(/₹\s?\d/);

      // More reports: End of day, Exports (the master export), App speed (owner 23 Dec 2026).
      const list = page.locator('[data-slot="reports-list"]');
      await expect(list.locator('[data-slot="report-link"]')).toHaveCount(3);
      await expect(list.locator('[data-slot="report-link"]').nth(0)).toContainText("End of day");
      await expect(list.locator('[data-slot="report-link"]').nth(1)).toContainText("Exports");
      await expect(list.locator('[data-slot="report-link"]').nth(2)).toContainText("App speed");

      for (const row of await page
        .locator(
          '[data-slot="reports-landing"] [data-slot^="work-"], [data-slot="tasks-most-open"], [data-slot="team-expenses"]',
        )
        .filter({ has: page.locator("svg") })
        .all()) {
        expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      // The layout: one column on a phone in the owner's order; 2 × 2 on a laptop.
      const tops = await page.evaluate(() =>
        ["landing-work", "landing-tasks", "landing-team", "landing-money"].map((slot) => {
          const box = document.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
          return { top: Math.round(box.top), left: Math.round(box.left) };
        }),
      );
      if (info.project.name === "desktop") {
        expect(tops[0]!.top).toBe(tops[1]!.top);
        expect(tops[2]!.top).toBe(tops[3]!.top);
        expect(tops[2]!.top).toBeGreaterThan(tops[0]!.top);
        expect(tops[1]!.left).toBeGreaterThan(tops[0]!.left);
      } else {
        for (let k = 1; k < tops.length; k += 1) {
          expect(tops[k]!.top).toBeGreaterThan(tops[k - 1]!.top);
          expect(tops[k]!.left).toBe(tops[0]!.left);
        }
      }

      await noScrollAtLargeText(page);
      await ringLabelsClear(page);

      await work.locator('[data-slot="work-stuck"]').click();
      await expect(page).toHaveURL(/\/reports\/stages$/);
    } finally {
      await removeClientFixture(name);
    }
  });

  test("Money's Show reveals the month's figures in place, Hide masks them; no history", async ({
    page,
  }) => {
    await page.goto("/reports");
    await hydrated(page);
    const entries = await page.evaluate(() => history.length);
    const money = page.locator('[data-slot="landing-money"]');
    await money.locator('[data-slot="money-toggle"]').click();
    await expect(money.locator('[data-slot="money-hero"]')).toHaveText(/^₹.+ of ₹/);
    if ((page.viewportSize()?.width ?? 1280) < 768) {
      const line = money.locator('[data-slot="money-line"]');
      await expect(line).toBeVisible();
      await expect(line).toHaveText(/^₹[\d,]+ on hold\d+ not priced$/);
    } else {
      await expect(money.locator('[data-slot="money-on-hold"]')).toContainText(/₹\s?\d/);
      await expect(money.locator('[data-slot="money-not-priced"]')).toContainText(/\d+Not priced/);
    }
    await money.locator('[data-slot="money-toggle"]').click();
    await expect(money.locator('[data-slot="money-hero"]')).toHaveText("₹ ••• of ₹ •••");
    await expect(money.locator('[data-slot="money-line"]')).toHaveText("₹ ••• on hold• not priced");
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("Team's expenses to pay: every approved claim not yet paid, the ones from earlier said", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(USERS.staff.email);
    const owner = await memberIdOf(USERS.owner.email);
    const note = `Landing claim ${info.project.name}`;
    const [travel] = await serviceSelect<{ id: string }>(
      "list_items?list_key=eq.expense_category&archived_at=is.null&select=id&limit=1",
    );
    // A claim from last month, approved and not paid: counted, and said to be from earlier.
    const lastMonthDay = addISTDays(`${todayIST().slice(0, 7)}-01`, -5);
    await serviceRest(`expense_claims?note=eq.${encodeURIComponent(note)}`, { method: "DELETE" });
    await serviceInsert("expense_claims", {
      member_id: memberId,
      expense_date: lastMonthDay,
      amount: 250,
      category_id: travel?.id,
      note,
      state: "approved",
      decided_by: owner,
      decided_at: systemClock().toISOString(),
    });
    try {
      await page.goto("/reports");
      await hydrated(page);
      const row = page.locator('[data-slot="team-expenses"]');
      await expect(row).toContainText(/^₹[\d,]+(\.\d{2})? expenses to pay/);
      await expect(row.locator('[data-slot="expenses-earlier"]')).toHaveText(
        /^ · \d+ from earlier$/,
      );
      await expect(row.locator('[data-slot="team-expenses-page"]')).toHaveText(
        /^\d+ claims? · Month$/,
      );
      // Owner, 10 Dec 2026: one person owed → their month; several → Month's card.
      const owed = new Set(
        (
          await serviceSelect<{ member_id: string }>(
            "expense_claims?state=eq.approved&select=member_id",
          )
        ).map((claim) => claim.member_id),
      );
      const [only] = owed;
      await row.click();
      await expect(page).toHaveURL(
        owed.size === 1 && only
          ? new RegExp(`/people/${only}/month$`)
          : /\/reports\/month#expenses-to-pay$/,
      );
    } finally {
      await serviceRest(`expense_claims?note=eq.${encodeURIComponent(note)}`, { method: "DELETE" });
    }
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
      await brief(page).locator('[data-slot="work-stuck"]').click();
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
      await expect(page.locator('[data-slot="landing-money"]')).toHaveCount(0);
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
      // The deliverable opens as a sheet over its project, a history layer of its own (§14.2):
      // wait for it, then back closes the sheet (the project stays), and back again leaves for
      // By Admin. A back sent before the sheet's layer was set raced it (CI run 50505700941).
      const sheet = page.locator('[data-slot="review-sheet"]', {
        has: page.locator('[data-slot="item-sheet"]'),
      });
      await expect(sheet).toBeVisible();
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL(
        /\/clients\/[0-9a-f-]{36}\/projects\/[0-9a-f-]{36}(\?cycle=[0-9a-f-]{36})?$/,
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
      // boxes under it) keeps its height. Read once the brief is shown: streamed content is in the
      // page, hidden, a moment before, where a text reads and a size does not.
      await expect(brief(page).locator('[data-slot="done-ring"]')).toBeVisible();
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
  // One client per worker: two workers of a project each run this.
  const monthsClient = (info: { project: { name: string }; workerIndex: number }) =>
    `Glance months (${info.project.name} ${info.workerIndex})`;
  test.beforeAll(async ({}, info) => {
    await revenueMonthsClient(monthsClient(info));
  });
  test.afterAll(async ({}, info) => {
    await removeClientFixture(monthsClient(info));
  });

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
    await expect(page.locator('[data-slot="revenue-months-key"]')).toHaveText(
      "Filled: earned · Mark: could have earned",
    );
    await ringLabelsClear(page, "revenue-ring");
    await noScrollAtLargeText(page);

    // v3.15 V1 (owner, 10 Dec 2026): two or more ₹0-of-₹0 months in a row are one line; the month
    // shown keeps its row. Eight months back nothing is priced (no fixture reaches it), so its five
    // months before fold into one "No revenue" line, oldest to newest.
    const [y, m] = todayIST().split("-").map(Number) as [number, number];
    const monthAt = (back: number) => {
      const at = new Date(Date.UTC(y, m - 1 - back, 1));
      return { iso: `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`, at };
    };
    const name = (at: Date) =>
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
        at.getUTCMonth()
      ];
    const shown = monthAt(8);
    await page.goto(`/reports/revenue?month=${shown.iso}`);
    await hydrated(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator("a")).toHaveAttribute("aria-current", "page");
    const folded = page.locator('[data-slot="revenue-months-none"]');
    await expect(folded).toHaveCount(1);
    const oldest = monthAt(13).at;
    const newest = monthAt(9).at;
    await expect(folded).toHaveText(
      oldest.getUTCFullYear() === newest.getUTCFullYear()
        ? `No revenue ${name(oldest)}–${name(newest)}`
        : `No revenue ${name(oldest)} ${oldest.getUTCFullYear()}–${name(newest)} ${newest.getUTCFullYear()}`,
    );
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
      /(Working day \d+ of \d+ · )?\d+ gone, \d+ left( including today)? ·\s\d+\s(person|people)/,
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
      // v3.15 M1 (owner, 10 Dec 2026): "Also" is a column only when some row has something for it.
      const also = (await page.locator('[data-slot="team-month-also"]').count()) > 0;
      await expect(head).toHaveText(
        also
          ? /^Person\s*\d+–\d+ \w{3} · \d+ working days?\s*Worked\s*Also\s*To pay$/
          : /^Person\s*\d+–\d+ \w{3} · \d+ working days?\s*Worked\s*To pay$/,
      );
      if (also) {
        await expect(
          page.locator('[data-slot="team-month-also"]').filter({ hasText: /\S/ }).first(),
        ).toBeVisible();
      }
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
    // Last month: the seeded members joined 40 days ago (seed.sql), so it always has them; three
    // months back had nobody from each month's 10th or 11th on (CI 48612445130, 11 Dec 2026).
    const past = new Date(Date.UTC(y, m - 2, 1));
    const month = `${past.getUTCFullYear()}-${String(past.getUTCMonth() + 1).padStart(2, "0")}`;
    const days = new Date(Date.UTC(past.getUTCFullYear(), past.getUTCMonth() + 1, 0)).getUTCDate();
    const main = page.locator("main");

    await page.goto(`/reports/month?month=${month}`);
    await hydrated(page);
    const glance = page.locator('[data-slot="team-month-glance"]');
    await expect(glance.getByRole("heading", { name: /^Team · \w+$/ })).toBeVisible();
    await expect(glance).toContainText(/^Team · \w+\d+ working days ·\s\d+\s(person|people)/);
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
    // A past month is never "So far"; a month with revenue may say where its close stands
    // (v3.15 V1's months fixture prices the five months before this one).
    await expect(
      page.locator('[data-slot="revenue-month-state"]', { hasText: /so far/i }),
    ).toHaveCount(0);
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

  test("a long name is whole in Tasks by person and in Month: on one line where there is room", async ({
    page,
  }, info) => {
    const email = `long-name-${info.project.name}@maxoff.local`;
    const name = "Nandini Venkataraman Rao";
    const { id } = await inviteFixturePerson(email, name);
    await acceptFixtureInvite(id, email, "long-name-local-password");
    try {
      const wide = info.project.name === "desktop";
      for (const width of wide ? [1440, 1280, 1024] : [page.viewportSize()!.width]) {
        await page.setViewportSize({ width, height: 900 });
        for (const [path, slot] of [
          ["/reports/people", "person-name"],
          ["/reports/month", "team-month-name"],
        ] as const) {
          await page.goto(path);
          await hydrated(page);
          const names = page.locator(`[data-slot="${slot}"]`);
          await expect(names.filter({ hasText: name }).first()).toBeVisible();
          const cut = await names.evaluateAll((all) =>
            all.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent),
          );
          expect(cut, `${path} at ${width}`).toEqual([]);
          // Tasks by person has the room beside it from 1280 on.
          if (slot === "person-name" && width >= 1280) {
            const { height } = (await names.filter({ hasText: name }).first().boundingBox())!;
            expect(height, `${path} at ${width}`).toBeLessThan(30);
          }
          await expectNoHorizontalScroll(page);
        }
      }
    } finally {
      await removeFixturePerson(email);
    }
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
