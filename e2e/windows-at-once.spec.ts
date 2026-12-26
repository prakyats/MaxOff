import type { Page, Request } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { nextStartable } from "../src/modules/client-work/domain/periods";
import { expect, test } from "./fixtures";
import {
  expectSettled,
  holdNextRefresh,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  removeClientFixture,
  removeFixturePerson,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * A window behind a ⋯ is there as soon as its code is (the owner's walk, 24 Dec 2026). After "Edit task" the menu
 * went and for 350 ms nothing was on the screen: React held the window back until 300 ms after its empty loading
 * boundary, its code long there (`core/ui/lazy/tap-part.tsx`).
 *
 * A stopwatch would turn red on a slow machine, so the clock is taken away instead: from the tap on, no timer of the
 * page runs. A window that waits for one never comes; one that doesn't comes all the same. How long the tap took is
 * in the report.
 */
const { owner, admin } = USERS;

test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });
test.beforeEach(({}, info) => {
  test.skip(info.project.name === "mobile-lg", "a laptop and 375 px cover it");
});

type Held = { __hold?: boolean; __came?: { tap: number; window: number | null } };

async function open(page: Page, path: string): Promise<void> {
  await page.addInitScript(() => {
    const real = window.setTimeout;
    window.setTimeout = ((run: TimerHandler, wait = 0, ...rest: unknown[]) =>
      (window as Held).__hold && wait >= 16 ? 0 : real(run, wait, ...rest)) as typeof setTimeout;
  });
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await page.waitForLoadState("networkidle");
}

/** No timer of the page runs from here on, and the next tap and the window after it are timed. */
async function hold(page: Page): Promise<void> {
  await page.evaluate(() => {
    const held = window as Held;
    held.__hold = true;
    const windows = () => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length;
    const before = windows();
    const onTap = () => {
      const came: Held["__came"] = (held.__came = { tap: performance.now(), window: null });
      const look = () => {
        if (windows() > before) came.window = performance.now();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    addEventListener("click", onTap, { capture: true, once: true });
  });
}

/**
 * Opens the ⋯, reads it for a moment, then takes the page's timers away and picks `line`. `asked`: what else the page
 * asks for is there (never, while a test holds a request).
 */
async function pick(
  page: Page,
  more: string | RegExp,
  line: string,
  asked = () => page.waitForLoadState("networkidle"),
): Promise<void> {
  const opener =
    more === "item-more"
      ? page.locator('[data-slot="item-more"]')
      : page.getByRole("button", { name: more }).first();
  await opener.click();
  const item = page.getByRole("menuitem", { name: line, exact: true });
  await expect(item).toBeVisible();
  await asked();
  await hold(page);
  await item.click();
}

async function task(title: string): Promise<string> {
  const crew = await memberIdOf(USERS.staff.email);
  return rpcAs<string>(owner.email, owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
    assignee_ids: [crew],
    primary_owner_id: crew,
    approving_admin_id: null,
  });
}
const cancel = (id: string) =>
  rpcAs(owner.email, owner.password, "task_cancel", { task_id: id, reason: "A test's" });

test("each window behind a ⋯ comes without waiting for a timer", async ({ page }, info) => {
  test.slow();
  const client = `At once ${info.project.name}`;
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const { id: clientId } = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: client,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: clientId });
  const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "At once reels",
    recurrence: "monthly",
    stages: ["Script", "Shoot"],
    items: ["Reel 1"],
  });
  const [item] = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${project}&select=id`,
  );
  const taskId = await task(client);
  const person = `/people/${await memberIdOf(USERS.staff.email)}`;
  const work = `/clients/${clientId}/projects/${project}`;

  for (const [path, more, line, name] of [
    [`/tasks/${taskId}`, "Task actions", "Edit task", "Edit task"],
    [`/tasks/${taskId}`, "Task actions", "Add a stage", "Add a stage"],
    [`/tasks/${taskId}`, "Task actions", "Change approver", "Change approver"],
    [person, /^Actions for /, "Change sign-in email", /^Change the sign-in for /],
    [person, /^Actions for /, "Deactivate", /^Deactivate /],
    [`/clients/${clientId}`, /^Actions for /, "Change who runs it", /^Change who runs /],
    [work, /^Actions for /, "Edit details", "Edit details"],
    [`${work}?item=${item!.id}`, "item-more", "Save as template", "Save as template"],
  ] as const) {
    await test.step(`${line} (${path.split("/")[1]})`, async () => {
      await open(page, path);
      await pick(page, more, line);
      // Soft: each window is looked at, also when one before it doesn't come.
      const box = page.getByRole("dialog", { name }).or(page.getByRole("alertdialog", { name }));
      await expect.soft(box).toBeVisible();
      const came = await page.evaluate(() => (window as Held).__came);
      info.annotations.push({
        type: "tap to window",
        description: `${line}: ${Math.round((came?.window ?? NaN) - (came?.tap ?? 0))} ms`,
      });
    });
  }
  await test.step("New project (the pointer or the keyboard on its button asks for it)", async () => {
    await open(page, `/clients/${clientId}`);
    const button = page.getByRole("button", { name: "New project" });
    await button.focus();
    await page.waitForLoadState("networkidle");
    await hold(page);
    await button.click();
    await expect.soft(page.getByRole("dialog", { name: /^New project/ })).toBeVisible();
    const came = await page.evaluate(() => (window as Held).__came);
    info.annotations.push({
      type: "tap to window",
      description: `New project: ${Math.round((came?.window ?? NaN) - (came?.tap ?? 0))} ms`,
    });
  });
  await cancel(taskId);
  await removeClientFixture(client);
});

/** The lines of a ⋯ that open no window: they act at once, change the page, or answer in the list. */
const NO_WINDOW =
  /^(Edit|Select deliverables|Copy schedule as text|Another revision round|Move up|Move down)$/;

/**
 * On a real line the first opening left the screen empty for 0.3 to 0.4 s: the window's code was asked for by the tap
 * (the owner's walk, 24 Dec 2026). Counted, not timed: with the ⋯ opened once, no line's tap asks for a script.
 */
async function noTapFetches(
  page: Page,
  path: string,
  more: string | RegExp,
  windows: readonly string[],
  /** This one's lines, first in its ⋯, that open no window here though they do elsewhere. */
  inPlace: readonly string[] = [],
): Promise<void> {
  // Only its own requests count: a live update from whatever runs beside it reads the screen again, and its links'
  // files come ahead with that.
  await withoutLiveUpdates(page);
  // The menu's pages are read ahead, with their files, after the page stands and again half a second after an
  // action (Copy invite link): over before a tap is counted, or the tap is told for them (25 Dec 2026).
  let last = 0;
  const reading = new Set<Request>();
  page.on("request", (request) => {
    if (request.resourceType() !== "fetch") return;
    reading.add(request);
    last = performance.now();
  });
  for (const over of ["requestfinished", "requestfailed"] as const) {
    page.on(over as "requestfinished", (request) => {
      if (reading.delete(request)) last = performance.now();
    });
  }
  const quiet = () =>
    expect
      .poll(() => reading.size === 0 && performance.now() - last > 700, {
        message: "nothing is being read ahead",
        timeout: 10_000,
      })
      .toBe(true);
  await open(page, path);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") asked.push(new URL(request.url()).pathname);
  });
  const opener =
    more === "item-more"
      ? page.locator('[data-slot="item-more"]')
      : page.getByRole("button", { name: more }).first();
  const under = await page.locator('[role="dialog"], [role="alertdialog"]').count();
  await quiet();
  await opener.click();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  // A new line is a new window to make ready: it belongs in the list, or in `NO_WINDOW`.
  const lines = (await page.getByRole("menuitem").allInnerTexts()).map((line) => line.trim());
  expect(lines.filter((line) => !NO_WINDOW.test(line))).toEqual([...inPlace, ...windows]);
  for (const [at, line] of windows.entries()) {
    await test.step(line, async () => {
      if (at > 0) {
        await quiet();
        await opener.click();
      }
      const target = page.getByRole("menuitem", { name: line, exact: true });
      await expect(target).toBeVisible();
      asked.length = 0;
      await target.click();
      const box = page.locator('[role="dialog"], [role="alertdialog"]').nth(under);
      await expect(box).toBeVisible();
      expect.soft(asked, `${line}: files its tap asked for`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(box).toBeHidden();
      // Faster than a person can be: a ⋯ pressed while its last menu still fades (100 ms) shuts again.
      await expect(page.locator('[role="menu"]')).toHaveCount(0);
    });
  }
}

test("no line's first tap fetches a file: a task's ⋯", async ({ page }, info) => {
  const taskId = await task(`Ahead ${info.project.name}`);
  await noTapFetches(page, `/tasks/${taskId}`, "Task actions", [
    "Edit task",
    "Add a stage",
    "Change approver",
    "Put on hold…",
    "Cancel task",
  ]);
  await cancel(taskId);
});

test("no line's first tap fetches a file: a person's ⋯", async ({ page }, info) => {
  const invited = `ahead-${info.project.name}@maxoff.local`;
  const person = await inviteFixturePerson(invited, `Ahead ${info.project.name}`);
  const [freelancer] = await serviceSelect<{ id: string }>(
    `members?full_name=eq.Test List Freelancer (${info.project.name})&select=id`,
  );
  const more = /^Actions for /;
  await noTapFetches(page, `/people/${await memberIdOf(USERS.staff.email)}`, more, [
    "Change sign-in email",
    "Deactivate",
  ]);
  await noTapFetches(page, `/people/${person.id}`, more, [
    "Change sign-in email",
    "Copy invite link",
    "Revoke invite",
  ]);
  await noTapFetches(page, `/people/${freelancer!.id}`, more, [
    "Change coordinator",
    "Invite as employee",
    "Deactivate",
  ]);
  await removeFixturePerson(invited);
});

test("no line's first tap fetches a file: a client's, a project's and a deliverable's ⋯", async ({
  page,
}, info) => {
  test.slow();
  const client = `Ahead ${info.project.name}`;
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const { id: clientId } = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: client,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: clientId });
  const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "Ahead reels",
    recurrence: "monthly",
    // Long enough to be offered in groups.
    stages: ["Script", "Shoot", "Edit", "Sound", "Colour", "Captions", "Review", "Export", "Post"],
    items: ["Reel 1"],
  });
  const [item] = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${project}&select=id`,
  );
  const work = `/clients/${clientId}/projects/${project}`;
  await noTapFetches(
    page,
    `/clients/${clientId}`,
    /^Actions for /,
    ["Change who runs it", "Pause", "Close"],
    ["Edit details"],
  );
  // In a month's last week the next month can be started ahead of time, from this ⋯ too.
  const next = nextStartable("monthly", todayIST(), []);
  await noTapFetches(page, work, /^Actions for /, [
    "Add deliverable",
    "Edit details",
    "Default stages",
    "Deliverables list",
    ...(next === null ? [] : [`Start ${next.label}`]),
    "Save as template",
    "Put on hold…",
    "Complete project",
    "Cancel project…",
  ]);
  await noTapFetches(page, `${work}?item=${item!.id}`, "item-more", [
    "Mark done…",
    "Edit stages",
    "Group stages…",
    "Save as template",
  ]);
  await removeClientFixture(client);
});

test("a mouse that reaches a ⋯ has its windows' code asked for, before it opens", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "a mouse's");
  const taskId = await task("Ahead of the click");
  const person = `/people/${await memberIdOf(USERS.staff.email)}`;
  for (const [path, more, line] of [
    [`/tasks/${taskId}`, "Task actions", "Change approver"],
    [person, /^Actions for /, "Change sign-in email"],
  ] as const) {
    await open(page, path);
    let asked = 0;
    const count = (request: { resourceType: () => string }) => {
      if (request.resourceType() === "script") asked += 1;
    };
    page.on("request", count);
    const opener = page.getByRole("button", { name: more }).first();
    await opener.hover();
    await expect.poll(() => asked, "asked for as the mouse is there").toBeGreaterThan(0);
    await expect(page.getByRole("menu")).toHaveCount(0);
    // Asked for once: nothing more with the click, nor with the line.
    asked = 0;
    await opener.click();
    await page.getByRole("menuitem", { name: line, exact: true }).click();
    await expect(page.getByRole("dialog").or(page.getByRole("alertdialog"))).toBeVisible();
    expect(asked, `${line}: files asked for by the clicks`).toBe(0);
    page.off("request", count);
  }
  await cancel(taskId);
});

test("Edit comes also while the page is being read again", async ({ page }, info) => {
  // The page is read again on coming back to it and with each new alert. React draws every transition under way
  // together, so a window drawn in one stood back until the server had answered (found by a reader, 24 Dec 2026).
  const taskId = await task(`At once again ${info.project.name}`);
  const path = `/tasks/${taskId}`;
  await open(page, path);
  // Its code and the day's answer come with the ⋯ the first time: they are here before the re-read is held.
  await page.getByRole("button", { name: "Task actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await expect(page.getByRole("menu")).toHaveCount(0);

  const again = await holdNextRefresh(page, path);
  try {
    await page.evaluate(() =>
      (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh(),
    );
    await again.held;
    await pick(page, "Task actions", "Edit task", () => Promise.resolve());
    await expect(page.getByRole("dialog", { name: "Edit task" })).toBeVisible();
  } finally {
    again.release();
  }
  await cancel(taskId);
});

test("a window whose code can't be had says so on the page, as before", async ({ page }, info) => {
  const taskId = await task(`At once lost ${info.project.name}`);
  const more = page.getByRole("button", { name: "Task actions" });
  const line = page.getByRole("menuitem", { name: "Add a stage" });
  // One route for the whole test, with a switch inside: other parts are on their way when the code is back, and
  // taking the route away can hold one of them for ever (`must-know.md`).
  let lost = false;
  await page.route("**/_next/static/chunks/**", (route) =>
    lost ? route.abort() : route.fallback(),
  );
  // Lost while the ⋯ asked for it, and back by the tap: the tap asks again.
  await open(page, `/tasks/${taskId}`);
  lost = true;
  await more.click();
  await expect(line).toBeVisible();
  lost = false;
  await line.click();
  await expect(page.getByRole("dialog", { name: "Add a stage" })).toBeVisible();
  // Lost for good.
  await open(page, `/tasks/${taskId}`);
  lost = true;
  await more.click();
  await line.click();
  await expect(page.getByRole("button", { name: "Reload" }).first()).toBeVisible();
  lost = false;
  await cancel(taskId);
});
