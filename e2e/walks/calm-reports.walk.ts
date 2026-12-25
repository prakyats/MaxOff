import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { serverStart } from "../../src/core/observability/screen-speed";
import { animationsSettled, expectNoHorizontalScroll, hydrated } from "../helpers";

import { justLooking } from "./role";

/**
 * The calm Reports, with App speed (owner, 23 Dec 2026), walked on the branch preview as the walk's
 * role (`WALK_ROLE`), at the laptop width and at 375 px with real taps. It only looks: nothing is
 * saved, paid or exported. Staging's data is whatever it is, so a card with nothing in it is said to
 * be so in the log (kinds and counts only: CI's logs are public).
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const slot = (root: Page | Locator, name: string) => root.locator(`[data-slot="${name}"]`);
const seen = (root: Page | Locator, name: string) => slot(root, name).filter({ visible: true });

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

/** The buttons above a report (this month) stand in one row. */
async function expectOneRow(page: Page): Promise<void> {
  const middles = await page
    .locator('[data-slot="report-period"] a:visible')
    .evaluateAll((all) =>
      all.map((one) => one.getBoundingClientRect()).map(({ y, height }) => y + height / 2),
    );
  expect(middles.length, "the period's buttons").toBe(4);
  expect(Math.max(...middles) - Math.min(...middles), "one row of buttons").toBeLessThan(4);
}

test.describe("as the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's pages");

  test("Reports: four cards, a phone's quiet lines, and App speed with its panel; Back each time", async ({
    page,
  }, info) => {
    await open(page, "/reports");
    await expectNoHorizontalScroll(page);
    for (const card of ["work", "tasks", "team", "money"]) {
      await expect(seen(page, `landing-${card}`)).toBeVisible();
    }
    const [shown, hidden] = phone(info)
      ? ["tasks-line", "tasks-on-time"]
      : ["tasks-on-time", "tasks-line"];
    await expect(slot(page, shown!)).toBeVisible();
    await expect(slot(page, hidden!)).toBeHidden();

    const links = seen(page, "report-link");
    await expect(links.filter({ hasText: "End of day" })).toBeVisible();
    await expect(links.filter({ hasText: "Exports" })).toBeVisible();
    await press(info, links.filter({ hasText: "App speed" }));
    await expect(page).toHaveURL(/\/reports\/speed$/);
    await settled(page);
    await expectNoHorizontalScroll(page);
    const screens = seen(page, "speed-screen");
    if ((await screens.count()) === 0) {
      await expect(page.locator("main")).toContainText("No timings yet");
      said(info, "App speed: no timings yet");
    } else {
      await expect(slot(page, "speed-answer")).toHaveText(/ (is|are) (slow|fast)$|slow$/);
      said(info, `App speed: ${await screens.count()} lines`);
      await press(info, screens.first());
      const panel = page.getByRole("dialog");
      await expect(panel).toContainText(/Since the release of|In the last (7|30) days/);
      await expect(panel).toContainText("The last 14 days");
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await page.goBack();
      await expect(panel).toBeHidden();
      await expect(page).toHaveURL(/\/reports\/speed$/);
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/reports$/);
  });

  test("Client work: one row of buttons, one line of figures, both views", async ({
    page,
  }, info) => {
    await open(page, "/reports");
    await press(info, seen(page, "landing-work-open"));
    await expect(page).toHaveURL(/\/reports\/client-work/);
    await settled(page);
    await expectOneRow(page);
    const strip = seen(page, "team-strip");
    for (const word of [/not done/i, /overdue/i, /done/i, /on time/i]) {
      await expect(strip).toContainText(word);
    }
    await expect(seen(page, "team-strip-compared")).toContainText("Compared with");
    await expectNoHorizontalScroll(page);
    said(info, `Client work: ${await seen(page, "by-client-row").count()} clients`);

    await press(info, seen(page, "client-work-view").getByText("By Admin"));
    await expect(page).toHaveURL(/view=admin/);
    await settled(page);
    const cards = await seen(page, "admin-work-card").count();
    said(info, `By Admin: ${cards} cards`);
    // Without an active client the view says so, and has no line.
    if (cards > 0) await expect(seen(page, "team-strip")).toContainText(/on time/i);
    else await expect(page.getByText("No client had deliverables in this period.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    // A view control adds no step: one Back leaves the report.
    await page.goBack();
    await expect(page).toHaveURL(/\/reports$/);
  });

  test("Where work is stuck: Stuck now, then a line a card, each opening in place", async ({
    page,
  }, info) => {
    await open(page, "/reports/stages");
    await expect(seen(page, "stuck-now")).toBeVisible();
    await expectOneRow(page);
    const url = page.url();
    const folds = page.locator('[data-slot="stage-folds"] > details > summary:visible');
    const lines = await folds.count();
    said(info, `Stuck: ${lines} folded cards`);
    for (let at = 0; at < lines; at += 1) {
      const line = folds.nth(at);
      expect((await line.innerText()).trim().length, "the line says its answer").toBeGreaterThan(
        12,
      );
      await press(info, line);
      await expect(line.locator("xpath=..")).toHaveAttribute("open", "");
    }
    expect(page.url()).toBe(url);
    await expectNoHorizontalScroll(page);
  });

  test("Tasks by person: the phone's lines and All numbers; the late charts under one line", async ({
    page,
  }, info) => {
    await open(page, "/reports/people");
    await expectOneRow(page);
    const late = page.locator('[data-slot="fold-late"] > summary:visible');
    if ((await late.count()) > 0) {
      await press(info, late);
      await expect(seen(page, "delays-by-type")).toBeVisible();
    } else said(info, "Tasks by person: no late task this month");
    if (!phone(info)) {
      await expect(
        page.getByText("First handed in").filter({ visible: true }).first(),
      ).toBeVisible();
      return;
    }
    await expect(seen(page, "person-facts")).toHaveCount(0);
    await press(info, page.getByRole("link", { name: "All numbers" }));
    await expect(page).toHaveURL(/all=1/);
    await settled(page);
    await expect(seen(page, "person-facts").first()).toBeVisible();
    await expectNoHorizontalScroll(page);
    await press(info, page.getByRole("link", { name: "Fewer numbers" }));
    await expect(page).not.toHaveURL(/all=1/);
    await settled(page);
    await expect(seen(page, "person-facts")).toHaveCount(0);
  });

  test("Month: the team's facts in one line, the month before too; Custom's two dates", async ({
    page,
  }, info) => {
    await open(page, "/reports/month");
    await expect(seen(page, "team-month-facts")).toBeVisible();
    await expect(seen(page, "month-expenses")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await press(info, seen(page, "leave-pager").getByRole("link").first());
    await expect(page).toHaveURL(/month=/);
    await settled(page);
    await expect(seen(page, "team-month-facts")).toBeVisible();
    await expectNoHorizontalScroll(page);

    await open(page, "/reports/client-work");
    await press(info, seen(page, "report-period").getByText("Custom", { exact: true }));
    await settled(page);
    await expectNoHorizontalScroll(page);
  });

  test("the guide tells of App speed", async ({ page }) => {
    await open(page, "/me/guide#owner-app-speed");
    await expect(
      page.getByText("Which screens are slow on the team's phones").first(),
    ).toBeVisible();
  });
});

test("an Admin's Reports: the Owner's words, no App speed", async ({ page }) => {
  test.skip(ROLE !== "admin", "an Admin's page");
  await open(page, "/reports");
  await expect(slot(page, "admin-tile-rework")).toContainText("Sent back for changes");
  await expect(slot(page, "admin-tile-ack")).toContainText("Task Noted after");
  await expect(page.locator("main")).not.toContainText(/Rework|Acknowledgement lag|App speed/);
  await expectNoHorizontalScroll(page);
  await page.goto("/reports/speed");
  await expect(page).toHaveURL(/\/forbidden/);
});

test("a phone put away sends its times once, and is answered; a laptop sends none", async ({
  page,
}, info) => {
  const PATH = "/api/app-speed";
  const answers: number[] = [];
  let asked = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === PATH) asked += 1;
  });
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === PATH) answers.push(response.status());
  });
  await open(page, "/");
  const bar = page.getByRole("navigation", { name: "Main" });
  // The count listens once the page is idle, and leaves a server that only just began out.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(6_000);
  // Only a warm server's answer counts (`serverStart`); a test copy often answers from one that has only
  // just begun (24 Dec 2026: 5 of 24 on the preview), and after two such taps there is nothing to send. So:
  // tap on until one was warm, and say which servers answered.
  const servers: string[] = [];
  page.on("response", (response) => {
    const asked = response.request().headers();
    if (asked["rsc"] !== "1" || asked["next-router-prefetch"]) return;
    const [, description = ""] =
      /isolate;desc="([^"]*)"/.exec(response.headers()["server-timing"] ?? "") ?? [];
    servers.push(serverStart([{ name: "isolate", description }]));
  });
  for (let taps = 0; taps < 10 && !servers.includes("warm"); taps += 1) {
    const path = taps % 2 === 0 ? "/tasks" : "/calendar";
    await press(info, bar.locator(`a[href="${path}"]`).filter({ visible: true }).first());
    await expect(page).toHaveURL(new RegExp(`${path}`));
    await settled(page);
    await page.waitForTimeout(500);
  }
  said(info, `servers that answered: ${servers.join(", ")}`);
  expect(servers, "a warm server answered a tap").toContain("warm");
  expect(asked, "nothing while the app is in use").toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  if (phone(info)) await expect.poll(() => answers).toEqual([200]);
  else await page.waitForTimeout(1_500);
  expect(asked).toBe(phone(info) ? 1 : 0);
  said(info, `put away: ${asked} request`);
});
