import type { Browser, Locator, Page, Route, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// The app's own clock (ADR-0008).
import { addISTDays, formatIST, istDayStart, systemClock, todayIST } from "../src/core/time";

import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  approvalRowOf,
  memberIdOf,
  openReview,
  pageLive,
  resetAttendanceAndLeaveOf,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  startPrompt,
  storageStateFor,
  hideAndShow,
  withoutLiveUpdates,
} from "./helpers";
import { clearApprovals } from "./calm-day";
import { dayHours, END_MARGIN, hhmm, LAST_MINUTE } from "./working-hours-day";

/**
 * v1.9 W4: working hours, the screens (the owner-approved samples `docs/design/v19-working-hours-
 * sample.html` and `v19-screens-sample.html`; WORKFLOWS §1 "Working hours, late starts and leaving
 * early"). A late Start day asks the reason; before the end time End day is "Ask to leave early";
 * the Owner approves (the day ends at the ask) or asks them to stay; with no answer after the wait
 * the person may end the day ("Left early, not answered"), which the Owner later approves or
 * corrects; "Stay until" behind a person's row on the board; the Owner's Late line on Today; the
 * month counts; Morning / Afternoon in Choose leave and the leave form; the Thresholds fields; and
 * the switch off, which brings back today's screens.
 *
 * The switch and the day's start and end are organisation-wide, so these run alone after every
 * other project, one test at a time (`working-hours`, `-375`, `-430` in playwright.config.ts), with
 * the start and end set around the run's own clock (IST), and the switch turned off again at the
 * end of each test (the rest of the suite runs with it off, `global-setup.ts`). Each project uses
 * the working-day spec's seeded people of the matching width (`gate-<kind>-<project>@…`), reset
 * first.
 */

const PASSWORD = "gate-local-password";
type Kind = "staff" | "admin" | "leave" | "half";

/** The working-day people of the matching width: those projects have finished by now. */
function person(kind: Kind, info: TestInfo): string {
  const width = info.project.name.endsWith("-375")
    ? "mobile"
    : info.project.name.endsWith("-430")
      ? "mobile-lg"
      : "desktop";
  return `gate-${kind}-${width}@maxoff.local`;
}

const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);

/** Minutes since IST midnight, now. */
function istNow(): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(systemClock())
    .split(":")
    .map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** "6 pm" for minutes since midnight (the app's words, `formatWallTime`). */
function wall(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const clock =
    m === 0
      ? `${h % 12 === 0 ? 12 : h % 12}`
      : `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
  return `${clock} ${h < 12 ? "am" : "pm"}`;
}

/**
 * The working hours on, around the run's own clock (IST), inside the day (`dayHours`: the margins,
 * and the loud failure outside 00:01-23:56 IST). The clock's edges, a day from 00:00 to 23:59 with
 * no grace, are pgTAP 121's (X5, owner via the advisor, #89, 11 Nov 2026): the e2e owns the
 * screens, pgTAP owns the clock. The margins are asserted here too, on the values set.
 */
async function hoursAround(
  startAgo: number,
  endIn: number,
): Promise<{ end: number; startedAgo: number; grace: number }> {
  const now = istNow();
  const { start, end, startedAgo, grace } = dayHours(now, startAgo, endIn);
  if (startAgo > 15) expect(startedAgo, "a late start: past the grace").toBeGreaterThan(grace);
  expect(end - now, "the day's end: whole minutes away").toBeGreaterThanOrEqual(END_MARGIN);
  expect(LAST_MINUTE - end, "room for a Stay until after the end").toBeGreaterThanOrEqual(1);
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: true,
    work_start_time: hhmm(start),
    work_end_time: hhmm(end),
    late_grace_minutes: grace,
    early_leave_wait_minutes: 30,
  });
  return { end, startedAgo, grace };
}

/** Back to the suite's settings: the switch off and the launch hours. */
async function hoursOff(): Promise<void> {
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: false,
    work_start_time: "10:00",
    work_end_time: "18:00",
    late_grace_minutes: 15,
    early_leave_wait_minutes: 30,
  });
}

test.afterEach(hoursOff);

/** The person's today, as the database has it. */
async function dayOf(email: string) {
  const id = await memberIdOf(email);
  const [day] = await serviceSelect<{
    id: string;
    started_at: string | null;
    ended_at: string | null;
    late_minutes: number | null;
    late_reason: string | null;
    stay_until: string | null;
  }>(
    `attendance_days?member_id=eq.${id}&select=id,started_at,ended_at,late_minutes,late_reason,stay_until&order=work_date.desc&limit=1`,
  );
  return day;
}

async function requestOf(email: string) {
  const id = await memberIdOf(email);
  const [request] = await serviceSelect<{ id: string; state: string; requested_at: string }>(
    `early_leave_requests?member_id=eq.${id}&select=id,state,requested_at&order=requested_at.desc&limit=1`,
  );
  return request;
}

function strip(page: Page): Locator {
  return page.locator('[data-slot="attendance-strip"]');
}

/** The Owner, in a context of their own at this project's size. */
async function ownerPage(
  browser: Browser,
  info: TestInfo,
  more: { serviceWorkers?: "block" } = {},
): Promise<Page> {
  const { viewport, hasTouch, isMobile } = info.project.use;
  const context = await browser.newContext({
    storageState: storageStateFor("owner"),
    ...more,
    ...(viewport ? { viewport } : {}),
    ...(hasTouch !== undefined ? { hasTouch } : {}),
    ...(isMobile !== undefined ? { isMobile } : {}),
  });
  return context.newPage();
}

/** A person whose day started a few minutes ago, signed in on their home screen. */
async function startedPerson(page: Page, email: string): Promise<void> {
  await resetAttendanceAndLeaveOf(email);
  await rpcAs(email, PASSWORD, "attendance_start_day", {});
  await signIn(page, email, PASSWORD);
  await hydrated(page);
}

/**
 * 44 px targets and nothing past the edge (ARCHITECTURE §14.1), on a phone. Measured at rest: a
 * button just tapped is still easing back from its 0.97 press scale (`pressable`, 120 ms), and a
 * bounding box includes the transform (CI run 41524114062: "Ask the Owner" read 43.82 px, which is
 * 44 × 0.996, 28 ms after its tap; its layout box is 44).
 */
async function expectFits(page: Page, layer: Locator, info: TestInfo): Promise<void> {
  if (!isPhone(info)) return;
  await animationsSettled(page);
  for (const button of await layer.getByRole("button").all()) {
    if (!(await button.isVisible())) continue;
    const box = await button.boundingBox();
    expect(box?.height ?? 0, await button.innerText()).toBeGreaterThanOrEqual(44);
  }
  await expectNoHorizontalScroll(page);
}

test("Crew: a late Start day asks the reason; the strip shows Late, the reason and the end time", async ({
  page,
}, info) => {
  const email = person("staff", info);
  await resetAttendanceAndLeaveOf(email);
  const { startedAgo } = await hoursAround(40, 120);
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  // Just looking: the strip's Start day carries today's rule from the server render.
  await prompt.getByRole("button", { name: "Just looking" }).click();
  await expect(prompt).toBeHidden();
  await expect(strip(page).locator('[data-slot="attendance-status"]')).toHaveText(
    /^Start your day\s· work starts\s\d{1,2}(?::\d{2})?\s[ap]m$/,
  );

  await strip(page)
    .getByRole("button", { name: /^Start day/ })
    .click();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(/You're starting \d+ minutes late/);
  await expect(sheet).toContainText("Add a line for the Owner. It doesn't stop you working.");
  await expectFits(page, sheet, info);
  await sheet.getByLabel("Reason (optional)").fill("Traffic");
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(sheet).toBeHidden();

  const hours = strip(page).locator('[data-slot="attendance-hours"]');
  await expect(hours).toContainText(/Late \d+ min/);
  await expect(hours.locator('[data-slot="attendance-late-reason"]')).toHaveText("“Traffic”");
  await expect(hours.locator('[data-slot="attendance-end-line"]')).toHaveText(
    /^Your day ends at \d{1,2}(?::\d{2})? [ap]m$/,
  );
  // The usual " · " between the late part and the day's end (the design pass).
  await expect(hours.locator('[data-slot="attendance-hours-sep"]')).toHaveText("·");
  await expectDotBetween(page);
  // Before the end time End day is "Ask to leave early".
  await expect(strip(page).getByRole("button", { name: "Ask to leave early" })).toBeVisible();
  await expect(strip(page).getByRole("button", { name: "End day" })).toHaveCount(0);
  const day = await dayOf(email);
  // As late as the start that was set (a minute may pass between setting it and the tap).
  expect(day?.late_minutes ?? 0).toBeGreaterThanOrEqual(startedAgo - 1);
  expect(day?.late_reason).toBe("Traffic");
  // The strip's second row fits the phone (the toast's own list slides in from the edge: gone first).
  await expect(page.getByText("Your day has started")).toBeHidden();
  await expectNoHorizontalScroll(page);
});

test("ask to leave early, the Owner approves: the day ends at the time asked", async ({
  page,
  browser,
}, info) => {
  const email = person("staff", info);
  await hoursAround(5, 120);
  await startedPerson(page, email);
  // W4 Q2: the Owner's Approvals badge before the ask, to see the ask join it.
  const owner = await ownerPage(browser, info);
  await owner.goto("/today");
  await hydrated(owner);
  // The counts stream into the shell after hydration (4C): read the badge only once the visible
  // Approvals cell's count has landed (a zero draws no badge, the settled marker says it arrived),
  // or a read that wins the race sees 0 (Flaky on main, 30 Nov 2026).
  const countsSettled = () =>
    expect(
      owner
        .locator('[data-nav="approvals"]')
        .filter({ visible: true })
        .locator('[data-slot="nav-count-settled"]')
        .first(),
    ).toBeAttached();
  const badgeOf = async () =>
    Number(
      (
        await owner
          .locator('[data-nav="approvals"] [data-slot="nav-badge"]')
          .evaluateAll((badges) =>
            badges
              .filter((badge) => (badge as HTMLElement).offsetParent !== null)
              .map((badge) => badge.textContent?.trim() ?? ""),
          )
      )[0] ?? "0",
    );
  await countsSettled();
  const before = await badgeOf();
  await strip(page).getByRole("button", { name: "Ask to leave early" }).click();
  const sheet = page.locator('[data-slot="ask-leave-early-sheet"]');
  await expect(sheet).toContainText(
    /Your day ends at .+\. The Owner decides\. If there's no answer in 30 minutes, you can end your day\./,
  );
  await expect(sheet.locator('[data-slot="ask-leave-at"]')).toHaveText(/\d{1,2}(?::\d{2})? [ap]m/);
  // Why is required.
  await sheet.getByRole("button", { name: "Ask the Owner" }).click();
  await expect(sheet.locator('[data-slot="field-error"]')).toHaveText(
    "Say why you need to leave early.",
  );
  await expectFits(page, sheet, info);
  await sheet.getByLabel("Why").fill("Doctor's appointment at 5");
  await sheet.getByRole("button", { name: "Ask the Owner" }).click();
  await expect(sheet).toBeHidden();
  const early = strip(page).locator('[data-slot="attendance-early"]');
  await expect(early).toContainText("Waiting");
  await expect(early).toContainText(/Asked to leave at .+ · \d+ min ago\. You can end your day at/);
  // Waiting: no button until the answer or the wait.
  await expect(strip(page).getByRole("button", { name: /End day|Ask to leave early/ })).toHaveCount(
    0,
  );
  const asked = await requestOf(email);
  expect(asked?.state).toBe("waiting");

  // W4 Q2: the badge counts it (from the shell's one read), and Today's Needs you lists it: the
  // kind and the time, one outlined Approve; the row opens its group on Approvals.
  const name = (
    await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(email)}&select=full_name`,
    )
  )[0]!.full_name;
  await owner.reload();
  await hydrated(owner);
  await countsSettled();
  await expect.poll(badgeOf).toBe(before + 1);
  const todayRow = owner
    .locator(
      '[data-slot="today-approval-rows"] [data-slot="approval-row"][data-group="early-leave"]',
    )
    .filter({ hasText: name });
  await expect(todayRow.locator('[data-slot="approval-kind"]')).toHaveText("Leaving early");
  // When, and why, beside its Approve (the reason put back 23 Dec 2026).
  await expect(todayRow.locator('[data-slot="approval-detail"]')).toHaveText(
    /^\d{1,2}(?::\d{2})?\s[ap]m\s·\s“Doctor's\sappointment\sat\s5”$/,
  );
  // v3.2 (one truth spec §A): how long it waited shows only from a day; just asked, none.
  await expect(todayRow.locator('[data-slot="approval-waiting"]')).toHaveCount(0);
  await expect(todayRow.locator("[data-variant]")).toHaveCount(1);
  await expect(todayRow.locator("[data-variant]")).toHaveAttribute("data-variant", "secondary");
  await expect(todayRow.locator("[data-variant]")).toHaveText("Approve");
  await todayRow.locator('[data-slot="approval-row-open"]').click();
  await expect(owner).toHaveURL(/\/approvals#early-leave$/);
  const row = owner.locator('[data-slot="approval-row"][data-group="early-leave"]', {
    hasText: "Doctor's appointment at 5",
  });
  // When, how long they have waited, and why (owner 22 Dec 2026, the calm rows): both decisions here.
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(
    /^\d{1,2}(?::\d{2})?\s[ap]m\s·\swaiting\s\d+\smin$/,
  );
  await expect(row.locator('[data-slot="early-leave-reason"]')).toHaveText(
    "Doctor's appointment at 5",
  );
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(owner.getByText(/can leave: their day ended at the time they asked/)).toBeVisible();
  await expect.poll(async () => (await requestOf(email))?.state).toBe("approved");
  const day = await dayOf(email);
  expect(day?.ended_at && new Date(day.ended_at).getTime()).toBe(
    new Date(asked!.requested_at).getTime(),
  );
  await owner.context().close();

  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-early"]')).toContainText(
    /The Owner approved\. Your day ended at/,
  );
  // W4 Q1 (advisor 2 Nov): the approval ended the day without End day's expenses question, so a
  // quiet link opens the same claim form, for today; closing it claims nothing.
  const claim = strip(page).locator('[data-slot="early-leave-claim"]');
  await expect(claim).toHaveText("Any expenses to claim today?");
  await expect(claim).toHaveAttribute("data-variant", "ghost");
  await claim.click();
  const form = page.getByRole("dialog");
  await expect(form.getByRole("heading", { name: "Expenses to claim" })).toBeVisible();
  await expect(form.getByLabel("Amount (₹)")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(form).toBeHidden();
  await expect(claim).toBeVisible();
});

test("ask to leave early, the Owner says Stay: the message, and the ask again", async ({
  page,
  browser,
}, info) => {
  const email = person("admin", info);
  await hoursAround(5, 120);
  await startedPerson(page, email);
  await rpcAs(email, PASSWORD, "attendance_ask_leave_early", { reason: "Family function" });
  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-early"]')).toContainText("Waiting");

  const owner = await ownerPage(browser, info);
  await owner.goto("/approvals");
  const row = owner.locator('[data-slot="approval-row"][data-group="early-leave"]', {
    hasText: "Family function",
  });
  await row.getByRole("button", { name: "Stay" }).click();
  await expect(owner.getByText(/was asked to stay/)).toBeVisible();
  await expect.poll(async () => (await requestOf(email))?.state).toBe("stay");
  await owner.context().close();

  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-early"]')).toContainText(
    /The Owner asked you to stay until .+\. You'll be reminded then\./,
  );
  await expect(strip(page).getByRole("button", { name: "Ask to leave early" })).toBeVisible();
});

test("no answer in 30 minutes: End day, Left early (not answered), and the Owner corrects it", async ({
  page,
  browser,
}, info) => {
  const email = person("leave", info);
  await hoursAround(5, 120);
  await startedPerson(page, email);
  const requestId = await rpcAs<string>(email, PASSWORD, "attendance_ask_leave_early", {
    reason: "Bank before it shuts",
  });
  // The wait has passed: the request was made 31 minutes ago.
  await serviceUpdate(`early_leave_requests?id=eq.${requestId}`, {
    requested_at: new Date(systemClock().getTime() - 31 * 60_000).toISOString(),
  });
  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-early"]')).toContainText(
    /No answer yet: you can end your day\. It's marked "Left early, not answered"\./,
  );
  await strip(page).getByRole("button", { name: "End day" }).click();
  const confirm = page.getByRole("alertdialog", { name: "End your day?" });
  await confirm.getByRole("button", { name: "End day" }).click();
  await expect(confirm).toBeHidden();
  await expect.poll(async () => (await requestOf(email))?.state).toBe("left_unanswered");

  const owner = await ownerPage(browser, info);
  await owner.goto("/approvals");
  // Over at once: that day's own line, and why in the opened day (owner, 31 Dec 2026).
  await expect(owner.locator('[data-slot="approval-group"][data-group="early-leave"]')).toHaveCount(
    0,
  );
  const row = approvalRowOf(owner, "attendance", await memberIdOf(email));
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText("Leaving early · Today");
  const opened = await openReview(row);
  await expect(opened).toContainText(/Left, not answered\s*\d{1,2}(?::\d{2})?\s[ap]m/);
  await expect(opened).toContainText("“Bank before it shuts”");
  await opened.getByRole("button", { name: "Correct…" }).click();
  const dialog = owner.getByRole("dialog", { name: /^Correct .+'s day$/ });
  await dialog.getByLabel("Reason").fill("Left at four, half the day worked");
  await dialog.getByRole("button", { name: "Save correction" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await requestOf(email))?.state).toBe("corrected");
  await owner.context().close();
});

test("Stay until behind a person's row on the board: set, then back to the end time", async ({
  page,
  browser,
}, info) => {
  const email = person("half", info);
  const { end } = await hoursAround(5, 30);
  await startedPerson(page, email);
  const owner = await ownerPage(browser, info);
  await owner.goto("/today/people");
  await hydrated(owner);
  const name = (
    await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(email)}&select=full_name`,
    )
  )[0]!.full_name;
  await owner.getByRole("button", { name: `Stay until for ${name}` }).click();
  const sheet = owner.locator('[data-slot="stay-until-sheet"]');
  await expect(sheet).toContainText(`${name} · Stay until`);
  await expect(sheet).toContainText(`Their day ends at ${wall(end)}. They'll be told right away.`);
  await expect(sheet.getByRole("button", { name: `Keep ${wall(end)}` })).toBeVisible();
  await expectFits(owner, sheet, info);
  const until = end + Math.min(30, LAST_MINUTE - end);
  await sheet.getByLabel("Stay until").fill(hhmm(until));
  await sheet.getByRole("button", { name: `Set ${wall(until)}` }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await dayOf(email))?.stay_until).not.toBeNull();
  const row = owner.locator(`li[data-member="${await memberIdOf(email)}"]`);
  await expect(row).toContainText(`Stay until ${wall(until)}`);

  // The person reads it in the strip.
  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-end-line"]')).toContainText(
    `The Owner asked you to stay until ${wall(until)}`,
  );

  await owner.getByRole("button", { name: `Stay until for ${name}` }).click();
  await sheet.locator('[data-slot="stay-until-clear"]').click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await dayOf(email))?.stay_until ?? null).toBeNull();
  await owner.context().close();
});

test("the Owner's Today: who started late in the attendance line, and the month counts", async ({
  page,
  browser,
}, info) => {
  const email = person("staff", info);
  await resetAttendanceAndLeaveOf(email);
  await hoursAround(40, 120);
  await rpcAs(email, PASSWORD, "attendance_start_day", {});
  await rpcAs(email, PASSWORD, "attendance_late_reason", { reason: "Traffic" });
  void page;
  const owner = await ownerPage(browser, info);
  await owner.goto("/today");
  // "1 late", the line's last fact and quiet (owner 22 Dec 2026): who and why is one tap in.
  const line = owner.locator('[data-slot="today-attendance-row"]');
  const late = line.locator('[data-slot="today-attendance-fact"]').last();
  await expect(late).toHaveAttribute("data-fact", "late");
  await expect(late).toHaveText(/^[1-9]\d* late$/);
  await expect(late).toHaveAttribute("data-tone", "neutral");
  await hydrated(owner);
  await line.getByRole("link").click();
  await expect(owner).toHaveURL(/\/today\/people$/);
  // Who; why is on their day, one tap further (owner 23 Dec 2026).
  const board = owner.locator('[data-slot="people-board"]');
  const lateRow = board.locator(`li[data-member="${await memberIdOf(email)}"]`);
  await expect(lateRow).toContainText(/Late \d+ (min|h)/);
  await lateRow.getByRole("link").click();
  await expect(owner.locator('[data-slot="person-day"]').first()).toContainText("Traffic");
  await owner.goBack();
  await expect(owner).toHaveURL(/\/today\/people$/);
  await owner.goBack();
  await expect(owner).toHaveURL(/\/today$/);

  // The month counts (owner 2026-10-22): the Month report's row and the person's Month tab.
  const name = (
    await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(email)}&select=full_name`,
    )
  )[0]!.full_name;
  await owner.goto("/reports/month");
  const row = owner.locator('[data-slot="team-month-row"]', { hasText: name });
  // The owner's declutter (3 Dec 2026): the row's strip shows the days, today among them; the
  // counts per kind are one tap deeper, on the person's month (below).
  await expect(row.locator('[data-slot="day-strip"] [data-today]')).toHaveCount(1);
  await expect(row.locator("[data-count]")).toHaveCount(0);
  await expectNoHorizontalScroll(owner);
  await owner.goto(`/people/${await memberIdOf(email)}/month`);
  // v3.12 (locked design): the person's month counts late starts beside its ring.
  await expect(owner.locator('[data-slot="person-month"] [data-part="late"]')).toContainText(
    "Late starts",
  );
  await owner.context().close();
});

test("Morning or afternoon: Choose leave's half day and the leave form's", async ({
  page,
}, info) => {
  const email = person("half", info);
  await resetAttendanceAndLeaveOf(email);
  await hoursAround(5, 120);
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await prompt.getByRole("button", { name: "On leave today? Choose leave" }).click();
  await prompt.getByRole("radio", { name: /^Half day\b/ }).check();
  const halves = prompt.locator('[data-slot="half-choice"]');
  await expect(halves).toContainText("Which half?");
  await expect(halves.getByRole("radio", { name: /Morning off/ })).toBeChecked();
  await expect(halves).toContainText("Start your day after lunch. You won't be marked late");
  await expect(halves).toContainText("End your day after lunch. No need to ask to leave early");
  await halves.getByRole("radio", { name: /Afternoon off/ }).check();
  await expectFits(page, prompt, info);
  await prompt.getByRole("button", { name: "Record leave" }).click();
  await expect(prompt).toBeHidden();
  const id = await memberIdOf(email);
  await expect
    .poll(async () =>
      (
        await serviceSelect<{ half: string | null }>(
          `leave_requests?member_id=eq.${id}&type=eq.half_day&select=half`,
        )
      ).map((row) => row.half),
    )
    .toEqual(["afternoon"]);

  // The leave form: a new half day asks which half too.
  await page.goto("/leave");
  await hydrated(page);
  await page.getByRole("button", { name: "Request leave" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByRole("combobox", { name: "Kind of leave" }).click();
  await page.getByRole("option", { name: "Half day", exact: true }).click();
  await expect(form.locator('[data-slot="half-choice"]')).toContainText("Which half?");
  await expect(form.getByRole("button", { name: "Request half day" })).toBeVisible();
  await expectFits(page, form, info);
});

test("Settings → Thresholds: the Working day and Approvals fields", async ({ browser }, info) => {
  await hoursAround(0, 480);
  const owner = await ownerPage(browser, info);
  await owner.goto("/settings/thresholds");
  await expect(owner.locator('[data-slot="threshold-group"]')).toHaveCount(5);
  await owner.locator('[data-slot="threshold-group"]#working-day summary').click();
  await owner.locator('[data-slot="threshold-group"]#approvals summary').click();
  await expect(owner.locator('[data-slot="working-hours-switch"] input')).toBeChecked();
  const late = owner.getByLabel("Late after (minutes)");
  await expect(late).toHaveValue("15");
  await owner.getByLabel("Work starts").fill("10:00");
  await late.fill("20");
  await expect(owner.getByText("Started at 10:21 am counts as late")).toBeVisible();
  await owner.getByLabel("No answer to an early leave after (minutes)").fill("45");
  await owner.getByLabel("Urgent tasks: remind every (minutes)").fill("90");
  await owner.getByRole("button", { name: "Add a time" }).click();
  await owner.getByLabel("High-priority reminder 4").fill("16:00");
  // The end before the start is refused, said under the field.
  await owner.getByLabel("Work ends").fill("09:00");
  await owner.getByRole("button", { name: "Save thresholds" }).click();
  await expect(owner.locator('[data-slot="field-error"]')).toContainText(
    "Work has to end after it starts.",
  );
  await owner.getByLabel("Work ends").fill("18:00");
  await owner.getByRole("button", { name: "Save thresholds" }).click();
  await expect(owner.getByText("Thresholds saved")).toBeVisible();
  const [saved] = await serviceSelect<{
    late_grace_minutes: number;
    early_leave_wait_minutes: number;
    approval_reminder_urgent_minutes: number;
    approval_reminder_high_times: string[];
  }>(
    "org_settings?select=late_grace_minutes,early_leave_wait_minutes,approval_reminder_urgent_minutes,approval_reminder_high_times",
  );
  expect(saved?.late_grace_minutes).toBe(20);
  expect(saved?.early_leave_wait_minutes).toBe(45);
  expect(saved?.approval_reminder_urgent_minutes).toBe(90);
  expect(saved?.approval_reminder_high_times).toEqual([
    "11:00:00",
    "14:00:00",
    "16:00:00",
    "17:00:00",
  ]);
  await serviceUpdate("org_settings?org_id=not.is.null", {
    approval_reminder_urgent_minutes: 60,
    approval_reminder_high_times: ["11:00", "14:00", "17:00"],
  });
  await owner.context().close();
});

test("the switch off: Start day and End day are today's, no Late, no ask", async ({
  page,
}, info) => {
  const email = person("admin", info);
  await resetAttendanceAndLeaveOf(email);
  await hoursAround(40, 120);
  await serviceUpdate("org_settings?org_id=not.is.null", { working_hours_on: false });
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await prompt.getByRole("button", { name: "Just looking" }).click();
  await expect(strip(page).locator('[data-slot="attendance-status"]')).toHaveText("Start your day");
  await strip(page)
    .getByRole("button", { name: /^Start day/ })
    .click();
  await expect(page.locator('[data-slot="late-sheet"]')).toHaveCount(0);
  await expect(strip(page).getByRole("button", { name: "End day" })).toBeVisible();
  await expect(strip(page).locator('[data-slot="attendance-hours"]')).toHaveCount(0);
  expect((await dayOf(email))?.late_minutes ?? null).toBeNull();
});

test("Stay until: row 2's ⋯, tapped before hydration, opens row 2's sheet (#191 review)", async ({
  browser,
}, info) => {
  // Every row's ⋯ held its tap under one name, so a row swapped before it went live could replay
  // on the first visible row. Each row's name carries its person now.
  await hoursAround(5, 120);
  for (const kind of ["staff", "half"] as const) {
    await resetAttendanceAndLeaveOf(person(kind, info));
    await rpcAs(person(kind, info), PASSWORD, "attendance_start_day", {});
  }
  const owner = await ownerPage(browser, info);
  const held: Route[] = [];
  let flow = false;
  await owner.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
    if (flow) return route.fallback();
    held.push(route);
  });
  await owner.goto("/today/people", { waitUntil: "commit" });
  const rows = owner.getByRole("button", { name: /^Stay until for / });
  await expect(rows.nth(1)).toBeVisible();
  const second = rows.nth(1);
  const name = ((await second.getAttribute("aria-label")) ?? "").replace(/^Stay until for /, "");
  expect(name, "the second row names its person").not.toBe("");
  await expect(second, "the tap lands before hydration").not.toHaveAttribute("data-live");
  // Playwright's click waits for the button to stand still (the page is still streaming); it
  // does not wait for hydration.
  await second.click();
  flow = true;
  for (const route of held.splice(0)) await route.fallback();
  await expect(
    owner.locator('[data-slot="stay-until-sheet"]'),
    "the held tap opened the tapped row's sheet",
  ).toContainText(`${name} · Stay until`);
  await owner.context().close();
});

/** The next days somebody works, by the calendar in the database (no weekly off, no holiday). */
async function workingDaysAhead(count: number): Promise<string[]> {
  const today = todayIST();
  const [settings] = await serviceSelect<{ weekly_off_days: number[] }>(
    "org_settings?select=weekly_off_days&limit=1",
  );
  const holidays = await serviceSelect<{ date: string }>(`holidays?date=gt.${today}&select=date`);
  const off = new Set(holidays.map((holiday) => holiday.date));
  const days = Array.from({ length: 30 }, (_, index) => addISTDays(today, index + 1)).filter(
    (day) =>
      !off.has(day) &&
      !(settings?.weekly_off_days ?? []).includes(new Date(`${day}T00:00:00Z`).getUTCDay()),
  );
  return days.slice(0, count);
}

const nameOf = async (email: string) =>
  (
    await serviceSelect<{ full_name: string }>(
      `members?email=eq.${encodeURIComponent(email)}&select=full_name`,
    )
  )[0]!.full_name;

/** What the database keeps of a Late, its note and its clearing (v7.2). */
async function lateOf(email: string) {
  const id = await memberIdOf(email);
  const [day] = await serviceSelect<{
    id: string;
    state: string;
    started_at: string;
    late_minutes: number | null;
    late_reason: string | null;
    offline_in_time: boolean | null;
    offline_clock_off_seconds: number | null;
    late_cleared_at: string | null;
  }>(
    `attendance_days?member_id=eq.${id}&select=id,state,started_at,late_minutes,late_reason,offline_in_time,offline_clock_off_seconds,late_cleared_at&order=work_date.desc&limit=1`,
  );
  return day!;
}

test("no signal at Start day: No network, tap again; the Owner clears the Late, undoes it, clears it from the panel", async ({
  page,
  context,
  browser,
}, info) => {
  const email = person("staff", info);
  await resetAttendanceAndLeaveOf(email);
  const { startedAgo, grace } = await hoursAround(40, 120);
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  await hydrated(page);

  // The phone says a time inside the grace, and has no signal: nothing is sent, and it says so.
  const inTime = new Date(systemClock().getTime() - (startedAgo - Math.floor(grace / 2)) * 60_000);
  await page.clock.setFixedTime(inTime);
  await context.setOffline(true);
  await prompt.getByRole("button", { name: /^Start day/ }).click();
  await expect(prompt.locator('[data-slot="start-day-no-network"]')).toHaveText(
    "No network, tap again.",
  );
  await expectFits(page, prompt, info);
  expect(await dayOf(email), "nothing was sent").toBeUndefined();

  // The signal is back, and it is late by now: the sheet starts from the phone's own word.
  await context.setOffline(false);
  await page.clock.setFixedTime(systemClock());
  await prompt.getByRole("button", { name: /^Start day/ }).click();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await expect(sheet).toContainText("From your phone");
  await expect(sheet.getByLabel("Reason (optional)")).toHaveValue(
    /^No network\. First tried \d{1,2}(:\d{2})? [ap]m \(phone time\)$/,
  );
  await expectFits(page, sheet, info);
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(sheet).toBeHidden();
  await expect(strip(page).locator('[data-slot="attendance-hours"]')).toContainText(/Late \d+ min/);
  const before = await lateOf(email);
  expect(before.offline_in_time, "first tried in time").toBe(true);
  expect(Math.abs(before.offline_clock_off_seconds ?? 999)).toBeLessThan(60);
  expect(before.late_minutes ?? 0).toBeGreaterThanOrEqual(startedAgo - 1);

  // The Owner's row: "no network", and Clear Late in Approve's place.
  const id = await memberIdOf(email);
  const owner = await ownerPage(browser, info);
  await owner.goto("/approvals?all=attendance");
  await pageLive(owner);
  const row = owner.locator(
    `[data-slot="approval-row"][data-group="attendance"][data-member="${id}"]`,
  );
  await expect(row.locator('[data-slot="day-no-network"]')).toHaveText("no network");
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(/late\s·\sToday$/);
  await expect(row.locator("[data-variant]")).toHaveCount(1);
  await expect(row.locator("[data-variant]")).toHaveText("Clear Late");
  await expectNoHorizontalScroll(owner);

  // The panel says both times, and has one solid button.
  await row.locator('[data-slot="approval-row-open"]').click();
  const panel = owner.locator('[data-slot="review-sheet"]');
  await expect(panel).toContainText(
    /First tried\s*\d{1,2}(:\d{2})? [ap]m, no network \(phone time\)/,
  );
  await expect(panel).toContainText(/Started\s*\d{1,2}(:\d{2})? [ap]m · .+ late/);
  await expect(panel.getByRole("button", { name: "Approve as late" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Correct…" })).toBeVisible();
  await expect(panel.locator('[data-variant="approve"]')).toHaveText("Clear Late");
  await expectFits(owner, panel, info);
  await owner.goBack();
  await expect(panel).toBeHidden();

  // One tap: on time, still waiting for Approve, and the focus stays on the row.
  await row.getByRole("button", { name: "Clear Late" }).click();
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(/^Present\s·\sToday$/);
  await expect(row.locator('[data-slot="day-no-network"]')).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Approve" })).toBeFocused();
  await expect(owner.getByText(/^Late cleared for /)).toBeVisible();
  const cleared = await lateOf(email);
  expect(cleared.late_cleared_at).not.toBeNull();
  expect({ ...cleared, late_cleared_at: null }, "nothing that was recorded has changed").toEqual(
    before,
  );

  // Undo puts it back, on the server too.
  await owner.getByRole("button", { name: "Undo" }).click();
  await expect(row.getByRole("button", { name: "Clear Late" })).toBeVisible();
  await expect.poll(async () => (await lateOf(email)).late_cleared_at).toBeNull();

  // Cleared from the panel; the person has lost the mark and is told nothing.
  await row.locator('[data-slot="approval-row-open"]').click();
  await panel.getByRole("button", { name: "Clear Late" }).click();
  await expect(panel).toBeHidden();
  await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
  await owner.reload();
  await expect(row.locator('[data-slot="approval-detail"]')).toHaveText(/^Present\s·\sToday$/);
  await page.reload();
  await expect(strip(page).locator('[data-slot="attendance-hours"]')).toBeVisible();
  await expect(strip(page).locator('[data-slot="attendance-hours"]')).not.toContainText("Late");
  expect(
    await serviceSelect(`notifications?recipient_id=eq.${id}&entity_id=eq.${before.id}&select=id`),
  ).toEqual([]);

  // Their day, as the Owner reads it: a word on the line, how late it was in the day.
  await owner.goto(`/people/${id}/attendance`);
  await pageLive(owner);
  const line = owner.locator('[data-slot="person-day"]').first();
  await expect(line).toContainText("Late cleared");
  await expect(line).not.toContainText("was");
  await line.click();
  await expect(panel).toContainText(/Late cleared · was /);
  await owner.context().close();
});

test("a first try that was late already is only said: the Owner has Approve, no Clear Late", async ({
  page,
  context,
  browser,
}, info) => {
  const email = person("half", info);
  await resetAttendanceAndLeaveOf(email);
  await hoursAround(40, 120);
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  await hydrated(page);
  await page.clock.setFixedTime(new Date(systemClock().getTime() - 60_000));
  await context.setOffline(true);
  await prompt.getByRole("button", { name: /^Start day/ }).click();
  await expect(prompt.locator('[data-slot="start-day-no-network"]')).toBeVisible();
  await context.setOffline(false);
  await page.clock.setFixedTime(systemClock());
  await prompt.getByRole("button", { name: /^Start day/ }).click();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await sheet.getByLabel("Reason (optional)").fill("Lift was stuck");
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await lateOf(email)).offline_in_time).toBe(false);

  const owner = await ownerPage(browser, info);
  await owner.goto("/approvals?all=attendance");
  await pageLive(owner);
  const row = owner.locator(
    `[data-slot="approval-row"][data-group="attendance"][data-member="${await memberIdOf(email)}"]`,
  );
  await expect(row.locator("[data-variant]")).toHaveText("Approve");
  await expect(row.locator('[data-slot="day-no-network"]')).toHaveCount(0);
  await row.locator('[data-slot="approval-row-open"]').click();
  const panel = owner.locator('[data-slot="review-sheet"]');
  await expect(panel).toContainText("no network (phone time)");
  await expect(panel).toContainText("“Lift was stuck”");
  await expect(panel.getByRole("button", { name: "Clear Late" })).toHaveCount(0);
  await expect(panel.locator('[data-variant="approve"]')).toHaveText("Approve");
  await owner.context().close();
});

test("End day with no signal says so too, and asks nothing", async ({ page, context }, info) => {
  const email = person("admin", info);
  await hoursOff();
  await startedPerson(page, email);
  await context.setOffline(true);
  await strip(page).getByRole("button", { name: "End day" }).click();
  await expect(strip(page).locator('[data-slot="end-day-no-network"]')).toHaveText(
    "No network, tap again.",
  );
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await context.setOffline(false);
  await strip(page).getByRole("button", { name: "End day" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("End your day?");
  await expect(strip(page).locator('[data-slot="end-day-no-network"]')).toHaveCount(0);
  expect((await dayOf(email))?.ended_at ?? null).toBeNull();
});

test("Stay until for a day ahead, from the person's page: set, moved, taken back; and their morning", async ({
  page,
  browser,
}, info) => {
  const email = person("half", info);
  await resetAttendanceAndLeaveOf(email);
  const { end } = await hoursAround(5, 30);
  const until = end + Math.min(30, LAST_MINUTE - end);
  const id = await memberIdOf(email);
  const name = await nameOf(email);
  const first = name.split(" ")[0];
  await serviceDelete(`notifications?recipient_id=eq.${id}&kind=eq.stay_until_set`);
  const told = async () =>
    (
      await serviceSelect<{ title: string }>(
        `notifications?recipient_id=eq.${id}&kind=eq.stay_until_set&select=title&order=created_at.asc,id.asc`,
      )
    ).map((row) => row.title);
  const [day, next] = await workingDaysAhead(2);
  const words = (date: string) => formatIST(istDayStart(date), "EEE d MMM");

  const owner = await ownerPage(browser, info);
  await owner.goto("/people");
  await owner.goto(`/people/${id}`);
  await pageLive(owner);
  const lines = owner.locator('[data-slot="person-stay"]');
  await expect(lines, "no line while none is set").toHaveCount(0);
  const openMenu = async () => {
    await owner.locator('[data-slot="person-menu"]').click();
    await owner.getByRole("menuitem", { name: "Stay until…" }).click();
  };
  await openMenu();
  const sheet = owner.locator('[data-slot="stay-until-sheet"]');
  await expect(sheet).toContainText(`${name} · Stay until`);
  await expect(sheet.getByLabel("Day")).toHaveValue(addISTDays(todayIST(), 1));
  await expectFits(owner, sheet, info);

  // A day off has no end time to move: said in the sheet, which stays open.
  // Whichever it is now: the seed's is Sunday, and on a Sunday the global setup moves it (`calendar.ts`).
  const [settings] = await serviceSelect<{ weekly_off_days: number[] }>(
    "org_settings?select=weekly_off_days&limit=1",
  );
  const dayOff = Array.from({ length: 7 }, (_, index) => addISTDays(todayIST(), index + 1)).find(
    (date) => settings!.weekly_off_days.includes(new Date(`${date}T00:00:00Z`).getUTCDay()),
  )!;
  await sheet.getByLabel("Day").fill(dayOff);
  await sheet.getByLabel("Stay until").fill(hhmm(until));
  await sheet.getByRole("button", { name: `Set ${wall(until)}` }).click();
  await expect(sheet.locator('[data-slot="form-alert"]')).toHaveText(
    "That's a day off. There's no end time to move.",
  );

  await sheet.getByLabel("Day").fill(day!);
  await sheet.getByRole("button", { name: `Set ${wall(until)}` }).click();
  await expect(sheet).toBeHidden();
  await expect(lines.getByRole("button")).toHaveText(`${words(day!)}:Stays until ${wall(until)}`);
  await expect(
    owner.getByText(`${first} was asked to stay until ${wall(until)} on ${words(day!)}`),
  ).toBeVisible();
  expect(await told()).toEqual([`Please stay until ${wall(until)} on ${words(day!)}`]);
  await expectNoHorizontalScroll(owner);

  // Moved to another day: one line still, and one alert says both days.
  await lines.getByRole("button").click();
  await expect(sheet.getByLabel("Day")).toHaveValue(day!);
  await sheet.getByLabel("Day").fill(next!);
  await sheet.getByRole("button", { name: `Set ${wall(until)}` }).click();
  await expect(sheet).toBeHidden();
  await expect(lines.getByRole("button")).toHaveText(`${words(next!)}:Stays until ${wall(until)}`);
  const all = await told();
  expect(all).toHaveLength(2);
  expect(all[1]).toMatch(/^Stay until moved from \w{3} \d{1,2}( \w{3})? to /);
  expect(all[1]).toContain(`to ${words(next!)}`);

  // Taken back: no line.
  await lines.getByRole("button").click();
  await sheet.locator('[data-slot="stay-until-clear"]').click();
  await expect(sheet).toBeHidden();
  await expect(lines).toHaveCount(0);

  // For today, before they start: under Start day, and the day's own once they have.
  await openMenu();
  await sheet.getByLabel("Day").fill(todayIST());
  await sheet.getByLabel("Stay until").fill(hhmm(until));
  await sheet.getByRole("button", { name: `Set ${wall(until)}` }).click();
  await expect(lines.getByRole("button")).toHaveText(`Today:Stays until ${wall(until)}`);
  await signIn(page, email, PASSWORD, { day: "stop" });
  await startPrompt(page).getByRole("button", { name: "Just looking" }).click();
  await expect(strip(page).locator('[data-slot="attendance-stay-ahead"]')).toHaveText(
    `Stay until ${wall(until)} today`,
  );
  await expectNoHorizontalScroll(page);
  await strip(page)
    .getByRole("button", { name: /^Start day/ })
    .click();
  await expect(strip(page).locator('[data-slot="attendance-end-line"]')).toContainText(
    `The Owner asked you to stay until ${wall(until)}`,
  );
  await expect(strip(page).locator('[data-slot="attendance-stay-ahead"]')).toHaveCount(0);
  await expect.poll(async () => (await dayOf(email))?.stay_until ?? null).not.toBeNull();
  await owner.reload();
  await expect(owner.locator('[data-slot="person-today"]')).toBeVisible();
  await expect(lines, "the day has it now").toHaveCount(0);
  await owner.context().close();
});

/**
 * The dot before the day's end is seen between two things on one line, and nowhere else: not at the end of a line,
 * nor before one (the owner's walk of 24 Dec 2026).
 */
async function expectDotBetween(page: Page) {
  const row = strip(page).locator('[data-slot="attendance-hours"] > p');
  const at = await row.evaluate((p) => {
    const box = (slot: string) => p.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
    const [dot, end, before] = [
      box("attendance-hours-sep"),
      box("attendance-end-line"),
      box("attendance-late-reason"),
    ];
    const edge = p.getBoundingClientRect();
    return {
      seen: getComputedStyle(p).overflowX !== "clip" || dot.left >= edge.left,
      oneLine: end.left > before.right,
      between: dot.left > before.right && dot.right < end.left,
    };
  });
  expect(at.seen, "the dot is seen only on one line").toBe(at.oneLine);
  if (at.seen) expect(at.between).toBe(true);
}

/** A server action's request: a tap that writes. */
const isWrite = (route: Route) => route.request().method() === "POST";

/** Late by `ago` minutes with the prompt open, and the phone's clock still inside the grace. */
async function lateMorning(page: Page, email: string) {
  await resetAttendanceAndLeaveOf(email);
  const { startedAgo, grace } = await hoursAround(40, 120);
  await signIn(page, email, PASSWORD, { day: "stop" });
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  await hydrated(page);
  const inTime = () =>
    page.clock.setFixedTime(
      new Date(systemClock().getTime() - (startedAgo - Math.floor(grace / 2)) * 60_000),
    );
  return { prompt, inTime, start: prompt.getByRole("button", { name: /^Start day/ }) };
}

const FIRST_TRIED = /^No network\. First tried \d{1,2}(:\d{2})? [ap]m \(phone time\)$/;

// The review of 24 Dec 2026, points 3, 10, 16, 17 and 18: a signal that looks alive and isn't.
test("a start that got no answer: kept while it waits, and Retry past the grace opens the late sheet", async ({
  page,
}, info) => {
  const email = person("staff", info);
  const { prompt, inTime, start } = await lateMorning(page, email);
  const sheet = page.locator('[data-slot="late-sheet"]');

  // It never answers, and the app is closed on it: the try was kept with the tap.
  await inTime();
  await page.route("**/*", (route) => (isWrite(route) ? undefined : route.fallback()));
  await start.click();
  await expect(prompt.getByRole("button", { name: "Starting…" })).toBeVisible();
  await page.reload();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await hydrated(page);
  await expect(prompt).toBeVisible();
  expect((await dayOf(email))?.started_at ?? null, "nothing had arrived").toBeNull();

  // The next one fails too; Retry comes when it is late, and asks what the button would.
  await inTime();
  await page.route("**/*", (route) => (isWrite(route) ? route.abort() : route.fallback()));
  await start.click();
  await expect(prompt.locator('[data-slot="action-failed"]')).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.clock.setFixedTime(systemClock());
  await prompt.getByRole("button", { name: "Retry" }).click();
  await expect(sheet).toContainText("From your phone");
  await expect(sheet.getByLabel("Reason (optional)")).toHaveValue(FIRST_TRIED);
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await lateOf(email)).offline_in_time).toBe(true);
});

/** The start arrived and is Late, and the phone was never told: it keeps its first try, in time by its clock. */
async function savedAnswerLost(page: Page, email: string) {
  const morning = await lateMorning(page, email);
  await morning.inTime();
  await page.route("**/*", async (route) => {
    if (!isWrite(route)) return route.fallback();
    await route.fetch();
    return route.abort();
  });
  await morning.start.click();
  await expect(morning.prompt.locator('[data-slot="action-failed"]')).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const saved = await lateOf(email);
  expect(saved.late_minutes, "the first request was saved, Late").not.toBeNull();
  expect(saved.offline_in_time, "with no note").toBeNull();
  await page.clock.setFixedTime(systemClock());
  return morning;
}

test("a start that was saved, its answer lost, and the day read again under the late sheet: Add a reason takes the note along", async ({
  page,
}, info) => {
  await withoutLiveUpdates(page);
  const email = person("half", info);
  const { prompt } = await savedAnswerLost(page, email);
  await prompt.getByRole("button", { name: "Retry" }).click();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await expect(sheet).toBeVisible();
  // The app put away and opened again: the day has started, so its question goes, late sheet and all.
  await page.clock.setFixedTime(systemClock().getTime() + 31_000);
  await hideAndShow(page);
  await expect(sheet).toBeHidden();
  await expect(prompt).toBeHidden();

  await strip(page).getByRole("button", { name: "Add a reason" }).click();
  await expect(sheet).toContainText("From your phone");
  await expect(sheet.getByLabel("Reason (optional)")).toHaveValue(FIRST_TRIED);
  await sheet.getByRole("button", { name: "Save reason" }).click();
  await expect(sheet).toBeHidden();
  await expect(strip(page).locator('[data-slot="attendance-late-reason"]')).toContainText(
    "No network. First tried",
  );
  await expectDotBetween(page);
  await expect.poll(async () => (await lateOf(email)).offline_in_time).toBe(true);
  // Used up: the phone keeps nothing for another day or another sheet.
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith("maxoff:start-day-try:")),
    ),
  ).toEqual([]);
});

test("a start that was saved, its answer lost: Retry is refused, and the note is kept all the same", async ({
  page,
}, info) => {
  // A live update would read the day again and take the question away first: that is the next test.
  await withoutLiveUpdates(page);
  const email = person("half", info);
  const { prompt } = await savedAnswerLost(page, email);
  await prompt.getByRole("button", { name: "Retry" }).click();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(page.getByText("Your day has already started.")).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(prompt, "today is read again").toBeHidden();
  await expect.poll(async () => (await lateOf(email)).offline_in_time).toBe(true);
});

test("a prompt opened with no signal still asks why, and a late sheet that got no answer is kept", async ({
  page,
}, info) => {
  const email = person("staff", info);
  // One route for the rule, with a switch inside: it is read again by itself, and a request leaving while a route
  // is taken away or put on can be held for ever (`must-know.md`).
  let signal = false;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/attendance/late-rule", async (route) => {
    if (!signal) return route.abort();
    await held;
    await route.fallback();
  });
  const { prompt, start } = await lateMorning(page, email);
  // The signal is back while the prompt is open: the rule is read again by itself, and a tap that comes
  // before its answer waits for it.
  const asked = page.waitForRequest("**/api/attendance/late-rule");
  signal = true;
  await asked;
  await start.click();
  await expect(prompt.getByRole("button", { name: "Starting…" })).toBeVisible();
  const sheet = page.locator('[data-slot="late-sheet"]');
  await expect(sheet).toBeHidden();
  answer();
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toContainText("From your phone");
  expect((await dayOf(email))?.started_at ?? null, "asked, not started").toBeNull();

  await page.route("**/*", (route) => (isWrite(route) ? route.abort() : route.fallback()));
  await sheet.getByRole("button", { name: "Start day" }).click();
  await expect(sheet.locator('[data-slot="action-failed"]')).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.clock.setFixedTime(new Date(systemClock().getTime() + 1_000));
  await sheet.getByRole("button", { name: "Retry" }).click();
  await expect(sheet).toBeHidden();
  await expect(prompt).toBeHidden();
  // Late already when they first tried: the panel's fact, and no Clear Late.
  await expect.poll(async () => (await lateOf(email)).offline_in_time).toBe(false);
});

/** A Late whose start was first tried in time with no signal, as the phone's note leaves it. */
async function lateWithNote(email: string): Promise<{ id: string; dayId: string }> {
  await resetAttendanceAndLeaveOf(email);
  const { startedAgo, grace } = await hoursAround(40, 120);
  await rpcAs(email, PASSWORD, "attendance_start_day", {});
  const now = systemClock().getTime();
  const noted = await rpcAs<boolean>(email, PASSWORD, "attendance_note_offline_try", {
    tried_at: new Date(now - (startedAgo - Math.floor(grace / 2)) * 60_000).toISOString(),
    phone_now: new Date(now).toISOString(),
  });
  expect(noted).toBe(true);
  return { id: await memberIdOf(email), dayId: (await lateOf(email)).id };
}

// Points 4, 5, 19 and 23.
test("Clear Late: another panel stays open, Back leaves the page, a lost Undo is offered again", async ({
  browser,
}, info) => {
  const email = person("staff", info);
  const other = person("half", info);
  // Rows other checks left would push this one to the window's foot, under the message about the lost signal.
  await clearApprovals();
  await resetAttendanceAndLeaveOf(other);
  const { id, dayId } = await lateWithNote(email);
  await rpcAs(other, PASSWORD, "attendance_start_day", {});
  const owner = await ownerPage(browser, info);
  // The live updates stay out of it: each step below is the list's own doing.
  await owner.routeWebSocket(/realtime/, () => {});
  await owner.goto("/today");
  await owner.goto("/approvals?all=attendance");
  await pageLive(owner);
  const rowOf = (member: string) =>
    owner.locator(`[data-slot="approval-row"][data-group="attendance"][data-member="${member}"]`);
  const row = rowOf(id);
  const panel = owner.locator('[data-slot="review-sheet"]');

  // The answer comes while somebody else's panel is open: that one stays.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await owner.route("**/*", async (route) => {
    if (isWrite(route)) await held;
    return route.fallback();
  });
  await row.getByRole("button", { name: "Clear Late" }).click();
  await rowOf(await memberIdOf(other))
    .locator('[data-slot="approval-row-open"]')
    .click();
  await expect(panel).toContainText(await nameOf(other));
  answer();
  await expect(owner.getByText(/^Late cleared for /)).toBeVisible();
  await expect(panel).toContainText(await nameOf(other));
  await owner.unrouteAll({ behavior: "ignoreErrors" });
  await owner.goBack();
  await expect(panel).toBeHidden();

  // Undo with the signal gone: said, and there to be tried again.
  await owner.context().setOffline(true);
  await owner.getByRole("button", { name: "Undo" }).click();
  await expect(owner.getByText(/Couldn't reach MaxOff/).first()).toBeVisible();
  await owner.context().setOffline(false);
  await owner.getByRole("button", { name: "Undo" }).click();
  await expect(row.getByRole("button", { name: "Clear Late" })).toBeVisible();
  await expect.poll(async () => (await lateOf(email)).late_cleared_at).toBeNull();

  // Cleared elsewhere meanwhile: refused, and the line is read again.
  await rpcAs("owner@maxoff.local", "owner-local-password", "attendance_clear_late", {
    day_id: dayId,
  });
  await row.getByRole("button", { name: "Clear Late" }).click();
  await expect(owner.getByText("This Late is already cleared.")).toBeVisible();
  await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();

  // Cleared from the panel, which closes by itself: the next Back leaves the page.
  await rpcAs("owner@maxoff.local", "owner-local-password", "attendance_clear_late", {
    day_id: dayId,
    undo: true,
  });
  await owner.reload();
  await pageLive(owner);
  await row.locator('[data-slot="approval-row-open"]').click();
  await panel.getByRole("button", { name: "Clear Late" }).click();
  await expect(panel).toBeHidden();
  await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(owner).toHaveURL(/\/approvals/);
  await owner.goBack();
  await expect(owner).toHaveURL(/\/today$/);
  await owner.context().close();
});

// Point 22.
test("Correct… asked for while its code is still coming: Back takes the question back too", async ({
  browser,
}, info) => {
  const { id } = await lateWithNote(person("staff", info));
  // A service worker that takes over half way would fetch the held file past the hold.
  const owner = await ownerPage(browser, info, { serviceWorkers: "block" });
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  let holding = 0;
  await owner.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes("correct-comp-hint")) {
      holding++;
      await held;
    }
    await route.fulfill({ response });
  });
  await owner.goto("/approvals?all=attendance");
  await pageLive(owner);
  await owner
    .locator(`[data-slot="approval-row"][data-member="${id}"] [data-slot="approval-row-open"]`)
    .click();
  const panel = owner.locator('[data-slot="review-sheet"]');
  const dialog = owner.getByRole("dialog", { name: /^Correct .+ day$/ });
  await panel.getByRole("button", { name: "Correct…" }).click();
  await expect.poll(() => holding).toBeGreaterThan(0);
  await owner.goBack();
  await expect(panel).toBeHidden();
  const came = owner.waitForResponse((response) => response.url().includes("/chunks/"));
  arrive();
  await came;
  await pageLive(owner);
  await expect(dialog).toHaveCount(0);
  // It is there for the next tap.
  await owner
    .locator(`[data-slot="approval-row"][data-member="${id}"] [data-slot="approval-row-open"]`)
    .click();
  await panel.getByRole("button", { name: "Correct…" }).click();
  await expect(dialog).toBeVisible();
  await owner.context().close();
});

// Point 7.
test("Today: a Late cleared while Approve all waits is not counted among the approved", async ({
  browser,
}, info) => {
  const email = person("staff", info);
  const onTime = [person("half", info), person("admin", info)];
  for (const one of onTime) await resetAttendanceAndLeaveOf(one);
  const { id } = await lateWithNote(email);
  await hoursAround(5, 120);
  for (const one of onTime) await rpcAs(one, PASSWORD, "attendance_start_day", {});
  const owner = await ownerPage(browser, info);
  await owner.goto("/today");
  await pageLive(owner);
  const fold = owner.locator('[data-slot="routine-days-row"]');
  // Its buttons answer from here: a tap before its code has come reaches nothing (kept from v7.1 on).
  await expect(fold).toHaveAttribute("data-ready", "");
  await expect(fold.locator('[data-slot="routine-days-label"]')).toHaveText(
    /^\d+ days, all on time$/,
  );
  const count = parseInt(await fold.locator('[data-slot="routine-days-label"]').innerText(), 10);
  await fold.getByRole("button", { name: "Approve all…" }).click();
  await owner.getByRole("button", { name: `Approve ${count} days` }).click();
  await expect(fold).toHaveAttribute("data-state", "approved");
  const reread = owner.waitForResponse((response) => response.url().includes("_rsc="));
  await owner
    .locator(`[data-slot="approval-row"][data-member="${id}"]`)
    .getByRole("button", { name: "Clear Late" })
    .click();
  await reread;
  await expect(owner.locator(`[data-slot="approval-row"][data-member="${id}"]`)).toHaveCount(0);
  await expect(fold.locator('[data-slot="routine-days-label"]')).toHaveText(
    `Approved ${count} days`,
  );
  // Sent: theirs are gone, and the one that was cleared still waits, on its own line.
  await expect(
    owner
      .locator(`[data-slot="approval-row"][data-member="${id}"]`)
      .getByRole("button", { name: "Approve" }),
  ).toBeVisible({ timeout: 15_000 });
  expect((await lateOf(email)).state).toBe("pending_review");
  await owner.context().close();
});

// Points 6, 8, 11 and 20.
test("the Stay until sheet says what stands on the day that is chosen; a morning off is told too", async ({
  page,
  browser,
}, info) => {
  const email = person("half", info);
  await resetAttendanceAndLeaveOf(email);
  const { end } = await hoursAround(5, 30);
  const until = end + 1;
  const id = await memberIdOf(email);
  const [day, next] = await workingDaysAhead(2);
  const ownerSets = (date: string, minutes: number) =>
    rpcAs("owner@maxoff.local", "owner-local-password", "attendance_stay_plan_set", {
      member_id: id,
      work_date: date,
      until: `${date}T${hhmm(minutes)}:00+05:30`,
    });
  await ownerSets(day!, until);
  const owner = await ownerPage(browser, info);
  await owner.goto(`/people/${id}`);
  await pageLive(owner);
  const sheet = owner.locator('[data-slot="stay-until-sheet"]');
  const open = async () => {
    await owner.locator('[data-slot="person-menu"]').click();
    await owner.getByRole("menuitem", { name: "Stay until…" }).click();
    await expect(sheet).toBeVisible();
  };
  await open();
  await sheet.getByLabel("Day").fill(day!);
  await expect(sheet).toContainText(`Their day ends at ${wall(until)}.`);
  await expect(sheet.getByLabel("Stay until")).toHaveValue(hhmm(until));
  await expect(sheet.getByRole("button", { name: `Back to ${wall(end)}` })).toBeVisible();
  await sheet.getByLabel("Day").fill(next!);
  await expect(sheet).toContainText(`Their day ends at ${wall(end)}.`);
  await expect(sheet.getByRole("button", { name: `Keep ${wall(end)}` })).toBeVisible();

  // The longest day of next year is whole beside the time, and nothing is wider than the phone.
  await sheet.getByLabel("Day").fill(`${Number(todayIST().slice(0, 4)) + 1}-01-20`);
  const cut = await sheet
    .locator('[data-slot="date-time-label"]')
    .evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth).length);
  expect(cut, "a day or a time that is cut").toBe(0);
  await expectFits(owner, sheet, info);

  // Emptied (Clear in the date picker), then Set: said under the field, and the page stays (24 Dec 2026).
  const set = sheet.locator('[data-slot="stay-until-set"]');
  await sheet.getByLabel("Day").fill("");
  await set.click();
  await expect(sheet.getByText("Choose a day.")).toBeVisible();
  await sheet.getByLabel("Day").fill(next!);
  await sheet.getByLabel("Stay until").fill("");
  await set.click();
  await expect(sheet.getByText("Choose a time, like 8 pm.")).toBeVisible();
  await expect(owner.locator('[data-slot="person-menu"]')).toBeAttached();
  await sheet.getByLabel("Stay until").fill(hhmm(until));

  // Taken back from the chosen day, not from the line.
  await sheet.getByLabel("Day").fill(day!);
  await sheet.getByRole("button", { name: `Back to ${wall(end)}` }).click();
  await expect(sheet).toBeHidden();
  await expect(owner.locator('[data-slot="person-stay"]')).toHaveCount(0);

  // A morning off: their strip says it before they start.
  await serviceInsert("leave_requests", {
    member_id: id,
    type: "half_day",
    half: "morning",
    start_date: todayIST(),
    end_date: todayIST(),
    state: "approved",
    source: "owner",
    decided_by: await memberIdOf("owner@maxoff.local"),
    decided_at: systemClock().toISOString(),
  });
  await ownerSets(todayIST(), until);
  await signIn(page, email, PASSWORD, { day: "stop" });
  if (await startPrompt(page).isVisible()) {
    await startPrompt(page).getByRole("button", { name: "Just looking" }).click();
  }
  await expect(strip(page)).toContainText("Half day");
  await expect(strip(page).locator('[data-slot="attendance-stay-ahead"]')).toHaveText(
    `Stay until ${wall(until)} today`,
  );

  // Started: the page has no line for it, and the sheet still knows.
  await rpcAs(email, PASSWORD, "attendance_start_day", {});
  await owner.reload();
  await pageLive(owner);
  await expect(owner.locator('[data-slot="person-stay"]')).toHaveCount(0);
  await open();
  await sheet.getByLabel("Day").fill(todayIST());
  await expect(sheet).toContainText(`Their day ends at ${wall(until)}.`);
  await sheet.getByRole("button", { name: `Back to ${wall(end)}` }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await dayOf(email))?.stay_until ?? null).toBeNull();
  await owner.context().close();
});

test.describe("installed (ARCHITECTURE §14.2): the new sheets close one per back", () => {
  test("the late sheet, the ask sheet and Stay until", async ({ page, browser }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const email = person("staff", info);
    await resetAttendanceAndLeaveOf(email);
    await hoursAround(40, 120);
    await runInstalled(page);
    await signIn(page, email, PASSWORD, { day: "stop" });
    await startPrompt(page).getByRole("button", { name: "Just looking" }).click();
    await expect(startPrompt(page)).toBeHidden();
    await strip(page)
      .getByRole("button", { name: /^Start day/ })
      .click();
    const late = page.locator('[data-slot="late-sheet"]');
    await expect(late).toBeVisible();
    await expectBackStack(page, [{ closes: late, url: /\/my-day$/ }]);
    expect((await dayOf(email))?.started_at ?? null).toBeNull();

    // Started: the ask sheet, back closes it and sends nothing.
    await hoursAround(5, 120);
    await rpcAs(email, PASSWORD, "attendance_start_day", {});
    await page.reload();
    await hydrated(page);
    await strip(page).getByRole("button", { name: "Ask to leave early" }).click();
    const ask = page.locator('[data-slot="ask-leave-early-sheet"]');
    await expect(ask).toBeVisible();
    await expectBackStack(page, [{ closes: ask, url: /\/my-day$/ }]);
    expect(await requestOf(email)).toBeUndefined();

    const owner = await ownerPage(browser, info);
    await runInstalled(owner);
    await owner.goto("/today");
    await owner.goto("/today/people");
    await hydrated(owner);
    await owner
      .getByRole("button", { name: /^Stay until for / })
      .first()
      .click();
    const stay = owner.locator('[data-slot="stay-until-sheet"]');
    await expect(stay).toBeVisible();
    await expectBackStack(owner, [{ closes: stay, url: /\/today\/people$/ }, { url: /\/today$/ }]);

    // v7.2: the same sheet from a person's page, one layer over it.
    const id = await memberIdOf(email);
    await owner.goto("/people");
    await owner.goto(`/people/${id}`);
    await pageLive(owner);
    await owner.locator('[data-slot="person-menu"]').click();
    await owner.getByRole("menuitem", { name: "Stay until…" }).click();
    await expect(stay).toBeVisible();
    await expectBackStack(owner, [
      { closes: stay, url: new RegExp(`/people/${id}$`) },
      { url: /\/people$/ },
    ]);
    await owner.context().close();
  });
});
