import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { serverStart } from "../../src/core/observability/screen-speed";
import { animationsSettled, expectNoHorizontalScroll, hydrated } from "../helpers";

import { justLooking } from "./role";

/**
 * App speed, Phones and Laptops a list each, and the last 7 days together (owner, 24 Dec 2026), walked on
 * the branch preview as the walk's role (`WALK_ROLE`), at the laptop width and at 375 px with real taps.
 * It changes nothing anybody works with: what it leaves is what any visit leaves, how long the screens it
 * opened took. The test copy's times are whatever was sent, so the log says which kinds of line there were
 * (kinds and counts only: CI's logs are public), and every line is held to the rule of its own kind.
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

/** The app's own pages in the menu at the side, or the bar on a phone: each is asked of the server once. */
async function tapThrough(page: Page, info: TestInfo): Promise<string[]> {
  const servers: string[] = [];
  page.on("response", (response) => {
    const asked = response.request().headers();
    if (asked["rsc"] !== "1" || asked["next-router-prefetch"]) return;
    const [, description = ""] =
      /isolate;desc="([^"]*)"/.exec(response.headers()["server-timing"] ?? "") ?? [];
    servers.push(serverStart([{ name: "isolate", description }]));
  });
  const links = page
    .getByRole("navigation", { name: "Main" })
    .locator('a[href^="/"]')
    .filter({ visible: true });
  const paths = await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")!));
  const here = new URL(page.url()).pathname;
  for (const path of new Set(paths.filter((one) => one !== here && one !== "/"))) {
    await press(info, links.and(page.locator(`[href="${path}"]`)).first());
    await expect(page).toHaveURL(new RegExp(path));
    await settled(page);
    await page.waitForTimeout(500);
  }
  return servers;
}

// First, so that the test copy has laptops' times to show (twenty openings of a release are needed).
test("put away, a phone or a laptop says once how long its screens took, and which of the two it is", async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const phone = info.project.name.startsWith("phone");
  const sent: Record<string, unknown>[] = [];
  const answers: number[] = [];
  const ours = (url: string) => new URL(url).pathname === "/api/app-speed";
  page.on("request", (request) => {
    if (ours(request.url())) sent.push(request.postDataJSON() as Record<string, unknown>);
  });
  page.on("response", (response) => {
    if (ours(response.url())) answers.push(response.status());
  });
  for (let round = 1; round <= 2; round += 1) {
    await open(page, "/");
    // The count listens once the page is idle.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(6_000);
    const servers = await tapThrough(page, info);
    const warm = servers.filter((server) => server === "warm").length;
    said(info, `round ${round}: ${servers.length} answers, ${warm} of a warm server`);
    expect(warm, "a warm server answered a tap").toBeGreaterThan(0);
    expect(sent.length, "nothing while the app is in use").toBe(round - 1);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => answers.length).toBe(round);
    expect(answers[round - 1]).toBe(200);
    const body = sent[round - 1]!;
    expect(Object.keys(body).sort(), "the version, and one kind of device").toEqual(
      phone ? ["times", "version"] : ["laptop", "version"],
    );
    const times = Object.entries(body[phone ? "times" : "laptop"] as Record<string, number[]>);
    expect(times.length).toBeGreaterThan(0);
    for (const [screen, took] of times) {
      expect(screen, "a screen's pattern, never a record").toMatch(/^(\/([a-z][a-z-]*|:id))+$/);
      expect(took.every((ms) => Number.isInteger(ms))).toBe(true);
    }
  }
  expect(sent.length, "once each time").toBe(2);
});

test("from Reports: Phones and Laptops, and every line says a release's own time, or the last 7 days and never faster or slower", async ({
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
  if (count > 0) {
    // A list each; one with nothing yet says so, and the answer speaks only for a kind that has a time.
    const spoken = await seen(page, "app-speed").locator("h2 + p").innerText();
    for (const on of ["Phones", "Laptops"]) {
      const group = main.getByRole("region", { name: on, exact: true });
      await expect(group.getByRole("heading", { name: on })).toBeVisible();
      const own = await seen(group, "speed-screen").count();
      said(info, `${on}: ${own} lines`);
      if (own === 0) await expect(group).toContainText("No timings yet");
      if (own === 0) await expect(group).toContainText(`The team’s ${on.toLowerCase()} send`);
      expect(spoken.includes(on.toLowerCase()), `the line speaks for ${on}`).toBe(own > 0);
    }
  } else {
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
    const panel = page.getByRole("dialog", { name: /, (phones|laptops)$/ });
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

test("Me, Your information: a phone or a laptop, never whose", async ({ page }, info) => {
  await open(page, "/me/privacy");
  await press(info, page.locator("summary:visible").filter({ hasText: "What we keep" }));
  await expect(
    page.getByText(
      "How long a screen takes to open on your phone or laptop. Never which record, or whose device.",
    ),
  ).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("the guide tells of phones, laptops and the last 7 days", async ({ page }) => {
  test.skip(ROLE !== "owner", "the Owner's topic");
  await open(page, "/me/guide#owner-app-speed");
  await expect(page.getByText(/a list for Phones and one for Laptops/).first()).toBeVisible();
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
