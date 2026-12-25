import { type Route, type TestInfo } from "@playwright/test";

import { systemClock } from "../src/core/time";
import { expect, test } from "./fixtures";

import {
  asksForScreen,
  holdReads,
  hydrated,
  memberIdOf,
  ownSession,
  pageHeader,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  type SessionRole,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";
import { outlines, watchOutlines } from "./outlines";

/**
 * The first moment of a screen (24 Dec 2026, ARCHITECTURE §14.1): the page's own outline is the first
 * thing there, never a bare "Loading" nor another page's outline.
 *
 * - **A cold opening.** React sends the outermost loading screen with the first piece and, once that is
 *   painted, waits 300 ms before it shows what stands inside it. So nothing may stand around the page's
 *   own outline. Its data is held here, so the outline stays.
 * - **A tap inside the app, to a page never fetched ahead.** The outline waits for nothing: with the
 *   member's own row held, it is there all the same.
 */

type Screen = {
  role: SessionRole;
  path: string;
  /** Its own outline, and the part of it that comes first when that isn't it. */
  own: string;
  first?: string;
  /** A read only this page makes: held, so the outline stays. */
  hold: string;
  /** Where it is tapped from, and the read that brings the member's row there. */
  from?: string;
  row?: string;
  /** On a phone the link is behind More. */
  laptopTap?: boolean;
};

const MEMBER_ROW = "/rest/v1/members";
/** Today and My Day read the day too, so the row comes with it. */
const MEMBER_ROW_AND_DAY = "/rest/v1/rpc/session_early";

const SCREENS: readonly Screen[] = [
  {
    role: "owner",
    path: "/today",
    own: "loading-today",
    hold: "/rest/v1/rpc/deliverables_behind",
    from: "/tasks",
    row: MEMBER_ROW_AND_DAY,
  },
  { role: "owner", path: "/tasks", own: "loading-tasks", hold: "/rest/v1/tasks", from: "/today" },
  {
    role: "owner",
    path: "/reports/people",
    own: "loading-people-report",
    first: "loading-people-route",
    hold: "/rest/v1/rpc/report_people_v2",
  },
  {
    role: "owner",
    path: "/settings/drive",
    own: "loading-drive",
    first: "loading-state",
    hold: "/rest/v1/rpc/drive_status",
    from: "/settings",
  },
  {
    role: "admin",
    path: "/reports",
    own: "loading-admin-reports",
    hold: "/rest/v1/rpc/report_my_client_board",
    from: "/today",
    laptopTap: true,
  },
  {
    role: "admin",
    path: "/approvals",
    own: "loading-approvals",
    hold: "/rest/v1/tasks",
    from: "/today",
  },
  {
    role: "admin",
    path: "/leave/attendance",
    own: "loading-leave-pager",
    hold: "/rest/v1/rpc/working_day_rule",
    from: "/leave",
  },
  {
    role: "staff",
    path: "/my-day",
    own: "loading-my-day",
    hold: "/rest/v1/rpc/own_week",
    from: "/tasks",
    row: MEMBER_ROW_AND_DAY,
  },
  { role: "staff", path: "/tasks", own: "loading-tasks", hold: "/rest/v1/tasks", from: "/my-day" },
  {
    role: "staff",
    path: "/leave/expenses",
    own: "loading-own-claims",
    hold: "/rest/v1/expense_claims",
  },
];

test.describe.configure({ mode: "parallel" });

// Its shape known and nothing else come: the page tapped from stays under the progress bar (`late-screen.tsx`),
// and the bars answer all the while (`soft-motion.ts` fades it only once the next one stands).
test.describe("a tap with nothing come of the page yet", () => {
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  test("the page left stays, a moment at most, and another tap goes through", async ({ page }) => {
    const held: Route[] = [];
    // An alert re-reads the page: until that is in, the app doesn't know the next page's shape.
    await withoutLiveUpdates(page);
    await page.route(
      (url) => url.pathname === "/tasks",
      (route) => {
        if (route.request().headers()["next-router-segment-prefetch"]) return route.fallback();
        held.push(route);
        return undefined;
      },
    );
    const tab = (name: string) => page.locator(`[data-nav="${name}"]:visible`).first();
    const title = (name: string) => page.locator("main").getByRole("heading", { level: 1, name });
    const pending = page.locator("html[data-nav-pending]");
    await page.goto("/today");
    await hydrated(page);
    await expect
      .poll(() => held.length, "its outline is asked for once the shape is in")
      .toBeGreaterThan(0);
    await expect(title("Today")).toBeVisible();
    await page.evaluate(() => {
      const at = { tapped: 0, late: 0, empty: 0 };
      Object.assign(window, { __stays: at });
      addEventListener("click", () => (at.tapped = performance.now()), {
        capture: true,
        once: true,
      });
      const look = () => {
        if (document.querySelector("main [data-late]")) at.late ||= performance.now();
        else if (at.late === 0 && !document.querySelector("main h1")) at.empty += 1;
        requestAnimationFrame(look);
      };
      look();
    });
    await tab("tasks").click();
    await expect(pending).toHaveCount(1);
    await expect(page.locator("main [data-late]")).toBeVisible();
    const stays = () =>
      page.evaluate(
        () =>
          (window as unknown as { __stays: Record<"tapped" | "late" | "empty", number> }).__stays,
      );
    // Noted with the next frame.
    await expect.poll(async () => (await stays()).late).toBeGreaterThan(0);
    const seen = await stays();
    expect(seen.empty, "never a page with nothing on it before that").toBe(0);
    expect(seen.late - seen.tapped, "it stays 0.8 s").toBeGreaterThan(700);
    await expect(pending, "the progress bar goes on").toHaveCount(1);
    await tab("approvals").click();
    await expect(title("Approvals")).toBeVisible();

    // And while the page left still stands.
    await tab("tasks").click();
    await expect(pending).toHaveCount(1);
    await tab("today").click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(title("Today")).toBeVisible();
    // Stayed after all: nothing is on its way any more, and nothing marked.
    await expect(pending).toHaveCount(0);
    await expect(page.locator("[data-nav-target]")).toHaveCount(0);
    // Answered, not cut off: the app would load the page in full.
    for (const route of held) await route.continue().catch(() => undefined);
  });
});

// A Back has moved the address already: held there, the page left stood under the other one's address with no
// bar, slid out and in again on the phone, and took a second tap on its back control for another step.
test.describe("Back right after a save, its page still on the way", () => {
  test.use({ storageState: storageStateFor("staff"), serviceWorkers: "block" });
  const title = (info: TestInfo) =>
    `Back After Save ${info.project.name} ${info.parallelIndex}: Task`;
  test.beforeAll(({}, info) => removeTasksTitled(title(info)));
  test.afterAll(({}, info) => removeTasksTitled(title(info)));

  test("the page left goes at once, and a second tap goes no further", async ({
    page,
    isMobile,
  }, info) => {
    const staff = await memberIdOf(USERS.staff.email);
    const id = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: title(info),
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: new Date(systemClock().getTime() + 7_200_000).toISOString(),
      assignee_ids: [staff],
      primary_owner_id: staff,
      approving_admin_id: null,
      stages: [],
    });
    if (isMobile) {
      await runInstalled(page);
      if (info.project.name === "mobile") await page.setViewportSize({ width: 375, height: 812 });
    }
    await withoutLiveUpdates(page);
    await page.goto("/my-day");
    await hydrated(page);
    await page.locator(`main a[href="/tasks/${id}"]:visible`).first().click();
    const noted = page.getByRole("button", { name: "Task Noted" });
    await expect(noted).toBeVisible();

    const held: Route[] = [];
    let open = false;
    await page.route(
      (url) => url.pathname === "/my-day",
      (route) => {
        if (open || route.request().headers()["next-router-segment-prefetch"])
          return route.fallback();
        held.push(route);
        return undefined;
      },
    );
    await noted.click();
    await expect(noted).toHaveCount(0);
    await page.evaluate(() => {
      const seen = { moved: 0, taskFor: 0 };
      Object.assign(window, { __left: seen });
      const look = () => {
        if (location.pathname === "/my-day") {
          seen.moved ||= performance.now();
          if (document.querySelector('#main > [data-slot="route"] [data-slot="task-page"]'))
            seen.taskFor = performance.now() - seen.moved;
        }
        requestAnimationFrame(look);
      };
      look();
    });
    const box = (await page.locator('[data-slot="page-back"]:visible').first().boundingBox())!;
    const at = [box.x + Math.min(box.width / 2, 40), box.y + box.height / 2] as const;
    const tap = () => (isMobile ? page.touchscreen.tap(...at) : page.mouse.click(...at));
    await tap();
    await page.waitForTimeout(300);
    await tap();
    await page.waitForTimeout(700);
    await expect(page).toHaveURL(/\/my-day$/);
    const left = await page.evaluate(
      () => (window as unknown as { __left: { moved: number; taskFor: number } }).__left,
    );
    expect(left.moved, "the address has moved").toBeGreaterThan(0);
    expect(left.taskFor, "the task under My Day's address").toBeLessThan(200);
    // The router may still have had the page: then it stands. If not, the bar says that it is on its way.
    await expect(
      page.locator('html[data-nav-pending], main [data-slot="page-header"]').first(),
      "the bar, or the page",
    ).toBeAttached();
    open = true;
    for (const route of held) await route.fallback().catch(() => undefined);
    await expect(pageHeader(page)).toContainText("My Day");
    await expect(page).toHaveURL(/\/my-day$/);
  });
});

// Next draws the title outside every error boundary: a line that breaks off before it has come takes the whole
// app away, not the page alone (`head-first.tsx`, `lost-answer.spec.ts`).
test.describe("an answer that brings its outline along", () => {
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  test("brings the title first", async ({ page }) => {
    let answer = "";
    await page.route("**/clients*", async (route) => {
      const headers = route.request().headers();
      // Its shape alone is known: the outline comes with the page.
      if (headers["next-router-segment-prefetch"]) return route.fallback();
      if (headers["next-router-prefetch"]) return route.abort();
      if (!asksForScreen(route.request(), "/clients")) return route.fallback();
      const response = await route.fetch();
      const body = await response.body();
      answer = body.toString("utf8");
      return route.fulfill({ response, body });
    });
    await page.goto("/tasks");
    await hydrated(page);
    await page.evaluate(() => {
      (
        window as unknown as { next: { router: { push: (href: string) => void } } }
      ).next.router.push("/clients");
    });
    await expect(page.locator('main [data-slot="page-header"]')).toContainText("Clients");
    await expect.poll(() => answer.indexOf('"loading-clients"')).toBeGreaterThan(0);
    expect(answer.indexOf('["$","title"')).toBeGreaterThan(0);
    expect(answer.indexOf('["$","title"')).toBeLessThan(answer.indexOf('"loading-clients"'));
  });
});

for (const { role, path, own, first = own, hold, from, row = MEMBER_ROW, laptopTap } of SCREENS) {
  test.describe(`${role} ${path}`, () => {
    test.use({ storageState: storageStateFor(role) });

    test(`a cold opening: its own outline is the first thing there`, async ({ page }) => {
      const session = await ownSession(page, USERS[role].email, USERS[role].password);
      const held = await holdReads(hold, session);
      try {
        await page.addInitScript(watchOutlines);
        await page.goto(path, { waitUntil: "commit" });
        await expect(page.locator(`main [data-slot="${own}"]:visible`).first()).toBeVisible();
        const seen = await outlines(page);
        expect(seen, "never a bare Loading").not.toContain("bare");
        // An outline with no box of its own marked busy says nothing here; another page's would.
        if (seen.length > 0) expect(seen[0], `in order: ${seen.join(", ")}`).toBe(first);
      } finally {
        held.release();
      }
    });

    if (from === undefined) return;
    test(`from ${from}, never fetched ahead: its outline waits for nobody's row`, async ({
      page,
    }, info) => {
      test.skip(
        laptopTap === true && info.project.name.startsWith("mobile"),
        "on a phone its link is behind More",
      );
      const session = await ownSession(page, USERS[role].email, USERS[role].password);
      await page.route("**/*", (route) => {
        const headers = route.request().headers();
        return headers["next-router-prefetch"] || headers["next-router-segment-prefetch"]
          ? route.abort()
          : route.fallback();
      });
      await page.goto(from);
      await hydrated(page);
      const held = await holdReads(row, session);
      try {
        await page.locator(`a[href="${path}"]:visible`).first().click();
        await expect(page.locator(`main [data-slot="${own}"]:visible`).first()).toBeVisible();
        expect(held.caught(), "the page itself waits for the member's row").toBe(true);
      } finally {
        held.release();
      }
    });
  });
}
