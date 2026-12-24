import { expect, type Page, test } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import { expectSettled, hydrated } from "../helpers";
import { asMember } from "./as-member";
import { justLooking } from "./role";

/**
 * What the Owner's walk of the calm People pages needs on staging, all of it named "WALK people". Run it as
 * `staff` first (two days of leave asked for), then as `owner` (a shoot tomorrow for that same person). Each
 * run makes only what is missing, through the member's own session, so the app's own rules decide. Asking for
 * leave tells staging's Owner, as it does live.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const MARK = "WALK people";
const like = encodeURIComponent(`${MARK}*`);

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

test("the test Crew member's two days of leave wait for the Owner", async ({ page }) => {
  test.skip(ROLE !== "staff", "asked for as the Crew member");
  await open(page, "/leave");
  await justLooking(page);
  const api = await asMember(page);
  const waiting = async () =>
    (await api<{ id: string }[]>(`leave_requests?reason=like.${like}&state=eq.submitted&select=id`))
      .length;
  // Far enough ahead to disturb nothing, another walk's leave for this same person included (theirs stand
  // within ten weeks); a day that is refused gives way to the next.
  let refused = "";
  for (let day = 70; day < 110 && (await waiting()) < 2; day += 1) {
    const date = addISTDays(todayIST(), day);
    await api("rpc/leave_submit", {
      type: "leave",
      start_date: date,
      end_date: date,
      reason: `${MARK} · for the Owner's walk`,
    }).catch((error: Error) => (refused = error.message));
  }
  expect(await waiting(), `two requests wait. ${refused}`).toBeGreaterThanOrEqual(2);
});

test("the same person has a shoot tomorrow, booked by the Owner", async ({ page }) => {
  test.skip(ROLE !== "owner", "made as the Owner");
  await open(page, "/today");
  const api = await asMember(page);
  const [asked] = await api<{ member_id: string }[]>(
    `leave_requests?reason=like.${like}&select=member_id&order=created_at.desc&limit=1`,
  );
  expect(asked, "run this as staff first").toBeDefined();
  const day = addISTDays(todayIST(), 1);
  const found = await api<{ id: string }[]>(
    `tasks?title=like.${like}&event_date=eq.${day}&state=in.(todo,in_progress)&select=id`,
  );
  if (found.length > 0) return;
  const [type] = await api<{ id: string }[]>(
    "task_types?kind=eq.event&archived_at=is.null&select=id&order=position&limit=1",
  );
  await api("rpc/task_create", {
    title: `${MARK} · shoot at the pier`,
    description: null,
    task_type_id: type!.id,
    client_id: null,
    priority: "medium",
    due_at: istInstant(day, "18:00"),
    assignee_ids: [asked!.member_id],
    primary_owner_id: asked!.member_id,
    approving_admin_id: null,
    stages: [],
    event_date: day,
    event_start_at: istInstant(day, "14:00"),
    event_end_at: istInstant(day, "16:00"),
    location: "North Pier",
  });
});
