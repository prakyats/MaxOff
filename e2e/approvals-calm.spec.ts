import type { Locator, Page, TestInfo } from "@playwright/test";

import {
  approvalRow,
  at,
  calmTeam,
  clearApprovals,
  emailOf,
  handedIn,
  ids,
  isPhone,
  makeTask,
  openToday,
  owner,
  PASSWORD,
  PEOPLE,
  reviewSheet,
  tab,
  tapAndBack,
  today,
} from "./calm-day";
import { expect, test } from "./fixtures";
import {
  animationsSettled,
  approvalRowOf,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  openReview,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
} from "./helpers";
import { addISTDays, formatShortDay, systemClock } from "../src/core/time";
import { dayHours, hhmm } from "./working-hours-day";

/**
 * The Owner's calm Approvals (owner 22 Dec 2026, version A of the approved sample): one line a row, a
 * first name and one fact, the kinds in their own groups, a long group folded to its oldest three, and
 * two columns on a laptop. **Whatever a row no longer says is in the panel its line opens, and Back
 * returns to the same place**: every such tap is made here at 1280, 375 and 430 px (installed on the
 * phones). What the owner's rule of 23 Dec 2026 ("nothing is lost") put back is here too: the reason
 * given with a day, a group that stays open, and every way in but the tab with nothing folded. An
 * Admin's Approvals is as it was: `task-lists.spec.ts`.
 *
 * In the working-hours projects (playwright.config.ts), with the calm Today's people (`calm-day.ts`):
 * alone, so the groups hold only what a test puts there.
 */

calmTeam();
test.use({ storageState: storageStateFor("owner") });

const group = (page: Page, id: string) =>
  page.locator(`[data-slot="approval-group"][data-group="${id}"]`);
const rowsOf = (page: Page, id: string) => group(page, id).locator('[data-slot="approval-row"]');
/** A row as read: the name, then its one fact. */
async function words(row: Locator): Promise<string> {
  const parts = row.locator('[data-slot="approval-title"], [data-slot="approval-detail"]');
  return (await parts.allTextContents()).join(" · ").replace(/\s/g, " ");
}
const openApprovals = (page: Page, info: TestInfo) => openToday(page, info, "/approvals");

/** Files the handed-in version holds in Drive, as a finished upload leaves them. */
async function files(taskId: string, who: string, names: readonly string[]): Promise<void> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const [submission] = await serviceSelect<{ id: string }>(
    `task_submissions?task_id=eq.${taskId}&select=id`,
  );
  for (const name of names) {
    await serviceInsert("handin_files", {
      org_id: org?.id,
      task_id: taskId,
      version: 1,
      submission_id: submission?.id,
      added_by: who,
      name,
      relative_path: "",
      size_bytes: 1_000_000,
      state: "done",
      account_sub: "e2e-account",
      drive_file_id: `e2e-${name}`,
      done_at: systemClock().toISOString(),
      check_kind: "size_only",
    });
  }
}

test("one line a row: a first name and one fact; the rest is in its panel, and Back returns", async ({
  page,
}, info) => {
  await clearApprovals();
  const day = (n: number) => formatShortDay(addISTDays(today, n), today);
  await serviceInsert("attendance_days", {
    member_id: ids.bhavin,
    work_date: addISTDays(today, -3),
    state: "pending_review",
    final_status: "absent",
    proposed_by_system: true,
  });
  await serviceInsert("attendance_days", {
    member_id: ids.anika,
    work_date: addISTDays(today, -2),
    state: "pending_review",
    submitted_choice: "present",
    submitted_at: at(-2, "10:31"),
    started_at: at(-2, "10:31"),
    late_minutes: 31,
    late_reason: "Rain, no autos",
  });
  // A half day chosen at the Start day prompt, with a reason: it is the day's own event's.
  const halfDay = await serviceInsert<{ id: string }>("attendance_days", {
    member_id: ids.chitra,
    work_date: addISTDays(today, -1),
    state: "pending_review",
    submitted_choice: "half_day",
    submitted_at: at(-1, "09:40"),
  });
  await serviceInsert("attendance_events", {
    attendance_day_id: halfDay.id,
    action: "submitted",
    to_status: "half_day",
    reason: "Fever since last night, the doctor is at 1 pm",
  });
  await rpcAs(emailOf(info, "chitra"), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: addISTDays(today, 40),
    end_date: addISTDays(today, 40),
    reason: "A family function out of town",
  });
  await serviceInsert("extra_work_notes", {
    member_id: ids.bhavin,
    work_date: addISTDays(today, -1),
    kind: "overtime",
    duration_minutes: 120,
    note: "The hotel night shoot ran late",
    state: "submitted",
  });
  const [category] = await serviceSelect<{ id: string; name: string }>(
    "list_items?list_key=eq.expense_category&archived_at=is.null&select=id,name&order=position&limit=1",
  );
  await rpcAs(emailOf(info, "anika"), PASSWORD, "expense_claim_submit", {
    expense_date: addISTDays(today, -1),
    amount: 385,
    category_id: category!.id,
    note: "Cab to the venue and back",
  });

  await openApprovals(page, info);
  // Each kind once, in its heading with its count, never again in its rows; nothing on the page is a
  // solid button (one solid Approve a panel).
  for (const [id, heading] of [
    ["attendance", "Attendance · 3 waiting"],
    ["leave", "Leave · 1 waiting"],
    ["extra-work", "Extra work · 1 waiting"],
    ["expenses", "Expenses · 1 waiting"],
  ] as const) {
    await expect(group(page, id).locator("h2")).toHaveText(heading);
  }
  await expect(page.locator('main [data-variant="approve"]')).toHaveCount(0);
  await expect(page.locator("main").getByRole("button", { name: "Review" })).toHaveCount(0);

  const absent = approvalRowOf(page, "attendance", ids.bhavin);
  const late = approvalRowOf(page, "attendance", ids.anika);
  const sick = approvalRowOf(page, "attendance", ids.chitra);
  const leave = approvalRowOf(page, "leave", ids.chitra);
  const note = approvalRowOf(page, "extra-work", ids.bhavin);
  const claim = approvalRowOf(page, "expenses", ids.anika);
  expect(await words(absent)).toBe(`Bhavin · Absent (proposed) · ${day(-3)}`);
  expect(await words(late)).toBe(`Anika · 31 min late · ${day(-2)}`);
  expect(await words(sick)).toBe(`Chitra · Half day · ${day(-1)}`);
  // Why, in their own words and whole, under the row and beside its Approve; nothing where none is given.
  const why = (row: Locator) => row.locator('[data-slot="approval-note"]');
  await expect(why(sick)).toHaveText("“Fever since last night, the doctor is at 1 pm”");
  expect(
    await why(sick).evaluate(
      (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1,
    ),
  ).toBe(true);
  await expect(why(absent)).toHaveCount(0);
  await expect(sick.getByRole("button", { name: "Approve" })).toBeVisible();
  expect(await words(leave)).toBe(`Chitra · ${day(40)}`);
  expect(await words(note)).toBe(`Bhavin · Overtime 2 h · ${day(-1)}`);
  expect(await words(claim)).toBe(`Anika · ₹385 · ${category!.name}`);
  // Extra work and a claim are decided in their panel: no button to press by mistake.
  for (const row of [note, claim]) await expect(row.locator("[data-variant]")).toHaveCount(0);

  const inPanel: [Locator, (string | RegExp)[]][] = [
    [absent, [PEOPLE.bhavin, "Absent (proposed)", "This week", "Correct…"]],
    [late, [PEOPLE.anika, /Started\s*10:31 am/, "31 min · “Rain, no autos”", "Approve"]],
    [sick, [PEOPLE.chitra, /Their note\s*Fever since last night/, "Correct…", "Approve"]],
    [
      leave,
      [PEOPLE.chitra, "Leave · 1 day", "A family function out of town", "Reject…", "Approve"],
    ],
    [note, [PEOPLE.bhavin, "The hotel night shoot ran late", "Decide…"]],
    [claim, [PEOPLE.anika, "Cab to the venue and back", "No receipt photo.", "Approve"]],
  ];
  for (const [row, says] of inPanel) {
    await tapAndBack(page, row.locator('[data-slot="approval-row-open"]'), {
      sheet: reviewSheet(page),
      shows: async () => {
        for (const text of says) await expect(reviewSheet(page)).toContainText(text);
      },
    });
  }
  await expectNoHorizontalScroll(page);
  await clearApprovals();
});

test("a long group shows its oldest three; Show all n opens it in place, and Approve all… opens it first", async ({
  page,
}, info) => {
  await clearApprovals();
  const who = Object.keys(PEOPLE) as (keyof typeof PEOPLE)[];
  for (let n = 0; n < 6; n += 1) {
    await rpcAs(emailOf(info, who[n % 3]!), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: addISTDays(today, 40 + n * 3),
      end_date: addISTDays(today, 40 + n * 3),
    });
  }
  await openApprovals(page, info);
  const rows = rowsOf(page, "leave");
  await expect(group(page, "leave").locator('[data-slot="approval-count"]')).toHaveText("6");
  await expect(rows).toHaveCount(3);
  const before = await page.evaluate(() => history.length);
  const all = group(page, "leave").getByRole("button", { name: "Show all 6" });
  await all.click();
  await expect(rows).toHaveCount(6);
  await expect(all).toHaveCount(0);
  // A view control: no history. The first row it brought takes the focus the button left.
  expect(await page.evaluate(() => history.length)).toBe(before);
  await expect(rows.nth(3).locator('[data-slot="approval-row-open"]')).toBeFocused();

  // From the page a lower row leads to, Back returns to the list as he left it, that row in view.
  const lower = await openReview(rows.nth(4));
  await lower.getByRole("link", { name: /'s leave$/ }).click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}\/leave$/);
  await hydrated(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/approvals$/);
  await hydrated(page);
  await expect(rows).toHaveCount(6);
  if (await reviewSheet(page).isVisible()) await page.goBack();
  await expect(rows.nth(4)).toBeInViewport();
  // It stays open while MaxOff does: over to Today by the menu, and back.
  await tab(page, "Today").click();
  await expect(page).toHaveURL(/\/today$/);
  await hydrated(page);
  await tab(page, "Approvals").click();
  await expect(page).toHaveURL(/\/approvals$/);
  await expect(rows).toHaveCount(6);

  // A link that names the group opens it in full (Today's "3 days proposed absent" names Attendance).
  await openToday(page, info, "/approvals?all=leave");
  await expect(rows).toHaveCount(6);

  // What "Approve all…" would approve is on screen behind its question; Cancel approves nothing. (Read
  // anew, the page folds its long groups again.)
  await openApprovals(page, info);
  await expect(rows).toHaveCount(3);
  await group(page, "leave").getByRole("button", { name: "Approve all…" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Approve all 6 requests?" });
  await expect(confirm).toBeVisible();
  await expect(rows).toHaveCount(6);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  const waiting = await serviceSelect<{ id: string }>(
    "leave_requests?state=eq.submitted&select=id",
  );
  expect(waiting).toHaveLength(6);

  // The seventh, while the group is open in full: it stays open, on the next refresh too.
  await rpcAs(emailOf(info, "anika"), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: addISTDays(today, 70),
    end_date: addISTDays(today, 70),
  });
  const row = rows.first();
  const sheet = await openReview(row);
  // The panel's own Approve takes the row's path: at once, with its Undo.
  await sheet.locator('[data-slot="review-approve"]').click();
  await expect(sheet).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "approved");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  // One approved and gone, one arrived: still all six in view, nothing folded away.
  await expect(group(page, "leave").locator('[data-slot="approval-count"]')).toHaveText("6");
  await expect(rows).toHaveCount(6);
  await expect(rows.filter({ has: page.locator('[data-state="approved"]') })).toHaveCount(0);
  await clearApprovals();
});

test("from an alert, the bell, a report or a message every request is on screen, none behind Show all", async ({
  page,
}, info) => {
  await clearApprovals();
  const who = Object.keys(PEOPLE) as (keyof typeof PEOPLE)[];
  for (let n = 0; n < 6; n += 1) {
    await rpcAs(emailOf(info, who[n % 3]!), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: addISTDays(today, 40 + n * 3),
      end_date: addISTDays(today, 40 + n * 3),
    });
  }
  const rows = rowsOf(page, "leave");
  const inFull = async (address: RegExp) => {
    await expect(page).toHaveURL(address);
    await hydrated(page);
    await expect(rows).toHaveCount(6);
    await expect(page.locator('[data-slot="approval-show-all"]')).toHaveCount(0);
  };
  if (isPhone(info)) await runInstalled(page);

  // The bell's own row for the last request: the alert's link, as the database wrote it.
  const [alert] = await serviceSelect<{ id: string; link: string }>(
    `notifications?recipient_id=eq.${await memberIdOf(owner.email)}&link=eq./approvals&select=id,link&order=created_at.desc&limit=1`,
  );
  await page.goto(`/open?n=${alert!.id}`);
  await inFull(/\/approvals\?all=all$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);

  // A push, an email and the morning message say the page; the task reminder says its Tasks too.
  await page.goto(`/open?to=${encodeURIComponent("/approvals")}`);
  await inFull(/\/approvals\?all=all$/);
  await page.goto(`/open?to=${encodeURIComponent("/approvals#tasks")}`);
  await inFull(/\/approvals\?all=all#tasks$/);

  // The two reports' own way in.
  for (const [report, link] of [
    [
      `/reports/end-of-day/${today}`,
      page.locator("main").getByRole("link", { name: /Waiting in Approvals/ }),
    ],
    ["/reports/month", page.locator('[data-slot="team-month-waiting"]')],
  ] as const) {
    await page.goto(report);
    await hydrated(page);
    await link.locator("visible=true").first().click();
    await inFull(/\/approvals\?all=all$/);
  }

  // By the menu it opens calm, the oldest three, also right after an alert had shown them all.
  await page.goto(`/open?to=${encodeURIComponent("/approvals")}`);
  await inFull(/\/approvals\?all=all$/);
  await tab(page, "Today").click();
  await expect(page).toHaveURL(/\/today$/);
  await hydrated(page);
  await tab(page, "Approvals").click();
  await expect(page).toHaveURL(/\/approvals$/);
  await expect(rows).toHaveCount(3);
  await clearApprovals();
});

test("a leave is approved in its panel too, and Undo puts it back", async ({ page }, info) => {
  await clearApprovals();
  await rpcAs(emailOf(info, "chitra"), PASSWORD, "leave_submit", {
    type: "half_day",
    half: "morning",
    start_date: addISTDays(today, 40),
    end_date: addISTDays(today, 40),
  });
  await openApprovals(page, info);
  const row = approvalRowOf(page, "leave", ids.chitra);
  expect(await words(row)).toBe(
    `Chitra · Morning off · ${formatShortDay(addISTDays(today, 40), today)}`,
  );
  const sheet = await openReview(row);
  // The panel says the whole name, its link too.
  await expect(sheet.getByRole("link", { name: `${PEOPLE.chitra}'s leave` })).toBeVisible();
  await sheet.locator('[data-slot="review-approve"]').click();
  await expect(sheet).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "approved");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row).toHaveAttribute("data-state", "waiting");
  await clearApprovals();
});

test("a task's panel lists the hand-in's files by name, on Approvals and from Today; a lost read says so", async ({
  page,
}, info) => {
  await clearApprovals();
  const task = await makeTask("portraits at the library", [ids.anika], at(3, "18:00"));
  await handedIn(info, task, "anika", "Every portrait, in two crops.");
  await files(task, ids.anika, ["Portraits_01.zip", "Contact sheet.pdf"]);

  const shows = async () => {
    const sheet = reviewSheet(page);
    // Who, by full name, when, and which version its files are.
    await expect(sheet).toContainText(new RegExp(`Handed in\\s*${PEOPLE.anika}, .+ · v1`));
    await expect(sheet).toContainText("Files · 2");
    const file = sheet.getByRole("link", { name: "Portraits_01.zip" });
    await expect(file).toHaveAttribute(
      "href",
      "https://drive.google.com/file/d/e2e-Portraits_01.zip/view",
    );
    await expect(file).toHaveAttribute("target", "_blank");
    await expect(sheet.getByRole("link", { name: "Contact sheet.pdf" })).toBeVisible();
    await expect(sheet).toContainText("Every portrait, in two crops.");
  };
  const open = (row: Locator) => row.locator('[data-slot="approval-row-open"]');
  const row = () => rowsOf(page, "tasks").filter({ hasText: "portraits at the library" });

  await openApprovals(page, info);
  await expect(row()).not.toContainText("files");
  await tapAndBack(page, open(row()), { sheet: reviewSheet(page), shows });
  await openToday(page, info);
  await tapAndBack(page, open(approvalRow(page, "portraits at the library")), {
    sheet: reviewSheet(page),
    shows,
  });

  // No signal for the files alone: the panel says so, the decision still works, Try again reads them.
  // The route stays when the signal is back: taken away, it can hold a request that is just leaving (`must-know.md`).
  let signal = false;
  await page.route("**/api/handin/versions**", (route) =>
    signal ? route.fallback() : route.abort("connectionreset"),
  );
  await openApprovals(page, info);
  await open(row()).click();
  const lost = reviewSheet(page).getByRole("alert");
  await expect(lost).toHaveText("Couldn't load the files.");
  await expect(reviewSheet(page).locator('[data-slot="review-approve"]')).toBeEnabled();
  signal = true;
  await reviewSheet(page).getByRole("button", { name: "Try again" }).click();
  await shows();
  await expect(lost).toHaveCount(0);
  await clearApprovals();
});

test("a pasted Drive link is one line in that panel, on Approvals and from Today", async ({
  page,
}, info) => {
  await clearApprovals();
  const task = await makeTask("portraits at the library", [ids.anika], at(3, "18:00"));
  await handedIn(info, task, "anika", "All of day one.");
  await files(task, ids.anika, ["Contact sheet.pdf"]);
  const [version] = await serviceSelect<{ id: string }>(
    `task_submissions?task_id=eq.${task}&select=id`,
  );
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const now = systemClock().toISOString();
  await serviceInsert("drive_links", {
    org_id: org!.id,
    task_id: task,
    version: 1,
    submission_id: version!.id,
    pasted_by: ids.anika,
    source_id: `panel-link-${task}`,
    kind: "folder",
    name: "Shoot day 1",
    state: "partly",
    started_at: now,
    started_by: ids.anika,
    done_at: now,
    account_sub: "e2e-account",
    drive_id: "e2e-shoot-day-1",
    drive_name: "v1 - Shoot day 1",
    files_total: 121,
    files_copied: 118,
    files_refused: 3,
    files_handed_in: 118,
    next_at: null,
  });

  const shows = async () => {
    const sheet = reviewSheet(page);
    await expect(sheet).toContainText("Files · 119");
    const line = sheet.getByRole("link", { name: "Shoot day 1" });
    await expect(line).toContainText("118 files · 3 not copied");
    await expect(line).toHaveAttribute(
      "href",
      "https://drive.google.com/drive/folders/e2e-shoot-day-1",
    );
    await expect(sheet.getByRole("link", { name: "Contact sheet.pdf" })).toBeVisible();
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
  };
  const open = (row: Locator) => row.locator('[data-slot="approval-row-open"]');
  await openApprovals(page, info);
  await tapAndBack(
    page,
    open(rowsOf(page, "tasks").filter({ hasText: "portraits at the library" })),
    { sheet: reviewSheet(page), shows },
  );
  await openToday(page, info);
  await tapAndBack(page, open(approvalRow(page, "portraits at the library")), {
    sheet: reviewSheet(page),
    shows,
  });
  await clearApprovals();
});

test("a mouse passing over a row asks for nothing; one that rests there reads its files, once", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a phone has no mouse to rest");
  await clearApprovals();
  const task = await makeTask("portraits at the library", [ids.anika], at(3, "18:00"));
  await handedIn(info, task, "anika", "Every portrait.");
  await files(task, ids.anika, ["Portraits_01.zip"]);
  let asked = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/handin/versions") asked += 1;
  });
  await openApprovals(page, info);
  const row = rowsOf(page, "tasks").filter({ hasText: "portraits at the library" });
  await expect(row).toBeVisible();
  // On and off again in one go, so a busy machine can't turn the pass into a rest. (React reads both
  // entering and leaving from `pointerout` and where it goes.)
  await row.evaluate((el) => {
    const out = document.querySelector("h1")!;
    const move = (from: Element, relatedTarget: Element) =>
      from.dispatchEvent(
        new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse", relatedTarget }),
      );
    for (let pass = 0; pass < 20; pass += 1) {
      move(out, el);
      move(el, out);
    }
  });
  await page.waitForTimeout(500);
  expect(asked, "passing over asks nothing").toBe(0);
  await row.locator('[data-slot="approval-row-open"]').hover();
  await expect.poll(() => asked, "resting reads it").toBe(1);
  // Read already: the panel opens with it, and nothing more is asked.
  await row.locator('[data-slot="approval-row-open"]').click();
  await expect(reviewSheet(page).getByRole("link", { name: "Portraits_01.zip" })).toBeVisible();
  expect(asked).toBe(1);
  await clearApprovals();
});

test("the people beside the money and the work on a laptop, one column on a phone or with one kind", async ({
  page,
}, info) => {
  await clearApprovals();
  await serviceInsert("attendance_days", {
    member_id: ids.bhavin,
    work_date: addISTDays(today, -4),
    state: "pending_review",
    final_status: "absent",
    proposed_by_system: true,
  });
  await openApprovals(page, info);
  const box = async (id: string) => {
    // On screen first: for a moment the streamed page is in the document, not yet in its place.
    await expect(group(page, id)).toBeVisible();
    return (await group(page, id).boundingBox())!;
  };
  const alone = await box("attendance");
  // One readable column, never a line stretched across the page.
  expect(alone.width).toBeLessThanOrEqual(688);

  const task = await makeTask("portraits at the library", [ids.anika], at(3, "18:00"));
  await handedIn(info, task, "anika", "Every portrait.");
  await openApprovals(page, info);
  const people = await box("attendance");
  const work = await box("tasks");
  if (isPhone(info)) {
    expect(work.x).toBe(people.x);
    expect(work.y).toBeGreaterThan(people.y + people.height);
  } else {
    expect(work.x).toBeGreaterThan(people.x + people.width);
    expect(Math.abs(work.y - people.y)).toBeLessThanOrEqual(1);
  }
  await expectNoHorizontalScroll(page);
  await clearApprovals();
});

test("leaving early: when, why in full, and both decisions on the row, at very large text too", async ({
  page,
}, info) => {
  await clearApprovals();
  const now = new Date(systemClock().getTime() + 330 * 60_000);
  const hours = dayHours(now.getUTCHours() * 60 + now.getUTCMinutes(), 5, 120);
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: true,
    work_start_time: hhmm(hours.start),
    work_end_time: hhmm(hours.end),
    late_grace_minutes: hours.grace,
  });
  const reason =
    "Picking up my parents from the station, their train was moved forward by two hours";
  await rpcAs(emailOf(info, "anika"), PASSWORD, "attendance_start_day", {});
  await rpcAs(emailOf(info, "anika"), PASSWORD, "attendance_ask_leave_early", { reason });

  await openApprovals(page, info);
  const row = approvalRowOf(page, "early-leave", ids.anika);
  expect(await words(row)).toMatch(/^Anika · \d{1,2}(:\d{2})? (am|pm) · waiting \d+ min$/);
  await expect(row.locator('[data-slot="early-leave-reason"]')).toHaveText(reason);
  await expect(row.getByRole("button", { name: "Stay" })).toBeEnabled();
  await expect(row.getByRole("button", { name: "Approve" })).toBeEnabled();
  if (isPhone(info)) {
    // The buttons go under the words: beside them the reason would be a word a line.
    const reasonBox = (await row.locator('[data-slot="early-leave-reason"]').boundingBox())!;
    const stay = (await row.getByRole("button", { name: "Stay" }).boundingBox())!;
    expect(stay.y).toBeGreaterThanOrEqual(reasonBox.y + reasonBox.height);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await expectNoHorizontalScroll(page);
    const outside = await row.evaluate((li) => {
      const card = li.closest("ul")!.getBoundingClientRect();
      return [...li.querySelectorAll("button, p, [data-slot='approval-title']")]
        .filter((el) => el.getBoundingClientRect().right > card.right + 0.5)
        .map((el) => el.textContent);
    });
    expect(outside).toEqual([]);
    // Her day's own panel: an answer beside a long "… chose" is never a letter a line (24 Dec 2026).
    await serviceUpdate(`members?id=eq.${ids.anika}`, { full_name: "Anika Venkataraghavan" });
    await page.goto("/approvals?all=attendance");
    await hydrated(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    const sheet = await openReview(approvalRowOf(page, "attendance", ids.anika));
    await expect(sheet).toContainText("chose");
    const broken = await sheet.locator("dl dd").evaluateAll((all) =>
      all
        .filter((one) => {
          const words = document.createRange();
          words.selectNodeContents(one);
          const lines = new Set([...words.getClientRects()].map((box) => Math.round(box.top)));
          return lines.size > (one.textContent ?? "").trim().split(/\s+/).length;
        })
        .map((one) => one.textContent),
    );
    expect(broken, "answers broken inside a word").toEqual([]);
    await serviceUpdate(`members?id=eq.${ids.anika}`, { full_name: PEOPLE.anika });
  }
  await rpcAs(owner.email, owner.password, "early_leave_decide", {
    request_id: (
      await serviceSelect<{ id: string }>(
        `early_leave_requests?member_id=eq.${ids.anika}&state=eq.waiting&select=id`,
      )
    )[0]!.id,
    decision: "stay",
  });
  await clearApprovals();
});

/**
 * A started day some days back, and an ask to leave early on it at 5:29 pm: never answered (`left` null: the day
 * has no end), or left without an answer at 5:46 pm.
 */
async function askedOn(
  who: keyof typeof ids,
  ago: number,
  more: { left?: boolean; late?: boolean; approved?: boolean } = {},
): Promise<string> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const day = await serviceInsert<{ id: string }>("attendance_days", {
    member_id: ids[who],
    work_date: addISTDays(today, -ago),
    state: more.approved ? "approved" : "pending_review",
    ...(more.approved
      ? {
          final_status: "present",
          decided_by: await memberIdOf(owner.email),
          decided_at: at(-ago, "11:00"),
        }
      : {}),
    submitted_choice: "present",
    submitted_at: at(-ago, "09:48"),
    started_at: at(-ago, "09:48"),
    ended_at: more.left ? at(-ago, "17:46") : null,
    end_not_recorded: !more.left,
    ...(more.late ? { late_minutes: 31, late_reason: "Traffic" } : {}),
  });
  await serviceInsert("early_leave_requests", {
    org_id: org?.id,
    member_id: ids[who],
    day_id: day.id,
    requested_at: at(-ago, "17:29"),
    reason: "Tasks finished",
    end_at: at(-ago, "18:00"),
    state: more.left ? "left_unanswered" : "waiting",
    left_at: more.left ? at(-ago, "17:46") : null,
  });
  return day.id;
}
/** How many rows of text a line's fact takes. */
const rowsIn = (row: Locator) =>
  row.locator('[data-slot="approval-detail"]').evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
  });
const askOf = async (dayId: string) =>
  (
    await serviceSelect<{ state: string }>(`early_leave_requests?day_id=eq.${dayId}&select=state`)
  )[0]?.state;
const dayRow = async (dayId: string) =>
  (
    await serviceSelect<{ state: string; ended_at: string | null }>(
      `attendance_days?id=eq.${dayId}&select=state,ended_at`,
    )
  )[0]!;
/** The ask on one day answered, the others' left. */
async function clearApprovalsOf(dayId: string): Promise<void> {
  const [ask] = await serviceSelect<{ id: string }>(
    `early_leave_requests?day_id=eq.${dayId}&state=eq.waiting&select=id`,
  );
  await rpcAs(owner.email, owner.password, "early_leave_settle", {
    request_id: ask!.id,
    decision: "approve",
  });
}
const same = (one: string | null, other: string) =>
  one !== null && new Date(one).getTime() === new Date(other).getTime();

test("leaving early, once the day is over: the day's one line, and one Approve for both", async ({
  page,
}, info) => {
  await clearApprovals();
  const never = await askedOn("anika", 1, { late: true });
  const gone = await askedOn("bhavin", 2, { left: true });
  const before = await askedOn("chitra", 3, { approved: true });
  const day = (ago: number) => formatShortDay(addISTDays(today, -ago), today);
  // The longest line has no weekday on a day of another month: it stays one row on any date.
  const lateDay = (ago: number) =>
    addISTDays(today, -ago).slice(0, 7) === today.slice(0, 7) ? day(ago) : day(ago).slice(4);

  // Today: the same lines, each counted once.
  await openToday(page, info);
  const needs = page.locator('[data-slot="today-approval-rows"] > li');
  await expect(needs).toHaveCount(3);
  for (const [name, fact] of [
    ["Chitra", `Leaving early · ${day(3)}`],
    ["Bhavin", `Leaving early · ${day(2)}`],
    ["Anika", `Late, leaving early · ${lateDay(1)}`],
  ] as const) {
    const row = approvalRow(page, name);
    await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(fact);
    await expect(row.locator('[data-slot="approval-kind"]')).toHaveCount(0);
  }
  await expect(tab(page, "Approvals")).toContainText("3");

  // Approvals: Attendance alone, no heading for them, one line each.
  await tab(page, "Approvals").click();
  await expect(group(page, "attendance").locator("h2")).toHaveText("Attendance · 3 waiting");
  await expect(group(page, "early-leave")).toHaveCount(0);
  await expect(page.getByText("Left early, not answered")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stay" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /on time…/ })).toHaveCount(0);
  const late = approvalRowOf(page, "attendance", ids.anika);
  expect(await words(late)).toBe(`Anika · Late, leaving early · ${lateDay(1)}`);
  expect(await rowsIn(late), "one row").toBe(1);
  await expect(late.locator('[data-slot="approval-note"]')).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // The rest is in the opened day; Back closes it.
  const sheet = reviewSheet(page);
  await tapAndBack(page, late.locator('[data-slot="approval-row-open"]'), {
    sheet,
    shows: async () => {
      for (const fact of [
        /Started\s*9:48 am/,
        /Late\s*31 min · “Traffic”/,
        /Asked to leave\s*5:29 pm/,
        /End, once approved\s*5:29 pm/,
        /Reason\s*“Tasks finished”/,
      ])
        await expect(sheet).toContainText(fact);
    },
  });
  await openReview(approvalRowOf(page, "attendance", ids.bhavin));
  await expect(sheet).toContainText(/Left, not answered\s*5:46 pm/);
  await expect(sheet).not.toContainText("End, once approved");

  // Correct… settles both, start and end as tapped.
  await sheet.getByRole("button", { name: "Correct…" }).click();
  const dialog = page.getByRole("dialog", { name: /^Correct .+'s day$/ });
  await dialog.getByLabel("Reason").fill("Left early, the day counts");
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => askOf(gone)).toBe("corrected");
  expect(same((await dayRow(gone)).ended_at, at(-2, "17:46"))).toBe(true);
  await expect(approvalRowOf(page, "attendance", ids.bhavin)).toHaveCount(0);

  // Approve, taken back, then again: the day and its ask together, ended when she asked.
  await late.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved Anika")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(late).toHaveAttribute("data-state", "waiting");
  expect(await askOf(never)).toBe("waiting");
  await late.getByRole("button", { name: "Approve" }).click();
  await expect.poll(() => askOf(never), { timeout: 15_000 }).toBe("approved");
  const settled = await dayRow(never);
  expect(settled.state).toBe("approved");
  expect(same(settled.ended_at, at(-1, "17:29"))).toBe(true);

  // The day approved before she asked: her line is still here, and Approve answers the ask alone.
  const alone = approvalRowOf(page, "attendance", ids.chitra);
  await expect(alone).toBeVisible();
  await alone.getByRole("button", { name: "Approve" }).click();
  await expect.poll(() => askOf(before), { timeout: 15_000 }).toBe("approved");
  expect(same((await dayRow(before)).ended_at, at(-3, "17:29"))).toBe(true);
  await expect(page.getByText("Nothing waiting. You're clear.")).toBeVisible();
});

test("leaving early: the alert's link lands on the day's line, and Stay is refused once the day is over", async ({
  page,
}, info) => {
  await clearApprovals();
  // Five older days, so the group folds; the ask is on the newest.
  for (const ago of [9, 8, 7, 6, 5]) {
    await serviceInsert("attendance_days", {
      member_id: ids.bhavin,
      work_date: addISTDays(today, -ago),
      state: "pending_review",
      final_status: "absent",
      proposed_by_system: true,
    });
  }
  await askedOn("anika", 4);
  if (isPhone(info)) await runInstalled(page);
  await page.goto(`/open?to=${encodeURIComponent("/approvals#early-leave")}`);
  await expect(page).toHaveURL(/\/approvals\?all=all#early-leave$/);
  await hydrated(page);
  const row = approvalRowOf(page, "attendance", ids.anika);
  await expect(row).toHaveAttribute("id", "early-leave");
  await expect(row).toBeInViewport();
  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
  await clearApprovals();

  // Still waiting: on top, with Stay. Her day then ends while the page stands open.
  const now = new Date(systemClock().getTime() + 330 * 60_000);
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const hours = dayHours(minutes, 5, 120);
  const set = (end: number) =>
    serviceUpdate("org_settings?org_id=not.is.null", {
      working_hours_on: true,
      work_start_time: hhmm(hours.start),
      work_end_time: hhmm(end),
      late_grace_minutes: hours.grace,
    });
  await set(hours.end);
  await serviceDelete(`early_leave_requests?member_id=eq.${ids.chitra}`);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await rpcAs(emailOf(info, "chitra"), PASSWORD, "attendance_start_day", {}).catch(() => undefined);
  const [own] = await serviceSelect<{ id: string }>(
    `attendance_days?member_id=eq.${ids.chitra}&work_date=eq.${today}&select=id`,
  );
  await serviceInsert("early_leave_requests", {
    org_id: org?.id,
    member_id: ids.chitra,
    day_id: own!.id,
    requested_at: systemClock().toISOString(),
    reason: "Family function tonight",
    end_at: systemClock().toISOString(),
    state: "waiting",
  });
  await openApprovals(page, info);
  const waiting = approvalRowOf(page, "early-leave", ids.chitra);
  await expect(waiting.getByRole("button", { name: "Stay" })).toBeEnabled();
  // Her day approved while she waits, and her day ends within that Undo: Stay is refused, and the list reads
  // itself again. The ask is on her day's line now, a line that waits, not the one that was approved.
  const line = approvalRowOf(page, "attendance", ids.chitra);
  await expect(line.locator('[data-slot="approval-detail"]')).toHaveText("Present · Today");
  await line.getByRole("button", { name: "Approve" }).click();
  await set(Math.max(hours.start + 1, minutes));
  await waiting.getByRole("button", { name: "Stay" }).click();
  await expect(page.getByText("Their day is already over.").first()).toBeVisible();
  await expect(group(page, "early-leave")).toHaveCount(0);
  await expect(line.locator('[data-slot="approval-detail"]')).toHaveText("Leaving early · Today");
  await expect(line).toHaveAttribute("data-state", "waiting");
  // The approval on its way is the day's alone: it never settles an ask its line didn't show.
  await expect
    .poll(async () => (await dayRow(own!.id)).state, { timeout: 15_000 })
    .toBe("approved");
  expect(await askOf(own!.id)).toBe("waiting");
  await expect(group(page, "attendance").locator("h2")).toHaveText("Attendance · 1 waiting");
  await expect(line).toHaveAttribute("data-state", "waiting");
  const sheet = await openReview(line);
  await expect(sheet).toContainText("“Family function tonight”");
  await expect(sheet).toContainText("This week");
  await page.goBack();
  await expect(sheet).toBeHidden();
  await line.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved Chitra")).toBeVisible();
  await expect.poll(() => askOf(own!.id), { timeout: 15_000 }).toBe("approved");
});

test("leaving early: approved on Today, its line gone from the list before the send, is settled all the same", async ({
  page,
}, info) => {
  await clearApprovals();
  await askedOn("bhavin", 11, { left: true });
  // Half-day leave approved, started after lunch: nobody chose anything that day, and it is no absence.
  const half = await askedOn("anika", 12, { approved: true });
  await serviceUpdate(`attendance_days?id=eq.${half}`, {
    submitted_choice: null,
    proposed_by_system: true,
    final_status: "half_day",
  });
  // An absence MaxOff proposed on a day with an ask: its word stays, and its Approve is the day alone.
  const absent = await askedOn("chitra", 14);
  await serviceUpdate(`attendance_days?id=eq.${absent}`, {
    submitted_choice: null,
    submitted_at: null,
    proposed_by_system: true,
    final_status: "absent",
  });
  await openApprovals(page, info);
  const proposed = approvalRowOf(page, "attendance", ids.chitra);
  const when = formatShortDay(addISTDays(today, -14), today);
  expect(await words(proposed)).toBe(`Chitra · Absent (proposed) · ${when}`);
  await proposed.getByRole("button", { name: "Approve" }).click();
  await expect.poll(async () => (await dayRow(absent)).state, { timeout: 15_000 }).toBe("approved");
  expect(await askOf(absent)).toBe("waiting");
  await expect.poll(() => words(proposed)).toBe(`Chitra · Leaving early · ${when}`);
  await rpcAs(owner.email, owner.password, "attendance_decide", {
    day_id: absent,
    decision: "correct",
    status: "present",
    reason: "She was in",
  });
  await clearApprovalsOf(absent);

  const line = await askedOn("chitra", 10);
  await openToday(page, info);
  await approvalRow(page, "Anika").locator('[data-slot="approval-row-open"]').click();
  const sheet = reviewSheet(page);
  await expect(sheet).toContainText(/The day was\s*Half day/);
  await expect(sheet).not.toContainText("proposed");
  await page.goBack();
  await expect(sheet).toBeHidden();

  // Bhavin's goes out first, and the list is read again: by then Chitra has a second day, one row for both.
  await approvalRow(page, "Bhavin").getByRole("button", { name: "Approve" }).click();
  await page.waitForTimeout(2_500);
  await approvalRow(page, "Chitra").getByRole("button", { name: "Approve" }).click();
  await serviceInsert("attendance_days", {
    member_id: ids.chitra,
    work_date: addISTDays(today, -9),
    state: "pending_review",
    submitted_choice: "present",
    submitted_at: at(-9, "09:50"),
    started_at: at(-9, "09:50"),
  });
  await expect(approvalRow(page, "Chitra")).toContainText("2 days to review");
  expect(await askOf(line), "still in its Undo").toBe("waiting");
  await expect.poll(() => askOf(line), { timeout: 15_000 }).toBe("approved");
  expect((await dayRow(line)).state).toBe("approved");
  await clearApprovals();
});

test("leaving early: a day of another month is one row as well, on any date", async ({
  page,
}, info) => {
  await clearApprovals();
  await askedOn("anika", 35, { late: true });
  await askedOn("bhavin", 35);
  await openApprovals(page, info);
  const day = formatShortDay(addISTDays(today, -35), today);
  const late = approvalRowOf(page, "attendance", ids.anika);
  const plain = approvalRowOf(page, "attendance", ids.bhavin);
  expect(await words(late)).toBe(`Anika · Late, leaving early · ${day.slice(4)}`);
  expect(await words(plain)).toBe(`Bhavin · Leaving early · ${day}`);
  expect([await rowsIn(late), await rowsIn(plain)]).toEqual([1, 1]);
  await clearApprovals();
});
