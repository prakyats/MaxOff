import { type Locator, type Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, formatIST, istInstant, systemClock, todayIST } from "../src/core/time";

import {
  acceptFixtureInvite,
  calendarReady,
  animationsSettled,
  dockTop,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  pageHeader,
  pageLive,
  removeClientFixture,
  removeFixturePerson,
  removeTasksTitled,
  rpcAs,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  USERS,
  openThresholdGroups,
} from "./helpers";

/**
 * The mobile standard (ARCHITECTURE §14.1, task 1.5). Runs in the `mobile` project at **375px**
 * and the `mobile-lg` project at **430px**, because the rules are about a layout fitting, and
 * the two phone sizes are where it stops fitting.
 *
 * These are shell-level rules every screen inherits, so a failure here is a failure of the
 * foundation, not of one page. Screens built in later phases join the sweeps below by being
 * added to `SCREENS`.
 */

/** 44 x 44 px, the minimum touch target. */
const TARGET = 44;

/**
 * The bottom edge of a locator, in viewport coordinates, once it has stopped moving. Sheets
 * slide in, so a box read the instant they become visible is still mid-animation — measuring
 * that once produced a 9px "overflow" that did not exist.
 */
async function settledBottom(locator: Locator): Promise<number> {
  let previous = Number.NaN;
  await expect
    .poll(
      async () => {
        const box = await locator.boundingBox();
        const bottom = Math.round((box?.y ?? 0) + (box?.height ?? 0));
        const settled = bottom === previous;
        previous = bottom;
        return settled;
      },
      { message: "the sheet finishes animating" },
    )
    .toBe(true);
  return previous;
}
/** 16px, below which iOS Safari zooms the page on focus and never zooms back. */
const MIN_INPUT_FONT = 16;

test.describe.configure({ mode: "parallel" });

/**
 * Every control you can actually tap is at least 44 x 44. Inline text links are excluded: they
 * are prose, not targets, and §14.1 lists "icon buttons, table row actions and nav items".
 */
async function expectTouchTargets(page: Page): Promise<void> {
  const small = await page.evaluate((min) => {
    const selector =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        // Inline links inside a paragraph, and the skip link, are not touch targets.
        if (style.display === "inline") return false;
        if (el.dataset.variant === "link") return false;
        const box = el.getBoundingClientRect();
        // Screen-reader-only elements (the skip link) are clipped to 1px and are a keyboard
        // affordance, not something anyone taps.
        if (box.width <= 1 && box.height <= 1) return false;
        if (box.width === 0 || box.height === 0) return false;
        if (box.width >= min && box.height >= min) return false;
        // A 16px checkbox inside a 44px label is reached by tapping the label, which is the
        // whole target. What matters is the area a thumb can hit, not the painted box.
        const label = el.closest("label");
        if (label) {
          const outer = label.getBoundingClientRect();
          if (outer.width >= min && outer.height >= min) return false;
        }
        // A row's stretched opener (`ListRow`): its absolute ::after covers the row, so the row's
        // box is the target, not the text's.
        const after = getComputedStyle(el, "::after");
        if (after.content !== "none" && after.position === "absolute") {
          const host = el.offsetParent?.getBoundingClientRect();
          if (host && host.width >= min && host.height >= min) return false;
        }
        return true;
      })
      .slice(0, 8)
      .map((el) => {
        const box = el.getBoundingClientRect();
        const name = el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 24) ?? "";
        return `${el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`;
      });
  }, TARGET);
  expect(small, `every tappable control is at least ${TARGET}px`).toEqual([]);
}

/** Every text entry is at least 16px, or iOS zooms in on focus and never comes back. */
async function expectNoZoomOnFocus(page: Page): Promise<void> {
  const small = await page.evaluate((min) => {
    const selector =
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((el) => el.getBoundingClientRect().height > 0)
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < min)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}[name=${el.getAttribute("name")}] ${getComputedStyle(el).fontSize}`,
      );
  }, MIN_INPUT_FONT);
  expect(small, `every input is at least ${MIN_INPUT_FONT}px`).toEqual([]);
}

/** The screens that exist after phase 1, with the role that may open each. */
const SCREENS = [
  { path: "/people", role: "owner" },
  { path: "/settings", role: "owner" },
  { path: "/settings/company", role: "owner" },
  { path: "/settings/days-off", role: "owner" },
  { path: "/settings/thresholds", role: "owner" },
  { path: "/settings/job-titles", role: "owner" },
  { path: "/settings/custom-fields", role: "owner" },
  { path: "/settings/expenses", role: "owner" },
  { path: "/reports", role: "owner" },
  { path: "/reports/month", role: "owner" },
  // 6.5: the end-of-day reports, the list and today's live report.
  { path: "/reports/end-of-day", role: "owner" },
  { path: `/reports/end-of-day/${todayIST()}`, role: "owner" },
  // v3.0: the Owner's People (week and month, the month with attendance), Where work is stuck
  // (v3.3, was Stage durations) and Client work.
  { path: "/reports/people", role: "owner" },
  { path: "/reports/people?period=month", role: "owner" },
  { path: "/reports/people?period=month&all=1", role: "owner" },
  { path: "/reports/stages", role: "owner" },
  { path: "/reports/speed", role: "owner" },
  { path: "/reports/client-work", role: "owner" },
  // 6.4: the calendar, every role.
  { path: "/calendar", role: "owner" },
  { path: "/calendar", role: "admin" },
  { path: "/calendar", role: "staff" },
  { path: "/me", role: "staff" },
  { path: "/me", role: "admin" },
  { path: "/me", role: "owner" },
  // PP-crew-3 (V5b): the no-access page under its standard header.
  { path: "/forbidden", role: "staff" },
  { path: "/leave", role: "staff" },
  { path: "/leave/extra-work", role: "staff" },
  { path: "/leave/expenses", role: "staff" },
  { path: "/leave/expenses", role: "admin" },
  { path: "/my-day", role: "staff" },
  { path: "/today", role: "admin" },
  { path: "/clients", role: "owner" },
  { path: "/clients", role: "admin" },
  // 4.5: the Tasks tab per role, the full list and an Admin's Approvals.
  { path: "/tasks", role: "owner" },
  { path: "/tasks", role: "admin" },
  { path: "/tasks", role: "staff" },
  { path: "/tasks/all", role: "owner" },
  { path: "/tasks/all", role: "staff" },
  { path: "/approvals", role: "admin" },
  // 4C: suggested tasks for each role, the Owner's task settings and an Admin's templates.
  { path: "/tasks/requests", role: "owner" },
  { path: "/tasks/requests", role: "admin" },
  { path: "/tasks/requests", role: "staff" },
  { path: "/settings/task-types", role: "owner" },
  { path: "/settings/templates", role: "owner" },
  { path: "/settings/templates", role: "admin" },
  // 5.1: Alerts, every role.
  { path: "/notifications", role: "owner" },
  { path: "/notifications", role: "admin" },
  { path: "/notifications", role: "staff" },
  // 6A: the Owner's Today and its full board, the Admin's work report.
  { path: "/today", role: "owner" },
  { path: "/today/people", role: "owner" },
  { path: "/reports", role: "admin" },
] as const;

for (const role of ["owner", "admin", "staff"] as const) {
  const screens = SCREENS.filter((screen) => screen.role === role);
  if (screens.length === 0) continue;

  test.describe(`${role} screens meet the mobile standard`, () => {
    test.use({ storageState: storageStateFor(role) });

    for (const { path } of screens) {
      test(`${path}: no sideways scroll, 44px targets, 16px inputs`, async ({ page }) => {
        await page.goto(path);
        await expectSettled(page);
        await expectNoHorizontalScroll(page);
        await expectTouchTargets(page);
        await expectNoZoomOnFocus(page);
      });
    }
  });
}

/**
 * The phone's own text size (§14.2 i, 2.7b). The installed Android app does not zoom; it follows
 * the system font size instead, so every screen has to survive it: at 130% (a common setting)
 * and 200% (Android's largest), nothing scrolls sideways or sits past the edge (the bottom bar
 * included), and a line that is cut short still shows a readable part of itself. Scaling the
 * root font is the stand-in: every size here is rem, as Chrome's text scaling scales it. The
 * device check at the S23's largest font size is the real proof.
 */
const LARGE_TEXT_SCREENS = {
  owner: [
    "/today",
    "/approvals",
    "/people",
    "/settings",
    "/settings/job-titles",
    "/settings/custom-fields",
    "/settings/expenses",
    "/reports",
    "/reports/month",
    "/reports/exports",
    "/me",
    "/clients",
    "/tasks",
    "/tasks/all",
    // 4C: suggested tasks and the Owner's two task settings.
    "/tasks/requests",
    "/settings/task-types",
    "/settings/templates",
    // 5.1: Alerts.
    "/notifications",
    // 6.2: the full board one tap under Today.
    "/today/people",
    // 6.4 the calendar; 6.5 the end-of-day reports.
    "/calendar",
    "/reports/end-of-day",
    `/reports/end-of-day/${todayIST()}`,
    // 7B: client work.
    "/clients/items",
    "/clients/items/decide",
    // v3.0: the Owner's reports.
    "/reports/people?period=month",
    "/reports/people?period=month&all=1",
    "/reports/stages",
    "/reports/speed",
    "/reports/client-work",
  ],
  admin: [
    "/today",
    // 7B: client work.
    "/clients/items",
    "/clients/items/decide",
    // 6.3: the work report.
    "/reports",
    "/leave",
    "/leave/attendance",
    "/leave/extra-work",
    "/leave/expenses",
    "/me",
    "/clients",
    "/tasks",
    "/tasks/all",
    "/tasks/requests",
    "/approvals",
    "/settings/templates",
    "/notifications",
  ],
  staff: [
    "/my-day",
    "/leave",
    "/leave/attendance",
    "/leave/extra-work",
    "/leave/expenses",
    "/me",
    "/tasks",
    "/tasks/all",
    "/tasks/requests",
    "/notifications",
  ],
} as const;

/** The narrowest an ellipsis may cut a line to and still say what it is. */
const MIN_TRUNCATED_WIDTH = 64;

/**
 * A cut-short line keeps `MIN_TRUNCATED_WIDTH`. **Except inside a calendar day's box** (6.4b; the
 * owner's preview review, 2026-10-08): a box is a seventh of the phone's width, and every strip,
 * count and leave bar in it is one line ellipsised by design; there a cut-short line must still
 * show a character beside its ellipsis (at least its own font size wide) and never reach past the
 * box it sits in.
 */
async function expectReadableTruncation(page: Page): Promise<void> {
  const squeezed = await page.evaluate(
    (min) =>
      [...document.querySelectorAll<HTMLElement>("body *")]
        .filter((el) => {
          const style = getComputedStyle(el);
          if (
            style.textOverflow !== "ellipsis" ||
            el.scrollWidth <= el.clientWidth + 1 ||
            el.clientWidth <= 1
          ) {
            return false;
          }
          const box = el.closest<HTMLElement>('[data-slot="calendar-day"]');
          if (box) {
            const inside = el.getBoundingClientRect();
            const outer = box.getBoundingClientRect();
            const sideways = el.dataset.slot === "calendar-leave-bar" ? 8 : 1;
            return (
              el.clientWidth < parseFloat(style.fontSize) ||
              inside.left < outer.left - sideways ||
              inside.right > outer.right + sideways
            );
          }
          return el.clientWidth < min;
        })
        .slice(0, 5)
        .map((el) => `"${el.textContent?.trim().slice(0, 24)}" ${el.clientWidth}px`),
    MIN_TRUNCATED_WIDTH,
  );
  expect(squeezed, `a cut-short line keeps ${MIN_TRUNCATED_WIDTH}px`).toEqual([]);
}

/**
 * A button's words stay inside it: past its edge they lie on the page behind (22 Dec 2026). A label
 * that shortens itself with an ellipsis is inside by its own box, and is left out here.
 */
async function expectWordsInsideButtons(page: Page): Promise<void> {
  const outside = await page.evaluate(() => {
    const spills = (button: HTMLElement) => {
      const box = button.getBoundingClientRect();
      const words = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (words.nextNode()) {
        const text = words.currentNode;
        if (!text.textContent?.trim()) continue;
        let el = text.parentElement!;
        while (el !== button && getComputedStyle(el).overflowX === "visible")
          el = el.parentElement!;
        if (el !== button) continue;
        range.selectNodeContents(text);
        const { left, right } = range.getBoundingClientRect();
        if (left < box.left - 1 || right > box.right + 1) return true;
      }
      return false;
    };
    return [...document.querySelectorAll<HTMLElement>("[data-variant][data-size]")]
      .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .filter(spills)
      .map((el) => `"${el.textContent?.trim().slice(0, 40)}"`);
  });
  expect(outside, "a button's words stay inside it").toEqual([]);
}

/** The counts beside a ring never lie over each other (live until 23 Dec 2026, at 200 %). */
async function expectCountsApart(page: Page): Promise<void> {
  const over = await page.locator('[data-slot="admin-card-counts"]:visible').evaluateAll((groups) =>
    groups.flatMap((group) => {
      const words = [...group.children].map((count) => {
        const range = document.createRange();
        range.selectNodeContents(count);
        return { text: count.textContent?.trim() ?? "", box: range.getBoundingClientRect() };
      });
      return words.flatMap((one, at) =>
        words
          .slice(at + 1)
          .filter(
            ({ box }) =>
              Math.min(one.box.right, box.right) - Math.max(one.box.left, box.left) > 1 &&
              Math.min(one.box.bottom, box.bottom) - Math.max(one.box.top, box.top) > 1,
          )
          .map((other) => `"${one.text}" over "${other.text}"`),
      );
    }),
  );
  expect(over, "the counts beside the ring stand apart").toEqual([]);
}

for (const [role, paths] of Object.entries(LARGE_TEXT_SCREENS)) {
  test.describe(`${role} screens at large system text`, () => {
    test.use({ storageState: storageStateFor(role as keyof typeof LARGE_TEXT_SCREENS) });

    for (const path of paths) {
      test(`${path}: fits at 130% and 200%`, async ({ page }) => {
        await page.goto(path);
        await expectSettled(page);
        // The cards a report keeps behind a line, open (owner 23 Dec 2026): their words are read too.
        await page
          .locator('details[data-slot^="fold-"]')
          .evaluateAll((folds) => folds.forEach((fold) => fold.setAttribute("open", "")));
        for (const scale of [130, 200]) {
          await page.evaluate((percent) => {
            document.documentElement.style.fontSize = `${percent}%`;
          }, scale);
          // A chip eases to its new size (`transition-all`): read it there, not on the way.
          await animationsSettled(page);
          await expectNoHorizontalScroll(page);
          await expectReadableTruncation(page);
          await expectWordsInsideButtons(page);
          await expectCountsApart(page);
        }
      });
    }
  });
}

/**
 * Large text with long words of its own (fix-taps-text, 22 Dec 2026). The sweep above reads
 * whatever the database holds, and a fresh one gives Today and End of day short names and no
 * tasks: the bugs below showed only after `dashboards.spec` had run on the same database. So this
 * brings its own Crew member with a long name, on leave today, with a shoot today (a long risk
 * reason, a long event, an "On leave" chip) and a deadline already past (an "Overdue" chip, and
 * End of day's boxes), on the shared Admin's tasks: the Owner's Today and theirs both show them.
 */
const LONG_PASSWORD = "large-text-password";
const longEmail = (project: string) => `large-text-${project}@maxoff.local`;
/** A first name of 15 letters: Today's lists say it alone (beside the other phone's, in full). */
const longName = (project: string) => `Aaradhyalakshmi Venkataramanan (${project})`;
const longPrefix = (project: string) => `Monsoon jewellery campaign ${project}, `;

async function longFixtures(project: string): Promise<void> {
  await removeLongFixtures(project);
  const { id } = await inviteFixturePerson(longEmail(project), longName(project));
  await acceptFixtureInvite(id, longEmail(project), LONG_PASSWORD);
  const { admin, owner } = USERS;
  const create = async (title: string, type: string, dueAt: string, more = {}) =>
    rpcAs<string>(admin.email, admin.password, "task_create", {
      title: `${longPrefix(project)}${title}`,
      description: null,
      task_type_id: await taskTypeId(type),
      client_id: null,
      priority: "medium",
      due_at: dueAt,
      assignee_ids: [id],
      primary_owner_id: id,
      approving_admin_id: null,
      ...more,
    });
  const later = istInstant(addISTDays(todayIST(), 6), "18:00");
  // The day's first hour, so its row is inside the Owner's six of This week whoever else is booked.
  await create("hero film at the old customs house", "Shoot / Site Visit", later, {
    event_date: todayIST(),
    event_start_at: istInstant(todayIST(), "00:00"),
    location: "Rooftop studio, third floor",
  });
  // On now, whatever the hour: Team today says a time only while it is on or still to come, and that
  // line ran off the screen at night and in the morning only (22 Dec 2026).
  const now = systemClock().getTime();
  const todayAt = (time: string) => new Date(istInstant(todayIST(), time)).getTime();
  const clock = (at: number) => formatIST(new Date(at), "HH:mm");
  await create("look test", "Shoot / Site Visit", later, {
    event_date: todayIST(),
    event_start_at: istInstant(todayIST(), clock(Math.max(todayAt("00:00"), now - 30 * 60_000))),
    event_end_at: istInstant(todayIST(), clock(Math.min(todayAt("23:59"), now + 60 * 60_000))),
  });
  const late = await create("colour grade and subtitles", "Normal", later);
  await rpcAs(longEmail(project), LONG_PASSWORD, "task_acknowledge", { task_id: late });
  await rpcAs(admin.email, admin.password, "task_update_assignment", {
    task_id: late,
    changes: { due_at: istInstant(todayIST(), "00:01") },
  });
  const request = await rpcAs<string>(longEmail(project), LONG_PASSWORD, "leave_submit", {
    type: "leave",
    start_date: todayIST(),
    end_date: todayIST(),
  });
  await rpcAs(owner.email, owner.password, "leave_decide", {
    request_id: request,
    decision: "approve",
  });
}

async function removeLongFixtures(project: string): Promise<void> {
  await removeTasksTitled(longPrefix(project));
  await removeFixturePerson(longEmail(project));
}

/** What someone would see cut, squeezed, pushed off its card or printed over, each one named. */
async function readingFaults(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const faults: string[] = [];
    const words = (el: Element) => `"${el.textContent?.trim().slice(0, 40)}"`;
    // `checkVisibility`, not a box: rows behind a closed "See all" still measure one.
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility());
    const cut = (el: HTMLElement) => el.scrollWidth > el.clientWidth + 1;
    for (const el of shown('[data-slot="risk-detail"]')) {
      if (cut(el)) faults.push(`a risk's reason is cut: ${words(el)}`);
    }
    for (const row of shown('[data-slot="week-row"]')) {
      const title = row.querySelector<HTMLElement>('[data-slot="week-row-title"]');
      const width = title?.getBoundingClientRect().width ?? 0;
      if (width < min)
        faults.push(`This week's title is ${Math.round(width)}px wide: ${words(row)}`);
    }
    for (const dot of shown('[data-slot="status-badge-dot"]')) {
      const label = dot.parentElement?.querySelector('[data-slot="status-badge-label"]');
      if (label && dot.getBoundingClientRect().right > label.getBoundingClientRect().left) {
        faults.push(`a chip's dot covers its first letter: ${words(label)}`);
      }
    }
    // Today's cards clip, so a word past a card's edge is cut and the page never scrolls sideways.
    for (const el of shown(
      '[data-slot="team-today-words"], [data-slot="risk-row"] [data-slot="approval-waiting"]',
    )) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
      if (right > el.closest("ul")!.getBoundingClientRect().right + 1) {
        faults.push(`runs past its card: ${words(el)}`);
      }
    }
    for (const el of shown('[data-slot="eod-task-box"] > span')) {
      if (cut(el)) faults.push(`a task box's label is cut: ${words(el)}`);
    }
    const date = shown('[data-slot="eod-date"]')[0];
    const note = shown('[data-slot="eod-live-note"]')[0];
    if (date && note) {
      const range = document.createRange();
      range.selectNodeContents(date);
      if (range.getBoundingClientRect().bottom > note.getBoundingClientRect().top + 1) {
        faults.push(`the date prints over the note under it: ${words(date)}`);
      }
    }
    return faults;
  }, MIN_TRUNCATED_WIDTH);
}

/** The normal text size's own layout, which large text must not change (nothing here reflows). */
async function normalLayout(page: Page) {
  return page.evaluate(() => {
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility());
    const tops = (selector: string) => shown(selector).map((el) => el.getBoundingClientRect().top);
    return {
      timeBesideTitle: shown('[data-slot="week-row"]').map(
        (row) =>
          row.querySelector('[data-slot="week-row-when"]')!.getBoundingClientRect().right <=
          row.querySelector('[data-slot="week-row-title"]')!.getBoundingClientRect().left,
      ),
      boxRows: [...new Set(tops('[data-slot="eod-task-box"]'))].map(
        (top) => tops('[data-slot="eod-task-box"]').filter((other) => other === top).length,
      ),
    };
  });
}

test.describe("large text with long words", () => {
  // In order, on one set of fixtures; a red test does not skip the next one ("serial" would).
  test.describe.configure({ mode: "default" });

  test.beforeAll(async ({}, info) => {
    await longFixtures(info.project.name);
  });
  test.afterAll(async ({}, info) => {
    await removeLongFixtures(info.project.name);
  });

  for (const [role, path] of [
    ["owner", "/today"],
    ["admin", "/today"],
    ["owner", `/reports/end-of-day/${todayIST()}`],
  ] as const) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: storageStateFor(role) });

      test(`${path}: read in full at large text, unchanged at 100%`, async ({ page }, info) => {
        await page.goto(path);
        await expectSettled(page);
        const today = path === "/today";
        if (today) {
          // Not vacuous: who is away is on screen, in the Owner's few words or the Admin's reason (behind
          // "See all" when others come first), and in This week the shoot of this test's own.
          const mine = longPrefix(info.project.name);
          const reason = page
            .locator('[data-slot="risk-row"]')
            .filter({ hasText: `${mine}colour grade` })
            .filter({ hasText: /Aaradhyalakshmi.*\son\sleave\stoday/ });
          const all = page.locator('[data-slot$="-more"] > summary:visible');
          if (!(await reason.isVisible()) && (await all.count()) > 0) await all.first().click();
          await expect(reason).toBeVisible();
          await expect(
            page.locator('[data-slot="week-row"]:visible').filter({ hasText: `${mine}hero film` }),
          ).toBeVisible();
          // And in Team today their booking of this very hour (behind "Show all" when others come first).
          const booked = page
            .locator('[data-slot="team-today-line"][data-kind="booked"]')
            .filter({ hasText: "Aaradhyalakshmi" })
            .filter({ visible: true });
          const everyone = page.locator('[data-slot="team-today-more"]:visible');
          if ((await booked.count()) === 0 && (await everyone.count()) > 0) {
            await everyone.first().click();
          }
          await expect(booked.first()).toBeVisible();
        } else {
          await expect(page.locator('[data-slot="eod-task-box"]:visible')).toHaveCount(5);
        }
        const normal = await normalLayout(page);
        if (today) {
          expect(new Set(normal.timeBesideTitle), "the time is beside the title").toEqual(
            new Set([true]),
          );
        } else {
          expect(normal.boxRows, "the task boxes are 3 + 2").toEqual([3, 2]);
        }
        // Today at the size between too: its lines reflow by the card's width, not by the text's size.
        for (const scale of today ? [130, 165, 200] : [130, 200]) {
          await page.evaluate((percent) => {
            document.documentElement.style.fontSize = `${percent}%`;
          }, scale);
          await animationsSettled(page);
          expect(await readingFaults(page), `at ${scale}%`).toEqual([]);
          await expectNoHorizontalScroll(page);
          await expectReadableTruncation(page);
        }
      });
    });
  }
});

/**
 * The client-work report beside a client with nothing planned (fix-taps-text, 22 Dec 2026): the
 * key number "Nothing planned" never breaks, and left the client's name 35 px at 200 %. The sweep
 * above met it only when another spec's client stood in the database.
 */
test.describe("a client with nothing planned, at large text", () => {
  test.use({ storageState: storageStateFor("owner") });
  const clientName = (project: string) => `Monsoon jewellery house ${project}`;

  test.beforeAll(async ({}, info) => {
    const name = clientName(info.project.name);
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const { id } = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: id });
  });
  test.afterAll(async ({}, info) => {
    await removeClientFixture(clientName(info.project.name));
  });

  test("/reports/client-work: its name is read at 130% and 200%, unchanged at 100%", async ({
    page,
  }, info) => {
    await page.goto("/reports/client-work");
    await expectSettled(page);
    const row = page
      .locator('[data-slot="by-client-row"]')
      .filter({ hasText: clientName(info.project.name) });
    await expect(row).toBeVisible();
    const key = row.locator('[data-slot="by-client-key"]');
    await expect(key).toHaveText("Nothing planned");
    const name = row.getByText(clientName(info.project.name), { exact: true });
    const [nameBox, keyBox] = [await name.boundingBox(), await key.boundingBox()];
    expect(keyBox!.x, "beside the name, as always").toBeGreaterThan(nameBox!.x + nameBox!.width);
    for (const scale of [130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await expectReadableTruncation(page);
    }
  });
});

/** What a stand-in used to say (3c.3; the last one, the Calendar, went with 6.4), and anything like it. */
const BUILD_WORDS = /is filled in|\b(task|phase) \d|arrives with its module|shared components/i;

/**
 * The calendar's three sizes (6.4b, Kickoff 6 decision 25 A), for every role: the compact month it
 * opens on, the full month with its labelled strips, the week strip, and a day's sheet, each at
 * both phone widths (no sideways scroll, 44px targets) and at large system text (a strip is
 * clipped inside its box, never past it; nothing ellipsised to a sliver). The 08 Oct bugs (b) and
 * (d) were a month box spilling its text and the Status filter cut short: both are this check.
 */
for (const role of ["owner", "admin", "staff"] as const) {
  test.describe(`${role}: the calendar's sizes fit`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("/calendar: the compact month, the full month, the week and a day's sheet fit", async ({
      page,
    }) => {
      await page.goto("/calendar");
      await expect(pageHeader(page)).toBeVisible();
      const phone = page.locator('[data-slot="calendar-phone"]');
      await expect(phone).toBeVisible();
      await expect(page.locator("main")).not.toContainText(BUILD_WORDS);
      const handle = page.locator('button[data-slot="calendar-handle"]');
      await calendarReady(page);
      const fits = async () => {
        // A tap's press feedback eases out over 120ms: measure the settled controls.
        await animationsSettled(page);
        await expectNoHorizontalScroll(page);
        await expectTouchTargets(page);
        for (const scale of [130, 200]) {
          await page.evaluate((percent) => {
            document.documentElement.style.fontSize = `${percent}%`;
          }, scale);
          await expectNoHorizontalScroll(page);
          await expectReadableTruncation(page);
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
      };
      for (const size of ["2", "3", "1"]) {
        await expect(phone).toHaveAttribute("data-size", size);
        await fits();
        // The full month fits the screen (the owner's phone walk, 2026-10-08); the week and the
        // compact month are part of the page, which scrolls when the day is long, and nothing in
        // them scrolls inside it (PP-light-4, V5b).
        const overflow = await page.evaluate(
          () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
        );
        if (size === "3") {
          expect(overflow, `size ${size}: the page does not scroll`).toBeLessThanOrEqual(1);
        } else {
          const inner = await page
            .locator('[data-slot="calendar-phone"] [data-slot="calendar-hours"]')
            .evaluateAll((all) => all.map((hours) => hours.scrollHeight - hours.clientHeight));
          expect(Math.max(0, ...inner), `size ${size}: no scroll inside the page`).toBe(0);
        }
        await handle.click();
      }
      // A day of the full month opens its sheet, which fits too.
      await expect(phone).toHaveAttribute("data-size", "2");
      await handle.click();
      await expect(phone).toHaveAttribute("data-size", "3");
      await page.locator(`[data-slot="calendar-day"][data-date="${todayIST()}"]:visible`).click();
      await expect(page.locator('[data-calendar="day-sheet"]')).toBeVisible();
      await fits();
      // The filters: every trigger keeps the phone's 44px and 16px (6B review later item (k)).
      await page.keyboard.press("Escape");
      await expect(page.locator('[data-calendar="day-sheet"]')).toHaveCount(0);
      await page.locator('[data-slot="calendar-filters-button"]:visible').click();
      await expect(page.locator('[data-calendar="filters-sheet"]')).toBeVisible();
      await fits();
      await expectNoZoomOnFocus(page);
    });
  });
}

test.describe("the bottom bar, for every role", () => {
  // The owner's stated priority order (2026-09-23). Clients is not in the bar for either role.
  const EXPECTED = {
    owner: ["Today", "Approvals", "Tasks", "Calendar", "More"],
    admin: ["Today", "Approvals", "Tasks", "Calendar", "More"],
    // 5B decision 1: Leave replaces Alerts, which is the title bar's bell.
    staff: ["My Day", "Tasks", "Calendar", "Leave", "Me"],
  } as const;

  for (const role of ["owner", "admin", "staff"] as const) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: storageStateFor(role) });

      test("shows this role's destinations and no sidebar", async ({ page }) => {
        await page.goto(role === "staff" ? "/my-day" : "/today");

        await expect(page.locator('[data-slot="sidebar"]')).toBeHidden();
        const nav = page.locator('[data-slot="bottom-nav"]');
        await expect(nav).toBeVisible();

        // Exactly these, in this order — the split lives in `MOBILE_PRIMARY` in `nav.ts`.
        await expect(nav.locator("li")).toHaveCount(EXPECTED[role].length);
        for (const [index, label] of EXPECTED[role].entries()) {
          await expect(nav.locator("li").nth(index)).toContainText(label);
        }

        // Flush with the bottom of the viewport, under the safe area.
        const box = await nav.boundingBox();
        const viewport = page.viewportSize();
        expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(viewport?.height);
      });

      test("the current destination is marked", async ({ page }) => {
        await page.goto(role === "staff" ? "/my-day" : "/today");
        const nav = page.locator('[data-slot="bottom-nav"]');
        await expect(nav.locator("[data-nav=today], [data-nav=my-day]")).toHaveAttribute(
          "aria-current",
          "page",
        );
      });
    });
  }
});

test.describe("More, for Owner and Admin", () => {
  for (const role of ["owner", "admin"] as const) {
    test.describe(`as ${role}`, () => {
      test.use({ storageState: storageStateFor(role) });

      test("holds the rest of the navigation and the profile, with no sign-out", async ({
        page,
      }) => {
        await page.goto("/today");
        await pageLive(page);
        await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();

        const sheet = page.locator('[data-slot="more-sheet"]');
        await expect(sheet).toBeVisible();
        // The rest of the navigation, in the same priority order as the bar, then the profile.
        // N1 (V4): the Admin's own Attendance and Claims too. Help (the
        // guide) under Me (V5b, PP-phone-1).
        await expect(sheet.getByRole("link")).toHaveText(
          role === "admin"
            ? ["Reports", "Clients", "People", "Attendance", "Claims", "Settings", "Me", "Help"]
            : ["Reports", "Clients", "People", "Settings", "Me", "Help"],
        );
        // "Sign out of this device" lives under Me only (kickoff 3b decision 1): nothing here.
        await expect(sheet.getByRole("button", { name: /Log out|Sign out/ })).toHaveCount(0);

        await sheet.getByRole("link", { name: "People", exact: true }).click();
        await expect(page).toHaveURL(/\/people$/);
      });

      test("Appearance names the mode it is in, and changing it updates the row", async ({
        page,
      }) => {
        await page.goto("/today");
        await pageLive(page);
        await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();

        const sheet = page.locator('[data-slot="more-sheet"]');
        // Not just an icon: the row says which mode you are in without a tap.
        await expect(sheet).toContainText(/Appearance · (Light|Dark|System)/);

        // v2.0 X1b (owner bug 2026-11-05): the row opens the Appearance sheet, never a menu
        // inside this sheet (it flashed and closed on the phone). Three 44 px rows, the current
        // one ticked; a tap applies it and closes the sheet.
        await sheet.getByRole("button", { name: /^Appearance/ }).click();
        const appearance = page.locator('[data-slot="appearance-sheet"]');
        await expect(appearance.getByRole("heading", { name: "Appearance" })).toBeVisible();
        const options = appearance.getByRole("radio");
        await expect(options).toHaveText([/^Light/, /^Dark/, /^System/]);
        await animationsSettled(page);
        for (const option of await options.all()) {
          expect((await option.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        await expect(appearance.getByRole("radio", { checked: true })).toHaveCount(1);
        await appearance.getByRole("radio", { name: /^Dark/ }).click();
        await expect(appearance).toBeHidden();
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        await expect(sheet).toContainText("Appearance · Dark");
        // Focus comes back to the row that opened the sheet (X6 review), not the top of More.
        await expect(sheet.getByRole("button", { name: /^Appearance/ })).toBeFocused();
        await sheet.getByRole("button", { name: /^Appearance/ }).click();
        await expect(appearance.getByRole("radio", { name: /^Dark/ })).toHaveAttribute(
          "aria-checked",
          "true",
        );
        await appearance.getByRole("radio", { name: /^Light/ }).click();
        await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      });

      test("Sign out asks first on Me, and cancelling leaves you signed in", async ({ page }) => {
        await page.goto("/me");
        await pageLive(page);
        await page.getByRole("button", { name: "Sign out" }).click();

        // Notifications stop on the device (kickoff 3b decision 1), so a mis-tap must not do it.
        const confirm = page.getByRole("alertdialog", { name: "Sign out of this device?" });
        await expect(confirm).toContainText("Notifications stop reaching this device");

        await confirm.getByRole("button", { name: "Cancel" }).click();
        await expect(confirm).toBeHidden();
        await expect(page).toHaveURL(/\/me$/);
        await expect(page.locator('[data-slot="bottom-nav"]')).toBeVisible();
      });

      test("only Approvals and Tasks can carry a count today (2.4; Alerts join in 5.1; the Owner's own tasks, 6b)", async ({
        page,
      }) => {
        await page.goto("/today");
        // The counts stream after the page (4C): wait until every cell's count has landed (a
        // zero draws no badge, so the settled marker says it arrived) before reading any of them.
        const bar = page.locator('[data-slot="bottom-nav"]');
        await expect(bar.locator('[data-slot="nav-count-settled"]')).toHaveCount(
          await bar.locator("[data-nav]").count(),
        );
        // Whether a count shows depends on what other specs left waiting; where it shows does not.
        const badges = page.locator('[data-slot="bottom-nav"] [data-slot="nav-badge"]');
        // The Owner can be on a task since 6b (`tasks_for_owner`): one he has not noted counts on
        // Tasks, as it does for everyone else.
        const allowed = page.locator(
          '[data-slot="bottom-nav"] :is([data-nav="approvals"], [data-nav="tasks"]) [data-slot="nav-badge"]',
        );
        await expect(badges).toHaveCount(await allowed.count());
        expect(await badges.count()).toBeLessThanOrEqual(2);
      });

      test("More reads as current while one of its screens is open", async ({ page }) => {
        await page.goto("/people");
        await expect(page.locator('[data-slot="bottom-nav"] [data-nav="more"]')).toHaveAttribute(
          "data-active",
          "",
        );
      });
    });
  }

  test.describe("as staff", () => {
    test.use({ storageState: storageStateFor("staff") });

    test("Staff have no More: their five tabs, and Claims on Me", async ({ page }) => {
      await page.goto("/my-day");
      await expect(page.locator('[data-slot="bottom-nav"] [data-nav="more"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="bottom-nav"] [data-nav="me"]')).toBeVisible();
      await expect(page.locator('[data-slot="bottom-nav"] [data-nav="alerts"]')).toHaveCount(0);
      // Alerts is the title bar's bell (5B decision 1).
      await expect(page.locator('[data-slot="header-bell"]:visible')).toHaveCount(1);
    });
  });
});

test.describe("the page title bar", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the first row of real content is visible without scrolling", async ({ page }) => {
    await page.goto("/people");
    const firstCard = page.locator('[data-slot="data-card"]').first();
    // Revealed, not still in the streamed `<div hidden>`, where the box is null and y reads 0.
    await expect(firstCard).toBeVisible();
    const box = await firstCard.boundingBox();
    // L4: the title bar (44) alone + a little breathing room (was a 48px brand bar above it).
    // Before 1.5 a title, a two-line description and a button pushed the first row past 200px.
    expect(box?.y ?? 0).toBeLessThan(100);
  });

  /**
   * L4 (UX review 2026-10-21): one header bar on a phone. The page's title bar is the top edge,
   * with its bell; there is no brand bar above it, and it stays put while the page scrolls (a
   * short viewport so the people list scrolls).
   */
  test("one header bar: the title bar is the top edge and stays there while scrolling", async ({
    page,
  }) => {
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 375, height: 500 });
    await page.goto("/people");
    await expect(page.locator("html")).toHaveAttribute("data-chrome", "shown");
    await expect(page.locator('[data-slot="data-card"]').first()).toBeVisible();
    await expect(page.locator('[data-slot="top-bar"]')).toBeHidden();
    const header = pageHeader(page);
    await expect(header.locator('[data-slot="header-bell"]')).toBeVisible();
    expect(Math.round((await header.boundingBox())?.y ?? -1)).toBe(0);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(Math.round((await header.boundingBox())?.y ?? -1)).toBe(0);
    // Exactly one bar across the top: nothing else is pinned above the content.
    const pinned = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => {
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return (
            (style.position === "sticky" || style.position === "fixed") &&
            box.top <= 1 &&
            box.height > 0 &&
            box.width > window.innerWidth / 2 &&
            el.closest('[data-slot="page-header"]') === null &&
            style.visibility !== "hidden" &&
            style.opacity !== "0"
          );
        }).length,
    );
    expect(pinned).toBe(0);
  });

  test("a sub-page offers the way back in the title bar", async ({ page }) => {
    await page.goto("/settings/job-titles");
    await page.getByRole("link", { name: "Back to Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });
});

test.describe("People is a card list, not a table", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("rows are cards and the table is not rendered", async ({ page }) => {
    await page.goto("/people");
    await expect(page.locator('[data-slot="data-cards"]')).toBeVisible();
    await expect(page.locator("table")).toBeHidden();
    await expect(page.locator('[data-slot="data-card"]').first()).toContainText("Prishit Shetty");
    await expectNoHorizontalScroll(page);
  });

  test("⋯ on a card opens a detail sheet with the rest of the row and its actions", async ({
    page,
  }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "More for Local Staff" }).click();

    const sheet = page.locator('[data-slot="detail-sheet"]');
    await expect(sheet).toBeVisible();
    // The columns a phone has no room for live here (PERMISSIONS §2: the Owner sees email).
    await expect(sheet).toContainText("staff@maxoff.local");
    await expect(sheet).toContainText("Crew");
    // And the actions, which were a hover-adjacent 32px dropdown on desktop. Edit opens the
    // person's page in edit mode (3.4), so it is a link.
    await expect(sheet.getByRole("link", { name: "Edit" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Deactivate" })).toBeVisible();

    // Anchored to the bottom of the viewport: a bottom sheet, not a centred dialog.
    expect(await settledBottom(sheet)).toBe(page.viewportSize()?.height);
  });

  test("an Admin's cards carry no email and no actions (PERMISSIONS §2)", async ({ browser }) => {
    const context = await browser.newContext({ storageState: storageStateFor("admin") });
    const page = await context.newPage();
    await page.goto("/people");
    // The card opens the person's page (kickoff 3); a ⋯ would hold nothing an Admin can do, so there is none
    // (owner 23 Dec 2026).
    const card = page.locator('[data-slot="data-card"]').filter({ hasText: "Local Staff" });
    await expect(card).toBeVisible();
    await expect(page.getByRole("button", { name: /^More for / })).toHaveCount(0);
    await expect(page.locator('[data-slot="data-cards"]')).not.toContainText("@maxoff.local");
    await card.locator('[data-slot="data-card-link"]').click();
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    await expect(page.locator('[data-slot="person-profile"]')).toBeVisible();
    await expect(page.locator("main")).not.toContainText("@maxoff.local");
    await context.close();
  });

  test("the primary action is at the bottom, above the bar", async ({ page }) => {
    await page.goto("/people");
    const fab = page.locator('[data-slot="page-actions"]');
    await expect(fab).toBeVisible();

    const box = await fab.boundingBox();
    const nav = await page.locator('[data-slot="bottom-nav"]').boundingBox();
    const viewport = page.viewportSize();
    // In the bottom third of the screen and clear of the bar.
    expect(box?.y ?? 0).toBeGreaterThan((viewport?.height ?? 0) * 0.66);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(nav?.y ?? 0);
  });

  test("L3: scrolled to the end, the list ends clear above the floating Add person", async ({
    page,
  }) => {
    await page.goto("/people");
    await expect(page.locator('[data-slot="data-card"]').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const fab = await page.locator('[data-slot="page-actions"]').boundingBox();
    const last = await page.locator("main [data-slot='route'] > *:visible").last().boundingBox();
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual((fab?.y ?? 0) - 8);
  });
});

test.describe("dialogs are bottom sheets", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the Add person dialog opens from the bottom edge and scrolls inside itself", async ({
    page,
  }) => {
    await page.goto("/people");
    await page
      .locator('[data-slot="page-actions"]')
      .getByRole("button", { name: "Add person" })
      .click();

    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible();

    const viewport = page.viewportSize();
    // Flush with the bottom and the full width: a sheet under the thumb, not a centred box.
    expect(await settledBottom(dialog)).toBe(viewport?.height);
    const box = await dialog.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(viewport?.width);
    // It never grows past the viewport; its own scroll takes over, and does not chain.
    expect(box?.height ?? 0).toBeLessThanOrEqual((viewport?.height ?? 0) * 0.85 + 1);
    await expect(dialog).toHaveCSS("overscroll-behavior-y", "contain");
  });

  test("a confirm sheet keeps the commit button clear of the thumb", async ({ page }) => {
    await page.goto("/settings/job-titles");
    await page
      .getByRole("button", { name: /^Actions for/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Archive" }).click();

    const dialog = page.locator('[data-slot="alert-dialog-content"]');
    await expect(dialog).toBeVisible();
    // Two places are compared: read while the sheet comes up, the second is higher only for being later.
    await animationsSettled(page);

    const confirm = await dialog.getByRole("button", { name: /^Archive / }).boundingBox();
    const cancel = await dialog.getByRole("button", { name: "Cancel" }).boundingBox();
    // Cancel sits below Confirm, so the thumb rests on the harmless one (§14.1).
    expect(cancel?.y ?? 0).toBeGreaterThan(confirm?.y ?? 0);
  });
});

test.describe("Settings is a list of rows", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("each section is one tappable row that opens it", async ({ page }) => {
    await page.goto("/settings");
    const sections = page.locator('[data-slot="settings-section"]');
    // One element per section, not a mobile copy and a desktop copy.
    await expect(sections.filter({ hasText: "Company" })).toHaveCount(1);
    await sections.filter({ hasText: "Company" }).click();
    await expect(page).toHaveURL(/\/settings\/company$/);
  });

  test("no section says Coming soon or how it is built (3c.3)", async ({ page }) => {
    await page.goto("/settings");
    const list = page.locator('[data-slot="settings-list"]');
    // Google Drive (8.3, v4.0) was the last section still to come: every row is now a link.
    await expect(list).not.toContainText("Coming soon");
    await expect(
      list.locator("li").filter({ hasText: "Google Drive" }).getByRole("link"),
    ).toHaveCount(1);
    await expect(list).not.toContainText(BUILD_WORDS);
  });

  test("the explanation is behind the help sheet, not above the first row", async ({ page }) => {
    await page.goto("/settings");
    // Tapped once the app is running, as the other specs do: before that the button has no handler.
    await hydrated(page);
    await page.getByRole("button", { name: "About this screen" }).click();
    await expect(page.locator('[data-slot="help-sheet"]')).toContainText("Everything configurable");
  });

  test("at 200% text every row's label keeps its width; a badge drops under it (3cB review)", async ({
    page,
  }) => {
    await page.goto("/settings");
    // The list itself, not the loading screen's title bar: until React reveals the streamed page
    // its rows sit in a `<div hidden>` and every label measures 0px (CI run 36602212936).
    await expectSettled(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    // The row's first line is the label, on a ready row (a link) and a "Coming soon" row (a
    // span) alike (N3: the row's second line is its description, at every width).
    const labels = page.locator(
      '[data-slot="settings-row"] > a > span > span:first-child, [data-slot="settings-row"] > div > span > span:first-child > span:first-child',
    );
    const measured = await labels.evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        return { text: el.textContent?.trim() ?? "", width: box.width };
      }),
    );
    expect(measured.length).toBeGreaterThan(0);
    for (const { text, width } of measured) {
      expect(width, `"${text}" keeps ${MIN_TRUNCATED_WIDTH}px at 200%`).toBeGreaterThanOrEqual(
        MIN_TRUNCATED_WIDTH,
      );
    }
    // A label that reads "Tas/k/typ/es" is a width problem, not a wrapping one: an inline span
    // has one client rect per line, so more lines than words means a word was broken.
    const brokenWords = await labels.evaluateAll((els) =>
      els
        .filter((el) => {
          const words = (el.textContent ?? "").trim().split(/\s+/).length;
          const lines = new Set([...el.getClientRects()].map((rect) => Math.round(rect.top)));
          return lines.size > words;
        })
        .map((el) => el.textContent?.trim() ?? ""),
    );
    expect(brokenWords, "no label breaks inside a word").toEqual([]);
    await expectNoHorizontalScroll(page);
  });
});

test.describe("forms", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a long form keeps Save on screen", async ({ page }) => {
    await page.goto("/settings/thresholds");
    // Every group open (6b.6): the long form this check is about.
    await openThresholdGroups(
      page,
      "Working day",
      "Approvals",
      "Tasks",
      "Client work",
      "Notifications",
    );
    const bar = page.locator('[data-slot="sticky-actions"]');
    await expect(bar).toBeVisible();

    const box = await bar.boundingBox();
    // Sitting directly on what is docked below it (the bottom bar, or the push band while it
    // shows), within a pixel of sub-pixel layout rounding.
    expect(
      Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (await dockTop(page))),
    ).toBeLessThanOrEqual(1);

    // Still there after scrolling to the end of the form.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(bar).toBeVisible();
  });
});

test.describe("nothing is hover-only", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** Anything that only appears on `:hover` is unreachable on a phone (§14.1). */
  async function expectNoHoverOnly(locator: Locator): Promise<void> {
    await expect(locator).toBeVisible();
  }

  test("row actions are reachable by tap on People and on a list", async ({ page }) => {
    await page.goto("/people");
    await page.locator('[data-slot="data-card"]').first().click();
    await expectNoHoverOnly(page.locator('[data-slot="detail-sheet-actions"]'));

    await page.goto("/settings/job-titles");
    await expectNoHoverOnly(page.getByRole("button", { name: /^Actions for/ }).first());
  });
});

test.describe("password fields can be revealed", () => {
  // Signed out: the sign-in screen is where a mistyped password actually locks people out.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the eye toggles visibility without disturbing autofill", async ({ page }) => {
    await page.goto("/login");
    const field = page.locator('input[name="password"]');
    const toggle = page.locator('[data-slot="password-toggle"]');

    // Hidden by default: revealing is a deliberate act.
    await expect(field).toHaveAttribute("type", "password");
    await expect(toggle).toHaveAttribute("aria-label", "Show password");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const box = await toggle.boundingBox();
    expect(box?.width ?? 0, "toggle width").toBeGreaterThanOrEqual(TARGET);
    expect(box?.height ?? 0, "toggle height").toBeGreaterThanOrEqual(TARGET);

    await field.fill("a-real-password");
    await toggle.click();

    await expect(field).toHaveAttribute("type", "text");
    await expect(toggle).toHaveAttribute("aria-label", "Hide password");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // What password managers key off must not move when the field is revealed.
    await expect(field).toHaveAttribute("autocomplete", "current-password");
    await expect(field).toHaveAttribute("name", "password");
    await expect(field).toHaveValue("a-real-password");

    await toggle.click();
    await expect(field).toHaveAttribute("type", "password");
  });

  test("the toggle does not submit the form", async ({ page }) => {
    // A bare <button> inside a form defaults to submit, which would post an empty sign-in.
    await page.goto("/login");
    await page.locator('[data-slot="password-toggle"]').click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('[data-slot="field-error"]')).toHaveCount(0);
  });
});

/**
 * The record screens of 3.4, which need an id: a person's Profile and a client's views and
 * contact. The client and its contact are this project's own fixture, remade on every run.
 */
test.describe("record screens meet the mobile standard (3.4)", () => {
  test.use({ storageState: storageStateFor("owner") });

  async function recordPaths(project: string): Promise<string[]> {
    const name = `Test Client Mobile (${project})`;
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(USERS.admin.email),
      phone: "98450 12345",
      website: "https://a-rather-long-client-website-name.example/with/a/path",
      address: "12 Market Road, Kodialbail, Mangaluru",
    });
    const contact = await serviceInsert<{ id: string }>("client_contacts", {
      org_id: org?.id,
      client_id: client.id,
      name: "Kavya Shetty",
      designation: "Marketing head",
      phone: "98450 54321",
    });
    // A brand with a swatch list and a font list (3B review), so both lists are swept.
    await serviceUpdate(`client_brand?client_id=eq.${client.id}`, {
      colors: [
        { name: "Primary", hex: "#E11D48" },
        { name: "A rather long colour name for the brand", hex: "#111111" },
      ],
      fonts: [{ family: "Inter", usage: "Headings and the body text of every post" }],
    });
    const staff = await memberIdOf(USERS.staff.email);
    return [
      `/people/${staff}`,
      `/people/${staff}/leave`,
      // 3b.4: the summary's lines and, for the Owner, the month's expense claims.
      `/people/${staff}/month`,
      `/clients/${client.id}`,
      // Contacts, what they asked for, the brand, Details and the notes on one tab (the calm Clients).
      `/clients/${client.id}/about`,
      // The client's History sheet (V5a: no Activity tab; its old path redirects here).
      `/clients/${client.id}?history=1`,
      `/clients/${client.id}/contacts/${contact.id}`,
    ];
  }

  test("no sideways scroll, 44px targets, 16px inputs, and large text fits", async ({
    page,
  }, info) => {
    const paths = await recordPaths(info.project.name);
    for (const path of paths) {
      await page.goto(path);
      await expect(pageHeader(page)).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      await expectNoZoomOnFocus(page);
      for (const scale of [130, 200]) {
        await page.evaluate((percent) => {
          document.documentElement.style.fontSize = `${percent}%`;
        }, scale);
        await expectNoHorizontalScroll(page);
        await expectReadableTruncation(page);
      }
    }

    // The brand's swatch and font editor (3B review), in edit mode, at 100/130/200%.
    await page.goto(paths.find((path) => path.endsWith("/about"))!);
    await expect(pageHeader(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.locator('[data-slot="client-brand"] [data-slot="edit-record"]').click();
    await expect(page.getByLabel("Colour 2 hex", { exact: true })).toBeVisible();
    // The fields under the one that opened glide to their place: measured where they stand.
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoZoomOnFocus(page);
    for (const scale of [130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      await expectNoHorizontalScroll(page);
    }
  });
});

test.describe("the MaxOff mark on a top-level tab (owner 2026-10-21)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("shows on a top-level tab, not on a drill-down; a tap goes to Today by replace", async ({
    page,
  }) => {
    await page.goto("/today");
    await expectSettled(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);
    const mark = page.locator('[data-slot="home-mark"]:visible');
    await expect(mark).toHaveCount(1);
    // No back arrow beside it: a top-level tab has none.
    await expect(
      page.locator('[data-slot="page-header"] [data-slot="page-back"]:visible'),
    ).toHaveCount(0);
    await expect(mark).toBeVisible();
    await expectSettled(page);
    expect((await mark.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    const before = await page.evaluate(() => history.length);
    await mark.click();
    await expect(page).toHaveURL(/\/today$/);
    expect(await page.evaluate(() => history.length)).toBe(before);
    // The Tasks entry was replaced: one back is the Today entry it came from.
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);

    // A More destination has it too; a drill-down keeps its back arrow in that spot.
    await page.goto("/settings");
    await expect(page.locator('[data-slot="home-mark"]:visible')).toHaveCount(1);
    await page.goto("/settings/company");
    await expect(page.locator('[data-slot="home-mark"]:visible')).toHaveCount(0);
    await expect(
      page.locator('[data-slot="page-header"] [data-slot="page-back"]:visible'),
    ).toHaveCount(1);
  });
});

test.describe("a toast fits the phone", () => {
  test.use({ storageState: storageStateFor("owner") });

  // sonner's phone CSS gave its toast list both side offsets and `width: 100%`, so the list
  // reached 16px past the right edge whenever a toast was up (v3.5, CI: month-close.spec at
  // 375 and 430). `globals.css` lets the offsets set the width; the toast keeps its place.
  test("with a toast up, nothing reaches past the right edge, and the toast sits 16px in from each side", async ({
    page,
  }) => {
    await page.goto("/settings/company");
    await expectSettled(page);
    // Saving the name as it stands changes nothing but still says so.
    await page.getByRole("button", { name: "Save company" }).click();
    const toast = page.locator("[data-sonner-toast]", { hasText: "Company profile saved" });
    await expect(toast).toBeVisible();
    await animationsSettled(page);

    await expectNoHorizontalScroll(page);
    const width = page.viewportSize()?.width ?? 0;
    const box = await toast.boundingBox();
    expect(Math.round(box?.x ?? 0), "16px from the left edge").toBe(16);
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0)), "16px from the right edge").toBe(
      width - 16,
    );
  });
});
