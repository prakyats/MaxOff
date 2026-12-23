import { expect, type Locator, type Page, test } from "@playwright/test";

import { animationsSettled, expectNoHorizontalScroll, expectSettled, hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors, watch419 } from "./script-errors";

/**
 * v4.10.2 "Every tap counts", walked on its branch preview as the walk's role
 * (docs/handoff/fix-taps-text-walk.md), at the laptop width and at 375 px, on whatever staging
 * holds. Nothing is saved: an Approve is undone, and what stores data (an approval kept, Mark done,
 * a message, a hand-in) is the specs' on the local stack and the Owner's own on a real phone.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const back = (page: Page) => page.locator('[data-slot="page-back"]:visible');

async function press(target: Locator, project: string): Promise<void> {
  if (project.startsWith("phone")) await target.tap();
  else await target.click();
}

/** Counts the frames in which nothing at all is drawn under the shell, across page loads. */
async function watchForEmptyPage(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const look = () => {
      const area = document.querySelector('#main > [data-slot="route"]');
      if (area && !(area.textContent ?? "").trim())
        sessionStorage.setItem("empty", String(Number(sessionStorage.getItem("empty") ?? 0) + 1));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () => page.evaluate(() => Number(sessionStorage.getItem("empty") ?? 0));
}

// "Started working?" would cover the first taps of an Admin or a Crew member whose day is not
// started: answered once, it stays away for the rest of the test.
test.beforeEach(async ({ page }) => {
  if (ROLE === "owner") return;
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
});

test("tapped the moment they can be, the tabs open one after the other, never on an empty page", async ({
  page,
}, info) => {
  const errors = otherErrors(page);
  const seen419 = await watch419(page);
  const emptyFrames = await watchForEmptyPage(page);
  await page.goto(HOME, { waitUntil: "commit" });
  for (const path of ["/tasks", "/calendar", HOME]) {
    await press(page.locator(`[data-nav="${path.slice(1)}"]:visible`).first(), info.project.name);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
  await hydrated(page);
  await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
  expect(await emptyFrames(), "frames with nothing under the title bar").toBe(0);
  expect(errors, "no script on the way threw").toEqual([]);
  expect((await seen419()).stayed, "no page that stayed was cut short").toBe(0);
});

test("a back arrow pressed while the page loads, and let go when it is there, goes back", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "a mouse's press; a touch always landed");
  await page.goto("/tasks");
  await hydrated(page);
  await page.locator('#main a[href="/tasks/all"]:visible').first().click();
  await expect(page).toHaveURL(/\/tasks\/all$/);
  await expect(back(page)).toBeVisible();
  // The loading screen's arrow gives way to the page's own at any moment; between the two there is no
  // box to read, so it is read again.
  let at = await back(page).boundingBox();
  while (!at) {
    await page.waitForTimeout(20);
    at = await back(page).boundingBox();
  }
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  // The page itself is in: its list, or the words of an empty one.
  await expect(
    page.locator('#main [data-slot="data-search"], #main [data-slot="empty-state"]').first(),
  ).toBeVisible();
  await page.mouse.up();
  await expect(page).toHaveURL(/\/tasks$/);
});

test("an Approve can be undone, and nothing is saved", async ({ page }, info) => {
  test.skip(ROLE === "staff", "the Crew approve nothing");
  await page.goto("/approvals");
  await hydrated(page);
  // The list streams in after the page: what waits is counted once it is there.
  await expectSettled(page);
  const approve = page
    .locator('[data-slot="approval-row"]:visible')
    .getByRole("button", { name: "Approve", exact: true });
  const waiting = await approve.count();
  test.skip(waiting === 0, "nothing is waiting on staging");
  await press(approve.first(), info.project.name);
  await press(page.getByRole("button", { name: "Undo" }), info.project.name);
  await expect(page.getByText("Already sent")).toHaveCount(0);
  // Past the six seconds, and asked of the server again: still waiting.
  await page.waitForTimeout(6_500);
  await page.reload();
  await hydrated(page);
  await expectSettled(page);
  await expect(approve).toHaveCount(waiting);
});

test("the largest text size: nothing runs off the side, and Sign out keeps its words", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("phone"), "the phone's own text size");
  const screens = {
    owner: ["/today", "/reports/end-of-day", "/clients", "/me"],
    admin: ["/today", "/clients", "/me"],
    staff: ["/my-day", "/tasks", "/me"],
  }[ROLE] ?? ["/me"];
  for (const path of screens) {
    await page.goto(path);
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
  }
  const fits = await page.locator('[data-slot="me-sign-out"]').evaluate((button) => {
    const words = document.createRange();
    words.selectNodeContents(button);
    const { left, right } = words.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return left >= box.left - 1 && right <= box.right + 1;
  });
  expect(fits, "the words are inside the button").toBe(true);
});
