import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";

/**
 * The walk's own smoke test, and the pattern for a release's walk: open a screen as a person does,
 * wait for the app to be ready, then tap (375 px) or click (laptop) through it.
 */
test("the role's home opens, and the Tasks tab opens Tasks", async ({ page }, info) => {
  // No script may throw on the real Worker: wrangler's bundle once put "__name is not defined" on
  // every page (20 Dec 2026), which no `next start` spec can show.
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await hydrated(page);
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
  await justLooking(page);

  // By the word in it: a count is part of its name, before or after ("1 Tasks 1 waiting").
  const tasks = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link")
    .filter({ hasText: "Tasks", visible: true });
  if (info.project.name.startsWith("phone")) await tasks.tap();
  else await tasks.click();
  await expect(page).toHaveURL(/\/tasks/);
  await hydrated(page);
  expect(errors, "no script on the page threw").toEqual([]);
});
