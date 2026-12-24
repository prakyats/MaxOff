import { type Locator, type Page, type Route } from "@playwright/test";

import { systemClock } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  expectSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  pageLive,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  storageStateFor,
  taskTypeId,
  taskView,
  USERS,
} from "./helpers";

/**
 * Taps before hydration (ARCHITECTURE §14.2 l, task 2.8). Until React hydrates, the back
 * control, view controls and installed tabs are plain links; the inline pre-hydration script
 * gives them the app's own moves so a fast tap on a slow phone never stacks history (the 2.7b
 * finding: the ‹ back went forward to the parent).
 *
 * Hydration is held off for good by never answering the page's script chunks, so every tap here
 * is guaranteed to land before hydration, on every document the test opens. `history.length`
 * tells a push (it grows) from a replace or a back (it does not). History moves wait for the
 * commit only: with the scripts held, `load` never fires.
 *
 * Since 2026-10-01 (owner) the script **holds** such a tap for the app instead of loading the
 * destination: the full loads the first group proves are its fallback after `PRE_HYDRATION_WAIT_MS`
 * (the scripts never came). The last group holds the scripts only until the tap has landed, and
 * proves the held tap is acknowledged at once (§14.1: the pressed state and the progress bar within
 * 100 ms) and then made by the app itself, in the same document: the reload guard (`fixtures.ts`)
 * fails it on any document load.
 */
async function holdHydration(page: Page) {
  await page.route(/\/_next\/static\/chunks\/.+\.js/, () => {
    // Never answered: the app cannot hydrate.
  });
}

async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "commit" });
  await expect(pageHeader(page)).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-chrome");
}

const historyLength = (page: Page) => page.evaluate(() => history.length);
const backControl = (page: Page) => page.locator('[data-slot="page-back"]:visible');
const tab = (page: Page, href: string) =>
  page.locator(`[data-slot="bottom-nav"] a[href="${href}"]`);
const bell = (page: Page) => page.locator('[data-slot="header-bell"]:visible');

test.describe("before hydration, installed at phone width", () => {
  test.use({ storageState: storageStateFor("owner") });
  // With the scripts held, the app never takes a held tap over, so the script makes each move
  // itself as a document load (`PRE_HYDRATION_WAIT_MS`): the loads here are the point.
  test.use({ documentLoads: "allowed" });
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test.beforeEach(async ({ page }) => {
    await runInstalled(page);
    await holdHydration(page);
  });

  test("the back control goes back instead of forward to the parent", async ({ page }) => {
    // The full board under Today (6.2), where every person is a row.
    await open(page, "/today/people");
    await page.locator('[data-slot="board-row"]').first().click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    await expect(pageHeader(page)).toBeVisible();
    const length = await historyLength(page);

    await backControl(page).click();
    await expect(page).toHaveURL(/\/today\/people$/);
    expect(await historyLength(page)).toBe(length);
    // Back went back: the detail is ahead, not beneath.
    await page.goForward({ waitUntil: "commit" });
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
  });

  test("opened directly, the back control replaces itself with the parent", async ({ page }) => {
    await open(page, "/today/people");
    await page.locator('[data-slot="board-row"]').first().click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    const detail = page.url();

    const fresh = await page.context().newPage();
    await runInstalled(fresh);
    await holdHydration(fresh);
    await open(fresh, detail);
    // A new window starts on about:blank, which is not an entry of ours.
    const length = await historyLength(fresh);

    await backControl(fresh).click();
    await expect(fresh).toHaveURL(/\/people$/);
    expect(await historyLength(fresh)).toBe(length);
  });

  test("a view control replaces its entry", async ({ page }) => {
    await open(page, "/today/people");
    await page.locator('[data-slot="board-row"]').first().click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    await expect(pageHeader(page)).toBeVisible();
    const length = await historyLength(page);

    await page.locator('[data-slot="person-tabs"]').getByRole("link", { name: "Month" }).click();
    await expect(page).toHaveURL(/\/month$/);
    expect(await historyLength(page)).toBe(length);
    // One back leaves the person, as after hydration.
    await page.goBack({ waitUntil: "commit" });
    await expect(page).toHaveURL(/\/today\/people$/);
  });

  test("tabs keep the stack at [home, tab]", async ({ page }) => {
    await open(page, "/today");
    const home = await historyLength(page);

    await tab(page, "/approvals").click();
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(pageHeader(page)).toBeVisible();
    expect(await historyLength(page)).toBe(home + 1);

    await tab(page, "/tasks").click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(pageHeader(page)).toBeVisible();
    expect(await historyLength(page)).toBe(home + 1);

    // Home is beneath: tapping it goes back rather than stacking a third entry.
    await tab(page, "/today").click();
    await expect(page).toHaveURL(/\/today$/);
    await page.goForward({ waitUntil: "commit" });
    await expect(page).toHaveURL(/\/tasks$/);
  });
});

test.describe("after hydration, installed at phone width", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test("each enhanced link marks itself live, so the script leaves it to the app", async ({
    page,
  }) => {
    await runInstalled(page);
    await page.goto("/today/people");
    await pageLive(page);
    await page.locator('[data-slot="board-row"]').first().click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    await expect(backControl(page)).toHaveAttribute("data-live", "");
    await expect(
      page.locator('[data-slot="person-tabs"]').getByRole("link", { name: "Month" }),
    ).toHaveAttribute("data-live", "");
    await expect(tab(page, "/approvals")).toHaveAttribute("data-live", "");
    await expect(bell(page)).toHaveAttribute("data-live", "");
  });
});

test.describe("a tap before hydration is held for the app, installed at phone width", () => {
  test.use({ storageState: storageStateFor("owner") });
  // The scripts are held by `page.route`; a service worker serving `/_next/static` from its cache
  // would answer them out of Playwright's sight (as in `tap-feedback.spec.ts`).
  test.use({ serviceWorkers: "block" });
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  /**
   * One held tap (the owner's condition for the hold, ARCHITECTURE §14.2 l): a fresh installed
   * window on `path`, its scripts held until the tap has landed, so the tap is guaranteed to come
   * before hydration and hydration is guaranteed to come after it, well inside
   * `PRE_HYDRATION_WAIT_MS`. Measured in the page, so the test's own round trips never count:
   * the pressed look in the first frame after the pointer goes down, the bar in the first frame
   * after the click. Then the app makes the move itself: the destination, the history length the
   * hydrated app would leave, the bar finished, and the same document (the reload guard,
   * `fixtures.ts`, fails the test on any document load it did not ask for).
   */
  async function heldTap(
    page: Page,
    path: string,
    control: (page: Page) => Locator,
    arrives: { url: RegExp; screen: (page: Page) => Locator; historyGrowth: number },
  ) {
    const fresh = await page.context().newPage();
    await runInstalled(fresh);
    const heldChunks: Route[] = [];
    let chunksFlow = false;
    await fresh.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
      if (chunksFlow) return route.fallback();
      heldChunks.push(route);
    });
    const releaseChunks = async () => {
      chunksFlow = true;
      for (const route of heldChunks.splice(0)) await route.fallback();
    };
    await fresh.addInitScript(() => {
      type Press = { transform: string; tint: string; elapsed: number };
      type Tap = { elapsed: number; pending: boolean; barOpacity: string };
      const w = window as unknown as { __press?: Press; __tap?: Tap; __sameDocument?: true };
      w.__sameDocument = true;
      window.addEventListener(
        "pointerdown",
        (event) => {
          const link = (event.target as Element | null)?.closest("a[href]");
          if (!link || w.__press) return;
          requestAnimationFrame((frame) => {
            const style = getComputedStyle(link);
            w.__press = {
              transform: style.transform,
              tint: style.backgroundImage,
              elapsed: frame - event.timeStamp,
            };
          });
        },
        true,
      );
      window.addEventListener(
        "click",
        (event) => {
          if (w.__tap) return;
          requestAnimationFrame((frame) => {
            const bar = document.querySelector('[data-slot="nav-progress-bar"]');
            w.__tap = {
              elapsed: frame - event.timeStamp,
              pending: document.documentElement.hasAttribute("data-nav-pending"),
              barOpacity: bar ? getComputedStyle(bar).opacity : "no bar",
            };
          });
        },
        true,
      );
    });
    await open(fresh, path);
    const link = control(fresh);
    await expect(link).toBeVisible();
    // The page takes the loading screen's place with controls of its own. Until it has, the one found
    // here can be gone before its box is read, and then has none (the bell, CI, 22 Dec 2026).
    await expectSettled(fresh);
    await expect(link, "the tap lands before hydration").not.toHaveAttribute("data-live");
    const length = await historyLength(fresh);

    const box = await link.boundingBox();
    if (!box) throw new Error("the control is not on screen");
    await fresh.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await fresh.mouse.down();
    await fresh.waitForFunction(() => "__press" in window);
    // The click: the head script holds it; the scripts are let through right after.
    await fresh.mouse.up();
    await fresh.waitForFunction(() => "__tap" in window);
    await releaseChunks();

    const seen = await fresh.evaluate(() => {
      const w = window as unknown as {
        __press: { transform: string; tint: string; elapsed: number };
        __tap: { elapsed: number; pending: boolean; barOpacity: string };
      };
      return { press: w.__press, tap: w.__tap };
    });
    // Acknowledged at once (§14.1), although nothing of the app has run yet.
    expect(seen.press.elapsed, "the pressed state, within 100 ms").toBeLessThan(100);
    expect(seen.press.transform, "the 0.97 press").not.toBe("none");
    expect(seen.press.tint, "the neutral tint").toContain("gradient");
    expect(seen.tap.elapsed, "the bar, within 100 ms").toBeLessThan(100);
    expect(seen.tap.pending, "the navigation is pending").toBe(true);
    expect(seen.tap.barOpacity, "the bar is showing").toBe("1");

    // Replayed once the link is live: the app's own move, in this document.
    await expect(fresh).toHaveURL(arrives.url);
    await hydrated(fresh);
    await expect(arrives.screen(fresh), "the destination screen").toBeVisible();
    await expect(fresh.locator("html")).not.toHaveAttribute("data-nav-pending");
    expect(await historyLength(fresh), "the hydrated app's history").toBe(
      length + arrives.historyGrowth,
    );
    expect(
      await fresh.evaluate(
        () => (window as unknown as { __sameDocument?: true }).__sameDocument === true,
      ),
      "the same document: the app made the move",
    ).toBe(true);
    await fresh.close();
  }

  /** A person's page, found through the hydrated app (a detail with a back control). */
  async function detailUrl(page: Page) {
    await runInstalled(page);
    await page.goto("/today/people");
    await hydrated(page);
    await page.locator('[data-slot="board-row"]').first().click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    return page.url();
  }

  test("the back control: pressed and the bar within 100 ms, then the app's replace, no reload", async ({
    page,
  }) => {
    await heldTap(page, await detailUrl(page), backControl, {
      url: /\/people$/,
      screen: (fresh) => pageHeader(fresh).getByRole("heading", { name: "People", exact: true }),
      historyGrowth: 0,
    });
  });

  test("a view control: pressed and the bar within 100 ms, then the app's replace, no reload", async ({
    page,
  }) => {
    await heldTap(
      page,
      await detailUrl(page),
      (fresh) => fresh.locator('[data-slot="person-tabs"]').getByRole("link", { name: "Month" }),
      {
        url: /\/people\/[^/]+\/month$/,
        // The person's views mark the one on screen.
        screen: (fresh) =>
          fresh
            .locator('[data-slot="person-tabs"]')
            .locator('a[aria-current="page"]', { hasText: "Month" }),
        historyGrowth: 0,
      },
    );
  });

  test("a tab: pressed and the bar within 100 ms, then the app's push from home, no reload", async ({
    page,
  }) => {
    await heldTap(page, "/today", (fresh) => tab(fresh, "/approvals"), {
      url: /\/approvals$/,
      screen: (fresh) => pageHeader(fresh).getByRole("heading", { name: "Approvals", exact: true }),
      historyGrowth: 1,
    });
  });

  test("the title bar's bell: pressed and the bar within 100 ms, then the app's push, no reload", async ({
    page,
  }) => {
    // The bell hydrates with its streamed page, after the shell (issue #49: a tap in that gap
    // loaded /notifications as a new document on CI).
    await heldTap(page, "/today", bell, {
      url: /\/notifications$/,
      screen: (fresh) => pageHeader(fresh).getByRole("heading", { name: "Alerts", exact: true }),
      historyGrowth: 1,
    });
  });
});

/**
 * v2.0 X3 (d): the calendar's handle and day boxes are buttons, not links, and the calendar's
 * chunk lands after the shell has hydrated, so a tap in that gap was lost (CI 42155785736: the
 * handle did not grow; a day box opened nothing). They carry `data-hold-tap`: the head script
 * holds such a tap until React has the button (`data-live`) and replays it once. Here the
 * calendar's scripts are held until the tap has landed, so it is guaranteed to come before
 * hydration, then let through: the tap must still take effect, once.
 */
test.describe("a tap on the calendar before its script is live is held, never lost", () => {
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });
  test.skip(({ isMobile }) => !isMobile, "the phone's calendar: its handle and day boxes");

  async function beforeHydration(page: Page) {
    const held: Route[] = [];
    let flow = false;
    await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
      if (flow) return route.fallback();
      held.push(route);
    });
    await page.goto("/calendar", { waitUntil: "commit" });
    await expect(pageHeader(page)).toBeVisible();
    return async () => {
      flow = true;
      for (const route of held.splice(0)) await route.fallback();
    };
  }

  async function tapAt(page: Page, target: Locator) {
    const box = await target.boundingBox();
    if (!box) throw new Error("the control is not on screen");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  test("the handle: tapped before hydration, the month still grows, once", async ({ page }) => {
    // Every click on the handle (the tap, then the replay), counted before the page's own
    // scripts see it (window, capture): no wait decides "once" (X5+, batch 4's sleeps).
    await page.addInitScript(() => {
      const w = window as unknown as { handleClicks: number; heldTimers: Set<number> };
      w.handleClicks = 0;
      // The held tap's own timer (its 50 ms poll, `HELD_TAP_POLL_MS`): live from the tap until
      // the replay drops it, so "no timer left" says no further replay can come.
      w.heldTimers = new Set();
      const setTimer = window.setInterval.bind(window);
      const clearTimer = window.clearInterval.bind(window);
      window.setInterval = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) => {
        const id = setTimer(handler, ms, ...rest);
        if (ms === 50) w.heldTimers.add(id);
        return id;
      }) as typeof window.setInterval;
      window.clearInterval = ((id?: number) => {
        if (id !== undefined) w.heldTimers.delete(id);
        clearTimer(id);
      }) as typeof window.clearInterval;
      window.addEventListener(
        "click",
        (event) => {
          if ((event.target as Element | null)?.closest?.('button[data-slot="calendar-handle"]'))
            w.handleClicks += 1;
        },
        true,
      );
    });
    const release = await beforeHydration(page);
    const phone = page.locator('[data-slot="calendar-phone"]');
    const handle = page.locator('button[data-slot="calendar-handle"]');
    await expect(handle).toBeVisible();
    await expect(handle, "the tap lands before hydration").not.toHaveAttribute("data-live");
    await expect(phone).toHaveAttribute("data-size", "2");
    // Every size the calendar takes from here on.
    await phone.evaluate((element) => {
      const sizes: string[] = [];
      (window as unknown as { calendarSizes: string[] }).calendarSizes = sizes;
      new MutationObserver(() => sizes.push(element.getAttribute("data-size") ?? "")).observe(
        element,
        { attributes: true, attributeFilter: ["data-size"] },
      );
    });
    await tapAt(page, handle);
    await release();
    await expect(handle).toHaveAttribute("data-live", "");
    // The tap and its one replay: the replay drops its timer before it clicks, and a click's
    // update is committed before the click returns, so the sizes are final once both are counted.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { handleClicks: number }).handleClicks))
      .toBe(2);
    expect(
      await page.evaluate(() => (window as unknown as { heldTimers: Set<number> }).heldTimers.size),
      "the replay dropped its timer: no further replay can come",
    ).toBe(0);
    expect(
      await page.evaluate(() => (window as unknown as { calendarSizes: string[] }).calendarSizes),
      "the held tap took effect once (never 3, then back to the week)",
    ).toEqual(["3"]);
  });

  test("a day box: tapped before hydration, its day is still chosen", async ({ page }) => {
    const release = await beforeHydration(page);
    const day = page.locator('[data-slot="calendar-day"]:visible:not([data-selected])').first();
    await expect(day).toBeVisible();
    await expect(day, "the tap lands before hydration").not.toHaveAttribute("data-live");
    const date = await day.getAttribute("data-date");
    await tapAt(page, day);
    await release();
    await expect(
      page.locator(`[data-slot="calendar-day"][data-date="${date}"]:visible`),
      "the held tap chose the day",
    ).toHaveAttribute("data-selected", "");
    await expect(page.locator('[data-slot="calendar-detail"]:visible').first()).toHaveAttribute(
      "data-date",
      date!,
    );
  });
});

const OPENERS: {
  role: "staff" | "admin" | "owner";
  path: string;
  mark: string;
  dialog: string;
  /** A row's ⋯ is a menu on a laptop and opens the row's sheet on a phone. */
  only?: "laptop" | "phone";
}[] = [
  {
    role: "staff",
    path: "/leave/extra-work",
    mark: "add-note:empty",
    dialog: '[data-slot="extra-work-note-dialog"]',
  },
  {
    role: "staff",
    path: "/leave/expenses",
    mark: "add-expense",
    dialog: '[data-slot="expense-claim-dialog"]',
  },
  // In the page header's actions (the advisor's narrow exception to NEVER_HELD, 2 Dec 2026).
  { role: "staff", path: "/leave", mark: "request-leave", dialog: '[role="dialog"]' },
  { role: "admin", path: "/tasks", mark: "new-task", dialog: '[data-slot="task-form-dialog"]' },
  // v7.0: the phone's More and Me's Sign out were lost too (found by the calm Approvals' builder).
  {
    role: "admin",
    path: "/today",
    mark: "more",
    dialog: '[data-slot="more-sheet"]',
    only: "phone",
  },
  { role: "staff", path: "/me", mark: "sign-out", dialog: '[role="alertdialog"]' },
  // Every ⋯, once in the shared menu button (24 Dec 2026: People's did nothing in the first moment).
  { role: "owner", path: "/people", mark: "menu", dialog: '[role="menu"]', only: "laptop" },
  { role: "owner", path: "/people", mark: "card-more", dialog: '[role="dialog"]', only: "phone" },
  // A menu whose code comes after the page: its stand-in button (`menuStandIn`; a task's and a project's ⋯ too).
  { role: "owner", path: "/calendar", mark: "calendar-show", dialog: '[role="menu"]' },
  { role: "staff", path: "/leave", mark: "theme-menu", dialog: '[role="menu"]', only: "laptop" },
];

for (const role of ["staff", "admin", "owner"] as const) {
  test.describe(`a tap on a first screen's opener before its script is live is held, never lost (${role})`, () => {
    // main CI 46811816327 (2 Dec 2026): "Add note" tapped in the gap before its chunk hydrated
    // did nothing, so its dialog never came (extra-work.spec:62); likewise Request leave in the
    // page header's actions (split-leave.spec:78). An opener that only shows a layer is marked
    // `data-hold-tap` with `type="button"`: the tap is held and replayed once, at every width.
    test.use({ storageState: storageStateFor(role), serviceWorkers: "block" });

    async function beforeHydration(page: Page, path: string) {
      const held: Route[] = [];
      let flow = false;
      await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
        if (flow) return route.fallback();
        held.push(route);
      });
      await page.goto(path, { waitUntil: "commit" });
      await expect(pageHeader(page)).toBeVisible();
      return async () => {
        flow = true;
        for (const route of held.splice(0)) await route.fallback();
      };
    }

    for (const { path, mark, dialog, only } of OPENERS.filter((opener) => opener.role === role)) {
      test(`"${mark}": tapped before hydration, its dialog still opens`, async ({ page }, info) => {
        const phone = info.project.name.startsWith("mobile");
        test.skip(only !== undefined && (only === "phone") !== phone, `on a ${only}`);
        const release = await beforeHydration(page, path);
        // By its mark, not its role: once the dialog is open the page behind it leaves the tree.
        const opener = page.locator(`[data-hold-tap^="${mark.split(":")[0]}"]:visible`).first();
        await expect(opener).toBeVisible();
        await expect(opener, "the tap lands before hydration").not.toHaveAttribute("data-live");
        // Clear of what floats at the window's foot, as a person scrolls to it: Me's Sign out starts under the
        // notifications bar in a low window, and a tap there is the bar's.
        await opener.evaluate((element) => element.scrollIntoView({ block: "center" }));
        const box = await opener.boundingBox();
        if (!box) throw new Error("the opener is not on screen");
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await release();
        await expect(page.locator(dialog), "the held tap opened it").toBeVisible();
      });
    }

    if (role === "staff")
      test("a task's views: tapped before hydration, the view still changes", async ({
        page,
      }, info) => {
        const title = `First tap on a view ${info.project.name}.`;
        await removeTasksTitled(title);
        const staff = await memberIdOf(USERS.staff.email);
        const id = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
          title,
          description: null,
          task_type_id: await taskTypeId("Normal"),
          client_id: null,
          priority: "medium",
          due_at: new Date(systemClock().getTime() + 2 * 60 * 60 * 1000).toISOString(),
          assignee_ids: [staff],
          primary_owner_id: staff,
          approving_admin_id: null,
          stages: [],
        });
        try {
          const release = await beforeHydration(page, `/tasks/${id}`);
          // The phone's bar, or the switch over a laptop's right side.
          const tab = taskView(page, "details");
          await expect(tab).toBeVisible();
          await expect(tab, "the tap lands before hydration").not.toHaveAttribute("data-live");
          const box = await tab.boundingBox();
          if (!box) throw new Error("the view's tab is not on screen");
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await release();
          await expect(tab, "the held tap chose the view").toHaveAttribute("aria-current", "true");
        } finally {
          await removeTasksTitled(title);
        }
      });
  });
}
