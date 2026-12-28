import type { Page, TestInfo } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  removeClientFixture,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * A view chosen by hand (another day, a filter, a task's tab) writes its own address; a read of the screen while it
 * stood left the page's plain address empty in Next's memory for 30 s (28 Dec 2026): a tap on Calendar did
 * nothing, and from another page the grey outline stood for good, with no request. One line in the patch of Next
 * cures it (`patches/next@16.3.5.patch`, "an empty page is never handed out again"; ADR-0018): no read is added.
 * Everybody's news re-reads the Owner's pages, so the reads are counted for the one chosen address only,
 * and with one worker (`--workers=1`, as on CI).
 */
test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

const owner = [USERS.owner.email, USERS.owner.password] as const;
/** The project in brackets: "mobile" is the beginning of "mobile-lg", and tasks are removed by how they begin. */
const named = (info: TestInfo, what: string) => `Plain ${what} [${info.project.name}]`;
const link = (page: Page, href: string) =>
  page.locator(`a[href="${href}"]`).filter({ visible: true }).first();
const outline = (page: Page) => page.locator('[data-slot="skeleton"]').filter({ visible: true });
/** The router's own way to an address, as a link takes it. */
const follow = (page: Page, href: string) =>
  page.evaluate(
    (to) =>
      (
        window as unknown as { next: { router: { push: (href: string) => void } } }
      ).next.router.push(to),
    href,
  );

/** A link pressed: an anchor of the test's own, which the router follows as it does `Link`'s. */
const pressed = (page: Page, href: string) =>
  page.evaluate((to) => {
    type Next = { next: { router: { push: (href: string) => void } } };
    const anchor = document.createElement("a");
    anchor.href = to;
    anchor.addEventListener("click", (event) => {
      event.preventDefault();
      (window as unknown as Next).next.router.push(to);
    });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  }, href);

/** What Realtime has sent each page so far. */
const heard = new WeakMap<Page, { rows: number }>();

/** The reads of a screen the page sends, prefetches aside, by address. Called before the page is opened. */
function screenReads(page: Page): string[] {
  const sent: string[] = [];
  const news = { rows: 0 };
  heard.set(page, news);
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (String(payload).includes("postgres_changes") && String(payload).includes('"INSERT"'))
        news.rows += 1;
    }),
  );
  page.on("request", (request) => {
    const headers = request.headers();
    if (headers["rsc"] !== "1" || headers["next-router-prefetch"]) return;
    const url = new URL(request.url());
    url.searchParams.delete("_rsc");
    sent.push(url.pathname + url.search);
  });
  return sent;
}

const NEWS = "Plain address: news";
/** Somebody's news for the Owner: every page of theirs reads itself again. */
async function liveUpdate(): Promise<void> {
  const [row] = await serviceSelect<{ id: string; org_id: string }>(
    `members?email=eq.${encodeURIComponent(USERS.owner.email)}&select=id,org_id`,
  );
  await serviceInsert("notifications", {
    org_id: row!.org_id,
    recipient_id: row!.id,
    kind: "leave_decided",
    title: NEWS,
    link: null,
  });
}
test.afterEach(() => serviceDelete(`notifications?title=eq.${encodeURIComponent(NEWS)}`));

/**
 * News reaches the page from now on, and what the first brought is read. (Realtime says "joined" a moment before it
 * sends anything: a row written then never came.)
 */
async function listens(page: Page, reads: string[]): Promise<void> {
  await expect(page.locator('html[data-live="on"]')).toHaveCount(1);
  const news = heard.get(page)!;
  const before = news.rows;
  const sent = reads.length;
  await expect(async () => {
    await liveUpdate();
    await expect.poll(() => news.rows, { timeout: 1_500 }).toBeGreaterThan(before);
  }).toPass();
  // What it brought is asked for a moment later: a count that hasn't moved yet is not quiet.
  await expect.poll(() => reads.length).toBeGreaterThan(sent);
  let quiet = -1;
  await expect
    .poll(
      () => {
        const same = quiet === reads.length;
        quiet = reads.length;
        return same;
      },
      { intervals: [1_200] },
    )
    .toBe(true);
}
/** Back in MaxOff after more than half a minute. */
async function comeBack(page: Page): Promise<void> {
  await page.clock.fastForward(31_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}
/** A finger pulls the page down. */
async function pull(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-pull-ready", "");
  await page.evaluate(() => window.scrollTo(0, 0));
  const cdp = await page.context().newCDPSession(page);
  const at = (y: number) => [{ x: 180, y }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(220) });
  for (let step = 1; step <= 8; step += 1)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(220 + 27 * step),
    });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
const READS: Record<"a live update" | "a return", (page: Page) => Promise<void>> = {
  "a live update": liveUpdate,
  "a return": comeBack,
};

/** Read by `how`: one read, and no other behind it. */
async function readOnce(page: Page, reads: string[], how: (page: Page) => Promise<void>) {
  const here = await page.evaluate(() => location.pathname + location.search);
  const count = () => reads.filter((path) => path === here).length;
  const before = count();
  await how(page);
  await expect.poll(count, { message: "read" }).toBe(before + 1);
  await page.waitForTimeout(1_500);
  expect(count(), "once").toBe(before + 1);
  await expect(outline(page)).toHaveCount(0);
}

async function openedFrom(page: Page, href: string, reads: string[]): Promise<void> {
  await page.clock.install();
  await page.goto("/tasks");
  await hydrated(page);
  await listens(page, reads);
  await link(page, href).click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(outline(page)).toHaveCount(0);
}

/** From another page, by its plain link: there, without the outline that stood for good. */
async function plainAgain(page: Page, href: string): Promise<void> {
  await link(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(outline(page)).toHaveCount(0);
  await link(page, href).click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(outline(page)).toHaveCount(0);
}

/**
 * The reads of a screen, held until let go, or slower as on a phone's signal. One route for the whole test, set before
 * the page is opened (must-know: CI's Chrome 153).
 */
async function readsHeld(page: Page) {
  let path: string | null = null;
  let held: Promise<unknown> = Promise.resolve();
  let slower = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.headers()["rsc"] === "1" && !request.headers()["next-router-prefetch"]) {
      if (slower) await new Promise((resolve) => setTimeout(resolve, slower));
      if (path !== null && new URL(request.url()).pathname === path) await held;
    }
    await route.fallback();
  });
  return {
    slow: (ms: number) => (slower = ms),
    /** Those that go out from now on wait for what this returns. */
    hold: (of: string) => {
      path = of;
      let letGo: () => void = () => undefined;
      held = new Promise<void>((resolve) => (letGo = resolve));
      return () => letGo();
    },
    pass: () => (path = null),
  };
}

/** The answers for one address in two parts: the page's shape at once, the rest when let go. */
async function inTwoParts(page: Page) {
  await page.addInitScript(() => {
    const parts = { of: "", began: false, rest: () => {} };
    Object.assign(window, { parts });
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      url.searchParams.delete("_rsc");
      const answer = await real(input, init);
      if (headers.get("rsc") !== "1" || headers.has("next-router-prefetch") || !parts.of)
        return answer;
      if (url.pathname + url.search !== parts.of) return answer;
      parts.of = "";
      const bytes = new Uint8Array(await answer.arrayBuffer());
      // Row 0 is the shape; what it points at stands in the rows behind it.
      let end = 0;
      for (let at = 0; at < bytes.length && !end; at = bytes.indexOf(10, at) + 1 || bytes.length)
        if (bytes[at] === 48 && bytes[at + 1] === 58) end = bytes.indexOf(10, at) + 1;
      const held = new Promise<void>((resolve) => (parts.rest = resolve));
      const body = new ReadableStream({
        async start(stream) {
          stream.enqueue(bytes.slice(0, end));
          parts.began = end > 0 && end < bytes.length;
          await held;
          stream.enqueue(bytes.slice(end));
          stream.close();
        },
      });
      const split = new Response(body, { status: answer.status, headers: answer.headers });
      Object.defineProperty(split, "url", { value: answer.url });
      return split;
    };
  });
  type Parts = { parts: { of: string; began: boolean; rest: () => void } };
  return {
    hold: (href: string) =>
      page.evaluate((of) => {
        (window as unknown as Parts).parts.of = of;
      }, href),
    began: () => page.waitForFunction(() => (window as unknown as Parts).parts.began),
    rest: () => page.evaluate(() => (window as unknown as Parts).parts.rest()),
  };
}

async function ownTask(title: string, due = addISTDays(todayIST(), 1)): Promise<string> {
  await removeTasksTitled(title);
  const me = await memberIdOf(USERS.owner.email);
  const id = await rpcAs<string>(...owner, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(due, "23:30"),
    assignee_ids: [me],
    primary_owner_id: me,
    approving_admin_id: null,
    stages: [],
  });
  await rpcAs(...owner, "task_acknowledge", { task_id: id });
  return id;
}

/** The open task's description changed: a save of the person's own, which empties what Next kept. */
async function saved(page: Page, words: string): Promise<void> {
  await page.getByRole("button", { name: "Task actions" }).click();
  await page.getByRole("menuitem", { name: "Edit task" }).click();
  const form = page.locator('[data-slot="task-form-dialog"]');
  await form.getByLabel("Description").fill(words);
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form).toBeHidden();
  await expect(
    page.getByText(words, { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
}

test.describe("Calendar on another day", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, "a phone's month and day");
  const today = todayIST();
  const other = `${today.slice(0, 8)}${String(Number(today.slice(8)) > 14 ? Number(today.slice(8)) - 6 : Number(today.slice(8)) + 6).padStart(2, "0")}`;
  const detail = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();
  async function chosen(page: Page, reads: string[]) {
    await openedFrom(page, "/calendar", reads);
    await page.locator(`[data-slot="calendar-day"][data-date="${other}"]:visible`).click();
    await expect(page).toHaveURL(new RegExp(`/calendar\\?date=${other}$`));
  }

  for (const how of ["a live update", "a return"] as const) {
    test(`${how}, then Calendar in the bar: today, at the first tap`, async ({ page }) => {
      const reads = screenReads(page);
      await chosen(page, reads);
      await readOnce(page, reads, READS[how]);
      await expect(detail(page)).toHaveAttribute("data-date", other);
      await link(page, "/calendar").click();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(detail(page)).toHaveAttribute("data-date", today);
      await plainAgain(page, "/calendar");
      await expect(detail(page)).toHaveAttribute("data-date", today);
    });

    test(`${how}, then by way of Tasks: no outline that stays`, async ({ page }) => {
      const reads = screenReads(page);
      await chosen(page, reads);
      await readOnce(page, reads, READS[how]);
      await plainAgain(page, "/calendar");
      await expect(detail(page)).toHaveAttribute("data-date", today);
    });
  }

  test("nothing chosen: read once, as ever", async ({ page }) => {
    const reads = screenReads(page);
    await openedFrom(page, "/calendar", reads);
    const count = () => reads.filter((path) => path === "/calendar").length;
    const before = count();
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    await page.waitForTimeout(2_500);
    expect(count()).toBe(before + 1);
  });

  test("Back to the chosen day, and a live update there: right as well", async ({ page }) => {
    const reads = screenReads(page);
    await chosen(page, reads);
    await link(page, "/tasks").click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`date=${other}$`));
    await expect(detail(page)).toHaveAttribute("data-date", other);
    await readOnce(page, reads, liveUpdate);
    await plainAgain(page, "/calendar");
  });

  for (const how of ["a save there", "a live update there"] as const) {
    test(`a task opened, ${how}, Back: Calendar's own link is right, from the day and from Tasks`, async ({
      page,
    }, info) => {
      const title = `${named(info, "back")} ${how}`;
      const id = await ownTask(title);
      const reads = screenReads(page);
      const signal = await readsHeld(page);
      await chosen(page, reads);
      signal.slow(400);
      for (const from of ["the day", "Tasks"]) {
        await follow(page, `/tasks/${id}`);
        await expect(page).toHaveURL(new RegExp(`/tasks/${id}$`));
        await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
        if (how === "a save there") await saved(page, `${from} ${info.project.name}`);
        else {
          const count = () => reads.filter((path) => path === `/tasks/${id}`).length;
          const before = count();
          await liveUpdate();
          await expect.poll(count).toBeGreaterThan(before);
          await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
          await page.waitForTimeout(600);
        }
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`date=${other}$`));
        await expect(detail(page)).toHaveAttribute("data-date", other);
        await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
        await page.waitForTimeout(2_500);
        if (from === "Tasks") {
          await plainAgain(page, "/calendar");
          await expect(detail(page)).toHaveAttribute("data-date", today);
        } else {
          await link(page, "/calendar").click();
          await expect(page).toHaveURL(/\/calendar$/);
          await expect(detail(page)).toHaveAttribute("data-date", today);
          await page.locator(`[data-slot="calendar-day"][data-date="${other}"]:visible`).click();
          await expect(page).toHaveURL(new RegExp(`date=${other}$`));
        }
      }
      await removeTasksTitled(title);
    });
  }

  for (const second of ["another day", "today again"] as const) {
    test(`${second} tapped while the read is on its way: Calendar's own link is right`, async ({
      page,
    }) => {
      const reads = screenReads(page);
      const calendar = await readsHeld(page);
      await chosen(page, reads);
      const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
      const before = count();
      const letGo = calendar.hold("/calendar");
      await liveUpdate();
      await expect.poll(count).toBe(before + 1);
      const next = second === "today again" ? today : addISTDays(other, 1);
      await page.locator(`[data-slot="calendar-day"][data-date="${next}"]:visible`).click();
      await expect(detail(page)).toHaveAttribute("data-date", next);
      calendar.pass();
      letGo();
      await page.waitForTimeout(2_500);
      expect(count() - before, "the one read").toBe(1);
      await expect(detail(page)).toHaveAttribute("data-date", next);
      await plainAgain(page, "/calendar");
      await expect(detail(page)).toHaveAttribute("data-date", today);
    });
  }

  // A tap during the read waits for the answer's beginning, so nothing is kept from between the two: what Next
  // keeps and MaxOff's own record of it (`history-freshness.ts`) agree.
  test("a task tapped during the read, Tasks, half a minute, Back: the task read once, as it is now", async ({
    page,
  }, info) => {
    const title = named(info, "kept");
    const id = await ownTask(title);
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await chosen(page, reads);
    const read = () => reads.filter((path) => path === `/calendar?date=${other}`).length;
    const before = read();
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(read).toBe(before + 1);
    await follow(page, `/tasks/${id}`);
    await page.waitForTimeout(500);
    calendar.pass();
    letGo();
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    // (The first link to Tasks on a task is its way back.)
    await follow(page, "/tasks");
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(outline(page)).toHaveCount(0);
    await rpcAs(...owner, "task_cancel", { task_id: id, reason: "Not needed" });
    await page.waitForTimeout(1_500);
    await page.clock.fastForward(31_000);
    const count = () => reads.filter((path) => path === `/tasks/${id}`).length;
    const visits = count();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/tasks/${id}$`));
    await expect(page.getByText("Cancelled").filter({ visible: true }).first()).toBeVisible();
    await page.waitForTimeout(2_000);
    expect(count() - visits, "once").toBe(1);
    await removeTasksTitled(title);
  });

  test("two updates whose reads overlap: two reads", async ({ page }) => {
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await chosen(page, reads);
    const count = () => reads.filter((path) => path === `/calendar?date=${other}`).length;
    const before = count();
    const first = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    const second = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(count).toBe(before + 2);
    calendar.pass();
    // Answered one after the other, as they were asked.
    first();
    await page.waitForTimeout(700);
    second();
    await page.waitForTimeout(2_000);
    expect(count()).toBe(before + 2);
    await plainAgain(page, "/calendar");
  });

  // The answer begins with the page's shape, and the page itself follows (0.9 s later on staging): Next knows from the
  // first part on that the page is another one, and draws it when the rest is in.
  for (const after of [30, 400]) {
    test(`Calendar in the bar ${after} ms after the answer began: there, with what is new`, async ({
      page,
    }, info) => {
      const title = `${named(info, "began")} ${after}`;
      await removeTasksTitled(title);
      const reads = screenReads(page);
      const answer = await inTwoParts(page);
      await chosen(page, reads);
      await ownTask(title, today);
      await answer.hold(`/calendar?date=${other}`);
      await liveUpdate();
      await answer.began();
      await page.waitForTimeout(after);
      await link(page, "/calendar").click();
      await page.waitForTimeout(700);
      await answer.rest();
      await expect(page).toHaveURL(/\/calendar$/);
      // (The day shown can still be the one tapped: Calendar's own, IDEAS 28 Dec 2026.)
      await page.locator(`[data-slot="calendar-day"][data-date="${today}"]:visible`).click();
      await expect(detail(page)).toHaveAttribute("data-date", today);
      await expect(detail(page).getByText(title).first()).toBeVisible();
      await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
      await expect(outline(page)).toHaveCount(0);
      // And MaxOff goes on reading what comes in.
      const count = () => reads.filter((path) => path === "/calendar").length;
      const before = count();
      await liveUpdate();
      await expect.poll(count).toBe(before + 1);
      await removeTasksTitled(title);
    });
  }

  test("two quick taps on Calendar after a live update: one screen, today's", async ({ page }) => {
    const reads = screenReads(page);
    await chosen(page, reads);
    await readOnce(page, reads, liveUpdate);
    await link(page, "/tasks").click();
    await expect(page).toHaveURL(/\/tasks$/);
    await link(page, "/calendar").click();
    await link(page, "/calendar").click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(outline(page)).toHaveCount(0);
    await expect(detail(page)).toHaveAttribute("data-date", today);
  });
});

/** The arrow keys choose the next day by hand too; Today links to this address. */
test("a laptop's Day view, the next day by the arrow, a live update: the link to today is right", async ({
  page,
  viewport,
}) => {
  test.skip((viewport?.width ?? 1280) < 768, "a laptop's");
  const today = todayIST();
  const last = addISTDays(today, 1).slice(0, 7) !== today.slice(0, 7);
  const next = addISTDays(today, last ? -1 : 1);
  const plain = `/calendar?view=day&date=${today}`;
  const day = page.locator('[data-slot="calendar-detail"]:visible').first();
  const reads = screenReads(page);
  await page.goto("/tasks");
  await hydrated(page);
  await listens(page, reads);
  await follow(page, plain);
  await expect(day).toHaveAttribute("data-date", today);
  await page.keyboard.press(last ? "ArrowLeft" : "ArrowRight");
  await expect(page).toHaveURL(new RegExp(`view=day&date=${next}$`));
  await readOnce(page, reads, liveUpdate);
  await expect(day).toHaveAttribute("data-date", next);
  await link(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await follow(page, plain);
  await expect(outline(page)).toHaveCount(0);
  await expect(day).toHaveAttribute("data-date", today);
});

/**
 * A view tapped while the page is read again, or after a window closed over an update: the page stays where it is,
 * the view is the one tapped on every frame, and nothing is asked for that view (the reader's findings, 28 Dec 2026).
 */
test.describe("another view during a read, or after a window", () => {
  const today = todayIST();
  const first = Number(today.slice(8)) > 14 ? 5 : 19;
  const day = (step: number) => `${today.slice(0, 8)}${String(first + step).padStart(2, "0")}`;
  const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
  const href = (page: Page, date: string) =>
    `/calendar?${isPhone(page) ? "" : "view=day&"}date=${date}`;
  const shown = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();
  /** The tap itself, without Playwright's own scrolling: a day in the month, or the arrow key to the next. */
  const next = async (page: Page, date: string) => {
    if (!isPhone(page)) return page.keyboard.press("ArrowRight");
    await page
      .locator(`[data-slot="calendar-day"][data-date="${date}"]:visible`)
      .evaluate((box: HTMLElement) => box.click());
  };
  /** Every day shown, and every place the page stood at, frame by frame. */
  async function watched(page: Page) {
    await page.evaluate(() => {
      const seen = { days: [] as string[], tops: [] as number[] };
      Object.assign(window, { seen });
      const look = () => {
        const at = [
          ...document.querySelectorAll<HTMLElement>('[data-slot="calendar-detail"]'),
        ].find((detail) => detail.checkVisibility());
        // The full month has no day under it: its ring.
        const ring = [
          ...document.querySelectorAll<HTMLElement>('[data-slot="calendar-day"][data-selected]'),
        ].find((box) => box.checkVisibility());
        const date = at?.dataset.date ?? ring?.dataset.date ?? "none";
        if (seen.days.at(-1) !== date) seen.days.push(date);
        const top = Math.round(window.scrollY);
        if (seen.tops.at(-1) !== top) seen.tops.push(top);
        requestAnimationFrame(look);
      };
      look();
    });
    type Seen = { seen: { days: string[]; tops: number[] } };
    return () => page.evaluate(() => (window as unknown as Seen).seen);
  }
  async function scrolledDown(page: Page) {
    // Long whatever the day holds, and far enough down that the page's top is out of sight.
    await page.addStyleTag({ content: "main { padding-bottom: 2000px !important }" });
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(700);
  }
  /** Calendar opened from Tasks on one day, the next one chosen by hand. */
  async function opened(page: Page, reads: string[]) {
    await page.goto("/tasks");
    await hydrated(page);
    await listens(page, reads);
    await follow(page, href(page, day(0)));
    await expect(shown(page)).toHaveAttribute("data-date", day(0));
    await next(page, day(1));
    await expect(page).toHaveURL(new RegExp(`date=${day(1)}$`));
  }

  test("scrolled down, another day tapped while an update is read: the page stays, one read", async ({
    page,
  }) => {
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await opened(page, reads);
    await scrolledDown(page);
    const seen = await watched(page);
    const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
    const before = count();
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    await next(page, day(2));
    await expect(shown(page)).toHaveAttribute("data-date", day(2));
    calendar.pass();
    letGo();
    await expect(page).toHaveURL(new RegExp(`date=${day(2)}$`));
    await page.waitForTimeout(2_000);
    expect(await seen()).toEqual({ days: [day(1), day(2)], tops: [700] });
    expect(count() - before).toBe(1);
  });

  for (const slow of [1, 6]) {
    test(`two days tapped while an update is read, processor x${slow}: the last one stays, one read`, async ({
      page,
    }) => {
      const reads = screenReads(page);
      const calendar = await readsHeld(page);
      await opened(page, reads);
      const seen = await watched(page);
      const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
      const before = count();
      const cpu = await page.context().newCDPSession(page);
      await cpu.send("Emulation.setCPUThrottlingRate", { rate: slow });
      const letGo = calendar.hold("/calendar");
      await liveUpdate();
      await expect.poll(count).toBe(before + 1);
      await next(page, day(2));
      calendar.pass();
      letGo();
      await page.waitForTimeout(100);
      await next(page, day(3));
      await page.waitForTimeout(4_000);
      await cpu.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      await expect(page).toHaveURL(new RegExp(`date=${day(3)}$`));
      expect((await seen()).days).toEqual([day(1), day(2), day(3)]);
      expect(count() - before).toBe(1);
    });
  }

  /** A window over the chosen day, an update under it, the window closed: the update's one read. */
  async function windowOverUpdate(page: Page, count: () => number) {
    await page
      .getByRole("button", { name: /^Filters/ })
      .filter({ visible: true })
      .first()
      .click();
    const window_ = page.getByRole("dialog").filter({ visible: true }).first();
    await expect(window_).toBeVisible();
    const before = count();
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await expect(window_).toBeHidden();
    await page.waitForTimeout(300);
    expect(count() - before, "the update's own read").toBe(1);
  }

  test("a window closed over an update, scrolled down, another day tapped: the page stays, nothing asked", async ({
    page,
  }) => {
    const reads = screenReads(page);
    await opened(page, reads);
    const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
    await windowOverUpdate(page, count);
    await scrolledDown(page);
    const seen = await watched(page);
    const before = count();
    await next(page, day(2));
    await expect(page).toHaveURL(new RegExp(`date=${day(2)}$`));
    await page.waitForTimeout(2_000);
    expect(await seen()).toEqual({ days: [day(1), day(2)], tops: [700] });
    expect(count() - before).toBe(0);
  });

  test("a window closed over an update, then no signal: another day opens, nothing asked", async ({
    page,
    context,
  }) => {
    const reads = screenReads(page);
    await opened(page, reads);
    const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
    await windowOverUpdate(page, count);
    const before = count();
    let loads = 0;
    page.on("load", () => (loads += 1));
    await context.setOffline(true);
    await next(page, day(2));
    await page.waitForTimeout(2_500);
    await expect(shown(page)).toHaveAttribute("data-date", day(2));
    await expect(page).toHaveURL(new RegExp(`date=${day(2)}$`));
    expect(count() - before, "nothing asked").toBe(0);
    expect(loads, "never loaded in full").toBe(0);
    await context.setOffline(false);
  });

  test("another day tapped, no update: the link to the first day opens it, Calendar in the bar today", async ({
    page,
  }) => {
    const reads = screenReads(page);
    await opened(page, reads);
    const seen = await watched(page);
    await pressed(page, href(page, day(0)));
    await expect(page).toHaveURL(new RegExp(`date=${day(0)}$`));
    await expect(shown(page)).toHaveAttribute("data-date", day(0));
    expect((await seen()).days).toEqual([day(1), day(0)]);
    if (!isPhone(page)) return;
    await link(page, "/tasks").click();
    await expect(page).toHaveURL(/\/tasks$/);
    await link(page, "/calendar").click();
    await expect(shown(page)).toHaveAttribute("data-date", today);
    await next(page, day(2));
    await expect(page).toHaveURL(new RegExp(`date=${day(2)}$`));
    await link(page, "/calendar").click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(shown(page)).toHaveAttribute("data-date", today);
  });

  test("today tapped again while an update is read: today on every frame", async ({ page }) => {
    test.skip(!isPhone(page), "a phone's month");
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await openedFrom(page, "/calendar", reads);
    await next(page, day(1));
    await expect(page).toHaveURL(new RegExp(`date=${day(1)}$`));
    const seen = await watched(page);
    const count = () => reads.filter((path) => path.startsWith("/calendar")).length;
    const before = count();
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    await next(page, today);
    await expect(shown(page)).toHaveAttribute("data-date", today);
    // Slower, so a read of its own would leave the address where it was for a while.
    calendar.slow(700);
    calendar.pass();
    letGo();
    await page.waitForTimeout(3_500);
    expect((await seen()).days).toEqual([day(1), today]);
    await expect(page).toHaveURL(/\/calendar$/);
  });

  // A day chosen by hand stays when the address changes under it: only a link to Calendar moves it. (The first form of
  // Calendar's rule took every change of address for a link, 28 Dec 2026.)
  const count = (reads: string[]) => reads.filter((path) => path.startsWith("/calendar")).length;
  const handle = (page: Page) => page.locator('button[data-slot="calendar-handle"]');
  const sheet = (page: Page) => page.locator('[data-slot="calendar-day-body"]:visible').first();
  /** From the opening size to the full month, or from there to the week. */
  const resized = async (page: Page) => {
    await handle(page).click();
    await page.waitForTimeout(500);
  };
  /** A day opened in the full month and closed with Back. */
  async function openedAndClosed(page: Page, date: string) {
    await next(page, date);
    await expect(sheet(page)).toBeVisible();
    await page.goBack();
    await expect(sheet(page)).toBeHidden();
    await page.waitForTimeout(400);
  }

  for (const how of ["a live update", "a return"] as const) {
    test(`${how} is read, today tapped, New task opened, the read ends, Back: today stays`, async ({
      page,
    }) => {
      test.skip(!isPhone(page), "a phone's month");
      const reads = screenReads(page);
      const calendar = await readsHeld(page);
      await page.clock.install();
      await opened(page, reads);
      const form = page.locator('[data-slot="task-form-dialog"]');
      const newTask = page.locator('[data-slot="new-task-on-day"]:visible').first();
      const seen = await watched(page);
      const before = count(reads);
      const letGo = calendar.hold("/calendar");
      await READS[how](page);
      await expect.poll(() => count(reads)).toBe(before + 1);
      await next(page, today);
      await newTask.click();
      await expect(form).toBeVisible();
      calendar.pass();
      letGo();
      // The day's address is written on the form's own entry; Back once the answer is drawn (IDEAS, 28 Dec 2026).
      await expect(page).toHaveURL(/\/calendar$/);
      await page.waitForTimeout(700);
      await page.goBack();
      await expect(form).toBeHidden();
      await page.waitForTimeout(1_500);
      expect((await seen()).days).toEqual([day(1), today]);
    });
  }

  test("an update is read, another day tapped, All opened, the read ends, Tasks: the day stays", async ({
    page,
  }) => {
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await opened(page, reads);
    const seen = await watched(page);
    const before = count(reads);
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(() => count(reads)).toBe(before + 1);
    await next(page, day(2));
    await page.locator('[data-slot="calendar-show-menu"]:visible').click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    calendar.pass();
    letGo();
    await expect(page).toHaveURL(new RegExp(`date=${day(2)}$`));
    await menu.getByRole("menuitemradio", { name: "Tasks", exact: true }).click();
    await expect(menu).toHaveCount(0);
    await page.waitForTimeout(1_500);
    expect((await seen()).days).toEqual([day(1), day(2)]);
  });

  test("a day opened in the full month, a filter chosen, Done: that day on every frame", async ({
    page,
  }) => {
    test.skip(!isPhone(page), "a phone's full month");
    await openedFrom(page, "/calendar", screenReads(page));
    await resized(page);
    await openedAndClosed(page, day(1));
    await resized(page);
    await expect(shown(page)).toHaveAttribute("data-date", day(1));
    const seen = await watched(page);
    await page.locator('[data-slot="calendar-filters-button"]:visible').click();
    const filters = page.locator('[data-calendar="filters-sheet"]');
    await filters.locator('[data-field="calendar-filter-status"]').click();
    await page.getByRole("option", { name: "Open", exact: true }).click();
    await expect(page).toHaveURL(/status=open/);
    // As a finger: a tap in the very moment the list closes is not taken (IDEAS, 28 Dec 2026).
    await page.waitForTimeout(400);
    await filters.locator('[data-slot="calendar-filters-done"]').click();
    await expect(filters).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`date=${day(1)}&status=open$`));
    await page.waitForTimeout(1_000);
    expect((await seen()).days).toEqual([day(1)]);
  });

  for (const [what, from] of [
    ["no filter", "/calendar"],
    ["a filter on", "/calendar?status=open"],
  ] as const) {
    test(`a day opened in the full month and closed, ${what}: Calendar in the bar rings today`, async ({
      page,
    }) => {
      test.skip(!isPhone(page), "a phone's full month");
      await page.goto(from);
      await hydrated(page);
      await resized(page);
      await openedAndClosed(page, day(1));
      const seen = await watched(page);
      await link(page, "/calendar").click();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect.poll(async () => (await seen()).days).toEqual([day(1), today]);
      await resized(page);
      await expect(shown(page)).toHaveAttribute("data-date", today);
    });
  }

  test("Calendar in the bar while the next month is read, and while a tapped day waits: today", async ({
    page,
  }) => {
    test.skip(!isPhone(page), "a phone's month");
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await openedFrom(page, "/calendar", reads);
    let letGo = calendar.hold("/calendar");
    await page.locator('[data-slot="calendar-next"]:visible').click();
    await expect(shown(page)).not.toHaveAttribute("data-date", today);
    await link(page, "/calendar").click();
    await expect(shown(page)).toHaveAttribute("data-date", today);
    calendar.pass();
    letGo();
    await page.waitForTimeout(1_500);
    await expect(shown(page)).toHaveAttribute("data-date", today);
    await expect(page).toHaveURL(/\/calendar$/);

    const before = count(reads);
    letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(() => count(reads)).toBe(before + 1);
    await next(page, day(1));
    await expect(shown(page)).toHaveAttribute("data-date", day(1));
    await link(page, "/calendar").click();
    calendar.pass();
    letGo();
    await page.waitForTimeout(1_500);
    await expect(shown(page)).toHaveAttribute("data-date", today);
    await expect(page).toHaveURL(/\/calendar$/);
  });

  test("Calendar in the bar, a day right after it, the answer in two parts: that day stays", async ({
    page,
  }) => {
    test.skip(!isPhone(page), "a phone's month");
    const reads = screenReads(page);
    const parts = await inTwoParts(page);
    const calendar = await readsHeld(page);
    await openedFrom(page, "/calendar", reads);
    await next(page, day(1));
    await expect(page).toHaveURL(new RegExp(`date=${day(1)}$`));
    const seen = await watched(page);
    const before = count(reads);
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(() => count(reads)).toBe(before + 1);
    await parts.hold("/calendar");
    await link(page, "/calendar").click();
    await page.waitForTimeout(200);
    await next(page, day(2));
    calendar.pass();
    letGo();
    await parts.began();
    await page.waitForTimeout(500);
    await parts.rest();
    await page.waitForTimeout(1_500);
    expect((await seen()).days).toEqual([day(1), day(2)]);
  });

  test("a day tapped during a read, another opened in the full month: the ring stays on that one", async ({
    page,
  }) => {
    test.skip(!isPhone(page), "a phone's full month");
    const reads = screenReads(page);
    const calendar = await readsHeld(page);
    await openedFrom(page, "/calendar", reads);
    const before = count(reads);
    const letGo = calendar.hold("/calendar");
    await liveUpdate();
    await expect.poll(() => count(reads)).toBe(before + 1);
    await next(page, day(1));
    await resized(page);
    const seen = await watched(page);
    await next(page, day(2));
    await expect(sheet(page)).toBeVisible();
    calendar.pass();
    letGo();
    await expect(page).toHaveURL(new RegExp(`date=${day(1)}$`));
    await page.goBack();
    await expect(sheet(page)).toBeHidden();
    await page.waitForTimeout(1_000);
    expect((await seen()).days).toEqual([day(1), day(2)]);
  });

  test("a laptop's Day on another day, Calendar in the sidebar, D: today", async ({ page }) => {
    test.skip(isPhone(page), "a laptop's sidebar and keys");
    await opened(page, screenReads(page));
    await link(page, "/calendar").click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.locator('[data-slot="calendar-month"]:visible')).toHaveCount(1);
    await page.keyboard.press("d");
    await expect(page).toHaveURL(/view=day/);
    await expect(shown(page)).toHaveAttribute("data-date", today);
  });

  test("installed: Calendar in the bar with another day chosen: today", async ({ page }) => {
    test.skip(!isPhone(page), "the installed app is a phone");
    await runInstalled(page);
    await opened(page, screenReads(page));
    await link(page, "/calendar").click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(shown(page)).toHaveAttribute("data-date", today);
  });
});

/**
 * A page tapped, then a view of the one still showing: the page and its address belong together, now and on the way
 * back. (Measured and dropped, 28 Dec 2026: a form of the patch that kept the router's own page whatever stood in the bar
 * filed Calendar under a task's address for good.)
 */
test.describe("a page tapped, then a view of the one still showing", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, "a phone's bar and tabs");
  const today = todayIST();
  const onCalendar = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();

  /** What is on the screen is what the address says: Calendar with its day, or the task with its tab. */
  async function belongs(page: Page, title: string) {
    await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
    const at = new URL(page.url());
    const heading = page.getByRole("heading", { name: title }).filter({ visible: true });
    if (at.pathname === "/calendar") {
      await expect(onCalendar(page)).toHaveAttribute(
        "data-date",
        at.searchParams.get("date") ?? today,
      );
      await expect(heading).toHaveCount(0);
      return;
    }
    await expect(heading.first()).toBeVisible();
    await expect(onCalendar(page)).toHaveCount(0);
    const tab = at.searchParams.get("tab") ?? "work";
    await expect(
      page.locator(`[data-slot="task-tab"][data-view-tab="${tab}"]:visible`),
    ).toHaveAttribute("aria-current", "true");
  }
  /** The same after another page and Back. */
  async function andBack(page: Page, title: string) {
    await belongs(page, title);
    await follow(page, "/today");
    await expect(page).toHaveURL(/\/today$/);
    await expect(outline(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/today$/);
    await expect(outline(page)).toHaveCount(0);
    await belongs(page, title);
  }
  const tap = (page: Page, what: "Calendar" | "Details") =>
    page
      .locator(
        what === "Calendar"
          ? 'a[href="/calendar"]:visible'
          : '[data-slot="task-tab"][data-view-tab="details"]:visible',
      )
      .first()
      .evaluate((target: HTMLElement) => target.click());
  /** On a task, Calendar seen a moment ago. */
  async function onTask(page: Page, id: string, title: string) {
    await page.goto("/tasks");
    await hydrated(page);
    await link(page, "/calendar").click();
    await expect(onCalendar(page)).toBeVisible();
    await follow(page, `/tasks/${id}`);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
  }

  for (const order of [
    ["Details", "Calendar"],
    ["Calendar", "Details"],
  ] as const) {
    test(`a save on its way that fails, ${order.join(" then ")} meanwhile`, async ({
      page,
    }, info) => {
      const title = `${named(info, "held")} ${order[0]}`;
      const id = await ownTask(title);
      let fails = false;
      await page.route(`**/tasks/${id}*`, async (route) => {
        if (!fails || route.request().method() !== "POST") return route.fallback();
        await new Promise((resolve) => setTimeout(resolve, 1_800));
        return route.abort("connectionreset");
      });
      await onTask(page, id, title);
      fails = true;
      await page
        .locator('[data-slot="task-next-step"]')
        .getByRole("button")
        .first()
        .evaluate((button: HTMLElement) => button.click());
      await page.waitForTimeout(300);
      await tap(page, order[0]);
      await page.waitForTimeout(400);
      await tap(page, order[1]);
      await page.waitForTimeout(3_000);
      await andBack(page, title);
      await removeTasksTitled(title);
    });
  }

  test("a slow phone, Calendar in the bar and Details 60 ms later", async ({ page }, info) => {
    const title = named(info, "quick");
    const id = await ownTask(title);
    await onTask(page, id, title);
    const cpu = await page.context().newCDPSession(page);
    await cpu.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.evaluate(() => {
      document.querySelectorAll<HTMLElement>('a[href="/calendar"]').forEach((bar) => {
        if (bar.checkVisibility()) bar.click();
      });
      setTimeout(() => {
        document
          .querySelectorAll<HTMLElement>('[data-slot="task-tab"][data-view-tab="details"]')
          .forEach((tab) => {
            if (tab.checkVisibility()) tab.click();
          });
      }, 60);
    });
    await page.waitForTimeout(3_000);
    await cpu.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await andBack(page, title);
    await removeTasksTitled(title);
  });
});

/**
 * Calendar in the bar, slow to come, and a day tapped meanwhile. In the end the page is the address's, and an update changes
 * nothing; which of the two taps wins is as in v5.0.1 (the bar's, unless its answer had begun).
 */
for (const how of ["the whole answer late", "its beginning early"] as const) {
  test(`Calendar opened on a day, Calendar in the bar, another day tapped: ${how}`, async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 1280) >= 768, "a phone's bar and month");
    const today = todayIST();
    const first = Number(today.slice(8)) > 14 ? 5 : 19;
    const day = (step: number) => `${today.slice(0, 8)}${String(first + step).padStart(2, "0")}`;
    const shown = page.locator('[data-slot="calendar-detail"]:visible').first();
    const reads = screenReads(page);
    const answer = await inTwoParts(page);
    const calendar = await readsHeld(page);
    await page.goto(`/calendar?date=${day(0)}`);
    await hydrated(page);
    await listens(page, reads);
    await expect(shown).toHaveAttribute("data-date", day(0));
    let letGo = () => {};
    if (how === "its beginning early") await answer.hold("/calendar");
    else letGo = calendar.hold("/calendar");
    await link(page, "/calendar").click();
    if (how === "its beginning early") await answer.began();
    await page.waitForTimeout(300);
    await page.evaluate((date) => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      const look = () => {
        const at = [...document.querySelectorAll<HTMLElement>('[data-slot="calendar-detail"]')];
        const now = at.find((one) => one.checkVisibility())?.dataset.date ?? "none";
        if (seen.at(-1) !== now) seen.push(now);
        requestAnimationFrame(look);
      };
      look();
      [...document.querySelectorAll<HTMLElement>(`[data-slot="calendar-day"][data-date="${date}"]`)]
        .find((box) => box.checkVisibility())
        ?.click();
    }, day(2));
    await page.waitForTimeout(900);
    calendar.pass();
    letGo();
    if (how === "its beginning early") await answer.rest();
    await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
    await page.waitForTimeout(1_500);
    const at = async () => [
      new URL(page.url()).searchParams.get("date") ?? today,
      await shown.getAttribute("data-date"),
    ];
    const [address, standing] = await at();
    expect(standing, "the page is the address's").toBe(address);
    await liveUpdate();
    await page.waitForTimeout(2_000);
    expect(await at(), "and after an update").toEqual([address, standing]);
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    // (With its beginning early today shows for a moment before the day tapped stands: v5.0.1's as well, IDEAS.)
    if (how === "the whole answer late")
      expect(new Set(seen).size, `no day comes back: ${seen.join(" ")}`).toBe(seen.length);
  });
}

test.describe("a list with a filter", () => {
  test("All tasks, a task from it, a save there, Back and Forward and Back: its own link is right", async ({
    page,
  }, info) => {
    const titles = [1, 2, 3, 4, 5, 6].map((n) => `${named(info, "row")} ${n}`);
    const ids: string[] = [];
    for (const title of titles) ids.push(await ownTask(title));
    const reads = screenReads(page);
    await openedFrom(page, "/tasks/all", reads);
    await page.locator('[data-filter="state"]:visible').click();
    await page.getByRole("option", { name: "Any state", exact: true }).click();
    await expect(page).toHaveURL(/\/tasks\/all\?state=all$/);
    await follow(page, `/tasks/${ids[0]}`);
    await expect(page.getByRole("heading", { name: titles[0]! }).first()).toBeVisible();
    await saved(page, info.project.name);
    for (const move of ["back", "forward", "back"] as const) {
      await (move === "back" ? page.goBack() : page.goForward());
      await expect(page).toHaveURL(move === "back" ? /\?state=all$/ : new RegExp(ids[0]!));
      await expect(outline(page)).toHaveCount(0);
    }
    await expect(page.locator('[data-filter="state"]:visible')).toHaveText(/Any state/);
    await page.waitForTimeout(1_500);
    await plainAgain(page, "/tasks/all");
    await expect(page.locator('[data-filter="state"]:visible')).toBeVisible();
    for (const title of titles) await removeTasksTitled(title);
  });

  for (const how of ["a live update", "a return"] as const) {
    test(`All tasks, ${how}`, async ({ page }, info) => {
      const titles = [1, 2, 3, 4, 5, 6].map((n) => `${named(info, "list")} ${how} ${n}`);
      for (const title of titles) await ownTask(title);
      const reads = screenReads(page);
      await openedFrom(page, "/tasks/all", reads);
      await page.locator('[data-filter="state"]:visible').click();
      await page.getByRole("option", { name: "Any state", exact: true }).click();
      await expect(page).toHaveURL(/\/tasks\/all\?state=all$/);
      await readOnce(page, reads, READS[how]);
      await expect(page.locator('[data-filter="state"]:visible')).toHaveText(/Any state/);
      await plainAgain(page, "/tasks/all");
      await expect(page.locator('[data-filter="state"]:visible')).toBeVisible();
      for (const title of titles) await removeTasksTitled(title);
    });
  }
});

test.describe("a task's Details", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, "a laptop shows both at once");
  const tab = (page: Page) =>
    page.locator('[data-slot="task-tab"][data-view-tab="details"]:visible');

  for (const how of ["a live update", "a return"] as const) {
    test(`${how}, the list, the same task`, async ({ page }, info) => {
      const title = `${named(info, "tab")} ${how}`;
      const id = await ownTask(title);
      const reads = screenReads(page);
      await openedFrom(page, `/tasks/${id}`, reads);
      await tab(page).click();
      await expect(page).toHaveURL(new RegExp(`/tasks/${id}\\?tab=details$`));
      await readOnce(page, reads, READS[how]);
      await expect(tab(page)).toHaveAttribute("aria-current", "true");
      await plainAgain(page, `/tasks/${id}`);
      await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
      await removeTasksTitled(title);
    });
  }

  test("a save that takes long and fails while the read is on its way: the task's own link is right", async ({
    page,
  }, info) => {
    const title = named(info, "slow save");
    const id = await ownTask(title);
    const reads = screenReads(page);
    const task = await readsHeld(page);
    let fails = false;
    await page.route(`**/tasks/${id}*`, async (route) => {
      if (!fails || route.request().method() !== "POST") return route.fallback();
      await new Promise((resolve) => setTimeout(resolve, 3_500));
      return route.abort("connectionreset");
    });
    await openedFrom(page, `/tasks/${id}`, reads);
    await tab(page).click();
    await expect(page).toHaveURL(/tab=details$/);
    await page.getByRole("button", { name: "Task actions" }).click();
    await page.getByRole("menuitem", { name: "Edit task" }).click();
    const form = page.locator('[data-slot="task-form-dialog"]');
    await form.getByLabel("Description").fill("Never saved");
    const count = () => reads.filter((path) => path === `/tasks/${id}?tab=details`).length;
    const before = count();
    const letGo = task.hold(`/tasks/${id}`);
    await liveUpdate();
    await expect.poll(count).toBe(before + 1);
    fails = true;
    await form.getByRole("button", { name: "Save changes" }).click();
    await page.waitForTimeout(300);
    task.pass();
    letGo();
    await expect(form.locator('[data-slot="action-failed"]')).toBeVisible();
    await page.waitForTimeout(500);
    expect(count()).toBe(before + 1);
    await form.getByRole("button", { name: "Cancel" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(Discard changes|Close)$/ })
      .click();
    await expect(form).toBeHidden();
    await plainAgain(page, `/tasks/${id}`);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    await removeTasksTitled(title);
  });

  test("under an open form with typed words: read once, the words and Back stay", async ({
    page,
  }, info) => {
    const title = named(info, "form");
    const id = await ownTask(title);
    const reads = screenReads(page);
    await openedFrom(page, `/tasks/${id}`, reads);
    await tab(page).click();
    await expect(page).toHaveURL(new RegExp(`tab=details$`));
    await page.getByRole("button", { name: "Task actions" }).click();
    await page.getByRole("menuitem", { name: "Edit task" }).click();
    const form = page.locator('[data-slot="task-form-dialog"]');
    await form.getByLabel("Description").fill("Half a sentence");
    const entries = await page.evaluate(() => history.length);
    await readOnce(page, reads, liveUpdate);
    await expect(form.getByLabel("Description")).toHaveValue("Half a sentence");
    expect(await page.evaluate(() => history.length)).toBe(entries);
    // Saved, then the view chosen again: one read for an update, as before.
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/tasks/${id}\\?tab=details$`));
    await page.locator('[data-slot="task-tab"][data-view-tab="work"]:visible').click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${id}$`));
    await tab(page).click();
    await expect(page).toHaveURL(new RegExp(`tab=details$`));
    await readOnce(page, reads, liveUpdate);
    await plainAgain(page, `/tasks/${id}`);
    await removeTasksTitled(title);
  });
});

/** The pull is there on a tab's first screen alone, in the installed app: of those, Clients has a filter. */
test("Clients with a filter, a pull", async ({ page, isMobile }, info) => {
  test.skip(!isMobile, "a phone's");
  const client = named(info, "pull");
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await serviceInsert("clients", { org_id: org?.id, name: client });
  const reads = screenReads(page);
  await runInstalled(page);
  await page.goto("/tasks");
  await hydrated(page);
  await follow(page, "/clients");
  await expect(page).toHaveURL(/\/clients$/);
  const filter = page.locator("[data-filter]:visible").first();
  await filter.click();
  await page.getByRole("option").last().click();
  await expect(page).toHaveURL(/\/clients\?/);
  await expect(page.locator('[data-slot="select-sheet"]')).toHaveCount(0);
  await readOnce(page, reads, pull);
  await follow(page, "/tasks");
  await expect(page).toHaveURL(/\/tasks$/);
  await follow(page, "/clients");
  await expect(page).toHaveURL(/\/clients$/);
  await expect(outline(page)).toHaveCount(0);
  await expect(filter).toBeVisible();
  await removeClientFixture(client);
});

test("the deliverables' list with a filter, a live update", async ({ page }, info) => {
  const client = named(info, "client");
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: client,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(...owner, "client_activate", { client_id: row.id });
  await rpcAs(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: row.id,
    name: "Plain work",
    recurrence: "monthly",
    stages: [],
    items: ["One", "Two", "Three"],
  });
  const reads = screenReads(page);
  await page.goto("/tasks");
  await hydrated(page);
  await listens(page, reads);
  await follow(page, "/clients/items");
  await expect(page).toHaveURL(/\/clients\/items$/);
  const filter = page.locator("[data-filter]:visible").first();
  await filter.click();
  await page.getByRole("option").last().click();
  await expect(page).toHaveURL(/\/clients\/items\?/);
  await readOnce(page, reads, liveUpdate);
  await follow(page, "/tasks");
  await expect(page).toHaveURL(/\/tasks$/);
  await follow(page, "/clients/items");
  await expect(page).toHaveURL(/\/clients\/items$/);
  await expect(filter).toBeVisible();
  await expect(outline(page)).toHaveCount(0);
  await removeClientFixture(client);
});

test("a person's day from a link, its address cleaned, then the same link", async ({ page }) => {
  const id = await memberIdOf(USERS.staff.email);
  const href = `/people/${id}/attendance?day=${todayIST()}`;
  const reads = screenReads(page);
  await page.goto("/tasks");
  await hydrated(page);
  await listens(page, reads);
  await follow(page, href);
  await expect(page).toHaveURL(new RegExp(`/people/${id}/attendance$`));
  await expect(outline(page)).toHaveCount(0);
  await readOnce(page, reads, liveUpdate);
  await follow(page, "/tasks");
  await expect(page).toHaveURL(/\/tasks$/);
  await follow(page, href);
  await expect(page).toHaveURL(new RegExp(`/people/${id}/attendance$`));
  await expect(outline(page)).toHaveCount(0);
  await expect(
    page.locator('[data-slot="attendance-months"], [data-slot="month-summary"], main h1').first(),
  ).toBeVisible();
});
