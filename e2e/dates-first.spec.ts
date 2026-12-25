import type { TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectPageOnTop,
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * v3.16 "Dates first" (owner 17 Dec 2026, Option B): Add deliverable asks for a planned date, with
 * "Not sure yet" as the only way past it; a project page lists its undated deliverables first
 * ("Needs a date", each with "+ Date"); Admin Today shows "Date N deliverables", one line per
 * client; Set dates saves what was picked. The 08:00 notice opens Today with `?dates=1`: Set dates
 * opens and the address drops the flag. Back closes Set dates (§14.2 a) and nothing adds history.
 * (The notices themselves: pgTAP 153 and 184.)
 */

const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** An Active client run by the seeded Admin with one monthly project of one undated deliverable. */
async function undatedClient(
  info: TestInfo,
): Promise<{ id: string; name: string; projectId: string }> {
  const name = `Dates client ${info.project.name} ${info.title.slice(0, 24)}`;
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: client.id });
  const projectId = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: client.id,
    name: "Dates project",
    recurrence: "monthly",
    stages: [],
    items: ["Undated reel"],
  });
  return { id: client.id, name, projectId };
}

async function plannedDateOf(projectId: string, title: string): Promise<string | null> {
  const [row] = await serviceSelect<{ planned_date: string | null }>(
    `project_items?project_id=eq.${projectId}&title=eq.${encodeURIComponent(title)}&select=planned_date`,
  );
  return row?.planned_date ?? null;
}

test.describe("the client's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("Add deliverable asks for a date; Needs a date and Set dates give one", async ({
    page,
  }, info) => {
    const client = await undatedClient(info);
    try {
      await page.goto(`/clients/${client.id}/projects/${client.projectId}`);
      await hydrated(page);
      const needs = page.locator('[data-slot="project-needs-date"]');
      await expect(needs.getByRole("heading")).toHaveText("Needs a date · 1");
      await expect(needs.locator('[data-slot="project-needs-date-row"]')).toHaveText(
        /Undated reel/,
      );

      // No date and not "Not sure yet": the date field says so and nothing is added.
      await page.getByRole("button", { name: "Add deliverable" }).click();
      const add = page.getByRole("dialog", { name: "Add a deliverable" });
      await add.getByLabel("Title").fill("Unsure reel");
      await add.getByRole("button", { name: "Add deliverable" }).click();
      await expect(add.getByText("Pick a date, or tick Not sure yet.")).toBeVisible();
      // "Not sure yet" is the only way past it; the button says what happens.
      await add.getByLabel("Not sure yet").check();
      await add.getByRole("button", { name: "Add without a date" }).click();
      await expect(add).toBeHidden();
      await expect.poll(() => plannedDateOf(client.projectId, "Unsure reel")).toBeNull();
      await expect(needs.getByRole("heading")).toHaveText("Needs a date · 2");

      // "+ Date" opens Set dates for that one; Save counts what was picked.
      await needs.getByRole("button", { name: "Add a date to Unsure reel" }).click();
      const dialog = page.locator('[data-slot="project-set-dates"]');
      await expect(dialog).toBeVisible();
      // The owner's walk (17 Dec 2026): on a laptop a click on the field's words opens the
      // picker (showPicker), never only its small icon.
      if (info.project.name === "desktop") {
        await page.evaluate(() => {
          const shown = window as unknown as { pickerShown?: number };
          shown.pickerShown = 0;
          HTMLInputElement.prototype.showPicker = function showPicker() {
            shown.pickerShown = (shown.pickerShown ?? 0) + 1;
          };
        });
        await dialog
          .getByLabel("Another day for Unsure reel")
          .click({ position: { x: 24, y: 12 } });
        await expect
          .poll(() =>
            page.evaluate(() => (window as unknown as { pickerShown?: number }).pickerShown),
          )
          .toBe(1);
        // Owner, 17 Dec 2026: focused (its picker open), the field drops the "Choose a date"
        // label and shows its native text plainly; nothing is drawn over it.
        const field = dialog.getByLabel("Another day for Unsure reel");
        await expect(field).toBeFocused();
        await expect(field).not.toHaveAttribute("data-labelled", "");
        await expect(
          dialog
            .locator('[data-slot="set-dates-row"]', { hasText: "Unsure reel" })
            .locator('[data-slot="date-time-label"]'),
        ).toHaveCount(0);
        // Focus leaving brings the label back.
        await field.blur();
        await expect(
          dialog
            .locator('[data-slot="set-dates-row"]', { hasText: "Unsure reel" })
            .locator('[data-slot="date-time-label"]'),
        ).toHaveText("Choose a date");
      }
      await expect(dialog.getByRole("button", { name: "Pick a date" })).toBeDisabled();
      const firstPick = dialog.locator('[data-slot="set-dates-picks"] button').first();
      await firstPick.click();
      await expect(firstPick).toHaveAttribute("aria-pressed", "true");
      await dialog.getByRole("button", { name: "Save 1 date" }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => plannedDateOf(client.projectId, "Unsure reel")).not.toBeNull();
      await expect(needs.getByRole("heading")).toHaveText("Needs a date · 1");
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("Today: Date N deliverables, one line per client, opens Set dates for that client", async ({
    page,
  }, info) => {
    const client = await undatedClient(info);
    try {
      await page.goto("/today");
      await hydrated(page);
      const card = page.locator('[data-slot="today-dates-card"]');
      await expect(card.getByRole("heading")).toHaveText(/^Date \d+ deliverables?$/);
      const line = card.locator('[data-slot="today-dates-client"]', { hasText: client.name });
      await expect(line).toHaveText(new RegExp(`${client.name}\\s*1 deliverable`));
      await line.click();
      const dialog = page.locator('[data-slot="today-set-dates"]');
      await expect(dialog.locator('[data-slot="set-dates-row"]')).toHaveCount(1);
      await expect(dialog.locator('[data-slot="set-dates-row"]')).toHaveText(
        new RegExp(`Undated reel\\s*Dates project · ${client.name}`),
      );
      await dialog.locator('[data-slot="set-dates-picks"] button').first().click();
      await dialog.getByRole("button", { name: "Save 1 date" }).click();
      await expect(dialog).toBeHidden();
      await expect(line).toHaveCount(0);
      await expect.poll(() => plannedDateOf(client.projectId, "Undated reel")).not.toBeNull();
    } finally {
      await removeClientFixture(client.name);
    }
  });

  test("installed: back closes Set dates; the notice's ?dates=1 opens it and adds no history", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const client = await undatedClient(info);
    try {
      await runInstalled(page);
      await page.goto("/today");
      await hydrated(page);
      const dialog = page.locator('[data-slot="today-set-dates"]');
      // A client's line: back closes Set dates and stays on Today.
      await page.locator('[data-slot="today-dates-client"]', { hasText: client.name }).click();
      await expect(dialog).toBeVisible();
      await expectBackStack(page, [{ closes: dialog, url: /\/today$/ }]);

      // The notice's address: Set dates opens, the flag leaves the address, back closes it.
      await page.goto("/today?dates=1");
      await hydrated(page);
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/today$/);
      await expectBackStack(page, [{ closes: dialog, url: /\/today$/ }]);

      // Something picked: back asks before losing it; "Keep picking" keeps the dialog.
      await page.locator('[data-slot="today-dates-client"]', { hasText: client.name }).click();
      await dialog.locator('[data-slot="set-dates-picks"] button').first().click();
      await page.goBack();
      const discard = page.getByRole("alertdialog", { name: "Discard these dates?" });
      await expect(discard).toBeVisible();
      await discard.getByRole("button", { name: "Keep picking" }).click();
      await expect(dialog.getByRole("button", { name: "Save 1 date" })).toBeVisible();
      await page.goBack();
      await discard.getByRole("button", { name: "Discard dates" }).click();
      await expect(dialog).toBeHidden();
      await expectPageOnTop(page);

      // The project page's "+ Date": back closes it and stays on the project.
      await page.goto(`/clients/${client.id}/projects/${client.projectId}`);
      await hydrated(page);
      await page.getByRole("button", { name: "Add a date to Undated reel" }).click();
      const projectDialog = page.locator('[data-slot="project-set-dates"]');
      await expect(projectDialog).toBeVisible();
      await expectBackStack(page, [
        { closes: projectDialog, url: new RegExp(`/projects/${client.projectId}$`) },
      ]);
    } finally {
      await removeClientFixture(client.name);
    }
  });
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("Today has no dates card (an Admin's clients are chased with their Admin)", async ({
    page,
  }) => {
    await page.goto("/today");
    await hydrated(page);
    await expect(page.locator('[data-slot="owner-today"]')).toBeVisible();
    await expect(page.locator('[data-slot="today-dates-card"]')).toHaveCount(0);
  });
});
