import { randomBytes } from "node:crypto";

import { type Browser, type Page } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { addISTDays, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";
import { justLooking } from "./role";

/**
 * The practice person of v5.1.0's walk ("Use by"): a Crew member of the walk's own on staging, made once and used again.
 * Nobody else's record is touched. What the walk grants and asks for is taken back by `settle`, and the person is
 * switched off by `v510-clear`; nothing is deleted.
 */
export const PERSON = { email: "walk-meera@maxoff.invalid", name: "Walk Meera" };
const WHY = "The walk is over";
type Row = { id: string };

const clients = () =>
  stagingClients({
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey:
      process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });

export const personId = async (owner: Api): Promise<string | undefined> =>
  (await owner<Row[]>(`members?email=eq.${encodeURIComponent(PERSON.email)}&select=id&limit=1`))[0]
    ?.id;

/** The person, active, with this password. */
async function person(owner: Api, password: string): Promise<string> {
  const { service, anon } = clients();
  const [known] = await owner<(Row & { status: string })[]>(
    `members?email=eq.${encodeURIComponent(PERSON.email)}&select=id,status&limit=1`,
  );
  if (known) {
    const { error } = await service.auth.admin.updateUserById(known.id, { password });
    if (error) throw new Error(`the walk's person has no sign-in: ${error.message}`);
    if (known.status === "deactivated")
      await owner("rpc/member_reactivate", { member_id: known.id });
    return known.id;
  }
  // Confirmed here, so no email is sent.
  const { data, error } = await service.auth.admin.createUser({
    email: PERSON.email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`the walk's person was not made: ${error.message}`);
  await owner("rpc/member_invite", {
    user_id: data.user.id,
    email: PERSON.email,
    full_name: PERSON.name,
    role: "staff",
  });
  await anon.auth.signInWithPassword({ email: PERSON.email, password });
  const accepted = await anon.rpc("member_accept_invite");
  if (accepted.error) throw new Error(`the walk's person did not join: ${accepted.error.message}`);
  await anon.auth.signOut();
  // Their sign-in lands on My Day, not on a new joiner's welcome; and extra work is noted for days after joining only.
  await service.from("member_onboarding").delete().eq("member_id", data.user.id);
  const { error: joined } = await service
    .from("members")
    .update({ joined_at: "2026-11-01T06:00:00Z" })
    .eq("id", data.user.id);
  if (joined) throw new Error(`the walk's person has no earlier days: ${joined.message}`);
  return data.user.id;
}

/** As the Owner: whatever a walk left with the person is taken back, by the app's own rules. */
export async function settle(owner: Api, id: string): Promise<void> {
  const of = `member_id=eq.${id}`;
  const today = todayIST();
  for (const { id: request } of await owner<Row[]>(
    `leave_requests?${of}&state=eq.submitted&select=id`,
  ))
    await owner("rpc/leave_decide", { request_id: request, decision: "reject", reason: WHY });
  for (const { id: request } of await owner<Row[]>(
    `leave_requests?${of}&state=eq.approved&start_date=gte.${today}&select=id`,
  ))
    await owner("rpc/leave_owner_cancel", { request_id: request, reason: WHY });
  for (const { id: note } of await owner<Row[]>(
    `extra_work_notes?${of}&state=eq.submitted&select=id`,
  ))
    await owner("rpc/extra_work_note_decide", { note_id: note, decision: "no_comp_leave" });
  for (const { id: credit } of await owner<Row[]>(
    `comp_leave_credits?${of}&revoked_at=is.null&used_days=eq.0&reserved_days=eq.0&expires_on=gte.${today}&select=id`,
  ))
    await owner("rpc/comp_leave_revoke", { credit_id: credit, reason: WHY });
}

/** Through the sign-in form. From CI to the preview it can take longer than a step's five seconds: said, never hidden. */
async function signedIn(page: Page, password: string): Promise<void> {
  await page.goto("/login");
  await hydrated(page);
  await page.getByLabel("Email").fill(PERSON.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const from = performance.now();
  await page.getByRole("button", { name: "Sign in" }).click();
  try {
    await page.waitForURL(/\/my-day$/, { timeout: 30_000 });
  } catch {
    const said = await page.getByRole("alert").allInnerTexts();
    throw new Error(`no sign-in after 30 s; the form says: ${said.join(" | ") || "nothing"}`);
  }
  process.stdout.write(
    `walk [sign-in] ${((performance.now() - from) / 1000).toFixed(1)} s to My Day\n`,
  );
}

/** The person with nothing of an earlier walk, and a browser of their own, signed in the app's own way. */
export async function practice(ownerPage: Page, browser: Browser) {
  const owner = await asMember(ownerPage);
  const password = randomBytes(18).toString("base64url");
  const id = await person(owner, password);
  await settle(owner, id);
  const size = ownerPage.viewportSize();
  const context = await browser.newContext({
    baseURL: new URL(ownerPage.url()).origin,
    timezoneId: "Asia/Kolkata",
    // Not the walk's own sign-in, which a new context would take over.
    storageState: { cookies: [], origins: [] },
    viewport: size,
    hasTouch: (size?.width ?? 1280) < 768,
    isMobile: (size?.width ?? 1280) < 768,
  });
  const page = await context.newPage();
  await signedIn(page, password);
  await hydrated(page);
  await justLooking(page);
  return { owner, id, page, api: await asMember(page), close: () => context.close() };
}

/** An evening of overtime on the latest day without a note: one note a day, and an earlier walk's stay. */
export async function noteEvening(crew: Api, note: string): Promise<boolean> {
  for (let back = 0; back <= 7; back += 1) {
    try {
      await crew("rpc/extra_work_note_submit", {
        kind: "overtime",
        work_date: addISTDays(todayIST(), -back),
        note,
      });
      return true;
    } catch {
      // That day has one: the day before it.
    }
  }
  return false;
}
