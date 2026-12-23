import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import { chooseTaskType, closePeoplePicker, hydrated, openPeoplePicker } from "../helpers";
import { test } from "./as-role";
import { MARK, NOTE, PLACE, SENDER, TO_APPROVE, TO_SEND_BACK, TO_START } from "./owner-uploads";
import {
  choose,
  closePanel,
  crewMember,
  find,
  go,
  isPhone,
  onTask,
  panel,
  place,
  press,
  question,
  reason,
  shot,
  standing,
  status,
  step,
} from "./task-steps";
import {
  addFiles,
  fileRow,
  inDrive,
  leaveOut,
  makeLink,
  markDone,
  sendByLink,
  stopLink,
} from "./uploads-steps";

/**
 * The Owner's walk of the Uploads release, step by step as the prompt has it (the numbers are its own), on
 * the data `owner-uploads-items.walk.ts` leaves: the Owner and the Admin on a laptop, then the Crew member on
 * a phone. Each signs in once. It uses the data up: run the items walk again before the Owner's own.
 */
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.describe.configure({ mode: "serial" });
test.beforeEach(() => test.setTimeout(300_000));

const GUEST = "Walk Guest";
const OWN = `${MARK} · the Owner's shoot`;
const LOGO = "Take the logo off.";
const TOLD = "The boxes are at the store.";

const on = async (page: Page, info: TestInfo, title: string) =>
  expect(await find(page, info, title), `"${title}" is there: run owner-uploads-items first`).toBe(
    true,
  );
const chatLine = (page: Page, words: RegExp): Locator =>
  page.locator('[data-slot="task-panel-chat"]').getByText(words);
const row = (page: Page, slot: string) => place(page).locator(`[data-slot="${slot}"]`);

test.describe("as the Owner, on a laptop", () => {
  test.use({ role: "owner" });
  test.beforeEach(({}, info) => test.skip(isPhone(info), "on the laptop"));

  test("a task to decide on: everything on one screen, and sent back", async ({ page }, info) => {
    await test.step("1. the page's two sides", async () => {
      await on(page, info, TO_SEND_BACK);
      await expect(status(page)).toHaveText("Admin approved · needs you");
      await expect(page.locator('[data-slot="task-event"]')).toContainText(
        "Tomorrow · 11 am – 1 pm",
      );
      await expect(page.locator('[data-slot="task-place"]')).toContainText(PLACE);
      await expect(row(page, "uploads-file")).toHaveCount(5);
      await expect(
        row(page, "uploads-file").getByRole("link", { name: /^Open .+ in Drive$/ }),
      ).toHaveCount(5);
      await expect(row(page, "uploads-more")).toContainText("2 more files");
      await expect(row(page, "uploads-sender")).toContainText(SENDER);
      await expect(page.locator('[data-slot="task-hand-in-note"]')).toContainText(NOTE);
      await expect(page.locator('details[data-slot="task-stages"] summary')).toContainText(
        "2 of 3 done",
      );
      await expect(step(page, /./)).toHaveText(["Request changes", "Approve"]);
      for (const words of [/ noted the task · /, / started · /, / handed it in · /]) {
        await expect(chatLine(page, words)).toBeVisible();
      }
      await shot(page, info, "01-to-decide");
    });
    await test.step("2. the brief whole, the stages, and the thin line while scrolling", async () => {
      await press(info, page.getByRole("button", { name: "Show all" }));
      const stages = page.locator('details[data-slot="task-stages"]');
      await press(info, stages.locator("summary"));
      await expect(stages.locator('[data-slot="task-stage-line"]').first()).toContainText(
        /^Ticked by /,
      );
      await page.setViewportSize({ width: 1280, height: 640 });
      const side = page.locator('[data-slot="task-side"]');
      const before = (await side.boundingBox())!.y;
      await page.mouse.move(400, 400);
      await page.mouse.wheel(0, 2000);
      const line = page.locator('[data-slot="task-tabs-context"]');
      await expect(line).toBeVisible();
      await expect(line).toContainText(TO_SEND_BACK);
      expect((await side.boundingBox())!.y).toBeCloseTo(before, 0);
      await shot(page, info, "02-scrolled");
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.evaluate(() => scrollTo(0, 0));
    });
    await test.step("3. everything about the files, one tap in", async () => {
      await press(info, row(page, "uploads-more").getByRole("button"));
      await expect(panel(page)).toContainText("Handed in by ");
      await expect(page.getByRole("dialog", { name: "Uploads" })).toContainText(/8 files · /);
      await expect(panel(page)).toContainText("Upload link, stopped");
      const out = panel(page).locator('[data-slot="uploads-left-out-files"]');
      await expect(out).toContainText("v1 - shelf-2.jpg");
      await expect(out).toContainText("left out by ");
      await shot(page, info, "03-panel");
      await press(info, panel(page).getByRole("button", { name: new RegExp(`^${SENDER}`) }));
      const sheet = page.getByRole("dialog", { name: SENDER });
      await expect(sheet.getByRole("link", { name: /^Open .+ in Drive$/ })).toHaveCount(1);
      await shot(page, info, "03-sender");
      await page.goBack();
      await expect(sheet).toBeHidden();
      await closePanel(page);
      await onTask(page);
    });
    await test.step("4. Details and Chat take turns", async () => {
      await go(page, info, "details");
      await expect(page.locator('[data-slot="task-people"]')).toBeVisible();
      await expect(page.locator('[data-slot="task-panel-details"]')).toContainText("Approval");
      await shot(page, info, "04-details");
      await go(page, info, "chat");
    });
    await test.step("5. Request changes, with a file ticked", async () => {
      await press(info, step(page, "Request changes"));
      const asked = page.getByRole("dialog", { name: "Request changes" });
      await expect(asked.getByRole("checkbox")).toHaveCount(8);
      await asked.getByRole("checkbox").first().check();
      await asked.getByLabel("What needs to change?").fill(LOGO);
      await shot(page, info, "05-request-changes");
      await press(info, asked.getByRole("button", { name: "Request changes" }));
      await expect(status(page)).toHaveText("Changes requested");
      await expect(standing(page)).toHaveText(/^Back with .+$/);
      await expect(row(page, "uploads-version")).toContainText("Version 1");
    });
    await shot(page, info, "05-sent-back");
  });

  test("a second version: what went before, and approved", async ({ page }, info) => {
    await test.step("6. version 1 is whole, one tap in", async () => {
      await on(page, info, TO_APPROVE);
      await expect(place(page).getByRole("heading")).toContainText("v2");
      await expect(row(page, "uploads-version")).toContainText("Sent back");
      await press(info, row(page, "uploads-version").getByRole("button"));
      const before = page.locator('[data-slot="uploads-earlier"]');
      for (const words of [
        "Version 1",
        "2 files",
        "Ribbon is take two.",
        "Sent back by ",
        "gift-box-1.jpg",
      ]) {
        await expect(before).toContainText(words);
      }
      await shot(page, info, "06-version-1");
      await closePanel(page);
    });
    await test.step("7. Approve", async () => {
      await press(info, step(page, "Approve"));
      await expect(question(page)).toContainText(
        "This is the final approval: the task is complete.",
      );
      await press(info, question(page).getByRole("button", { name: "Approve task" }));
      await expect(status(page)).toHaveText("Completed");
      await expect(step(page, /./)).toHaveCount(0);
      await shot(page, info, "07-completed");
    });
  });

  test("a shoot of the Owner's own: an upload link, used and stopped", async ({ page }, info) => {
    await test.step("8. New task", async () => {
      await page.goto("/tasks");
      await hydrated(page);
      await press(info, page.getByRole("button", { name: "New task" }));
      const form = page.locator('[data-slot="task-form-dialog"]');
      await chooseTaskType(page, form, "Shoot / Site Visit");
      await form.getByLabel("Title").fill(OWN);
      await form.getByLabel("When", { exact: true }).fill(addISTDays(todayIST(), 1));
      await form.getByLabel("From", { exact: true }).fill("11:00");
      await form.getByLabel("To", { exact: true }).fill("13:00");
      await form.getByLabel("Where").fill(PLACE);
      const picker = await openPeoplePicker(page, form);
      await picker
        .locator(`[data-slot="picker-row"][data-member="${await crewMember()}"]`)
        .getByRole("checkbox")
        .check();
      await closePeoplePicker(page);
      await press(info, form.getByRole("button", { name: "Create task" }));
      await onTask(page);
      await expect(status(page)).toHaveText("To do");
      await expect(standing(page)).toHaveText(/^Waiting for .+ to note it$/);
      await expect(place(page)).toContainText("No files yet.");
      await shot(page, info, "08-made");
    });
    await test.step("9. the link, made, copied, and a photo sent by it", async () => {
      await expect(row(page, "uploads-button")).toHaveText("Create an upload link");
      await sendByLink(page, await makeLink(page, info, "owner"), GUEST);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(row(page, "uploads-sender")).toContainText(GUEST, { timeout: 60_000 });
      await shot(page, info, "09-sent");
    });
    await test.step("10. Stop link asks first, and tells", async () => {
      await stopLink(page, info);
      await expect(
        page.locator("[data-sonner-toast]", { hasText: / has been told\.$/ }),
      ).toBeVisible();
      await expect(row(page, "uploads-sender")).toContainText(GUEST);
      await expect(status(page)).toHaveText("To do");
      await shot(page, info, "10-stopped");
    });
    await test.step("11. ⋯: Add a stage is there, and the task is cancelled", async () => {
      await press(info, page.getByRole("button", { name: "Task actions" }));
      await expect(page.getByRole("menuitem", { name: "Add a stage" })).toBeVisible();
      await shot(page, info, "11-menu");
      await page.keyboard.press("Escape");
      await choose(page, info, "Cancel task");
      await reason(page, info, "Walk finished.", "Cancel task");
      await expect(status(page)).toHaveText("Cancelled");
    });
  });

  test("Settings and Help say the same", async ({ page }, info) => {
    await test.step("12. Takes files, and the help", async () => {
      await page.goto("/settings/task-types");
      await hydrated(page);
      await press(info, page.getByRole("button", { name: "Add task type" }));
      await expect(page.getByRole("dialog").getByText("Takes files")).toBeVisible();
      await shot(page, info, "12-takes-files");
      await page.keyboard.press("Escape");
      await page.goto("/me/guide#owner-handin-files");
      await expect(page.getByText("Open the files handed in").first()).toBeVisible();
      await shot(page, info, "12-help");
    });
  });
});

test.describe("as the test Admin, on a laptop", () => {
  test.use({ role: "admin" });
  test.beforeEach(({}, info) => test.skip(isPhone(info), "on the laptop"));

  test("a task nobody has touched: a file, a link, a message", async ({ page }, info) => {
    await test.step("13. where are the files now?", async () => {
      await on(page, info, TO_START);
      await expect(place(page)).toContainText("Upload files, or send someone a link.");
      await press(info, row(page, "uploads-button"));
      const asked = page.locator('[data-slot="uploads-choice"]');
      await expect(asked).toContainText("Where are the files now?");
      await expect(asked.locator('[data-slot="uploads-way"]')).toHaveCount(2);
      await shot(page, info, "13-ways");
      await page.keyboard.press("Escape");
      await expect(asked).toBeHidden();
      await addFiles(page, info, "admin", ["store-plan.jpg"]);
      await expect(fileRow(page, "store-plan.jpg").getByRole("link")).toBeVisible();
      await shot(page, info, "13-file");
    });
    await test.step("14. an upload link, and a message in the chat beside the work", async () => {
      await makeLink(page, info, "admin");
      await expect(row(page, "uploads-link-row")).toContainText("No files yet");
      await page.getByRole("textbox", { name: "Message" }).fill(TOLD);
      await press(info, page.getByRole("button", { name: "Send" }));
      await expect(page.locator('[data-slot="task-comment"]', { hasText: TOLD })).toHaveCount(1);
      await shot(page, info, "14-link-and-chat");
    });
  });
});

test.describe("as the test Crew member, on a phone", () => {
  test.use({ role: "staff" });
  test.beforeEach(({}, info) => test.skip(!isPhone(info), "on the phone"));

  test("the shoot, from Task Noted to Mark done", async ({ page }, info) => {
    await test.step("15. one button at a time", async () => {
      await on(page, info, TO_START);
      await expect(page.locator('[data-slot="task-event"]')).toContainText(
        "Tomorrow · 11 am – 1 pm",
      );
      await expect(fileRow(page, "store-plan.jpg")).toContainText(/ · In Drive$/);
      await expect(fileRow(page, "store-plan.jpg").getByRole("link")).toHaveCount(0);
      for (const name of ["Task Noted", "Start work"]) {
        await expect(step(page, /./)).toHaveText(name);
        await shot(page, info, `15-${name.replace(" ", "-").toLowerCase()}`);
        await press(info, step(page, name));
      }
      await expect(step(page, /./)).toHaveText("Mark done");
      await expect(status(page)).toHaveText("In progress");
    });
    await test.step("16. a photo added, left out, and put back", async () => {
      await addFiles(page, info, "staff", ["store-1.jpg"]);
      const message = await leaveOut(page, info, "store-1.jpg");
      await press(info, message.getByRole("button", { name: "Put back" }));
      await inDrive(page, "store-1.jpg");
      await shot(page, info, "16-files");
    });
    await test.step("17. Mark done, at once", async () => {
      await markDone(page, info, 2, "The keys are back with the guard.");
      await shot(page, info, "17-handed-in");
    });
  });

  test("the task that came back", async ({ page }, info) => {
    await test.step("18. why, what went before, and handed in again", async () => {
      await on(page, info, TO_SEND_BACK);
      const asked = place(page).locator('[data-slot="uploads-asked"]');
      await expect(asked).toContainText(` asked: ${LOGO}`);
      await expect(asked).toContainText("Redo: v1 - shelf-1.jpg");
      await press(info, row(page, "uploads-version").getByRole("button"));
      await expect(page.locator('[data-slot="uploads-earlier"]')).toContainText(NOTE);
      await shot(page, info, "18-version-1");
      await closePanel(page);
      await addFiles(page, info, "staff", ["shelf-1-fixed.jpg"]);
      await markDone(page, info, 1, "No logo now.");
      await shot(page, info, "18-again");
    });
  });
});
