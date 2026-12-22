import { expect, type Locator, type Page, test } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import { closePeoplePicker, hydrated, openPeoplePicker } from "../helpers";

/**
 * v4.10.1 "Steadier when part of a page doesn't load", walked on its branch preview as the walk's
 * role (docs/handoff/fix-startup-crash.md, the owner's phone check): the app opens, the signal
 * drops, late parts are really lost against a deployed Worker with its own build id, and the New
 * task form stays still. Nothing is saved; the device list and the hand-in would store data, so a
 * real phone walks those.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const HOME = ROLE === "staff" ? "/my-day" : "/today";
const card = (page: Page) => page.locator('[data-slot="app-updated"]');

async function press(target: Locator, project: string): Promise<void> {
  if (project.startsWith("phone")) await target.tap();
  else await target.click();
}

/** The page is all there, with no error screen in its place. */
async function pageStays(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="app-shell"]')).toBeVisible();
  await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
}

test("the app opens, and no script on the way throws", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await hydrated(page);
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
  await pageStays(page);
  expect(errors).toEqual([]);
});

test("the signal drops and comes back: the offline band, never the update card", async ({
  page,
  context,
}) => {
  await page.goto(HOME);
  await hydrated(page);
  // As a person meets it: the screen is all there, then the signal goes.
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await expect(page.locator('[data-slot="offline-banner"]')).toBeVisible();
  // Long enough for whatever still loads by itself to fail, twice over.
  await page.waitForTimeout(5_000);
  await expect(card(page)).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.locator('[data-slot="offline-banner"]')).toBeHidden();
  await page.waitForTimeout(2_000);
  await expect(card(page)).toHaveCount(0);
  await pageStays(page);
});

test.describe("late parts really lost on the deployed Worker", () => {
  test.use({ serviceWorkers: "block" });

  test("same version on the server: the page stays and says nothing; a newer one: the card", async ({
    page,
  }) => {
    const shipped = new Set<string>();
    let dropped = 0;
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.resourceType() === "document") {
        const response = await route.fetch();
        const html = await response.text();
        for (const match of html.matchAll(/\/_next\/static\/chunks\/[^"'\s?]+\.js/g))
          shipped.add(match[0]);
        return route.fulfill({ response, body: html });
      }
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/_next/static/chunks/") && path.endsWith(".js") && !shipped.has(path)) {
        dropped++;
        return route.abort("connectionreset");
      }
      return route.fallback();
    });
    const answers: string[] = [];
    page.on("response", async (response) => {
      if (response.url().endsWith("/api/deployment")) answers.push(await response.text());
    });

    await page.goto(HOME);
    await hydrated(page);
    await expect.poll(() => dropped, "late parts were lost").toBeGreaterThan(4);
    await expect.poll(() => answers.length, "the real server was asked").toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await pageStays(page);
    await expect(card(page)).toHaveCount(0);
    // A real build id, or the quiet above would prove nothing: "local" is never compared.
    expect(answers[0]).toMatch(/"id":"[0-9a-f]{12}/);

    await page.route("**/api/deployment", (route) =>
      route.fulfill({ json: { id: "a-newer-build" } }),
    );
    await page.goto(HOME);
    await expect(card(page)).toContainText("MaxOff was updated");
    await pageStays(page);
  });
});

test("New task: the day check takes the hint's place and nothing below it moves", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew suggest tasks, they don't create them");
  await page.goto("/tasks");
  await hydrated(page);
  await press(page.getByRole("button", { name: "New task" }), info.project.name);
  const dialog = page.locator('[data-slot="task-form-dialog"]');
  await press(dialog.locator('[data-field="task-type"]'), info.project.name);
  // Any type that asks for one deadline ("Normal", or whatever staging calls it).
  await page
    .getByRole("option", { name: /a deadline/ })
    .first()
    .click();
  const picker = await openPeoplePicker(page, dialog);
  await picker.getByRole("checkbox").first().check();
  await closePeoplePicker(page);
  const hint = dialog.locator('[data-slot="assign-hint"]');
  await expect(hint).toHaveText("The primary owner marks it done.");

  // Every frame from here: is the check on screen, and where does the block under it start?
  await dialog.locator('[data-slot="task-assignees"]').evaluate((people) => {
    const seen: { checking: boolean; top: number }[] = [];
    (window as unknown as { __frames: typeof seen }).__frames = seen;
    const look = () => {
      const next = people.nextElementSibling;
      if (!next) return;
      seen.push({
        checking: people.querySelector('[data-slot="task-checking"]') !== null,
        top: Math.round(next.getBoundingClientRect().top - people.getBoundingClientRect().top),
      });
      requestAnimationFrame(look);
    };
    look();
  });
  // Far enough ahead that nobody has anything on that day.
  const answered = page.waitForResponse(/\/api\/tasks\/availability/);
  await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 200));
  await answered;
  await expect(hint).toBeVisible();
  await page.waitForTimeout(500);
  const frames = await page.evaluate(
    () => (window as unknown as { __frames: { checking: boolean; top: number }[] }).__frames,
  );
  const began = frames.findIndex((frame) => frame.checking);
  expect(began, "the check was on screen").toBeGreaterThan(-1);
  expect(
    [...new Set(frames.slice(began).map((frame) => frame.top))],
    "one height from the check's start to its answer",
  ).toHaveLength(1);
});
