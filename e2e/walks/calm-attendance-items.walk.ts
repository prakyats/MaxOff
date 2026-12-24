import { expect, type Page, test } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import { expectSettled, hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  ADMIN_CLAIM,
  ADMIN_LEAVE,
  APPROVED_LEAVE,
  claimOf,
  creditOf,
  EVENING,
  eveningOf,
  leaveOf,
  PAID_CLAIM,
  REJECTED_CLAIM,
  TO_BE_PAID,
  WAITING_CLAIM,
  WAITING_LEAVE,
  type WalkRow,
  WHY_REJECTED,
  WITHDRAWN_CLAIM,
  WITHDRAWN_LEAVE,
} from "./calm-attendance-items";
import { HOME, justLooking } from "./role";

/**
 * What the walk of the calm Attendance, Claims and Alerts needs on staging
 * (docs/handoff/calm-attendance-owner-walk-script.md): run it as `staff` (three leave requests, an evening
 * of overtime, five claims, one with a receipt photo by the app's own form), as `admin` (a leave request
 * and a claim of their own), then as `owner` (who answers them; one of each keeps waiting). Everything goes
 * through the member's own session, so the app's own rules decide, and each run makes only what is
 * missing: after `calm-attendance-clear.walk.ts` has taken it back, a new round makes it again.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const today = todayIST();

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

async function signedIn(page: Page, path = HOME): Promise<Api> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
  return asMember(page);
}

/** The first of `days` that MaxOff takes: a day off, or one with leave already, gives way to the next. */
async function onADay(days: readonly string[], ask: (day: string) => Promise<unknown>) {
  let refused = "";
  for (const day of days) {
    try {
      return await ask(day);
    } catch (error) {
      refused = String(error);
    }
  }
  throw new Error(`no day was taken. ${refused}`);
}

/** Far enough ahead to disturb nothing. */
const ahead = (from: number) => Array.from({ length: 25 }, (_, n) => addISTDays(today, from + n));

async function leave(api: Api, reason: string, from: number): Promise<WalkRow> {
  const [there] = await api<WalkRow[]>(leaveOf(reason, "&state=in.(submitted,approved)"));
  if (there) return there;
  await onADay(ahead(from), (day) =>
    api("rpc/leave_submit", { type: "leave", start_date: day, end_date: day, reason }),
  );
  return (await api<WalkRow[]>(leaveOf(reason)))[0]!;
}

/** One claim that says `note` and still stands where the walk needs it (`states`), or a new one. */
async function claim(
  api: Api,
  note: string,
  amount: number,
  states = "submitted",
): Promise<WalkRow> {
  const [there] = await api<WalkRow[]>(claimOf(note, `&state=in.(${states})`));
  if (there) return there;
  const [category] = await api<{ id: string }[]>(
    "list_items?list_key=eq.expense_category&archived_at=is.null&select=id&order=position&limit=1",
  );
  await api("rpc/expense_claim_submit", {
    expense_date: today,
    amount,
    category_id: category!.id,
    note,
  });
  return (await api<WalkRow[]>(claimOf(note)))[0]!;
}

/** The evening waits for the Owner, or its comp leave is still theirs. */
async function eveningStands(api: Api): Promise<boolean> {
  const [note] = await api<WalkRow[]>(eveningOf());
  if (!note || note.state === "submitted") return Boolean(note);
  const credits = await api<{ revoked_at: string | null }[]>(creditOf(note.id));
  return credits.some((credit) => credit.revoked_at === null);
}

test("the Crew member's leave, evening and claims", async ({ page }) => {
  test.skip(ROLE !== "staff", "asked for as the Crew member");
  const api = await signedIn(page, "/leave/expenses");

  await leave(api, WAITING_LEAVE, 30);
  await leave(api, APPROVED_LEAVE, 60);
  if ((await api<WalkRow[]>(leaveOf(WITHDRAWN_LEAVE))).length === 0) {
    const { id } = await leave(api, WITHDRAWN_LEAVE, 90);
    await api("rpc/leave_withdraw", { request_id: id });
  }

  if (!(await eveningStands(api))) {
    // The latest working day of the last seven without a note.
    await onADay(
      [1, 2, 3, 4, 5, 6, 7].map((back) => addISTDays(today, -back)),
      (day) =>
        api("rpc/extra_work_note_submit", {
          kind: "overtime",
          work_date: day,
          note: EVENING,
          duration_minutes: 90,
        }),
    );
  }

  await claim(api, WAITING_CLAIM, 180);
  await claim(api, REJECTED_CLAIM, 240, "submitted,rejected");
  await claim(api, PAID_CLAIM, 310, "submitted,approved,paid");
  const twice = await claim(api, WITHDRAWN_CLAIM, 180, "submitted,withdrawn");
  if (twice.state === "submitted") {
    await api("rpc/expense_claim_withdraw", { claim_id: twice.id });
  }
  // The one with a receipt, by the app's own form: the photo goes through storage.
  const next = claimOf(TO_BE_PAID, "&state=in.(submitted,approved)");
  if ((await api<WalkRow[]>(next)).length === 0) {
    const receipt = await page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 400 } });
    await page.getByRole("button", { name: "Add expense" }).click();
    const form = page.locator('[data-slot="expense-claim-dialog"]');
    await form.getByLabel("Amount (₹)").fill("450");
    await form.getByLabel("Category").click();
    await page.getByRole("option").first().click();
    await form.getByLabel("What was it for?").fill(TO_BE_PAID);
    await form
      .locator('[data-slot="receipt-input"]')
      .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: receipt });
    await expect(form.getByRole("img", { name: "The receipt you chose" })).toBeVisible();
    await form.getByRole("button", { name: "Add claim" }).click();
    await expect(form).toBeHidden({ timeout: 30_000 });
  }
  expect(await api<WalkRow[]>(next)).toHaveLength(1);
});

test("the Admin's own leave and claim", async ({ page }) => {
  test.skip(ROLE !== "admin", "asked for as the Admin");
  const api = await signedIn(page);
  await leave(api, ADMIN_LEAVE, 32);
  await claim(api, ADMIN_CLAIM, 220);
});

test("the Owner's answers: one of each keeps waiting", async ({ page }) => {
  test.skip(ROLE !== "owner", "answered as the Owner");
  const api = await signedIn(page);
  for (const { id } of await api<WalkRow[]>(leaveOf(APPROVED_LEAVE, "&state=eq.submitted"))) {
    await api("rpc/leave_decide", { request_id: id, decision: "approve" });
  }
  for (const { id, state } of await api<WalkRow[]>(eveningOf())) {
    if (state !== "submitted") continue;
    await api("rpc/extra_work_note_decide", { note_id: id, decision: "grant", days: 1 });
  }
  const decide = async (note: string, decision: "approve" | "reject", reason?: string) => {
    for (const { id } of await api<WalkRow[]>(claimOf(note, "&state=eq.submitted"))) {
      await api("rpc/expense_claim_decide", { claim_id: id, decision, reason: reason ?? null });
    }
  };
  await decide(TO_BE_PAID, "approve");
  await decide(REJECTED_CLAIM, "reject", WHY_REJECTED);
  await decide(PAID_CLAIM, "approve");
  for (const { id } of await api<WalkRow[]>(claimOf(PAID_CLAIM, "&state=eq.approved"))) {
    await api("rpc/expense_claim_mark_paid", { claim_id: id });
  }
  const newest = async (path: string) => (await api<WalkRow[]>(path))[0]?.state;
  expect(await newest(claimOf(TO_BE_PAID)), "run it as staff first").toBe("approved");
  expect(await newest(claimOf(WAITING_CLAIM))).toBe("submitted");
  expect(await newest(leaveOf(WAITING_LEAVE))).toBe("submitted");
});
