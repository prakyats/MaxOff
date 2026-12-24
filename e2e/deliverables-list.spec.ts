import type { Locator, Page, TestInfo } from "@playwright/test";

import { addISTDays, formatIST, istDayStart, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  holdReads,
  hydrated,
  inSoft,
  itemPanel,
  itemRow,
  memberIdOf,
  openItem,
  ownSession,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
  serviceUpdate,
} from "./helpers";

/**
 * The project page's deliverables (6b.11; the calm Clients, owner 23 Dec 2026): one row each, late
 * first. **An Admin's** has the name, its date, how late it is, one bar cut where a group of stages
 * ends, and its next step in one tap ("Next: ‹stage›" with Undo, then a neutral Mark done). **The
 * Owner's** is the name and one fact, with the bar and nothing to do on it. The whole row opens the
 * deliverable's panel, which opens at its next stage: a finished group is one line, the one in work
 * shows what is left, and what is ticked stays under the thumb until the panel closes. Checkboxes only
 * in Select mode (which takes the rows' own buttons away), aligned columns, a phone's 44 px targets,
 * the loading screen that traces it, and the installed back order at 375 and 430 px (ARCHITECTURE
 * §14.2). Projects are made the old way (`project_create`, plain stages: one untitled group, today's
 * data) with groups added to one deliverable; every name is neutral and made here.
 */

const admin = USERS.admin;
const owner = USERS.owner;
const nameOf = (info: TestInfo, what: string) => `DL ${what} (${info.project.name})`;

test.use({ storageState: storageStateFor("admin") });

/** An Active client run by the seeded Admin. */
async function workClient(name: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: row.id });
  return row.id;
}

const call = (fn: string, args: Record<string, unknown>) =>
  rpcAs(admin.email, admin.password, fn, args);

async function itemId(projectId: string, title: string): Promise<string> {
  const [row] = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${projectId}&title=eq.${encodeURIComponent(title)}&select=id`,
  );
  return row?.id ?? "";
}

async function tick(id: string, names: string[]): Promise<void> {
  for (const name of names) {
    const [stage] = await serviceSelect<{ id: string }>(
      `project_item_stage_list?item_id=eq.${id}&name=eq.${encodeURIComponent(name)}&archived_at=is.null&select=id`,
    );
    await call("item_stage_tick", { stage_id: stage!.id, done: true });
  }
}

/**
 * "Grouped" carries the untitled "Stage 1" (ticked) plus "Edit" (Cut and Colour ticked, Export
 * next) and "Review"; "Ready A" and "Ready B" have every stage ticked; "Fresh" none; "Finished"
 * is done and "Dropped" closed.
 */
async function listProject(clientId: string): Promise<string> {
  const titles = ["Grouped", "Ready A", "Ready B", "Fresh", "Finished", "Dropped"];
  const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "List work",
    recurrence: "monthly",
    stages: ["Stage 1"],
    items: titles,
  });
  const ids = Object.fromEntries(
    await Promise.all(titles.map(async (title) => [title, await itemId(projectId, title)])),
  ) as Record<string, string>;
  await call("item_stage_group_add", {
    item_id: ids.Grouped,
    label: "Edit",
    stages: ["Cut", "Colour", "Export"],
  });
  await call("item_stage_group_add", {
    item_id: ids.Grouped,
    label: "Review",
    stages: ["Revision 1"],
  });
  await tick(ids.Grouped!, ["Stage 1", "Cut", "Colour"]);
  await tick(ids["Ready A"]!, ["Stage 1"]);
  await tick(ids["Ready B"]!, ["Stage 1"]);
  await call("item_mark_done", { item_id: ids.Finished });
  await call("item_cancel", { item_id: ids.Dropped, reason: "Not needed" });
  return projectId;
}

/** A row's one button (an Admin's): the next stage, or Mark done. */
const nextButton = (page: Page, title: string) =>
  itemRow(page, title).locator('[data-slot="today-item-next"]');
const markDone = (page: Page, title: string) =>
  itemRow(page, title).locator('[data-slot="today-item-done"]');
const boxes = (page: Page) => page.locator('[data-slot="item-row"] [role="checkbox"]');
const finished = (page: Page) => page.locator('[data-slot="finished-deliverables"]');
const laptop = (page: Page) => (page.viewportSize()?.width ?? 1280) >= 768;
const day = (date: string) => formatIST(istDayStart(date), "d MMM");

/** The panel's groups of stages, as read: "Edit 2/3", and how each stands (one line, or its stages). */
const groups = (panel: Locator) =>
  panel.locator('[data-slot="item-stage-group"]').evaluateAll((nodes) =>
    nodes.map((node) => {
      const heading = node.querySelector<HTMLElement>('[data-slot="item-stage-group-heading"]')!;
      return [
        heading.innerText.replace(/\s+/g, " ").replace(" stages done", "").trim(),
        node.querySelectorAll('[data-slot="item-stage-tick"]').length,
      ] as const;
    }),
  );

/**
 * Clicks the row where `target` is drawn, through whatever covers it there (the row's stretched
 * opener, or in Select mode its checkbox's label): a real click at that spot of the row, placed
 * relative to the row so a sliding screen cannot move it.
 */
async function clickRowAt(page: Page, title: string, target: string): Promise<void> {
  const line = itemRow(page, title);
  await expect(line).toBeVisible();
  const [rowBox, box] = await Promise.all([
    line.boundingBox(),
    line.locator(target).filter({ visible: true }).first().boundingBox(),
  ]);
  await line.click({
    position: {
      x: box!.x - rowBox!.x + box!.width / 2,
      y: box!.y - rowBox!.y + box!.height / 2,
    },
  });
}
/** Its quiet line, which is no control of its own. */
const META = '[data-slot="work-row-meta"]';

async function stageDone(itemTitle: string, projectId: string, name: string): Promise<boolean> {
  const id = await itemId(projectId, itemTitle);
  const [stage] = await serviceSelect<{ done_at: string | null }>(
    `project_item_stage_list?item_id=eq.${id}&name=eq.${encodeURIComponent(name)}&archived_at=is.null&select=done_at`,
  );
  return stage?.done_at != null;
}

async function plan(projectId: string, title: string, date: string): Promise<void> {
  await call("item_update", {
    item_id: await itemId(projectId, title),
    changes: { planned_date: date },
  });
}

const historyLength = (page: Page) => page.evaluate(() => window.history.length);

test("an Admin's rows: late first, a bar with a part per group, the next step, and the finished ones folded", async ({
  page,
}, info) => {
  const client = nameOf(info, "strips");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  await plan(projectId, "Fresh", todayIST());
  await plan(projectId, "Ready B", addISTDays(todayIST(), -2));
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);

  // Late first, then by date, then the ones without a date in the list's order.
  const open = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]');
  await expect(open).toHaveCount(4);
  await expect(open.nth(0)).toContainText("Ready B");
  await expect(open.nth(0)).toContainText("2 days late");
  await expect(open.nth(0)).toContainText(day(addISTDays(todayIST(), -2)));
  await expect(open.nth(1)).toContainText("Fresh");
  await expect(open.nth(1)).toContainText("Today");
  await expect(open.nth(2)).toContainText("Grouped");
  await expect(open.nth(2)).toContainText("No date");
  await expect(open.nth(3)).toContainText("Ready A");

  // One bar, a part per group as long as it has stages (the untitled one, Edit, Review); a phone says
  // the count in the row's quiet line instead.
  if (laptop(page)) {
    const bar = itemRow(page, "Grouped").locator('[data-slot="group-bar"]');
    await expect(bar).toHaveAttribute("title", "Stages 1/1 · Edit 2/3 · Review 0/1");
    await expect(bar.getByRole("img", { name: "3 of 5 stages done" })).toBeVisible();
    expect(
      await bar
        .locator('[data-slot="group-bar-part"]')
        .evaluateAll((parts) => parts.map((part) => (part as HTMLElement).style.flexGrow)),
    ).toEqual(["1", "3", "1"]);
  } else {
    await expect(itemRow(page, "Grouped")).toContainText("3/5");
  }

  // The next step, by its stage's name; once every stage is ticked, Mark done. Of the ready
  // ones only the first in the list is the page's solid green (owner, 15 and 21 Oct 2026).
  await expect(nextButton(page, "Grouped")).toHaveText("Next:Export");
  await expect(nextButton(page, "Grouped")).toHaveAccessibleName("Tick Export");
  await expect(nextButton(page, "Fresh")).toHaveText("Next:Stage 1");
  for (const [title, look] of [
    ["Ready B", "approve"],
    ["Ready A", "secondary"],
  ] as const) {
    await expect(markDone(page, title)).toHaveAttribute("data-variant", look);
    await expect(nextButton(page, title)).toHaveCount(0);
  }
  await expect(page.locator('[data-variant="approve"]:visible')).toHaveCount(1);

  // Marked done, the row fades until its Undo has passed; Undo brings it back.
  await markDone(page, "Ready A").click();
  await expect(itemRow(page, "Ready A")).toHaveAttribute("data-held", "");
  await expect(page.getByText("Marked Ready A done")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(itemRow(page, "Ready A")).not.toHaveAttribute("data-held", "");

  // Checkboxes only in Select mode, which takes the rows' own buttons away (its bar does it).
  await expect(boxes(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(boxes(page)).toHaveCount(4);
  await expect(page.locator('[data-slot="cycle-items"] [data-slot^="today-item-"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(boxes(page)).toHaveCount(0);
  await expect(markDone(page, "Ready A")).toBeVisible();

  // The finished ones wait under one line that counts them, each with its state, opened in place.
  const before = await historyLength(page);
  await expect(finished(page).locator("summary")).toHaveText("1 done · 1 closed");
  await expect(itemRow(page, "Finished")).toBeHidden();
  await finished(page).locator("summary").click();
  await expect(itemRow(page, "Finished")).toHaveText(/^Finished\s*Done$/);
  await expect(itemRow(page, "Dropped")).toHaveText(/^Dropped\s*Closed$/);
  expect(await historyLength(page)).toBe(before);
  await expectNoHorizontalScroll(page);
  await removeClientFixture(client);
});

test.describe("the Owner's rows", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a name, one fact and the bar; Select and Add deliverable are in the project's ⋯", async ({
    page,
  }, info) => {
    const client = nameOf(info, "owner rows");
    const clientId = await workClient(client);
    const projectId = await listProject(clientId);
    await plan(projectId, "Fresh", todayIST());
    await plan(projectId, "Ready B", addISTDays(todayIST(), -2));
    await page.goto(`/clients/${clientId}/projects/${projectId}`);
    await hydrated(page);
    const open = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]');
    await expect(open.nth(0)).toHaveText(/^Ready B\s*2 days late\s*1\/1$/);
    await expect(open.nth(1)).toHaveText(/^Fresh\s*Today\s*0\/1$/);
    await expect(open.nth(2)).toHaveText(/^Grouped\s*No date\s*3\/5$/);
    // One button a row, the row itself: nothing to do on it, and no controls beside the month.
    await expect(open.nth(0).getByRole("button")).toHaveCount(1);
    await expect(page.locator('[data-slot="select-mode"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="add-item"]')).toHaveCount(0);

    // Both are in ⋯. Select shows the checkboxes and the bar, and Done leaves it.
    const menu = page.getByRole("button", { name: "Actions for List work" });
    await menu.click();
    await page.getByRole("menuitem", { name: "Select deliverables" }).click();
    await expect(boxes(page)).toHaveCount(4);
    await page.getByRole("checkbox", { name: "Select Fresh" }).click();
    await expect(page.locator('[data-slot="bulk-bar"]')).toContainText("1 selected");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(boxes(page)).toHaveCount(0);
    await menu.click();
    await page.getByRole("menuitem", { name: "Add deliverable" }).click();
    await expect(page.getByRole("dialog", { name: "Add a deliverable" })).toBeVisible();
    await removeClientFixture(client);
  });
});

test("the bars and the buttons line up row to row; a phone's row keeps 44 px targets", async ({
  page,
}, info) => {
  const client = nameOf(info, "columns");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  await plan(projectId, "Ready B", addISTDays(todayIST(), -2));
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  const rows = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]');
  await expect(rows).toHaveCount(4);
  await expectNoHorizontalScroll(page);

  if (laptop(page)) {
    // The bars start in one column, whatever the button beside them says, and the buttons end in one.
    const edges = await rows.evaluateAll((nodes) =>
      nodes.map((node) => ({
        bar: Math.round(
          node.querySelector('[data-slot="group-bar"]')!.getBoundingClientRect().left,
        ),
        button: Math.round(
          node.querySelector('[data-slot^="today-item-"]')!.getBoundingClientRect().right,
        ),
      })),
    );
    expect(new Set(edges.map((edge) => edge.button)).size, "the buttons end together").toBe(1);
    const spread = edges.map((edge) => edge.bar);
    // A long stage name widens its own button: the others stay in one column.
    expect(
      new Set(spread).size,
      `the bars start together: ${spread.join(", ")}`,
    ).toBeLessThanOrEqual(1);
  } else {
    for (const [index, line] of (await rows.all()).entries()) {
      const box = await line.locator('[data-slot^="today-item-"]').boundingBox();
      expect(box!.height, `row ${index + 1}'s button`).toBeGreaterThanOrEqual(44);
      expect((await line.boundingBox())!.height, `row ${index + 1}`).toBeGreaterThanOrEqual(56);
      // No bar on a phone: its count is in the quiet line.
      await expect(line.locator('[data-slot="group-bar"]')).toBeHidden();
    }
    for (const control of ["select-mode", "add-item", "cycle-tab", "project-details-row"]) {
      const target = page.locator(`[data-slot="${control}"]`).first();
      if ((await target.count()) === 0) continue;
      expect((await target.boundingBox())!.height, control).toBeGreaterThanOrEqual(44);
    }
  }
  await removeClientFixture(client);
});

test("the heading reads whole beside Select and Add, at 375, 430 and 320 (owner 23 Oct)", async ({
  page,
}, info) => {
  test.skip((page.viewportSize()?.width ?? 1280) >= 768, "the phone's heading row");
  const client = nameOf(info, "heading");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  const heading = page.locator("#cycle-items-title");
  await expect(heading).toHaveText("Deliverables");
  const head = page.locator('section[aria-labelledby="cycle-items-title"] > div').first();
  await expect(head.getByRole("button", { name: "Select" })).toBeVisible();
  await expect(head.locator('[data-slot="add-item"]')).toBeVisible();
  const width = page.viewportSize()!.width;
  // This phone's width, then the narrowest phone: where the row is too tight its controls wrap
  // under the heading, and the heading is never cut.
  for (const shown of [width, 320]) {
    await page.setViewportSize({ width: shown, height: page.viewportSize()!.height });
    const fit = await head.evaluate((row) => {
      const title = row.querySelector<HTMLElement>("#cycle-items-title")!;
      const box = row.getBoundingClientRect();
      const titleBox = title.getBoundingClientRect();
      // Every control in the row, the heading's neighbours.
      const others = [...row.querySelectorAll<HTMLElement>("button, a")].map((control) =>
        control.getBoundingClientRect(),
      );
      const range = document.createRange();
      range.selectNodeContents(title);
      const text = range.getBoundingClientRect();
      return {
        titleCut: title.scrollWidth > title.clientWidth || text.right > titleBox.right + 0.5,
        titleInside: titleBox.left >= box.left - 0.5 && titleBox.right <= box.right + 0.5,
        overlaps: others.some(
          (other) =>
            other.left < text.right - 0.5 &&
            other.right > text.left + 0.5 &&
            other.top < text.bottom - 0.5 &&
            other.bottom > text.top + 0.5,
        ),
        controlsInside: others.every(
          (other) => other.left >= 0 && other.right <= document.documentElement.clientWidth,
        ),
        ellipsis: getComputedStyle(title).textOverflow === "ellipsis",
      };
    });
    expect(fit.titleCut, `${shown}: the heading is not cut`).toBe(false);
    expect(fit.titleInside, `${shown}: the heading inside the row`).toBe(true);
    expect(fit.overlaps, `${shown}: nothing drawn over the heading`).toBe(false);
    expect(fit.controlsInside, `${shown}: every control on the screen`).toBe(true);
    expect(fit.ellipsis, `${shown}: no ellipsis`).toBe(false);
    await expectNoHorizontalScroll(page);
    await head.screenshot({ path: info.outputPath(`deliverables-heading-${shown}.png`) });
  }
  await removeClientFixture(client);
});

test("the loading screen traces the list: the month, the first row and a row's height", async ({
  page,
}, info) => {
  const client = nameOf(info, "skeleton");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  // The outline is a dated project's: each name, and its day under it. "Needs a date" comes only
  // while something has none (its own list, above this one).
  await serviceUpdate(`project_items?project_id=eq.${projectId}&planned_date=is.null`, {
    planned_date: todayIST(),
  });
  const boxesOf = (selectors: Record<string, string>) =>
    page.evaluate((entries) => {
      const found: Record<string, { top: number; height: number } | null> = {};
      for (const [name, selector] of Object.entries(entries)) {
        const element = [...document.querySelectorAll<HTMLElement>(selector)].find(
          (candidate) =>
            candidate.getBoundingClientRect().height > 0 && candidate.checkVisibility(),
        );
        const box = element?.getBoundingClientRect();
        found[name] = box ? { top: box.top + window.scrollY, height: box.height } : null;
      }
      return found;
    }, selectors);
  const session = await ownSession(page, admin.email, admin.password);
  // The page's own one read since v2.0 X3 (`project_page()`); `project_items` is no longer the
  // page's to hold (X5+ M7).
  const held = await holdReads("/rest/v1/rpc/project_page", session);
  try {
    await page.goto(`/clients/${clientId}/projects/${projectId}`, { waitUntil: "commit" });
    const loading = page.locator('[data-slot="loading-project"]');
    await expect(loading).toBeVisible();
    await expect.poll(() => held.caught()).toBe(true);
    const BODY = '[data-slot="loading-project"] > div[aria-hidden]';
    const skeleton = await boxesOf({
      top: BODY,
      head: `${BODY} [data-slot="loading-cycle-items"] > div`,
      row: `${BODY} [data-slot="loading-work-rows"] > li`,
    });
    held.release();
    await expect(loading).toHaveCount(0);
    await expectSettled(page);
    await hydrated(page);
    const SECTION = 'section[aria-labelledby="cycle-items-title"]';
    const settled = await boxesOf({
      top: '[data-slot="project-page"]',
      head: `${SECTION} > div`,
      row: `${SECTION} [data-slot="item-row"]`,
    });
    // Measured from the content's top: the title bar above it is the shared header's (its own
    // trace is the back control's), this one's is the list's.
    const grown = settled.head!.height - skeleton.head!.height;
    if (laptop(page)) expect(Math.abs(grown), "the month's line").toBeLessThanOrEqual(1);
    expect(
      Math.abs(settled.head!.top - settled.top!.top - (skeleton.head!.top - skeleton.top!.top)),
      "the month stays put",
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        settled.row!.top - settled.top!.top - grown - (skeleton.row!.top - skeleton.top!.top),
      ),
      "the first row stays put",
    ).toBeLessThanOrEqual(1);
    // A row with one quiet line under its name (its day) is the outline's height.
    const one = await itemRow(page, "Ready A").evaluate(
      (node) => node.getBoundingClientRect().height,
    );
    expect(Math.abs(one - skeleton.row!.height), "a row's height").toBeLessThanOrEqual(1);
  } finally {
    held.release();
    await removeClientFixture(client);
  }
});

test("the whole row opens the deliverable: a click anywhere, Enter or Space; in Select mode a tap selects", async ({
  page,
}, info) => {
  const client = nameOf(info, "open");
  const clientId = await workClient(client);
  const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "Open work",
    recurrence: "monthly",
    stages: ["Stage 1"],
    items: ["Reel A", "Reel B"],
  });
  for (const title of ["Reel A", "Reel B"]) await plan(projectId, title, todayIST());
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  const sheet = itemPanel(page);

  // Anywhere on the row that is not its button: here its quiet line.
  await clickRowAt(page, "Reel A", META);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Reel A" })).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();

  // The keyboard: the row is one button, Enter and Space open it.
  for (const key of ["Enter", "Space"]) {
    await itemRow(page, "Reel A").getByRole("button", { name: "Reel A", exact: true }).focus();
    await page.keyboard.press(key);
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
  }

  // The row's own button keeps its tap: it ticks, and nothing opens.
  await nextButton(page, "Reel A").click();
  await expect(page.getByText("Ticked Stage 1 on Reel A", { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();

  // Select mode: a tap on the row ticks its box instead.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.locator('[data-slot="select-hint"]')).toHaveText(
    "Select deliverables, then choose an action.",
  );
  const box = itemRow(page, "Reel B").getByRole("checkbox", { name: "Select Reel B" });
  await clickRowAt(page, "Reel B", META);
  await expect(box).toHaveAttribute("aria-checked", "true");
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-slot="select-hint"]')).toHaveCount(0);
  // The list reserves the bar's height while selecting: scrolled to the end, the last row sits
  // clear of the floating bar, and a second tap on it clears it again.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bar = page.locator('[data-slot="bulk-bar"]');
  await expect(bar).toBeVisible();
  await expect
    .poll(async () => {
      const [last, over] = await Promise.all([
        itemRow(page, "Reel B").boundingBox(),
        bar.boundingBox(),
      ]);
      return last!.y + last!.height <= over!.y;
    })
    .toBe(true);
  await clickRowAt(page, "Reel B", META);
  await expect(box).toHaveAttribute("aria-checked", "false");
  await expect(bar).toHaveCount(0);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await removeClientFixture(client);
});

test("with the notifications band showing, the Select bar sits above it and the last row still clears the bar", async ({
  page,
}, info) => {
  const client = nameOf(info, "band");
  const clientId = await workClient(client);
  const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "Band work",
    recurrence: "monthly",
    stages: ["Stage 1"],
    items: ["Clip A", "Clip B"],
  });
  for (const title of ["Clip A", "Clip B"]) await plan(projectId, title, todayIST());
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  // The seeded Admin has no device that has received a push, so the band shows ("off").
  const band = page.locator('[data-slot="push-banner"]');
  await expect(band).toBeVisible();

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await clickRowAt(page, "Clip B", META);
  const bar = page.locator('[data-slot="bulk-bar"]');
  await expect(bar).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect
    .poll(async () => {
      const [over, under, last] = await Promise.all([
        bar.boundingBox(),
        band.boundingBox(),
        itemRow(page, "Clip B").boundingBox(),
      ]);
      // The bar's box ends above the band's (no overlap), and the last row ends above the bar.
      return over!.y + over!.height <= under!.y && last!.y + last!.height <= over!.y;
    })
    .toBe(true);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await removeClientFixture(client);
});

test("Next ticks its stage in one tap with Undo, and Mark done takes its place once all are ticked", async ({
  page,
}, info) => {
  const client = nameOf(info, "ticks");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);

  await nextButton(page, "Grouped").click();
  await expect(page.getByText("Ticked Edit · Export on Grouped", { exact: true })).toBeVisible();
  await expect.poll(() => stageDone("Grouped", projectId, "Export")).toBe(true);
  await expect(nextButton(page, "Grouped")).toHaveText("Next:Revision 1");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Unticked Edit · Export on Grouped", { exact: true })).toBeVisible();
  await expect.poll(() => stageDone("Grouped", projectId, "Export")).toBe(false);
  await expect(nextButton(page, "Grouped")).toHaveText("Next:Export");

  await nextButton(page, "Fresh").click();
  await expect(page.getByText("Ticked Stage 1 on Fresh", { exact: true })).toBeVisible();
  await expect.poll(() => stageDone("Fresh", projectId, "Stage 1")).toBe(true);
  await expect(markDone(page, "Fresh")).toBeVisible();
  await expect(nextButton(page, "Fresh")).toHaveCount(0);

  // A done deliverable's stages only read.
  await finished(page).locator("summary").click();
  const panel = await openItem(page, "Finished");
  await expect(panel.locator('[data-slot="item-when"]')).toContainText("Done");
  await panel.locator('[data-slot="item-stage-group-heading"]').click();
  await expect(panel.getByRole("checkbox", { name: "Stage 1" })).toBeDisabled();
  await expect(panel.locator('[data-slot="item-next-stage"]')).toHaveCount(0);
  await removeClientFixture(client);
});

test("the panel opens at the next stage: finished groups one line each, what is ticked stays, neutral ticks, Edit details, Move in ⋯", async ({
  page,
}, info) => {
  const client = nameOf(info, "sheet");
  const clientId = await workClient(client);
  const projectId = await listProject(clientId);
  await plan(projectId, "Grouped", addISTDays(todayIST(), -1));
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  const sheet = await openItem(page, "Grouped");
  await expect(sheet.locator('[data-slot="item-when"]')).toHaveText(
    new RegExp(`^1 day late\\s*Planned ${day(addISTDays(todayIST(), -1))}$`),
  );
  // The finished group and the one to come are a line each; Edit, in work, starts at its next stage.
  await expect
    .poll(() => groups(sheet))
    .toEqual([
      ["Stages 1/1", 0],
      ["Edit 2/3", 1],
      ["Review 0/1", 0],
    ]);
  const exportBox = sheet.getByRole("checkbox", { name: "Export" });
  await expect(exportBox).toHaveAttribute("data-next", "");

  // A group's line opens all of it, and folds it back: a view, no history.
  const before = await historyLength(page);
  const edit = sheet.getByRole("button", { name: /^Edit 2\/3/ });
  await edit.click();
  await expect(edit).toHaveAttribute("aria-expanded", "true");
  await expect(sheet.getByRole("checkbox")).toHaveCount(3);
  // A ticked box is neutral, never red (red is urgent or destructive only, ADR-0015).
  const red = await sheet.evaluate((node) => {
    const probe = document.createElement("span");
    probe.style.backgroundColor = "var(--danger)";
    node.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  const colours = await sheet
    .locator('[data-slot="item-stage-tick"][aria-checked="true"] [data-slot="item-stage-box"]')
    .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor));
  expect(colours).toHaveLength(2);
  for (const colour of colours) expect(colour).not.toBe(red);
  await edit.click();
  await expect(sheet.getByRole("checkbox")).toHaveCount(1);
  expect(await historyLength(page)).toBe(before);

  // A tick here says what happened, and its box is its undo (the panel covers the toasts): it stays
  // where it is, ticked, though its group is finished now.
  await exportBox.click();
  await expect(page.getByText("Ticked Edit · Export on Grouped", { exact: true })).toBeVisible();
  await expect(exportBox).toHaveAttribute("aria-checked", "true");
  await expect(sheet.locator('[data-slot="item-next-stage"]')).toHaveText("Next: Revision 1");
  await exportBox.click();
  await expect(page.getByText("Unticked Edit · Export on Grouped", { exact: true })).toBeVisible();
  await expect(exportBox).toHaveAttribute("aria-checked", "false");

  // The foot's one button ticks the next stage too; closed and opened again, Edit is one line.
  await sheet.locator('[data-slot="item-next-stage"]').click();
  await expect(exportBox).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => stageDone("Grouped", projectId, "Export")).toBe(true);
  await page.goBack();
  await expect(sheet).toBeHidden();
  await openItem(page, "Grouped");
  await expect
    .poll(() => groups(sheet))
    .toEqual([
      ["Stages 1/1", 0],
      ["Edit 3/3", 0],
      ["Review 0/1", 1],
    ]);

  await expect(sheet.getByRole("button", { name: "Edit details", exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "History" })).toBeVisible();
  await sheet.getByRole("button", { name: "More for Grouped" }).click();
  // "Grouped" is first in the list: it cannot move up.
  await expect(page.getByRole("menuitem", { name: "Move up" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(page.getByText("Moved Grouped down", { exact: true })).toBeVisible();
  await removeClientFixture(client);
});

/** The production shape (owner, 2026-10-17): twelve long-named stages in one list. */
const LONG_STAGES = [
  "Concept note and reference board for the client",
  "Moodboard",
  "Script draft",
  "Script sent for internal approval round 1",
  "Script sent for internal approval round 2",
  "Shoot planning",
  "Location recce",
  "Shoot",
  "Rough cut",
  "Sent for Internal Approval Round 1",
  "Final edit",
  "Posted",
];

/** "Pre Production" (planned 2 days ago: late) and "Reel 1", both with the twelve stages. */
async function longProject(clientId: string): Promise<string> {
  const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "Long work",
    recurrence: "monthly",
    stages: LONG_STAGES,
    items: ["Pre Production", "Reel 1"],
  });
  await plan(projectId, "Pre Production", addISTDays(todayIST(), -2));
  await tick(await itemId(projectId, "Reel 1"), LONG_STAGES.slice(0, 11));
  return projectId;
}

/** The panel's ⋯, then one of its actions. */
async function panelAction(page: Page, title: string, action: string): Promise<void> {
  await itemPanel(page)
    .getByRole("button", { name: `More for ${title}` })
    .click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

test("twelve long-named stages × 2: one-line buttons, every name whole in the panel, the tip and Group stages", async ({
  page,
}, info) => {
  const client = nameOf(info, "long");
  const clientId = await workClient(client);
  const projectId = await longProject(clientId);
  await page.goto(`/clients/${clientId}/projects/${projectId}`);
  await hydrated(page);
  const phone = !laptop(page);

  // Late first; each row's Next stays one line, cut with an ellipsis, its name in full on hover.
  const rows = page.locator('[data-slot="cycle-items"] > [data-slot="item-row"]');
  await expect(rows.nth(0)).toContainText("Pre Production");
  await expect(rows.nth(0)).toContainText("2 days late");
  await expect(nextButton(page, "Pre Production")).toHaveAttribute(
    "title",
    `Tick ${LONG_STAGES[0]}`,
  );
  const nextBox = await nextButton(page, "Pre Production").boundingBox();
  // A laptop: the small button's own height and 2 px (28 px, or 32 in the laptop's look, ADR-0021).
  const oneLine = phone ? 44 : (await inSoft(page)) ? 34 : 30;
  expect(nextBox!.height, "Next stays one line").toBeLessThanOrEqual(oneLine);
  if (!phone) {
    const rowBox = await itemRow(page, "Pre Production").boundingBox();
    expect(rowBox!.height, "a laptop row is one short row").toBeLessThanOrEqual(64);
  }
  await expectNoHorizontalScroll(page);

  // Opened: one group, its twelve stages from the first on; every name in full, never cut (the
  // owner's truncation rule: the opened view shows the full text).
  const sheet = await openItem(page, "Pre Production");
  const stages = sheet.locator('[data-slot="item-stage-tick"]');
  await expect(stages).toHaveCount(12);
  const names = await stages.evaluateAll((nodes) =>
    nodes.map((node) => {
      const name = node.querySelector<HTMLElement>("span:last-child")!;
      return { text: name.textContent, cut: name.scrollHeight > name.clientHeight + 1 };
    }),
  );
  expect(names.map((name) => name.text)).toEqual([...LONG_STAGES]);
  for (const name of names) expect(name.cut, `${name.text} is shown in full`).toBe(false);
  await expect(stages.first()).toHaveAttribute("data-next", "");
  await expectNoHorizontalScroll(page);

  // Edit stages says the quieter way to do another round (two numbered rounds typed as stages).
  await panelAction(page, "Pre Production", "Edit stages");
  await expect(page.locator('[data-slot="grouped-stages-tip"]')).toContainText(
    "Another revision round",
  );
  await page.goBack();
  await expect(page.locator('[data-slot="grouped-stages-tip"]')).toHaveCount(0);
  await expect(sheet).toBeVisible();

  // Group stages: the Admin chooses the starts and names; nothing changes until then.
  await panelAction(page, "Pre Production", "Group stages…");
  const dialog = page.locator('[data-slot="group-stages-dialog"]');
  await expect(dialog).toBeVisible();
  const startAt = (name: string) =>
    dialog.locator('[data-slot="group-stages-start"]', { hasText: name });
  await startAt("Shoot planning").click();
  await startAt("Rough cut").click();
  const groupNames = dialog.locator('[data-slot="group-stages-name"]');
  await expect(groupNames).toHaveCount(3);
  await dialog.getByRole("button", { name: "Group stages" }).click();
  await expect(dialog.locator('[data-slot="form-alert"]')).toHaveText(/Give every group a name/);
  await groupNames.nth(0).fill("Concept");
  await groupNames.nth(1).fill("Shoot");
  await groupNames.nth(2).fill("Post");
  await dialog.getByRole("button", { name: "Group stages" }).click();
  await expect(
    page.getByText("Grouped the stages of Pre Production", { exact: true }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();
  // The panel shows the groups: Concept, in work, with its stages, the other two a line each.
  await expect
    .poll(() => groups(sheet))
    .toEqual([
      ["Concept 0/5", 5],
      ["Shoot 0/3", 0],
      ["Post 0/4", 0],
    ]);
  await sheet.getByRole("button", { name: "More for Pre Production" }).click();
  await expect(page.getByRole("menuitem", { name: "Group stages…" })).toHaveCount(0);
  // One Escape a layer: the menu, then the panel.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  // The other deliverable is untouched (never automatic).
  await openItem(page, "Reel 1");
  await expect.poll(() => groups(sheet)).toEqual([["Stages 11/12", 1]]);
  await removeClientFixture(client);
});

test.describe("the list and the panel, installed (ARCHITECTURE §14.2)", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name === "desktop", "the phone widths, 375 and 430");
  });

  test("back closes Select mode, the panel and its menu in turn, and one more leaves for the client", async ({
    page,
  }, info) => {
    const client = nameOf(info, "back");
    const clientId = await workClient(client);
    const projectId = await listProject(clientId);
    const work = `/clients/${clientId}`;
    const here = new RegExp(`/projects/${projectId}$`);
    const openProject = async () => {
      await page
        .locator('[data-slot="client-project"]', { hasText: "List work" })
        .getByRole("link")
        .click();
      await expect(page).toHaveURL(here);
      await hydrated(page);
    };
    await runInstalled(page);
    await page.goto(work);
    await hydrated(page);
    await openProject();

    // The fold and a tick add nothing: one back leaves the page.
    const before = await historyLength(page);
    await finished(page).locator("summary").click();
    await nextButton(page, "Fresh").click();
    await expect(page.getByText("Ticked Stage 1 on Fresh", { exact: true })).toBeVisible();
    expect(await historyLength(page)).toBe(before);
    await expectBackStack(page, [{ url: new RegExp(`${work}$`) }]);

    // Back closes Select mode first, then leaves.
    await openProject();
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await expect(boxes(page).first()).toBeVisible();
    await expectBackStack(page, [
      { closes: boxes(page).first(), url: here },
      { url: new RegExp(`${work}$`) },
    ]);

    // The panel, and its ⋯ over it: back closes the menu, then the panel, then leaves.
    await openProject();
    const sheet = await openItem(page, "Fresh");
    await sheet.getByRole("button", { name: "More for Fresh" }).click();
    const menuItem = page.getByRole("menuitem", { name: "Edit stages" });
    await expect(menuItem).toBeVisible();
    await expectBackStack(page, [
      { closes: menuItem, url: here },
      { closes: sheet, url: here },
      { url: new RegExp(`${work}$`) },
    ]);
    await removeClientFixture(client);
  });

  test("Details is a panel, and Group stages a layer over the deliverable: back closes the top one", async ({
    page,
  }, info) => {
    const client = nameOf(info, "group-back");
    const clientId = await workClient(client);
    const projectId = await longProject(clientId);
    const work = `/clients/${clientId}`;
    const here = new RegExp(`/projects/${projectId}$`);
    await runInstalled(page);
    await page.goto(work);
    await hydrated(page);
    await page
      .locator('[data-slot="client-project"]', { hasText: "Long work" })
      .getByRole("link")
      .click();
    await expect(page).toHaveURL(here);
    await hydrated(page);
    await page.locator('[data-slot="project-details-row"]').getByRole("button").click();
    const details = page.locator('[data-slot="project-details"]');
    await expect(details).toContainText("Monthly");
    await expectBackStack(page, [{ closes: details, url: here }]);

    const sheet = await openItem(page, "Pre Production");
    await panelAction(page, "Pre Production", "Group stages…");
    const dialog = page.locator('[data-slot="group-stages-dialog"]');
    await expect(dialog).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectBackStack(page, [
      { closes: dialog, url: here },
      { closes: sheet, url: here },
      { url: new RegExp(`${work}$`) },
    ]);
    await removeClientFixture(client);
  });
});
