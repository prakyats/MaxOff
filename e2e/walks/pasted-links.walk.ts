import { expect, type Page, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { test } from "./as-role";
import { HANDED_IN, OPEN, PRIVATE, RUN_BY_ADMIN } from "./pasted-links";
import { closePanel, find, panel, place, press, question, shot, status, step } from "./task-steps";

/**
 * The walk of "Paste a Drive link", step by step as its prompt has it (the numbers are its own), on the two
 * tasks `pasted-links-items.walk.ts` leaves: the Crew member, the Admin, the Owner. It uses them up. The two
 * links come from outside: WALK_LINK_OPEN is a folder with three pictures, open to anyone; WALK_LINK_PRIVATE
 * one with one picture, open to nobody until the address WALK_OPENS is asked (in the Owner's own walk a person
 * opens it by hand). Something must run the copier every minute: the Preview job `drive-copier`, or a loop.
 */
const { WALK_LINK_OPEN: LINK_1, WALK_LINK_PRIVATE: LINK_2, WALK_OPENS } = process.env;
test.describe.configure({ mode: "serial" });
test.beforeEach(() => {
  test.setTimeout(600_000);
  test.skip(!LINK_1 || !LINK_2 || !WALK_OPENS, "no links given (WALK_LINK_OPEN and the others)");
});

/** The copier looks once a minute, and the page reads a copy again every 10 seconds. */
const BY_ITSELF = { timeout: 200_000 };

const row = (page: Page, name: string | RegExp) =>
  place(page).locator('[data-slot="uploads-drive-link"]').filter({ hasText: name });
const wordOf = (page: Page, name: string | RegExp) =>
  row(page, name).locator('[data-slot="row-state"]');
const asked = (page: Page) => page.locator('[data-slot="uploads-choice"]');
const pasteBox = (page: Page) => page.locator('[data-slot="uploads-paste"]');
const box = (page: Page) => page.getByLabel("Drive link", { exact: true });
const found = (page: Page) => pasteBox(page).locator('[data-slot="uploads-found"]');
const startCopy = (page: Page) => pasteBox(page).locator('[data-slot="uploads-start-copy"]');
const toast = (page: Page, words: string) =>
  page.locator("[data-sonner-toast]", { hasText: words }).first();
const doneDialog = (page: Page) => page.locator('[data-slot="task-done-dialog"]');

const on = async (page: Page, info: TestInfo, title: string) =>
  expect(await find(page, info, title), `"${title}" is there: run pasted-links-items first`).toBe(
    true,
  );

/** Uploads (or Add more), and the way named "Paste a Drive link". */
async function openPaste(page: Page, info: TestInfo, ways: number): Promise<void> {
  await press(info, place(page).locator('[data-slot="uploads-button"]'));
  await expect(asked(page).locator('[data-slot="uploads-way"]')).toHaveCount(ways);
  await shot(page, info, `${ways}-ways`);
  await press(info, asked(page).getByRole("button", { name: "Paste a Drive link" }));
  await expect(box(page)).toBeVisible();
}

/** The open folder, looked at, ticked and on its way. */
async function copyOpen(page: Page, info: TestInfo): Promise<void> {
  await box(page).fill(LINK_1!);
  await expect(found(page)).toContainText(OPEN, { timeout: 30_000 });
  await expect(found(page)).toContainText("3 files");
  await expect(startCopy(page)).toHaveText("Copy 3 files");
  await expect(startCopy(page)).toBeDisabled();
  await press(info, pasteBox(page).getByLabel("All files are in this folder"));
  await shot(page, info, "found");
  await press(info, startCopy(page));
  await expect(toast(page, "Copying 3 files. You can close MaxOff.")).toBeVisible();
  await expect(asked(page)).toBeHidden();
}

test.describe("as the test Crew member", () => {
  test.use({ role: "staff" });

  test("two links pasted, one left out and put back, and handed in", async ({ page }, info) => {
    await test.step("1. two ways", async () => {
      await on(page, info, HANDED_IN);
      await expect(place(page)).toContainText("Upload your files, or paste a Drive link.");
      await shot(page, info, "01-empty");
      await openPaste(page, info, 2);
    });
    await test.step("2. the folder looked at, ticked, and copying", async () => {
      await copyOpen(page, info);
      await expect(wordOf(page, OPEN)).toHaveText("0 of 3 copied");
      await shot(page, info, "02-copying");
    });
    await test.step("3. Mark done waits for it", async () => {
      await press(info, step(page, /^Mark done/));
      await expect(doneDialog(page).getByRole("status")).toHaveText(
        `${OPEN} is still copying. Wait for it, or leave it out.`,
      );
      await shot(page, info, "03-waits");
      await press(info, doneDialog(page).getByRole("button", { name: "Cancel" }));
      await expect(doneDialog(page)).toBeHidden();
    });
    await test.step("4. in Drive, by itself", async () => {
      await expect(wordOf(page, OPEN)).toHaveText("3 files · In Drive", BY_ITSELF);
      await shot(page, info, "04-in-drive");
    });
    await test.step("5. what isn't a Drive link", async () => {
      await openPaste(page, info, 2);
      await box(page).fill("https://example.com");
      await expect(pasteBox(page).getByRole("alert")).toContainText(
        "This isn't a Google Drive link.",
      );
      await shot(page, info, "05-not-a-link");
    });
    await test.step("6. a private one", async () => {
      await box(page).fill(LINK_2!);
      await expect(found(page)).toContainText("This link is private", { timeout: 30_000 });
      await expect(pasteBox(page)).not.toContainText(PRIVATE);
      for (const name of ["Ask the sender", "Check again"])
        await expect(pasteBox(page).getByRole("button", { name })).toBeVisible();
      await shot(page, info, "06-private");
      await press(info, asked(page).getByRole("button", { name: "Close" }));
      await expect(asked(page)).toBeHidden();
      await expect(wordOf(page, "Private")).toHaveText("Private");
    });
    await test.step("7. opened, checked again, copied", async () => {
      await fetch(WALK_OPENS!);
      await press(info, row(page, "Private").locator("button.pressable-row"));
      await press(info, panel(page).getByRole("button", { name: "Check again" }));
      await expect(panel(page)).toContainText(PRIVATE, { timeout: 30_000 });
      await expect(panel(page)).toContainText("Not copied yet");
      await shot(page, info, "07-opened");
      await press(info, panel(page).getByRole("button", { name: "Copy the files" }));
      await expect(found(page)).toContainText("1 file");
      await press(info, pasteBox(page).getByLabel("All files are in this folder"));
      await press(info, startCopy(page));
      await expect(asked(page)).toBeHidden();
      // The window lay over the panel: it is there again.
      await expect(panel(page)).toBeVisible();
      await closePanel(page);
      await expect(wordOf(page, PRIVATE)).toHaveText("1 file · In Drive", BY_ITSELF);
    });
    await test.step("8. left out, and put back", async () => {
      await press(info, row(page, PRIVATE).getByRole("button", { name: `Leave out ${PRIVATE}` }));
      await expect(question(page)).toContainText("What was copied goes to Drive's trash.");
      await shot(page, info, "08-question");
      await press(info, question(page).getByRole("button", { name: "Leave it out" }));
      await expect(row(page, PRIVATE)).toHaveCount(0);
      const back = toast(page, `${PRIVATE} left out`).getByRole("button", { name: "Put back" });
      await expect(back).toBeVisible({ timeout: 30_000 });
      await press(info, back);
      await expect(wordOf(page, PRIVATE)).toHaveText("1 file · In Drive", BY_ITSELF);
      await shot(page, info, "08-back");
    });
    await test.step("9. Mark done", async () => {
      await press(info, step(page, /^Mark done/));
      await expect(doneDialog(page)).toContainText("4 files");
      await expect(doneDialog(page).getByRole("status")).toHaveCount(0, { timeout: 30_000 });
      await expect(doneDialog(page).getByLabel("Why is it late?")).toHaveCount(0);
      await shot(page, info, "09-mark-done");
      await press(info, doneDialog(page).getByRole("button", { name: /^Mark done/ }));
      await expect(status(page)).toHaveText("Waiting for check");
      await shot(page, info, "09-handed-in");
    });
  });
});

test.describe("as the test Admin", () => {
  test.use({ role: "admin" });

  test("looks at it, pastes a link on a task they run, and approves the first", async ({
    page,
  }, info) => {
    await test.step("10. one line each, and into Drive", async () => {
      await on(page, info, HANDED_IN);
      for (const name of [OPEN, PRIVATE]) await expect(row(page, name)).toHaveCount(1);
      await shot(page, info, "10-to-check");
      await press(info, row(page, OPEN).locator("button.pressable-row"));
      await expect(panel(page)).toContainText("3 files · ");
      await expect(
        panel(page).getByRole("link", { name: `Open ${OPEN} in Drive` }),
      ).toHaveAttribute("href", /^https:\/\/drive\.google\.com\//);
      await shot(page, info, "10-panel");
      await closePanel(page);
    });
    await test.step("11. three ways, on a task they aren't on", async () => {
      await on(page, info, RUN_BY_ADMIN);
      await openPaste(page, info, 3);
      await copyOpen(page, info);
      // Theirs to look at, not to do: a quiet word, and ↗ once it is in, as on a file.
      await expect(wordOf(page, OPEN)).toHaveText("Copying");
      await expect(
        row(page, OPEN).getByRole("link", { name: `Open ${OPEN} in Drive` }),
      ).toBeVisible(BY_ITSELF);
      await expect(wordOf(page, OPEN)).toHaveCount(0);
      await shot(page, info, "11-in-drive");
    });
    await test.step("12. approved: on to the Owner", async () => {
      await on(page, info, HANDED_IN);
      await press(info, step(page, "Approve"));
      await press(info, page.getByRole("button", { name: "Approve task" }));
      await expect(status(page)).toHaveText("Checked");
      await shot(page, info, "12-approved");
    });
  });
});

test.describe("as the Owner", () => {
  test.use({ role: "owner" });

  test("sees both in Approvals, sends it back, isn't offered to paste, and reads the help", async ({
    page,
  }, info) => {
    await test.step("13. in Approvals' panel, one line each", async () => {
      await page.goto("/approvals");
      await hydrated(page);
      await press(
        info,
        page
          .locator('main [data-slot="approval-row"]')
          .filter({ hasText: HANDED_IN })
          .locator('[data-slot="approval-row-open"]'),
      );
      const files = page.locator('[data-slot="review-files"]:visible');
      await expect(files.getByRole("heading")).toHaveText("Files · 4");
      const lines = files.locator('[data-slot="review-drive-link"]');
      await expect(lines).toHaveCount(2);
      for (const [name, many] of [
        [OPEN, "3 files"],
        [PRIVATE, "1 file"],
      ] as const) {
        const line = lines.filter({ hasText: name });
        await expect(line).toContainText(many);
        await expect(line.getByRole("link")).toHaveAttribute(
          "href",
          /^https:\/\/drive\.google\.com\//,
        );
      }
      await shot(page, info, "13-approvals-panel");
    });
    await test.step("14. sent back from the task, with the folder ticked", async () => {
      await on(page, info, HANDED_IN);
      await press(info, step(page, "Request changes"));
      const sheet = page.getByRole("dialog", { name: "Request changes" });
      await press(info, sheet.getByLabel(`v1 - ${OPEN}`));
      await sheet.getByLabel("What needs to change?").fill("Grade it warmer.");
      await shot(page, info, "14-request-changes");
      await press(info, sheet.getByRole("button", { name: "Request changes" }));
      await expect(status(page)).toHaveText("Changes requested");
    });
    await test.step("15. the pasted link, no ✕, one way of their own", async () => {
      await on(page, info, RUN_BY_ADMIN);
      await expect(row(page, OPEN)).toHaveCount(1);
      await expect(place(page).getByRole("button", { name: /^Leave out/ })).toHaveCount(0);
      await expect(place(page).locator('[data-slot="uploads-button"]')).toHaveText(
        "Create an upload link",
      );
      await shot(page, info, "15-owner");
    });
    await test.step("16. Settings: connected, nothing missing", async () => {
      await page.goto("/settings/drive");
      await hydrated(page);
      await expect(page.getByText("Connected", { exact: true }).first()).toBeVisible();
      await expect(page.getByText("Missing or wrong")).toHaveCount(0);
      // No picture: it shows a Google address.
    });
    await test.step("17. the help", async () => {
      await page.goto("/me/guide");
      await hydrated(page);
      await page.getByRole("searchbox").fill("Drive link");
      const topic = page.getByText("Paste a Drive link", { exact: true }).first();
      await expect(topic).toBeVisible();
      await shot(page, info, "17-help");
    });
  });
});

test.describe("as the test Crew member, sent back", () => {
  test.use({ role: "staff" });

  test("reads why, and what went before", async ({ page }, info) => {
    await on(page, info, HANDED_IN);
    await expect(place(page)).toContainText("Grade it warmer.");
    await expect(place(page)).toContainText(`Redo: v1 - ${OPEN}`);
    await press(info, place(page).locator('[data-slot="uploads-version"]').getByRole("button"));
    await expect(page.locator('[data-slot="uploads-earlier"]')).toContainText(OPEN);
    await shot(page, info, "18-sent-back");
  });
});
