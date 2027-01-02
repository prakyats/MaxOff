import type { CDPSession, Locator, Page } from "@playwright/test";

import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * The second tap of a double tap does nothing on the page that the first one brought (v5.1.4; the owner, 2 Jan
 * 2027: "Yes, fix Back next"). "‹ Back" tapped twice met the red M, which stands where Back stood, and opened Today.
 *
 * The taps are real ones with times of their own (`Input.dispatch…`'s `timestamp`): the second is sent once the next
 * page stands, however slow the machine, and the app reads the time between them from the taps themselves.
 */
test.use({ storageState: storageStateFor("owner") });

type Finger = "mouse" | "touch";
type Spot = { x: number; y: number };
type Seen = { __reached?: string[] };

async function ready(page: Page, path: string): Promise<CDPSession> {
  await withoutLiveUpdates(page);
  await page.addInitScript(() => {
    const seen = ((window as unknown as Seen).__reached = [] as string[]);
    // What the page itself hears: a tap that was held back never comes this far.
    document.addEventListener("click", ({ target }) => seen.push((target as Element).tagName));
  });
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
  await settled(page);
  return page.context().newCDPSession(page);
}

/** The page itself stands, not its outline, and nothing of the page before it lies over it. */
async function settled(page: Page) {
  await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator("html[data-page-fades], html[data-old-page]")).toHaveCount(0);
}

async function spotOf(target: Locator): Promise<Spot> {
  await expect(target).toBeVisible();
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  return { x: box.x + Math.min(box.width / 2, 40), y: box.y + box.height / 2 };
}

/** One tap, made at `at` (seconds since 1970). */
async function tapAt(session: CDPSession, finger: Finger, { x, y }: Spot, at: number) {
  if (finger === "touch") {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
      timestamp: at,
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
      timestamp: at,
    });
    return;
  }
  for (const type of ["mousePressed", "mouseReleased"] as const) {
    await session.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      clickCount: 1,
      timestamp: at,
    });
  }
}

const reached = (page: Page) => page.evaluate(() => (window as unknown as Seen).__reached!.length);
const clean = (page: Page) =>
  page.evaluate(() => void ((window as unknown as Seen).__reached!.length = 0));

/** Two taps on one spot, `gap` ms apart by their own times; `between` has to be true before the second. */
async function twice(
  page: Page,
  session: CDPSession,
  finger: Finger,
  spot: Spot,
  gap: number,
  between: () => Promise<void>,
): Promise<number> {
  await clean(page);
  const first = systemClock().getTime() / 1000;
  await tapAt(session, finger, spot, first);
  await between();
  await tapAt(session, finger, spot, first + gap / 1000);
  // A move of the second tap's own would be under way by now.
  await page.waitForTimeout(150);
  return reached(page);
}

const fingersOf = (isMobile: boolean): Finger[] => (isMobile ? ["touch", "mouse"] : ["mouse"]);
const back = (page: Page) => page.locator('#main [data-slot="page-back"]:visible').first();

async function push(page: Page, path: string) {
  await page.evaluate(
    (to) =>
      (window as unknown as { next: { router: { push(at: string): void } } }).next.router.push(to),
    path,
  );
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(back(page)).toBeVisible();
  await settled(page);
}

test.describe("Back, tapped twice", () => {
  for (const [name, parent, child] of [
    ["a setting", "/settings", async () => "/settings/job-titles"],
    ["a person", "/people", async () => `/people/${await memberIdOf(USERS.staff.email)}`],
    ["a report", "/reports", async () => "/reports/people"],
  ] as const) {
    test(`from ${name}: one page back up to a quarter of a second, two taps after it`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(90_000);
      const session = await ready(page, parent);
      const path = await child();
      for (const finger of fingersOf(isMobile)) {
        for (const gap of [50, 100, 150, 200, 240, 300, 400]) {
          await page.goto(parent);
          await hydrated(page);
          await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
          await settled(page);
          await push(page, path);
          const count = await twice(
            page,
            session,
            finger,
            await spotOf(back(page)),
            gap,
            async () => {
              await expect(page).toHaveURL(new RegExp(`${parent}$`));
              await expect(page.locator(`#main [data-slot="page-back"]:visible`)).toHaveCount(0);
            },
          );
          expect(count, `${finger}, ${gap} ms: taps that reached a page`).toBe(gap < 250 ? 1 : 2);
          if (gap < 250) await expect(page).toHaveURL(new RegExp(`${parent}$`));
        }
      }
    });
  }

  test("on a page opened by its address, where Back puts the parent in its place", async ({
    page,
    isMobile,
  }) => {
    const session = await ready(page, "/settings/job-titles");
    const spot = await spotOf(back(page));
    const count = await twice(page, session, isMobile ? "touch" : "mouse", spot, 120, async () => {
      await expect(page).toHaveURL(/\/settings$/);
      await expect(page.locator('#main [data-slot="page-back"]:visible')).toHaveCount(0);
    });
    expect(count).toBe(1);
    await expect(page).toHaveURL(/\/settings$/);
  });
});

test("Back tapped twice, and a Back of the person's own, after a window was open", async ({
  page,
  isMobile,
}) => {
  const finger = isMobile ? "touch" : "mouse";
  const session = await ready(page, "/settings");
  await push(page, "/settings/job-titles");
  // From the first window on, every step back is heard (`overlay-history.ts`).
  await page.getByRole("button", { name: /add/i }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await settled(page);
  const gone = async () => {
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.locator('#main [data-slot="page-back"]:visible')).toHaveCount(0);
  };
  expect(await twice(page, session, finger, await spotOf(back(page)), 120, gone), "Back").toBe(1);
  await expect(page).toHaveURL(/\/settings$/);
  await push(page, "/settings/job-titles");
  const quiet = { x: page.viewportSize()!.width - 20, y: page.viewportSize()!.height / 2 };
  const own = async () => {
    await page.evaluate(() => window.history.back());
    await gone();
  };
  expect(await twice(page, session, finger, quiet, 200, own), "their own").toBe(2);
});

test("a row tapped twice: the second tap does nothing on the page that came", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(60_000);
  for (const finger of fingersOf(isMobile)) {
    for (const [gap, taps] of [
      [60, 1],
      [240, 1],
      [320, 2],
    ] as const) {
      const session = await ready(page, "/settings");
      const row = page.locator('#main a[href="/settings/job-titles"]');
      const count = await twice(page, session, finger, await spotOf(row), gap, async () => {
        await expect(page).toHaveURL(/job-titles$/);
        await expect(back(page)).toBeVisible();
      });
      expect(count, `${finger}, ${gap} ms`).toBe(taps);
      await session.detach();
    }
  }
});

test("a task: its row tapped twice opens it and no more, and Back twice is the list again", async ({
  page,
  isMobile,
}, info) => {
  const title = `Back once ${info.project.name}`;
  await removeTasksTitled(title);
  const staffId = await memberIdOf(USERS.staff.email);
  await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: [],
  });
  const finger = isMobile ? "touch" : "mouse";
  // Every task, so the row is there whatever other tests have left.
  const session = await ready(page, `/tasks/all?q=${encodeURIComponent(title)}`);
  const row = page.locator("#main").getByRole("link", { name: title }).first();
  expect(
    await twice(page, session, finger, await spotOf(row), 200, async () => {
      await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
      await expect(back(page)).toBeVisible();
    }),
    "the row",
  ).toBe(1);
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  await settled(page);
  expect(
    await twice(page, session, finger, await spotOf(back(page)), 200, async () => {
      await expect(page).not.toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
      await expect(row).toBeVisible();
    }),
    "Back",
  ).toBe(1);
  await expect(page).toHaveURL(/\/tasks/);
  await removeTasksTitled(title);
});

test.describe("what counts twice, as before", () => {
  test("‹ of End of day, whose days have addresses of their own", async ({ page, isMobile }) => {
    const today = todayIST();
    const day = (ago: number) => `/reports/end-of-day/${addISTDays(today, -ago)}`;
    const session = await ready(page, day(1));
    const arrow = page.getByRole("link", { name: "Previous day" });
    for (const [at, finger] of fingersOf(isMobile).entries()) {
      const from = 1 + at * 2;
      const count = await twice(page, session, finger, await spotOf(arrow), 150, async () => {
        await expect(page).toHaveURL(new RegExp(`${day(from + 1)}$`));
        await expect(arrow).toHaveAttribute("href", day(from + 2));
        await settled(page);
      });
      expect(count, finger).toBe(2);
      await expect(page).toHaveURL(new RegExp(`${day(from + 2)}$`));
      await settled(page);
    }
  });

  test("› of Calendar and ‹ of Reports", async ({ page, isMobile }) => {
    const finger = isMobile ? "touch" : "mouse";
    const session = await ready(page, "/calendar");
    const next = page
      .getByRole("button", { name: /^Next (day|week|month)$/ })
      .locator("visible=true")
      .first();
    const before = page.url();
    let middle = "";
    expect(
      await twice(page, session, finger, await spotOf(next), 150, async () => {
        await expect(page).not.toHaveURL(before);
        middle = page.url();
      }),
    ).toBe(2);
    await expect(page).not.toHaveURL(middle);

    await session.detach();
    const reports = await ready(page, "/reports/people");
    const previous = page.getByRole("link", { name: "Previous month" });
    const was = await previous.getAttribute("href");
    let then: string | null = null;
    expect(
      await twice(page, reports, finger, await spotOf(previous), 150, async () => {
        await expect(previous).not.toHaveAttribute("href", was!);
        then = await previous.getAttribute("href");
      }),
    ).toBe(2);
    await expect(previous).not.toHaveAttribute("href", then!);
  });

  test("one button on one page, and a person's tabs", async ({ page, isMobile }) => {
    const finger = isMobile ? "touch" : "mouse";
    const session = await ready(page, "/me/guide");
    const topic = page.locator('[data-slot="guide-topic-toggle"]').first();
    expect(
      await twice(page, session, finger, await spotOf(topic), 150, async () => {
        await expect(topic).toHaveAttribute("aria-expanded", "true");
      }),
    ).toBe(2);
    await expect(topic).toHaveAttribute("aria-expanded", "false");

    await session.detach();
    const person = await ready(page, `/people/${await memberIdOf(USERS.staff.email)}`);
    const tab = page.locator('[data-slot="person-tabs"]').getByRole("link", { name: "Leave" });
    expect(
      await twice(page, person, finger, await spotOf(tab), 150, async () => {
        await expect(page).toHaveURL(/\/leave$/);
      }),
    ).toBe(2);
  });

  test("the bar and the side menu: one entry after the other, and the same one again", async ({
    page,
    isMobile,
  }) => {
    const finger = isMobile ? "touch" : "mouse";
    const session = await ready(page, "/today");
    const bar = page.locator('[data-slot="sidebar"]:visible, [data-slot="bottom-nav"]:visible');
    const entry = (path: string) => bar.locator(`a[href="${path}"]`).first();
    const tasks = await spotOf(entry("/tasks"));
    const calendar = await spotOf(entry("/calendar"));
    expect(
      await twice(page, session, finger, tasks, 150, async () => {
        await expect(page).toHaveURL(/\/tasks$/);
      }),
      "the same entry",
    ).toBe(2);
    await settled(page);
    await clean(page);
    const first = systemClock().getTime() / 1000;
    await tapAt(session, finger, calendar, first);
    await expect(page).toHaveURL(/\/calendar$/);
    await tapAt(session, finger, tasks, first + 0.1);
    await expect(page).toHaveURL(/\/tasks$/);
    expect(await reached(page), "another entry").toBe(2);
  });

  test("another spot of the page that came, a key in between, and a Back of the person's own", async ({
    page,
    isMobile,
  }) => {
    const finger = isMobile ? "touch" : "mouse";
    const session = await ready(page, "/settings");
    const row = page.locator('#main a[href="/settings/job-titles"]');
    const arrives = async () => {
      await expect(page).toHaveURL(/job-titles$/);
      await expect(back(page)).toBeVisible();
    };
    const spot = await spotOf(row);

    await clean(page);
    const first = systemClock().getTime() / 1000;
    await tapAt(session, finger, spot, first);
    await arrives();
    await tapAt(session, finger, { x: spot.x + 30, y: spot.y }, first + 0.1);
    expect(await reached(page), "another spot").toBe(2);

    await page.goto("/settings");
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
    await settled(page);
    expect(
      await twice(page, session, finger, await spotOf(row), 100, async () => {
        await arrives();
        await page.keyboard.press("Shift");
      }),
      "a key in between",
    ).toBe(2);

    await page.goto("/settings");
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
    await settled(page);
    await push(page, "/settings/job-titles");
    const quiet = { x: page.viewportSize()!.width - 20, y: page.viewportSize()!.height / 2 };
    expect(
      await twice(page, session, finger, quiet, 200, async () => {
        await page.evaluate(() => window.history.back());
        await expect(page).toHaveURL(/\/settings$/);
        await expect(back(page)).toHaveCount(0);
      }),
      "the person's own Back",
    ).toBe(2);
  });
});
