import { type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  expectBackStack,
  hydrated,
  memberIdOf,
  pageHeader,
  pressRowIcon,
  removeClientFixture,
  removeFieldDefinitions,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * Settings → Custom fields (task 3.2, WORKFLOWS §4a, PERMISSIONS ¹ ²): the Owner defines global
 * client fields and project fields, edits, archives and restores them; an Admin sees the global
 * rows read-only and adds only a field scoped to their own client; the entity tabs are view
 * controls and the add sheet closes on back (ARCHITECTURE §14.2 a, d).
 *
 * Each project owns its keys and its client (`<project>` in the name), and every block cleans
 * up first, so projects never race and the spec re-runs without a reset.
 */
const suffix = (info: TestInfo) => info.project.name.replace(/[^a-z]/g, "_");
const keys = (info: TestInfo) => ({
  industry: `industry_${suffix(info)}`,
  tier: `tier_${suffix(info)}`,
  po: `po_number_${suffix(info)}`,
  shootDays: `shoot_days_${suffix(info)}`,
});
const clientName = (info: TestInfo) => `Custom Fields Co (${info.project.name})`;

const addDialog = (page: Page) => page.getByRole("dialog", { name: "Add a field" });
const OWNER_ADD_COPY = "A field for every client, or for one client only.";
const ADMIN_ADD_COPY =
  "A field for one of your clients. Fields for every client are added by the Owner.";

/**
 * The newest "Field added" toast. A test adds several fields in a row, and a toast lives longer
 * than the steps between two adds, so two can be on screen at once (CI run 36290240327);
 * Sonner prepends new toasts, so the first match is the one this add raised.
 */
const addedToast = (page: Page) => page.getByText("Field added", { exact: true }).first();
/** The entity tabs, apart from the sidebar's own "Clients" link. */
const tabs = (page: Page) => page.getByRole("navigation", { name: "Field entity" });
const row = (page: Page, key: string) =>
  page.locator(`[data-slot="field-definition"][data-key="${key}"]`);

async function openAdd(page: Page) {
  await page.getByRole("button", { name: "Add field" }).first().click();
  await expect(addDialog(page)).toBeVisible();
}

test.describe("Owner", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({}, info) => {
    const k = keys(info);
    await removeFieldDefinitions([k.industry, k.tier, k.po]);
  });

  test("adds, edits, archives and restores fields, per entity", async ({
    page,
    isMobile,
  }, info) => {
    // The row buttons are the desktop path; a phone keeps them behind the ⋯ sheet (1.4 shape).
    test.skip(Boolean(isMobile), "drives the desktop row controls");
    const k = keys(info);
    await page.goto("/settings/custom-fields");
    await expect(pageHeader(page)).toContainText("Custom fields");
    for (const tab of ["Clients", "Contacts", "Projects", "Deliverables", "Tasks"]) {
      await expect(tabs(page).getByRole("link", { name: tab, exact: true })).toBeVisible();
    }

    // A global text field: the key follows the label until typed by hand.
    await openAdd(page);
    await expect(addDialog(page).getByLabel("Applies to")).toBeVisible();
    await expect(addDialog(page)).toContainText(OWNER_ADD_COPY);
    // Admins read client fields, so money stays out of them (PRODUCT §4.16, phase 3 review).
    await expect(addDialog(page)).toContainText(
      "Admins can see this field. Amounts belong in project billing (Owner only).",
    );
    await addDialog(page)
      .getByLabel("Label")
      .fill(`Industry ${suffix(info)}`);
    await expect(addDialog(page).getByLabel("Key")).toHaveValue(k.industry);
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addedToast(page)).toBeVisible();
    await expect(row(page, k.industry)).toContainText(`Industry ${suffix(info)}`);
    await expect(row(page, k.industry)).toContainText("Text");

    // The same key again is refused with a field message.
    await openAdd(page);
    await addDialog(page)
      .getByLabel("Label")
      .fill(`Industry ${suffix(info)}`);
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addDialog(page)).toContainText("A field with this key already exists here.");
    await addDialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(addDialog(page)).toBeHidden();

    // A choice field needs options; a line without a key gets one from its label.
    await openAdd(page);
    await addDialog(page)
      .getByLabel("Label")
      .fill(`Tier ${suffix(info)}`);
    await addDialog(page).getByLabel("Type").click();
    await page.getByRole("option", { name: "Choice", exact: true }).click();
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addDialog(page)).toContainText("Add at least one option");
    await addDialog(page).getByLabel("Options").fill("Gold\ng2 | Silver");
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addedToast(page)).toBeVisible();
    await expect(row(page, k.tier)).toContainText("Choice");

    // Edit: the key is fixed, the label moves.
    await row(page, k.industry)
      .getByRole("button", { name: `Edit Industry ${suffix(info)}` })
      .click();
    const edit = page.getByRole("dialog", { name: `Edit Industry ${suffix(info)}` });
    await expect(edit.getByLabel("Key")).toBeDisabled();
    await edit.getByLabel("Label").fill(`Industry / sector ${suffix(info)}`);
    await edit.getByRole("button", { name: "Save field" }).click();
    await expect(page.getByText("Field saved")).toBeVisible();
    await expect(row(page, k.industry)).toContainText("Industry / sector");

    // Archive (D6), then Undo from its toast: never destroyed.
    await pressRowIcon(
      row(page, k.tier).getByRole("button", { name: `Archive Tier ${suffix(info)}` }),
    );
    await page
      .getByRole("button", { name: `Archive Tier ${suffix(info)}`, exact: true })
      .last()
      .click();
    const archived = page.locator("[data-sonner-toast]", {
      hasText: `Tier ${suffix(info)} archived`,
    });
    await expect(archived).toBeVisible();
    await expect(row(page, k.tier)).toHaveCount(0);
    // No Archived list (D6).
    await expect(page.locator('[data-slot="archived-field-definition"]')).toHaveCount(0);
    await archived.getByRole("button", { name: "Undo" }).click();
    await expect(row(page, k.tier)).toBeVisible();

    // Projects: Owner-only, no scope picker.
    await tabs(page).getByRole("link", { name: "Projects", exact: true }).click();
    await expect(page).toHaveURL(/entity=project/);
    await openAdd(page);
    await expect(addDialog(page).getByLabel("Applies to")).toHaveCount(0);
    await addDialog(page)
      .getByLabel("Label")
      .fill(`PO number ${suffix(info)}`);
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addedToast(page)).toBeVisible();
    await expect(row(page, k.po)).toBeVisible();
    await tabs(page).getByRole("link", { name: "Clients", exact: true }).click();
    await expect(row(page, k.po)).toHaveCount(0);
  });

  test("the tabs are view controls and the add sheet closes on back", async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await runInstalled(page);
    await page.goto("/settings");
    await hydrated(page);
    await expect(pageHeader(page)).toBeVisible();
    await page.getByRole("link", { name: "Custom fields", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/custom-fields$/);
    await hydrated(page);
    await tabs(page).getByRole("link", { name: "Contacts", exact: true }).click();
    await expect(page).toHaveURL(/entity=contact/);
    await tabs(page).getByRole("link", { name: "Projects", exact: true }).click();
    await expect(page).toHaveURL(/entity=project/);
    await openAdd(page);
    await expectBackStack(page, [
      { closes: addDialog(page), url: /entity=project/ },
      { url: /\/settings$/ },
    ]);
  });
  test("installed: the Edit sheet and the Archive confirmation close on back", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone behaviour");
    const key = `back_${suffix(info)}`;
    const label = `Back ${suffix(info)}`;
    await removeFieldDefinitions([key]);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceInsert("field_definitions", {
      org_id: org?.id,
      entity: "item",
      key,
      label,
      type: "text",
      position: "a0",
    });
    await runInstalled(page);
    await page.goto("/settings");
    await hydrated(page);
    await expect(pageHeader(page)).toBeVisible();
    await page.getByRole("link", { name: "Custom fields", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/custom-fields$/);
    await hydrated(page);
    await tabs(page).getByRole("link", { name: "Deliverables", exact: true }).click();
    await expect(page).toHaveURL(/entity=item/);
    const actions = row(page, key).getByRole("button", { name: `Actions for ${label}` });
    const sheet = page.locator('[data-slot="list-item-actions"]');

    // The row's ⋯ sheet is a layer.
    await actions.click();
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [{ closes: sheet, url: /entity=item/ }]);

    // It hands off to Edit and closes itself: back closes the Edit sheet and leaves the screen.
    await actions.click();
    await sheet.getByRole("button", { name: "Edit" }).click();
    const edit = page.getByRole("dialog", { name: `Edit ${label}` });
    await expect(edit).toBeVisible();
    await expect(sheet).toBeHidden();
    await expectBackStack(page, [{ closes: edit, url: /entity=item/ }]);

    await actions.click();
    await sheet.getByRole("button", { name: "Archive" }).click();
    const archive = page.getByRole("alertdialog", { name: `Archive ${label}?` });
    await expect(archive).toBeVisible();
    await expectBackStack(page, [{ closes: archive, url: /entity=item/ }]);
    // Nothing was archived, and the tabs added no history: one back leaves for Settings.
    await expect(row(page, key)).toBeVisible();
    await expectBackStack(page, [{ url: /\/settings$/ }]);
    await removeFieldDefinitions([key]);
  });
});

test.describe("Admin", () => {
  test.use({ storageState: storageStateFor("admin") });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({}, info) => {
    const k = keys(info);
    await removeFieldDefinitions([k.shootDays]);
    await removeClientFixture(clientName(info));
    await serviceInsert("clients", {
      name: clientName(info),
      admin_id: await memberIdOf(USERS.admin.email),
    });
  });

  test.afterAll(async ({}, info) => {
    await removeClientFixture(clientName(info));
  });

  test("defines fields for their own client only", async ({ page }, info) => {
    const k = keys(info);
    await page.goto("/settings/custom-fields");
    await expect(pageHeader(page)).toContainText("Custom fields");
    await expect(tabs(page).getByRole("link", { name: "Clients", exact: true })).toBeVisible();
    await expect(tabs(page).getByRole("link", { name: "Projects", exact: true })).toHaveCount(0);
    // Task fields are lists.manage's (PERMISSIONS ³, 4B): an Admin has the tab and may add one.
    await expect(tabs(page).getByRole("link", { name: "Tasks", exact: true })).toBeVisible();

    await openAdd(page);
    // No "Every client" for an Admin, and the sheet says why (owner's phone walk, 2026-09-30).
    await expect(addDialog(page)).toContainText(ADMIN_ADD_COPY);
    await expect(addDialog(page)).not.toContainText(OWNER_ADD_COPY);
    await addDialog(page).getByLabel("Applies to").click();
    await expect(page.getByRole("option", { name: "Every client" })).toHaveCount(0);
    await page.getByRole("option", { name: `${clientName(info)} only` }).click();
    await addDialog(page)
      .getByLabel("Label")
      .fill(`Shoot days ${suffix(info)}`);
    await addDialog(page).getByLabel("Type").click();
    await page.getByRole("option", { name: "Number", exact: true }).click();
    await addDialog(page).getByRole("button", { name: "Add field" }).click();
    await expect(addedToast(page)).toBeVisible();
    const group = page.locator('[data-slot="field-group"]', {
      hasText: `${clientName(info)} only`,
    });
    await expect(group.locator(`[data-key="${k.shootDays}"]`)).toContainText("Number");
    // A global row (the Owner's) offers no Edit or Archive to an Admin.
    const global = page.locator('[data-slot="field-group"]', { hasText: "Every client" });
    await expect(global.getByRole("button", { name: /^(Edit|Archive) / })).toHaveCount(0);
  });
});

/**
 * "Add a field for this client" at the bottom of a client's Edit form (owner's phone walk,
 * 2026-09-30): the same sheet, Applies to set to this client; the new field appears in the open
 * form at once, with what was typed kept, and the sheet's own submit never reaches the form
 * (no "Save these changes?"). Each role and project has its own client.
 */
const shortcutClient = (info: TestInfo, role: string) =>
  `Field Shortcut ${role} (${info.project.name})`;
const details = (page: Page) =>
  page.locator('[data-slot="editable-record"]', {
    has: page.getByRole("heading", { name: "Details", exact: true }),
  });
const saveConfirmation = (page: Page) =>
  page.getByRole("alertdialog", { name: "Save these changes?" });

async function seedShortcutClient(name: string, adminEmail?: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: adminEmail ? await memberIdOf(adminEmail) : null,
  });
  return row.id;
}

/** The client page, its Details in edit mode, and the city typed in (the form is dirty). */
async function editDetails(page: Page, id: string, name: string, city?: string) {
  await page.goto(`/clients/${id}`);
  await expect(pageHeader(page)).toContainText(name);
  await hydrated(page);
  await details(page).locator('[data-slot="edit-record"]').click();
  await expect(details(page).locator('[data-slot="save-record"]')).toBeVisible();
  if (city !== undefined) await details(page).getByLabel("City").fill(city);
}

/** Adds a text field from the Edit form and checks it lands in the open form. */
async function addFromForm(page: Page, label: string) {
  await addDialog(page).getByLabel("Label").fill(label);
  await addDialog(page).getByRole("button", { name: "Add field" }).click();
  await expect(addedToast(page)).toBeVisible();
  await expect(addDialog(page)).toBeHidden();
  await expect(details(page).getByLabel(label)).toBeVisible();
  // The sheet's submit stopped at the sheet: the form never asked to save.
  await expect(saveConfirmation(page)).toHaveCount(0);
  await expect(details(page).locator('[data-slot="save-record"]')).toBeVisible();
}

test.describe("Add a field from a client's Edit form: the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });
  let clientId = "";

  test.beforeAll(async ({}, info) => {
    clientId = await seedShortcutClient(shortcutClient(info, "Owner"));
  });
  test.afterAll(async ({}, info) => {
    await removeClientFixture(shortcutClient(info, "Owner"));
  });

  test("adds a field for this client; it appears in the open form, typed text kept", async ({
    page,
  }, info) => {
    const name = shortcutClient(info, "Owner");
    await editDetails(page, clientId, name, "Pune");
    await details(page).getByRole("button", { name: "Add a field for this client" }).click();
    await expect(addDialog(page)).toBeVisible();
    await expect(addDialog(page)).toContainText(OWNER_ADD_COPY);
    // Set to this client; the Owner may switch to every client.
    await expect(addDialog(page).getByLabel("Applies to")).toContainText(`${name} only`);
    await addDialog(page).getByLabel("Applies to").click();
    await expect(page.getByRole("option", { name: "Every client" })).toBeVisible();
    await page.getByRole("option", { name: `${name} only` }).click();
    await addFromForm(page, `Shoot location ${suffix(info)}`);
    await expect(details(page).getByLabel("City")).toHaveValue("Pune");
  });

  test("installed: back closes the sheet, then leaves the clean form", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone behaviour");
    await runInstalled(page);
    await editDetails(page, clientId, shortcutClient(info, "Owner"));
    await details(page).getByRole("button", { name: "Add a field for this client" }).click();
    await expect(addDialog(page)).toBeVisible();
    const url = new RegExp(`/clients/${clientId}$`);
    await expectBackStack(page, [
      { closes: addDialog(page), url },
      { closes: details(page).locator('[data-slot="save-record"]'), url },
    ]);
    await expect(details(page).locator('[data-slot="edit-record"]')).toBeVisible();
  });
});

test.describe("Add a field from a client's Edit form: an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });
  test.describe.configure({ mode: "serial" });
  let clientId = "";

  test.beforeAll(async ({}, info) => {
    clientId = await seedShortcutClient(shortcutClient(info, "Admin"), USERS.admin.email);
  });
  test.afterAll(async ({}, info) => {
    await removeClientFixture(shortcutClient(info, "Admin"));
  });

  test("adds a field for their own client only, never for every client", async ({ page }, info) => {
    const name = shortcutClient(info, "Admin");
    await editDetails(page, clientId, name, "Mysuru");
    await details(page).getByRole("button", { name: "Add a field for this client" }).click();
    await expect(addDialog(page)).toContainText(ADMIN_ADD_COPY);
    await addDialog(page).getByLabel("Applies to").click();
    await expect(page.getByRole("option", { name: "Every client" })).toHaveCount(0);
    await page.getByRole("option", { name: `${name} only` }).click();
    await addFromForm(page, `Venue ${suffix(info)}`);
    await expect(details(page).getByLabel("City")).toHaveValue("Mysuru");
  });
});
