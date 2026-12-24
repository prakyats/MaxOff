import { expect, type Locator, type Page } from "@playwright/test";

import { codeFrom } from "./totp";

/**
 * Two-step sign-in's screens as a person meets them (v7.5, ADR-0019), shared by the spec
 * (`two-step.spec.ts`, the local stack) and the release's walk (`walks/v75b.walk.ts`, a branch preview).
 */
type Press = (target: Locator) => Promise<void>;
const click: Press = (target) => target.click();

export const twoStepStatus = (page: Page) => page.locator('[data-slot="two-step-status"]');
/** Settings → Sign-in's own button: "Turn on" is also what the notifications line above a screen says. */
export const twoStepButton = (page: Page) => page.locator('[data-slot="two-step-change"]');
export const codeBox = (page: Page) => page.getByLabel("6-digit code");
/** Me's line: how it stands for whoever looks. */
export const twoStepLine = (page: Page) => page.locator('[data-slot="me-two-step"]');

/** The sign-in form, as far as it takes a password. */
export async function enterPassword(
  page: Page,
  email: string,
  password: string,
  { next, press = click }: { next?: string; press?: Press } = {},
): Promise<void> {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await press(page.getByRole("button", { name: "Sign in" }));
  await expect(page).not.toHaveURL(/\/login/);
}

/** The page itself: its loading screen draws the same box, disabled. */
export async function codeScreen(
  page: Page,
  heading: "Set up two-step sign-in" | "Enter your code",
): Promise<void> {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await expect(page.locator('[data-slot="second-step-loading"]')).toHaveCount(0);
  await expect(codeBox(page)).toBeEnabled();
}

/** The key the set-up screen gives, as somebody who can't scan it reads it. */
export async function keyOnScreen(page: Page, press: Press = click): Promise<string> {
  const reveal = page.getByRole("button", { name: "Can't scan it?" });
  if (await reveal.isVisible()) await press(reveal);
  else await press(page.locator('[data-slot="second-step-copy"]:visible'));
  return page.locator('[data-slot="second-step-key"]:visible').innerText();
}

/** An Admin on Me turns it on for themselves: a new key, its code, and back in Me. Returns the key. */
export async function turnOnFromMe(page: Page, press: Press = click): Promise<string> {
  await press(twoStepLine(page));
  await expect(page).toHaveURL(/\/second-step\?setup=1$/);
  await codeScreen(page, "Set up two-step sign-in");
  const key = await keyOnScreen(page, press);
  await codeBox(page).fill(codeFrom(key));
  await press(page.getByRole("button", { name: "Turn on" }));
  await expect(page).toHaveURL(/\/me$/);
  await expect(twoStepLine(page)).toHaveText("Two-step sign-inOn");
  return key;
}

/** A new password, on the screen an invite or a "Forgot password" link opens. */
export async function chooseNewPassword(
  page: Page,
  password: string,
  press: Press = click,
): Promise<void> {
  await expect(page).toHaveURL(/\/set-password$/);
  await expect(page.locator('[data-slot="set-password-loading"]')).toHaveCount(0);
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Repeat it").fill(password);
  await press(page.getByRole("button", { name: "Save password and sign in" }));
}
