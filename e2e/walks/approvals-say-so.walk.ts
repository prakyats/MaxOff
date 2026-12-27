import { expect, type Page, test, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Approvals say how it ended, walked on its branch preview as the Owner, on a laptop and at 375 px. **Nothing
 * is approved:** the approvals' own request is blocked in the browser before the first tap, as with "Request
 * blocking" in the developer tools, and each step ends with the line waiting again. Any line with a plain
 * Approve will do; its words are never printed (CI's logs are public).
 */
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "the Owner's approvals");

let errors: string[] = [];
let asked = 0;
test.beforeEach(async ({ page }) => {
  errors = otherErrors(page);
  asked = 0;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", { urls: ["*/api/approvals/approve*"] });
  // Blocked, and no answer ever comes: a request that got through would be one approved.
  page.on("response", (response) => {
    expect(response.url(), "nothing was sent").not.toContain("/api/approvals/approve");
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/api/approvals/approve")) asked += 1;
  });
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
});
test.afterEach(() => {
  expect(errors, "no script on the page threw").toEqual([]);
});

const press = (page: Page, info: TestInfo, selector: string) => {
  const target = page.locator(selector).filter({ visible: true }).first();
  return info.project.name.startsWith("phone") ? target.tap() : target.click();
};

const LINE =
  '[data-slot="approval-group"][data-group="leave"] [data-slot="approval-row"][data-state="waiting"]';

async function firstLine(page: Page) {
  await page.goto("/approvals?all=all");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  const line = page.locator(LINE).filter({ visible: true }).first();
  test.skip((await line.count()) === 0, "no leave waits here");
  const member = await line.getAttribute("data-member");
  const name = await line.locator('[data-slot="approval-title"]').innerText();
  return { name, same: page.locator(`${LINE}[data-member="${member}"]`).first() };
}

test("Approve, then Tasks, and no answer: it is said there; Back, and the line waits", async ({
  page,
}, info) => {
  const { name, same } = await firstLine(page);
  await press(page, info, `${LINE} [data-slot="approval-approve"]`);
  await press(page, info, 'a[href="/tasks"]');
  await expect(page).toHaveURL(/\/tasks$/);
  const told = page.locator('[data-sonner-toast][data-type="error"]').filter({ hasText: name });
  await expect(told).toContainText("it may or may not have been saved", { timeout: 20_000 });
  expect(asked, "asked for once, and blocked").toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/approvals/);
  await expect(same).toBeVisible();
  walked(info, "no answer: said on Tasks with the line's name, and the line waits after Back");
});

test("Approve and stay: Undo, and the line waits", async ({ page }, info) => {
  const { same } = await firstLine(page);
  await press(page, info, `${LINE} [data-slot="approval-approve"]`);
  await press(page, info, 'button:text-is("Undo")');
  await expect(same).toBeVisible();
  expect(asked, "nothing was asked for").toBe(0);
  walked(info, "Undo as ever: nothing was sent, and the line waits");
});
