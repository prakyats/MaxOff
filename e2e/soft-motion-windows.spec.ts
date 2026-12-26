import type { Locator, Page } from "@playwright/test";

import { addISTDays, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  closeKeyboard,
  hydrated,
  openKeyboard,
  storageStateFor,
  withoutLiveUpdates,
} from "./helpers";

/**
 * A window that grows or shrinks while it stands (`grow` in `core/ui/motion/soft-motion.ts`), at the moments
 * that went wrong in the review of 25 Dec 2026. With real scroll bars: a test browser hides them, and they
 * were what made New task hop.
 */
test.use({
  storageState: storageStateFor("owner"),
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

async function ready(page: Page, path: string) {
  await withoutLiveUpdates(page);
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
  // The page's own coming in is over (why: `open` in soft-motion-interrupted.spec.ts).
  await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0);
  await animationsSettled(page);
}

/** Every movement lasts eight times as long, so a test can act in the middle of one. */
async function slowly(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.125 });
}

/** New task, open on its list of types. */
async function newTask(page: Page): Promise<Locator> {
  await ready(page, "/tasks");
  await page.locator('[data-slot="new-task"]:visible').click();
  const form = page.locator('[data-slot="task-form-dialog"]');
  await form.locator('[data-field="task-type"]').click();
  await animationsSettled(page);
  return form;
}
const normal = (page: Page) => page.getByRole("option", { name: /^Normal/ }).first();

interface Frame {
  growing: boolean;
  /** Its own size, and the room in it. */
  size: number[];
  /** What it stands on: its own ground, or the plate's. */
  ground: boolean;
  /** A plate in sight with no window that grows right after it. */
  alone: boolean;
}
/** From now on, every frame of the window. */
async function watch(form: Locator) {
  await form.evaluate((open) => {
    const frames: Frame[] = [];
    Object.assign(window, { __frames: frames });
    const own = getComputedStyle(open).backgroundColor;
    const filled = (part: Element) => getComputedStyle(part).backgroundColor === own;
    const look = () => {
      const element = open as HTMLElement;
      const plates = [...document.querySelectorAll('body > [data-slot="motion-layer"]')].filter(
        (plate) => plate.checkVisibility() && filled(plate),
      );
      const under = plates.find((plate) => plate.nextElementSibling === open);
      if (open.isConnected) {
        frames.push({
          growing: open.hasAttribute("data-growing"),
          size: [
            element.offsetWidth,
            element.offsetHeight,
            element.clientWidth,
            element.querySelector("form")?.clientWidth ?? 0,
          ],
          ground: filled(open) || under !== undefined,
          alone: plates.length > 0 && !(open.getAttribute("data-state") === "open"),
        });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);

test("New task has its last size from its first frame, with no scroll bar on the way, and one ground", async ({
  page,
  isMobile,
}) => {
  // Room for all of it standing still.
  if (!isMobile) await page.setViewportSize({ width: 1366, height: 900 });
  const form = await newTask(page);
  await watch(form);
  await normal(page).click();
  await expect(form).toHaveAttribute("data-growing", /.*/);
  await expect(form).not.toHaveAttribute("data-growing", /.*/);
  await animationsSettled(page);
  const frames = await seen(page);
  const last = frames.at(-1)!;
  const grown = frames.filter((frame) => frame.growing);
  expect(grown.length).toBeGreaterThan(0);
  expect(new Set(grown.map(({ size }) => size.join()))).toEqual(new Set([last.size.join()]));
  expect(frames.every((frame) => frame.ground)).toBe(true);
});

test("its own ground is there at once when the movement is over, however it eases by itself", async ({
  page,
}) => {
  const form = await newTask(page);
  // As a panel's does.
  await form.evaluate((open) => {
    (open as HTMLElement).style.transition = "background-color 400ms";
  });
  await watch(form);
  await normal(page).click();
  await expect(form).toHaveAttribute("data-growing", /.*/);
  await expect(form).not.toHaveAttribute("data-growing", /.*/);
  await page.waitForTimeout(200);
  expect((await seen(page)).filter((frame) => !frame.ground)).toEqual([]);
});

test("a change after a scroll in the window throws nothing back", async ({ page }) => {
  const form = await newTask(page);
  await normal(page).click();
  await animationsSettled(page);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 520 });
  const title = form.getByLabel("Title");
  await title.click();
  const moved = await form.evaluate(async (open) => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const scroller = [open, ...open.querySelectorAll("*")].find((part) => {
      const { overflowY } = getComputedStyle(part);
      return /auto|scroll/.test(overflowY) && part.scrollHeight > part.clientHeight + 40;
    });
    if (scroller === undefined) return "nothing scrolls";
    scroller.scrollTop = 40;
    await frame();
    await frame();
    const field = open.querySelector('[name="title"]')!;
    const at = field.getBoundingClientRect().top;
    const late = document.createElement("p");
    late.textContent = "Saved";
    open.querySelector("form")!.append(late);
    await frame();
    return Math.round(Math.abs(field.getBoundingClientRect().top - at));
  });
  expect(moved).toBeLessThan(2);
});

test("an answer that changes no window's size moves nothing in it", async ({ page, isMobile }) => {
  test.skip(isMobile, "the names stand in the window on a laptop only");
  const form = await newTask(page);
  await normal(page).click();
  await animationsSettled(page);
  await page.evaluate(() => {
    const moved: string[] = [];
    Object.assign(window, { __moved: moved });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...given) {
      if (JSON.stringify(given[0]).includes("translate")) moved.push(this.textContent ?? "");
      return animate.apply(this, given);
    };
  });
  // Every name gets its day under it, and the free ones come first.
  const answer = page.waitForResponse("**/api/tasks/availability*");
  await form.getByLabel("Deadline").fill(addISTDays(todayIST(), 20));
  await answer;
  await expect(form.locator('[data-slot="picker-list"]')).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved)).toEqual(
    [],
  );
});

test("a phone's keyboard that comes or goes ends the movement at its place", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's keyboard");
  const form = await newTask(page);
  await slowly(page);
  await normal(page).click();
  await expect(form).toHaveAttribute("data-growing", /.*/);
  await openKeyboard(page, 300);
  await expect(form).not.toHaveAttribute("data-growing", /.*/, { timeout: 500 });
  await expect(page.locator('body > [data-slot="motion-layer"]')).toHaveCount(0);
  await closeKeyboard(page);
});

test("closed while it still grows, it leaves nothing behind", async ({ page }) => {
  const form = await newTask(page);
  await slowly(page);
  await watch(form);
  await normal(page).click();
  await expect(form).toHaveAttribute("data-growing", /.*/);
  await page.evaluate(() => window.history.back());
  await expect(form).toHaveCount(0);
  const frames = await seen(page);
  expect(frames.filter((frame) => frame.alone || !frame.ground)).toEqual([]);
});

test("a window that wasn't looked at changes at once", async ({ page }) => {
  await ready(page, "/settings/days-off");
  await page.getByRole("button", { name: "Add holiday" }).click();
  const form = page.getByRole("dialog", { name: "Add a holiday" });
  await animationsSettled(page);
  await watch(form);
  const before = (await form.boundingBox())!.height;
  await form.getByRole("button", { name: /^Add/ }).click();
  await expect.poll(async () => (await form.boundingBox())!.height).toBeGreaterThan(before);
  expect((await seen(page)).some((frame) => frame.growing)).toBe(false);
});

test("the browser's own second click of a tap on a tick's words is no second tap", async ({
  page,
}) => {
  await ready(page, "/settings");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<label id="words" style="position:fixed;z-index:99;left:20px;top:200px;width:200px;height:44px">Words
       <input id="tick" type="checkbox" style="margin-left:150px"></label>
       <i data-slot="x-overlay" data-state="closed"></i>`,
    );
  });
  await page.mouse.click(40, 215);
  expect(await page.locator("#tick").isChecked()).toBe(true);
});

test("the second half of a double tap reaches no row of the page the first one opened; a tap 0.4 s later does", async ({
  page,
}) => {
  await ready(page, "/settings");
  const link = page.locator('#main a[href="/settings/job-titles"]');
  // It closes its panel too, as a link in one does; what comes is judged by the events' own times.
  const first = await link.evaluate((row) => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<i data-slot="x-overlay" data-state="closed"></i>',
    );
    const at = performance.now();
    const click = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
      clientX: 100,
      clientY: 300,
    });
    Object.defineProperty(click, "timeStamp", { value: at });
    row.dispatchEvent(click);
    return at;
  });
  await expect(page).toHaveURL(/job-titles$/);
  const reached = (after: number) =>
    page.evaluate((at) => {
      const row = document.querySelector("#main")!;
      let met = false;
      const meet = () => (met = true);
      row.addEventListener("click", meet);
      const click = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        detail: 2,
        clientX: 102,
        clientY: 301,
      });
      Object.defineProperty(click, "timeStamp", { value: at });
      row.dispatchEvent(click);
      row.removeEventListener("click", meet);
      return met;
    }, first + after);
  // The same spot, a window still on its way out: only the time tells a double tap from a person's next tap.
  await expect(page.locator('[data-slot="x-overlay"][data-state="closed"]')).toBeAttached();
  expect(await reached(150), "0.15 s after the first").toBe(false);
  expect(await reached(400), "0.4 s after the first").toBe(true);
});

test.describe("Crew", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("a window that shrinks keeps its title and buttons in sight and in reach", async ({
    page,
  }) => {
    await ready(page, "/leave");
    await page.getByRole("button", { name: "Request leave" }).first().click();
    const form = page.getByRole("dialog", { name: "Request leave" });
    const kind = form.getByRole("combobox", { name: "Kind of leave" });
    await kind.click();
    await page.getByRole("option", { name: "Half day" }).click();
    await animationsSettled(page);
    await kind.click();
    await animationsSettled(page);
    await slowly(page);
    await page.getByRole("option", { name: "Leave", exact: true }).click();
    await expect(form).toHaveAttribute("data-growing", /.*/);
    // The list of kinds, slowed down too, holds the window back until it has gone.
    await page.evaluate(() => {
      for (const one of document.getAnimations()) if (one instanceof CSSAnimation) one.finish();
    });
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(form).toHaveAttribute("data-growing", /.*/);
    const under = await form.evaluate((open) => {
      const parts = [open.querySelector("h2")!, open.querySelector('button[type="submit"]')!];
      return parts.map((part) => {
        const { left, top, width, height } = part.getBoundingClientRect();
        const met = document.elementFromPoint(left + Math.min(width / 2, 20), top + height / 2);
        return met !== null && (part.contains(met) || met.contains(part)) && open.contains(met);
      });
    });
    expect(under).toEqual([true, true]);
    // Laid out once, at its last size.
    expect(await form.evaluate((open) => open.scrollWidth - open.clientWidth)).toBeLessThan(2);
  });
});

test("windows, their veil and menus move by place and opacity alone, a phone's sheet by its place", async ({
  page,
  isMobile,
}) => {
  // With a `blur(0)` moved beside it, over a veil's blur, Chrome could stop drawing the page for good (`motion.css`).
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __moved: seen });
    addEventListener(
      "animationstart",
      ({ target }) => {
        if (!(target instanceof Element) || target.closest("[data-state]") !== target) return;
        const names = target
          .getAnimations()
          .filter((one) => one instanceof CSSAnimation)
          .flatMap((one) => (one.effect as KeyframeEffect).getKeyframes())
          .flatMap((frame) => Object.keys(frame))
          .filter((name) => !["offset", "computedOffset", "easing", "composite"].includes(name));
        const what = target.getAttribute("data-slot") ?? target.getAttribute("role");
        const state = target.getAttribute("data-state");
        seen.push(`${what} ${state}: ${[...new Set(names)].sort().join(", ")}`);
      },
      true,
    );
  });
  const moved = async () =>
    new Set(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved));

  await ready(page, "/tasks");
  await page.locator('[data-slot="new-task"]:visible').click();
  const form = page.locator('[data-slot="task-form-dialog"]');
  await expect(form).toBeVisible();
  await animationsSettled(page);
  await page.goBack();
  await expect(form).toBeHidden();
  const sheet = isMobile ? "transform" : "opacity, transform";
  expect(await moved()).toEqual(
    new Set([
      "dialog-overlay open: opacity, transform",
      `task-form-dialog open: ${sheet}`,
      "dialog-overlay closed: opacity, transform",
      `task-form-dialog closed: ${sheet}`,
    ]),
  );

  // A row's ⋯ on a laptop, More on a phone.
  await ready(page, "/people");
  const opener = isMobile ? '[data-nav="more"]' : 'main [aria-haspopup="menu"]';
  await page.locator(`${opener}:visible`).first().click();
  await expect(page.locator('[role="menu"], [data-slot="more-sheet"]').first()).toBeVisible();
  await animationsSettled(page);
  const menu = [...(await moved())];
  expect(menu.length).toBeGreaterThan(0);
  expect(menu.filter((one) => one.includes("filter"))).toEqual([]);
});

test("a window pressed while it still comes in stands still under the finger until it lifts", async ({
  page,
}) => {
  await ready(page, "/tasks");
  const opener = page.locator('[data-slot="new-task"]:visible');
  const tops = await opener.evaluate(async (button: HTMLElement) => {
    const frame = () => new Promise<number>((seen) => requestAnimationFrame(seen));
    button.click();
    const form = () => document.querySelector<HTMLElement>('[data-slot="task-form-dialog"]');
    const way = () =>
      form()
        ?.getAnimations()
        .find((one) => one instanceof CSSAnimation);
    while (Number(way()?.currentTime ?? 0) < 40) await frame();
    // A finger comes between two frames, not in one: a pause that waits for the next has let it go on by then.
    await new Promise((over) => setTimeout(over));
    const top = () => form()!.getBoundingClientRect().top;
    const field = form()!.querySelector("input, button")!;
    const { left, top: y } = field.getBoundingClientRect();
    const seen = [top()];
    field.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: left + 4,
        clientY: y + 4,
        bubbles: true,
        isPrimary: true,
        button: 0,
      }),
    );
    for (let frames = 0; frames < 4; frames += 1) {
      seen.push(top());
      await frame();
    }
    return seen;
  });
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(0.1);
});
