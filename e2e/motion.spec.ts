import { type Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  awayAndBack,
  expectSettled,
  hideAndShow,
  holdScreenOnce,
  hydrated,
  pageHeader,
  runInstalled,
  storageStateFor,
  withoutLiveUpdates,
} from "./helpers";

/**
 * The drill-down slide (ARCHITECTURE §14.2 j, task 2.7b): in the installed app at phone width a
 * drill-down slides in and the on-screen back slides it out; tabs, view controls and the system
 * back gesture change the page with no motion; a browser tab, the desktop and reduced motion
 * never slide.
 *
 * `document.startViewTransition` is wrapped before the page loads, so each transition the page
 * starts is recorded with its direction (the slide's name on `<html>`, `data-nav-slide`, set at
 * the tap; else React's `{ update, types }`) and the names of the animations that actually ran.
 * Motion itself is judged on a real phone; what can be wrong here is which navigation slides.
 */
type Recorded = { types: string[]; animations: string[]; skipped?: string };

async function spyViewTransitions(page: Page) {
  await page.addInitScript(() => {
    const recorded: { types: string[]; animations: string[] }[] = [];
    (window as unknown as { __vt: typeof recorded }).__vt = recorded;
    const real = document.startViewTransition?.bind(document);
    if (!real) return;
    document.startViewTransition = ((arg: unknown) => {
      // The slide's name on `<html>` (`slideBack`, `nameSlide`) is the direction the app meant;
      // React's own types (`{ update, types }`) are lost when a tap lands mid-hydration.
      const named = document.documentElement.getAttribute("data-nav-slide");
      const types = named
        ? [`nav-${named}`]
        : typeof arg === "function"
          ? []
          : ((arg as { types?: string[] } | undefined)?.types ?? []);
      const entry = {
        types: [...types],
        animations: [] as string[],
        skipped: undefined as string | undefined,
      };
      recorded.push(entry);
      const transition = real(arg as never);
      transition.ready
        .then(() => {
          entry.animations = document
            .getAnimations()
            .filter((a) =>
              (a.effect as KeyframeEffect | null)?.pseudoElement?.includes("view-transition"),
            )
            .map((a) => (a as CSSAnimation).animationName ?? "");
        })
        // A transition the browser skipped (another one started over it, the document was
        // hidden, the capture failed) is recorded with its reason, so a missing slide reads as
        // what it was instead of an empty list (CI, 2026-10-01).
        .catch((error: unknown) => {
          entry.skipped = String(error);
        });
      return transition;
    }) as typeof document.startViewTransition;
  });
}

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vt: Recorded[] }).__vt);

/**
 * Every slide that ran, as `type:animation` pairs, e.g. `nav-forward:nav-slide-from-end`; a
 * transition the browser skipped appears as `type:skipped:<reason>`.
 */
async function slides(page: Page): Promise<string[]> {
  return (await recorded(page)).flatMap((entry) =>
    entry.skipped !== undefined
      ? [`${entry.types.join(",")}:skipped:${entry.skipped}`]
      : entry.animations
          .filter((name) => name.startsWith("nav-slide"))
          .map((name) => `${entry.types.join(",")}:${name}`)
          // The old and new animations of one transition start together, in no set order.
          .sort(),
  );
}

const FORWARD = ["nav-forward:nav-slide-from-end", "nav-forward:nav-slide-to-start"];
const BACK = ["nav-back:nav-slide-from-start", "nav-back:nav-slide-to-end"];

/**
 * From the full board under Today (`/today/people`, 6.2), one person: a drill-down to their attendance, or
 * to their leave when they are away (owner 23 Dec 2026); their Leave tab, from there, is one view away.
 */
async function openPersonFromToday(page: Page) {
  await page.goto("/today/people");
  await hydrated(page);
  await page.locator('[data-slot="board-row"]').first().click();
  await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
}

/**
 * The header's back control. Its name follows the page one tap lands on (6b.12): "Back to
 * Everyone today" from the board, "Back to People" opened directly.
 */
const backControl = (page: Page) => page.locator('[data-slot="page-back"]:visible');

test.describe("installed at phone width: drill-down slides", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the slide is for the installed app at phone width");

  test.beforeEach(async ({ page }) => {
    await runInstalled(page);
    await spyViewTransitions(page);
  });

  test("a drill-down slides in, the on-screen back slides it out", async ({ page }) => {
    await openPersonFromToday(page);
    await expect.poll(() => slides(page)).toEqual(FORWARD);

    await expect(page.getByRole("link", { name: "Back to Everyone today" })).toBeVisible();
    await backControl(page).click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await expect.poll(() => slides(page)).toEqual([...FORWARD, ...BACK]);
  });

  test("opened directly, the on-screen back replaces with the same slide", async ({ page }) => {
    await openPersonFromToday(page);
    const detail = page.url();
    // A fresh window on the detail: nothing of ours beneath, so back goes to the parent.
    const fresh = await page.context().newPage();
    await runInstalled(fresh);
    await spyViewTransitions(fresh);
    await fresh.goto(detail);
    await hydrated(fresh);
    await backControl(fresh).click();
    await expect(fresh).toHaveURL(/\/people$/);
    await expect.poll(() => slides(fresh)).toEqual(BACK);
  });

  test("a drill-down from inside a sheet slides in", async ({ page }) => {
    await page.goto("/people");
    await hydrated(page);
    await page.getByRole("button", { name: "More for Local Staff" }).click();
    const sheet = page.locator('[data-slot="detail-sheet"]');
    // The Owner's Edit opens the person's page (3.4), a drill-down from inside the sheet.
    await sheet.getByRole("link", { name: "Edit" }).click();
    await expect(page).toHaveURL(/\/people\/[^/]+$/);
    await expect(sheet).toBeHidden();
    await expect.poll(() => slides(page)).toEqual(FORWARD);
  });

  test("the system back, a view control and a tab switch do not slide", async ({ page }) => {
    await openPersonFromToday(page);
    await expect.poll(() => slides(page)).toEqual(FORWARD);

    // A view control: the person's other view, a new path through `ViewLink`.
    await page
      .locator('[data-slot="person-tabs"]')
      .getByRole("link", { name: "Attendance" })
      .click();
    await expect(page).toHaveURL(/\/attendance$/);
    // The system back gesture (Android's own predictive back covers it). The view control
    // replaced the detail's entry, so one back leaves the person.
    await page.goBack();
    await expect(page).toHaveURL(/\/today\/people$/);
    // A tab.
    await page.locator('[data-slot="bottom-nav"] a[href="/approvals"]').click();
    await expect(page).toHaveURL(/\/approvals$/);

    // Settled: still only the first drill-down's slide.
    await page.waitForLoadState("networkidle");
    expect(await slides(page)).toEqual(FORWARD);
  });

  test("reduced motion: nothing slides", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPersonFromToday(page);
    await backControl(page).click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await page.waitForLoadState("networkidle");
    expect(await slides(page)).toEqual([]);
  });
});

test.describe("a browser tab and the desktop behave like a website", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("no slide on a drill-down or the on-screen back", async ({ page, isMobile }) => {
    // At phone width this is a browser tab; the desktop project is installed-or-not alike.
    if (!isMobile) await runInstalled(page);
    await spyViewTransitions(page);
    await openPersonFromToday(page);
    await page.locator('[data-slot="page-back"]:visible').click();
    await expect(page).toHaveURL(/\/(today\/people|people)$/);
    await page.waitForLoadState("networkidle");
    expect(await slides(page)).toEqual([]);
  });
});

/**
 * Each tab root keeps its own scroll (§14.2 g), installed only; drill-down keeps the browser's
 * and Next's restoration. The seeded data does not fill a phone screen, so the shell's `<main>`
 * (which persists across navigations) is padded to give every page room to scroll.
 */
test.describe("installed: scroll is kept", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
  const near = (page: Page, y: number) =>
    expect.poll(async () => Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(2);
  const tab = (page: Page, href: string) =>
    page.locator(`[data-slot="bottom-nav"] a[href="${href}"]`);

  async function padShell(page: Page, side: "top" | "bottom") {
    await page.evaluate((s) => {
      const main = document.getElementById("main");
      if (main) main.style[s === "top" ? "paddingTop" : "paddingBottom"] = "2000px";
    }, side);
  }

  test("each tab root comes back where it was left", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await hydrated(page);
    await expect(tab(page, "/approvals")).toBeVisible();
    // The whole page: what still comes in above moves the place one has scrolled to, and that is the one kept.
    await expectSettled(page);
    await padShell(page, "bottom");

    await page.evaluate(() => window.scrollTo(0, 600));
    await tab(page, "/approvals").click();
    await expect(page).toHaveURL(/\/approvals$/);
    await near(page, 0);
    await page.evaluate(() => window.scrollTo(0, 300));

    await tab(page, "/today").click();
    await expect(page).toHaveURL(/\/today$/);
    await near(page, 600);

    await tab(page, "/approvals").click();
    await expect(page).toHaveURL(/\/approvals$/);
    await near(page, 300);
  });

  test("back from a drill-down returns to the list's place", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today/people");
    await hydrated(page);
    await padShell(page, "top");
    const row = page.locator('[data-slot="board-row"]').first();
    await row.scrollIntoViewIfNeeded();
    const y = await scrollY(page);
    expect(y).toBeGreaterThan(1000);

    await row.click();
    await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
    await backControl(page).click();
    await expect(page).toHaveURL(/\/today\/people$/);
    await near(page, y);
  });
});

/**
 * The same on a slow signal: the list's answer is held for longer than any pause the app allows
 * for, so its short loading screen stands there first and the place has to be waited for. The
 * seeded People list fills one phone screen, so its rows (never the loading screen's) are made
 * tall.
 */
test.describe("a slow signal: a list comes back where it was left", () => {
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  /** The row opened: the eighth, some three screens down. */
  const LAST = 7;
  const place = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
  const row = (page: Page) => page.locator('main a[href^="/people/"]:visible');
  const outline = (page: Page) => page.locator('main [data-slot="skeleton"]:visible').first();

  /** The People list, scrolled a long way down, and the row to open there. */
  async function deepInPeople(page: Page, isMobile: boolean) {
    if (isMobile) await runInstalled(page);
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto("/people");
    await hydrated(page);
    await page.addStyleTag({ content: 'main a[href^="/people/"] { min-height: 24rem }' });
    await expect(row(page).nth(LAST)).toBeAttached();
    await row(page).nth(LAST).scrollIntoViewIfNeeded();
    // The row in view has its screen's outline fetched ahead.
    await page.waitForLoadState("networkidle");
    const y = await place(page);
    expect(y).toBeGreaterThan((page.viewportSize()?.height ?? 0) * 2);
    return y;
  }

  test("back to a list that has to be read again", async ({ page, isMobile }) => {
    const y = await deepInPeople(page, isMobile);
    await row(page).nth(LAST).click();
    await expect(page.locator('[data-slot="editable-record"]').first()).toBeVisible();
    // Reading a person again also drops the list the phone kept, as saving anything there does.
    await awayAndBack(page);

    const list = await holdScreenOnce(page, "/people");
    await page.goBack();
    await expect(page).toHaveURL(/\/people$/);
    await expect.poll(() => list.asked()).toBe(true);
    await expect(outline(page)).toBeVisible();
    await page.clock.runFor(2_500);
    await list.release();
    await expect(row(page).nth(LAST)).toBeInViewport();
    await expect.poll(() => place(page)).toBe(y);
    // It stays there, and is then let go of.
    await page.clock.runFor(1_500);
    expect(await place(page)).toBe(y);
    await page.evaluate(() => window.scrollTo(0, 5));
    await page.clock.runFor(500);
    expect(await place(page)).toBe(5);
  });

  // The app put away and opened again, then Back at once: the person's own answer comes after it, and
  // is drawn once more, address and all, while the list is still on its way.
  test("back while the screen left is still being read again", async ({ page, isMobile }) => {
    const y = await deepInPeople(page, isMobile);
    const href = (await row(page).nth(LAST).getAttribute("href")) ?? "";
    await row(page).nth(LAST).click();
    await expect(page.locator('[data-slot="editable-record"]').first()).toBeVisible();
    const person = await holdScreenOnce(page, href);
    await page.clock.fastForward(31_000);
    await hideAndShow(page);
    await expect.poll(() => person.asked()).toBe(true);

    const list = await holdScreenOnce(page, "/people");
    await page.goBack();
    await person.release();
    await expect.poll(() => list.asked()).toBe(true);
    await expect(outline(page)).toBeVisible();
    await expect(page).toHaveURL(/\/people$/);
    await page.clock.runFor(2_500);
    await list.release();
    await expect(row(page).nth(LAST)).toBeInViewport();
    await expect.poll(() => place(page)).toBe(y);
  });

  test("back while the screen tapped is still on its way", async ({ page, isMobile }) => {
    const y = await deepInPeople(page, isMobile);
    const href = (await row(page).nth(LAST).getAttribute("href")) ?? "";
    const person = await holdScreenOnce(page, href);
    await row(page).nth(LAST).click();
    await expect.poll(() => person.asked()).toBe(true);
    await expect(outline(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/people$/);
    await expect(row(page).nth(LAST)).toBeInViewport();
    await expect.poll(() => place(page)).toBe(y);
    await person.release();
    await page.clock.runFor(1_500);
    expect(await place(page)).toBe(y);
  });

  test("a tab whose list comes in late", async ({ page, isMobile }) => {
    test.skip(!isMobile, "a tab keeps its place in the installed app");
    const y = await deepInPeople(page, isMobile);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.waitForLoadState("networkidle");
    await awayAndBack(page);
    const list = await holdScreenOnce(page, "/people");
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    await page.getByRole("dialog").locator('a[href="/people"]').click();
    await expect(page).toHaveURL(/\/people$/);
    await expect.poll(() => list.asked()).toBe(true);
    await expect(outline(page)).toBeVisible();
    await page.clock.runFor(2_500);
    await list.release();
    await expect(row(page).nth(LAST)).toBeInViewport();
    await expect.poll(() => place(page)).toBe(y);
  });

  test("whoever scrolls first keeps the screen: the place is not put back under them", async ({
    page,
    isMobile,
  }) => {
    await deepInPeople(page, isMobile);
    await row(page).nth(LAST).click();
    await expect(page.locator('[data-slot="editable-record"]').first()).toBeVisible();
    await awayAndBack(page);
    const list = await holdScreenOnce(page, "/people");
    await page.goBack();
    await expect.poll(() => list.asked()).toBe(true);
    await expect(outline(page)).toBeVisible();
    // A finger on the loading screen: from then on the scroll is theirs.
    await page.evaluate(() => window.dispatchEvent(new Event("touchstart")));
    await page.evaluate(() => window.scrollTo(0, 0));
    await list.release();
    await expect(row(page).nth(0)).toBeVisible();
    await page.clock.runFor(1_500);
    expect(await place(page)).toBe(0);
  });
});

/**
 * The tabs of one screen are views, not drill-downs (§14.2 d, j): switching them swaps only the
 * view under the header and tab bar. The header and tabs are the same elements before and after
 * (never rebuilt), and no skeleton is drawn in their band (the view's own `loading.tsx` below
 * them is the design, §14.1). `routeKey` gives both tab routes one key; `/people/[id]` draws its
 * header and tabs in a layout like `/leave`.
 */
async function watchTabSwitch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __band: number[] };
    w.__band = [];
    const header = document.querySelector('[data-slot="page-header"]') as { __kept?: boolean };
    const tabs = document.querySelector('[data-slot="leave-tabs"], [data-slot="person-tabs"]');
    header.__kept = true;
    (tabs as { __kept?: boolean }).__kept = true;
    const band = tabs!.getBoundingClientRect().bottom;
    new MutationObserver(() => {
      const inBand = [...document.querySelectorAll('#main [data-slot="skeleton"]')].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.height > 0 && box.top < band;
      }).length;
      if (inBand) w.__band.push(inBand);
    }).observe(document.getElementById("main")!, { childList: true, subtree: true });
  });
}

async function expectHeaderAndTabsKept(page: Page) {
  const after = await page.evaluate(() => ({
    header:
      (document.querySelector('[data-slot="page-header"]') as { __kept?: boolean } | null)
        ?.__kept ?? false,
    tabs:
      (
        document.querySelector('[data-slot="leave-tabs"], [data-slot="person-tabs"]') as {
          __kept?: boolean;
        } | null
      )?.__kept ?? false,
    skeletonsInBand: (window as unknown as { __band: number[] }).__band,
  }));
  expect(after).toEqual({ header: true, tabs: true, skeletonsInBand: [] });
}

test.describe("switching a screen's tabs keeps its header and tabs", () => {
  test.describe("the member's own /leave", () => {
    test.use({ storageState: storageStateFor("staff") });

    test("requests → attendance → requests", async ({ page }) => {
      await page.goto("/leave");
      await hydrated(page);
      const tabs = page.locator('[data-slot="leave-tabs"]');
      await expect(tabs).toBeVisible();
      await watchTabSwitch(page);
      await tabs.getByRole("link", { name: "Attendance" }).click();
      await expect(page).toHaveURL(/\/leave\/attendance$/);
      await expect(page.locator('[data-slot="leave-pager"]')).toBeVisible();
      await tabs.getByRole("link", { name: "Leave requests" }).click();
      await expect(page).toHaveURL(/\/leave$/);
      await page.waitForLoadState("networkidle");
      await expectHeaderAndTabsKept(page);
    });
  });

  test.describe("a person's history, for the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("the day's tab → month → leave", async ({ page }) => {
      await openPersonFromToday(page);
      const tabs = page.locator('[data-slot="person-tabs"]');
      await expect(pageHeader(page).getByRole("heading")).not.toHaveText("");
      await watchTabSwitch(page);
      await tabs.getByRole("link", { name: "Month" }).click();
      await expect(page).toHaveURL(/\/month$/);
      await expect(page.locator('[data-slot="leave-pager"]')).toBeVisible();
      await tabs.getByRole("link", { name: "Leave" }).click();
      await expect(page).toHaveURL(/\/people\/[^/]+\/leave$/);
      await page.waitForLoadState("networkidle");
      await expectHeaderAndTabsKept(page);
    });

    test("a drill-down to a person never shows the People list's skeleton", async ({ page }) => {
      await page.goto("/today/people");
      await hydrated(page);
      await page.evaluate(() => {
        const w = window as unknown as { __titles: string[] };
        w.__titles = [];
        new MutationObserver(() => {
          const title = document.querySelector("#main h1")?.textContent?.trim();
          if (title) w.__titles.push(title);
        }).observe(document.getElementById("main")!, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      });
      await page.locator('[data-slot="board-row"]').first().click();
      await expect(page).toHaveURL(/\/people\/[^/]+\/(attendance|leave)$/);
      await expect(page.locator('[data-slot="person-tabs"]')).toBeVisible();
      await page.waitForLoadState("networkidle");
      const titles = await page.evaluate(
        () => (window as unknown as { __titles: string[] }).__titles,
      );
      expect(titles).not.toContain("People");
    });
  });
});
