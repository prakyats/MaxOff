import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, formatIST, istDayStart, istWeekday, todayIST } from "../src/core/time";
import { compDateLabel } from "../src/modules/leave/domain/credits";

import {
  animationsSettled,
  approvalRowOf,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  lateStepBack,
  memberIdOf,
  openApprovals,
  openPanel,
  openReview,
  phoneLooks,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  signIn,
  startPrompt,
  USERS,
} from "./helpers";

/**
 * Extra work and comp leave (task 3b.2, PRODUCT §4.3a, WORKFLOWS §2 "Settled in 3b.2"): a member
 * notes overtime, the Owner grants comp leave from Approvals → Extra work, the member requests
 * comp leave (offered only with the credit, one date, use-by date shown), the Owner rejects and
 * the credit comes back, then revokes it with a reason the member reads, after which the leave
 * form offers no comp leave. Installed, the note dialog and the Owner's sheet-then-dialog follow
 * the back order (ARCHITECTURE §14.2 a).
 *
 * Runs in `desktop`, `mobile` (375px) and `mobile-lg` (430px), one seeded person per project
 * (`extra-<project>@maxoff.local`), reset at the start so it re-runs without `pnpm db:reset`.
 */

const PASSWORD = "extra-local-password";
const person = (info: TestInfo) => `extra-${info.project.name}@maxoff.local`;

/** The last day of this IST month, as "use by d MMM" shows it. */
function monthEnd(today: string): string {
  const [y, m] = today.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${today.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

function noteRows(page: Page): Locator {
  return page.locator('[data-slot="extra-work-note"]');
}
/** The one line of comp leave opens to each day granted. */
async function openCredits(page: Page): Promise<Locator> {
  return openPanel(page.locator('[data-slot="comp-leave-open"]'));
}

async function signInOwner(page: Page): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, USERS.owner.email, USERS.owner.password);
}

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

// One flow in four serial steps, each well inside the 30 s test limit (as `expenses.spec`). As one
// test (four sign-ins, ~120 steps) it took 27–28 s on the phone projects and 32.5 s on desktop with
// the three projects side by side (2 workers, v1.9 W6): every step uniformly slower, the flow
// simply longer than the limit. The steps share the person's rows, never a page.
test("a note, and the Owner grants a day of comp leave from Approvals", async ({ page }, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetAttendanceAndLeave(memberId);

  // The member notes overtime from the Extra work tab.
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  // Nothing ever granted: the line says so, and there is nothing to open.
  await expect(page.locator('[data-slot="comp-leave-card"]')).toHaveText("Comp leaveNone");
  await expect(page.locator('[data-slot="comp-leave-open"]')).toHaveCount(0);
  await expect(page.getByText("No extra work noted yet")).toBeVisible();
  await page.getByRole("button", { name: "Add note" }).click();
  const dialog = page.locator('[data-slot="extra-work-note-dialog"]');
  await expect(dialog).toBeVisible();
  // Too short: a field message, nothing sent.
  await dialog.getByLabel("What you worked on").fill("ab");
  await dialog.getByRole("button", { name: "Send note" }).click();
  await expect(dialog.locator('[data-slot="field-error"]')).toContainText("Say what you worked on");
  await dialog.getByLabel("What you worked on").fill("Colour grade for the Sharma wedding");
  await dialog.getByRole("button", { name: "Send note" }).click();
  await expect(dialog).toBeHidden();
  await expect(noteRows(page)).toHaveCount(1);
  // What was done first, then the day; the hourglass is what waits.
  await expect(noteRows(page).first()).toContainText("Colour grade for the Sharma wedding");
  await expect(noteRows(page).first().locator('[data-slot="waiting-sign"]')).toHaveText("Waiting");
  // One note per day and kind.
  await page.getByRole("button", { name: "Add note" }).click();
  await dialog.getByLabel("What you worked on").fill("Another one");
  await dialog.getByRole("button", { name: "Send note" }).click();
  await expect(dialog.locator('[data-slot="form-alert"]')).toContainText("already added a note");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // The Owner grants a day from Approvals → Extra work (review-only: no Approve button).
  await signInOwner(page);
  await openApprovals(page);
  const row = approvalRowOf(page, "extra-work", await memberIdOf(email));
  await expect(row).toContainText("Overtime");
  await expect(row.getByRole("button", { name: "Approve" })).toHaveCount(0);
  const sheet = await openReview(row);
  await expect(sheet).toContainText("Colour grade for the Sharma wedding");
  await sheet.getByRole("button", { name: "Decide…" }).click();
  const decide = page.locator('[data-slot="decide-note-dialog"]');
  await expect(decide.getByRole("button", { name: "Grant comp leave" })).toBeDisabled();
  await decide.getByRole("radio", { name: "Grant 1 day of comp leave" }).check();
  await decide.getByLabel("A note for them (optional)").fill("Thanks for the late night");
  await decide.getByRole("button", { name: "Grant comp leave" }).click();
  await expect(decide).toBeHidden();
  await expect(row).toHaveCount(0);
});

test("the member reads the grant and requests the comp leave day", async ({ page }, info) => {
  const email = person(info);
  const today = todayIST();

  // The member sees the outcome and the credit, and comp leave appears in the leave form.
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  const useBy = monthEnd(today);
  await expect(noteRows(page).first()).toContainText("1 comp leave granted");
  const useByDay = `use by ${formatIST(istDayStart(useBy), "d MMM")}`;
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText(`1 day · ${useByDay}`);
  // The day to use it by is said once on the page: the note's own is in its panel.
  await expect(noteRows(page).first()).not.toContainText("use by");
  const noted = await openPanel(noteRows(page).first());
  await expect(noted).toContainText(`1 comp leave granted · ${useByDay}`);
  await page.goBack();
  await expect(noted).toBeHidden();
  const credits = await openCredits(page);
  const creditRow = page.locator('[data-slot="comp-credit"]').first();
  await expect(creditRow).toContainText("Available");
  await expect(creditRow).toContainText("The Owner's note: Thanks for the late night");
  await page.goBack();
  await expect(credits).toBeHidden();

  // Comp leave is taken from Leave requests, whose balance strip says what there is to take
  // (5B decision 2; PP-crew-1, V5b).
  await page.goto("/leave");
  const comp = page.locator('[data-slot="comp-leave-balance"]');
  await expect(comp).toContainText("1 day");
  await expect(comp).toContainText(`use by ${formatIST(istDayStart(useBy), "d MMM")}`);
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog", { name: "Request leave" });
  await form.getByLabel("Kind of leave").click();
  await page.getByRole("option", { name: "Comp leave (1 day)" }).click();
  // PP-forms-5 (V5b A): the balance sits above the dates, "Comp leave: 1 day · use by …".
  await expect(form.locator('[data-slot="leave-balance"]')).toContainText("Comp leave: 1 day");
  // The date is picked from the working days up to the use-by date (3b review): the day after
  // the month's end is never offered (a weekly day off or a holiday isn't either; pgTAP 28).
  const date = today <= useBy ? today : useBy;
  await form.getByLabel("Date").click();
  await expect(page.getByRole("option", { name: compDateLabel(date) })).toBeVisible();
  await expect(page.getByRole("option", { name: compDateLabel(addISTDays(useBy, 1)) })).toHaveCount(
    0,
  );
  await page.getByRole("option", { name: compDateLabel(date) }).click();
  // On a month's last days the list is short, and the date lies on the button at 375 px.
  await phoneLooks(page);
  await form.getByRole("button", { name: "Request leave" }).click();
  await expect(form).toBeHidden();
  await expect(page).toHaveURL(/\/leave$/);
  await expect(
    page.locator('[data-slot="leave-row"]').filter({ hasText: "Comp leave · 1 day" }),
  ).toContainText("Waiting");
  // Requested: the balance is spent and the credit waits on the request.
  await page.goto("/leave/extra-work");
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText("None");
  await openCredits(page);
  await expect(creditRow).toContainText("Waiting on a request");
});

test("the Owner rejects the request, revokes the credit and grants half a day once", async ({
  page,
}, info) => {
  const memberId = await memberIdOf(person(info));

  // The Owner rejects: the credit comes back. Then revokes it with a reason.
  await signInOwner(page);
  await openApprovals(page);
  const leaveRow = approvalRowOf(page, "leave", memberId);
  await expect(leaveRow).toContainText("Comp leave · ");
  const sheet = await openReview(leaveRow);
  await expect(sheet).toContainText("Comp leave · 1 day");
  await sheet.getByRole("button", { name: "Reject…" }).click();
  await page.getByLabel("Reason").fill("A shoot that day");
  await page.getByRole("button", { name: "Reject request" }).click();
  await expect(leaveRow).toHaveCount(0);

  await page.goto(`/people/${memberId}/leave`);
  const card = page.locator('[data-slot="comp-leave-card"]');
  await expect(card.locator('[data-slot="comp-balance"]')).toHaveText(/^1 day · use by /);
  // Each day granted is one tap in, with Revoke on one nobody has used (owner 23 Dec 2026).
  await card.locator('[data-slot="comp-leave-open"]').click();
  const credits = page.locator('[data-slot="review-sheet"]');
  await credits.getByRole("button", { name: "Revoke" }).click();
  await page.getByLabel("Reason").fill("Granted by mistake");
  await page.getByRole("button", { name: "Revoke comp leave" }).click();
  await expect(credits.locator('[data-slot="comp-credit"]').first()).toContainText("Revoked");
  await page.keyboard.press("Escape");
  await expect(credits).toBeHidden();
  await expect(card.locator('[data-slot="comp-balance"]')).toHaveText("None");

  // A standalone grant, half a day, from the same card: a double tap grants it once (3b review).
  await card.getByRole("button", { name: "Grant comp leave" }).click();
  const grant = page.locator('[data-slot="grant-comp-leave-dialog"]');
  await grant.getByRole("radio", { name: "½ day" }).check();
  await grant.getByRole("button", { name: "Grant ½ day" }).dblclick();
  await expect(grant).toBeHidden();
  await expect(card.locator('[data-slot="comp-balance"]')).toHaveText(/^½ day · use by /);
  const halfGrants = await serviceSelect<{ id: string }>(
    `comp_leave_credits?select=id&member_id=eq.${memberId}&days=eq.0.5&revoked_at=is.null`,
  );
  expect(halfGrants).toHaveLength(1);
});

test("the member reads the revoke reason; the leave form offers only the half day", async ({
  page,
}, info) => {
  const email = person(info);

  // The member reads the revoke reason, and the form offers only the half day now.
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  await openCredits(page);
  await expect(page.locator('[data-slot="comp-credit"][data-status="revoked"]')).toContainText(
    "The Owner's reason: Granted by mistake",
  );
  await page.goto("/leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog", { name: "Request leave" });
  await form.getByLabel("Kind of leave").click();
  await expect(page.getByRole("option", { name: "Comp leave (1 day)" })).toHaveCount(0);
  await expect(page.getByRole("option", { name: "Comp leave, half day (½)" })).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a day off worked: the note, and the Owner counts the day as worked", async ({
  page,
}, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetAttendanceAndLeave(memberId);

  // The dialog offers the last 7 days, each with the note the calendar gives it: one of them is
  // a weekly day off (the suite pins today as a working day, so the off day is in the past).
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  await page.getByRole("button", { name: "Add note" }).click();
  const dialog = page.locator('[data-slot="extra-work-note-dialog"]');
  await dialog.getByLabel("Day").click();
  await page.getByRole("option").filter({ hasText: "worked on a day off" }).first().click();
  await expect(dialog).toContainText("I worked on a day off");
  await expect(dialog.getByLabel("Roughly how long (optional)")).toHaveCount(0);
  await dialog.getByLabel("What you worked on").fill("Covered the Mehta engagement shoot");
  await dialog.getByRole("button", { name: "Send note" }).click();
  await expect(dialog).toBeHidden();
  const [note] = await serviceSelect<{ work_date: string; kind: string }>(
    `extra_work_notes?member_id=eq.${memberId}&select=work_date,kind`,
  );
  expect(note?.kind).toBe("day_off");

  // The Owner reviews it: no comp leave, and the day counts as worked (never ticked for them).
  await signInOwner(page);
  await openApprovals(page);
  const row = approvalRowOf(page, "extra-work", memberId);
  await expect(row).toContainText("Worked on a day off");
  await (await openReview(row)).getByRole("button", { name: "Decide…" }).click();
  const decide = page.locator('[data-slot="decide-note-dialog"]');
  const worked = decide.getByRole("checkbox");
  await expect(worked).not.toBeChecked();
  await decide.getByRole("radio", { name: "No comp leave" }).check();
  await worked.check();
  await decide.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(decide).toBeHidden();
  await expect(row).toHaveCount(0);
  const [day] = await serviceSelect<{ state: string; final_status: string; is_day_off: boolean }>(
    `attendance_days?member_id=eq.${memberId}&work_date=eq.${note?.work_date}&select=state,final_status,is_day_off`,
  );
  expect(day).toEqual({ state: "corrected", final_status: "present", is_day_off: true });

  // The member reads the neutral outcome on the note.
  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  await expect(noteRows(page).first()).toContainText("Reviewed by the Owner");
  const panel = await openPanel(noteRows(page).first());
  await expect(panel).toContainText("Counted as a day worked");
});

// Live, 23 Dec 2026: the answer never wrapped, so this note made the whole page wider than the phone. The
// bottom menu left the screen and the Add note form was cut on the right.
test("a long answer on a note wraps: the page is never wider than the screen", async ({
  page,
}, info) => {
  const email = person(info);
  await resetAttendanceAndLeave(await memberIdOf(email));
  // The last weekly day off, granted a day of comp leave and counted as worked: the longest answer.
  const [settings] = await serviceSelect<{ weekly_off_days: number[] }>(
    "org_settings?select=weekly_off_days&limit=1",
  );
  const offDays = settings?.weekly_off_days ?? [0];
  const dayOff = [1, 2, 3, 4, 5, 6, 7]
    .map((back) => addISTDays(todayIST(), -back))
    .find((day) => offDays.includes(istWeekday(day)));
  const note = await rpcAs<string>(email, PASSWORD, "extra_work_note_submit", {
    kind: "day_off",
    work_date: dayOff,
    note: "Covered the Mehta engagement shoot",
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "extra_work_note_decide", {
    note_id: note,
    decision: "grant",
    days: 1,
    mark_day_worked: true,
  });

  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  // The row says the answer; the note it opens, the rest of it (owner 23 Dec 2026).
  await expect(noteRows(page).first().locator('[data-slot="status-dot"]')).toHaveText(
    "1 comp leave granted",
  );
  await expectNoHorizontalScroll(page);
  const panel = await openPanel(noteRows(page).first());
  await expect(panel).toContainText(/1 comp leave granted · use by \d{1,2} [A-Z][a-z]{2}/);
  await expect(panel).toContainText("Counted as a day worked");
  // On a laptop the panel slides in from the side: measured once it stands.
  await animationsSettled(page);
  await expectNoHorizontalScroll(page);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator('[data-slot="extra-work-note-dialog"]')).toBeVisible();
  await expectNoHorizontalScroll(page);
});

/** This month's last day and the next one's, as the grant window offers them (v5.1.0). */
const lastDays = (): [string, string] => {
  const end = monthEnd(todayIST());
  return [end, monthEnd(addISTDays(end, 1))];
};
const short = (date: string) => formatIST(istDayStart(date), "d MMM");

test("the Owner grants a day until the end of next month, the person takes it there, the Owner approves", async ({
  page,
}, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetAttendanceAndLeave(memberId);
  const [thisEnd, nextEnd] = lastDays();

  await signInOwner(page);
  await page.goto(`/people/${memberId}/leave`);
  await hydrated(page);
  const card = page.locator('[data-slot="comp-leave-card"]');
  await card.getByRole("button", { name: "Grant comp leave" }).click();
  const grant = page.locator('[data-slot="grant-comp-leave-dialog"]');
  await expect(grant).toContainText("It can be used through a leave request you approve.");
  // Side by side, this month's chosen first: nothing changes for who does not tap.
  const options = grant.locator('[data-slot="use-by-option"]');
  await expect(options).toHaveText([short(thisEnd), short(nextEnd)]);
  await expect(options.nth(0).getByRole("radio")).toBeChecked();
  await animationsSettled(page);
  const boxes = await Promise.all([0, 1].map((n) => options.nth(n).boundingBox()));
  expect(boxes[0]!.y).toBe(boxes[1]!.y);
  for (const box of boxes) expect(box!.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalScroll(page);
  await grant.getByRole("radio", { name: "1 day" }).check();
  await options.nth(1).click();
  await expect(options.nth(1).getByRole("radio")).toBeChecked();
  await grant.getByRole("button", { name: "Grant 1 day" }).click();
  await expect(grant).toBeHidden();
  await expect(card.locator('[data-slot="comp-balance"]')).toHaveText(
    `1 day · use by ${short(nextEnd)}`,
  );
  // Opened again it starts from this month's end.
  await card.getByRole("button", { name: "Grant comp leave" }).click();
  await expect(options.nth(0).getByRole("radio")).toBeChecked();
  await grant.getByRole("button", { name: "Cancel" }).click();
  await expect(grant).toBeHidden();
  const [told] = await serviceSelect<{ title: string }>(
    `notifications?recipient_id=eq.${memberId}&kind=eq.comp_leave_granted&select=title&order=created_at.desc&limit=1`,
  );
  expect(told?.title).toBe(`Comp leave granted: 1 day · use by ${short(nextEnd)}`);

  // The person asks for the first working day of next month: the first date the list has there.
  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await page.goto("/leave");
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog", { name: "Request leave" });
  await form.getByLabel("Kind of leave").click();
  await page.getByRole("option", { name: "Comp leave (1 day)" }).click();
  await form.getByLabel("Date").click();
  const offered = await page.getByRole("option").allTextContents();
  const days = Array.from({ length: 31 }, (_, n) => addISTDays(thisEnd, n + 1));
  const taken = days.find((day) => offered.includes(compDateLabel(day)))!;
  expect(taken, "a day of next month is offered").toBeTruthy();
  await page.getByRole("option", { name: compDateLabel(taken), exact: true }).click();
  await phoneLooks(page);
  await form.getByRole("button", { name: "Request leave" }).click();
  await expect(form).toBeHidden();

  await signInOwner(page);
  await openApprovals(page);
  const row = approvalRowOf(page, "leave", memberId);
  await expect(row).toContainText("Comp leave · ");
  const sheet = await openReview(row);
  await sheet.getByRole("button", { name: /^Approve/ }).click();
  await expect
    .poll(
      async () =>
        (
          await serviceSelect<{ state: string }>(
            `leave_requests?member_id=eq.${memberId}&start_date=eq.${taken}&select=state`,
          )
        )[0]?.state,
      { timeout: 15_000 },
    )
    .toBe("approved");
  const [credit] = await serviceSelect<{ used_days: number; expires_on: string }>(
    `comp_leave_credits?member_id=eq.${memberId}&select=used_days,expires_on`,
  );
  expect(credit).toMatchObject({ expires_on: nextEnd });
  expect(Number(credit!.used_days)).toBe(1);
});

test("days with two last days: each is said, to the Owner and to the person; the window by keyboard", async ({
  page,
}, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetAttendanceAndLeave(memberId);
  const [thisEnd, nextEnd] = lastDays();
  await rpcAs(USERS.owner.email, USERS.owner.password, "comp_leave_grant", {
    member_id: memberId,
    days: 1,
  });

  await signInOwner(page);
  await page.goto(`/people/${memberId}/leave`);
  await hydrated(page);
  const balance = page.locator('[data-slot="comp-leave-card"] [data-slot="comp-balance"]');
  await expect(balance).toHaveText(`1 day · use by ${short(thisEnd)}`);
  // The whole window without a pointer: how much, the last day with the arrow, then Ctrl+Enter in the note.
  await page.getByRole("button", { name: "Grant comp leave" }).focus();
  await page.keyboard.press("Enter");
  const grant = page.locator('[data-slot="grant-comp-leave-dialog"]');
  await expect(grant).toBeVisible();
  await animationsSettled(page);
  const oneDay = grant.getByRole("radio", { name: "1 day" });
  for (let tabs = 0; tabs < 5; tabs += 1) {
    if (await oneDay.evaluate((input) => input === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(oneDay).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(grant.getByRole("radio", { name: short(thisEnd) })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(grant.getByRole("radio", { name: short(nextEnd) })).toBeChecked();
  await expect(oneDay).toBeChecked();
  // The note is next, and says "Ctrl+Enter to grant".
  await page.keyboard.press("Tab");
  await expect(grant.getByRole("textbox")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect(grant).toBeHidden();

  const words = `1 day by ${short(thisEnd)}, 1 day by ${short(nextEnd)}`;
  await expect(balance).toHaveText(words);
  await expectNoHorizontalScroll(page);
  await page.goto(`/people/${memberId}`);
  await expect(page.locator('[data-slot="person-leave"]')).toContainText(words);
  await expectNoHorizontalScroll(page);

  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText(words);
  await expectNoHorizontalScroll(page);
  await page.goto("/leave");
  await expect(page.locator('[data-slot="comp-leave-balance"]')).toContainText(words);
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Request leave" }).click();
  const form = page.getByRole("dialog", { name: "Request leave" });
  await form.getByLabel("Kind of leave").click();
  await page.getByRole("option", { name: "Comp leave (1 day)" }).click();
  await expect(form.locator('[data-slot="leave-balance"]')).toHaveText(`Comp leave: ${words}`);
});

test("an extra work note's grant until the end of next month: the choice stands with a grant only", async ({
  page,
}, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetAttendanceAndLeave(memberId);
  await rpcAs(email, PASSWORD, "extra_work_note_submit", {
    kind: "overtime",
    work_date: todayIST(),
    note: "Late colour pass",
  });
  const [thisEnd, nextEnd] = lastDays();
  await signInOwner(page);
  await openApprovals(page);
  const row = approvalRowOf(page, "extra-work", memberId);
  await (await openReview(row)).getByRole("button", { name: "Decide…" }).click();
  const decide = page.locator('[data-slot="decide-note-dialog"]');
  await expect(decide).toContainText("will see the outcome on their note.");
  await expect(decide).not.toContainText("expires");
  const useBy = decide.locator('[data-slot="use-by"]');
  await expect(useBy).toHaveCount(0);
  await decide.getByRole("radio", { name: "Grant 1 day of comp leave" }).check();
  await expect(decide.locator('[data-slot="use-by-option"]')).toHaveText([
    short(thisEnd),
    short(nextEnd),
  ]);
  await expect(useBy.getByRole("radio", { name: short(thisEnd) })).toBeChecked();
  await useBy.getByRole("radio", { name: short(nextEnd) }).check();
  await decide.getByRole("radio", { name: "No comp leave" }).check();
  await expect(useBy).toHaveCount(0);
  // Back to a grant: the day chosen before still stands.
  await decide.getByRole("radio", { name: "Grant ½ day of comp leave" }).check();
  await expect(useBy.getByRole("radio", { name: short(nextEnd) })).toBeChecked();
  await expectNoHorizontalScroll(page);
  await decide.getByRole("button", { name: "Grant comp leave" }).click();
  await expect(decide).toBeHidden();
  await expect(row).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/extra-work");
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText(
    `½ day · use by ${short(nextEnd)}`,
  );
  await expect(await openPanel(noteRows(page).first())).toContainText(`use by ${short(nextEnd)}`);
});

test("a prompt left open while the day starts elsewhere closes on its own Start day", async ({
  page,
}, info) => {
  const email = person(info);
  await resetAttendanceAndLeave(await memberIdOf(email));
  await signIn(page, email, PASSWORD, { day: "stop" });
  await expect(page).toHaveURL(/\/my-day$/);
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  // Another device (a phone beside the laptop) starts the day first.
  await rpcAs(email, PASSWORD, "attendance_start_day", {});
  await prompt.getByRole("button", { name: "Start day" }).click();
  await expect(page.getByText("Your day has already started.")).toBeVisible();
  await expect(prompt).toBeHidden();
  await expect(page.locator('[data-slot="attendance-strip"]')).toHaveAttribute(
    "data-kind",
    "started",
  );
});

test.describe("installed: the back order of the note dialog and the Owner's decision", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test("back closes the note dialog and leaves the Extra work tab in one more back", async ({
    page,
  }, info) => {
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/my-day");
    await page.goto("/leave/extra-work");
    await page.getByRole("button", { name: "Add note" }).click();
    const dialog = page.locator('[data-slot="extra-work-note-dialog"]');
    await expect(dialog).toBeVisible();
    await expectBackStack(page, [
      { closes: dialog, url: /\/leave\/extra-work$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("back closes a note's panel and the comp leave's, then leaves Claims", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetAttendanceAndLeave(memberId);
    await rpcAs(person(info), PASSWORD, "extra_work_note_submit", {
      kind: "overtime",
      work_date: todayIST(),
      note: "Late colour pass",
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "comp_leave_grant", {
      member_id: memberId,
      days: 0.5,
    });
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/my-day");
    await page.goto("/leave/extra-work");
    await hydrated(page);
    const credits = await openCredits(page);
    await expectBackStack(page, [{ closes: credits, url: /\/leave\/extra-work$/ }]);
    const note = await openPanel(noteRows(page).first());
    await expect(note).toContainText("Late colour pass");
    await expectBackStack(page, [
      { closes: note, url: /\/leave\/extra-work$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("back closes the decide dialog, then the review sheet, then leaves Approvals", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetAttendanceAndLeave(memberId);
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/leave/extra-work");
    await page.getByRole("button", { name: "Add note" }).click();
    const dialog = page.locator('[data-slot="extra-work-note-dialog"]');
    await dialog.getByLabel("What you worked on").fill("Late render for the reel");
    await dialog.getByRole("button", { name: "Send note" }).click();
    await expect(dialog).toBeHidden();

    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/today");
    await openApprovals(page);
    const sheet = await openReview(
      approvalRowOf(page, "extra-work", await memberIdOf(person(info))),
    );
    await sheet.getByRole("button", { name: "Decide…" }).click();
    const decide = page.locator('[data-slot="decide-note-dialog"]');
    await expect(decide).toBeVisible();
    await expectBackStack(page, [
      { closes: decide, url: /\/approvals$/ },
      { closes: sheet, url: /\/approvals$/ },
      { url: /\/today$/ },
    ]);
  });

  const LEFT = { url: /^about:blank$/ };

  test("End day: back closes the overtime select, then the confirmation, then leaves", async ({
    page,
  }, info) => {
    await resetAttendanceAndLeave(await memberIdOf(person(info)));
    await runInstalled(page);
    // Signed in with the day started from the prompt: home with nothing of ours beneath it.
    await signIn(page, person(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await page
      .locator('[data-slot="attendance-strip"]')
      .getByRole("button", { name: "End day" })
      .click();
    const confirm = page.getByRole("alertdialog", { name: "End your day?" });
    await confirm.getByRole("button", { name: "Worked late? Add an overtime note" }).click();
    await confirm.getByLabel("Roughly how long (optional)").click();
    const select = page.locator('[data-slot="select-sheet"]');
    await expect(select).toBeVisible();
    await expectBackStack(page, [
      { closes: select, url: /\/my-day$/ },
      { closes: confirm, url: /\/my-day$/ },
      LEFT,
    ]);
  });

  test("End day tapped while the prompt's own step back is still landing: its question stays", async ({
    page,
  }, info) => {
    await resetAttendanceAndLeave(await memberIdOf(person(info)));
    const step = await lateStepBack(page);
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD, { day: "stop" });
    await expect(startPrompt(page)).toBeVisible();
    await step.hold();
    await startPrompt(page).getByRole("button", { name: "Start day" }).click();
    // The day has started and the page was read again: the prompt went with it, by itself.
    await expect(startPrompt(page)).toBeHidden();
    await page
      .locator('[data-slot="attendance-strip"]')
      .getByRole("button", { name: "End day" })
      .click();
    await step.landed();
    const confirm = page.getByRole("alertdialog", { name: "End your day?" });
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [{ closes: confirm, url: /\/my-day$/ }, LEFT]);
  });

  test("on approved leave: back closes the I'm working today confirmation, then leaves", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetAttendanceAndLeave(memberId);
    const today = todayIST();
    const requestId = await rpcAs<string>(person(info), PASSWORD, "leave_submit", {
      type: "leave",
      start_date: today,
      end_date: today,
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
      request_id: requestId,
      decision: "approve",
    });
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD, { day: "stop" });
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);
    await page
      .locator('[data-slot="attendance-strip"]')
      .getByRole("button", { name: "I'm working today" })
      .click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [{ closes: confirm, url: /\/my-day$/ }, LEFT]);
  });

  test("on a day off: back closes the strip's I worked today note, then leaves", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetAttendanceAndLeave(memberId);
    // A day-off row for this person only (the suite keeps today a working day for everyone).
    await serviceInsert("attendance_days", {
      member_id: memberId,
      work_date: todayIST(),
      is_day_off: true,
    });
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD, { day: "stop" });
    await expect(page).toHaveURL(/\/my-day$/);
    await hydrated(page);
    await page
      .locator('[data-slot="attendance-strip"]')
      .getByRole("button", { name: "I worked today" })
      .click();
    const note = page.getByRole("dialog");
    await expect(note).toBeVisible();
    await expectBackStack(page, [{ closes: note, url: /\/my-day$/ }, LEFT]);
  });

  test("the prompt's leave view is the same layer: one back closes it", async ({ page }, info) => {
    await resetAttendanceAndLeave(await memberIdOf(person(info)));
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD, { day: "stop" });
    await expect(page).toHaveURL(/\/my-day$/);
    const prompt = startPrompt(page);
    await prompt.getByRole("button", { name: "On leave today? Choose leave" }).click();
    await expect(prompt.getByRole("heading", { name: "On leave today?" })).toBeVisible();
    await expectBackStack(page, [{ closes: prompt, url: /\/my-day$/ }, LEFT]);
  });

  test("Leave's tabs replace, and back closes the comp leave select, then the form, then leaves", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetAttendanceAndLeave(memberId);
    await rpcAs(USERS.owner.email, USERS.owner.password, "comp_leave_grant", {
      member_id: memberId,
      days: 1,
    });
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/my-day");
    await page.goto("/leave");
    // View controls never add history (§14.2 d).
    await page.getByRole("link", { name: "Attendance", exact: true }).click();
    await expect(page).toHaveURL(/\/leave\/attendance$/);
    await page.getByRole("link", { name: "Leave requests", exact: true }).click();
    await expect(page).toHaveURL(/\/leave$/);
    // Exactly one balance on screen (CI 43068303493 found two in the page, one outside #main).
    // The other is React's streamed segment: right after /leave loads, the balance often still
    // sits in `<div hidden id="S:…">` at the end of <body>, outside #main, waiting for React's
    // batched reveal (4 of 6 local runs, every one at CPU ×4); a navigation before the reveal
    // leaves it there. `hidden` is display:none, so it is neither seen nor read aloud. A second
    // balance in view would be a bug and still fails here.
    const balance = page.locator('[data-slot="comp-leave-balance"]:visible');
    await expect(balance).toHaveCount(1);
    await expect(balance).toContainText("1 day");
    await page.getByRole("button", { name: "Request leave" }).click();
    const form = page.getByRole("dialog", { name: "Request leave" });
    await form.getByLabel("Kind of leave").click();
    const select = page.locator('[data-slot="select-sheet"]');
    await expect(select.getByRole("option", { name: "Comp leave (1 day)" })).toBeVisible();
    await expectBackStack(page, [
      { closes: select, url: /\/leave$/ },
      { closes: form, url: /\/leave$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("the Owner's Grant and Revoke dialogs close on back, then the page is left", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await runInstalled(page);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/today");
    await page.goto(`/people/${memberId}/leave`);
    const card = page.locator('[data-slot="comp-leave-card"]');
    await card.getByRole("button", { name: "Grant comp leave" }).click();
    const grant = page.locator('[data-slot="grant-comp-leave-dialog"]');
    await expect(grant).toBeVisible();
    await expectBackStack(page, [{ closes: grant, url: /\/leave$/ }]);
    // The previous test's credit is unused, so Revoke is offered where the line opens.
    await card.locator('[data-slot="comp-leave-open"]').click();
    const credits = page.locator('[data-slot="review-sheet"]');
    await credits.getByRole("button", { name: "Revoke" }).click();
    const revoke = page.locator('[data-slot="dialog-content"]').filter({ hasText: "Reason" });
    await expect(revoke).toBeVisible();
    await expectBackStack(page, [
      { closes: revoke, url: /\/leave$/ },
      { closes: credits, url: /\/leave$/ },
      { url: /\/today$/ },
    ]);
  });
});
