import type { Locator, Page } from "@playwright/test";

import { systemClock } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  animationsSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * Two more taps within 80 ms, in the middle of each kind of movement (owner, 24 Dec 2026: "a second tap
 * interrupts at once"): the screen is where the last tap put it, and nothing of the movement is left.
 * Movements run at an eighth of their speed, so the middle is there to be hit.
 */
test.use({ storageState: storageStateFor("owner") });

async function open(page: Page, path: string) {
  await withoutLiveUpdates(page);
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
  // The page's own coming in is over. On a slow machine its outline goes this late: a press while it still
  // fades ends that and starts no movement, as it should (26 Dec 2026).
  await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0);
  await animationsSettled(page);
  const session = await page.context().newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.125 });
  return session;
}

type Kept = { __moving?: Animation[] };

/**
 * What was moving when it was touched is over in the same moment: read once, no second look. At an eighth
 * of the speed it would go on for a second and more by itself (25 Dec 2026).
 */
async function endedAtOnce(page: Page) {
  const still = await page.evaluate(() =>
    (window as Kept)
      .__moving!.filter(({ playState }) => playState === "running")
      .map(({ effect }) => effect as KeyframeEffect)
      // A picture taken off the page has ended, whatever its clock says.
      .filter(({ target }) => target?.isConnected)
      .map(
        ({ target, pseudoElement }) =>
          `${(target as HTMLElement).dataset.slot ?? target!.tagName}${pseudoElement ?? ""}`,
      ),
  );
  expect(still, "movements that went on after the touch").toEqual([]);
}

/** One of this movement's own animations is under way; `endedAtOnce` asks about these. */
async function inTheMiddle(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        document
          .getAnimations()
          .some((one) => one.constructor === Animation && one.playState === "running"),
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    (window as Kept).__moving = document
      .getAnimations()
      .filter((one) => one.constructor === Animation && one.playState === "running");
  });
}

/**
 * Two taps on the same place, 40 ms apart, as a hurried finger makes them: by the times the taps carry, which is
 * what the app goes by, however long a slow machine takes between them (2 Jan 2027).
 */
async function twice(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("nothing there to tap");
  const x = box.x + Math.min(box.width / 2, 60);
  const y = box.y + Math.min(box.height / 2, 20);
  const session = await page.context().newCDPSession(page);
  const first = systemClock().getTime() / 1000;
  const click = async (timestamp: number) => {
    for (const type of ["mousePressed", "mouseReleased"] as const) {
      const tap = { type, x, y, button: "left", clickCount: 1, timestamp } as const;
      await session.send("Input.dispatchMouseEvent", tap);
    }
  };
  await click(first);
  await endedAtOnce(page);
  await page.waitForTimeout(40);
  await click(first + 0.04);
}

async function nothingLeft(page: Page) {
  await expect(
    page.locator(
      '[data-slot="motion-layer"], [data-leaving], [data-plate], html[data-old-page], html[data-page-fades], [data-growing]',
    ),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((one) => one.constructor === Animation && one.playState === "running").length,
      ),
    )
    .toBe(0);
}

test("a page change: Back, tapped twice, goes back one page", async ({ page }) => {
  await open(page, "/today");
  await page
    .locator('a[href="/settings"]')
    .first()
    .evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL(/\/settings$/);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  // Settings has a back control too, and stays until the next page's outline stands.
  await expect(page).toHaveURL(/job-titles/);
  const back = page.locator('#main [data-slot="page-back"]:visible').first();
  await expect(back).toBeVisible();
  // The page's own control: its outline has one too, and gives way to it.
  await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0);
  await inTheMiddle(page);
  await twice(page, back);
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("the browser's own Back in the middle of a page change", async ({ page }) => {
  await open(page, "/settings");
  await page.locator('#main a[href="/settings/job-titles"]').click();
  await expect(page).toHaveURL(/job-titles/);
  await inTheMiddle(page);
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/settings$/);
  await endedAtOnce(page);
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("a fold: opened, then tapped twice in the middle, stays open", async ({ page }) => {
  await open(page, "/me/guide");
  const topic = page.locator('[data-slot="guide-topic-toggle"]').first();
  await topic.click();
  await expect(topic).toHaveAttribute("aria-expanded", "true");
  await inTheMiddle(page);
  await twice(page, topic);
  await expect(topic).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("tabs: another one in the middle of the first one's way", async ({ page }) => {
  await open(page, `/people/${await memberIdOf(USERS.staff.email)}`);
  const tabs = page.locator('[data-slot="person-tabs"]');
  await tabs.getByRole("link", { name: "Leave" }).click();
  await inTheMiddle(page);
  await twice(page, tabs.getByRole("link", { name: "Profile" }));
  await expect(tabs.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", /.+/);
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/);
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("a panel: closed while it still comes in, and opened again", async ({ page }) => {
  await open(page, `/people/${await memberIdOf(USERS.staff.email)}`);
  const history = page.locator('[data-slot="history-open"]:visible').first();
  await history.click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeAttached();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(40);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page, "one step back, never two").toHaveURL(/\/people\/[0-9a-f-]+$/);
  await history.click();
  await expect(panel).toBeVisible();
});

test("a button that is still on its way takes the click that meets it", async ({ page }) => {
  const session = await open(page, "/settings");
  // A part that opens above a button, as a date field does above Save: 60 px of way.
  await page.evaluate(() => {
    const scene = document.createElement("div");
    scene.innerHTML = `<button id="opens" type="button">Opens</button>
      <div id="part" hidden style="height:60px"></div>
      <button id="below" type="button" style="display:block;height:24px;width:200px">Below</button>`;
    document.querySelector("#main")!.prepend(scene);
    const find = (id: string) => document.getElementById(id)!;
    find("opens").addEventListener("click", () => find("part").removeAttribute("hidden"));
    find("below").addEventListener("click", () => find("below").setAttribute("data-hit", ""));
  });
  await page.locator("#opens").click();
  await inTheMiddle(page);
  // It waits while it is read and pressed: on a slow machine it was gone from there by the press (2 Jan 2027).
  await session.send("Animation.setPlaybackRate", { playbackRate: 0 });
  const box = (await page.locator("#below").boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.125 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(page.locator("#below")).toHaveAttribute("data-hit", "");
  await nothingLeft(page);
});

test("closed, and at once something else: the tap is for what is under the window", async ({
  page,
}) => {
  await open(page, `/people/${await memberIdOf(USERS.staff.email)}`);
  const leaveTab = page.locator('[data-slot="person-tabs"]').getByRole("link", { name: "Leave" });
  const box = (await leaveTab.boundingBox())!;
  await page.locator('[data-slot="history-open"]:visible').first().click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeVisible();
  await expect
    .poll(() =>
      panel.evaluate((node) => node.getAnimations().every((one) => one.playState !== "running")),
    )
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-slot="sheet-overlay"][data-state="closed"]')).toBeAttached();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/leave/);
});

test("a window opened by mistake: one tap beside it closes it, however soon", async ({ page }) => {
  await open(page, "/tasks");
  await page.locator('[data-slot="new-task"]').click();
  const form = page.getByRole("dialog");
  await expect(form).toBeAttached();
  await page.waitForTimeout(150);
  expect(
    await form.evaluate((node) => node.getAnimations().some((one) => one.playState === "running")),
    "it still comes in",
  ).toBe(true);
  await page.mouse.click(8, 8);
  await expect(form).toHaveCount(0);
});

test("a double tap opens a window and never closes it again", async ({ page }) => {
  await open(page, "/tasks");
  const button = page.locator('[data-slot="new-task"]');
  const form = page.getByRole("dialog");
  // Its code is there the second time: the window comes before the second tap.
  await button.click();
  await expect(form).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await button.dblclick();
  await expect(form).toBeVisible();
  await page.waitForTimeout(400);
  await expect(form).toBeVisible();
});

test("the bars take a tap while the page still fades", async ({ page, isMobile }) => {
  await open(page, "/settings");
  await page.locator('#main a[href="/settings/job-titles"]').click();
  await expect(page).toHaveURL(/job-titles/);
  await inTheMiddle(page);
  // Kept as pictures, they let it through to the page under them (25 Dec 2026).
  const way = isMobile
    ? page.locator('[data-slot="bottom-nav"] a[href="/tasks"]')
    : page.locator('[data-slot="top-bar"] a[href="/notifications"]');
  const box = (await way.boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  expect(
    await way.evaluate(
      (link, { x, y }) => [
        document.documentElement.hasAttribute("data-page-fades"),
        link.contains(document.elementFromPoint(x, y)),
      ],
      at,
    ),
    "the old page still fades, and what lies under the finger",
  ).toEqual([true, true]);
  if (isMobile) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await expect(page).toHaveURL(isMobile ? /\/tasks$/ : /\/notifications$/);
  await nothingLeft(page);
});

test("a press on what glides: nothing comes over it until the finger lifts", async ({ page }) => {
  await open(page, "/settings");
  await page.evaluate(() => {
    // As a line of Settings: what it offers lies a layer up.
    const line = () =>
      '<li style="position:relative;height:60px"><div style="position:relative;z-index:1"><button type="button" style="width:100%;height:60px">Preview</button></div></li>';
    document
      .getElementById("main")!
      .insertAdjacentHTML(
        "afterbegin",
        `<section id="glides"><ul>${line()}${line()}</ul><button type="button" id="under" style="display:block;width:100%;height:60px">Add</button></section>`,
      );
  });
  await nothingLeft(page);
  const press = (place: "first" | "last") =>
    page.evaluate(async (where) => {
      const list = document.querySelector("#glides ul")!;
      const button = document.querySelector<HTMLElement>("#under")!;
      const line = list.firstElementChild!.cloneNode(true);
      if (where === "first") list.prepend(line);
      else list.append(line);
      // The movement is made: `onChange` has heard of it.
      await Promise.resolve();
      const { left, top, width, height } = button.getBoundingClientRect();
      const at = { clientX: left + width / 2, clientY: top + height / 2, bubbles: true };
      const under = () =>
        document.elementFromPoint(at.clientX, at.clientY)?.closest("button")?.textContent;
      const seen = [under()];
      const finger = { ...at, isPrimary: true, button: 0, pointerType: "mouse" };
      button.dispatchEvent(new PointerEvent("pointerdown", finger));
      seen.push(under());
      button.dispatchEvent(new PointerEvent("pointerup", finger));
      button.dispatchEvent(new MouseEvent("click", { ...at, detail: 1, cancelable: true }));
      return { seen, went: Math.round(button.getBoundingClientRect().top - top) };
    }, place);
  // Its place is the new line's, or the last line's, once all is over.
  expect(await press("first")).toEqual({ seen: ["Add", "Add"], went: 60 });
  await nothingLeft(page);
  expect(await press("last")).toEqual({ seen: ["Add", "Add"], went: 60 });
  await nothingLeft(page);
});
