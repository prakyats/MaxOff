import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";

/**
 * The walk's own smoke test, and the pattern for a release's walk: open a screen as a person does,
 * wait for the app to be ready, then tap (375 px) or click (laptop) through it.
 */
test("Today opens, and the Tasks tab opens Tasks", async ({ page }, info) => {
  // No script may throw on the real Worker: wrangler's bundle once put "__name is not defined" on
  // every page (20 Dec 2026), which no `next start` spec can show.
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/today");
  await hydrated(page);
  await expect(page).toHaveURL(/\/today/);

  const tasks = page.getByRole("link", { name: "Tasks", exact: true }).filter({ visible: true });
  if (info.project.name.startsWith("phone")) await tasks.first().tap();
  else await tasks.first().click();
  await expect(page).toHaveURL(/\/tasks/);
  await hydrated(page);
  expect(errors, "no script on the page threw").toEqual([]);
});
