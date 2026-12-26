import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  expectSettled,
  holdReads,
  hydrated,
  ownSession,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * A page that ended in an error isn't what the menu or Back brings again (26 Dec 2026, from the Owner's walk of
 * v4.32.0). The router keeps such a page like any other, for 30 s and behind Back for good, so after a short
 * outage "This page couldn't load" came back although MaxOff was fine again (`(app)/error.tsx`).
 *
 * The outage is one read of the Owner's Today refused, in a session of the test's own (`session-expiry.spec`).
 */
test.use({ storageState: storageStateFor("owner") });

const READ = "/rest/v1/rpc/deliverables_behind";
const error = (page: Page) => page.locator('#main [data-slot="error-state"]');
const today = (page: Page) => page.locator('[data-slot="owner-today"]');
const tab = (page: Page, path: string) => page.locator(`a[href="${path}"]:visible`).first();

/** Notes whether the error is ever painted from here on. */
const watchError = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { errorSeen: boolean };
    w.errorSeen = false;
    const look = () => {
      w.errorSeen ||= document.querySelector('#main [data-slot="error-state"]') !== null;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const errorSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { errorSeen: boolean }).errorSeen);

/** Tasks, then Today while its read is refused: the error stands. Returns what ends the outage. */
async function outage(page: Page, opened: "by a tap" | "by its address") {
  // What others do beside this test would read the page again by itself.
  await withoutLiveUpdates(page);
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  await page.goto("/tasks");
  await hydrated(page);
  const refused = await holdReads(READ, session, "jwt-expired");
  if (opened === "by a tap") await tab(page, "/today").click();
  else await page.goto("/today");
  await expect(error(page)).toBeVisible();
  await expect(page).toHaveURL(/\/today$/);
  await hydrated(page);
  return async () => {
    refused.release();
    await expect.poll(() => refused.active(), { message: "the read is answered again" }).toBe(0);
  };
}

/** To Tasks by the menu, and until it stands. */
async function toTasks(page: Page) {
  await tab(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expectSettled(page);
  await expect(error(page)).toHaveCount(0);
}

for (const opened of ["by a tap", "by its address"] as const) {
  test(`Today opened ${opened} in an outage: the menu brings the page once MaxOff answers`, async ({
    page,
  }) => {
    const over = await outage(page, opened);
    try {
      await toTasks(page);
    } finally {
      await over();
    }
    await watchError(page);
    await tab(page, "/today").click();
    await expect(today(page)).toBeVisible();
    await expectSettled(page);
    expect(await errorSeen(page), "the old error is never shown").toBe(false);
    await expect(page).toHaveURL(/\/today$/);
  });
}

test("Back to a page that ended in an error brings the page, in one step", async ({ page }) => {
  const over = await outage(page, "by its address");
  try {
    await toTasks(page);
  } finally {
    await over();
  }
  const entries = await page.evaluate(() => history.length);
  await watchError(page);
  await page.goBack();
  await expect(today(page)).toBeVisible();
  await expectSettled(page);
  expect(await errorSeen(page), "the old error is never shown").toBe(false);
  await expect(page).toHaveURL(/\/today$/);
  expect(await page.evaluate(() => history.length)).toBe(entries);
});

test("still an outage: it is asked for once, then the error stands with Try again", async ({
  page,
}) => {
  const over = await outage(page, "by a tap");
  try {
    await toTasks(page);
    let asked = 0;
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      const headers = request.headers();
      if (pathname === "/today" && headers["rsc"] === "1" && !headers["next-router-prefetch"]) {
        asked += 1;
      }
    });
    await tab(page, "/today").click();
    await expect.poll(() => asked).toBe(1);
    await expect(error(page)).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-nav-pending", /./);
    await page.waitForLoadState("networkidle");
    expect(asked, "never again by itself").toBe(1);
  } finally {
    await over();
  }
  await error(page).getByRole("button", { name: "Try again" }).click();
  await expect(today(page)).toBeVisible();
  await expect(error(page)).toHaveCount(0);
});

test("no signal: the error stands, and the app isn't replaced", async ({ page, context }) => {
  const over = await outage(page, "by a tap");
  await over();
  await toTasks(page);
  await context.setOffline(true);
  await tab(page, "/today").click();
  await expect(error(page)).toBeVisible();
  await expect(tab(page, "/tasks")).toBeVisible();
  await context.setOffline(false);
  await error(page).getByRole("button", { name: "Try again" }).click();
  await expect(today(page)).toBeVisible();
});
