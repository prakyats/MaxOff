import { type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  expectBackStack,
  hydrated,
  openMyProfile,
  pageHeader,
  runInstalled,
  signIn,
  storageStateFor,
} from "./helpers";

/**
 * The edit pattern (ARCHITECTURE §14.1, §14.2 f, task 2.9): read-only by default, explicit
 * Edit, Save disabled until something changed, a confirmation that names each change, and
 * "Discard changes?" on every way out — Cancel, the back gesture, an in-app link, Sign out.
 *
 * Each project owns its people (`profile-<project>@`, `memberedit-<project>@`, seeded in 2.9) and
 * every test puts the values back, so projects never race and the spec re-runs without a reset.
 * Phones run installed, where back is the system gesture.
 */
const PASSWORD = "profile-local-password";
const profilePerson = (info: TestInfo) => ({
  email: `profile-${info.project.name}@maxoff.local`,
  name: `Test Profile (${info.project.name})`,
});
const memberEditName = (info: TestInfo) => `Test Member Edit (${info.project.name})`;

const record = (page: Page) => page.locator('[data-slot="editable-record"]');
const editButton = (page: Page) => page.getByRole("button", { name: "Edit profile" });
const saveButton = (page: Page) => record(page).getByRole("button", { name: "Save" });
const confirmation = (page: Page) => page.getByRole("alertdialog", { name: "Save these changes?" });
const discardDialog = (page: Page) => page.getByRole("alertdialog", { name: "Discard changes?" });
const phoneValue = (page: Page) =>
  record(page).locator('[data-slot="record-value"]', { hasText: "Phone" }).locator("dd");

const profileSheet = (page: Page) => page.getByRole("dialog", { name: "Your profile" });

/**
 * The profile on Me: in the sheet its first row opens (v7.5), or on the page itself for the welcome
 * (`?welcome=1`), where the tabs and Sign out stay in reach while editing.
 */
async function openMe(
  page: Page,
  isMobile: boolean,
  info: TestInfo,
  { welcome = false }: { welcome?: boolean } = {},
) {
  if (isMobile) await runInstalled(page);
  const person = profilePerson(info);
  await signIn(page, person.email, PASSWORD);
  // A real entry beneath /me, so "back leaves /me" is observable.
  await page.goto("/my-day");
  await expect(pageHeader(page)).toBeVisible();
  await page.goto(welcome ? "/me?welcome=1" : "/me");
  await hydrated(page);
  if (!welcome) await openMyProfile(page);
  await expect(editButton(page)).toBeVisible();
}

/** Every way out backed its entry out: one back closes the sheet, the next leaves /me. */
async function backLeavesMe(page: Page) {
  await page.goBack();
  await expect(profileSheet(page)).toBeHidden();
  await expect(page).toHaveURL(/\/me$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/my-day$/);
}

/** Saves `phone` through the whole pattern: Edit, type, Save, confirm. */
async function savePhone(page: Page, phone: string, line: string) {
  await editButton(page).click();
  await page.getByLabel("Phone").fill(phone);
  await saveButton(page).click();
  await expect(confirmation(page)).toContainText(line);
  await confirmation(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await expect(editButton(page)).toBeVisible();
}

test.describe("/me: the profile is read-only first and edited deliberately", () => {
  test("Save waits for a real change, and the confirmation names it", async ({
    page,
    isMobile,
  }, info) => {
    await openMe(page, isMobile, info);
    // Read-only first: values, no inputs.
    await expect(record(page).getByRole("textbox")).toHaveCount(0);
    await expect(record(page)).toContainText(profilePerson(info).name);
    await expect(phoneValue(page)).toHaveText("Not added");

    await editButton(page).click();
    await expect(saveButton(page)).toBeDisabled();
    await page.getByLabel("Phone").fill("98450 12345");
    await expect(saveButton(page)).toBeEnabled();
    // Typing it back is no change.
    await page.getByLabel("Phone").fill("");
    await expect(saveButton(page)).toBeDisabled();
    // Keep editing from the confirmation returns to the fields, as typed.
    await page.getByLabel("Phone").fill("98450 12345");
    await saveButton(page).click();
    await expect(confirmation(page)).toContainText("Your phone number will be set to 98450 12345.");
    await confirmation(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByLabel("Phone")).toHaveValue("98450 12345");

    await saveButton(page).click();
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();
    await expect(phoneValue(page)).toHaveText("98450 12345");
    // The reloaded page answers a tap only once hydrated (main CI run 37792867778: Edit before
    // hydration did nothing, and "Phone" was never a field): `openMyProfile` waits for it.
    await page.reload();
    await openMyProfile(page);
    await expect(phoneValue(page)).toHaveText("98450 12345");

    // Put it back: a removal is named as one.
    await savePhone(page, "", "Your phone number will be removed.");
    await expect(phoneValue(page)).toHaveText("Not added");
  });

  test("back: nothing changed leaves edit mode; changes ask first; no spare entries", async ({
    page,
    isMobile,
  }, info) => {
    await openMe(page, isMobile, info);
    const name = profilePerson(info).name;

    // Nothing changed: one back leaves edit mode, the page stays.
    await editButton(page).click();
    await page.goBack();
    await expect(editButton(page)).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);

    // Changes: back asks; back again keeps editing; Discard puts the old value back.
    await editButton(page).click();
    await page.getByLabel("Full name").fill(`${name} typo`);
    await page.goBack();
    await expect(discardDialog(page)).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);
    await page.goBack();
    await expect(discardDialog(page)).toBeHidden();
    await expect(page.getByLabel("Full name")).toHaveValue(`${name} typo`);
    await page.goBack();
    await discardDialog(page).getByRole("button", { name: "Discard changes" }).click();
    await expect(editButton(page)).toBeVisible();
    await expect(record(page)).toContainText(name);

    // Cancel with nothing changed goes straight back to read mode.
    await editButton(page).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(editButton(page)).toBeVisible();

    await backLeavesMe(page);
  });

  test("a link while editing asks first, and Discard follows it", async ({
    page,
    isMobile,
  }, info) => {
    await openMe(page, isMobile, info, { welcome: true });
    await editButton(page).click();
    await page.getByLabel("Full name").fill("Someone Else");

    const myDay = page.getByRole("link", { name: "My Day" }).filter({ visible: true }).first();
    await myDay.click();
    await expect(discardDialog(page)).toBeVisible();
    await discardDialog(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/\/me\?welcome=1$/);
    await expect(page.getByLabel("Full name")).toHaveValue("Someone Else");

    await myDay.click();
    await discardDialog(page).getByRole("button", { name: "Discard changes" }).click();
    await expect(page).toHaveURL(/\/my-day$/);
    // Nothing was saved.
    await page.goto("/me");
    await expect(page.locator('[data-slot="me-identity"]')).toContainText(profilePerson(info).name);
  });

  test("closing the sheet asks first when something was typed, and leaves no spare entry", async ({
    page,
    isMobile,
  }, info) => {
    await openMe(page, isMobile, info);
    const close = profileSheet(page).getByRole("button", { name: "Close" });
    // Nothing typed: the ✕, or a tap beside the sheet, closes it and the edit with it, and one back leaves Me.
    for (const leave of [() => close.click(), () => page.mouse.click(5, 5)]) {
      await editButton(page).click();
      await leave();
      await expect(profileSheet(page)).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(/\/my-day$/);
      await page.goForward();
      await expect(page).toHaveURL(/\/me$/);
      await openMyProfile(page);
    }

    await editButton(page).click();
    await page.getByLabel("Full name").fill("Someone Else");
    await close.click();
    await expect(discardDialog(page)).toBeVisible();
    await discardDialog(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByLabel("Full name")).toHaveValue("Someone Else");
    await close.click();
    await discardDialog(page).getByRole("button", { name: "Discard changes" }).click();
    await expect(profileSheet(page)).toBeHidden();
    await expect(page.locator('[data-slot="me-identity"]')).toContainText(profilePerson(info).name);
    await page.goBack();
    await expect(page).toHaveURL(/\/my-day$/);
  });

  test("Sign out while editing warns that the changes will be lost", async ({
    page,
    isMobile,
  }, info) => {
    await openMe(page, isMobile, info, { welcome: true });
    await editButton(page).click();
    await page.getByLabel("Full name").fill("Someone Else");
    await page.getByRole("button", { name: "Sign out" }).click();
    const logout = page.getByRole("alertdialog", { name: "Sign out of this device?" });
    await expect(logout.locator('[data-slot="logout-unsaved"]')).toHaveText(
      "Your unsaved changes will be lost.",
    );
    await logout.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Full name")).toHaveValue("Someone Else");
  });
});

test.describe("A person's page: the Owner's edit of a member names the change (3.4)", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** The person's page, from People: the table's name link or the phone card. */
  async function openPerson(page: Page, isMobile: boolean, name: string) {
    if (isMobile) await runInstalled(page);
    await page.goto("/people");
    await hydrated(page);
    if (isMobile) {
      const card = page.locator('[data-slot="data-card"]', { hasText: name });
      await card.locator('[data-slot="data-card-link"]').click();
    } else {
      await page.getByRole("link", { name, exact: true }).click();
    }
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    await expect(pageHeader(page)).toContainText(name);
    await hydrated(page);
  }

  async function changeRole(page: Page, name: string, from: string, to: string) {
    // The header's ⋯ holds Edit (owner decision 2026-09-25); it starts the Profile's edit mode.
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const save = record(page).locator('[data-slot="save-record"]');
    await expect(save).toBeDisabled();
    await page.getByLabel("Role").click();
    await page.getByRole("option", { name: to }).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect(confirmation(page)).toContainText(
      `${name}'s role will change from ${from} to ${to}.`,
    );
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    // The test saves twice in a row, so the first "Saved" toast may still be up when the second
    // arrives: take the newest. The record below is what proves this save.
    await expect(page.getByText("Saved", { exact: true }).last()).toBeVisible();
    await expect(record(page).locator('[data-slot="edit-record"]')).toBeVisible();
    await expect(record(page)).toContainText(to);
  }

  test("a role change is confirmed in the person's name", async ({ page, isMobile }, info) => {
    const name = memberEditName(info);
    await openPerson(page, isMobile, name);
    // Read-only first: the values, no inputs.
    await expect(record(page).getByRole("textbox")).toHaveCount(0);
    await changeRole(page, name, "Crew", "Admin");
    // Put it back, through the same confirmation.
    await changeRole(page, name, "Admin", "Crew");
  });

  test("back leaves edit mode, then the page; with a change it asks first", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the back gesture is the installed phone's");
    const name = memberEditName(info);
    await openPerson(page, isMobile, name);
    await record(page).locator('[data-slot="edit-record"]').click();
    await page.getByLabel("Full name").fill(`${name} changed`);
    await page.goBack();
    await expect(discardDialog(page)).toBeVisible();
    // Back on the dialog keeps editing (it is the top layer, §14.2 a).
    await page.goBack();
    await expect(discardDialog(page)).toBeHidden();
    await expect(page.getByLabel("Full name")).toHaveValue(`${name} changed`);
    await record(page).getByRole("button", { name: "Cancel" }).click();
    await discardDialog(page).getByRole("button", { name: "Discard changes" }).click();
    await expect(record(page).locator('[data-slot="edit-record"]')).toBeVisible();
    await expectBackStack(page, [{ url: /\/people$/ }]);
  });
});

test.describe("People cards on a phone (kickoff 3: every member has a page)", () => {
  test.skip(({ isMobile }) => !isMobile, "cards are the phone layout");

  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("a person's card opens their page; ⋯ opens the sheet with the actions", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/people");
      await hydrated(page);
      const card = page.locator('[data-slot="data-card"]', { hasText: "Local Staff" });

      await card.getByRole("button", { name: "More for Local Staff" }).click();
      const sheet = page.locator('[data-slot="detail-sheet"]');
      await expect(sheet.getByRole("link", { name: "Edit" })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Deactivate" })).toBeVisible();
      // The redundant "Attendance & leave" row is gone (kickoff 3): the card opens the page.
      await expect(sheet.getByRole("link", { name: "Attendance & leave" })).toHaveCount(0);
      await page.goBack();
      await expect(sheet).toBeHidden();

      await card.locator('[data-slot="data-card-link"]').click();
      await expect(page).toHaveURL(/\/people\/[^/]+$/);
      await expect(pageHeader(page)).toContainText("Local Staff");
      // The Owner gets the history tabs; each is a view, so one back still leaves.
      const tabs = page.locator('[data-slot="person-tabs"]');
      await tabs.getByRole("link", { name: "Leave" }).click();
      await expect(page).toHaveURL(/\/people\/[^/]+\/leave$/);
      await tabs.getByRole("link", { name: "Attendance" }).click();
      await expect(page).toHaveURL(/\/people\/[^/]+\/attendance$/);
      await expectBackStack(page, [{ url: /\/people$/ }]);
    });

    test("their own card has no person page, so it opens the sheet", async ({ page }) => {
      await page.goto("/people");
      await hydrated(page);
      const own = page.locator('[data-slot="data-card"]').first();
      await expect(own.locator('[data-slot="data-card-link"]')).toHaveCount(0);
      await own.click();
      await expect(page.locator('[data-slot="detail-sheet"]')).toBeVisible();
    });
  });

  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("cards open the person's Profile, read-only, with no history tabs", async ({ page }) => {
      await runInstalled(page);
      await page.goto("/people");
      await hydrated(page);
      await page
        .locator('[data-slot="data-card"]', { hasText: "Local Staff" })
        .locator('[data-slot="data-card-link"]')
        .click();
      await expect(page).toHaveURL(/\/people\/[^/]+$/);
      // The title says the name; the card says the rest once (owner 23 Dec 2026).
      await expect(pageHeader(page)).toContainText("Local Staff");
      await expect(record(page)).toContainText("Crew");
      await expect(record(page).locator('[data-slot="edit-record"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="person-tabs"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="person-menu"]')).toHaveCount(0);
      await expectBackStack(page, [{ url: /\/people$/ }]);
    });
  });
});

/**
 * From `md` up an action row is the last row of its card or dialog, not a bar: no background
 * band, no border, not fixed, buttons right-aligned in DOM order (Cancel, then the action). The
 * owner found a page-coloured band inside the /me card on desktop (2.9 review, 2026-09-26); the
 * fix is in the shared `StickyActions` and `MODAL_FOOTER`, so both are checked here.
 */
async function expectPlainRow(row: ReturnType<Page["locator"]>, cancel: string, action: string) {
  const look = await row.evaluate((element) => {
    const style = getComputedStyle(element);
    const buttons = [...element.querySelectorAll("button")].map((button) => ({
      text: button.textContent?.trim() ?? "",
      right: button.getBoundingClientRect().right,
    }));
    return {
      background: style.backgroundColor,
      border: style.borderTopWidth,
      position: style.position,
      rowRight: element.getBoundingClientRect().right,
      buttons,
    };
  });
  expect(look.background).toBe("rgba(0, 0, 0, 0)");
  expect(look.border).toBe("0px");
  expect(look.position).toBe("static");
  expect(look.buttons.map((button) => button.text)).toEqual([cancel, action]);
  // Right-aligned: the action ends where the row ends.
  expect(Math.abs(look.buttons[1]!.right - look.rowRight)).toBeLessThanOrEqual(1);
}

test.describe("keys (owner's note 2026-10-08, ARCHITECTURE §14.3)", () => {
  test("a laptop: Edit focuses the first field; Enter opens the confirmation; Escape is Cancel, asking first when changed", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(isMobile, "a laptop's keys; the phone case is next");
    await openMe(page, isMobile, info);
    const name = profilePerson(info).name;

    // Nothing changed: Escape leaves edit mode and backs its entry out.
    await editButton(page).click();
    await expect(page.getByLabel("Full name")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editButton(page)).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);

    // Changed: Escape asks "Discard changes?"; Escape there keeps editing, as typed.
    await editButton(page).click();
    await page.getByLabel("Full name").fill(`${name} typo`);
    await page.keyboard.press("Escape");
    await expect(discardDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(discardDialog(page)).toBeHidden();
    await expect(page.getByLabel("Full name")).toHaveValue(`${name} typo`);

    // Enter in a one-line field submits the form: the named confirmation, never a direct save.
    await page.getByLabel("Full name").press("Enter");
    await expect(confirmation(page)).toContainText(`${name} typo`);
    await page.keyboard.press("Escape");
    await expect(confirmation(page)).toBeHidden();
    await expect(page.getByLabel("Full name")).toHaveValue(`${name} typo`);

    await page.keyboard.press("Escape");
    await discardDialog(page).getByRole("button", { name: "Discard changes" }).click();
    await expect(editButton(page)).toBeVisible();
    await expect(record(page)).toContainText(name);
    await expect(record(page)).not.toContainText(`${name} typo`);

    await backLeavesMe(page);
  });

  test("touch: Edit opens no keyboard (no field takes focus by itself)", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the touch case");
    await openMe(page, isMobile, info);
    await editButton(page).click();
    await expect(page.getByLabel("Full name")).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
    const focused = await page.evaluate(
      () => document.activeElement?.matches('input, textarea, select, [role="combobox"]') ?? false,
    );
    expect(focused, "no field is focused on touch").toBe(false);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(editButton(page)).toBeVisible();
  });
});

test.describe("desktop: action rows have no band", () => {
  test.skip(({ isMobile }) => isMobile, "the phone keeps its sticky bar");

  test("the /me edit row and the Request leave footer", async ({ page }, info) => {
    await signIn(page, profilePerson(info).email, PASSWORD);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/me");
      await openMyProfile(page);
      await editButton(page).click();
      await expectPlainRow(page.locator('[data-slot="sticky-actions"]'), "Cancel", "Save");
      await page.getByRole("button", { name: "Cancel" }).click();

      await page.goto("/leave");
      await hydrated(page);
      await page.getByRole("button", { name: "Request leave" }).first().click();
      const dialog = page.getByRole("dialog", { name: "Request leave" });
      await expectPlainRow(
        dialog.locator('[data-slot="dialog-footer"]'),
        "Cancel",
        "Request leave",
      );
      await page.keyboard.press("Escape");
    }
  });
});
