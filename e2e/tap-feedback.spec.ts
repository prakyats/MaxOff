import { type Locator, type Page, type Request, type Route, type TestInfo } from "@playwright/test";

import { systemClock } from "../src/core/time";

import { expect, test } from "./fixtures";

import {
  actionId,
  animationsSettled,
  answers,
  approvalRowOf,
  expectSettled,
  holdReads,
  hydrated,
  layerAtCentre,
  memberIdOf,
  openApprovals,
  openMyProfile,
  openReview,
  ownSession,
  pageHeader,
  removeTasksTitled,
  resetAttendanceAndLeave,
  resetExpenseClaims,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  startPrompt,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * Every tap is acknowledged (ARCHITECTURE §14.1 and §14.2 i, owner 2026-09-28), proved on a
 * connection made slow or broken on purpose: requests are **held** until the test releases them
 * or **aborted** as a dead network would, never timed, so nothing here depends on how fast the
 * machine is. Installed at 375 and 430 px (the phone projects), and in the desktop browser where
 * the behaviour is the same.
 *
 * - the pressed state is on the control the moment the pointer goes down;
 * - a navigation's progress bar and the tapped tab's highlight show at once, before the server
 *   has answered, and before hydration too; after 8 s one quiet line, "Still loading" with Retry
 *   (the same move again: no extra history entry), which after 25 s loads the destination in full;
 *   the line comes on the new screen's outline too, while its answer is still on its way; the bar
 *   never starts for a sheet closing or Start day, and never gets stuck;
 * - a commit button switches to its spinner and working label at once, a double tap sends one
 *   request, 8 s says the connection is slow, a failed request says so with Retry and keeps
 *   what was typed, and offline shows the banner and disables commit buttons.
 */

// These tests count and hold the page's own requests. A production build's service worker, once
// it controls the page, can take requests out of Playwright's sight (`page.route` and the request
// events), which made a refresh look like it never happened under load. The worker has its own
// spec (`pwa.spec.ts`); here it is kept out of the way.
test.use({ serviceWorkers: "block" });

const PASSWORD = "tap-local-password";
const IDS: Record<string, string> = {
  desktop: "20000000-0000-4000-8000-000000000076",
  mobile: "20000000-0000-4000-8000-000000000077",
  "mobile-lg": "20000000-0000-4000-8000-000000000078",
};
const tapPerson = (info: TestInfo) => ({
  id: IDS[info.project.name] ?? "",
  email: `tap-${info.project.name}@maxoff.local`,
});

/** A router fetch for a screen (not a prefetch), the thing a slow connection makes wait. */
const isScreenFetch = (request: Request, path: string) =>
  request.headers()["rsc"] === "1" &&
  !request.headers()["next-router-prefetch"] &&
  new URL(request.url()).pathname === path;
/** A call to that one server action. */
const callTo = (filename: string, exportedName: string) => {
  const id = actionId(filename, exportedName);
  return (request: Request) =>
    request.method() === "POST" && request.headers()["next-action"] === id;
};
const TEAM = "src/modules/team/actions/members.ts";
const CLAIMS = "src/modules/expenses/actions/claims.ts";
const NOTES = "src/modules/attendance/actions/notes.ts";

/** The screen's prefetches: refused where a test needs the tap itself to wait on the server. */
const isPrefetchOf = (request: Request, path: string) =>
  Boolean(request.headers()["next-router-prefetch"]) && new URL(request.url()).pathname === path;

/**
 * Holds a screen's fetch until `release()`, and refuses its prefetches first, so the router has
 * nothing cached and the tap waits on the server as it would on a slow connection.
 */
async function holdScreen(page: Page, path: string) {
  await page.route("**/*", (route) =>
    isPrefetchOf(route.request(), path) ? route.abort() : route.fallback(),
  );
  return hold(page, (request) => isScreenFetch(request, path));
}

/** Holds matching requests until `release()`; counts them. */
async function hold(page: Page, match: (request: Request) => boolean) {
  const held: Route[] = [];
  let count = 0;
  let open = false;
  await page.route("**/*", async (route) => {
    if (!match(route.request())) return route.fallback();
    count++;
    if (open) return route.fallback();
    held.push(route);
  });
  return {
    count: () => count,
    release: async () => {
      open = true;
      for (const route of held.splice(0)) await route.fallback();
    },
  };
}

/** Holds the first matching request until `release()` and lets every later one through. */
async function holdFirst(page: Page, match: (request: Request) => boolean) {
  await withoutLiveUpdates(page);
  let count = 0;
  let first: Route | null = null;
  await page.route("**/*", async (route) => {
    if (!match(route.request())) return route.fallback();
    count++;
    if (count > 1) return route.fallback();
    first = route;
  });
  return {
    count: () => count,
    release: async () => {
      await first?.fallback();
      first = null;
    },
  };
}

const bar = (page: Page) => page.locator('[data-slot="nav-progress-bar"]');
const html = (page: Page) => page.locator("html");
const bottomTab = (page: Page, href: string) =>
  page.locator(`[data-slot="bottom-nav"] a[href="${href}"]`);
const record = (page: Page) => page.locator('[data-slot="editable-record"]');
const confirmation = (page: Page) => page.getByRole("alertdialog", { name: "Save these changes?" });

/** A task's own page (`taskTapTarget`): what a task row opens. */
const TASK_PAGE = /\/tasks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isTaskPage = (request: Request) => TASK_PAGE.test(new URL(request.url()).pathname);

/** The task row's task, one per project and worker (they run side by side, and each makes and clears
 *  its own); due soon, so it is on Tasks. */
const slowTaskTitle = (info: TestInfo) =>
  `Slow Tap ${info.project.name} ${info.parallelIndex}: Task`;

/**
 * Two slow moves (§14.2 i): a bar tab the router answers itself, and a task row the app draws
 * itself while the router has nothing (#143, `TaskTapSkeleton`).
 */
const SLOW_MOVES: {
  name: string;
  from: string;
  /** Where the address stands while the screen is held: a task row's copy moves it at once. */
  held: RegExp;
  at: RegExp;
  hold: (page: Page) => Promise<{ release: () => Promise<void> }>;
  /** Before the tap: what the move needs on the screen tapped from. */
  ready: (page: Page) => Promise<void>;
  tap: (page: Page) => Locator;
  /** After the tap: the move took the path this case is about. */
  drawn: (page: Page) => Promise<void>;
  arrived: (page: Page) => Locator;
}[] = [
  {
    name: "a bar tab",
    from: "/today",
    held: /\/today$/,
    at: /\/tasks$/,
    hold: (page) => holdScreen(page, "/tasks"),
    ready: async () => {},
    tap: (page) => bottomTab(page, "/tasks"),
    drawn: async () => {},
    arrived: (page) => pageHeader(page).getByRole("heading", { name: "Tasks" }),
  },
  {
    name: "a task row",
    from: "/tasks",
    held: TASK_PAGE,
    at: TASK_PAGE,
    hold: async (page) => {
      await page.route("**/*", (route) =>
        route.request().headers()["next-router-prefetch"] && isTaskPage(route.request())
          ? route.abort()
          : route.fallback(),
      );
      return hold(page, (request) => request.headers()["rsc"] === "1" && isTaskPage(request));
    },
    // The task skeleton is drawn once the page is idle (`TaskTapSkeletonLazy`): the page clock is
    // stepped until it is.
    ready: async (page) => {
      await expect
        .poll(async () => {
          await page.clock.runFor(500);
          return html(page).getAttribute("data-tap-drawings");
        })
        .toBe("ready");
    },
    tap: (page) => slowTaskRow(page),
    drawn: async (page) => {
      await page.clock.runFor(500);
      await expect(page.locator('#main > [data-slot="tap-skeleton"]')).toBeVisible();
    },
    arrived: (page) => page.locator('#main > [data-slot="route"] [data-slot="task-page"]'),
  },
];

/** The task row of `slowTaskTitle` on Tasks. */
const slowTaskRow = (page: Page) =>
  page
    .locator('[data-slot="task-row"]')
    .getByRole("link", { name: new RegExp(slowTaskTitle(test.info())) })
    .first();

/**
 * Moves whose outline the router had ready, so the new screen's address and outline are up at once
 * and only what fills them is slow. The bar ends there (the router is done moving), and nothing
 * more was ever said: on a weak signal the outline just stayed (IDEAS, the #143 review).
 */
const OUTLINED_MOVES: {
  name: string;
  from: string;
  at: RegExp;
  /** The request that fills the screen. */
  fills: (request: Request) => boolean;
  tap: (page: Page) => Locator;
  outline: (page: Page) => Locator;
  arrived: (page: Page) => Locator;
}[] = [
  {
    name: "a bar tab",
    from: "/today",
    at: /\/tasks$/,
    fills: (request) => isScreenFetch(request, "/tasks"),
    tap: (page) => bottomTab(page, "/tasks"),
    outline: (page) => page.locator('#main > [data-slot="route"] [data-slot="loading-tasks"]'),
    arrived: (page) => slowTaskRow(page),
  },
  {
    name: "a task row",
    from: "/tasks",
    at: TASK_PAGE,
    fills: (request) =>
      isTaskPage(request) &&
      request.headers()["rsc"] === "1" &&
      !request.headers()["next-router-prefetch"],
    tap: slowTaskRow,
    outline: (page) => page.locator('#main > [data-slot="route"] [data-slot="loading-task"]'),
    arrived: (page) => page.locator('#main > [data-slot="route"] [data-slot="task-page"]'),
  },
];

/** Counts every time the bar starts on this page (`data-nav-pending` set on `<html>`). */
async function recordBar(page: Page) {
  await page.addInitScript(() => {
    const record = { starts: 0 };
    (window as unknown as { __bar: typeof record }).__bar = record;
    new MutationObserver((changes) => {
      for (const change of changes) {
        const target = change.target as Element;
        if (target !== document.documentElement) continue;
        if (target.hasAttribute("data-nav-pending") && change.oldValue === null) record.starts++;
      }
    }).observe(document, {
      attributes: true,
      attributeOldValue: true,
      subtree: true,
      attributeFilter: ["data-nav-pending"],
    });
  });
}
const barStarts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __bar: { starts: number } }).__bar.starts);

/**
 * The control's look in the first frame after the pointer goes down, and how long after the
 * `pointerdown` that frame came: measured in the page, so the test's own round trips don't count.
 */
async function pressedLook(page: Page, target: Locator) {
  await target.evaluate((element) => {
    element.addEventListener(
      "pointerdown",
      (event) => {
        // From the event to the start of the first frame drawn after it: when the finger sees it.
        requestAnimationFrame((frame) => {
          const style = getComputedStyle(element);
          (window as unknown as { __press: object }).__press = {
            transform: style.transform,
            tint: style.backgroundImage,
            elapsed: frame - event.timeStamp,
          };
        });
      },
      { once: true },
    );
  });
  const box = await target.boundingBox();
  if (!box) throw new Error("the control is not on screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => "__press" in window);
  const look = await page.evaluate(() => {
    const press = (
      window as unknown as { __press: { transform: string; tint: string; elapsed: number } }
    ).__press;
    delete (window as unknown as { __press?: object }).__press;
    return press;
  });
  // Off the control before letting go: a press that is not a click, so nothing opens.
  await page.mouse.move(0, 0);
  await page.mouse.up();
  return look;
}

test.describe("the pressed state", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a button and a list row show it on pointer down, within 100 ms", async ({ page }) => {
    await page.goto("/people");
    await hydrated(page);
    // On the settled screen (v7.0, a Chrome trace of CI's 187 ms): `hydrated` is the shell's; the
    // list streams in a moment later, and styling and laying out its ~5,000 elements is one
    // 60–120 ms task that a press landing inside it waits for. That is the screen arriving, which
    // the next test holds to the tap cap, not the pressed state, which is what this measures.
    await expectSettled(page);
    const button = page
      .getByRole("button", { name: "Add person", exact: true })
      .filter({ visible: true });
    // A press on a piece React has not taken over yet makes it do so there and then, all ~5,000 elements of it: 80 to
    // 200 ms before the first frame (traced 26 Dec 2026, the same on v4.29.0). The screen arriving once more, not the look.
    await answers(button);
    const pressedButton = await pressedLook(page, button);
    expect(pressedButton.tint, "the neutral tint").toContain("gradient");
    expect(pressedButton.transform, "the 0.97 press").not.toBe("none");
    expect(pressedButton.elapsed).toBeLessThan(100);

    const row = page.locator("main a[href^='/people/']").filter({ visible: true }).first();
    await answers(row);
    const pressedRow = await pressedLook(page, row);
    expect(pressedRow.tint, "a row is tinted").toContain("gradient");
    expect(pressedRow.transform, "a row does not shrink").toBe("none");
  });

  test("a button pressed while the list is still arriving shows it within 300 ms", async ({
    page,
  }) => {
    // The arrival case kept honest (the advisor, 25 Nov 2026): the check above presses on the
    // settled screen; here the press lands straight after `hydrated`, while /people's list is
    // still streaming in and being laid out. The pressed state then waits for that task, so it is
    // held to the app's tap cap (ARCHITECTURE §14.1: tap → skeleton ≤ 300 ms), not to 100 ms.
    await page.goto("/people");
    await hydrated(page);
    const button = page
      .getByRole("button", { name: "Add person", exact: true })
      .filter({ visible: true });
    const pressed = await pressedLook(page, button);
    expect(pressed.tint, "the neutral tint").toContain("gradient");
    expect(pressed.elapsed).toBeLessThan(300);
  });
});

test.describe("navigation shows it is on its way", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the bar and the tapped tab answer before the server does", async ({ page, isMobile }) => {
    test.skip(!isMobile, "the bottom bar is the phone's");
    await runInstalled(page);
    const slow = await holdScreen(page, "/tasks");
    await page.goto("/today");
    await hydrated(page);

    const tap = bottomTab(page, "/tasks");
    await tap.click();
    await expect(html(page)).toHaveAttribute("data-nav-pending", /\d+/, { timeout: 150 });
    await expect(bar(page)).toHaveCSS("opacity", "1", { timeout: 150 });
    await expect(tap).toHaveAttribute("data-nav-target", /\/tasks$/, { timeout: 150 });
    await expect(tap.locator('[data-slot="nav-label"]')).toHaveCSS("font-weight", "600");
    // Neutral, never red (§14.1): the bar is the foreground colour.
    const colours = await page.evaluate(() => ({
      bar: getComputedStyle(document.querySelector('[data-slot="nav-progress-bar"]')!)
        .backgroundColor,
      foreground: getComputedStyle(document.body).color,
    }));
    expect(colours.bar).toBe(colours.foreground);

    await slow.release();
    await expect(pageHeader(page).getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
    await expect(tap).not.toHaveAttribute("data-nav-target");
  });

  // The page left may stay a moment (the router waits for the tapped one's shape): the tapped line says at once where one is going.
  test("the menu's tapped line is marked at the tap, the page left still there", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the menu is the laptop's");
    const slow = await holdScreen(page, "/tasks");
    await page.goto("/today");
    await hydrated(page);
    const line = (key: string) => page.locator(`[data-slot="sidebar"] [data-nav="${key}"]`);
    const look = (key: string) =>
      line(key).evaluate((node) => {
        const { backgroundColor, backgroundImage, fontWeight, boxShadow } = getComputedStyle(node);
        return JSON.stringify({ backgroundColor, backgroundImage, fontWeight, boxShadow });
      });
    const [marked, plain] = [await look("today"), await look("tasks")];
    expect(marked).not.toBe(plain);
    await line("tasks").click();
    // Away from the line, which has a look of its own under the mouse.
    await page.mouse.move(700, 500);
    await expect.poll(() => look("tasks"), { timeout: 500 }).toBe(marked);
    await expect.poll(() => look("today")).toBe(plain);
    await expect(pageHeader(page)).toContainText("Today");
    await slow.release();
    await expect(pageHeader(page).getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
    expect(await look("tasks")).toBe(marked);
    expect(await look("today")).toBe(plain);
  });

  test("the page one is on, tapped to stay there: its own mark again, no bar, no Retry", async ({
    page,
    isMobile,
  }) => {
    const slow = await holdScreen(page, "/tasks");
    await page.goto("/today");
    await hydrated(page);
    const bars = page.locator(`[data-slot="${isMobile ? "bottom-nav" : "sidebar"}"]`);
    const line = (key: string) => bars.locator(`[data-nav="${key}"]`);
    const weight = (key: string) =>
      (isMobile ? line(key).locator('[data-slot="nav-label"]') : line(key)).evaluate(
        (node) => getComputedStyle(node).fontWeight,
      );
    const marked = await weight("today");
    await line("tasks").click();
    await expect.poll(() => weight("tasks")).toBe(marked);
    await line("today").click();
    await expect.poll(() => weight("today")).toBe(marked);
    expect(await weight("tasks")).not.toBe(marked);
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
    // Longer than the bar takes to say "Still loading" and to offer Retry.
    await page.waitForTimeout(8_600);
    await expect(page.locator('[data-slot="nav-progress-status"]')).toHaveCount(0);
    await slow.release();
    await expect(page).toHaveURL(/\/today$/);
    await expect(pageHeader(page)).toContainText("Today");
  });

  for (const width of [375, 1280]) {
    test(`a record's tapped tab is marked at the tap, its plate goes once (${width} px)`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile !== width < 768, "each on its own kind of device");
      await page.setViewportSize({ width, height: 812 });
      const path = `/people/${await memberIdOf(USERS.staff.email)}`;
      const slow = await holdScreen(page, `${path}/leave`);
      await page.goto(path);
      await hydrated(page);
      await expect(html(page)).toHaveAttribute("data-motion", "ready");
      const tabs = page.locator('[data-slot="person-tabs"]');
      const tab = (name: string) => tabs.getByRole("link", { name, exact: true });
      const fill = (name: string) =>
        tab(name).evaluate((node) => getComputedStyle(node).backgroundColor);
      const [marked, plain] = [await fill("Profile"), await fill("Leave")];
      expect(marked).not.toBe(plain);
      await tabs.evaluate((bar) => {
        const glides: string[] = [];
        Object.assign(window, { __glides: glides });
        new MutationObserver((records) => {
          // One glide writes it twice, in one go.
          for (const target of new Set(records.map((record) => record.target as Element)))
            if (target.getAttribute("data-plate") === "") glides.push(target.textContent ?? "");
        }).observe(bar, { subtree: true, attributes: true, attributeFilter: ["data-plate"] });
      });
      await tab("Leave").click();
      if (!isMobile) await page.mouse.move(700, 700);
      await expect.poll(() => fill("Leave"), { timeout: 1_000 }).toBe(marked);
      expect(await fill("Profile")).toBe(plain);
      await expect(tab("Leave")).toHaveAttribute("data-nav-target");
      await slow.release();
      await expect(tab("Leave")).toHaveAttribute("aria-current", "page");
      await expect(html(page)).not.toHaveAttribute("data-nav-pending");
      expect(await fill("Leave")).toBe(marked);
      expect(
        await page.evaluate(() => (window as unknown as { __glides: string[] }).__glides),
      ).toEqual(["Leave"]);
    });
  }

  test("a sidebar link starts it too", async ({ page, isMobile }) => {
    test.skip(isMobile, "the sidebar is the desktop's");
    const slow = await holdScreen(page, "/people");
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="sidebar"] a[href="/people"]').click();
    await expect(html(page)).toHaveAttribute("data-nav-pending", /\d+/, { timeout: 150 });
    await slow.release();
    await expect(pageHeader(page).getByRole("heading", { name: "People" })).toBeVisible();
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
  });

  test("the bar's driver is listening before the shell takes taps", async ({ page }) => {
    // `NavProgress` counts the router's fetches once its effect has run (`data-nav-ready`); the
    // shell's tabs and links take taps once hydrated (`data-chrome`, which `hydrated` waits for).
    // The first must come before the second, always: inside a `<Suspense>` it hydrated after the
    // shell, so a tap in between sent a router fetch nobody counted and the bar stood down with
    // the screen still on its way, no "Still loading" and no Retry (CI run 37904970460,
    // intermittent: the gap widened with the page's work). Measured as the order in which
    // `<html>` gets the two marks, which never varies with speed: both are set from effects of
    // the one hydration commit, in tree order, or (the fault) from two different passes.
    await page.addInitScript(() => {
      const marks: string[] = [];
      (window as unknown as { __marks: string[] }).__marks = marks;
      new MutationObserver((changes) => {
        for (const change of changes) {
          const name = change.attributeName ?? "";
          const target = change.target as Element;
          if (target !== document.documentElement || change.oldValue !== null) continue;
          if (target.hasAttribute(name)) marks.push(name);
        }
      }).observe(document, {
        attributes: true,
        attributeOldValue: true,
        subtree: true,
        attributeFilter: ["data-nav-ready", "data-chrome"],
      });
    });
    await page.goto("/today");
    await hydrated(page);
    await expect(html(page)).toHaveAttribute("data-nav-ready", "");
    expect(await page.evaluate(() => (window as unknown as { __marks: string[] }).__marks)).toEqual(
      ["data-nav-ready", "data-chrome"],
    );
  });

  test("before hydration, a tap still starts the bar", async ({ page, isMobile, reloadGuard }) => {
    test.skip(!isMobile, "measured where hydration takes longest: the installed phone");
    // With the scripts held the app never takes the tap over: the head script loads the
    // destination itself after its wait (§14.2 l), a document load this test is about.
    reloadGuard.allow(/.*/);
    await runInstalled(page);
    // The page's scripts never arrive, so only the head script can answer the tap.
    await page.route(/\/_next\/static\/chunks\/.+\.js/, () => undefined);
    // When the tap arrived (window, capture: before the head script's own listener), on the
    // same epoch clock as the bar's own start stamp (the value of `data-nav-pending`).
    await page.addInitScript(() => {
      window.addEventListener(
        "click",
        () => {
          (window as unknown as { __tapAt: number }).__tapAt =
            performance.timeOrigin + performance.now();
        },
        true,
      );
    });
    await page.goto("/today/people", { waitUntil: "commit" });
    await expect(pageHeader(page)).toBeVisible();
    // No Content: the browser stays on this document, so what the tap did can be read.
    await page.route(/\/people\/[^/]+\/(attendance|leave)(\?|$)/, (route) =>
      route.request().resourceType() === "document"
        ? route.fulfill({ status: 204 })
        : route.fallback(),
    );
    await page.locator('[data-slot="board-row"]').first().click();
    const { tapAt, barAt } = await page.evaluate(() => ({
      tapAt: (window as unknown as { __tapAt: number }).__tapAt,
      barAt: Number(document.documentElement.getAttribute("data-nav-pending")),
    }));
    expect(barAt, "the bar started").toBeGreaterThan(0);
    expect(barAt - tapAt).toBeLessThan(150);
    await expect(bar(page)).toHaveCSS("opacity", "1");
  });

  test.beforeAll(async ({}, info) => {
    if (!info.project.use.isMobile) return;
    const title = slowTaskTitle(info);
    await removeTasksTitled(title);
    const staff = await memberIdOf(USERS.staff.email);
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_create", {
      title,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: new Date(systemClock().getTime() + 60 * 60 * 1000).toISOString(),
      assignee_ids: [staff],
      primary_owner_id: staff,
      approving_admin_id: null,
      stages: [],
    });
  });
  test.afterAll(async ({}, info) => {
    if (info.project.use.isMobile) await removeTasksTitled(slowTaskTitle(info));
  });

  // Each slow move once as a bar tab and once as a task row. A task row's tap the router cannot
  // answer from a prefetch is the app's own drawing (`TaskTapSkeleton`): the copy moves the
  // address at once, and the line and Retry must still come for it, Retry staying on the task.
  for (const slow of SLOW_MOVES) {
    test(`after 8 s one quiet line: Still loading, Retry; Retry adds no entry (${slow.name})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "installed tabs: the back stack is the point");
      await runInstalled(page);
      await page.clock.install();
      const held = await slow.hold(page);
      await page.goto(slow.from);
      await hydrated(page);
      await slow.ready(page);
      const before = await page.evaluate(() => history.length);

      await slow.tap(page).click();
      await slow.drawn(page);
      const status = page.locator('[data-slot="nav-progress-status"]');
      // The bar alone for the first 8 s.
      await page.clock.fastForward(7_000);
      await expect(status).toHaveCount(0);
      await expect(html(page)).toHaveAttribute("data-nav-pending", /\d+/);
      await page.clock.fastForward(1_500);
      await expect(status).toHaveText("Still loadingRetry");
      const retry = status.getByRole("button", { name: "Retry" });
      // Quiet: underlined text, not a boxed or red button; still a 44px target.
      await expect(retry).toHaveCSS("text-decoration-line", "underline");
      expect((await retry.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

      await retry.click();
      // Retry repeats the move; it never leaves it (the copy's "tap elsewhere" rule).
      await expect(page).toHaveURL(slow.held);
      await held.release();
      await page.clock.runFor(1_000);
      await expect(slow.arrived(page)).toBeVisible();
      await page.clock.runFor(1_000);
      await expect(html(page)).not.toHaveAttribute("data-nav-pending");
      await expect(status).toHaveCount(0);
      // One move pushes one entry, however many times it was asked for (§14.2 c).
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${slow.from}$`));
    });

    test(`after 25 s Retry loads the destination in full (${slow.name})`, async ({
      page,
      isMobile,
      reloadGuard,
    }) => {
      test.skip(!isMobile, "measured on the installed phone");
      // The full load is the point of this test (§14.2 i).
      reloadGuard.allow(/.*/);
      await runInstalled(page);
      await page.clock.install();
      await slow.hold(page);
      await page.goto(slow.from);
      await hydrated(page);
      await slow.ready(page);
      const before = await page.evaluate(() => history.length);
      await page.evaluate(() => {
        (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
      });
      await slow.tap(page).click();
      await slow.drawn(page);
      await page.clock.fastForward(26_000);
      // Still on the move at 25 s: the copy has not given it up.
      await expect(page).toHaveURL(slow.held);
      const status = page.locator('[data-slot="nav-progress-status"]');
      await status.getByRole("button", { name: "Retry" }).click();
      await expect(page).toHaveURL(slow.at);
      await expect(slow.arrived(page)).toBeVisible();
      expect(
        await page.evaluate(
          () => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true,
        ),
        "a full load: a new document",
      ).toBe(false);
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
    });
  }

  for (const slow of OUTLINED_MOVES) {
    test(`on the new screen's outline too: Still loading at 8 s, and Retry asks for it again (${slow.name})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "installed tabs: the back stack is the point");
      await runInstalled(page);
      await page.clock.install();
      const held = await holdFirst(page, slow.fills);
      await page.goto(slow.from);
      await hydrated(page);
      // The outline is fetched ahead of the tap, for a row in view, a few requests one after another.
      await slow.tap(page).scrollIntoViewIfNeeded();
      await page.waitForLoadState("networkidle");
      const before = await page.evaluate(() => history.length);

      await slow.tap(page).click();
      await page.clock.runFor(500);
      await expect(slow.outline(page)).toBeVisible();
      await expect(page).toHaveURL(slow.at);
      const status = page.locator('[data-slot="nav-progress-status"]');
      await page.clock.fastForward(6_500);
      await expect(status).toHaveCount(0);
      await page.clock.fastForward(1_500);
      await expect(status).toHaveText("Still loadingRetry");
      // The router is done moving: what waits for a move to end has not been kept waiting.
      await expect(html(page)).not.toHaveAttribute("data-nav-pending");

      await status.getByRole("button", { name: "Retry" }).click();
      await page.clock.runFor(1_000);
      await expect(slow.arrived(page)).toBeVisible();
      await page.clock.runFor(1_000);
      await expect(status).toHaveCount(0);
      expect(held.count(), "asked for twice, the second time by Retry").toBe(2);
      // The first answer, late, changes nothing.
      await held.release();
      await page.clock.runFor(1_000);
      await expect(slow.arrived(page)).toBeVisible();
      await expect(status).toHaveCount(0);
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${slow.from}$`));
    });

    test(`an outline left by back says nothing afterwards (${slow.name})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "installed tabs");
      await runInstalled(page);
      await page.clock.install();
      const held = await holdFirst(page, slow.fills);
      await page.goto(slow.from);
      await hydrated(page);
      // The outline is fetched ahead of the tap, for a row in view, a few requests one after another.
      await slow.tap(page).scrollIntoViewIfNeeded();
      await page.waitForLoadState("networkidle");
      await slow.tap(page).click();
      await page.clock.runFor(500);
      await expect(slow.outline(page)).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${slow.from}$`));
      await expect(slow.outline(page)).toHaveCount(0);
      // The answer nobody waits for any more is still on its way.
      await page.clock.runFor(12_000);
      await expect(page.locator('[data-slot="nav-progress-status"]')).toHaveCount(0);
      await held.release();
    });
  }

  test("an answer that starts and then stalls says Still loading too, until it is in", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "the installed phone");
    // The server has answered and sent the outline; the task itself is still being read. To the
    // phone this is what a signal lost halfway through an answer looks like.
    const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
    await runInstalled(page);
    await page.clock.install();
    await page.goto("/tasks");
    await hydrated(page);
    await slowTaskRow(page).scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    const held = await holdReads("/rest/v1/rpc/task_page", session);
    try {
      await slowTaskRow(page).click();
      await page.clock.runFor(500);
      await expect(
        page.locator('#main > [data-slot="route"] [data-slot="loading-task"]'),
      ).toBeVisible();
      await expect.poll(() => held.caught(), { message: "the task's read is held" }).toBe(true);
      await page.clock.fastForward(8_000);
      const status = page.locator('[data-slot="nav-progress-status"]');
      await expect(status).toHaveText("Still loadingRetry");
      held.release();
      await expect(
        page.locator('#main > [data-slot="route"] [data-slot="task-page"]'),
      ).toBeVisible();
      await page.clock.runFor(1_000);
      await expect(status).toHaveCount(0);
    } finally {
      held.release();
    }
  });

  test("closing a sheet never starts the bar, even after a beforeunload that did not unload", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "the More sheet is the phone's");
    await runInstalled(page);
    await recordBar(page);
    await page.goto("/today");
    await hydrated(page);
    // What a tel: or mailto: link, or a download, does: beforeunload, and the page stays.
    await page.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await page.waitForTimeout(1_000);
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
    expect(await barStarts(page), "the bar never started").toBe(0);
  });
});

test.describe("a commit button shows it is working", () => {
  // One seeded person per project edits their own phone in each test, and each test puts it back:
  // in parallel, one test's clean-up landed in the middle of another's save.
  test.describe.configure({ mode: "serial" });

  async function openProfileEdit(page: Page, info: TestInfo, isMobile: boolean) {
    if (isMobile) await runInstalled(page);
    const person = tapPerson(info);
    await serviceUpdate(`members?id=eq.${person.id}`, { phone: null });
    await signIn(page, person.email, PASSWORD);
    await page.goto("/me");
    await openMyProfile(page);
    await page.getByRole("button", { name: "Edit profile" }).click();
  }

  test.afterEach(async ({}, info) => {
    await serviceUpdate(`members?id=eq.${tapPerson(info).id}`, { phone: null });
  });

  test("Start day: the bar finishes, and no Still loading line appears", async ({
    page,
    isMobile,
  }, info) => {
    if (isMobile) await runInstalled(page);
    await resetAttendanceAndLeave(tapPerson(info).id);
    await recordBar(page);
    await page.clock.install();
    await signIn(page, tapPerson(info).email, PASSWORD, { day: "stop" });
    const prompt = startPrompt(page);
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: "Start day" }).click();
    await expect(prompt).toBeHidden();
    await expect(page.locator('[data-slot="start-day-prompt-mount"]')).toHaveCount(0);
    await page.clock.fastForward(11_000);
    await expect(page.locator('[data-slot="nav-progress-status"]')).toHaveCount(0);
    await expect(html(page)).not.toHaveAttribute("data-nav-pending");
    // Closing the prompt is a move back to the same address: not a navigation.
    expect(await barStarts(page), "no bar for Start day").toBe(0);
  });

  test("at once: spinner, working label, disabled; a double tap sends one request; slow is said", async ({
    page,
    isMobile,
  }, info) => {
    await page.clock.install();
    await openProfileEdit(page, info, isMobile);
    await page.getByLabel("Phone").fill("+91 90000 00056");
    await record(page).locator('[data-slot="save-record"]').click();
    await expect(confirmation(page)).toBeVisible();

    const slow = await hold(page, callTo(TEAM, "updateOwnProfile"));
    const commit = confirmation(page).locator('[data-slot="button"][data-variant="primary"]');
    await commit.dblclick();
    await expect(commit).toHaveAttribute("data-pending", "", { timeout: 100 });
    await expect(commit).toBeDisabled({ timeout: 100 });
    await expect(commit).toHaveAttribute("aria-busy", "true");
    await expect(commit.locator('[data-slot="button-pending"]')).toHaveText("Saving…");

    await page.clock.fastForward(8_500);
    await expect(confirmation(page).locator('[data-slot="action-slow"]')).toHaveText(
      "Still working… slow connection",
    );
    expect(slow.count(), "a double tap is one request").toBe(1);

    await slow.release();
    await page.clock.runFor(1_000);
    await expect(page.getByText("Profile saved")).toBeVisible();
    expect(slow.count()).toBe(1);
  });

  test("a failed request says so, keeps what was typed, and Retry sends it", async ({
    page,
    isMobile,
  }, info) => {
    await openProfileEdit(page, info, isMobile);
    await page.getByLabel("Phone").fill("+91 90000 00057");
    await record(page).locator('[data-slot="save-record"]').click();

    let attempts = 0;
    const save = callTo(TEAM, "updateOwnProfile");
    await page.route("**/*", async (route) => {
      if (!save(route.request())) return route.fallback();
      attempts++;
      // The first try dies on the network, as a dropped phone connection does.
      if (attempts === 1) return route.abort("internetdisconnected");
      return route.fallback();
    });
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    const failed = confirmation(page).locator('[data-slot="action-failed"]');
    await expect(failed).toContainText(
      "Couldn't reach MaxOff. Check your connection and try again.",
    );
    // Nothing is lost: the confirmation is still open over the form as it was typed.
    await expect(confirmation(page)).toContainText("+91 90000 00057");
    await expect(page.getByLabel("Phone")).toHaveValue("+91 90000 00057");

    await failed.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();
    await expect(record(page)).toContainText("+91 90000 00057");
    expect(attempts).toBe(2);
  });

  test("offline: the banner, and commit buttons wait for the connection", async ({
    page,
    isMobile,
  }, info) => {
    await openProfileEdit(page, info, isMobile);
    await page.getByLabel("Phone").fill("+91 90000 00058");
    await record(page).locator('[data-slot="save-record"]').click();
    const commit = confirmation(page).getByRole("button", { name: "Save" });
    await expect(commit).toBeEnabled();

    await page.context().setOffline(true);
    const banner = page.locator('[data-slot="offline-banner"]');
    await expect(banner).toHaveText(
      "You're offline. Changes won't be saved until you're back online.",
    );
    await expect(commit).toBeDisabled();
    await expect(commit).toHaveAttribute("aria-describedby", "offline-banner");
    if (isMobile) {
      // The band (two lines on a phone) never covers the Save under it: a sheet lies over the band.
      // A page's own bar sits above it (`sticky-actions.spec.ts`).
      await animationsSettled(page);
      expect(await layerAtCentre(commit), "what is on top at Save").toBe("alertdialog");
    }

    await page.context().setOffline(false);
    await expect(banner).toBeHidden();
    await expect(commit).toBeEnabled();
  });

  test("a tab older than the deployment: the notice, the typed value kept, and Reload", async ({
    page,
    isMobile,
    reloadGuard,
  }, info) => {
    await openProfileEdit(page, info, isMobile);
    await page.getByLabel("Phone").fill("+91 90000 00059");
    await record(page).locator('[data-slot="save-record"]').click();

    let attempts = 0;
    const save = callTo(TEAM, "updateOwnProfile");
    await page.route("**/*", async (route) => {
      if (!save(route.request())) return route.fallback();
      attempts++;
      // What a server built after this tab answers (version skew): Next's "action not found".
      return route.fulfill({
        status: 404,
        headers: { "x-nextjs-action-not-found": "1", "content-type": "text/plain" },
        body: "Server action not found.",
      });
    });
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    const notice = page.locator('[data-slot="app-updated"]');
    await expect(notice).toContainText("MaxOff was updated");
    // Not the error screen, and nothing lost: the confirmation still holds what was typed.
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    await expect(confirmation(page)).toContainText("+91 90000 00059");
    await expect(page.getByLabel("Phone")).toHaveValue("+91 90000 00059");
    expect(attempts, "never re-sent by itself").toBe(1);
    expect(
      (
        await serviceSelect<{ phone: string | null }>(
          `members?id=eq.${tapPerson(info).id}&select=phone`,
        )
      )[0]?.phone,
      "nothing was saved",
    ).toBeNull();

    // The notice is no layer and no history entry (§14.2): back closes the confirmation, as it
    // would without the notice, and the notice stays until the person reloads.
    await page.goBack();
    await expect(confirmation(page)).toBeHidden();
    await expect(notice).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);
    if (isMobile) {
      // At the top, inside the safe area: it never covers the sticky bar's Save (advisor).
      await animationsSettled(page);
      const bar = await page.locator('[data-slot="sticky-actions"]').boundingBox();
      const card = await notice.boundingBox();
      expect(bar && card, "both on screen").toBeTruthy();
      expect(card!.y + card!.height, "the notice ends above the sticky bar").toBeLessThanOrEqual(
        bar!.y,
      );
      expect(card!.y, "below the safe area's top edge").toBeGreaterThanOrEqual(0);
    }

    // One tap reloads the same address; the new page has no notice. The unsaved edit still gets
    // the browser's own "Leave site?" (`useLeaveGuard`), so a reload never drops it unasked.
    page.once("dialog", (dialog) => void dialog.accept());
    // The one document load this test asks for: the notice's Reload, a full load of /me.
    reloadGuard.allow(/\/me$/);
    await Promise.all([
      page.waitForEvent("load"),
      page.locator('[data-slot="app-updated-reload"]').click(),
    ]);
    await expect(page).toHaveURL(/\/me$/);
    await hydrated(page);
    await expect(notice).toHaveCount(0);
    expect(attempts).toBe(1);
  });

  test("a return to the tab after a deploy shows the notice before the next Save", async ({
    page,
    isMobile,
  }, info) => {
    await page.clock.install();
    await openProfileEdit(page, info, isMobile);
    const notice = page.locator('[data-slot="app-updated"]');
    const returnToTab = async () => {
      // Past the check's 60 s spacing, then the tab comes back into view.
      await page.clock.fastForward(61_000);
      const asked = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/deployment");
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await asked;
    };
    await returnToTab();
    await expect(notice, "the same deployment: no notice").toHaveCount(0);

    // The server now runs a newer build than this page's <html data-dpl-id>.
    await page.route("**/api/deployment", (route) =>
      route.fulfill({ json: { id: "a-newer-build" } }),
    );
    await page.evaluate(() => {
      document.documentElement.dataset.dplId = "this-tabs-build";
    });
    await page.getByLabel("Phone").fill("+91 90000 00060");
    await returnToTab();
    await expect(notice).toContainText("MaxOff was updated");
    // Never a reload by itself: what is being typed stays.
    await expect(page.getByLabel("Phone")).toHaveValue("+91 90000 00060");
  });
});

test.describe("a failed action never retries onto another item", () => {
  // Owner decisions on two claims; the desktop covers it (the sheets are shared components).
  test.use({ storageState: storageStateFor("owner") });
  // Both tests arrange and remove the same two claims: in parallel, one test's clean-up removed
  // the claim the other was about to open.
  test.describe.configure({ mode: "serial" });
  const A = { id: IDS.desktop ?? "", note: "Tap A: taxi" };
  const B = { id: IDS.mobile ?? "", note: "Tap B: parking" };

  test.beforeEach(async ({ isMobile }) => {
    test.skip(isMobile, "shared components: checked once, on the desktop");
    const [travel] = await serviceSelect<{ id: string }>(
      "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
    );
    for (const claim of [A, B]) {
      await resetExpenseClaims(claim.id);
      await serviceInsert("expense_claims", {
        member_id: claim.id,
        expense_date: "2026-09-01",
        amount: 150,
        category_id: travel?.id,
        note: claim.note,
      });
    }
  });
  test.afterEach(async ({ isMobile }) => {
    if (isMobile) return;
    for (const claim of [A, B]) await resetExpenseClaims(claim.id);
  });

  const row = (page: Page, member: { id: string }) => approvalRowOf(page, "expenses", member.id);

  test("Approve fails on one claim; the next claim's sheet offers no Retry", async ({ page }) => {
    const trap = callTo(CLAIMS, "approveExpenseClaim");
    let failNext = true;
    await page.route("**/*", (route) => {
      if (!trap(route.request()) || !failNext) return route.fallback();
      failNext = false;
      return route.abort("internetdisconnected");
    });
    await openApprovals(page);
    const sheet = await openReview(row(page, A));
    await sheet.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(sheet.locator('[data-slot="action-failed"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await openReview(row(page, B));
    await expect(sheet).toContainText(B.note);
    await expect(sheet.locator('[data-slot="action-failed"]')).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: "Retry" })).toHaveCount(0);
  });

  test("Reject fails on one claim; the next claim's reason dialog offers no Retry", async ({
    page,
  }) => {
    const trap = callTo(CLAIMS, "rejectExpenseClaim");
    let failNext = true;
    await page.route("**/*", (route) => {
      if (!trap(route.request()) || !failNext) return route.fallback();
      failNext = false;
      return route.abort("internetdisconnected");
    });
    await openApprovals(page);
    const sheet = await openReview(row(page, A));
    await sheet.getByRole("button", { name: "Reject…" }).click();
    const dialog = page.getByRole("dialog", { name: /Reject .*'s claim\?/ });
    await dialog.getByLabel("Reason").fill("Not a work trip");
    await dialog.getByRole("button", { name: "Reject claim" }).click();
    await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
    // A destructive question's way out says what it keeps (PP-forms-3, V5b).
    await dialog.getByRole("button", { name: "Keep it" }).click();
    await expect(dialog).toBeHidden();

    // The review sheet is still A's, beneath: close it, then open B.
    // Its own Close (the dialog's Keep it backed its entry out, overlay-history).
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toBeHidden();
    await openReview(row(page, B));
    await sheet.getByRole("button", { name: "Reject…" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-slot="action-failed"]')).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Retry" })).toHaveCount(0);
  });

  test("Decide fails on one extra work note; the next note's dialog offers no Retry", async ({
    page,
  }) => {
    const notes = [
      { member: A, text: "Tap A: late edit" },
      { member: B, text: "Tap B: weekend shoot" },
    ];
    for (const { member } of notes) {
      await serviceDelete(`extra_work_notes?member_id=eq.${member.id}`);
    }
    for (const { member, text } of notes) {
      await serviceInsert("extra_work_notes", {
        member_id: member.id,
        work_date: "2026-09-01",
        kind: "overtime",
        duration_minutes: 60,
        note: text,
      });
    }
    try {
      const trap = callTo(NOTES, "decideExtraWorkNote");
      let failNext = true;
      await page.route("**/*", (route) => {
        if (!trap(route.request()) || !failNext) return route.fallback();
        failNext = false;
        return route.abort("internetdisconnected");
      });
      await openApprovals(page);
      const noteRow = (member: { id: string }) => approvalRowOf(page, "extra-work", member.id);
      const decide = page.locator('[data-slot="decide-note-dialog"]');

      const sheet = await openReview(noteRow(A));
      await sheet.getByRole("button", { name: "Decide…" }).click();
      await decide.getByRole("radio", { name: "Grant 1 day of comp leave" }).check();
      await decide.getByRole("button", { name: "Grant comp leave" }).click();
      await expect(decide.locator('[data-slot="action-failed"]')).toBeVisible();
      await decide.getByRole("button", { name: "Cancel" }).click();
      await expect(decide).toBeHidden();
      // A's review sheet is beneath: its own Close (the dialog's Cancel backed its entry out).
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();

      await openReview(noteRow(B));
      await expect(sheet).toContainText("Tap B: weekend shoot");
      await sheet.getByRole("button", { name: "Decide…" }).click();
      await expect(decide).toBeVisible();
      await expect(decide.locator('[data-slot="action-failed"]')).toHaveCount(0);
      await expect(decide.getByRole("button", { name: "Retry" })).toHaveCount(0);
    } finally {
      for (const { member } of notes) {
        await serviceDelete(`extra_work_notes?member_id=eq.${member.id}`);
      }
    }
  });
});
