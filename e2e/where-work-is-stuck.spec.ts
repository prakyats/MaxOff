import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
} from "./helpers";
import { addISTDays, istDayStart, systemClock, todayIST } from "../src/core/time";

/**
 * v3.3 "Where work is stuck" (owner 1–2 Dec 2026; replaces Stage durations at /reports/stages):
 * an open deliverable whose next stage has waited 6 days is in Stuck now, red, with its stage and
 * Admin, and opens on its project; a project row unfolds its full stage list in place; the folded
 * step lines unfold too; none of it adds history, so one back returns to Reports (§14.2). Every row
 * is a 44 px target. Runs on desktop, 375 and 430 with a client named per project.
 */

test.describe("Where work is stuck", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** On a phone Stuck now shows the 4 oldest; "+ n more" shows the rest in place (8 Dec 2026). */
  async function showAllStuck(page: Page) {
    const more = page.locator('[data-slot="stuck-more"]:visible');
    if ((await more.count()) > 0) await more.click();
  }

  async function stuckFixture(name: string, scriptTick?: Date, script = "Script") {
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
      stages: [script, "Shoot"],
      items: ["Stuck reel"],
    });
    const [item] = await serviceSelect<{ id: string; cycle_id: string }>(
      `project_items?project_id=eq.${project}&select=id,cycle_id`,
    );
    // Script ticked 6 days ago (or at `scriptTick`): Shoot has waited 6 days or more (red, from 5).
    const its = `item_id=eq.${item?.id}&name=eq.${encodeURIComponent(script)}`;
    await serviceUpdate(`project_item_stage_list?${its}`, {
      done_at: (scriptTick ?? new Date(systemClock().getTime() - 6 * 86_400_000)).toISOString(),
      done_by: await memberIdOf(USERS.admin.email),
    });
    return { client: client.id, project, item: item?.id ?? "", cycle: item?.cycle_id ?? "" };
  }

  const range = () => `/reports/stages?from=${addISTDays(todayIST(), -30)}&to=${todayIST()}`;

  test("a deliverable waiting 6 days is stuck, red, and opens on its project", async ({
    page,
  }, info) => {
    const name = `Stuck client ${info.project.name}`;
    const fx = await stuckFixture(name);
    try {
      await page.goto(range());
      await expect(
        pageHeader(page).getByRole("heading", { name: "Where work is stuck" }),
      ).toBeVisible();
      await hydrated(page);
      await showAllStuck(page);
      const row = page.locator('[data-slot="stuck-row"]', { hasText: `${name} · Stuck reel` });
      await expect(row).toHaveAttribute("data-tone", "red");
      // Red is never decorative: the card's edge is red only because a row is 5 days or more.
      await expect(page.locator('[data-slot="stuck-now"]')).toHaveAttribute("data-tone", "red");
      await expect(row.getByText("At Shoot · Admin")).toHaveAttribute(
        "title",
        /^At Shoot · Admin /,
      );
      await expect(row).toContainText("At Shoot · Admin");
      await expect(row).toContainText("waiting 6 d");
      const link = row.getByRole("link");
      await expect(link).toHaveAttribute(
        "href",
        `/clients/${fx.client}/projects/${fx.project}?cycle=${fx.cycle}&item=${fx.item}`,
      );
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expectNoHorizontalScroll(page);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/clients/${fx.client}/projects/${fx.project}\\?`));
    } finally {
      await removeClientFixture(name);
    }
  });

  test("v3.10: who to ask, Waiting by age and Open work by stage add up; a name opens By Admin at that card", async ({
    page,
  }, info) => {
    const name = `Waiting client ${info.project.name}`;
    await stuckFixture(name);
    try {
      await page.goto(range());
      await hydrated(page);
      // The visible screen only: an earlier one may be kept, hidden, beside it.
      const report = page.locator('[data-slot="stages-report"]:visible');
      const stuckNow = report.locator('[data-slot="stuck-now"]');
      const rows = stuckNow.locator('[data-slot="stuck-row"]');
      await showAllStuck(page);
      await expect(rows.filter({ hasText: `${name} · Stuck reel` })).toBeVisible();
      const stuckCount = await rows.count();
      // Who to ask: every stuck row counted once, the fixture's Admin among them.
      const split = stuckNow.locator('[data-slot="stuck-admin"]:visible');
      const counts = await split.evaluateAll((links) =>
        links.map((link) => Number((link.textContent ?? "").trim().split(" ").at(-1))),
      );
      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(stuckCount);
      const heights = await split.evaluateAll((links) =>
        links.map((link) => link.getBoundingClientRect().height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
      // The other cards are a line each (owner 23 Dec 2026): a tap opens the card in place.
      const age = report.locator('[data-slot="fold-age"] summary');
      await expect(age).toContainText(/Waiting by age.*\d+ (under a day|for |up to 3 days)/);
      await expect(report.locator('[data-slot="waiting-by-age"]')).toBeHidden();
      await age.click();
      await report.locator('[data-slot="fold-stage"] summary').click();
      // Waiting by age: five buckets; the two over 3 days are Stuck now's rows.
      const buckets = report.locator('[data-slot="age-bucket"]');
      await expect(buckets).toHaveCount(5);
      const values = await buckets.evaluateAll((nodes) =>
        nodes.map((node) => Number(node.getAttribute("data-count"))),
      );
      expect((values[3] ?? 0) + (values[4] ?? 0)).toBe(stuckCount);
      expect(values[4] ?? 0).toBeGreaterThanOrEqual(1);
      await expect(report.locator('[data-slot="waiting-tomorrow"]')).toBeVisible();
      // Open work by stage: the stages' stuck shares add up to the same count, Shoot's included.
      const stages = report.locator('[data-slot="open-stage"]');
      const stuckShares = await stages.evaluateAll((nodes) =>
        nodes.map((node) => Number(node.getAttribute("data-stuck"))),
      );
      expect(stuckShares.reduce((sum, count) => sum + count, 0)).toBe(stuckCount);
      await expect(stages.filter({ hasText: "Shoot" }).first()).toContainText("stuck");
      await expectNoHorizontalScroll(page);
      // A name opens Client work · By Admin with that Admin's card in view.
      const admin = split.filter({ hasNotText: "Yours" }).first();
      const href = (await admin.getAttribute("href")) ?? "";
      const cardId = href.split("#")[1] ?? "";
      await admin.click();
      await expect(page).toHaveURL(/\/reports\/client-work\?period=month&view=admin#admin-/);
      await expect(page.locator(`#${cardId}`)).toBeInViewport();
      await page.goBack();
      await expect(stuckNow).toBeVisible();
    } finally {
      await removeClientFixture(name);
    }
  });

  test("phone: Stuck now shows the 4 oldest, then + n more shows the rest in place, no history", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "a laptop shows 8 (the test below)");
    const names = [1, 2, 3, 4, 5].map((n) => `More stuck ${n} ${info.project.name}`);
    for (const name of names) await stuckFixture(name);
    try {
      await runInstalled(page);
      await page.goto("/reports");
      await hydrated(page);
      await page.goto(range());
      await hydrated(page);
      const stuckNow = page.locator('[data-slot="stages-report"]:visible [data-slot="stuck-now"]');
      const rows = stuckNow.locator('[data-slot="stuck-row"]');
      // The card streams in after the page: count once the fixtures' rows are there.
      for (const name of names) {
        await expect(rows.filter({ hasText: `${name} · Stuck reel` })).toHaveCount(1);
      }
      const all = await rows.count();
      expect(all).toBeGreaterThanOrEqual(5);
      await expect(rows.filter({ visible: true })).toHaveCount(4);
      const more = stuckNow.locator('[data-slot="stuck-more"]');
      await expect(more).toHaveText(`+ ${all - 4} more›`);
      // A real button (owner's phone walk, 10 Dec 2026), not a checkbox under a label.
      await expect(stuckNow.getByRole("button", { name: /more/ })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect((await more.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      const url = page.url();
      await more.click();
      await expect(rows.filter({ visible: true })).toHaveCount(all);
      await expect(more).toBeHidden();
      expect(page.url()).toBe(url);
      // v3.15 W2: "Show fewer" folds them back, in place, with no history.
      const fewer = stuckNow.locator('[data-slot="stuck-fewer"]');
      await expect(fewer).toHaveText("Show fewer‹");
      await animationsSettled(page);
      expect((await fewer.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await fewer.click();
      await expect(rows.filter({ visible: true })).toHaveCount(4);
      await expect(more).toBeVisible();
      expect(page.url()).toBe(url);
      await more.click();
      await expect(rows.filter({ visible: true })).toHaveCount(all);
      await expectNoHorizontalScroll(page);
      await expectBackStack(page, [{ url: /\/reports$/ }]);
    } finally {
      for (const name of names) await removeClientFixture(name);
    }
  });

  test("laptop: Stuck now shows the 8 oldest, + n more shows the rest, Show fewer folds them (v3.15 W1, W2)", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "a phone shows 4 (the test above)");
    const names = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Laptop stuck ${n} ${info.project.name}`);
    for (const name of names) await stuckFixture(name);
    try {
      await page.goto("/reports");
      await hydrated(page);
      await page.goto(range());
      await hydrated(page);
      const stuckNow = page.locator('[data-slot="stages-report"]:visible [data-slot="stuck-now"]');
      const rows = stuckNow.locator('[data-slot="stuck-row"]');
      for (const name of names) {
        await expect(rows.filter({ hasText: `${name} · Stuck reel` })).toHaveCount(1);
      }
      const all = await rows.count();
      await expect(rows.filter({ visible: true })).toHaveCount(8);
      const more = stuckNow.locator('[data-slot="stuck-more"]:visible');
      await expect(more).toHaveText(`+ ${all - 8} more›`);
      const url = page.url();
      await more.click();
      await expect(rows.filter({ visible: true })).toHaveCount(all);
      const fewer = stuckNow.locator('[data-slot="stuck-fewer"]');
      await fewer.click();
      await expect(rows.filter({ visible: true })).toHaveCount(8);
      expect(page.url()).toBe(url);
      await expectBackStack(page, [{ url: /\/reports$/ }]);
    } finally {
      for (const name of names) await removeClientFixture(name);
    }
  });

  test("a project unfolds its stages and the step lines unfold, with no history; back returns to Reports", async ({
    page,
  }, info) => {
    const name = `Stuck fold client ${info.project.name}`;
    // Script's step time runs from this month's cycle start to its tick (never below 0), and the
    // fold below needs it under an hour ("quick"). "6 days ago" falls before the 1st only on days
    // 1–6 of a month (red from the 7th, found 7 Dec 2026), so the tick is pinned to the cycle: 30
    // minutes after its start, or 6 days ago when that is earlier. Shoot still waits more than 5 days.
    const cycleStart = istDayStart(`${todayIST().slice(0, 8)}01`).getTime();
    const sixDaysAgo = systemClock().getTime() - 6 * 86_400_000;
    // A name of its own: steps of one name count together, so the tests beside this one, whose Script
    // took days, would take it out of the quick ones.
    const script = `Outline ${info.project.name}`;
    await stuckFixture(name, new Date(Math.min(cycleStart + 30 * 60_000, sixDaysAgo)), script);
    try {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/reports");
      await hydrated(page);
      await page.locator('[data-slot="work-stuck"]').click();
      await expect(page).toHaveURL(/\/reports\/stages$/);
      // The tick sits at or before this month's cycle start + 30 min: a custom range holds it.
      await page.goto(range());
      await hydrated(page);
      const url = page.url();

      const fold = page.locator('[data-slot="fold-projects"] > summary');
      await expect(fold).toContainText("Projects · ");
      // The row streams in after the page: measured once it is laid out, as the project's below.
      await expect(fold).toBeVisible();
      expect((await fold.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await fold.click();
      await page.locator('[data-slot="fold-steps"] > summary').click();
      const project = page.locator('[data-slot="project-stage-row"]', {
        hasText: `${name} project`,
      });
      const summary = project.locator("summary");
      // The row streams in after the page: measured once it is laid out (it read 0 px before:
      // main 2 of 6, 2 Dec 2026).
      await expect(summary).toBeVisible();
      expect((await summary.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await summary.click();
      await expect(
        project.locator(`[data-slot="stage-row"][data-stage="${script.toLowerCase()}"]`),
      ).toBeVisible();

      const quick = page.locator('[data-slot="steps-quick"] summary');
      await expect(quick).toBeVisible();
      await animationsSettled(page);
      expect((await quick.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await quick.click();
      await expect(
        page.locator('[data-slot="steps-quick"] [data-slot="slow-step"]').first(),
      ).toBeVisible();
      expect(page.url()).toBe(url);
      await expectNoHorizontalScroll(page);

      await expectBackStack(page, [{ url: /\/reports\/stages$/ }, { url: /\/reports$/ }]);
    } finally {
      await removeClientFixture(name);
    }
  });

  test("an Admin is kept away", async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor("admin") });
    const page = await context.newPage();
    await page.goto("/reports/stages");
    await expect(page).toHaveURL(/\/forbidden/);
    await context.close();
  });
});
