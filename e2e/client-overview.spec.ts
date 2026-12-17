import type { Locator, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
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
import { todayIST } from "../src/core/time";

/**
 * The revised client Overview (owner 17 Dec 2026, "Client Overview, revised on B"): two columns
 * from lg (the work, the client), one column on a phone. The client's Admin reads what needs a date
 * (v3.16), Active projects (each with its next deliverable and Today's one-tap Next: ‹stage›),
 * then the Deliverables summary; the Owner reads the summary first, and "Needs a date" only on a
 * client he runs. O1: "Active · Admin ‹name›" under the title on a phone. Back closes Set dates
 * (§14.2 a); nothing adds history.
 */

const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** An Active client with one monthly project: "Dated reel" planned today, "Undated reel" not. */
async function overviewClient(
  info: TestInfo,
  runner: "admin" | "owner",
): Promise<{ id: string; name: string; projectId: string }> {
  const name = `Overview ${runner} ${info.project.name} ${info.title.slice(0, 20)}`;
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS[runner].email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: client.id });
  const projectId = await rpcAs<string>(
    USERS[runner].email,
    USERS[runner].password,
    "project_create",
    {
      client_id: client.id,
      name: "Overview reels",
      recurrence: "monthly",
      stages: ["Shoot", "Edit"],
      items: ["Dated reel", "Undated reel"],
    },
  );
  await serviceUpdate(
    `project_items?project_id=eq.${projectId}&title=eq.${encodeURIComponent("Dated reel")}`,
    { planned_date: todayIST() },
  );
  return { id: client.id, name, projectId };
}

async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not on screen");
  return box.y;
}

test.describe("the client's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("what needs a date, then Active projects with each next deliverable, then the summary", async ({
    page,
  }, info) => {
    const client = await overviewClient(info, "admin");
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const needs = page.locator('[data-slot="client-needs-dates"]');
      const active = page.locator('[data-slot="client-active-projects"]');
      const summary = page.locator('[data-slot="client-deliverables"]');
      await expect(needs.getByRole("heading")).toHaveText("1 deliverable needs a date");
      await expect(needs.locator('[data-slot="client-needs-dates-item"]')).toHaveText(
        /Undated reel.*Overview reels · waiting/,
      );
      // The order: Needs a date, Active projects, then the summary (on a laptop, in the left
      // column; on a phone, Key people sits between Active projects and the summary).
      expect(await top(needs)).toBeLessThan(await top(active));
      expect(await top(active)).toBeLessThan(await top(summary));
      // The project's next deliverable: the dated one comes before the undated one.
      const next = active.locator('[data-slot="project-next-up"]');
      await expect(next.locator('[data-slot="project-next-open"]')).toHaveText(/^Dated reel/);
      await next.getByRole("button", { name: "Tick Shoot" }).click();
      await expect(page.getByText("Ticked Shoot")).toBeVisible();
      await expect
        .poll(async () => {
          const rows = await serviceSelect<{ done_at: string | null }>(
            `project_item_stage_list?project_id=eq.${client.projectId}&name=eq.Shoot&done_at=not.is.null&select=done_at`,
          );
          return rows.length;
        })
        .toBe(1);
      // "+ Date": Set dates for that one; saved, the section goes.
      await needs.getByRole("button", { name: "Set a date for Undated reel" }).click();
      const dialog = page.locator('[data-slot="client-set-dates"]');
      await dialog.locator('[data-slot="set-dates-picks"] button').first().click();
      await dialog.getByRole("button", { name: "Save 1 date" }).click();
      await expect(dialog).toBeHidden();
      await expect(needs).toHaveCount(0);
      // Nothing left undated: Active projects comes first.
      expect(await top(active)).toBeLessThan(await top(summary));
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("installed: back closes Set dates and stays on the client; O1's line under the title", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await overviewClient(info, "admin");
    try {
      await runInstalled(page);
      await page.goto("/clients");
      await hydrated(page);
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      await expect(page.locator('[data-slot="client-header-line"]')).toHaveText(/^Active · Admin /);
      await page
        .locator('[data-slot="client-needs-dates"]')
        .getByRole("button", { name: "Set dates" })
        .click();
      const dialog = page.locator('[data-slot="client-set-dates"]');
      await expect(dialog).toBeVisible();
      await expectBackStack(page, [
        { closes: dialog, url: new RegExp(`/clients/${client.id}$`) },
        { url: /\/clients$/ },
      ]);
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("an Admin's client: the summary first, no Needs a date (its No date count says it)", async ({
    page,
  }, info) => {
    const client = await overviewClient(info, "admin");
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const summary = page.locator('[data-slot="client-deliverables"]');
      const active = page.locator('[data-slot="client-active-projects"]');
      await expect(summary).toBeVisible();
      await expect(page.locator('[data-slot="client-needs-dates"]')).toHaveCount(0);
      expect(await top(summary)).toBeLessThan(await top(active));
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("a client he runs: Needs a date under the summary, before Active projects", async ({
    page,
  }, info) => {
    const client = await overviewClient(info, "owner");
    try {
      await page.goto(`/clients/${client.id}`);
      await hydrated(page);
      const summary = page.locator('[data-slot="client-deliverables"]');
      const needs = page.locator('[data-slot="client-needs-dates"]');
      const active = page.locator('[data-slot="client-active-projects"]');
      await expect(needs.getByRole("heading")).toHaveText("1 deliverable needs a date");
      expect(await top(summary)).toBeLessThan(await top(needs));
      expect(await top(needs)).toBeLessThan(await top(active));
    } finally {
      await removeClientFixture(client.name);
    }
  });
});
