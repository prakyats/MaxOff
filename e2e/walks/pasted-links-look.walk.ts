import { expect, type Page, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { test } from "./as-role";
import { HANDED_IN, RUN_BY_ADMIN } from "./pasted-links";
import { find, place, press, shot } from "./task-steps";

/**
 * What the walk of "Paste a Drive link" can show without anybody's link (`pasted-links.walk.ts` needs two), on the
 * tasks `pasted-links-items.walk.ts` leaves, which it hands back as it found them: the ways each role has, what isn't
 * a Drive link, a folder nobody can open, Settings and the help. The folder's id is made up, so Google itself is asked
 * and knows nothing of it. Nothing is copied, so no copier has to run.
 */
test.describe.configure({ mode: "serial" });
const NOBODYS = `https://drive.google.com/drive/folders/1${"MaxOffWalkNoSuchFolder".padEnd(32, "0")}`;

const asked = (page: Page) => page.locator('[data-slot="uploads-choice"]');
const pasteBox = (page: Page) => page.locator('[data-slot="uploads-paste"]');
const box = (page: Page) => page.getByLabel("Drive link", { exact: true });
const row = (page: Page) => place(page).locator('[data-slot="uploads-drive-link"]');

const on = async (page: Page, info: TestInfo, title: string) =>
  expect(await find(page, info, title), `"${title}" is there: run pasted-links-items first`).toBe(
    true,
  );
async function ways(page: Page, info: TestInfo, names: readonly string[]): Promise<void> {
  await press(info, place(page).locator('[data-slot="uploads-button"]'));
  await expect(asked(page).locator('[data-slot="uploads-way"]')).toHaveCount(names.length);
  for (const name of names)
    await expect(asked(page).getByRole("button", { name }).first()).toBeVisible();
  await shot(page, info, `${names.length}-ways`);
}
const close = async (page: Page, info: TestInfo) => {
  await press(info, asked(page).getByRole("button", { name: "Close" }));
  await expect(asked(page)).toBeHidden();
};

test.describe("as the test Crew member", () => {
  test.use({ role: "staff" });

  test("two ways; what isn't a link; a folder nobody can open, taken out again", async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await on(page, info, HANDED_IN);
    await expect(place(page)).toContainText("Upload your files, or paste a Drive link.");
    await ways(page, info, ["Upload files", "Paste a Drive link"]);
    await press(info, asked(page).getByRole("button", { name: "Paste a Drive link" }));
    await box(page).fill("https://example.com");
    await expect(pasteBox(page).getByRole("alert")).toContainText(
      "This isn't a Google Drive link.",
    );
    await box(page).fill(NOBODYS);
    await expect(pasteBox(page)).toContainText("This link is private", { timeout: 30_000 });
    for (const name of ["Ask the sender", "Check again"])
      await expect(pasteBox(page).getByRole("button", { name })).toBeVisible();
    await shot(page, info, "private");
    await press(info, pasteBox(page).getByRole("button", { name: "Take this link out" }));
    await expect(box(page)).toHaveValue("");
    await close(page, info);
    await expect(row(page)).toHaveCount(0);
    await expect(place(page)).toContainText("Upload your files, or paste a Drive link.");
  });
});

test.describe("as the test Admin", () => {
  test.use({ role: "admin" });

  test("three ways, on a task they run", async ({ page }, info) => {
    await on(page, info, RUN_BY_ADMIN);
    await ways(page, info, ["Upload files", "Create an upload link", "Paste a Drive link"]);
    await close(page, info);
  });
});

test.describe("as the Owner", () => {
  test.use({ role: "owner" });

  test("isn't offered to paste where they aren't on it; Settings; the help", async ({
    page,
  }, info) => {
    await on(page, info, RUN_BY_ADMIN);
    await expect(place(page).locator('[data-slot="uploads-button"]')).toHaveText(
      "Create an upload link",
    );
    await expect(place(page)).not.toContainText("paste a Drive link");
    // No picture: it shows a Google address.
    await page.goto("/settings/drive");
    await hydrated(page);
    await expect(page.getByRole("heading", { name: "Connected", exact: true })).toBeVisible();
    await expect(page.getByText("Missing or wrong")).toHaveCount(0);
    await page.goto("/me/guide");
    await hydrated(page);
    await page.getByRole("searchbox").fill("Drive link");
    await expect(page.getByText("Paste a Drive link", { exact: true }).first()).toBeVisible();
    await shot(page, info, "help");
  });
});
