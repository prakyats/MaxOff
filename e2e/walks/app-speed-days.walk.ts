import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { animationsSettled, expectNoHorizontalScroll, hydrated } from "../helpers";

import { justLooking } from "./role";

/**
 * App speed, the last 7 days together (owner, 24 Dec 2026), walked on the branch preview as the walk's
 * role (`WALK_ROLE`), at the laptop width and at 375 px with real taps. It only looks. The test copy's
 * times are whatever its phones sent, so the log says which kinds of line there were (kinds and counts
 * only: CI's logs are public), and every line is held to the rule of its own kind.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const press = (info: TestInfo, target: Locator) =>
  info.project.name.startsWith("phone") ? target.tap() : target.click();
const seen = (root: Page | Locator, name: string) =>
  root.locator(`[data-slot="${name}"]`).filter({ visible: true });

function said(info: TestInfo, what: string): void {
  info.annotations.push({ type: "walked", description: what });
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
  await justLooking(page);
}

async function settled(page: Page): Promise<void> {
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
}

test("from Reports: every line says a release's own time, or the last 7 days and never faster or slower", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's page");
  test.setTimeout(180_000);
  await open(page, "/reports");
  await press(info, seen(page, "report-link").filter({ hasText: "App speed" }));
  await expect(page).toHaveURL(/\/reports\/speed$/);
  await settled(page);
  await expectNoHorizontalScroll(page);
  const main = page.locator("main");
  await expect(main).not.toContainText(/starts counting anew|since a release/);

  const lines = seen(page, "speed-screen");
  const count = await lines.count();
  if (count === 0) {
    await expect(main).toContainText("No timings yet");
    await expect(main).toContainText("opened 20 times in the last 7 days.");
    said(info, "no timings yet");
  }
  const kinds: ("release" | "7 days")[] = [];
  const marked: boolean[] = [];
  for (let at = 0; at < count; at += 1) {
    const line = lines.nth(at);
    const words = await line.innerText();
    marked.push(words.includes("last 7 days"));
    await press(info, line);
    const panel = page.getByRole("dialog");
    await expect(panel).toContainText(/Since the release of|In the last (7|30) days/);
    await expect(panel).toContainText("The last 14 days");
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
    const together = (await panel.innerText()).includes("In the last 7 days");
    kinds.push(together ? "7 days" : "release");
    if (together) {
      await expect(panel).not.toContainText(/release|compare|faster|slower/);
      expect(words, "a mix is never compared").not.toMatch(/faster|slower|as before/);
    } else await expect(panel).toContainText(/Before that release|The release before/);
    await page.goBack();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/\/reports\/speed$/);
  }
  const mixed = kinds.includes("release");
  expect(marked, "a line says it only beside a release's own").toEqual(
    kinds.map((kind) => mixed && kind === "7 days"),
  );
  if (count > 0 && !mixed) await expect(main).toContainText(/in the last 7 days\./);
  said(
    info,
    `${count} lines: ${kinds.filter((kind) => kind === "release").length} of a release, ${kinds.filter((kind) => kind === "7 days").length} of the last 7 days`,
  );
  await page.goBack();
  await expect(page).toHaveURL(/\/reports$/);
});

test("the guide tells of the last 7 days", async ({ page }) => {
  test.skip(ROLE !== "owner", "the Owner's topic");
  await open(page, "/me/guide#owner-app-speed");
  await expect(
    page.getByText(/Until one has, as on a day with many releases/).first(),
  ).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("nobody else opens it", async ({ page }) => {
  test.skip(ROLE === "owner", "an Admin's and the Crew's");
  await open(page, "/");
  await page.goto("/reports/speed");
  await expect(page).toHaveURL(/\/forbidden/);
});
