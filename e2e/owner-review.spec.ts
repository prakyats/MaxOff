import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// The app's own IST clock (ADR-0008), so "today" here is the database's `app.today_ist()`.
import { addISTDays, formatIST, istDayStart, istInstant, todayIST } from "../src/core/time";
import { shortDates } from "../src/modules/leave/domain/review";

import {
  animationsSettled,
  approvalRowOf,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  openApprovals,
  openPanel,
  openReview,
  pageHeader,
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  unfoldApprovals,
  USERS,
} from "./helpers";

/**
 * Owner review (task 2.4, WORKFLOWS §1/§2 "Settled in 2.4"): the Attendance and Leave groups of
 * Approvals (approve with Undo, which is a delayed send; a tap on the row → Correct or Reject with a
 * reason the member reads), the badge, today's card and people board, and a person's history
 * with Edit and Cancel. On a phone, the back order of every layer (ARCHITECTURE §14.2).
 *
 * Runs in `desktop`, `mobile` (375px) and `mobile-lg` (430px). Each project owns four seeded
 * people (`review-{day,fix,leave,absent}-<project>@…`) and arranges them itself, so it re-runs without
 * `pnpm db:reset`. Approve all is `owner-bulk.spec.ts`, which runs after every other project: it
 * acts on every row on screen, and other specs' rows are on the same screen.
 */

const PASSWORD = "review-local-password";
const IDS: Record<string, { day: string; fix: string; leave: string; absent: string }> = {
  desktop: {
    day: "20000000-0000-4000-8000-000000000018",
    fix: "20000000-0000-4000-8000-000000000019",
    leave: "20000000-0000-4000-8000-000000000020",
    absent: "20000000-0000-4000-8000-000000000029",
  },
  mobile: {
    day: "20000000-0000-4000-8000-000000000021",
    fix: "20000000-0000-4000-8000-000000000022",
    leave: "20000000-0000-4000-8000-000000000023",
    absent: "20000000-0000-4000-8000-000000000030",
  },
  "mobile-lg": {
    day: "20000000-0000-4000-8000-000000000024",
    fix: "20000000-0000-4000-8000-000000000025",
    leave: "20000000-0000-4000-8000-000000000026",
    absent: "20000000-0000-4000-8000-000000000031",
  },
};

type Who = "day" | "fix" | "leave" | "absent";
const ids = (info: TestInfo) => IDS[info.project.name] as (typeof IDS)["desktop"];
const email = (who: Who, info: TestInfo) => `review-${who}-${info.project.name}@maxoff.local`;
const NAMES: Record<Who, string> = {
  day: "Review Day",
  fix: "Review Fix",
  leave: "Review Leave",
  absent: "Review Absent",
};
const nameOf = (who: Who, info: TestInfo) => `Test ${NAMES[who]} (${info.project.name})`;
const isPhone = (info: TestInfo) => info.project.name.startsWith("mobile");
const inDays = (n: number) => addISTDays(todayIST(), n);

test.use({ storageState: storageStateFor("owner") });
test.describe.configure({ mode: "serial" });

/** The person starts their day (3b.1): today's day opens as Present, waiting for the Owner. */
async function submitDay(who: Who, info: TestInfo) {
  await rpcAs(email(who, info), PASSWORD, "attendance_start_day", {});
}

async function dayOf(memberId: string) {
  const [day] = await serviceSelect<{
    state: string;
    final_status: string | null;
    decision_reason: string | null;
  }>(
    `attendance_days?member_id=eq.${memberId}&work_date=eq.${todayIST()}&select=state,final_status,decision_reason`,
  );
  return day;
}

async function requestOf(id: string) {
  const [request] = await serviceSelect<{ state: string; decision_reason: string | null }>(
    `leave_requests?id=eq.${id}&select=state,decision_reason`,
  );
  return request;
}

let waitingLeaveId = "";
let approvedLeaveId = "";
let proposedDayId = "";

test.beforeAll(async ({}, info) => {
  const people = ids(info);
  for (const id of Object.values(people)) await resetAttendanceAndLeave(id);
  await submitDay("day", info);
  await submitDay("fix", info);
  // The 23:59 job's proposed absence for yesterday (2.5), as `app.absent_check()` writes it: a
  // waiting day with no choice and no login. The job itself is pgTAP's (13, 14); the Owner's
  // path through it is this spec's.
  proposedDayId = (
    await serviceInsert<{ id: string }>("attendance_days", {
      member_id: people.absent,
      work_date: inDays(-1),
      state: "pending_review",
      final_status: "absent",
      proposed_by_system: true,
      is_day_off: false,
    })
  ).id;
  await serviceInsert("attendance_events", {
    attendance_day_id: proposedDayId,
    action: "proposed_absent",
    to_status: "absent",
  });
  // One request waiting for the Owner, and one already approved for the person's history.
  waitingLeaveId = await rpcAs<string>(email("leave", info), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: inDays(10),
    end_date: inDays(11),
    reason: "Family function",
  });
  approvedLeaveId = await rpcAs<string>(email("leave", info), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: inDays(20),
    end_date: inDays(21),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: approvedLeaveId,
    decision: "approve",
  });
});

const group = (page: Page, id: "attendance" | "leave") =>
  page.locator(`[data-slot="approval-group"][data-group="${id}"]`);
/** A fixture person's row in the Attendance or Leave group. */
const approvalRow = (page: Page, id: "attendance" | "leave", who: Who, info: TestInfo) =>
  approvalRowOf(page, id, ids(info)[who]);

test("the Approvals badge counts what waits for the Owner", async ({ page }, info) => {
  await page.goto("/today");
  const nav = isPhone(info)
    ? page.locator('[data-slot="bottom-nav"] [data-nav="approvals"]')
    : page.locator('[data-slot="sidebar"] [data-nav="approvals"]');
  const badge = nav.locator('[data-slot="nav-badge"]');
  await expect(badge).toBeVisible();
  // At least this project's two days and one request; other specs may add more.
  const count = Number((await badge.innerText()).match(/\d+/)?.[0]);
  expect(count).toBeGreaterThanOrEqual(3);
});

test("Attendance offers no plain Approve all: only on-time days go together (v4.7.2)", async ({
  page,
}, info) => {
  // This project's two days are not on-time Present days (the hours are off here), so the group
  // has no Approve all; the on-time batch and its sheet are today-routine.spec's.
  await openApprovals(page);
  await expect(approvalRow(page, "attendance", "day", info)).toBeVisible();
  await expect(
    group(page, "attendance").getByRole("button", { name: /^Approve (all|\d)/ }),
  ).toHaveCount(0);
  expect((await dayOf(ids(info).day))?.state).toBe("pending_review");
});

/**
 * Two taps on one spot, `gap` ms apart by the finger's own clock (each event is sent with its time, so a slow
 * runner can't stretch it), on a machine six times slower.
 */
async function hurriedTaps(page: Page, info: TestInfo, at: { x: number; y: number }, gap: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const start = (await page.evaluate(() => performance.timeOrigin + performance.now())) / 1_000;
  const tap = (after: number) => {
    const down = start + after / 1_000;
    const up = down + 0.02;
    if (isPhone(info)) {
      return [
        cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [at],
          timestamp: down,
        }),
        cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
          timestamp: up,
        }),
      ];
    }
    const mouse = { ...at, button: "left", clickCount: 1 } as const;
    return [
      cdp.send("Input.dispatchMouseEvent", { ...mouse, type: "mousePressed", timestamp: down }),
      cdp.send("Input.dispatchMouseEvent", { ...mouse, type: "mouseReleased", timestamp: up }),
    ];
  };
  const first = tap(0);
  await new Promise((done) => setTimeout(done, gap));
  await Promise.all([...first, ...tap(gap)]);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
}

for (const gap of [60, 180]) {
  test(`Approve in the panel, tapped twice ${gap} ms apart, decides one day`, async ({
    page,
  }, info) => {
    await openApprovals(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
    const row = approvalRow(page, "attendance", "day", info);
    await expect(row).toHaveAttribute("data-state", "waiting");
    const sheet = await openReview(row);
    const approve = sheet.getByRole("button", { name: "Approve" });
    await expect(approve).toBeVisible();
    await animationsSettled(page);
    const box = (await approve.boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // What lies under it is the next person's Approve on some screens: here for sure.
    await page.evaluate(({ x, y }) => {
      const under = document.createElement("button");
      under.id = "under";
      under.style.cssText = `position:fixed;z-index:49;left:${x - 40}px;top:${y - 24}px;width:80px;height:48px`;
      for (const type of ["pointerdown", "mousedown", "pointerup", "click"])
        under.addEventListener(type, () => under.setAttribute("data-met", type));
      document.querySelector("#main")!.append(under);
    }, at);
    await hurriedTaps(page, info, at, gap);
    await expect(sheet).toHaveCount(0);
    await expect(row).toHaveAttribute("data-state", "approved");
    await expect(page.locator("#under")).not.toHaveAttribute("data-met");
    await expect(page.locator('[data-slot="approval-row"][data-state="approved"]')).toHaveCount(1);
    // A later one is nobody's second (on a phone the message with Undo stands there by now).
    if (!isPhone(info)) {
      await page.waitForTimeout(300);
      await page.mouse.click(at.x, at.y);
      await expect(page.locator("#under")).toHaveAttribute("data-met", "click");
    }
    await page.evaluate(() => document.querySelector("#under")!.remove());
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toHaveAttribute("data-state", "waiting");
  });

  test(`a person's line tapped twice ${gap} ms apart opens the panel and decides nothing`, async ({
    page,
  }, info) => {
    await openApprovals(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
    const row = approvalRow(page, "attendance", "day", info);
    // In the middle: at the window's foot, under many others, the notifications strip takes the taps.
    await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const opener = (await row.locator('[data-slot="approval-row-open"]').boundingBox())!;
    const at = { x: opener.x + 30, y: opener.y + opener.height / 2 };
    await hurriedTaps(page, info, at, gap);
    await expect(page.locator('[data-slot="review-sheet"]')).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-slot="review-sheet"]')).toBeVisible();
    await expect(page.locator('[data-slot="approval-row"][data-state="approved"]')).toHaveCount(0);
  });
}

test("approve is a delayed send: Undo means nothing was recorded", async ({ page }, info) => {
  await openApprovals(page);
  const row = approvalRow(page, "attendance", "day", info);
  await expect(row).toHaveAttribute("data-state", "waiting");

  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toHaveAttribute("data-state", "approved");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(row).toHaveAttribute("data-state", "waiting");
  // Past the six seconds: still waiting in the database, and no history row was written.
  await page.waitForTimeout(6_500);
  expect((await dayOf(ids(info).day))?.state).toBe("pending_review");

  // Approve again, then the app goes to the background: the send goes at once.
  await row.getByRole("button", { name: "Approve" }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect
    .poll(async () => (await dayOf(ids(info).day))?.state, { timeout: 4_000 })
    .toBe("approved");
  // Sent: the toast no longer offers an Undo that would do nothing.
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
});

test("a send that fails puts the row back with its message; nothing disappears", async ({
  page,
}, info) => {
  await page.route("**/api/approvals/approve", (route) => route.abort("internetdisconnected"));
  await openApprovals(page);
  const row = approvalRow(page, "leave", "leave", info);
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toHaveAttribute("data-state", "approved");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(row).toHaveAttribute("data-state", "waiting");
  await expect(row.locator('[data-slot="approval-error"]')).toContainText("not approved");
  expect((await requestOf(waitingLeaveId))?.state).toBe("submitted");
});

test("installed: back closes the correct dialog, then the review sheet, then the screen", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the installed app is a phone");
  await runInstalled(page);
  await page.goto("/today");
  await page.locator('[data-slot="bottom-nav"] [data-nav="approvals"]').click();
  await expect(page).toHaveURL(/\/approvals$/);
  await unfoldApprovals(page);
  const sheet = await openReview(approvalRow(page, "attendance", "fix", info));
  await expect(sheet).toBeVisible();
  // B4: both decisions in the panel, Approve its one solid action, with the person's week.
  await expect(sheet.getByRole("button", { name: "Approve" })).toHaveAttribute(
    "data-variant",
    "approve",
  );
  await expect(sheet.locator('[data-slot="review-week-day"][data-current]')).toBeVisible();
  await sheet.getByRole("button", { name: "Correct…" }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog).toBeVisible();
  // The sheet stays under the dialog, so back closes them one at a time.
  await expect(sheet).toBeVisible();

  await expectBackStack(page, [
    { closes: dialog, url: /\/approvals$/ },
    { closes: sheet, url: /\/approvals$/ },
    { url: /\/today$/ },
  ]);
});

test("a day's panel → Correct asks for a reason the person will read", async ({ page }, info) => {
  await openApprovals(page);
  const sheet = await openReview(approvalRow(page, "attendance", "fix", info));
  await expect(sheet).toContainText("chose");
  await sheet.getByRole("button", { name: "Correct…" }).click();

  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByRole("combobox", { name: "The day was" }).click();
  await page.getByRole("option", { name: "Half day", exact: true }).click();
  // v2.0.1: a half day names the half that was off.
  await dialog.getByLabel("Afternoon off").check();
  await expect(dialog).toContainText(`${nameOf("fix", info)} will see this reason.`);
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog.locator('[data-slot="field-error"]')).toBeVisible();

  await dialog.getByLabel("Reason").fill("Left at two for the shoot");
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog).toBeHidden();
  await expect(sheet).toBeHidden();
  await expect
    .poll(async () => await dayOf(ids(info).fix))
    .toMatchObject({
      state: "corrected",
      final_status: "half_day",
      decision_reason: "Left at two for the shoot",
    });
});

test("Leave: the request's panel → Reject with a reason", async ({ page }, info) => {
  await openApprovals(page);
  // Under the heading "Leave", the dates alone (owner 22 Dec 2026); how long and why are the panel's.
  const row = approvalRow(page, "leave", "leave", info);
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(
    shortDates(inDays(10), inDays(11), todayIST()),
  );
  const sheet = await openReview(row);
  await expect(sheet).toContainText("Leave · 2 days");
  await expect(sheet).toContainText("Family function");
  await sheet.getByRole("button", { name: "Reject…" }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog).toContainText(`${nameOf("leave", info)} will see this reason.`);
  await dialog.getByLabel("Reason").fill("Client shoot that week");
  await dialog.getByRole("button", { name: "Reject request" }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => await requestOf(waitingLeaveId))
    .toEqual({ state: "rejected", decision_reason: "Client shoot that week" });
});

/** A person's leave request on their Leave tab, by where it stands: "Approved" is not "Not approved". */
function requestRow(page: Page, text: string): Locator {
  const matching = page.locator('[data-slot="leave-row"]').filter({ hasText: text });
  return (text === "Approved" ? matching.filter({ hasNotText: "Not approved" }) : matching).first();
}

/** It opens its panel, where its actions are, on a laptop as on a phone (owner 23 Dec 2026). */
async function requestAction(page: Page, text: string, action: string) {
  const panel = await openPanel(requestRow(page, text));
  await panel.getByRole("button", { name: action }).click();
}

/** A day of a person's month. */
const dayRow = (page: Page) => page.locator('[data-slot="person-day"]');

test("Today: the attendance line and the board, and a person's history with Edit and Cancel", async ({
  page,
}, info) => {
  await page.goto("/today");
  // One line (owner 22 Dec 2026): who is in, then only what is out of the ordinary; the whole line
  // opens everyone.
  const line = page.locator('[data-slot="today-attendance-row"]');
  await expect(line).toBeVisible();
  await expect(line.locator('[data-slot="today-attendance-fact"]').first()).toHaveText(/^\d+ in$/);
  await expect(line.getByRole("link")).toHaveAttribute("href", "/today/people");

  // Started and approved this morning, so In, whatever the Owner decided or not (owner 23 Dec 2026: the
  // groups say where people are, in Today's words). The board opens the person.
  await page.goto("/today/people");
  const board = page.locator('[data-slot="people-board"]');
  await expect(
    board
      .getByRole("region", { name: /^In · \d+$/ })
      .locator('[data-slot="board-row"]')
      .filter({ hasText: nameOf("day", info) }),
  ).toBeVisible();
  await board
    .locator('[data-slot="board-row"]')
    .filter({ hasText: nameOf("leave", info) })
    .click();
  // The board is about the day, so a row opens the person's attendance; their leave is a tab away.
  await expect(page).toHaveURL(new RegExp(`/people/${ids(info).leave}/attendance$`));
  await expect(page.getByRole("heading", { name: nameOf("leave", info) })).toBeVisible();
  await page.getByRole("link", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${ids(info).leave}/leave$`));

  // The rejected request carries the Owner's reason, in the Owner's words.
  await expect(requestRow(page, "Not approved")).toBeVisible();

  // Edit the approved leave: one more day.
  await requestAction(page, "Approved", "Edit");
  const edit = page.locator('[data-slot="dialog-content"]');
  await edit.getByLabel("Last day").fill(inDays(22));
  await edit.getByLabel("Reason (optional)").fill("Extended for travel");
  await edit.getByRole("button", { name: "Save leave" }).click();
  await expect(edit).toBeHidden();
  await expect
    .poll(async () =>
      serviceSelect<{ state: string; source: string; end_date: string }>(
        `leave_requests?member_id=eq.${ids(info).leave}&state=eq.approved&select=state,source,end_date`,
      ),
    )
    .toEqual([{ state: "approved", source: "owner", end_date: inDays(22) }]);

  // Cancel it, with a reason.
  await page.reload();
  await requestAction(page, "Approved", "Cancel leave");
  const cancel = page.locator('[data-slot="dialog-content"]');
  await expect(cancel).toContainText(`${nameOf("leave", info)} will see this reason.`);
  await cancel.getByLabel("Reason").fill("Trip called off");
  await cancel.getByRole("button", { name: "Cancel leave" }).click();
  await expect(cancel).toBeHidden();
  await expect
    .poll(async () =>
      serviceSelect<{ state: string }>(
        `leave_requests?member_id=eq.${ids(info).leave}&state=eq.approved&select=state`,
      ),
    )
    .toEqual([]);

  // The attendance tab shows the person's days in the Owner's words.
  await page.getByRole("link", { name: "Attendance", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${ids(info).leave}/attendance$`));
});

test("a proposed absence from the nightly job: reviewed and approved from the Review panel, and read on the history", async ({
  page,
}, info) => {
  await openApprovals(page);
  const row = approvalRow(page, "attendance", "absent", info);
  await expect(row).toHaveAttribute("data-state", "waiting");
  // The row says what it would be, and that MaxOff proposed it (owner 9 Oct, again 23 Dec 2026).
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(
    /^Absent \(proposed\)\s·\s/,
  );

  // The review sheet says what the system proposed and that nobody signed in, with the context
  // to decide on (B4): the person's week with the day marked, and their comp leave.
  const sheet = await openReview(row);
  await expect(sheet).toContainText("Proposed");
  await expect(sheet).toContainText("Absent (proposed)");
  await expect(sheet).toContainText("Not recorded");
  const reviewed = sheet.locator('[data-slot="review-week-day"][data-current]');
  await expect(reviewed).toContainText("Absent (proposed)");
  // B13: a proposed absence is amber (undecided), the same as everywhere else.
  await expect(reviewed.locator('[data-slot="status-dot"]')).toHaveAttribute(
    "data-tone",
    "attention",
  );
  await expect(sheet).toContainText("Comp leave");
  await expect(sheet).toContainText("None");

  // B4: Approve from the panel takes the row's own path: the sheet closes, the row is approved
  // with its Undo; the app goes to the background so the send goes at once.
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "approved");
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect
    .poll(
      async () =>
        (
          await serviceSelect<{ state: string; final_status: string | null }>(
            `attendance_days?id=eq.${proposedDayId}&select=state,final_status`,
          )
        )[0],
      { timeout: 4_000 },
    )
    .toMatchObject({ state: "approved", final_status: "absent" });

  // The person's history for that month reads the outcome and its standing.
  await page.goto(`/people/${ids(info).absent}/attendance?month=${inDays(-1).slice(0, 7)}`);
  const day = dayRow(page).first();
  await expect(day).toContainText("Absent");
  await expect(day).not.toContainText("Waiting for you");
  await expect(await openPanel(day)).toContainText("Approved");
});

/**
 * The Owner's Correct dialog for a person's day: a tap on the day opens its panel, and its "Correct…" opens
 * the dialog (V5b-D: no button on a row).
 */
async function openCorrect(page: Page, day: Locator): Promise<Locator> {
  const panel = await openPanel(day);
  await panel.getByRole("button", { name: "Correct…" }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog).toBeVisible();
  return dialog;
}

test("a corrected day reads in the Owner's words on the person's history, and comp leave needs a credit", async ({
  page,
}, info) => {
  await page.goto(`/people/${ids(info).fix}/attendance`);
  const day = dayRow(page).first();
  await expect(day).toContainText("Changed by you");

  // 3c review: the Owner's comp leave draws one of the person's credits, and fix has none, so the
  // dialog greys the option out and says so in its label.
  let dialog = await openCorrect(page, day);
  await dialog.getByRole("combobox", { name: "The day was" }).click();
  const greyed = page.getByRole("option", { name: "Comp leave (no credit)" });
  await expect(greyed).toBeVisible();
  await expect(greyed).toBeDisabled();
  await page.getByRole("option", { name: "Present", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // Where the screen does not know the balance (Approvals lists many people), the option stays
  // and the database refuses: the alert says to grant a credit first.
  await submitDay("leave", info);
  await openApprovals(page);
  const sheet = await openReview(approvalRow(page, "attendance", "leave", info));
  await sheet.getByRole("button", { name: "Correct…" }).click();
  dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByRole("combobox", { name: "The day was" }).click();
  await page.getByRole("option", { name: "Comp leave", exact: true }).click();
  await dialog.getByLabel("Reason").fill("Owed a day");
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog.locator('[data-slot="form-alert"]')).toContainText("Grant one first");
  expect((await dayOf(ids(info).leave))?.state).toBe("pending_review");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // With a credit the correction goes through and uses it at once.
  await rpcAs(USERS.owner.email, USERS.owner.password, "comp_leave_grant", {
    member_id: ids(info).fix,
    days: 1,
  });
  await page.goto(`/people/${ids(info).fix}/attendance`);
  dialog = await openCorrect(page, day);
  await dialog.getByRole("combobox", { name: "The day was" }).click();
  await page.getByRole("option", { name: "Comp leave", exact: true }).click();
  await expect(dialog.locator('[data-slot="correct-comp-hint"]')).toContainText(
    "has 1 day of comp leave",
  );
  await dialog.getByLabel("Reason").fill("Took the day for the Sunday shoot");
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog).toBeHidden();
  await expect(day).toContainText("Comp leave");
  const credits = await serviceSelect<{ id: string }>(
    `comp_leave_credits?member_id=eq.${ids(info).fix}&select=id`,
  );
  expect(credits).toHaveLength(1);
  await expect
    .poll(async () =>
      serviceSelect<{ state: string; days: number }>(
        `comp_leave_credit_uses?credit_id=eq.${credits[0]?.id}&select=state,days`,
      ),
    )
    .toEqual([{ state: "used", days: 1 }]);

  // The Owner's edit of approved leave greys comp leave out the same way when there is no credit
  // (the earlier test cancelled this person's approved leave, so one is arranged again).
  const laterLeaveId = await rpcAs<string>(email("leave", info), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: inDays(30),
    end_date: inDays(30),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: laterLeaveId,
    decision: "approve",
  });
  await page.goto(`/people/${ids(info).leave}/leave`);
  await requestAction(page, "Approved", "Edit");
  const edit = page.locator('[data-slot="dialog-content"]');
  await edit.getByRole("combobox", { name: "Kind of leave" }).click();
  const greyedEdit = page.getByRole("option", { name: "Comp leave (no credit)" });
  await expect(greyedEdit).toBeVisible();
  await expect(greyedEdit).toBeDisabled();
  await page.getByRole("option", { name: "Leave", exact: true }).click();
  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(edit).toBeHidden();
});

test("installed: Today → the board → person → tabs and months → back to the board, then Today", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the installed app is a phone");
  await runInstalled(page);
  await page.goto("/today");
  await hydrated(page);
  // The full board is one tap under Today since 6.2 (the attendance line since 22 Dec 2026).
  await page.locator('[data-slot="today-attendance-row"] a').click();
  await expect(page).toHaveURL(/\/today\/people$/);
  await page
    .locator('[data-slot="board-row"]')
    .filter({ hasText: nameOf("fix", info) })
    .click();
  // On leave today, so the row opens their leave.
  await expect(page).toHaveURL(new RegExp(`/people/${ids(info).fix}/leave$`));
  await page.getByRole("link", { name: "Attendance", exact: true }).click();
  await expect(page).toHaveURL(/\/attendance$/);
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page).toHaveURL(/\?month=/);
  await page.getByRole("link", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${ids(info).fix}/leave$`));

  await expectBackStack(page, [{ url: /\/today\/people$/ }, { url: /\/today$/ }]);
});

test("installed: the on-screen back goes back after a drill-down, adding nothing", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the installed app is a phone");
  await runInstalled(page);
  await page.goto("/today");
  await page.goto("/people");
  // People → the person's card: a real drill-down (the card opens their page since 2.9).
  await page
    .locator('[data-slot="data-card"]', { hasText: "Local Staff" })
    .locator('[data-slot="data-card-link"]')
    .click();
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
  await page.getByRole("link", { name: "Back to People" }).click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.locator('[data-slot="detail-sheet"]')).toBeHidden();
  // It went back rather than pushing People again: the next back leaves People for Today.
  await expectBackStack(page, [{ url: /\/today$/ }]);
});

test("installed: opened directly, the on-screen back replaces it with People", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the installed app is a phone");
  await runInstalled(page);
  // A deep link: the person is the first page of this window.
  await page.goto(`/people/${ids(info).fix}/attendance`);
  await page.getByRole("link", { name: "Back to People" }).click();
  await expect(page).toHaveURL(/\/people$/);
  // Replaced, not pushed: back never returns to the person (it leaves the window's history,
  // which starts with Playwright's own blank page or nothing at all).
  await expectBackStack(page, [{ url: /^(?!.*\/people\/)/ }]);
});

test("the person page: Approve on a waiting day, with Approvals' context; History in the header; back closes each layer (PP-person-1, PP-person-4)", async ({
  page,
}, info) => {
  const memberId = ids(info).absent;
  // A proposed absence two working days back, this test's own (the others use yesterday's).
  let workDate = inDays(-2);
  while ([0, 6].includes(new Date(`${workDate}T12:00:00Z`).getUTCDay())) {
    workDate = addISTDays(workDate, -1);
  }
  const [taken] = await serviceSelect<{ id: string }>(
    `attendance_days?member_id=eq.${memberId}&work_date=eq.${workDate}&select=id`,
  );
  test.skip(taken !== undefined, "the day is already recorded on this database");
  const dayId = (
    await serviceInsert<{ id: string }>("attendance_days", {
      member_id: memberId,
      work_date: workDate,
      state: "pending_review",
      final_status: "absent",
      proposed_by_system: true,
      is_day_off: false,
    })
  ).id;
  await serviceInsert("attendance_events", {
    attendance_day_id: dayId,
    action: "proposed_absent",
    to_status: "absent",
  });
  const phone = isPhone(info);
  if (phone) await runInstalled(page);
  await page.goto("/people");
  await page.goto(`/people/${memberId}`);
  await hydrated(page);
  const here = new RegExp(`/people/${memberId}$`);

  // PP-person-1: the History clock opens the person's history; back closes it.
  await page.locator('[data-slot="history-open"]:visible').click();
  const history = page.locator('[data-slot="history-sheet"]');
  await expect(history).toBeVisible();
  if (phone) await expectBackStack(page, [{ closes: history, url: here }]);
  else await page.keyboard.press("Escape");

  // PP-person-3: Needs you has everything of theirs that waits, whatever month it is of, as many as
  // Approvals (owner 23 Dec 2026), a line for the days; it opens Attendance on the oldest one's month.
  const waitingDays = await serviceSelect<{ work_date: string }>(
    `attendance_days?member_id=eq.${memberId}&state=eq.pending_review&select=work_date&order=work_date.asc`,
  );
  expect(waitingDays.length).toBeGreaterThan(0);
  const waiting = page.locator('[data-slot="person-need"]').filter({ hasText: "Attendance" });
  await expect(waiting).toContainText(
    waitingDays.length === 1
      ? formatIST(istDayStart(workDate), "EEE d MMM")
      : `${waitingDays.length} days`,
  );
  const monthOf = (date: string) => date.slice(0, 7);
  const address = (month: string) =>
    new RegExp(
      `/people/${memberId}/attendance${month === monthOf(todayIST()) ? "" : `\\?month=${month}`}$`,
    );
  const attendance = address(monthOf(workDate));
  await waiting.click();
  await expect(page).toHaveURL(address(monthOf(waitingDays[0]!.work_date)));
  await hydrated(page);
  if (monthOf(waitingDays[0]!.work_date) !== monthOf(workDate)) {
    await page.getByRole("link", { name: "Next month" }).click();
    await expect(page).toHaveURL(attendance);
    await hydrated(page);
  }

  // PP-person-4: the day's sheet has Approvals' context and the solid Forest Approve (V5b-D: it
  // names what it records, "Approve as absent").
  const label = formatIST(istDayStart(workDate), "EEE d");
  const openDay = () => dayRow(page).filter({ hasText: label }).click();
  await openDay();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator('[data-slot="review-week-day"][data-current]')).toBeVisible();
  const approve = sheet.getByRole("button", { name: "Approve as absent", exact: true });
  await expect(approve).toHaveAttribute("data-variant", "approve");
  if (phone) {
    await expectBackStack(page, [{ closes: sheet, url: attendance }]);
    await openDay();
    await expect(approve).toBeVisible();
  }
  await approve.click();
  await expect
    .poll(async () => {
      const [row] = await serviceSelect<{ state: string }>(
        `attendance_days?id=eq.${dayId}&select=state`,
      );
      return row?.state;
    })
    .toBe("approved");
});

test("a person's waiting leave: a line on their first tab, decided on their Leave tab (owner 23 Dec 2026)", async ({
  page,
}, info) => {
  const memberId = ids(info).leave;
  await resetAttendanceAndLeave(memberId);
  const ask = (day: number) =>
    rpcAs<string>(email("leave", info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: inDays(day),
      end_date: inDays(day),
      reason: "Bank work",
    });
  const [first, second] = [await ask(33), await ask(36)];
  const dates = (day: number) => shortDates(inDays(day), inDays(day));
  const phone = isPhone(info);
  if (phone) await runInstalled(page);
  await page.goto("/people");
  await page.goto(`/people/${memberId}`);
  await hydrated(page);
  // One line a request, in its dates; both open the Leave tab, a view of the same screen.
  const needs = page.locator('[data-slot="person-need"]');
  await expect(needs).toHaveText([
    `Leave${dates(33)} · 1 dayWaiting`,
    `Leave${dates(36)} · 1 dayWaiting`,
  ]);
  await needs.first().click();
  const leave = new RegExp(`/people/${memberId}/leave$`);
  await expect(page).toHaveURL(leave);
  await expect(page).toHaveTitle(/ · Leave · MaxOff$/);
  await hydrated(page);

  // Approvals' own group: the dates, what it is, Approve; its panel, with no way to the page it is on.
  const group = page.locator('[data-slot="approval-group"][data-group="leave"]');
  await expect(group.locator("h2")).toContainText("Needs you · 2");
  const row = (day: number) =>
    group.locator('[data-slot="approval-row"]').filter({ hasText: dates(day) });
  await expect(row(33)).toContainText("Leave · 1 day");
  const panel = await openReview(row(36));
  await expect(panel).toContainText("Bank work");
  await expect(panel.getByRole("link")).toHaveCount(0);
  if (phone) await expectBackStack(page, [{ closes: panel, url: leave }]);
  else await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  // Nothing of theirs is listed twice.
  await expect(page.locator('[data-slot="leave-row"]')).toHaveCount(0);
  await expect(page.getByText("has not asked for leave")).toHaveCount(0);

  // Reject one with a reason, approve the other (its Undo runs out): both stand by their dates.
  await (await openReview(row(36))).getByRole("button", { name: "Reject…" }).click();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByLabel("Reason").fill("Two shoots that day");
  await dialog.getByRole("button", { name: "Reject request" }).click();
  await expect.poll(async () => (await requestOf(second))?.state).toBe("rejected");
  await expect(row(36)).toHaveCount(0);
  await row(33).getByRole("button", { name: "Approve" }).click();
  await expect
    .poll(async () => (await requestOf(first))?.state, { timeout: 12_000 })
    .toBe("approved");
  await expect(group).toHaveCount(0);
  await expect(requestRow(page, "Not approved")).toContainText(dates(36));
  await expect(requestRow(page, "Approved")).toContainText(dates(33));
  if (!phone) await expect(requestRow(page, "Not approved")).toContainText("Two shoots that day");
  await expectNoHorizontalScroll(page);
  if (phone) await expectBackStack(page, [{ url: /\/people$/ }]);
});

test("their tasks, from a person's month, are all their tasks; Back returns to that month", async ({
  page,
}, info) => {
  // Somebody on no task: the list says so under their name, never everybody's tasks.
  const memberId = ids(info).fix;
  await expect
    .poll(async () =>
      serviceSelect(`task_assignees?member_id=eq.${memberId}&removed_at=is.null&select=task_id`),
    )
    .toEqual([]);
  // Somebody else has one, so there is a list to leave out.
  const title = `Not theirs (${info.project.name})`;
  await removeTasksTitled(title);
  const staffId = await memberIdOf(USERS.staff.email);
  await rpcAs(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(inDays(5), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: [],
  });
  if (isPhone(info)) await runInstalled(page);
  await page.goto("/people");
  await page.goto(`/people/${memberId}/month`);
  await hydrated(page);
  const line = page.locator('[data-slot="person-month-tasks"]');
  await expect(line).toContainText("0 open · 0 overdue");
  await line.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/all\\?person=${memberId}$`));
  await hydrated(page);
  await expect(page.getByRole("combobox", { name: "Person" })).toHaveText(nameOf("fix", info));
  await expect(page.getByText("No tasks match")).toBeVisible();
  await expect(page.locator('main a[href^="/tasks/"]')).toHaveCount(0);
  const back = page.locator('[data-slot="page-back"]:visible');
  await expect(back).toHaveAccessibleName(isPhone(info) ? "Back to Month" : "Month");
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/people/${memberId}/month$`));
  if (isPhone(info)) await expectBackStack(page, [{ url: /\/people$/ }]);
  await removeTasksTitled(title);
});

test("the line on a person's month counts what its tap opens: every open task they are on, none on hold", async ({
  page,
}, info) => {
  const memberId = ids(info).day;
  const prefix = `Month count (${info.project.name}) `;
  await removeTasksTitled(prefix);
  const staffId = await memberIdOf(USERS.staff.email);
  const type = await taskTypeId("Normal");
  const make = (title: string, assignees: string[]) =>
    rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${prefix}${title}`,
      description: null,
      task_type_id: type,
      client_id: null,
      priority: "medium",
      due_at: istInstant(inDays(5), "18:00"),
      assignee_ids: assignees,
      primary_owner_id: assignees[0],
      approving_admin_id: null,
      stages: [],
    });
  await make("their own", [memberId]);
  await make("helped on", [staffId, memberId]);
  const held = await make("on hold", [memberId]);
  await rpcAs(USERS.owner.email, USERS.owner.password, "task_hold", {
    task_id: held,
    reason: "Waiting for the client",
  });
  await page.goto(`/people/${memberId}/month`);
  await hydrated(page);
  const line = page.locator('[data-slot="person-month-tasks"]');
  await expect(line).toContainText("2 open · 0 overdue");
  await line.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/all\\?person=${memberId}$`));
  await hydrated(page);
  await expect(
    page.locator('[data-slot="data-card"], tbody tr').locator("visible=true"),
  ).toHaveCount(2);
  await removeTasksTitled(prefix);
});

test.describe("who sees what", () => {
  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });
    test("gets no attendance or leave groups and no person history", async ({ page }, info) => {
      await page.goto("/approvals");
      await expect(pageHeader(page)).toHaveText(/Approvals/);
      // Only the tasks they check (4.5): never attendance, leave, extra work or expenses.
      for (const group of ["attendance", "leave", "extra-work", "expenses"]) {
        await expect(
          page.locator(`[data-slot="approval-group"][data-group="${group}"]`),
        ).toHaveCount(0);
      }
      // The Profile is theirs to read (kickoff 3); the history tabs are the Owner's.
      await page.goto(`/people/${ids(info).day}/leave`);
      await expect(page).toHaveURL(/\/forbidden/);
    });
  });

  test.describe("Staff", () => {
    test.use({ storageState: storageStateFor("staff") });
    test("cannot open Approvals", async ({ page }) => {
      await page.goto("/approvals");
      await expect(page).toHaveURL(/\/forbidden/);
    });
  });
});

test("V5b-D: a person's attendance: rows open their day, a waiting day is approved there, empty times read Not recorded", async ({
  page,
}, info) => {
  await resetAttendanceAndLeave(ids(info).day);
  await submitDay("day", info);
  const [waiting] = await serviceSelect<{ id: string; state: string }>(
    `attendance_days?member_id=eq.${ids(info).day}&work_date=eq.${todayIST()}&select=id,state`,
  );
  expect(waiting?.state).toBe("pending_review");

  // The proposed absence (no times): "Not recorded", and the one note under the days.
  await page.goto(`/people/${ids(info).absent}/attendance?month=${inDays(-1).slice(0, 7)}`);
  await expect(page.locator('[data-slot="history-note"]')).toContainText("Tap a day to correct it");
  await expect(dayRow(page).first().locator('[data-slot="day-times"]')).toHaveText("Not recorded");

  await page.goto(`/people/${ids(info).day}/attendance`);
  await hydrated(page);
  const day = dayRow(page).first();
  await expect(day).toContainText("Waiting for you");
  // A1 (v1.9 W4): no row carries a button; a tap opens the day and its actions.
  await expect(page.getByRole("button", { name: /^(Approve|Correct)/ })).toHaveCount(0);
  const sheet = await openPanel(day);
  await expect(sheet.getByRole("button", { name: "Correct…" })).toBeVisible();
  await sheet.getByRole("button", { name: "Approve as present" }).click();
  await expect
    .poll(async () => (await dayOf(ids(info).day))?.state, { timeout: 6_000 })
    .toBe("approved");
  await expect(day).not.toContainText("Waiting for you");
});

test("installed, V5b-D: back closes a person's attendance day, the next back leaves", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "the installed app is a phone");
  await runInstalled(page);
  await page.goto(`/people/${ids(info).fix}`);
  await page.goto(`/people/${ids(info).fix}/attendance`);
  await hydrated(page);
  const sheet = await openPanel(dayRow(page).first());
  await expect(sheet.getByRole("button", { name: "Correct…" })).toBeVisible();

  await expectBackStack(page, [
    { closes: sheet, url: new RegExp(`/people/${ids(info).fix}/attendance$`) },
    { url: new RegExp(`/people/${ids(info).fix}$`) },
  ]);
});
