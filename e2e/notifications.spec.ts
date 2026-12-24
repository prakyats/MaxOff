import { type Page, type Request, type Route, type TestInfo } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { nameShortener } from "../src/core/lib/short-name";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";
import { LIVE_REFRESH_DELAY_MS, LIVE_REFRESH_RETRY_MS } from "../src/core/notifications/live-rules";
import { HOLD_PROXY_URL } from "./hold-proxy-config";
import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  holdNextRefresh,
  hydrated,
  inSoft,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  signIn,
  supabaseAuth,
  taskTypeId,
  taskView,
  USERS,
} from "./helpers";

/**
 * The bell and Alerts (task 5.1, kickoff 5 decision 4; owner cut (b), the simplest form): the
 * unread count on the bell (every role's title bar on a phone, the Crew's since 5B decision 1;
 * the top bar on desktop), the history newest first, a tap that reads the row and opens its link with
 * the parent list underneath, "Mark all read", opening a record reads its rows, and **Realtime**
 * (5A build decision 23): a new row reaches an open screen without a reload, through the e2e
 * server's hold proxy, and reaches its recipient only (RLS on Realtime, owner 2026-10-01).
 *
 * Each project has its own Staff member and Admin (seeded `alerts-<role>-<project>@maxoff.local`):
 * counts and Mark all read are per person, so the projects running side by side never share one.
 * The rows are written with the service role (`app.notify()`'s output, without a push delivery),
 * and each test removes that person's rows first.
 */
const PASSWORD = "alerts-local-password";

type Role = "staff" | "admin";

function person(info: TestInfo, role: Role): string {
  return `alerts-${role}-${info.project.name}@maxoff.local`;
}

/** Removes every notification of that person (local stack, fixtures only). */
async function clearAlerts(email: string): Promise<void> {
  await serviceDelete(`notifications?recipient_id=eq.${await memberIdOf(email)}`);
}

type Row = {
  title: string;
  kind?: string;
  /** When it came (ISO); else `minutesAgo` before now. */
  at?: string;
  body?: string;
  link?: string | null;
  entity?: string;
  entityId?: string;
  read?: boolean;
  minutesAgo?: number;
  /** Who caused it (V5b-D: their photo leads the row). */
  actorId?: string;
};

/** One notification for that person, as `app.notify()` writes it (no push delivery). */
async function notify(email: string, row: Row): Promise<string> {
  const [member] = await serviceSelect<{ id: string; org_id: string }>(
    `members?email=eq.${encodeURIComponent(email)}&select=id,org_id`,
  );
  if (!member) throw new Error(`no member ${email}`);
  const createdAt =
    row.at ?? new Date(systemClock().getTime() - (row.minutesAgo ?? 0) * 60_000).toISOString();
  const inserted = await serviceInsert<{ id: string }>("notifications", {
    org_id: member.org_id,
    recipient_id: member.id,
    kind: row.kind ?? "leave_decided",
    title: row.title,
    body: row.body ?? null,
    link: row.link ?? null,
    entity: row.entity ?? null,
    entity_id: row.entityId ?? null,
    created_at: createdAt,
    read_at: row.read ? createdAt : null,
    actor_id: row.actorId ?? null,
  });
  return inserted.id;
}

async function unreadOf(email: string): Promise<number> {
  const id = await memberIdOf(email);
  return (await serviceSelect(`notifications?recipient_id=eq.${id}&read_at=is.null&select=id`))
    .length;
}

/** The visible unread count on whichever bell this screen shows; 0 when there is none. */
async function bellCount(page: Page): Promise<number> {
  // One look at the page, never a wait: a count-then-read could see the badge, then wait for it
  // forever once it went (CI 2026-10-01: a bell hydrating late dropped to 0 between the two).
  const shown = await page
    .locator('[data-slot="header-bell"], [data-slot="top-bar-bell"]')
    .locator('[data-slot="nav-badge"]:visible')
    .evaluateAll((badges) => badges.map((badge) => badge.textContent?.trim() ?? ""));
  return Number(shown[0] ?? "0");
}

/** The row on screen: for a moment a streamed page is in the document twice, once not yet in its place. */
function rowOf(page: Page, title: string) {
  return page.locator('[data-slot="notification-row"]:visible', { hasText: title });
}

test.describe("the bell and Alerts", () => {
  test.describe.configure({ mode: "serial" });
  // Signed in as this project's own people, not from a saved session.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Staff: newest first, the unread marked and counted; a tap reads it and opens it over its list", async ({
    page,
  }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "Oldest, read", read: true, minutesAgo: 30 });
    await notify(staff, {
      title: "Nothing to open",
      body: "You were taken off a task.",
      minutesAgo: 20,
    });
    await notify(staff, {
      title: "Expense claim approved",
      body: "Open your claims.",
      link: "/leave/expenses",
      minutesAgo: 10,
    });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);

    const rows = page.locator('[data-slot="notification-row"]');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Expense claim approved");
    await expect(rows.nth(1)).toContainText("Nothing to open");
    await expect(rows.nth(2)).toContainText("Oldest, read");
    await expect(page.locator('[data-slot="notification-row"][data-unread]')).toHaveCount(2);
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("2 unread");
    await expect.poll(() => bellCount(page)).toBe(2);

    // A tap: read, and the record opens with its list underneath (§14.2 h).
    await rowOf(page, "Expense claim approved").getByRole("link").click();
    await expect(page).toHaveURL(/\/leave\/expenses$/);
    await expect.poll(() => unreadOf(staff)).toBe(1);
    // Extra work & expenses sits on Me, where its row is (5B decision 3).
    await expectBackStack(page, [{ url: /\/me$/ }, { url: /\/notifications$/ }]);
    await expect(rowOf(page, "Expense claim approved")).not.toHaveAttribute("data-unread");
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("1 unread");
    await expect.poll(() => bellCount(page)).toBe(1);

    // A row with nothing to open is read by the tap, in place.
    await rowOf(page, "Nothing to open").getByRole("button").click();
    await expect(rowOf(page, "Nothing to open")).not.toHaveAttribute("data-unread");
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("All read");
    await expect(page.locator('[data-slot="mark-all-read"]')).toHaveCount(0);
    await expect.poll(() => bellCount(page)).toBe(0);
    // The screen shows the read at once; the write lands in the background (owner 2026-10-01).
    await expect.poll(() => unreadOf(staff)).toBe(0);
  });

  test("an unread row sits one shade lighter than a read one, in light and in dark (the design gate, 23 Oct)", async ({
    page,
  }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "Shade, read", read: true, minutesAgo: 9 });
    await notify(staff, { title: "Shade, unread", minutesAgo: 8 });
    await signIn(page, staff, PASSWORD);
    const lightness = (title: string) =>
      rowOf(page, title).evaluate((row) => {
        const [r, g, b, alpha = 1] = (
          getComputedStyle(row).backgroundColor.match(/[\d.]+/g) ?? []
        ).map(Number);
        // In the laptop's look both are see-through over one sheet: a colour lightens by its share only.
        return (alpha * (0.2126 * r! + 0.7152 * g! + 0.0722 * b!)) / 255;
      });
    for (const theme of ["light", "dark"] as const) {
      await page.goto("/notifications");
      await page.evaluate((value) => window.localStorage.setItem("theme", value), theme);
      await page.reload();
      await hydrated(page);
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await expect(rowOf(page, "Shade, unread")).toHaveAttribute("data-unread", "true");
      await expect(rowOf(page, "Shade, read")).not.toHaveAttribute("data-unread");
      // By a shade, 2 % of the way to white: a see-through white of 1 % is no shade.
      expect(
        await lightness("Shade, unread"),
        `${theme}: unread is lighter than read`,
      ).toBeGreaterThan((await lightness("Shade, read")) + 0.02);
    }
  });

  test("Mark all read reads every row and clears the count", async ({ page }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "Leave approved", link: "/leave", minutesAgo: 5 });
    await notify(staff, { title: "Leave rejected", link: "/leave", minutesAgo: 4 });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    await expect.poll(() => bellCount(page)).toBe(2);

    await page.locator('[data-slot="mark-all-read"]').click();
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("All read");
    await expect(page.locator('[data-slot="notification-row"][data-unread]')).toHaveCount(0);
    await expect.poll(() => bellCount(page)).toBe(0);
    await expect.poll(() => unreadOf(staff)).toBe(0);
    // The server's truth after a refresh: still all read.
    await page.reload();
    await hydrated(page);
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("All read");
    expect(await bellCount(page)).toBe(0);
  });

  test("opening a task reads its rows in the background: a view tapped at once never reloads the page", async ({
    page,
  }, info) => {
    // Owner decision 2026-10-01 (PROGRESS Ideas (a)): a read never refreshes or reloads the page.
    // The receipt's answer is held until the views were switched, the case that used to reload.
    const staff = person(info, "staff");
    const prefix = `Read no reload ${info.project.name} `;
    await removeTasksTitled(prefix);
    await clearAlerts(staff);
    const staffId = await memberIdOf(staff);
    const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${prefix}reel`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 45), "18:00"),
      assignee_ids: [staffId],
      primary_owner_id: staffId,
      approving_admin_id: null,
      stages: [],
    });
    // Two rows about the task (its assignment, written by `task_create`, and one more) and one
    // about something else, which stays unread.
    await notify(staff, {
      title: "Changes requested",
      link: `/tasks/${taskId}`,
      entity: "tasks",
      entityId: taskId,
    });
    await notify(staff, { title: "Leave approved", link: "/leave" });
    const about = (
      await serviceSelect(
        `notifications?recipient_id=eq.${staffId}&entity_id=eq.${taskId}&read_at=is.null&select=id`,
      )
    ).length;
    expect(about).toBeGreaterThanOrEqual(1);
    const total = await unreadOf(staff);

    await signIn(page, staff, PASSWORD);
    await page.goto("/tasks");
    await hydrated(page);
    await expect.poll(() => bellCount(page)).toBe(total);

    // Everything this page sends by itself waits until the views were switched: any server
    // action, and the background calls (ARCHITECTURE §4.4: the read receipt, the live bell's
    // count, the app's report), which are plain requests to /api/.
    const background = (request: Request) =>
      (request.method() === "POST" && Boolean(request.headers()["next-action"])) ||
      new URL(request.url()).pathname.startsWith("/api/");
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held: Request[] = [];
    const inFlight = new Set<Request>();
    page.on("request", (request) => {
      if (background(request)) inFlight.add(request);
    });
    page.on("requestfinished", (request) => inFlight.delete(request));
    page.on("requestfailed", (request) => inFlight.delete(request));
    // An answer that revalidates re-renders the page (Next reloads it when that lands after a
    // view switch): none of this page's answers may.
    const revalidated: string[] = [];
    page.on("response", (response) => {
      const kind = response.headers()["x-action-revalidated"];
      if (response.request().headers()["next-action"] && kind && kind !== "0") {
        revalidated.push(`${response.url()} ${kind}`);
      }
    });
    await page.route("**/*", async (route: Route) => {
      const request = route.request();
      if (background(request)) {
        held.push(request);
        await released;
      }
      await route.fallback();
    });
    // A reload would lose this marker and fire a load event.
    await page.evaluate(() => {
      (window as unknown as { stayed?: boolean }).stayed = true;
    });
    let loads = 0;
    page.on("load", () => {
      loads += 1;
    });

    await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}(\\?tab=\\w+)?$`));
    await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
    // The read is sent, held, and the bell has already dropped on the device.
    await expect
      .poll(() =>
        held.some(
          (request) => new URL(request.url()).pathname === "/api/notifications/read-record",
        ),
      )
      .toBe(true);
    await expect.poll(() => bellCount(page)).toBe(total - about);
    // Views tapped at once, while the receipt is still out.
    for (const view of ["work", "details"] as const) {
      await taskView(page, view).click();
      await expect(taskView(page, view)).toHaveAttribute("aria-current", "true");
    }
    release();
    await expect.poll(() => unreadOf(staff)).toBe(total - about);
    // Every answer (the read, the live bell's count) landed and painted.
    await expect.poll(() => inFlight.size).toBe(0);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(
      await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed),
      "the page was never reloaded",
    ).toBe(true);
    expect(loads, "no document load after the task opened").toBe(0);
    expect(revalidated, "no read answers with a revalidation").toEqual([]);
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?tab=details$`));
    await expect(taskView(page, "details")).toHaveAttribute("aria-current", "true");
    await expect.poll(() => bellCount(page)).toBe(total - about);

    // The server's truth: a refresh shows the same count.
    await page.unroute("**/*");
    await page.reload();
    await hydrated(page);
    await expect.poll(() => bellCount(page)).toBe(total - about);
    await removeTasksTitled(prefix);
  });

  test("a background call sent while a page opens never holds it: the bell's count stays unanswered, the task opens (CI run 37118131079)", async ({
    page,
  }, info) => {
    // ARCHITECTURE §4.4. Next queues a server action sent during a navigation behind it and does
    // not commit the new page until the action answers: the bell's count, asked on the live
    // channel's first join, went out just after a tapped task's data arrived, and the task never
    // opened (CI run 37118131079). Here the channel's join waits for the tap and the task's data
    // waits until the count is out; the count is then never answered, nor is anything else the
    // app sends on its own (a server action, an /api/ call), and the task must still open.
    const staff = person(info, "staff");
    const prefix = `Background call ${info.project.name} `;
    await removeTasksTitled(prefix);
    await clearAlerts(staff);
    const staffId = await memberIdOf(staff);
    const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${prefix}reel`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 45), "18:00"),
      assignee_ids: [staffId],
      primary_owner_id: staffId,
      approving_admin_id: null,
      stages: [],
    });

    let tapped = false;
    let joinLetGo = () => {};
    const joinReleased = new Promise<void>((resolve) => {
      joinLetGo = resolve;
    });
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage(async (message) => {
        if (
          typeof message === "string" &&
          message.includes('"phx_join"') &&
          message.includes("realtime:notifications:")
        ) {
          await joinReleased;
        }
        server.send(message);
      });
    });
    // After the tap, whatever the app sends by itself is held, unanswered, to the end.
    const held: Request[] = [];
    const ended = new Set<Request>();
    page.on("requestfinished", (request) => ended.add(request));
    page.on("requestfailed", (request) => ended.add(request));
    let pageLetGo = () => {};
    const pageReleased = new Promise<void>((resolve) => {
      pageLetGo = resolve;
    });
    const countOut = page.waitForRequest(
      (request) =>
        tapped &&
        request.method() === "GET" &&
        new URL(request.url()).pathname === "/api/notifications/unread",
    );
    await page.route("**/*", async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = request.headers();
      if (
        tapped &&
        ((request.method() === "POST" && headers["next-action"]) ||
          url.pathname.startsWith("/api/"))
      ) {
        held.push(request);
        return; // never answered
      }
      if (
        tapped &&
        headers["rsc"] === "1" &&
        !headers["next-router-prefetch"] &&
        url.pathname === `/tasks/${taskId}`
      ) {
        await pageReleased;
      }
      await route.fallback();
    });

    try {
      await signIn(page, staff, PASSWORD);
      await page.goto("/tasks");
      await hydrated(page);
      await expect(page.locator("html")).not.toHaveAttribute("data-live", "on");

      tapped = true;
      await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
      // The channel joins while the task's data is held: its count goes out mid-navigation.
      joinLetGo();
      const count = await countOut;
      pageLetGo();
      await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}(\\?tab=\\w+)?$`));
      await expect(page.locator('[data-slot="task-panel-work"]')).toBeVisible();
      expect(held, "the count was held").toContain(count);
      expect(ended.has(count), "the count is still unanswered").toBe(false);
      // Opening the task sends its read receipt the same way: out, held, and the page is open.
      await expect
        .poll(() =>
          held.some(
            (request) => new URL(request.url()).pathname === "/api/notifications/read-record",
          ),
        )
        .toBe(true);
      expect(
        held.filter((request) => request.headers()["next-action"]),
        "no server action was sent without a tap",
      ).toEqual([]);
    } finally {
      joinLetGo();
      pageLetGo();
      if (!page.isClosed()) await page.unrouteAll({ behavior: "ignoreErrors" });
      await removeTasksTitled(prefix);
    }
  });

  test("the bell's count: a 16 px pill offset to the glyph's top-right that never touches the next control, one digit or 99+", async ({
    page,
    isMobile,
  }, info) => {
    // Owner screenshot, #89 comment 6338991185: the count crowded the theme icon.
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "One waiting", minutesAgo: 1 });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    // The page has streamed in, so there is one title bar and one bell: until React swaps the
    // page in, the DOM holds the loading screen's title bar too (`expectSettled`), and `bell`
    // below named two links (PR #138's CI run 41878631715 at 375: two `nav-badge`s).
    await expectSettled(page);
    await expect.poll(() => bellCount(page)).toBe(1);

    const bell = page.locator(
      isMobile ? '[data-slot="header-bell"]' : '[data-slot="top-bar-bell"]',
    );
    await expect(bell).toHaveCount(1);
    type Box = { x: number; y: number; width: number; height: number };
    const boxes = () =>
      bell.evaluate((link, phone) => {
        const rect = (el: Element | null) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        };
        // The control beside it: the theme toggle after it on a laptop; on a phone the bell is
        // the title bar's last control, so the one before it.
        let near = phone ? link.previousElementSibling : link.nextElementSibling;
        while (near && near.getBoundingClientRect().width === 0) near = near.previousElementSibling;
        return {
          pill: rect(link.querySelector('[data-slot="nav-badge"]')),
          glyph: rect(link.querySelector("svg")),
          link: rect(link),
          near: rect(near),
          viewport: window.innerWidth,
        };
      }, Boolean(isMobile));
    const apart = (a: Box, b: Box) =>
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y;

    async function check(label: string) {
      const { pill, glyph, link, near, viewport } = await boxes();
      expect(pill && glyph && link && near, label).toBeTruthy();
      if (!pill || !glyph || !link || !near) return;
      expect(pill.height, `${label}: 16 px tall`).toBeCloseTo(16, 0);
      expect(pill.width, `${label}: at least 16 px wide`).toBeGreaterThanOrEqual(15.5);
      // Offset to the top-right, outside the glyph (the design gate, 23 Oct): its left edge 6 px
      // inside the glyph's right edge, so a longer count grows outward (99+ reaches at most 16 px
      // past the glyph, its last pixels back over the corner); its middle on the glyph's top.
      const right = glyph.x + glyph.width;
      if (label === "99+") {
        expect(pill.x, `${label}: at most 12 px over the glyph`).toBeGreaterThanOrEqual(right - 12);
        expect(pill.x + pill.width, `${label}: at most 16 px past it`).toBeLessThanOrEqual(
          right + 16.5,
        );
      } else {
        expect(Math.abs(pill.x - (right - 6)), label).toBeLessThan(1);
      }
      expect(Math.abs(pill.y + pill.height / 2 - glyph.y), label).toBeLessThan(2);
      expect(link.width, `${label}: a 44 px hit area`).toBeGreaterThanOrEqual(44);
      expect(link.height, `${label}: a 44 px hit area`).toBeGreaterThanOrEqual(44);
      expect(apart(pill, near), `${label}: the pill never touches the next control`).toBe(true);
      const gap =
        near.x >= link.x + link.width
          ? near.x - (link.x + link.width)
          : link.x - (near.x + near.width);
      // Soft holds the three in one pill, 4 px apart: still clear of the longest count.
      const least = (await inSoft(page)) ? 4 : 8;
      expect(gap, `${label}: ${least} px or more between controls`).toBeGreaterThanOrEqual(
        least - 0.5,
      );
      expect(pill.x + pill.width, `${label}: inside the screen`).toBeLessThanOrEqual(viewport);
    }

    await check("one digit");
    const { width: one } = (await boxes()).pill ?? { width: 0 };
    expect(one, "one digit makes a circle").toBeCloseTo(16, 0);

    const [member] = await serviceSelect<{ id: string; org_id: string }>(
      `members?email=eq.${encodeURIComponent(staff)}&select=id,org_id`,
    );
    if (!member) throw new Error(`no member ${staff}`);
    const at = new Date(systemClock().getTime() - 120_000).toISOString();
    const many = await serviceRest("notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        Array.from({ length: 120 }, (_, n) => ({
          org_id: member.org_id,
          recipient_id: member.id,
          kind: "leave_decided",
          title: `Many ${n}`,
          created_at: at,
        })),
      ),
    });
    expect(many.ok, await many.text()).toBe(true);
    await page.reload();
    await hydrated(page);
    await expectSettled(page);
    await expect(bell).toHaveCount(1);
    await expect(bell.locator('[data-slot="nav-badge"]')).toHaveText("99+");
    await check("99+");
    await clearAlerts(staff);
  });

  test("an empty history says so", async ({ page }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await expect(page.locator('[data-slot="empty-state"]')).toContainText("Nothing yet");
    await expect(page.locator('[data-slot="mark-all-read"]')).toHaveCount(0);
  });

  test("5B: day groups, All | Unread, and a run about one record is one row that reads them all", async ({
    page,
  }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    const today = todayIST();
    const record = crypto.randomUUID();
    // Three comments about one record, early today (consecutive, one IST day): one row.
    for (const time of ["00:01", "00:02", "00:03"] as const) {
      await notify(staff, {
        kind: "task_comment",
        title: "Comment on Reel 9",
        link: "/leave/expenses",
        entity: "tasks",
        entityId: record,
        at: istInstant(today, time),
      });
    }
    await notify(staff, {
      title: "Leave approved",
      link: "/leave",
      read: true,
      at: istInstant(addISTDays(today, -1), "12:00"),
    });
    await notify(staff, { title: "An old one", at: istInstant(addISTDays(today, -10), "12:00") });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);

    await expect(page.locator('[data-slot="notification-group"] > h2')).toHaveText([
      "Today",
      "Yesterday",
      "Older",
    ]);
    const rows = page.locator('[data-slot="notification-row"]');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("3 comments on Reel 9");
    await expect(rows.nth(0)).toHaveAttribute("data-run", "3");
    await expect(rows.nth(0)).toHaveAttribute("data-unread", "true");
    // One row of controls: the filter says how many, and Mark all read is there while any are.
    const filter = page.getByRole("navigation", { name: "Show alerts" });
    await expect(filter).toHaveText("AllUnread 4");
    await expect(page.locator('[data-slot="unread-status"]')).toHaveText("4 unread");
    await expect.poll(() => bellCount(page)).toBe(4);

    // The filter is view state: the address follows (replace), the read rows go.
    await filter.getByRole("link", { name: "Unread 4", exact: true }).click();
    await expect(page).toHaveURL(/\/notifications\?show=unread$/);
    await expect(filter.getByRole("link", { name: "Unread 4", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(rows).toHaveCount(2);
    await expect(rowOf(page, "Leave approved")).toHaveCount(0);
    await filter.getByRole("link", { name: "All", exact: true }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(rows).toHaveCount(3);

    // Opening the run reads all three, not only the newest.
    await rowOf(page, "3 comments on Reel 9").getByRole("link").click();
    await expect(page).toHaveURL(/\/leave\/expenses$/);
    await expect.poll(() => unreadOf(staff)).toBe(1);
    await expect.poll(() => bellCount(page)).toBe(1);
    await page.goto("/notifications");
    await expect(rowOf(page, "3 comments on Reel 9")).not.toHaveAttribute("data-unread");

    // Nothing unread: Unread says so, with the filter still there to go back.
    await page.locator('[data-slot="mark-all-read"]').click();
    await expect.poll(() => unreadOf(staff)).toBe(0);
    await page.goto("/notifications?show=unread");
    await expect(page.locator('[data-slot="empty-state"]')).toContainText("You're all caught up");
    await expect(page.getByRole("navigation", { name: "Show alerts" })).toBeVisible();
  });

  test("V5b-D: one continuous list; Show older adds the next ones under the same day groups; the actor's photo leads each row", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    await clearAlerts(admin);
    const today = todayIST();
    const actor = await memberIdOf(person(info, "staff"));
    // Today: one alert someone caused, one MaxOff sent itself; then 23 older ones, a minute apart.
    await notify(admin, { title: "Leave asked by a person", actorId: actor, minutesAgo: 1 });
    await notify(admin, { title: "A job's reminder", minutesAgo: 2 });
    for (let index = 0; index < 23; index += 1) {
      await notify(admin, {
        title: `Older alert ${String(index + 1).padStart(2, "0")}`,
        at: istInstant(addISTDays(today, -10), `12:${String(59 - index).padStart(2, "0")}`),
      });
    }
    await signIn(page, admin, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);

    const rows = page.locator('[data-slot="notification-row"]');
    await expect(rows).toHaveCount(20);
    await expect(page.locator('[data-slot="alerts-pager"]')).toHaveCount(0);
    // The photo (or initials) of who caused it leads the row; MaxOff's own has a quiet bell.
    const own = rowOf(page, "Leave asked by a person").locator('[data-slot="person-avatar"]');
    await expect(own).toHaveAttribute("data-size", "28");
    await expect(own).not.toHaveAttribute("data-tone", "none");
    await expect(
      rowOf(page, "A job's reminder").locator('[data-slot="person-avatar"]'),
    ).toHaveAttribute("data-tone", "none");

    // Show older adds the rest under them: the same groups run on, and it adds no history.
    const before = await page.evaluate(() => history.length);
    await page.locator('[data-slot="alerts-show-older"]').click();
    await expect(rows).toHaveCount(25);
    await expect(page.locator('[data-slot="notification-group"] > h2')).toHaveText([
      "Today",
      "Older",
    ]);
    await expect(rows.last()).toContainText("Older alert 23");
    await expect(page.locator('[data-slot="alerts-show-older"]')).toHaveCount(0);
    expect(await page.evaluate(() => history.length)).toBe(before);
    await expect(page).toHaveURL(/\/notifications$/);
  });

  /** The Owner's and Admins' folded line ("Kiran finished 3 tasks"), by its words. */
  const severalOf = (page: Page, words: RegExp) =>
    page.locator('[data-slot="notification-several"]', { hasText: words });

  test("an Admin: one person's alerts of one kind on one day are one line; a tap opens them in place, each opens its own record", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    await clearAlerts(admin);
    const today = todayIST();
    const staffId = await memberIdOf(person(info, "staff"));
    const [staff] = await serviceSelect<{ full_name: string }>(
      `members?id=eq.${staffId}&select=full_name`,
    );
    const roster = await serviceSelect<{ full_name: string }>(
      "members?status=eq.active&select=full_name",
    );
    const who = nameShortener(roster.map((member) => member.full_name))(staff!.full_name);
    const done = (title: string, day: string, time: string, read = false) =>
      notify(admin, {
        kind: "task_submitted",
        title: `Done: ${title}`,
        body: `${staff!.full_name} marked it Done`,
        link: "/leave",
        actorId: staffId,
        at: istInstant(day, time),
        read,
      });
    // Three this morning with somebody else's alert among them, and one of yesterday's.
    await done("Reel one", today, "00:01");
    const second = await done("Reel two", today, "00:02");
    await notify(admin, {
      kind: "reminder_event",
      title: "Tomorrow: Night shoot",
      body: "Starts 24 Dec, 6 pm · Beach Road.",
      at: istInstant(today, "00:03"),
    });
    await done("Reel three", today, "00:04");
    await done("An older reel", addISTDays(today, -1), "12:00", true);

    await signIn(page, admin, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    const line = severalOf(page, /finished 3 tasks/);
    await expect(line).toHaveCount(1);
    await expect(line.locator('[data-slot="notification-title"]')).toHaveText(
      `${who} finished 3 tasks`,
    );
    await expect(line.locator('[data-slot="notification-body"]')).toHaveText(
      "Reel three, Reel two, Reel one",
    );
    await expect(line).toHaveAttribute("data-unread", "true");
    // Somebody else's stands under it, yesterday's is a line of its own, in its own words.
    const rows = page.locator('[data-slot="notification-row"]');
    await expect(rows).toHaveCount(2);
    await expect(rowOf(page, "Tomorrow: Night shoot")).toContainText("24 Dec, 6 pm · Beach Road");
    await expect(rowOf(page, "Done: An older reel")).toContainText(who);

    // Opening it is a view: in place, no history, and nothing is read by it.
    const before = await page.evaluate(() => history.length);
    const button = line.getByRole("button");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(rows).toHaveCount(5);
    await expect(rowOf(page, "Reel two").locator('[data-slot="notification-title"]')).toHaveText(
      "Reel two",
    );
    expect(await page.evaluate(() => history.length)).toBe(before);
    expect(await unreadOf(admin)).toBe(4);

    // One of them opens its own record; back finds the line as it was left, that one read.
    await expect(rowOf(page, "Reel two").getByRole("link")).toHaveAttribute(
      "href",
      new RegExp(`n=${second}`),
    );
    await rowOf(page, "Reel two").getByRole("link").click();
    await expect(page).toHaveURL(/\/leave$/);
    // The record's own parent lies under it (§14.2 h), then the list.
    await expectBackStack(page, [{ url: /\/today$/ }, { url: /\/notifications$/ }]);
    await expect(rows).toHaveCount(5);
    await expect(rowOf(page, "Reel two")).not.toHaveAttribute("data-unread");
    await expect(rowOf(page, "Reel one")).toHaveAttribute("data-unread", "true");
    await expect(line).toHaveAttribute("data-unread", "true");
    await expect.poll(() => bellCount(page)).toBe(3);
    await button.click();
    await expect(rows).toHaveCount(2);
  });

  test("an Admin: a short alert is one line; a long comment is said whole, over the whole width", async ({
    page,
    isMobile,
  }, info) => {
    const admin = person(info, "admin");
    await clearAlerts(admin);
    const said =
      "The kitchen opens at eleven and closes for the staff meal at half past two, so I would rather do the drinks first, then the three starters, and leave the desserts for the last hour, when the light comes from the street side. If you are fine with it I will tell them tonight.";
    await notify(admin, {
      kind: "task_comment",
      title: "Comment on Menu photos",
      body: `Asha Rao: ${said}`,
      link: "/tasks",
      minutesAgo: 2,
    });
    await notify(admin, {
      kind: "reminder_before_due",
      title: "Due today: Menu photos",
      body: "Due 23 Dec, 3 pm.",
      link: "/tasks",
      minutesAgo: 4,
    });
    await signIn(page, admin, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    const height = async (title: string) =>
      Math.round((await rowOf(page, title).boundingBox())?.height ?? 0);
    // One line: the row's own height (56 px on a phone and in Soft, 48 on today's laptop) and its divider.
    const oneLine = isMobile || (await inSoft(page)) ? 56 : 48;
    expect(await height("Due today: Menu photos")).toBeLessThanOrEqual(oneLine + 2);
    const body = rowOf(page, "Comment on Menu photos").locator('[data-slot="notification-body"]');
    await expect(body).toContainText(said);
    if (!isMobile) {
      const cut = await body.evaluate((node) => node.scrollHeight - node.clientHeight);
      expect(cut, "nothing of it is cut off").toBeLessThanOrEqual(1);
    }
    await expectNoHorizontalScroll(page);
  });

  test("an Admin: a line says 8+ while the rest of its day is still to come, and the number once it is in", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    await clearAlerts(admin);
    const yesterday = addISTDays(todayIST(), -1);
    const staffId = await memberIdOf(person(info, "staff"));
    for (let index = 0; index < 22; index += 1) {
      const batch = index >= 12;
      await notify(admin, {
        kind: batch ? "task_reopened" : "leave_decided",
        title: batch ? `Reopened: Reel ${index}` : `Alert ${index}`,
        at: istInstant(yesterday, `12:${String(59 - index).padStart(2, "0")}`),
        ...(batch ? { actorId: staffId } : {}),
      });
    }
    await signIn(page, admin, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    const rows = page.locator('[data-slot="notification-row"]');
    // Twenty a page, as ever: eight of the ten are on it.
    await expect(rows).toHaveCount(12);
    const line = severalOf(page, /reopened 8\+ tasks/);
    await expect(line).toHaveCount(1);
    await expect(line.locator('[data-slot="notification-title"]')).toHaveText(
      /reopened 8\+ tasks$/,
    );
    await expect(line.locator('[data-slot="notification-body"]')).toHaveText(
      /Reel 12, .*Reel 19, …$/,
    );
    await page.locator('[data-slot="alerts-show-older"]').click();
    await expect(severalOf(page, /reopened 10 tasks/)).toHaveCount(1);
    await expect(page.locator('[data-slot="notification-several"]')).toHaveCount(1);
    await expect(rows).toHaveCount(12);
    await expect(page.locator('[data-slot="alerts-show-older"]')).toHaveCount(0);
  });

  test("an Admin: what still waits for them has the hourglass, until they decide", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    const staff = person(info, "staff");
    const prefix = `Waits for the Admin ${info.project.name} `;
    await removeTasksTitled(prefix);
    await clearAlerts(admin);
    const staffId = await memberIdOf(staff);
    const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${prefix}reel`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 45), "18:00"),
      assignee_ids: [staffId],
      primary_owner_id: staffId,
      approving_admin_id: await memberIdOf(admin),
      stages: [],
    });
    await rpcAs(staff, PASSWORD, "task_acknowledge", { task_id: taskId });
    await rpcAs(staff, PASSWORD, "task_submit_done", { task_id: taskId });

    await signIn(page, admin, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    const alert = rowOf(page, `Done: ${prefix}reel`);
    await expect(alert.locator('[data-slot="waiting-sign"]')).toHaveText("Waiting");
    await rpcAs(admin, PASSWORD, "task_review", { task_id: taskId, decision: "approved" });
    await page.reload();
    await hydrated(page);
    await expect(alert).toBeVisible();
    await expect(alert.locator('[data-slot="waiting-sign"]')).toHaveCount(0);
    await removeTasksTitled(prefix);
  });

  test("the Crew: an alert keeps its whole text, line breaks included", async ({ page }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    const lines = ["First, the wide of the room.", "Then the hands.", "Then the plate."];
    const text = `${lines.join("\n")}\n${"Keep the window light on the left. ".repeat(12).trim()}`;
    await notify(staff, {
      kind: "task_comment",
      title: "Comment on Menu photos",
      body: `Asha Rao: ${text}`,
      link: "/tasks",
      minutesAgo: 2,
    });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    const body = rowOf(page, "Comment on Menu photos").locator('[data-slot="notification-body"]');
    expect((await body.innerText()).split("\n").slice(0, 3)).toEqual([
      `Asha Rao: ${lines[0]}`,
      ...lines.slice(1),
    ]);
    const cut = await body.evaluate((node) => node.scrollHeight - node.clientHeight);
    expect(cut, "nothing of it is cut off").toBeLessThanOrEqual(1);
    await expectNoHorizontalScroll(page);
  });

  test("Realtime: a row written before the live channel first joins still reaches the bell and the list", async ({
    page,
  }, info) => {
    // Found 2026-10-02 (5B): a notification Realtime had already passed on before the page's
    // channel first joined sent that page no event, so the bell kept the old count until the next
    // navigation. Here the page's join is held until a listener of the test's own has heard the
    // row (Realtime has dealt with it), which makes that gap certain.
    const staff = person(info, "staff");
    await clearAlerts(staff);
    const { apikey } = supabaseAuth();
    const signedIn = await fetch(`${supabaseAuth().url}/token?grant_type=password`, {
      method: "POST",
      headers: { apikey, "content-type": "application/json" },
      body: JSON.stringify({ email: staff, password: PASSWORD }),
    });
    expect(signedIn.ok).toBe(true);
    const token = ((await signedIn.json()) as { access_token: string }).access_token;
    const listener = createClient(HOLD_PROXY_URL, apikey, { accessToken: async () => token });
    await listener.realtime.setAuth();
    const heard: string[] = [];
    await new Promise<void>((resolve, reject) => {
      listener
        .channel(`join-gap-${info.project.name}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications" },
          (change) => heard.push((change.new as { title?: string }).title ?? ""),
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") resolve();
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
        });
    });

    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage(async (message) => {
        if (typeof message === "string" && message.includes('"phx_join"')) await released;
        server.send(message);
      });
    });
    try {
      await signIn(page, staff, PASSWORD);
      await page.goto("/notifications");
      await hydrated(page);
      await expect(page.locator('[data-slot="empty-state"]')).toContainText("Nothing yet");
      expect(await bellCount(page)).toBe(0);

      await notify(staff, { title: "Written before the join", link: "/leave" });
      await expect.poll(() => heard.includes("Written before the join")).toBe(true);
      release();
      await expect(page.locator("html")).toHaveAttribute("data-live", "on");
      await expect.poll(() => bellCount(page)).toBe(1);
      await expect(rowOf(page, "Written before the join")).toBeVisible();
    } finally {
      release();
      await listener.removeAllChannels();
      listener.realtime.disconnect();
    }
  });

  test("a task opened from its alert: the page's own read is no change, so it isn't read again at the first join; an alert that came meanwhile still is", async ({
    page,
  }, info) => {
    // Found 2026-12-22: an alert's page marks it read as it opens, mostly before the live channel
    // joins, so the count at the join differed from the page's by that read and the whole screen
    // was read again. The join is held here until the read is written, which makes that sure.
    const staff = person(info, "staff");
    const prefix = `Read before the join ${info.project.name} `;
    await removeTasksTitled(prefix);
    await clearAlerts(staff);
    const staffId = await memberIdOf(staff);
    const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${prefix}reel`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 45), "18:00"),
      assignee_ids: [staffId],
      primary_owner_id: staffId,
      approving_admin_id: null,
      stages: [],
    });
    await notify(staff, { title: "Leave approved", link: "/leave" });

    // Every read of this screen by the page itself, as it starts.
    await page.addInitScript(() => {
      const paths: string[] = [];
      (window as unknown as { screenReads: string[] }).screenReads = paths;
      const original = window.fetch;
      window.fetch = (input, init) => {
        const request = new Request(input, init);
        if (request.headers.get("rsc") === "1" && !request.headers.get("next-router-prefetch"))
          paths.push(new URL(request.url).pathname);
        return original(input, init);
      };
    });
    const screenReads = () =>
      page.evaluate(() => (window as unknown as { screenReads: string[] }).screenReads);
    let release = () => {};
    let released = Promise.resolve();
    const holdTheJoin = () => {
      released = new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage(async (message) => {
        if (typeof message === "string" && message.includes('"phx_join"')) await released;
        server.send(message);
      });
    });
    await signIn(page, staff, PASSWORD);

    try {
      holdTheJoin();
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await expect.poll(() => unreadOf(staff)).toBe(1);
      await expect.poll(() => bellCount(page)).toBe(1);
      release();
      await expect(page.locator("html")).toHaveAttribute("data-live", "on");
      // The join's own question about the count is answered, and a re-read would have started.
      await page.waitForTimeout(LIVE_REFRESH_DELAY_MS + 1_600);
      expect(await screenReads(), "nothing changed, so nothing is read again").toEqual([]);
      await expect.poll(() => bellCount(page)).toBe(1);

      // Again, and this time an alert comes between the page's read and the join.
      const about = await notify(staff, {
        title: "Changes requested",
        link: `/tasks/${taskId}`,
        entity: "tasks",
        entityId: taskId,
      });
      holdTheJoin();
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await expect
        .poll(() =>
          serviceSelect<{ read_at: string | null }>(
            `notifications?id=eq.${about}&select=read_at`,
          ).then(([row]) => row?.read_at ?? null),
        )
        .not.toBeNull();
      await notify(staff, { title: "Expense approved", link: "/leave" });
      release();
      await expect.poll(() => bellCount(page)).toBe(2);
      await expect.poll(screenReads).toContain(`/tasks/${taskId}`);
    } finally {
      release();
    }
    await removeTasksTitled(prefix);
  });

  test("Realtime through the hold proxy: a new row and a read on another device reach the open screen, no reload", async ({
    page,
  }, info) => {
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    // The browser's Realtime socket goes to the build's Supabase URL: the hold proxy.
    await expect(page.locator("html")).toHaveAttribute("data-live", "on");
    await page.evaluate(() => {
      (window as unknown as { stayed?: boolean }).stayed = true;
    });

    const id = await notify(staff, { title: "Changes requested on Reel 4", link: "/tasks" });
    await expect(rowOf(page, "Changes requested on Reel 4")).toBeVisible();
    await expect(rowOf(page, "Changes requested on Reel 4")).toHaveAttribute("data-unread", "true");
    await expect.poll(() => bellCount(page)).toBe(1);

    // Read on another device: the receipt is an UPDATE event.
    await serviceUpdate(`notifications?id=eq.${id}`, { read_at: systemClock().toISOString() });
    await expect(rowOf(page, "Changes requested on Reel 4")).not.toHaveAttribute("data-unread");
    await expect.poll(() => bellCount(page)).toBe(0);

    expect(
      await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed),
      "the page was never reloaded",
    ).toBe(true);
  });

  test("Realtime waits for a pending move: a row that arrives mid-navigation re-reads the new screen once it is in, never during the move", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the phone's move, at 375 and 430 (X5, 2026-11-11)");
    // X5 (loading-screens:939): a re-read of the screen that lands during a move empties the
    // router's prefetches under it. The live bell's guard (`liveRefreshWaits`, `navigating`)
    // keeps its re-read until the move is done, and never drops it. Every screen fetch is logged
    // in the page as it starts, with whether a move was pending then: nothing here is timed.
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await page.addInitScript(() => {
      const log: { path: string; pending: boolean }[] = [];
      (window as unknown as { screenFetches: typeof log }).screenFetches = log;
      const original = window.fetch;
      window.fetch = (input, init) => {
        const request = new Request(input, init);
        if (request.headers.get("rsc") === "1" && !request.headers.get("next-router-prefetch"))
          log.push({
            path: new URL(request.url).pathname,
            pending: document.documentElement.hasAttribute("data-nav-pending"),
          });
        return original(input, init);
      };
    });
    // The row's event, as the page receives it: forwarded by the test, so it knows when.
    let heard = false;
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
      const server = socket.connectToServer();
      server.onMessage((message) => {
        socket.send(message);
        if (typeof message === "string" && message.includes('"postgres_changes"')) heard = true;
      });
    });
    await page.clock.install();
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-live", "on");

    // No prefetch of the destination: with its loading screen in hand the move would count as
    // arrived at once (`navigationDone`: moved, a skeleton up), and the row would come after it.
    await page.route("**/leave?*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );
    const held = await holdNextRefresh(page, "/leave");
    try {
      await page.evaluate(() =>
        (
          window as unknown as { next: { router: { push: (href: string) => void } } }
        ).next.router.push("/leave"),
      );
      await held.held;
      await notify(staff, { title: "Arrived during the move", link: "/leave" });
      await expect.poll(() => heard).toBe(true);
      // The live re-read's own timer and a retry, on the page's clock, three times over with a
      // round trip to the page before each: a frame the page handles late still has its timer
      // run here, while the move is held.
      for (let round = 0; round < 3; round += 1) {
        await page.evaluate(() => undefined);
        await page.clock.runFor(LIVE_REFRESH_DELAY_MS + LIVE_REFRESH_RETRY_MS);
      }
      // Unguarded, the re-read goes out now, with the move still pending (found with the check
      // off). NavProgress may end the move before its answer (the address changed, no loading
      // screen to show): a re-read after that is allowed, one during it never is.
      const during = await page.evaluate(
        () =>
          (window as unknown as { screenFetches: { path: string; pending: boolean }[] })
            .screenFetches,
      );
      expect(during[0], "the move's own fetch, first").toEqual({ path: "/leave", pending: true });
      expect(
        during.slice(1).filter((entry) => entry.pending),
        "no re-read starts while the move is pending",
      ).toEqual([]);
    } finally {
      held.release();
    }
    await expect(page.locator("html")).not.toHaveAttribute("data-nav-pending");
    await expectSettled(page);
    // Kept, not dropped: the next retry re-reads the new screen, with no move pending.
    await page.clock.runFor(LIVE_REFRESH_RETRY_MS);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as { screenFetches: { path: string; pending: boolean }[] }
          ).screenFetches.filter((entry, index) => index > 0 && !entry.pending),
        ),
      )
      .not.toEqual([]);
    await expect.poll(() => bellCount(page)).toBe(1);
  });

  test("Realtime sends a member their own rows only (RLS), with no filter of their own", async ({}, info) => {
    const staff = person(info, "staff");
    const admin = person(info, "admin");
    await clearAlerts(staff);
    await clearAlerts(admin);
    const { apikey } = supabaseAuth();
    const tokenOf = async (email: string) => {
      const answer = await fetch(`${supabaseAuth().url}/token?grant_type=password`, {
        method: "POST",
        headers: { apikey, "content-type": "application/json" },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
      expect(answer.ok, `sign-in for ${email}`).toBe(true);
      return ((await answer.json()) as { access_token: string }).access_token;
    };
    type Heard = { recipient: string | null; title: string | null };
    const listen = async (email: string | null) => {
      const token = email ? await tokenOf(email) : null;
      // Through the hold proxy, as the browser connects; no `recipient_id` filter: only RLS.
      // Signed out (`null`): the publishable key alone, as anyone could connect.
      const client = token
        ? createClient(HOLD_PROXY_URL, apikey, { accessToken: async () => token })
        : createClient(HOLD_PROXY_URL, apikey);
      if (token) await client.realtime.setAuth();
      const heard: Heard[] = [];
      const hear = (record: unknown) => {
        const row = record as { recipient_id?: string; title?: string };
        heard.push({ recipient: row.recipient_id ?? null, title: row.title ?? null });
      };
      await new Promise<void>((resolve, reject) => {
        client
          .channel(`isolation-${email ?? "anon"}-${info.project.name}`)
          // Inserts and read receipts: what the app listens for. (A DELETE is not checked
          // against RLS by Realtime and carries the id alone; notifications are never deleted
          // outside the local fixtures, DATA-MODEL §9.)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "notifications" },
            (change) => hear(change.new),
          )
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "notifications" },
            (change) => hear(change.new),
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") resolve();
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
          });
      });
      return { client, heard };
    };
    const staffId = await memberIdOf(staff);
    const adminId = await memberIdOf(admin);
    const staffSide = await listen(staff);
    const adminSide = await listen(admin);
    const outsider = await listen(null);
    const forAdmin = `For the Admin only (${info.project.name})`;
    const forStaff = `For Staff only (${info.project.name})`;
    try {
      await notify(admin, { title: forAdmin });
      await notify(staff, { title: forStaff });
      await expect.poll(() => staffSide.heard.map((event) => event.title)).toContain(forStaff);
      await expect.poll(() => adminSide.heard.map((event) => event.title)).toContain(forAdmin);
      // Nothing else arrives late.
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      // Other specs may tell this Admin about a suggestion meanwhile: every row heard is theirs.
      expect(staffSide.heard.filter((event) => event.recipient !== staffId)).toEqual([]);
      expect(adminSide.heard.filter((event) => event.recipient !== adminId)).toEqual([]);
      expect(staffSide.heard.map((event) => event.title)).not.toContain(forAdmin);
      expect(adminSide.heard.map((event) => event.title)).not.toContain(forStaff);
      // Someone signed out hears at most that a change happened, never a row.
      expect(
        outsider.heard.every((event) => event.recipient === null && event.title === null),
      ).toBe(true);
    } finally {
      await staffSide.client.removeAllChannels();
      await adminSide.client.removeAllChannels();
      await outsider.client.removeAllChannels();
    }
  });

  test("Admin: the bell carries the count; opening a record reads its rows", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    const staffId = await memberIdOf(person(info, "staff"));
    await clearAlerts(admin);
    const about = await notify(admin, {
      title: "You now coordinate someone",
      link: `/people/${staffId}`,
      entity: "members",
      entityId: staffId,
    });
    await signIn(page, admin, PASSWORD);
    await page.goto("/today");
    await hydrated(page);
    // Other specs may tell every Admin about a suggestion meanwhile: the bell follows the rows.
    await expect.poll(async () => (await bellCount(page)) === (await unreadOf(admin))).toBe(true);
    expect(await bellCount(page)).toBeGreaterThan(0);

    await page.goto(`/people/${staffId}`);
    await expect
      .poll(
        async () => {
          const [row] = await serviceSelect<{ read_at: string | null }>(
            `notifications?id=eq.${about}&select=read_at`,
          );
          return row?.read_at ?? null;
        },
        { message: "opening the person reads the row about them" },
      )
      .not.toBeNull();
  });

  test("large text: the history fits at 130% and 200%", async ({ page, isMobile }, info) => {
    test.skip(!isMobile, "large system text is a phone rule");
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, {
      title: "Your comp leave on Thursday 1 October was cancelled because it is now a holiday",
      body: "The credit is back. Choose another day from Attendance & leave when you want it.",
      link: "/leave",
    });
    await notify(staff, { title: "Done", minutesAgo: 60 * 24 * 400 });
    await signIn(page, staff, PASSWORD);
    await page.goto("/notifications");
    await hydrated(page);
    for (const scale of [100, 130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      await expectNoHorizontalScroll(page);
    }
  });

  test("installed, Staff: the title bar's bell, a row, back to its page's parent, then Alerts, then My Day", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "installed-mode back is a phone rule");
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "Claim paid", link: "/leave/expenses" });
    await runInstalled(page);
    await signIn(page, staff, PASSWORD);
    await page.goto("/my-day");
    await hydrated(page);
    // The Crew's Alerts is the title bar's bell since 5B decision 1.
    await page.locator('[data-slot="header-bell"]:visible').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await hydrated(page);
    await rowOf(page, "Claim paid").getByRole("link").click();
    await expect(page).toHaveURL(/\/leave\/expenses$/);
    await expectBackStack(page, [
      { url: /\/me$/ },
      { url: /\/notifications$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("installed, Staff: All | Unread never adds history; one back leaves Alerts", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "installed-mode back is a phone rule");
    const staff = person(info, "staff");
    await clearAlerts(staff);
    await notify(staff, { title: "Claim paid", link: "/leave/expenses" });
    await runInstalled(page);
    await signIn(page, staff, PASSWORD);
    await page.goto("/my-day");
    await hydrated(page);
    // The Crew's Alerts is the title bar's bell since 5B decision 1.
    await page.locator('[data-slot="header-bell"]:visible').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await hydrated(page);
    const filter = page.getByRole("navigation", { name: "Show alerts" });
    for (const [name, url] of [
      ["Unread 1", /\/notifications\?show=unread$/],
      ["All", /\/notifications$/],
      ["Unread 1", /\/notifications\?show=unread$/],
    ] as const) {
      await filter.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(url);
    }
    await expectBackStack(page, [{ url: /\/my-day$/ }]);
  });

  test("installed, Admin: opening one person's line adds nothing to Back", async ({
    page,
  }, info) => {
    const admin = person(info, "admin");
    await clearAlerts(admin);
    const staffId = await memberIdOf(person(info, "staff"));
    for (const title of ["Reel one", "Reel two"]) {
      await notify(admin, { kind: "task_reopened", title: `Reopened: ${title}`, actorId: staffId });
    }
    await runInstalled(page);
    await signIn(page, admin, PASSWORD);
    await page.goto("/today");
    await page.goto("/notifications");
    await hydrated(page);
    await severalOf(page, /reopened 2 tasks/)
      .getByRole("button")
      .click();
    await expect(page.locator('[data-slot="notification-row"]')).toHaveCount(2);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("installed, Admin: the title bar's bell, a row, and back the same way", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "installed-mode back is a phone rule");
    const admin = person(info, "admin");
    const staffId = await memberIdOf(person(info, "staff"));
    await clearAlerts(admin);
    await notify(admin, {
      title: "A freelancer has no coordinator",
      link: `/people/${staffId}`,
    });
    await runInstalled(page);
    await signIn(page, admin, PASSWORD);
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="header-bell"]:visible').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await hydrated(page);
    await rowOf(page, "A freelancer has no coordinator").getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/people/${staffId}$`));
    await expectBackStack(page, [
      { url: /\/people$/ },
      { url: /\/notifications$/ },
      { url: /\/today$/ },
    ]);
  });
});
