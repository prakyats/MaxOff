import {
  type CDPSession,
  expect,
  type Locator,
  type Page,
  test,
  type TestInfo,
} from "@playwright/test";

import { systemClock } from "../../src/core/time";
import { hydrated, scrollByHand } from "../helpers";
import { HOME, justLooking } from "./role";

/**
 * v5.1.4 "Back goes back once", walked on the branch preview at the laptop width and at 375 px, as `owner`. It only
 * looks: nothing is changed. "Twice" is two real taps on one spot, 150, 300 and 350 ms apart by their own times, the
 * second once the next page stands; and once more as quickly as the machine can.
 *
 * 1 to 3, 6. Back twice from a setting, a task and a person: one page back.
 * 4. A setting's row twice: it opens, and nothing else.
 * 5. Back, a second, then the red M (a phone): Settings, then Today.
 * 7. Calendar's › twice: two steps on.
 */
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const back = (page: Page) => page.locator('#main [data-slot="page-back"]:visible').first();
const path = (page: Page) => new URL(page.url()).pathname;

test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "run as the Owner");

async function settled(page: Page) {
  await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("html[data-page-fades], html[data-old-page]")).toHaveCount(0);
}
async function open(page: Page, to: string) {
  await page.goto(to);
  await hydrated(page);
  await justLooking(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready", { timeout: 15_000 });
  await settled(page);
}

async function tapAt(session: CDPSession, touch: boolean, x: number, y: number, timestamp: number) {
  if (touch) {
    const touchPoints = [{ x, y }];
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints, timestamp });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
      timestamp,
    });
    return;
  }
  for (const type of ["mousePressed", "mouseReleased"] as const) {
    const click = { type, x, y, button: "left", clickCount: 1, timestamp } as const;
    await session.send("Input.dispatchMouseEvent", click);
  }
}

/** Two taps on `target`: after `between` with `gap` ms between them, or at once with none. */
async function twice(
  page: Page,
  info: TestInfo,
  target: Locator,
  between: (() => Promise<void>) | null,
  gap = 150,
) {
  await scrollByHand(page, target);
  const box = (await target.boundingBox())!;
  const x = box.x + Math.min(box.width / 2, 40);
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const first = systemClock().getTime() / 1000;
  await tapAt(session, isPhone(info), x, y, first);
  if (between) await between();
  else await page.waitForTimeout(60);
  await tapAt(
    session,
    isPhone(info),
    x,
    y,
    between ? first + gap / 1000 : systemClock().getTime() / 1000,
  );
  await session.detach();
  // What a second tap would have opened is there by now.
  await page.waitForTimeout(2_500);
  await settled(page);
}

test("1 to 7: Back twice is one page back, and what counts twice still does", async ({
  page,
}, info) => {
  test.setTimeout(480_000);
  const press = async (target: Locator) => {
    await scrollByHand(page, target);
    await (isPhone(info) ? target.tap() : target.click());
  };
  await open(page, HOME);

  for (const [step, list, row] of [
    ["1", "/settings", '#main a[href="/settings/job-titles"]'],
    ["2", "/tasks", '#main a[href^="/tasks/"][href*="-"]'],
    ["3", "/people", '#main a[href^="/people/"][href*="-"]'],
  ] as const) {
    for (const gap of [150, 300, 350, 0]) {
      await open(page, list);
      const first = page.locator(row).locator("visible=true").first();
      await expect(first).toBeVisible({ timeout: 15_000 });
      await press(first);
      await expect.poll(() => path(page)).not.toBe(list);
      await expect(back(page)).toBeVisible({ timeout: 15_000 });
      await settled(page);
      await twice(
        page,
        info,
        back(page),
        gap === 0
          ? null
          : async () => {
              await expect.poll(() => path(page)).toBe(list);
              await expect(page.locator('#main [data-slot="page-back"]:visible')).toHaveCount(0);
            },
        gap,
      );
      expect(path(page), `back to ${list}, ${gap || "no"} ms`).toBe(list);
    }
    walked(
      info,
      `${isPhone(info) ? step : `6 (${step})`}. Back twice: ${list}, 150, 300 and 350 ms apart and at once`,
    );
  }

  await open(page, "/settings");
  await twice(page, info, page.locator('#main a[href="/settings/job-titles"]'), async () => {
    await expect.poll(() => path(page)).toBe("/settings/job-titles");
    await expect(back(page)).toBeVisible();
  });
  expect(path(page)).toBe("/settings/job-titles");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  walked(info, "4. Job titles twice: it opens, and nothing else");

  if (isPhone(info)) {
    await press(back(page));
    await expect.poll(() => path(page)).toBe("/settings");
    await page.waitForTimeout(1_000);
    await press(page.locator('[data-slot="home-mark"]:visible'));
    await expect.poll(() => path(page)).toBe("/today");
    walked(info, "5. Back, a second, the red M: Settings, then Today");
  }

  await open(page, "/calendar");
  // Its own code comes after the page, and a tap on › before that does nothing (on main as well, 2 Jan 2027).
  if (isPhone(info))
    await expect(page.locator('[data-hold-tap="calendar-handle"][data-live]')).toHaveCount(1, {
      timeout: 15_000,
    });
  await page.waitForTimeout(1_500);
  const next = page
    .getByRole("button", { name: /^Next (day|week|month)$/ })
    .locator("visible=true")
    .first();
  const start = page.url();
  const at: string[] = [];
  await twice(page, info, next, async () => {
    await expect.poll(() => page.url()).not.toBe(start);
    at.push(page.url());
  });
  expect(page.url(), "a second step").not.toBe(at[0]);
  walked(info, `7. › twice: ${at[0]!.split("?")[1]}, then ${page.url().split("?")[1]}`);
});
