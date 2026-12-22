import { expect, type Page, test } from "@playwright/test";

import { addISTDays, formatIST, istDayStart, todayIST } from "../../src/core/time";
import {
  chooseTaskType,
  expectSettled,
  hydrated,
  openMoreOptions,
  openPeoplePicker,
} from "../helpers";
import { asMember } from "./as-member";
import { LEAVE_IN_DAYS, REASON, SHOOT, waitingLeave } from "./calm-today-items";
import { justLooking } from "./role";

/**
 * What the Owner's walk of the calm Today needs on staging
 * (docs/handoff/calm-today-owner-walk-script.md), made **by taps on the app's own forms**, as the two
 * people would: run it as `admin` (a shoot today, 4 to 6 pm, for the test Crew member and themself, with
 * a place, a client and what to hand in), then as `staff` (two days of leave asked for). Made once:
 * what is there already is left as it is. `calm-today-clear.walk.ts` takes both away after the walk.
 * People are found by their id: CI's logs are public, and a locator that fails prints its name.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

test("the Admin's shoot today for the test Crew member", async ({ page }) => {
  test.skip(ROLE !== "admin", "made as the Admin");
  await open(page, "/tasks");
  const api = await asMember(page);
  const there = () =>
    api<{ id: string }[]>(
      `tasks?title=eq.${encodeURIComponent(SHOOT)}&state=not.in.(completed,cancelled)&select=id`,
    );
  if ((await there()).length === 0) {
    // The first active Crew member and the first active Admin: the ones the walks sign in as.
    const first = async (role: string) =>
      (
        await api<{ id: string }[]>(
          `member_directory?role=eq.${role}&status=eq.active&select=id&order=created_at&limit=1`,
        )
      )[0]!.id;
    const people = [await first("staff"), await first("admin")];
    await page.getByRole("button", { name: "New task" }).click();
    const form = page.getByRole("dialog", { name: "New task" });
    await chooseTaskType(page, form, "Shoot / Site Visit");
    await form.getByLabel("Title").fill(SHOOT);
    await form.getByLabel("When", { exact: true }).fill(todayIST());
    await form.getByLabel("From", { exact: true }).fill("16:00");
    await form.getByLabel("To", { exact: true }).fill("18:00");
    await form.getByLabel("Where").fill("Temple Road, second floor");
    await form.getByLabel("Client (label)").click();
    // The first is "No client".
    await page.getByRole("option").nth(1).click();
    const picker = await openPeoplePicker(page, form);
    for (const id of people) {
      await picker
        .locator(`[data-slot="picker-row"][data-member="${id}"]`)
        .getByRole("checkbox")
        .check();
      await expect(form.locator(`[data-slot="task-assignee"][data-member="${id}"]`)).toHaveCount(1);
    }
    await openMoreOptions(form);
    await form
      .getByLabel("Description")
      .fill("Ten product photos on the terrace, then a short reel of the view. Send both tonight.");
    await form.getByRole("button", { name: "Create task" }).click();
    await expect(form).toBeHidden();
  }
  const [task] = await there();
  expect(task, "the shoot is there").toBeDefined();
  await open(page, `/tasks/${task!.id}`);
  await expect(page.locator("main")).toContainText(SHOOT);
  await expect(page.locator("main")).toContainText("Temple Road, second floor");
});

test("the test Crew member's two days of leave wait for the Owner", async ({ page }) => {
  test.skip(ROLE !== "staff", "asked for as the Crew member");
  await open(page, "/leave");
  const api = await asMember(page);
  // Three weeks ahead, to disturb nothing. A day that is refused (a day off, a leave already there)
  // gives way to the next.
  for (let day = LEAVE_IN_DAYS; !(await waitingLeave(api)); day += 1) {
    expect(day, "two days in a row that can be asked for").toBeLessThan(LEAVE_IN_DAYS + 14);
    await page.getByRole("button", { name: "Request leave" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("First day").fill(addISTDays(todayIST(), day));
    await dialog.getByLabel("Last day").fill(addISTDays(todayIST(), day + 1));
    await dialog.getByLabel("Reason (optional)").fill(REASON);
    await dialog.getByRole("button", { name: "Request leave" }).click();
    // Sent, or refused with its reason.
    const refused = dialog.locator('[data-slot="form-alert"], [data-slot="field-error"]').first();
    await expect
      .poll(async () => (await dialog.isHidden()) || (await refused.isVisible()))
      .toBe(true);
    if (await dialog.isVisible()) await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  const leave = (await waitingLeave(api))!;
  await open(page, "/leave");
  await expect(page.locator("main")).toContainText(
    formatIST(istDayStart(leave.start_date), "d MMM"),
  );
});
