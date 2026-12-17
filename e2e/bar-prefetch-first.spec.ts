import { type BrowserContext, type Locator, type Page, type Request } from "@playwright/test";

import { systemClock } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The bar first (fix-bar-prefetch-first, `src/core/ui/navigation/tab-prefetch-gate.ts`). The
 * router builds a prefetch's request tree when it sends it and marks "refetch" on the first
 * segment still empty, so a Today task row's `/tasks/<id>` sent before the bar's `/tasks` made the
 * bar's go in another form (`tasks` unmarked, `(list)` "refetch"): the service worker keyed the
 * kept skeleton by it (`public/sw.js` `shellKey`), and a cold reopen in the other order missed it
 * (instant-skeleton.spec's "bar tab, task row, back and …", 1 run in 10). Today's task rows now
 * prefetch only once the bar's loading prefetch has left. Here, on the Owner's Today, installed:
 * the order, the form the worker keeps, that the gate opens when the worker answers the bar's
 * prefetch from its cache, and that a row tapped while the gate is still shut opens its task.
 */

const SHELL_CACHE = "maxoff-shell-v13";
const TASK_PAGE = /^\/tasks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TASK_SKELETON = '[data-slot="loading-task"]';
/** A cold Worker's first byte, for the task's own screen after the tap (instant-skeleton.spec). */
const COLD_MS = 3_000;
/** Due soon, so it is one of the Owner's Today rows (This week's deadlines). */
const DUE_MS = 2 * 60 * 60 * 1000;

const title = (project: string) => `Bar First ${project}: Task`;

type Prefetch = { path: string; kind: "loading" | "tree" | "segment"; request: Request };

/**
 * Every router prefetch the page sends, in the order it sends them, answered by the network or
 * by the service worker alike (a request the worker answers is the page's all the same).
 */
function recordPrefetches(page: Page): Prefetch[] {
  const seen: Prefetch[] = [];
  page.on("request", (request) => {
    const headers = request.headers();
    if (headers["rsc"] !== "1" || headers["next-router-prefetch"] !== "1") return;
    const segment = headers["next-router-segment-prefetch"];
    const kind =
      segment === undefined && headers["next-router-state-tree"] !== undefined
        ? "loading"
        : segment === "/_tree"
          ? "tree"
          : "segment";
    seen.push({ path: new URL(request.url()).pathname, kind, request });
  });
  return seen;
}

const firstLoading = (seen: Prefetch[], match: (path: string) => boolean) =>
  seen.findIndex((prefetch) => prefetch.kind === "loading" && match(prefetch.path));

/** The decoded state trees of the worker's kept loading prefetches of `path`. */
function keptTrees(page: Page, path: string): Promise<unknown[]> {
  return page.evaluate(
    async ({ name, path }) => {
      const cache = await caches.open(name);
      const trees: unknown[] = [];
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        if (url.pathname !== path || url.searchParams.get("segment") !== "") continue;
        trees.push(JSON.parse(decodeURIComponent(url.searchParams.get("tree") ?? "")));
      }
      return trees;
    },
    { name: SHELL_CACHE, path },
  );
}

/** How `segment` is marked in a router state tree (`[segment, children, url, mark]`). */
function markOf(tree: unknown, segment: string): unknown {
  if (!Array.isArray(tree)) return undefined;
  if (tree[0] === segment) return tree[3] ?? null;
  const children = tree[1];
  if (!children || typeof children !== "object") return undefined;
  for (const child of Object.values(children as Record<string, unknown>)) {
    const mark = markOf(child, segment);
    if (mark !== undefined) return mark;
  }
  return undefined;
}

async function prepareWorker(context: BrowserContext, page: Page) {
  // The worker is in charge before the first page, as on any day after the first.
  const prep = await context.newPage();
  await prep.goto("/offline");
  await prep.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await prep.close();
  await runInstalled(page);
}

/** A finger on `target`'s centre (the browser's own touch input, as instant-skeleton.spec). */
async function fingerTap(target: Locator): Promise<void> {
  const page = target.page();
  const box = await target.boundingBox();
  expect(box, "the target is on screen").not.toBeNull();
  const point = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
  const input = await page.context().newCDPSession(page);
  await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await page.waitForTimeout(80);
  await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await input.detach();
}

test.describe("Today's task rows prefetch after the bar's Tasks (Owner, installed)", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the bottom bar is the phone's");
  test.describe.configure({ mode: "serial" });

  let taskId = "";
  test.beforeAll(async ({}, info) => {
    if (!info.project.use.isMobile) return;
    const name = title(info.project.name);
    await removeTasksTitled(name);
    const staff = await memberIdOf(USERS.staff.email);
    taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: name,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: new Date(systemClock().getTime() + DUE_MS).toISOString(),
      assignee_ids: [staff],
      primary_owner_id: staff,
      approving_admin_id: null,
      stages: [],
    });
  });
  test.afterAll(async ({}, info) => {
    if (!info.project.use.isMobile) return;
    await removeTasksTitled(title(info.project.name));
  });

  test("the bar's /tasks goes first and is kept in the form a cold reopen asks for, the worker's answer too", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await prepareWorker(context, page);
    const row = page.locator(`main a[href="/tasks/${taskId}"]`).first();

    // A warm visit, no finger on the glass: nothing but the bar's own prefetch opens the gate.
    // A tall screen puts every Today row in view as the page hydrates, as a short Today on a
    // phone does: each row asks to prefetch at once, beside the bar.
    await page.setViewportSize({ width: 375, height: 4_000 });
    const warm = recordPrefetches(page);
    await page.goto("/today");
    await hydrated(page);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
    await expect.poll(() => firstLoading(warm, (path) => TASK_PAGE.test(path))).toBeGreaterThan(-1);
    const bar = firstLoading(warm, (path) => path === "/tasks");
    expect(bar, "the bar's /tasks loading prefetch was sent").toBeGreaterThan(-1);
    expect(bar, "before any task row's").toBeLessThan(
      firstLoading(warm, (path) => TASK_PAGE.test(path)),
    );

    // The worker keeps /tasks in form B only: `tasks` itself marked "refetch", never `(list)`.
    await expect.poll(async () => (await keptTrees(page, "/tasks")).length).toBeGreaterThan(0);
    for (const tree of await keptTrees(page, "/tasks")) {
      expect(markOf(tree, "tasks"), JSON.stringify(tree)).toBe("refetch");
      expect(markOf(tree, "(list)"), JSON.stringify(tree)).not.toBe("refetch");
    }

    // Opened again: the worker answers the bar's /tasks from its cache, and window.fetch still
    // sees it leave, so the gate opens and the row prefetches, again with no finger down.
    const again = recordPrefetches(page);
    await page.reload();
    await hydrated(page);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
    await expect
      .poll(() => firstLoading(again, (path) => TASK_PAGE.test(path)))
      .toBeGreaterThan(-1);
    const barAgain = firstLoading(again, (path) => path === "/tasks");
    expect(barAgain).toBeGreaterThan(-1);
    expect(barAgain).toBeLessThan(firstLoading(again, (path) => TASK_PAGE.test(path)));
    const answer = await again[barAgain]!.request.response();
    expect(answer?.fromServiceWorker(), "the worker answered the bar's /tasks").toBe(true);
  });

  test("a task row tapped while the gate is still shut opens its task, with its skeleton", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await runInstalled(page);
    // The bar's /tasks never gets past its route tree: its loading prefetch cannot leave, so the
    // gate stays shut until the finger goes down.
    const held: Array<() => void> = [];
    await context.route(
      (url) => url.pathname === "/tasks" && url.searchParams.has("_rsc"),
      async (route) => {
        if (route.request().headers()["next-router-segment-prefetch"] !== "/_tree") {
          return route.fallback();
        }
        await new Promise<void>((resolve) => held.push(resolve));
        await route.continue().catch(() => undefined);
      },
    );
    // The task's own screen comes from a cold Worker, so its skeleton has its moment on screen.
    await context.route(
      (url) => url.pathname === `/tasks/${taskId}` && url.searchParams.has("_rsc"),
      async (route) => {
        if (route.request().headers()["next-router-prefetch"] !== undefined) {
          return route.fallback();
        }
        await new Promise((resolve) => setTimeout(resolve, COLD_MS));
        await route.continue().catch(() => undefined);
      },
    );
    try {
      // Every Today row in view as the page hydrates (as above): each would prefetch at once.
      await page.setViewportSize({ width: 375, height: 4_000 });
      const seen = recordPrefetches(page);
      await page.goto("/today");
      await hydrated(page);
      const row = page.locator(`main a[href="/tasks/${taskId}"]`).first();
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeInViewport();
      await expect.poll(() => held.length).toBeGreaterThan(0);
      // Whatever else was going to leave has (the page is idle), and no row prefetched.
      await page.evaluate(
        () =>
          new Promise((resolve) => requestIdleCallback(() => resolve(null), { timeout: 2_000 })),
      );
      expect(firstLoading(seen, (path) => path === "/tasks")).toBe(-1);
      expect(firstLoading(seen, (path) => TASK_PAGE.test(path))).toBe(-1);

      await page.evaluate((selector) => {
        const w = window as { __skeletonSeen?: boolean };
        w.__skeletonSeen = false;
        const poll = () => {
          if (document.querySelector<HTMLElement>(selector)?.checkVisibility()) {
            w.__skeletonSeen = true;
            return;
          }
          requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }, TASK_SKELETON);
      await fingerTap(row);
      await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
      await expect
        .poll(() => page.evaluate(() => (window as { __skeletonSeen?: boolean }).__skeletonSeen))
        .toBe(true);
      await expect(page.locator('[data-slot="task-summary"]')).toBeVisible({
        timeout: COLD_MS * 4,
      });
    } finally {
      for (const release of held) release();
      await context.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
});
