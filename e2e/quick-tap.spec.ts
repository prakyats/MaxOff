import { type Page, type Route } from "@playwright/test";

import { systemClock } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  holdReads,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  ownSession,
  removeClientFixture,
  removeFixturePerson,
  removeTasksTitled,
  requestOver,
  rpcAs,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * A tap in a screen's first moments shows the next screen's loading screen, never an empty page
 * (22 Dec 2026; ADR-0018's amendment, `patches/next@16.3.5.patch`).
 *
 * As a screen opens, its links' loading screens are prefetched. A tap that comes while one is
 * still on its way uses that same answer, and the answer leaves the page itself out (it stops at
 * the first `loading.tsx`). Next drew the missing page as an empty one: the address changed and
 * the whole area under the shell stayed empty, with no loading screen and no back control, until
 * the page's data came. It showed at every width as `held-press.spec.ts` losing its back control.
 *
 * The order is made exact here, not left to luck: the loading screen's answer is held until the
 * tap's own request has left, and then sent at once, on a phone's slower processor, so it lands
 * before the router has drawn the tap. The page's read is held as well (`holdReads`, this test's
 * own session), so the loading screen is all there is to show.
 */
test.use({ storageState: storageStateFor("owner") });
// The prefetches are held by `page.route`; a service worker would answer them out of its sight.
test.use({ serviceWorkers: "block" });

/** A phone's processor against this machine's: the gap between a tap and its first drawing. */
const CPU_SLOWDOWN = 6;

/** `filled` is drawn by the page alone, never by its loading screen. */
const TAPS = [
  {
    name: "a settings list",
    from: "/settings",
    to: "/settings/task-types",
    read: "/rest/v1/task_types",
    filled: '[data-slot="task-type"]',
  },
  {
    name: "a list view",
    from: "/tasks",
    to: "/tasks/all",
    read: "/rest/v1/tasks",
    // On an empty database the list says so instead.
    filled: '[data-slot="data-search"], [data-slot="empty-state"]',
  },
] as const;

/**
 * What the router knows at the tap: the route (only its loading screen is still on its way), or
 * not even that (the tap's own answer teaches it, `/_tree` a moment later).
 */
const ORDERS = ["the loading screen", "the route and its loading screen"] as const;

/** Holds `to`'s prefetches from here on until the tap's own request has left. */
async function holdPrefetches(page: Page, to: string, order: (typeof ORDERS)[number]) {
  let asked = false;
  let tapped = () => {};
  const tap = new Promise<void>((resolve) => {
    tapped = resolve;
  });
  const afterTap = async (route: Route) => {
    asked = true;
    const response = await route.fetch();
    await tap;
    // The page may be gone by now: the test has ended.
    await route.fulfill({ response }).catch(() => undefined);
  };
  await page.route(
    (url) => url.pathname === to,
    async (route) => {
      const headers = route.request().headers();
      const tree = headers["next-router-segment-prefetch"] !== undefined;
      if (tree) return order === ORDERS[1] ? afterTap(route) : route.continue();
      if (headers["next-router-prefetch"] !== undefined) return afterTap(route);
      tapped();
      return route.continue();
    },
  );
  return { asked: () => asked };
}

/** Notes every frame in which `to` is the address and nothing at all is drawn under the shell. */
async function watchForEmptyPage(page: Page, to: string) {
  await page.evaluate((path) => {
    const w = window as unknown as { __emptyFrames: number };
    w.__emptyFrames = 0;
    const look = () => {
      const area = document.querySelector('#main > [data-slot="route"]');
      if (location.pathname === path && !(area?.textContent ?? "").trim()) w.__emptyFrames += 1;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, to);
  return () => page.evaluate(() => (window as unknown as { __emptyFrames: number }).__emptyFrames);
}

type Tap = (typeof TAPS)[number];

/** Opens `from` and taps the link to `to` while its loading screen is still on its way. */
async function quickTap(page: Page, { from, to, read }: Tap, order: (typeof ORDERS)[number]) {
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  const prefetches = await holdPrefetches(page, to, order);
  await page.goto(from);
  await hydrated(page);
  const link = page.locator(`#main a[href="${to}"]:visible`).first();
  // In view, however long the list above it is: only then is it prefetched.
  await link.scrollIntoViewIfNeeded();
  await expect.poll(prefetches.asked, "the link's prefetch has left").toBe(true);
  const hold = await holdReads(read, session);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  const emptyFrames = await watchForEmptyPage(page, to);
  await link.click();
  return { link, hold, emptyFrames };
}

const skeleton = (page: Page) => page.locator('#main [data-slot="skeleton"]:visible');
const back = (page: Page) => page.locator('[data-slot="page-back"]:visible');

test.describe("a quick tap shows the loading screen, never an empty page", () => {
  for (const tap of TAPS) {
    for (const order of ORDERS) {
      test(`${tap.name}, tapped while ${order} is still on its way`, async ({ page }) => {
        const { hold, emptyFrames } = await quickTap(page, tap, order);
        try {
          await expect(page).toHaveURL(new RegExp(`${tap.to}$`));
          // The loading screen, whole: its rows and its own back control.
          await expect(skeleton(page).first()).toBeVisible();
          await expect(back(page)).toBeVisible();
          // Then the page itself, as after any other tap.
          hold.release();
          await expect(skeleton(page)).toHaveCount(0);
          await expect(page.locator(tap.filled).filter({ visible: true }).first()).toBeVisible();
          await expect(back(page)).toBeVisible();
          expect(await emptyFrames(), "frames with nothing drawn").toBe(0);
        } finally {
          hold.release();
        }
      });
    }

    test(`${tap.name}: Back while it loads, then the same tap again`, async ({ page }) => {
      const { link, hold, emptyFrames } = await quickTap(page, tap, ORDERS[0]);
      try {
        await expect(skeleton(page).first()).toBeVisible();
        await back(page).click();
        await expect(page).toHaveURL(new RegExp(`${tap.from}$`));
        await expect(link).toBeVisible();
        // The page that was left behind answers late: nothing moves.
        hold.release();
        await link.click();
        await expect(page).toHaveURL(new RegExp(`${tap.to}$`));
        await expect(page.locator(tap.filled).filter({ visible: true }).first()).toBeVisible();
        expect(await emptyFrames(), "frames with nothing drawn").toBe(0);
      } finally {
        hold.release();
      }
    });
  }
});

/**
 * **A page that has come is shown, whatever became of its loading screen's request** (23 Dec 2026;
 * ADR-0018's second amendment, the same patch).
 *
 * Next knows the shape of a task's page from another task's, so for a row that has just come into view one
 * request brings both its loading screen and its title. Tapped while that request was out, the page took
 * its title from there alone, and nothing is drawn without one: on a weak signal that lost the request, the
 * old screen stayed although the page had long arrived. (Found as
 * `instant-skeleton.spec`'s "a tapped task that is gone", red in 4 to 9 of 60.)
 *
 * Each check holds that one request and taps. The page's own answer is never held, but where the order of
 * the two is what is checked.
 */
test.describe("a page that has come is shown, whatever became of its loading screen's request", () => {
  /**
   * Beside what the check opens there is one like it, whose loading screen teaches the router the shape. Clients
   * are listed by name: "A …" keeps both among the first rows, however many there are.
   */
  const TEACHER = "A first";

  async function makeTask(title: string): Promise<string> {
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
    // Longest overdue of all: among the list's first rows, however many tasks there are.
    await serviceUpdate(`tasks?id=eq.${id}`, { due_at: "2025-01-02T06:30:00Z" });
    return `/tasks/${id}`;
  }

  async function makeClient(name: string): Promise<string> {
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const { id } = await serviceInsert<{ id: string }>("clients", {
      org_id: org!.id,
      name,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    // The list shows active clients.
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: id });
    return `/clients/${id}`;
  }

  const taskPage = (page: Page) => page.locator('[data-slot="task-page"]:visible');
  const clientPage = (page: Page) => page.locator('[data-slot="client-work"]:visible');
  /** The tab, once the page has named it. */
  const tab = (name: string) => `${name} · MaxOff`;
  const row = (page: Page, to: string) => page.locator(`#main a[href="${to}"]:visible`).first();

  /**
   * Opens `list` and brings the rows of `paths` into view once the router knows their pages' shape from
   * `teacher`'s. Their loading screens' requests are held, all out when this returns. `own` holds what the
   * pages themselves answer as well, until it is let go.
   */
  async function open(
    page: Page,
    list: string,
    teacher: string,
    paths: readonly string[],
    own = false,
  ) {
    // A list that reads itself again meanwhile (a notification) asks for them once more: every one is held.
    const loading = new Map<string, Route[]>();
    const letGo = new Set<string>();
    const pages = new Map<string, Route>();
    const shapesAsked: string[] = [];
    const ended: string[] = [];
    page.on("requestfailed", (request) => ended.push(new URL(request.url()).pathname));
    await page.route(
      (url) => paths.includes(url.pathname),
      async (route) => {
        const headers = route.request().headers();
        const to = new URL(route.request().url()).pathname;
        if (headers["next-router-segment-prefetch"] !== undefined) {
          shapesAsked.push(to);
          await route.continue();
        } else if (headers["next-router-prefetch"] !== undefined && !letGo.has(to))
          loading.set(to, [...(loading.get(to) ?? []), route]);
        else if (own && headers["next-router-prefetch"] === undefined) pages.set(to, route);
        else await route.continue();
      },
    );
    // Not drawn at all until then: a list shorter than the screen has every row in view at once.
    await page.addInitScript((hrefs) => {
      const sheet = new CSSStyleSheet();
      const rows = hrefs.map((href) => `#main a[href="${href}"]`).join(", ");
      sheet.replaceSync(`${rows} { display: none !important; }`);
      document.adoptedStyleSheets = [sheet];
      Object.assign(window, { __rowsBelow: sheet });
    }, paths);
    const taught = requestOver(page, (request) => {
      const headers = request.headers();
      return (
        new URL(request.url()).pathname === teacher &&
        headers["next-router-prefetch"] !== undefined &&
        headers["next-router-segment-prefetch"] === undefined
      );
    });
    await page.goto(list);
    await hydrated(page);
    await taught;
    await page.evaluate(() => {
      (window as unknown as { __rowsBelow: CSSStyleSheet }).__rowsBelow.disabled = true;
    });
    for (const to of paths)
      await expect(async () => {
        // A list that reads itself again draws its rows anew.
        await row(page, to).scrollIntoViewIfNeeded({ timeout: 1000 });
        expect(loading.has(to), "its loading screen is asked for").toBe(true);
      }).toPass();
    expect(shapesAsked, "the router knows the shape: it asks for none").toEqual([]);
    return {
      /** Ends the request for its loading screen (and any asked again): answered, unless `end` says how. */
      loading: async (to: string, end: (route: Route) => Promise<void> = (r) => r.continue()) => {
        letGo.add(to);
        for (const route of loading.get(to) ?? []) await end(route).catch(() => undefined);
      },
      /** What the server says to it now, for later. */
      loadingAnswer: (to: string) => loading.get(to)![0]!.fetch(),
      page: async (to: string) => {
        await expect.poll(() => pages.has(to), "the tap asked for the page").toBe(true);
        return pages.get(to)!;
      },
      ended: (to: string) => ended.includes(to),
    };
  }

  test("a client: lost, then Back and the same tap again, then late", async ({ page }, info) => {
    const name = `A quick lost ${info.project.name}`;
    for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    const teacher = await makeClient(`${TEACHER} ${name}`);
    const to = await makeClient(name);
    try {
      const requests = await open(page, "/clients", teacher, [to]);
      await row(page, to).click();
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(name));
      await page.goBack();
      await expect(page).toHaveURL(/\/clients$/);
      await row(page, to).click();
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(name));
      // Answered after all, when nobody waits for it any more: nothing moves.
      await requests.loading(to);
      await page.waitForLoadState("networkidle");
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(name));
    } finally {
      for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    }
  });

  test("a client whose loading screen fails still has its own title", async ({ page }, info) => {
    const name = `A quick failed ${info.project.name}`;
    for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    const teacher = await makeClient(`${TEACHER} ${name}`);
    const to = await makeClient(name);
    try {
      const requests = await open(page, "/clients", teacher, [to], true);
      await row(page, to).click();
      const own = await requests.page(to);
      await requests.loading(to, (route) => route.abort("internetdisconnected"));
      await own.continue();
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(name));
    } finally {
      for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    }
  });

  test("a client renamed on the way: the page first, under its own title, which stays", async ({
    page,
  }, info) => {
    const [old, now] = [`A quick old ${info.project.name}`, `A quick new ${info.project.name}`];
    for (const each of [old, now, `${TEACHER} ${old}`]) await removeClientFixture(each);
    const teacher = await makeClient(`${TEACHER} ${old}`);
    const to = await makeClient(old);
    try {
      const requests = await open(page, "/clients", teacher, [to]);
      // The loading screen's request read the old name.
      const withOldName = await requests.loadingAnswer(to);
      await serviceUpdate(`clients?id=eq.${to.split("/")[2]}`, { name: now });
      await row(page, to).click();
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(now));
      await requests.loading(to, (route) => route.fulfill({ response: withOldName }));
      await page.waitForLoadState("networkidle");
      await expect(page).toHaveTitle(tab(now));
    } finally {
      for (const each of [old, now, `${TEACHER} ${old}`]) await removeClientFixture(each);
    }
  });

  test("a client, its loading screen first, as nearly always", async ({ page }, info) => {
    const name = `A quick usual ${info.project.name}`;
    for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    const teacher = await makeClient(`${TEACHER} ${name}`);
    const to = await makeClient(name);
    try {
      const requests = await open(page, "/clients", teacher, [to], true);
      await row(page, to).click();
      const own = await requests.page(to);
      await requests.loading(to);
      await expect(page).toHaveTitle(tab(name));
      await expect(clientPage(page)).toHaveCount(0);
      await own.continue();
      await expect(clientPage(page)).toBeVisible();
      await expect(page).toHaveTitle(tab(name));
    } finally {
      for (const each of [name, `${TEACHER} ${name}`]) await removeClientFixture(each);
    }
  });

  test("a task that is gone says so", async ({ page }, info) => {
    const title = `Quick gone ${info.project.name}.`;
    for (const each of [title, `${TEACHER} ${title}`]) await removeTasksTitled(each);
    const teacher = await makeTask(`${TEACHER} ${title}`);
    const to = await makeTask(title);
    try {
      await open(page, "/tasks", teacher, [to]);
      await removeTasksTitled(title);
      await row(page, to).click();
      await expect(page.locator('#main [data-slot="error-state"]')).toContainText("Page not found");
    } finally {
      for (const each of [title, `${TEACHER} ${title}`]) await removeTasksTitled(each);
    }
  });

  // Its frame stands already, and counts as the same screen: the tab's own page needs a place of its own.
  test("a client opened from a link, gone by the time another of its tabs is tapped, says so", async ({
    page,
  }, info) => {
    const name = `Quick tab gone ${info.project.name}`;
    await removeClientFixture(name);
    const client = await makeClient(name);
    const tabPath = `${client}/about`;
    const held: Route[] = [];
    try {
      await page.route(
        (url) => url.pathname === tabPath,
        async (route) => {
          const headers = route.request().headers();
          if (
            headers["next-router-prefetch"] !== undefined &&
            headers["next-router-segment-prefetch"] === undefined
          )
            held.push(route);
          else await route.continue();
        },
      );
      await page.goto(client);
      await hydrated(page);
      await expect(clientPage(page)).toBeVisible();
      await expect.poll(() => held.length, "the tab's loading screen is asked for").not.toBe(0);
      await removeClientFixture(name);
      await page.locator(`#main a[href="${tabPath}"]:visible`).first().click();
      await expect(page.locator('#main [data-slot="error-state"]')).toContainText("Page not found");
    } finally {
      for (const route of held) await route.continue().catch(() => undefined);
      await removeClientFixture(name);
    }
  });

  test("a person who is not theirs to see any more says so", async ({ page }, info) => {
    const email = `quick-tap-${info.project.name}@maxoff.local`;
    const password = "quick-tap-local-password";
    const { id } = await inviteFixturePerson(email, "Test Quick Tap", "admin");
    try {
      await acceptFixtureInvite(id, email, password);
      await ownSession(page, email, password);
      // Whoever the list starts with, however many there are.
      await page.goto("/people");
      await hydrated(page);
      const links = page.locator('#main a[href^="/people/"]:visible');
      await expect(links.first()).toBeVisible();
      const [teacher, to] = (
        await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")!))
      ).filter((href) => /^\/people\/[0-9a-f-]{36}$/.test(href));
      // This first visit's own requests are over: they teach the next one nothing.
      await page.waitForLoadState("networkidle");
      await open(page, "/people", teacher!, [to!]);
      await serviceUpdate(`members?id=eq.${id}`, { role: "staff" });
      await row(page, to!).click();
      await expect(page).toHaveURL(/\/forbidden(\?|$)/);
      await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
    } finally {
      await removeFixturePerson(email);
    }
  });

  test("two quick taps open the second one, and another row's loading screen goes on", async ({
    page,
  }, info) => {
    const titles = ["one", "two", "three"].map((n) => `Quick ${n} ${info.project.name}.`);
    const all = [...titles, `${TEACHER} quick ${info.project.name}.`];
    for (const each of all) await removeTasksTitled(each);
    const teacher = await makeTask(all[3]!);
    const paths: string[] = [];
    for (const title of titles) paths.push(await makeTask(title));
    const [one, two, three] = paths as [string, string, string];
    try {
      const requests = await open(page, "/tasks", teacher, paths, true);
      // In one go: the app's own outline covers the list 120 ms after a tap.
      await page.evaluate(
        (hrefs) => {
          for (const href of hrefs)
            [...document.querySelectorAll<HTMLElement>(`#main a[href="${href}"]`)]
              .find((link) => link.offsetParent !== null)
              ?.click();
        },
        [one, two],
      );
      // Neither page was there before the second tap.
      await (await requests.page(one)).continue().catch(() => undefined);
      await (await requests.page(two)).continue();
      await expect(page).toHaveURL(new RegExp(`${two}$`));
      await expect(taskPage(page)).toContainText(titles[1]!);
      await expect(page).toHaveTitle(tab(titles[1]!));
      expect(requests.ended(three), "its row is still wanted: its request is not ended").toBe(
        false,
      );
      await requests.loading(three);
    } finally {
      for (const each of all) await removeTasksTitled(each);
    }
  });
});
