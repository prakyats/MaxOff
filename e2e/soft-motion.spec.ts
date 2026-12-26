import type { Page } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * How one state becomes the next (owner, 24 Dec 2026; `core/ui/motion/soft-motion.ts`): what it must
 * never do. A movement never holds the page back, any tap ends it and lands right, nothing of it stays,
 * and with less motion asked for nothing travels. How it looks is judged by eye, not here.
 */
test.use({ storageState: storageStateFor("owner") });

/** The movement is loaded after the page. */
async function ready(page: Page) {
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

/** Nothing a movement put on the page is left on it. */
async function nothingLeft(page: Page) {
  await expect(
    page.locator(
      '[data-slot="motion-layer"], [data-leaving], [data-plate], html[data-old-page], html[data-page-fades], [data-growing]',
    ),
  ).toHaveCount(0);
}

const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().some((one) => one.constructor === Animation));

test("from page to page: the new page is live while the old one still fades", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  await slowly(page);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  const back = page.locator('#main [data-slot="page-back"]:visible').first();
  await expect(back).toBeVisible();
  await expect.poll(() => moving(page)).toBe(true);
  // In the middle of it: Back answers at once, on the right control.
  await back.click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("a window closed by its owner plays its way out, and nothing of it stays", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]').click();
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  await slowly(page);
  await page.keyboard.press("Escape");
  // Gone for hands and readers at once; its picture leaves a moment later.
  await expect(form).toHaveCount(0);
  await expect(page.locator("[data-leaving]").first()).toBeAttached();
  await expect(page.locator('[data-slot="new-task"]')).toBeFocused();
  // Any key ends it.
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("less motion: every change is plain", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withoutLiveUpdates(page);
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __moved: string[] }).__moved = seen;
    const look = () => {
      for (const one of document.getAnimations()) {
        const frames = (one.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
        const travels = frames.some(({ transform }) => transform && transform !== "none");
        if (one.constructor === Animation && one.playState === "running") seen.push("a movement");
        if (one instanceof CSSAnimation && travels) seen.push(one.animationName);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const moved = () => page.evaluate(() => (window as unknown as { __moved: string[] }).__moved);
  await page.goto("/settings");
  await ready(page);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  await expect(page).toHaveURL(/job-titles/);
  await page.locator('#main [data-slot="page-back"]:visible').first().click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(await moved()).toEqual([]);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]').click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A menu too (a laptop's account).
  const account = page.locator('[data-slot="top-bar"] button[aria-haspopup="menu"]:visible').last();
  if (await account.isVisible()) {
    await account.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  expect(await moved()).toEqual([]);
});

/** The windows on their way out as pictures, from the lowest to the one on top. */
const leavingOrder = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-leaving]")].map((node) => node.dataset.slot),
  );

test("windows leave as they stood: each before its own veil, a question before its form", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]').click();
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  await slowly(page);
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  // What lies at the window's middle, were it not out of reach: its own words, not the veil.
  const onTop = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>("[data-leaving]")];
    for (const node of nodes) {
      node.removeAttribute("inert");
      node.style.setProperty("pointer-events", "auto", "important");
    }
    const windowNode = nodes.find((node) => !node.dataset.slot?.endsWith("-overlay"))!;
    const box = windowNode.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + Math.min(box.height / 2, 60),
    );
    return windowNode.contains(hit);
  });
  expect(onTop, "the window stands before its veil").toBe(true);
  expect((await leavingOrder(page))[0]).toMatch(/-overlay$/);
  await page.keyboard.press("Shift");
  // A form and the question over it, taken away in one go, each with its veil.
  const stood = ["dialog-overlay", "form", "alert-dialog-overlay", "question"];
  await page.evaluate(async (slots) => {
    const nodes = slots.map((slot) => {
      const node = document.createElement("div");
      node.dataset.slot = slot;
      node.dataset.state = "open";
      if (!slot.endsWith("-overlay")) node.setAttribute("role", "dialog");
      node.style.cssText = "position:fixed;inset:0;animation:pulse 1s";
      return node;
    });
    document.body.append(...nodes);
    await new Promise((done) => requestAnimationFrame(done));
    for (const node of nodes) node.remove();
  }, stood);
  expect(await leavingOrder(page)).toEqual(stood);
});

test("a phone's bar at the foot stays there while the calendar above it grows", async ({
  page,
}, info) => {
  test.skip(info.project.name === "desktop", "a phone's");
  await withoutLiveUpdates(page);
  await page.goto("/calendar");
  await ready(page);
  const handle = page.locator('button[data-slot="calendar-handle"]');
  const sizes = page.locator('[data-slot="calendar-phone"]');
  const bar = page.locator('[data-slot="sticky-actions"]:visible');
  await expect(bar).toBeVisible();
  const foot = Math.round((await bar.boundingBox())!.y);
  await slowly(page);
  // The three sizes, round once: the week's strip grows into the month in one of them.
  for (let tap = 0; tap < 4; tap += 1) {
    const size = await sizes.getAttribute("data-size");
    // A tap in the middle of the last one's movement would start none.
    await expect.poll(() => moving(page)).toBe(false);
    await handle.click();
    await expect(sizes).not.toHaveAttribute("data-size", size ?? "");
    // In the middle of it: at this speed it takes a second and a half.
    await page.waitForTimeout(100);
    // The whole month fills the screen and has no bar.
    if ((await sizes.getAttribute("data-size")) === "3") continue;
    expect(Math.round((await bar.boundingBox())!.y), `after tap ${tap + 1}`).toBe(foot);
  }
});

test("a line that leaves fades as it looked, or is simply gone where it can't", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  await slowly(page);
  const leaves = (look: string) =>
    page.evaluate(async (display) => {
      document.querySelector("#scene")?.remove();
      const scene = document.createElement("div");
      scene.id = "scene";
      // As Claims on a laptop: its columns come from the list it stands in.
      scene.innerHTML = `<style>
        #scene { container: scene / inline-size; }
        @container scene (width > 1px) { #scene li, li.leaver { display: ${display}; } }
        li.leaver span { display: block; }
        </style><ul>${"<li class='leaver'><span>A name</span><span>A day</span></li>".repeat(3)}</ul>`;
      document.querySelector("#main")!.prepend(scene);
      await new Promise((done) => setTimeout(done, 60));
      scene.querySelector("li")!.remove();
      await new Promise((done) => requestAnimationFrame(done));
      const layers = document.querySelectorAll('[data-slot="motion-layer"] li').length;
      document.querySelectorAll('[data-slot="motion-layer"]').forEach((node) => node.remove());
      return layers;
    }, look);
  expect(await leaves("list-item"), "its look is its own: it fades").toBe(1);
  expect(await leaves("flex"), "its look was its list's: gone, as before").toBe(0);
});

test("a tab's plate is there from the moment it has arrived", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/calendar?view=month");
  await ready(page);
  const week = page.locator("#main").getByRole("link", { name: "Week", exact: true });
  test.skip(!(await week.isVisible()), "a phone's calendar has no such tabs");
  await week.click();
  await expect(week).toHaveAttribute("aria-current", /.+/);
  await nothingLeft(page);
  const plate = () => week.evaluate((node) => getComputedStyle(node).backgroundColor);
  const first = await plate();
  await page.waitForTimeout(200);
  expect(await plate(), "it never comes in a second time").toBe(first);
});

test("a tick answers at once: what changes inside a control never fades", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  // The task page's step: its box gives way to a spinner and comes back ticked (25 Dec 2026: it blinked).
  await page.evaluate(() => {
    const label = document.createElement("label");
    label.id = "step";
    label.innerHTML = '<button type="button" id="box">0</button> A step';
    label.querySelector("#box")!.addEventListener("click", () => {
      const ticked = document.createElement("button");
      ticked.id = "ticked";
      ticked.textContent = "1";
      label.querySelector("#box")!.replaceWith(ticked);
    });
    document.querySelector("#main")!.prepend(label);
  });
  await slowly(page);
  await page.locator("#box").click();
  await expect(page.locator("#ticked")).toHaveCSS("opacity", "1");
  expect(await page.locator("#ticked").evaluate((node) => node.getAnimations().length)).toBe(0);
});

test("a panel about one thing leaves whole, not as an empty card", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  await slowly(page);
  // As a person's day in Approvals: closed and emptied in the same moment.
  const held = await page.evaluate(async () => {
    const panel = document.createElement("div");
    panel.setAttribute("role", "dialog");
    panel.dataset.state = "open";
    panel.innerHTML = "<h2>A person</h2><div><p>Present</p><p>10:06 am</p></div>";
    document.body.append(panel);
    await new Promise((done) => requestAnimationFrame(done));
    const before = [panel.offsetHeight, panel.textContent];
    panel.dataset.state = "closed";
    panel.style.animation = "pulse 1s";
    panel.querySelector("h2")!.textContent = "";
    panel.querySelector("div")!.replaceChildren();
    await new Promise((done) => requestAnimationFrame(done));
    const after = [panel.offsetHeight, panel.textContent];
    const out = [...panel.querySelectorAll("p")].every((part) => part.hasAttribute("inert"));
    return { before, after, out };
  });
  expect(held.after).toEqual(held.before);
  expect(held.out, "out of reach").toBe(true);
  // A key ends it: nothing of it could be met by a window opened anew.
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("New task grows in one movement once its type is chosen, and is written in all the way", async ({
  page,
}, info) => {
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]:visible').click();
  const form = page.locator('[data-slot="task-form-dialog"]');
  await expect(form.locator('[data-field="task-type"]')).toBeVisible();
  await animationsSettled(page);
  const small = (await form.boundingBox())!;
  await form.locator('[data-field="task-type"]').click();
  await animationsSettled(page);
  await slowly(page);
  await page
    .getByRole("option", { name: /^Normal/ })
    .first()
    .click();
  await expect(form).toHaveAttribute("data-growing", /.*/);
  // The ground under it has the size of this moment, its own fill and corners; the form is all there.
  const ground = page.locator('body > [data-slot="motion-layer"]:has(+ [data-growing])');
  const now = (await ground.boundingBox())!;
  const large = (await form.boundingBox())!;
  expect(now.height).toBeGreaterThanOrEqual(small.height);
  expect(now.height, "still on its way").toBeLessThan(large.height - 20);
  expect(
    await ground.evaluate((node) => getComputedStyle(node).backgroundColor),
    "never a window without its ground",
  ).not.toMatch(/, 0\)$/);
  await expect(form.getByLabel("Deadline")).toBeAttached();
  const title = form.getByLabel("Title");
  if (info.project.name !== "desktop") await title.focus();
  await expect(title).toBeFocused();
  // As a hand writes it: the capital comes with its Shift.
  await page.keyboard.press("Shift+A");
  await page.keyboard.type(" reel");
  await expect(title).toHaveValue("A reel");
  await expect(form, "a word written doesn't cut it short").toHaveAttribute("data-growing", /.*/);
  // A key that does something ends it, at its place.
  await page.keyboard.press("ArrowDown");
  await expect(form).not.toHaveAttribute("data-growing", /.*/);
  await nothingLeft(page);
  expect(await form.boundingBox()).toEqual(large);
});

test("a window that asks for a reason goes with its edge, title and all, when it says one is missing", async ({
  page,
}, info) => {
  // Its form around everything has no box of its own; the title used to be at its new place at once.
  const title = `Grows ${info.project.name}`;
  await removeTasksTitled(title);
  const { email, password } = USERS.owner;
  const staffId = await memberIdOf(USERS.staff.email);
  const taskId = await rpcAs<string>(email, password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 40), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: [],
  });
  await withoutLiveUpdates(page);
  await page.goto(`/tasks/${taskId}`);
  await ready(page);
  await page.getByRole("button", { name: "Task actions" }).click();
  await page.getByRole("menuitem", { name: /hold/i }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog.getByRole("textbox")).toBeVisible();
  await animationsSettled(page);
  const under = (top: string) =>
    dialog.evaluate((open, edge) => {
      const from = edge === "plate" ? open.previousElementSibling! : open;
      return (
        open.querySelector("h2")!.getBoundingClientRect().top - from.getBoundingClientRect().top
      );
    }, top);
  const before = await under("window");
  await slowly(page);
  await dialog.getByRole("button", { name: "Put on hold" }).click();
  await expect(dialog).toHaveAttribute("data-growing", /.*/);
  expect(Math.abs((await under("plate")) - before), "the title keeps its place").toBeLessThan(1);
  await page.keyboard.press("ArrowDown");
  await nothingLeft(page);
  await removeTasksTitled(title);
});

test.describe("Crew", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("what comes in between two things is seen once the lower one has passed", async ({
    page,
  }) => {
    await withoutLiveUpdates(page);
    await page.goto("/leave");
    await ready(page);
    await page.getByRole("button", { name: "Request leave" }).first().click();
    const form = page.getByRole("dialog", { name: "Request leave" });
    await form.getByRole("combobox", { name: "Kind of leave" }).click();
    await animationsSettled(page);
    await slowly(page);
    await page.getByRole("option", { name: "Half day" }).click();
    await expect(form).toHaveAttribute("data-growing", /.*/);
    /** How much two texts lie on one spot, times how well the new one is seen. */
    const worst = await form.evaluate(async (open) => {
      const reason = open.querySelector("textarea")!;
      const half = [...open.querySelectorAll("label")].find((label) =>
        label.textContent?.startsWith("Afternoon"),
      )!;
      const seen = () => {
        let opacity = 1;
        for (let up: Element | null = half; up !== null && up !== open; up = up.parentElement)
          opacity *= Number(getComputedStyle(up).opacity);
        return opacity;
      };
      let most = 0;
      while (open.hasAttribute("data-growing")) {
        const over = half.getBoundingClientRect().bottom - reason.getBoundingClientRect().top;
        if (over > 0) most = Math.max(most, seen());
        await new Promise((done) => requestAnimationFrame(done));
      }
      return { most, last: seen() };
    });
    expect(worst.most).toBeLessThan(0.1);
    expect(worst.last).toBe(1);
  });
});
