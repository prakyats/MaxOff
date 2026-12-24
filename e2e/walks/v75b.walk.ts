import { expect, type Page, test } from "@playwright/test";

import type { ShellRole } from "../../src/core/ui/shell/viewer";
import { twoStepLine } from "../two-step-screens";
import { fromOffToOff, open, pressOn } from "./v75b-two-step";

/**
 * v7.5, second part, walked on its branch preview as the walk's role (docs/handoff/phase-v75b.md): Me in
 * its short form, Your information and the guide; and as the Owner, two-step sign-in from off to off, with
 * an Admin of the walk's own.
 *
 * The switch is the whole team's, so the Owner's walk needs staging to itself. It ends as it began, passed or
 * failed: the switch off, the Owner without an authenticator app, its own Admin switched off.
 */
const ROLE = (process.env.WALK_ROLE ?? "owner") as ShellRole;
const row = (page: Page, slot: string) => page.locator(`[data-slot="${slot}"]`);

test("Me: a line each, the rest one tap in, and back closes it", async ({ page }, info) => {
  const press = pressOn(info);
  await open(page, "/me");
  await expect(row(page, "me-leave-link")).toHaveCount(ROLE === "owner" ? 0 : 1);
  await expect(row(page, "me-work-link")).toHaveCount(ROLE === "owner" ? 0 : 1);
  await expect(twoStepLine(page)).toHaveCount(ROLE === "staff" ? 0 : 1);

  await press(row(page, "me-identity"));
  const profile = page.getByRole("dialog", { name: "Your profile" });
  await expect(profile.locator('[data-slot="me-email"]')).toBeVisible();
  await expect(profile.getByRole("button", { name: "Edit profile" })).toBeVisible();
  await page.goBack();
  await expect(profile).toHaveCount(0);

  await press(row(page, "me-notifications"));
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/me$/);
});

test("Your information: five lines, each opens, and back returns to Me", async ({ page }, info) => {
  const press = pressOn(info);
  await open(page, "/me");
  await press(row(page, "me-privacy-link"));
  await expect(page).toHaveURL(/\/me\/privacy$/);
  const lines = page.locator('[data-slot="privacy-notice"] summary');
  await expect(lines).toHaveCount(5);
  for (let index = 0; index < 5; index += 1) {
    await press(lines.nth(index));
    await expect(page.locator('[data-slot="privacy-notice"] details').nth(index)).toHaveAttribute(
      "open",
      "",
    );
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/me$/);
});

test("the guide has the topics of this release", async ({ page }) => {
  await open(page, "/me/guide");
  const own = {
    owner: ["Ask for a code at sign-in"],
    admin: ["Add a code to your sign-in"],
    staff: [],
  }[ROLE];
  for (const topic of ["How MaxOff uses your information", ...own]) {
    await page.locator('[data-slot="guide-search"]').fill(topic);
    await expect(page.locator("main").getByText(topic, { exact: true }).first()).toBeVisible();
  }
});

test("two-step sign-in, from off to off", async ({ page, browser }, info) => {
  test.skip(ROLE !== "owner", "the switch is the Owner's");
  await fromOffToOff({ page, browser }, info);
});
