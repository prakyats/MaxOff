import { expect, test } from "./fixtures";

import {
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
  runInstalled,
} from "./helpers";
import { addISTDays, systemClock, todayIST } from "../src/core/time";

/**
 * v3.3 "Where work is stuck" (owner 1–2 Dec 2026; replaces Stage durations at /reports/stages):
 * an open deliverable whose next stage has waited 6 days is in Stuck now, red, with its stage and
 * Admin, and opens on its project; a project row unfolds its full stage list in place; the folded
 * step lines unfold too; none of it adds history, so one back returns to Reports (§14.2). Every row
 * is a 44 px target. Runs on desktop, 375 and 430 with a client named per project.
 */

test.describe("Where work is stuck", () => {
  test.use({ storageState: storageStateFor("owner") });

  async function stuckFixture(name: string) {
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
      items: ["Stuck reel"],
    });
    const [item] = await serviceSelect<{ id: string; cycle_id: string }>(
      `project_items?project_id=eq.${project}&select=id,cycle_id`,
    );
    // Script ticked 6 days ago: Shoot has waited 6 days (red, from 5).
    await serviceUpdate(`project_item_stage_list?item_id=eq.${item?.id}&name=eq.Script`, {
      done_at: new Date(systemClock().getTime() - 6 * 86_400_000).toISOString(),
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
      await hydrated(page);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/clients/${fx.client}/projects/${fx.project}\\?`));
    } finally {
      await removeClientFixture(name);
    }
  });

  test("a project unfolds its stages and the step lines unfold, with no history; back returns to Reports", async ({
    page,
  }, info) => {
    const name = `Stuck fold client ${info.project.name}`;
    await stuckFixture(name);
    try {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/reports");
      await hydrated(page);
      await page
        .locator('[data-slot="reports-list"]')
        .getByRole("link", { name: /^Where work is stuck/ })
        .click();
      await expect(page).toHaveURL(/\/reports\/stages$/);
      // The tick sits before this month's cycle start: a custom range holds it.
      await page.goto(range());
      await hydrated(page);
      const url = page.url();

      const project = page.locator('[data-slot="project-stage-row"]', {
        hasText: `${name} project`,
      });
      const summary = project.locator("summary");
      // The row streams in after the page: measured once it is laid out (it read 0 px before:
      // main 2 of 6, 2 Dec 2026).
      await expect(summary).toBeVisible();
      expect((await summary.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await summary.click();
      await expect(project.locator('[data-slot="stage-row"][data-stage="script"]')).toBeVisible();

      const quick = page.locator('[data-slot="steps-quick"] summary');
      await expect(quick).toBeVisible();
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
