import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";

import {
  type Browser,
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";

import { HOLD_PROXY_URL } from "./hold-proxy-config";
import { addISTDays, todayIST } from "../src/core/time";

/** The local sign-ins created by `supabase/seed.sql` (README → "Local sign-ins"). */
export const USERS = {
  owner: { email: "owner@maxoff.local", password: "owner-local-password", home: "/today" },
  admin: { email: "admin@maxoff.local", password: "admin-local-password", home: "/today" },
  staff: { email: "staff@maxoff.local", password: "staff-local-password", home: "/my-day" },
  deactivated: { email: "gone@maxoff.local", password: "gone-local-password", home: null },
  /** Only the recovery flow uses this one: it changes the password and puts it back by id. */
  reset: {
    email: "reset@maxoff.local",
    password: "reset-local-password",
    home: "/my-day",
    id: "10000000-0000-4000-8000-000000000005",
  },
  /** Only the team flow uses this one, since that test deactivates them (1.3). */
  leaver: { email: "leaver@maxoff.local", password: "leaver-local-password", home: "/my-day" },
} as const;

export type SessionRole = "owner" | "admin" | "staff";

export function storageStateFor(role: SessionRole): string {
  return `e2e/.auth/${role}.json`;
}

/**
 * Fills the real sign-in form. Resolves once the browser has left /login and, for an Admin or
 * Staff member whose day has not started, once the Start-day prompt (3b.1) has been answered
 * with **Start day**, so a flow spec lands on a started day as it landed past the gate before.
 * `e2e/working-day.spec.ts` passes `{ day: "stop" }` to meet the prompt itself.
 */
export async function signIn(
  page: Page,
  email: string,
  password: string,
  { day = "start" }: { day?: "start" | "stop" } = {},
): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // The form shows any refusal. No allowance for a cold server: every route is warmed by the
  // `setup` project before a flow spec runs (`warm.setup.ts`, 2.6).
  await expect(page).not.toHaveURL(/\/login/);
  if (day === "start") await answerStartPrompt(page);
}

/**
 * The screen's title bar, **the visible one**. A route's `loading.tsx` draws the same header
 * so nothing moves when the data lands (ARCHITECTURE §14.1), and React streams the resolved
 * page into the DOM *hidden* (`<div hidden id="S:…">`) before its `$RC` script swaps it in, so
 * for a few milliseconds both headers exist. A strict locator on the slot then throws at once
 * (strictness is not retried) — seen in the 2.6 proof on /people at 375px. Always go through
 * here, never `locator('[data-slot="page-header"]')` alone.
 */
export function pageHeader(page: Page): Locator {
  return page.locator('[data-slot="page-header"]:visible');
}

/** The Start-day prompt (3b.1): a bottom sheet on a phone, a dialog on desktop. */
export function startPrompt(page: Page): Locator {
  return page.locator('[data-slot="start-day-prompt"]');
}

/**
 * Starts the day from the prompt when the layout mounted it; otherwise nothing. Waits for what
 * is rendered, not for the URL: after a sign-in the browser passes through `/set-password`, `/`
 * and the home route before the layout renders, so any URL check can run too early. The screen's
 * title bar ends the wait; the layout's hidden marker says whether the prompt is there at all,
 * and the prompt itself opens once hydrated. After Start day the tree re-renders without it.
 */
export async function answerStartPrompt(page: Page): Promise<void> {
  await expect(pageHeader(page)).toBeVisible();
  const mounted = page.locator('[data-slot="start-day-prompt-mount"]');
  if ((await mounted.count()) === 0) return;
  const prompt = startPrompt(page);
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "Start day" }).click();
  await expect(prompt).toBeHidden();
  await expect(mounted).toHaveCount(0);
}

/**
 * Calls a database function as that person, the way the app's server does (GoTrue password
 * grant, then PostgREST). For arranging state a spec is not about, e.g. an approved leave.
 */
export async function rpcAs<T = unknown>(
  email: string,
  password: string,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { ok, text } = await rpcCall(email, password, fn, args);
  expect(ok, `${fn} as ${email}: ${text}`).toBe(true);
  // A function that returns void answers with an empty body (204).
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * The same call where the database must refuse (4B review S10): resolves with the error's body,
 * whose `message` is the code (`FORBIDDEN`, `VALIDATION`, …) and `details` the sentence.
 */
export async function rpcRefusedAs(
  email: string,
  password: string,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ message: string; details: string | null }> {
  const { ok, text } = await rpcCall(email, password, fn, args);
  expect(ok, `${fn} as ${email} is refused: ${text}`).toBe(false);
  return JSON.parse(text) as { message: string; details: string | null };
}

async function rpcCall(
  email: string,
  password: string,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; text: string }> {
  const { url, apikey } = supabaseAuth();
  const accessToken = await accessTokenFor(email, password);
  const rest = url.replace(/\/auth\/v1$/, "/rest/v1");
  const response = await fetch(`${rest}/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  return { ok: response.ok, text: await response.text() };
}

/** A real session's access token for a seeded person, from GoTrue's password grant. */
async function accessTokenFor(email: string, password: string): Promise<string> {
  const { url, apikey } = supabaseAuth();
  const token = await fetch(`${url}/token?grant_type=password`, {
    method: "POST",
    headers: { apikey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(token.ok, `sign-in for ${email}`).toBe(true);
  const { access_token: accessToken } = (await token.json()) as { access_token: string };
  return accessToken;
}

/**
 * A plain edit through PostgREST as that person, so RLS and the guards apply as in the app:
 * "someone else changed it" without a second browser.
 */
export async function patchAs(
  email: string,
  password: string,
  path: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { url, apikey } = supabaseAuth();
  const accessToken = await accessTokenFor(email, password);
  const rest = url.replace(/\/auth\/v1$/, "/rest/v1");
  const response = await fetch(`${rest}/${path}`, {
    method: "PATCH",
    headers: {
      apikey,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(patch),
  });
  const body: unknown = await response.json();
  expect(response.ok, `PATCH ${path} as ${email}: ${JSON.stringify(body)}`).toBe(true);
  expect(body, `PATCH ${path} as ${email} changed a row`).not.toEqual([]);
}

/**
 * A plain insert through PostgREST as that person (RLS and the guards apply as in the app), for a
 * fixture only the person may write: a task template is written by its author (4C mechanics (6)).
 * Resolves with the row.
 */
export async function insertAs<T>(
  email: string,
  password: string,
  table: string,
  row: Record<string, unknown>,
): Promise<T> {
  const { url, apikey } = supabaseAuth();
  const accessToken = await accessTokenFor(email, password);
  const rest = url.replace(/\/auth\/v1$/, "/rest/v1");
  const response = await fetch(`${rest}/${table}`, {
    method: "POST",
    headers: {
      apikey,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(row),
  });
  const body: unknown = await response.json();
  expect(response.ok, `POST ${table} as ${email}: ${JSON.stringify(body)}`).toBe(true);
  return (body as T[])[0] as T;
}

/**
 * PostgREST as the service role, **for the local test database only**: it bypasses RLS and the
 * transition functions, so it refuses any URL that is not this machine's stack. For clearing a
 * spec's own fixture person and for reading ids a spec needs, never for the flow under test.
 */
export async function serviceRest(path: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SECRET_KEY ?? "";
  expect(new URL(url).hostname, "service-role cleanup runs on the local stack only").toMatch(
    /^(127\.0\.0\.1|localhost)$/,
  );
  expect(key, "SUPABASE_SECRET_KEY is set (playwright.config loads .env.local)").toBeTruthy();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      // A legacy service_role JWT also needs the bearer header; an sb_secret key does not.
      ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
      "content-type": "application/json",
      ...init.headers,
    },
  });
  expect(response.ok, `${init.method ?? "GET"} ${path}: ${response.status}`).toBe(true);
  return response;
}

/**
 * GoTrue's admin API as the service role, local stack only (same guard as `serviceRest`): for a
 * spec that needs a recovery link without Mailpit, or to put a fixture's password back.
 */
async function serviceAuth(path: string, init: RequestInit): Promise<unknown> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SECRET_KEY ?? "";
  expect(new URL(url).hostname, "service-role auth calls run on the local stack only").toMatch(
    /^(127\.0\.0\.1|localhost)$/,
  );
  const response = await fetch(`${url}/auth/v1/admin/${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body: unknown = await response.json();
  expect(response.ok, `${init.method ?? "GET"} admin/${path}: ${JSON.stringify(body)}`).toBe(true);
  return body;
}

/** A fresh one-time recovery link for `email`, as `/auth/confirm` expects it (path + query). */
export async function recoveryLinkFor(email: string): Promise<string> {
  const body = (await serviceAuth("generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "recovery", email }),
  })) as { hashed_token?: string; properties?: { hashed_token?: string } };
  const token = body.hashed_token ?? body.properties?.hashed_token;
  expect(token, "generate_link returned a hashed token").toBeTruthy();
  return `/auth/confirm?token_hash=${token as string}&type=recovery`;
}

/**
 * A fresh invite for a fixture person (5.5), as the invite action makes it: the sign-in and its
 * one-time token (`generate_link`, type invite), then `member_invite()` as the Owner. Anyone
 * earlier under the address is removed first, so a spec re-runs on a used database. Returns the
 * person's id and the `/auth/confirm` link (path + query) to open with `followAuthLink()`.
 */
export async function inviteFixturePerson(
  email: string,
  fullName: string,
  role: "admin" | "staff" = "staff",
): Promise<{ id: string; link: string }> {
  await removeFixturePerson(email);
  const body = (await serviceAuth("generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "invite", email }),
  })) as {
    id?: string;
    user?: { id?: string };
    hashed_token?: string;
    properties?: { hashed_token?: string };
  };
  const id = body.id ?? body.user?.id;
  const token = body.hashed_token ?? body.properties?.hashed_token;
  expect(id, "generate_link returned the new sign-in").toBeTruthy();
  expect(token, "generate_link returned a hashed token").toBeTruthy();
  await rpcAs(USERS.owner.email, USERS.owner.password, "member_invite", {
    user_id: id,
    email,
    full_name: fullName,
    role,
  });
  return { id: id as string, link: `/auth/confirm?token_hash=${token as string}&type=invite` };
}

/**
 * Accepts a fixture person's invite without the link (5.5), for a spec about what comes after
 * the first login: their password is set and the sign-in confirmed by the service role, then
 * `member_accept_invite()` runs as them, exactly the call `setPassword()` makes.
 */
export async function acceptFixtureInvite(
  id: string,
  email: string,
  password: string,
): Promise<void> {
  await serviceAuth(`users/${id}`, {
    method: "PUT",
    body: JSON.stringify({ password, email_confirm: true }),
  });
  await rpcAs(email, password, "member_accept_invite", {});
}

/** Removes the authenticator apps a spec set up for somebody (two-step sign-in, v7.5). */
export async function removeAuthenticators(userId: string): Promise<void> {
  const factors = (await serviceAuth(`users/${userId}/factors`, { method: "GET" })) as
    { id: string }[] | null;
  for (const { id } of factors ?? []) {
    await serviceAuth(`users/${userId}/factors/${id}`, { method: "DELETE" });
  }
}

/** Puts a fixture person's password back after a spec changed it. */
export async function setPasswordFor(userId: string, password: string): Promise<void> {
  await serviceAuth(`users/${userId}`, { method: "PUT", body: JSON.stringify({ password }) });
}

/**
 * Inserts one row through `serviceRest`, for a state no flow can reach any more (e.g. a request
 * that clashes with leave approved since, 2.4). Returns the row.
 */
export async function serviceInsert<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const response = await serviceRest(table, {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  const body = (await response.json()) as T[];
  expect(response.ok, `insert into ${table}: ${JSON.stringify(body)}`).toBe(true);
  return body[0] as T;
}

/** Updates the rows a PostgREST filter names through `serviceRest` (a fixture's own rows only). */
export async function serviceUpdate(path: string, patch: Record<string, unknown>): Promise<void> {
  const response = await serviceRest(path, { method: "PATCH", body: JSON.stringify(patch) });
  expect(response.ok, `update ${path}: ${await response.text()}`).toBe(true);
}

/** Deletes rows through `serviceRest` (a PostgREST filter, e.g. `extra_work_notes?member_id=eq.…`). */
export async function serviceDelete(path: string): Promise<void> {
  const response = await serviceRest(path, { method: "DELETE" });
  expect(response.ok, `delete ${path}: ${await response.text()}`).toBe(true);
}

/**
 * Opens a month a spec closed again (v3.5 U4): its snapshot versions go, in one statement (a
 * correction points at the version it corrects). Fixtures only: production never deletes a
 * snapshot (there is no reopen, WORKFLOWS §7.1). `month` is the month's first day.
 */
export async function removeMonthSnapshots(month: string): Promise<void> {
  await serviceDelete(`month_snapshots?month=eq.${month}`);
}

/** Reads rows through `serviceRest` (a PostgREST query string, e.g. `leave_requests?id=eq.…`). */
export async function serviceSelect<T>(path: string): Promise<T[]> {
  return (await (await serviceRest(path)).json()) as T[];
}

/**
 * Deletes one fixture person's attendance days, their events, every leave request and, since
 * 3b.2, their extra work notes and comp leave credits, so a spec that owns that person can run
 * again without `pnpm db:reset` (2.3). The audit trigger still logs the deletes; nothing else
 * refers to these rows.
 */
/** Removes a member's expense claims (3b.3), so a spec re-runs on a used database. */
export async function resetExpenseClaims(memberId: string): Promise<void> {
  await serviceRest(`expense_claims?member_id=eq.${memberId}`, { method: "DELETE" });
}

export async function resetAttendanceAndLeave(memberId: string): Promise<void> {
  // 3b.2: comp leave credits point at leave requests (through their uses) and at notes.
  const credits = await serviceSelect<{ id: string }>(
    `comp_leave_credits?member_id=eq.${memberId}&select=id`,
  );
  if (credits.length > 0) {
    const ids = credits.map((credit) => credit.id).join(",");
    await serviceRest(`comp_leave_credit_uses?credit_id=in.(${ids})`, { method: "DELETE" });
  }
  await serviceRest(`comp_leave_credits?member_id=eq.${memberId}`, { method: "DELETE" });
  await serviceRest(`extra_work_notes?member_id=eq.${memberId}`, { method: "DELETE" });
  // v1.9 W4: early-leave requests point at the person's days.
  await serviceRest(`early_leave_requests?member_id=eq.${memberId}`, { method: "DELETE" });
  // v7.2: a Stay until set ahead points at the day it was used on.
  await serviceRest(`attendance_stay_plans?member_id=eq.${memberId}`, { method: "DELETE" });
  const days = await serviceSelect<{ id: string }>(
    `attendance_days?member_id=eq.${memberId}&select=id`,
  );
  if (days.length > 0) {
    const ids = days.map((day) => day.id).join(",");
    await serviceRest(`attendance_events?attendance_day_id=in.(${ids})`, { method: "DELETE" });
  }
  await serviceRest(`attendance_days?member_id=eq.${memberId}`, { method: "DELETE" });
  // One statement: a change's `supersedes_id` points at its original, and Postgres checks
  // the foreign key at the end of the statement.
  await serviceRest(`leave_requests?member_id=eq.${memberId}`, { method: "DELETE" });
}

/**
 * Stops a person's requests at the e2e server's Supabase proxy (`e2e/hold-proxy.ts`) and waits
 * until none of theirs is still in flight: from then on nothing they do writes. Their open page
 * writes in the background (the app-open report, audited with them as the actor), and a write
 * landing in the middle of `removeFixturePerson` failed its member delete (main CI, 2026-10-06).
 */
export async function fencePerson(memberId: string): Promise<void> {
  const response = await fetch(`${HOLD_PROXY_URL}/__fence`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ member: memberId }),
  });
  expect(response.ok, `hold-proxy fence of ${memberId}: ${response.status}`).toBe(true);
}

/**
 * Removes a person a spec creates (an invitee), member row and GoTrue sign-in included, so the
 * spec can invite them again on a database that is not fresh (2.6: five runs after one
 * `db:reset`). Their requests are fenced first (`fencePerson`), so no write of theirs lands
 * between the deletes. Every row that points at the member goes first; the audit rows *about*
 * them (`entity_id`, no foreign key) stay, as history should. A sign-in left behind by an invite
 * that never became a member is removed too. Nothing to remove is fine.
 */
export async function removeFixturePerson(email: string): Promise<void> {
  const members = await serviceSelect<{ id: string }>(
    `members?email=eq.${encodeURIComponent(email.toLowerCase())}&select=id`,
  );
  for (const { id } of members) {
    await fencePerson(id);
    await resetAttendanceAndLeave(id);
    await resetExpenseClaims(id);
    await serviceRest(`session_events?member_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`activity_log?actor_id=eq.${id}`, { method: "DELETE" });
    // v3.5 U4: a closed month points at whoever closed it (`closed_by`); one statement, so a
    // correction's link to the version it corrects never blocks the delete.
    await serviceRest(`month_snapshots?closed_by=eq.${id}`, { method: "DELETE" });
    // 4C: a freelancer invited as an employee keeps their coordinator history (ADR-0013).
    await serviceRest(`member_coordinators?or=(member_id.eq.${id},coordinator_id.eq.${id})`, {
      method: "DELETE",
    });
    await serviceRest(`members?id=eq.${id}`, { method: "DELETE" });
  }
  const listed = (await serviceAuth(
    `users?page=1&per_page=50&filter=${encodeURIComponent(email)}`,
    {
      method: "GET",
    },
  )) as { users?: Array<{ id: string; email?: string }> };
  for (const user of listed.users ?? []) {
    if (user.email?.toLowerCase() !== email.toLowerCase()) continue;
    await serviceAuth(`users/${user.id}`, { method: "DELETE" });
  }
}

/**
 * Removes job titles a spec adds (archived or not), so the seeded list is what it expects on
 * a database that is not fresh (2.6). A member still holding one of them is not expected.
 */
export async function removeJobTitles(names: string[]): Promise<void> {
  const list = names.map((name) => `"${name}"`).join(",");
  await serviceRest(`list_items?list_key=eq.job_title&name=in.(${encodeURIComponent(list)})`, {
    method: "DELETE",
  });
}

/**
 * `resetAttendanceAndLeave()` for a seeded person known by email (the working-day people), so a
 * spec that must meet the Start-day prompt meets it on every run, not only after `db:reset`.
 */
export async function resetAttendanceAndLeaveOf(email: string): Promise<void> {
  const [member] = await serviceSelect<{ id: string }>(
    `members?email=eq.${encodeURIComponent(email.toLowerCase())}&select=id`,
  );
  expect(member, `${email} is seeded`).toBeTruthy();
  await resetAttendanceAndLeave((member as { id: string }).id);
}

/** The local stack's Mailpit (config.toml `[local_smtp]`, port 24324). */
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:24324";

type MailpitSearch = { messages: Array<{ ID: string; Created: string }> };
type MailpitMessage = { HTML: string; Text: string };

/**
 * The first email to `to` that Mailpit received **after** `since`, polling for a few seconds.
 * Take `since` before the request that sends it. Mailpit is shared by every worker and survives
 * `db:reset`, so "the newest message" could be one from an earlier run or another worker whose
 * link was already spent; the lower bound is what makes the answer this test's own (2.6).
 * Nothing clears the mailbox any more: one worker wiping it was itself the hazard for the rest.
 */
export async function latestEmailTo(to: string, since: Date): Promise<MailpitMessage> {
  const query = encodeURIComponent(`to:${to}`);
  // Mailpit stamps `Created` with the Docker VM's clock, which can sit a little behind the
  // host's; two seconds of slack covers that and admits nothing an earlier test could have sent.
  const bound = since.getTime() - 2_000;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}&limit=5`);
    const { messages } = (await search.json()) as MailpitSearch;
    const fresh = messages.find((message) => new Date(message.Created).getTime() >= bound);
    if (fresh) {
      const message = await fetch(`${MAILPIT_URL}/api/v1/message/${fresh.ID}`);
      return (await message.json()) as MailpitMessage;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `No email to ${to} newer than ${since.toISOString()} reached Mailpit at ${MAILPIT_URL}`,
  );
}

/**
 * The `/auth/confirm` link inside an auth email, re-pointed at the server under test. GoTrue
 * builds the link from config.toml `site_url` (port 3000) while Playwright serves the app on
 * its own port, so only the path and query are kept: a link that only opens because a stray
 * dev server happens to listen on 3000 would hide exactly the failure CI sees. A spec opens the
 * link with `followAuthLink()`.
 */
export function confirmLinkFrom(email: MailpitMessage, baseURL: string | undefined): string {
  const href = email.HTML.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1]?.replace(/&amp;/g, "&");
  expect(href, "the email links to /auth/confirm").toBeTruthy();
  return onBaseURL(href as string, baseURL);
}

/**
 * An `/auth/confirm` link re-pointed at the server under test, keeping its path and query.
 * The app builds invite links on `NEXT_PUBLIC_APP_URL` (port 3000 in `.env.local`) and GoTrue
 * builds recovery links on `site_url`; the suite runs on its own port.
 */
export function onBaseURL(href: string, baseURL: string | undefined): string {
  expect(baseURL, "Playwright's baseURL is set").toBeTruthy();
  const link = new URL(href);
  expect(link.pathname).toBe("/auth/confirm");
  expect(link.searchParams.get("token_hash"), "the token hash survives").toBeTruthy();
  return new URL(`${link.pathname}${link.search}`, baseURL).toString();
}

/** The one button on the Continue page (3cB review). */
export const CONTINUE_BUTTON = "Continue to MaxOff";

/**
 * Opens an `/auth/confirm` link the way a person does (3cB review; ROADMAP 5.2's prerequisite):
 * the Continue page, then **Continue to MaxOff**. The page's GET spends nothing, so a chat
 * preview or a mail scanner fetching the link first changes nothing; the POST behind the button
 * verifies the one-time token and lands on /set-password, or on /login with the reason when the
 * link is spent, expired or not an active member's. `e2e/auth-link.spec.ts` proves each of those.
 */
export async function followAuthLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole("button", { name: CONTINUE_BUTTON }).click();
  await expect(page).not.toHaveURL(/\/auth\/confirm/);
}

/**
 * The Supabase refresh token inside a browser context's auth cookie. `@supabase/ssr` stores the
 * session as `base64-<base64url JSON>` in `sb-<ref>-auth-token`, split into `.0`, `.1`, … chunks
 * when long. Reading it lets a test prove that a deactivated person's token is refused by GoTrue.
 */
export function refreshTokenFrom(cookies: ReadonlyArray<{ name: string; value: string }>): string {
  const chunks = cookies
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  expect(chunks.length, "an auth cookie is present").toBeGreaterThan(0);
  const raw = chunks.map((cookie) => cookie.value).join("");
  const encoded = raw.startsWith("base64-") ? raw.slice("base64-".length) : raw;
  const json = raw.startsWith("base64-")
    ? Buffer.from(encoded, "base64url").toString("utf8")
    : decodeURIComponent(encoded);
  const session = JSON.parse(json) as { refresh_token?: string };
  expect(session.refresh_token, "the cookie holds a refresh token").toBeTruthy();
  return session.refresh_token as string;
}

/** The local GoTrue, for calls the app itself never makes. */
export function supabaseAuth(): { url: string; apikey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  expect(url, "NEXT_PUBLIC_SUPABASE_URL is set (playwright.config loads .env.local)").toBeTruthy();
  expect(apikey, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is set").toBeTruthy();
  return { url: `${url as string}/auth/v1`, apikey: apikey as string };
}

/**
 * Makes the page look installed, which is how `tab-history` decides which rule to apply.
 *
 * Chromium cannot actually emulate `display-mode: standalone` in a normal page: both
 * `page.emulateMedia` and CDP `Emulation.setEmulatedMedia` with a `display-mode` feature leave
 * `matchMedia("(display-mode: standalone)").matches` false (checked against this Chromium
 * build). Only a genuinely installed window reports it. So the media query itself is stubbed
 * before the page loads — the platform signal is faked, and what gets tested is our logic on top
 * of it, which is the part that can actually be wrong.
 */
export async function runInstalled(page: Page) {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes("display-mode: standalone")
        ? ({
            matches: true,
            media: query,
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {},
            dispatchEvent: () => false,
          } as unknown as MediaQueryList)
        : real(query);
  });
}

/**
 * The app has hydrated: `MobileChrome` sets `data-chrome` on `<html>` when it mounts, at every
 * width. Before that the pre-hydration script answers back, view and tab taps with the same moves
 * (2.8), but without the slide and without the app's listeners, so a spec that checks client
 * behaviour (a typed transition, a scroll restore, refresh on return) waits for this after
 * `goto`. Not the root layout: it hydrates before the streamed shell (2.8, found by CI).
 */
/**
 * The height `data-slot="<slot>"` has in the server's first flush, and once every part streamed
 * after it is in, in **one** server render (X5, Today's Needs you: its list streamed empty, then
 * its rows pushed the card down). The page's HTML is drawn with JavaScript off and React's own
 * reveals (`$RS`, `$RC` in its inline scripts) are replayed in order, first all but those inside
 * the slot (their fallbacks stay, as when their content comes in a later flush), then those too.
 * A boundary whose fallback traces its rows gives the same height twice.
 */
export async function streamedHeights(
  page: Page,
  path: string,
  slot: string,
): Promise<{ firstFlush: number; allIn: number }> {
  const browser = page.context().browser();
  if (!browser) throw new Error("streamedHeights: no browser");
  const use = test.info().project.use;
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
    ...(use.baseURL ? { baseURL: use.baseURL } : {}),
    ...(use.viewport ? { viewport: use.viewport } : {}),
    ...(use.isMobile !== undefined ? { isMobile: use.isMobile } : {}),
    ...(use.deviceScaleFactor !== undefined ? { deviceScaleFactor: use.deviceScaleFactor } : {}),
    javaScriptEnabled: false,
  });
  try {
    const flush = await context.newPage();
    await flush.goto(path);
    return await flush.evaluate((target) => {
      const slotOf = () => document.querySelector<HTMLElement>(`[data-slot="${target}"]`);
      const inSlot = (node: Node) =>
        (node.parentElement ?? null)?.closest(`[data-slot="${target}"]`) !== null;
      const calls = [...document.scripts].flatMap((script) =>
        [...(script.textContent ?? "").matchAll(/\$R([SC])\("([^"]+)","([^"]+)"\)/g)].map(
          (match) => ({ kind: match[1], first: match[2]!, second: match[3]! }),
        ),
      );
      // No reveal found means React's inline scripts changed shape, not that nothing streamed:
      // both heights would then be the first flush's, and the comparison would pass on nothing.
      if (calls.length === 0) throw new Error("streamedHeights: no $RS or $RC reveal in the page");
      const height = () => {
        const found = slotOf();
        if (!found || !found.checkVisibility()) throw new Error(`streamedHeights: no ${target}`);
        return Math.round(found.getBoundingClientRect().height * 2) / 2;
      };
      // Replays the reveals not done yet; `skip` keeps a boundary's fallback for now.
      const done = new Set<number>();
      const replay = (skip: (template: Node) => boolean) => {
        calls.forEach((call, index) => {
          if (done.has(index)) return;
          if (call.kind === "S") {
            const segment = document.getElementById(call.first);
            const placeholder = document.getElementById(call.second);
            if (!segment || !placeholder?.parentNode) return;
            while (segment.firstChild)
              placeholder.parentNode.insertBefore(segment.firstChild, placeholder);
            placeholder.remove();
            segment.remove();
            done.add(index);
            return;
          }
          const template = document.getElementById(call.first);
          const content = document.getElementById(call.second);
          const start = template?.previousSibling;
          if (!template || !content || !start || !template.parentNode) return;
          if (skip(template)) return;
          const parent = template.parentNode;
          let depth = 0;
          let node = start.nextSibling;
          while (node) {
            const next: ChildNode | null = node.nextSibling;
            if (node.nodeType === Node.COMMENT_NODE) {
              const data = (node as Comment).data;
              if (data === "/$" && depth === 0) break;
              if (data.startsWith("$")) depth += 1;
              if (data === "/$") depth -= 1;
            }
            node.remove();
            node = next;
          }
          while (content.firstChild) parent.insertBefore(content.firstChild, node);
          (start as Comment).data = "$";
          content.remove();
          done.add(index);
        });
      };
      replay(inSlot);
      const firstFlush = height();
      replay(() => false);
      return { firstFlush, allIn: height() };
    }, slot);
  } finally {
    await context.close();
  }
}

/**
 * Each control a row draws over its stretched opener (its ⋯ menu, Next, Mark done), at its
 * centre: what a tap there reaches. A control under the opener's link reads as the opener (X3 (d):
 * the opener went above the chips, never above the actions; X5+ H3). `opener` names the row's
 * own link or button, which the controls leave out.
 */
export async function controlHits(row: Locator, opener: string): Promise<string[]> {
  // A point outside the viewport hits nothing (`elementFromPoint` is null), and the fixed bands
  // (the push band and the bottom bar at the foot, the title bar on top) cover what sits under
  // them mid-scroll: the row is measured at the viewport's centre, clear of both, so what is found
  // is what covers a control in the row itself, never the screen's edge or a band.
  // (`scrollIntoViewIfNeeded` parks it at the edge, under the push band: run on 8d15ed3.)
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  return row.evaluate((li, openerSelector) => {
    const controls = [
      ...li.querySelectorAll<HTMLElement>("button, a[href], [role='checkbox']"),
    ].filter(
      (control) =>
        !control.matches(openerSelector) &&
        control.getBoundingClientRect().width > 0 &&
        control.checkVisibility(),
    );
    return controls.map((control) => {
      const rect = control.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const name =
        control.getAttribute("aria-label") ?? control.textContent?.trim() ?? control.tagName;
      return hit && (hit === control || control.contains(hit))
        ? `${name}: itself`
        : `${name}: covered`;
    });
  }, opener);
}

/**
 * The calendar's own JavaScript is live, not only the shell's (`hydrated`): the calendar's chunk
 * lands after the shell has hydrated, and its first layout effect marks the phone's area
 * `data-leave-fitted` (`leave-fit.ts`). A tap on the handle before it would hit the server's
 * button, with no handler yet, and be lost (full CI 42155785736: calendar.spec:2692 [mobile-lg]
 * tapped while the area was still settling; the size stayed 2).
 */
export async function calendarReady(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="calendar-phone"][data-leave-fitted]')).toHaveCount(1);
  // v6.0: the Owner's and Admins' day, Day and Week are a chunk of their own (`people-views`), in
  // the server's HTML before their JavaScript; each part marks itself `data-live` once React owns
  // it, and until then a click on a pill or a Week row would meet no handler.
  await expect(page.locator("[data-people-part]:not([data-live])")).toHaveCount(0);
}

/** Me's "Your profile" (v7.5): the sheet its first row opens, with Edit profile and the photo. */
export async function openMyProfile(page: Page): Promise<Locator> {
  await hydrated(page);
  await page.locator('[data-slot="me-identity"]').click();
  const sheet = page.getByRole("dialog", { name: "Your profile" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Me's Notifications sheet (v7.5): this device, the member's devices and the test. */
export async function openMyNotifications(page: Page): Promise<Locator> {
  await hydrated(page);
  await page.locator('[data-slot="me-notifications"]').click();
  const sheet = page.getByRole("dialog", { name: "Notifications" });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function hydrated(page: Page): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute("data-chrome", /.+/);
}

/** The app going to the background and coming back: `visibilitychange`, as a phone fires it. */
export async function hideAndShow(page: Page): Promise<void> {
  for (const state of ["hidden", "visible"] as const) {
    await page.evaluate((visibility) => {
      Object.defineProperty(document, "visibilityState", {
        value: visibility,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  }
}

/**
 * Nobody else's change reaches this page by itself: its live updates connect, and nothing comes. For
 * a check that holds or counts a screen's own requests: a notification to the same person, from
 * whatever runs beside it, would read the screen again. Before `page.goto`.
 */
export async function withoutLiveUpdates(page: Page): Promise<void> {
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, () => {});
}

/**
 * The first request that `match` picks, once it is over and answered with 200. Under either name: Chrome 153, CI's
 * own, reports most prefetch answers the page has read to their end as aborted, and
 * `response.finished()` never returns for those.
 */
export async function requestOver(page: Page, match: (request: Request) => boolean) {
  const request = await new Promise<Request>((resolve) => {
    const over = (each: Request) => {
      if (match(each)) resolve(each);
    };
    page.on("requestfinished", over);
    page.on("requestfailed", over);
  });
  expect((await request.response())?.status(), request.url()).toBe(200);
}

/** The router asking for a screen itself, not ahead of a tap. */
export function asksForScreen(request: Request, path: string): boolean {
  const headers = request.headers();
  return (
    headers["rsc"] === "1" &&
    !headers["next-router-prefetch"] &&
    new URL(request.url()).pathname === path
  );
}

/**
 * The app put away and opened again more than 30 s later: the screen is read again, and the router
 * forgets every other one it kept (as it does when anything is saved). The page's clock must be
 * installed (`page.clock.install()`).
 */
export async function awayAndBack(page: Page): Promise<void> {
  const path = new URL(page.url()).pathname;
  const read = requestOver(page, (request) => asksForScreen(request, path));
  await page.clock.fastForward(31_000);
  await hideAndShow(page);
  await read;
  await page.waitForLoadState("networkidle");
}

/** Holds the next fetch of a screen (`asksForScreen`) until `release()`. */
export async function holdScreenOnce(page: Page, path: string) {
  let held: Route | null = null;
  await page.route("**/*", (route) => {
    if (held !== null || !asksForScreen(route.request(), path)) return route.fallback();
    held = route;
    return undefined;
  });
  return {
    asked: () => held !== null,
    release: async () => {
      await held?.fallback();
    },
  };
}

/** A task's Uploads place is hydrated (v5.5): its button and its hidden pickers answer from here. */
export async function uploadsReady(page: Page): Promise<void> {
  await hydrated(page);
  await expect
    .poll(() =>
      page
        .locator('[data-slot="uploads-place"]')
        .evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps"))),
    )
    .toBe(true);
}

/**
 * Opens the task's ⋯ once it answers. A tap made before that is kept (`pre-hydration.spec.ts` holds it to that), but
 * for 2 s at most; these tests are about what comes after.
 */
export async function openTaskActions(page: Page): Promise<void> {
  const actions = page.getByRole("button", { name: "Task actions" });
  await answers(actions);
  await actions.click();
}

/** The control works: React has taken over the piece of the page it stands in, which may come after the shell's. */
export async function answers(control: Locator): Promise<void> {
  await expect
    .poll(() =>
      control.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps"))),
    )
    .toBe(true);
}

/** Asks for a new upload link on a task's open page and copies it: its path and its token. */
export async function newUploadLink(page: Page): Promise<string> {
  const asked = page.locator('[data-slot="uploads-choice"]');
  await page.locator('[data-slot="uploads-place"] [data-slot="uploads-button"]').click();
  // Whoever has only this way meets it at once; the others choose it (the owner's table, 22 Dec 2026).
  await expect(asked).toBeVisible();
  if ((await asked.getAttribute("data-step")) === "choice") {
    await asked.getByRole("button", { name: "Create an upload link" }).click();
  }
  await asked.getByRole("button", { name: "Copy link" }).click();
  // The window closes once the browser has the address.
  await expect(asked).toBeHidden();
  // It names the configured app origin; the run's server is on its own port.
  const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  return `${url.pathname}${url.hash}`;
}

/** An upload link made the way the studio makes one, on the task's page, by `role`. */
export async function uploadLinkBy(
  browser: Browser,
  role: SessionRole,
  taskId: string,
): Promise<string> {
  const context = await browser.newContext({
    storageState: storageStateFor(role),
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto(`/tasks/${taskId}`);
  await uploadsReady(page);
  const link = await newUploadLink(page);
  await context.close();
  return link;
}

/**
 * The page works, not only the shell (`hydrated`): its title bar hydrates with it, and the bell and the
 * back control there mark themselves `data-live` then. For a test whose first act is a tap on the page:
 * before that, a button's tap is lost and a plain link's loads the whole document (23 Dec 2026).
 */
export async function pageLive(page: Page): Promise<void> {
  await hydrated(page);
  await expectSettled(page);
  await expect(
    page.locator(
      '[data-slot="header-bell"]:not([data-live]), [data-slot="page-back"]:not([data-live])',
    ),
  ).toHaveCount(0);
}

/**
 * The Owner's Approvals (owner 22 Dec 2026, the calm rows) with its long groups unfolded: on the
 * shared database other specs' rows may stand before a test's own, behind "Show all n".
 */
export async function openApprovals(page: Page): Promise<void> {
  await page.goto("/approvals");
  await hydrated(page);
  await unfoldApprovals(page);
}

/** "Show all n" on every group of the Owner's Approvals on screen. */
export async function unfoldApprovals(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="approval-group"]').first()).toBeVisible();
  const more = page.locator('[data-slot="approval-show-all"]');
  for (let left = await more.count(); left > 0; left--) await more.first().click();
  await expect(more).toHaveCount(0);
}

/** A person's row there, in one group. It says their first name, so it is found by who they are. */
export function approvalRowOf(page: Page, group: string, memberId: string): Locator {
  return page.locator(
    `[data-slot="approval-group"][data-group="${group}"] [data-slot="approval-row"][data-member="${memberId}"]`,
  );
}

/** Its line opens what the Owner decides on (there is no Review button). */
export async function openReview(row: Locator): Promise<Locator> {
  await row.locator('[data-slot="approval-row-open"]').click();
  return row.page().locator('[data-slot="review-sheet"]');
}

/**
 * A row of the member's own calm lists (leave, days, notes, claims) opens its panel, where its actions are
 * (owner 23 Dec 2026): the same tap at every width.
 */
export async function openPanel(row: Locator): Promise<Locator> {
  await row.click();
  const panel = row.page().locator('[data-slot="review-sheet"]');
  await expect(panel).toBeVisible();
  return panel;
}

/** One back press: what it must close (if anything), and where the page must be afterwards. */
export type BackStep = { closes?: Locator; url: RegExp };

/** Stands in for the on-screen keyboard: the visual viewport loses `cover` px at the bottom. */
export async function openKeyboard(page: Page, cover: number): Promise<void> {
  await page.evaluate((px) => {
    const viewport = window.visualViewport as VisualViewport;
    const height = window.innerHeight - px;
    Object.defineProperty(viewport, "height", { configurable: true, get: () => height });
    viewport.dispatchEvent(new Event("resize"));
  }, cover);
}

export async function closeKeyboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    const viewport = window.visualViewport as VisualViewport;
    // The stand-in is an own property; removing it uncovers the real one again.
    Reflect.deleteProperty(viewport, "height");
    viewport.dispatchEvent(new Event("resize"));
  });
}

/**
 * A bottom sheet follows the on-screen keyboard (ARCHITECTURE §14.1; owner's phone walk of phase
 * 7): with `field` focused and the keyboard covering `cover` px, the sheet ends at or above the
 * keyboard's top and the field is inside what is still visible; with the keyboard gone, the
 * sheet is back at the bottom edge. Phone widths only (a dialog is centred from `md` up).
 */
export async function expectSheetAboveKeyboard(
  page: Page,
  sheet: Locator,
  field: Locator,
  cover = 320,
): Promise<void> {
  const height = page.viewportSize()?.height ?? 0;
  const visible = height - cover;
  await field.focus();
  await openKeyboard(page, cover);
  const bottomOf = async (locator: Locator) => {
    const box = await locator.boundingBox();
    return box ? Math.round(box.y + box.height) : Number.POSITIVE_INFINITY;
  };
  await expect
    .poll(() => bottomOf(sheet), { message: "the sheet ends where the keyboard begins" })
    .toBeLessThanOrEqual(visible);
  await expect
    .poll(
      async () => {
        const box = await field.boundingBox();
        return box !== null && box.y >= 0 && Math.round(box.y + box.height) <= visible;
      },
      { message: "the focused field is above the keyboard" },
    )
    .toBe(true);
  await expect(field).toBeFocused();
  await closeKeyboard(page);
  await expect
    .poll(() => bottomOf(sheet), { message: "the sheet is back at the bottom edge" })
    .toBe(height);
}

/**
 * A screen's back order as one readable assertion (ARCHITECTURE §14.2): presses back once per
 * step, and after each checks that the named layer closed and the URL is where it should be. A
 * view control that pushed history, or an overlay that failed to register, shows up as the
 * wrong URL on the step it broke.
 */
export async function expectBackStack(page: Page, steps: readonly BackStep[]): Promise<void> {
  for (const [index, step] of steps.entries()) {
    await page.goBack();
    if (step.closes) await expect(step.closes, `back #${index + 1} closes its layer`).toBeHidden();
    await expect(page, `back #${index + 1} lands`).toHaveURL(step.url);
  }
}

/**
 * The page's own history entry is on top: every layer that closed took its own with it, so the next
 * back leaves the page (ARCHITECTURE §14.2 a). Waits for the last step back to land.
 */
export async function expectPageOnTop(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (history.state as Record<string, unknown> | null)?.maxoffOverlay ?? null,
        ),
      { message: "no closed layer's entry is left on top of the page" },
    )
    .toBeNull();
}

/**
 * The app's own step back (a closed layer's entry, ARCHITECTURE §14.2 a) lands late, as on a busy
 * phone: the next one after `hold()` waits for the tap that follows, and lands once that tap has been
 * answered (or on `release()`). Set up before the first `goto`; `landed()` waits for it.
 */
export async function lateStepBack(page: Page) {
  await page.addInitScript(() => {
    const go = history.go.bind(history);
    const step = { held: false, asked: 0, onItsWay: false, release: () => {} };
    Object.assign(window, { __lateStep: step });
    history.go = (by = 0) => {
      if (!step.held) return go(by);
      step.held = false;
      step.asked = by;
    };
    history.back = () => history.go(-1);
    step.release = () => {
      const by = step.asked;
      if (by === 0) return;
      step.asked = 0;
      setTimeout(() => {
        window.addEventListener("popstate", () => (step.onItsWay = false), { once: true });
        go(by);
      }, 30);
    };
    window.addEventListener("click", step.release, { capture: true });
  });
  return {
    hold: () => page.evaluate("Object.assign(window.__lateStep, { held: true, onItsWay: true })"),
    release: () => page.evaluate("window.__lateStep.release()"),
    landed: () => page.waitForFunction("!window.__lateStep.onItsWay"),
  };
}

/**
 * Removes custom field definitions a spec adds, by key (3.2), so it re-runs on a database an
 * earlier run used. The audit rows about them stay, as history should.
 */
export async function removeFieldDefinitions(keys: string[]): Promise<void> {
  const list = keys.map((key) => `"${key}"`).join(",");
  await serviceRest(`field_definitions?key=in.(${encodeURIComponent(list)})`, {
    method: "DELETE",
  });
}

/**
 * Removes a client a spec creates (3.1), with the rows the triggers made for it, every
 * definition scoped to it and, since phase 7, its client work (projects, stages, the item list,
 * cycles, items, their own stages, ticks and reviews, and since v2.1 its billing rows; fixtures only:
 * production deletes nothing, invariant 9).
 * Nothing to remove is fine.
 */
export async function removeClientFixture(name: string): Promise<void> {
  const clients = await serviceSelect<{ id: string }>(
    `clients?name=eq.${encodeURIComponent(name)}&select=id`,
  );
  for (const { id } of clients) {
    const projects = await serviceSelect<{ id: string }>(`projects?client_id=eq.${id}&select=id`);
    for (const { id: projectId } of projects) {
      let items = await serviceSelect<{ id: string; carried_from_item_id: string | null }>(
        `project_items?project_id=eq.${projectId}&select=id,carried_from_item_id`,
      );
      // v2.1 (9.1): the Owner's money rows point at the project, its cycles and its items with no
      // cascade (a project with money is never deleted in production), so a fixture's go first.
      const cycles = await serviceSelect<{ id: string }>(
        `project_cycles?project_id=eq.${projectId}&select=id`,
      );
      if (cycles.length > 0) {
        const cycleIds = cycles.map((cycle) => cycle.id).join(",");
        await serviceRest(`revenue_overrides?ref_id=in.(${cycleIds})`, { method: "DELETE" });
      }
      await serviceRest(`revenue_overrides?ref_id=eq.${projectId}`, { method: "DELETE" });
      await serviceRest(`project_advances?project_id=eq.${projectId}`, { method: "DELETE" });
      await serviceRest(`cycle_billing?project_id=eq.${projectId}`, { method: "DELETE" });
      await serviceRest(`project_billing?project_id=eq.${projectId}`, { method: "DELETE" });
      if (items.length > 0) {
        const ids = items.map((item) => item.id).join(",");
        await serviceRest(`item_billing?item_id=in.(${ids})`, { method: "DELETE" });
        await serviceRest(`item_reviews?item_id=in.(${ids})`, { method: "DELETE" });
        await serviceRest(`project_item_stages?item_id=in.(${ids})`, { method: "DELETE" });
      }
      // Amendment D2: each item's own stages.
      await serviceRest(`project_item_stage_list?project_id=eq.${projectId}`, { method: "DELETE" });
      // A carried item points at the one it came from: the newest go first.
      while (items.length > 0) {
        const pointedAt = new Set(items.map((item) => item.carried_from_item_id));
        const leaves = items.filter((item) => !pointedAt.has(item.id));
        await serviceRest(`project_items?id=in.(${leaves.map((item) => item.id).join(",")})`, {
          method: "DELETE",
        });
        items = items.filter((item) => pointedAt.has(item.id));
      }
      for (const table of ["project_cycles", "project_item_blueprints", "project_stages"]) {
        await serviceRest(`${table}?project_id=eq.${projectId}`, { method: "DELETE" });
      }
      await serviceRest(`projects?id=eq.${projectId}`, { method: "DELETE" });
    }
    await serviceRest(`field_definitions?client_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`client_contacts?client_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`client_admin_assignments?client_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`client_brand?client_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`client_private?client_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`clients?id=eq.${id}`, { method: "DELETE" });
  }
}

/** A 2×2 PNG (red): a real image to decode and preview, small enough to go up in one PUT. */
export const RED_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DwHwyBBAMDABbdBP38ONcyAAAAAElFTkSuQmCC",
  "base64",
);

/** The seeded member's id for an email, through the service role (fixtures only). */
export async function memberIdOf(email: string): Promise<string> {
  const rows = await serviceSelect<{ id: string }>(
    `members?email=eq.${encodeURIComponent(email)}&select=id`,
  );
  const id = rows[0]?.id;
  expect(id, `a member with ${email}`).toBeTruthy();
  return id as string;
}

/**
 * Every finite animation and transition on the page has finished (looping ones, a spinner or a
 * skeleton's pulse, never do and are ignored). Measure layout after this: a control that was just
 * tapped eases back from its pressed scale (`pressable`, 120 ms), and a sheet slides in, so a box
 * read during either is a few pixels off what the person sees a moment later.
 */
/**
 * The top edge of what a phone's docked bars (the sticky action bar, the task's next step) sit
 * on: the push band while it shows (5A decision 30: the bands sit between the bottom bar and
 * everything docked above it), else the bottom bar itself.
 */
export async function dockTop(page: Page): Promise<number> {
  const band = page.locator('[data-slot="push-banner"]');
  const below = (await band.count())
    ? await band.boundingBox()
    : await page.locator('[data-slot="bottom-nav"]').boundingBox();
  return below?.y ?? 0;
}

export async function animationsSettled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      // One that follows the page's scroll, not the clock, has no end to wait for (Soft's fade
      // under the bell).
      if (animation.timeline !== document.timeline) return true;
      const iterations = animation.effect?.getComputedTiming().iterations;
      return iterations === Infinity || animation.playState !== "running";
    }),
  );
}

/** Whether this window has Soft, the laptop's look (ADR-0021): there the menu and the bell float. */
export const inSoft = (page: Page): Promise<boolean> =>
  page.evaluate(
    () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-gap")) > 0,
  );

/**
 * What a quiet button's fill draws as on this spot: nothing in the look phones and tablets have,
 * a light see-through fill in the laptop's (Soft, ADR-0021). Never the solid of a commit.
 */
export const quietFill = (button: Locator): Promise<string> =>
  button.evaluate((element) => {
    const probe = document.createElement("span");
    probe.style.backgroundColor = "var(--button-fill)";
    element.parentElement?.append(probe);
    const fill = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return fill;
  });

/** Where the page is scrolled to, once it has stood still for ten frames. */
export const scrollPlace = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let at = window.scrollY;
        let still = 0;
        const step = () => {
          still = window.scrollY === at ? still + 1 : 0;
          at = window.scrollY;
          if (still < 10) requestAnimationFrame(step);
          else resolve(Math.round(at));
        };
        requestAnimationFrame(step);
      }),
  );

/**
 * Turns the wheel until `target` is mid-screen (or the page ends), and says where that is. By hand,
 * never from code: after a Back, Chromium keeps a screen's new place only once a person has scrolled
 * it, so the Back after a `scrollIntoViewIfNeeded` lands on the older place, on any page of the app.
 */
export async function scrollByHand(page: Page, target: Locator): Promise<number> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  for (let at = await scrollPlace(page); ;) {
    const box = await target.boundingBox();
    if (!box) throw new Error("the row to tap is not on the page");
    const off = box.y + box.height / 2 - height / 2;
    if (Math.abs(off) <= 40) return at;
    await page.mouse.wheel(0, off);
    const now = await scrollPlace(page);
    if (now === at) return at;
    at = now;
  }
}

/**
 * What a person touches at the middle of `target`: the role of the layer on top there ("dialog",
 * "alertdialog"), or null when the page, or a band over it, is.
 */
export async function layerAtCentre(target: Locator): Promise<string | null> {
  return target.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    return top?.closest('[role="dialog"], [role="alertdialog"]')?.getAttribute("role") ?? null;
  });
}

/**
 * One tap from a list and back: `target` is tapped where it is, `opens` is where it leads, `shows`
 * checks the fact the row does not say, and Back lands on the same screen at the same place.
 */
export async function tapAndBack(
  page: Page,
  target: Locator,
  { opens, shows }: { opens: RegExp; shows: () => Promise<void> },
): Promise<void> {
  const home = new URL(page.url()).pathname;
  await expect(target).toHaveCount(1);
  const tapped = await scrollByHand(page, target);
  await target.click();
  await expect(page).toHaveURL(opens);
  await shows();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${home}$`));
  await hydrated(page);
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place on the screen",
    })
    .toBeLessThanOrEqual(2);
}

/**
 * Fails if the page can be scrolled sideways at all: no clipped columns, no wide table. One
 * designed exception (Kickoff 4 decision 32, owner 2026-09-30): a bar marked `data-scroll-x` (the
 * task page's views) scrolls sideways at large text instead of squeezing its labels, so what it
 * holds may reach past the edge **inside** it; the bar itself must fit and must clip
 * (`overflow-x: auto`), and the page still never scrolls sideways.
 */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const edge = document.documentElement.clientWidth + 1;
    const insideFittingScroller = (el: HTMLElement) => {
      const scroller = el.parentElement?.closest<HTMLElement>("[data-scroll-x]");
      if (!scroller) return false;
      const clips = ["auto", "scroll"].includes(getComputedStyle(scroller).overflowX);
      return clips && scroller.getBoundingClientRect().right <= edge;
    };
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      // Whatever is actually sticking out, so a failure names the culprit: the outermost of each
      // (an element inside one already named is left out), so a wide band's own children cannot
      // fill the list ahead of the element that widened the page (CI 40034086893: the push band
      // and four of its spans, and nothing else named).
      wide: [...document.querySelectorAll<HTMLElement>("body *")]
        // Off the left edge counts too: it adds no scroll, so nobody can reach it (23 Dec 2026: "Week"
        // above a report at 200 % text). Something wholly outside (a skip link) waits there on purpose.
        .filter((el) => {
          const { left, right, width } = el.getBoundingClientRect();
          const cutLeft = left < -1 && right > 1 && width > 2 && el.checkVisibility();
          return (right > edge || cutLeft) && !insideFittingScroller(el);
        })
        .filter((el, _, all) => !all.some((other) => other !== el && other.contains(el)))
        .slice(0, 5)
        .map(
          (el) =>
            `${el.tagName.toLowerCase()}${el.dataset.slot ? `[${el.dataset.slot}]` : ` "${(el.textContent ?? "").trim().slice(0, 40)}"`}`,
        ),
    };
  });
  expect(overflow.wide, "nothing reaches past either edge").toEqual([]);
  expect(overflow.scrollWidth, "the page does not scroll sideways").toBeLessThanOrEqual(
    overflow.clientWidth,
  );
}

/**
 * Every amount inside `root` can be read whole, at the page's width now: no box from the amount up
 * to `root` holds less than it has to show (`scrollWidth` against `clientWidth`), so none is cut
 * by a card's edge, ends in "…" or runs out of its column. An amount without its last digit is a
 * wrong amount (22 Dec 2026: Revenue read "of ₹1,90,00"). Fails when there is no amount to check.
 */
export async function expectAmountsWhole(root: Locator): Promise<void> {
  const found = await root.evaluate(async (top) => {
    await document.fonts.ready;
    const amounts = [...top.querySelectorAll<HTMLElement>("*")].filter(
      (el) =>
        el.getClientRects().length > 0 &&
        [...el.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes("₹"),
        ),
    );
    const cut: string[] = [];
    for (const amount of amounts) {
      for (let box: HTMLElement | null = amount; box && top.contains(box);) {
        // An inline box has no width of its own (0); one pixel is rounding.
        if (box.clientWidth > 0 && box.scrollWidth > box.clientWidth + 1) {
          const slot = box.dataset.slot ?? box.className;
          cut.push(
            `"${amount.textContent}": ${box.scrollWidth} in ${box.clientWidth} px (${slot})`,
          );
          break;
        }
        box = box.parentElement;
      }
    }
    return { amounts: amounts.length, cut };
  });
  const width = root.page().viewportSize()?.width;
  expect(found.amounts, `there are amounts to check at ${width} px`).toBeGreaterThan(0);
  expect(found.cut, `every amount is whole at ${width} px`).toEqual([]);
}

/**
 * A column of figures ends on one right edge, whatever their length (owner's laptop, 22 Dec 2026:
 * "₹12,500 of ₹20,000" stood 14 px to the right of "₹0 of ₹0"). `cells` are the column's cells on
 * screen; the words' own right edge is measured, never the box's.
 */
export async function expectOneRightEdge(cells: Locator): Promise<void> {
  const found = await cells.filter({ visible: true }).evaluateAll(async (all) => {
    await document.fonts.ready;
    return all.map((cell) => {
      const words = document.createRange();
      words.selectNodeContents(cell);
      return { text: cell.textContent, right: words.getBoundingClientRect().right };
    });
  });
  expect(found.length, "there are figures to compare").toBeGreaterThan(1);
  const edges = found.map((figure) => figure.right);
  expect(
    Math.max(...edges) - Math.min(...edges),
    `one right edge: ${found.map((figure) => `"${figure.text}" ${figure.right.toFixed(1)}`).join(", ")}`,
  ).toBeLessThanOrEqual(1);
}

/**
 * What says a screen is still loading: a skeleton, or a loading screen by its own word. Settings' has
 * no skeleton element (its rows are the page's words, unseen), so its list was measured while the
 * page's own still stood hidden, 0 px wide (`mobile.spec`, 23 Dec 2026). `loading-screens.spec` checks
 * that every loading screen is recognized by this.
 */
export const STILL_LOADING = '[data-slot="skeleton"], [role="status"][aria-busy="true"]';

/**
 * The screen has streamed in: its title bar is up and no skeleton is left. `page.goto` resolves
 * on `load`, and that is not the end of a streamed page: React 19.2 reveals a server-rendered
 * Suspense boundary in batches (`$RC` schedules the swap up to 300 ms after the previous reveal),
 * so a route's `loading.tsx` can still be on screen for a moment after `goto` returns (CI,
 * 2026-09-29: the Owner's /me measured its skeleton at 200%). The loading screens have their own
 * check (`e2e/loading-screens.spec.ts`), where the skeleton is held on screen on purpose.
 */
export async function expectSettled(page: Page): Promise<void> {
  await expect(pageHeader(page)).toBeVisible();
  await expect(page.locator(STILL_LOADING)).toHaveCount(0);
}

/**
 * The task page's view control, whichever this screen has (the final task page, owner 22 Dec 2026):
 * a phone's Work · Chat · Details bar, a laptop's Work · Chat in one column, or, with room for both
 * sides, Details | Chat beside the work. There the work always shows and Chat comes first, so
 * "work" and "chat" are the same first view, with no `?tab=`.
 */
export function taskView(page: Page, view: "work" | "chat" | "details"): Locator {
  const beside = view === "details" ? "details" : "chat";
  return page.locator(
    `[data-slot="task-tab"][data-view-tab="${view}"]:visible, [data-slot="task-side-option"][data-side-view="${beside}"]:visible`,
  );
}

/**
 * Signs this page's browser context in as `email` with a session of its own (GoTrue's password
 * grant, stored in the cookie as `@supabase/ssr` stores it, over the saved storage state's), and
 * returns that session's id (the access token's `session_id`). A hold on the e2e server's
 * Supabase proxy keyed by it (`holdReads`) catches this test's page and nobody else's: every
 * other test of the same person runs on the saved sessions and is never held.
 */
export async function ownSession(page: Page, email: string, password: string): Promise<string> {
  const { url, apikey } = supabaseAuth();
  const answer = await fetch(`${url}/token?grant_type=password`, {
    method: "POST",
    headers: { apikey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(answer.ok, `sign-in for ${email}`).toBe(true);
  const session = (await answer.json()) as { access_token: string };
  const claims = JSON.parse(
    Buffer.from(session.access_token.split(".")[1] ?? "", "base64url").toString("utf8"),
  ) as { session_id?: string };
  expect(claims.session_id, "the access token names its session").toBeTruthy();

  const context = page.context();
  const saved = (await context.cookies()).filter((cookie) =>
    /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name),
  );
  const base = saved[0];
  if (!base) throw new Error("the saved storage state holds no session cookie");
  const name = base.name.replace(/\.\d+$/, "");
  // `@supabase/ssr`: "base64-" + base64url(JSON), split into `.0`, `.1`, … past 3180 characters.
  const value = `base64-${Buffer.from(JSON.stringify(session), "utf8").toString("base64url")}`;
  const size = 3180;
  const chunks =
    value.length <= size
      ? [{ name, value }]
      : Array.from({ length: Math.ceil(value.length / size) }, (_, index) => ({
          name: `${name}.${index}`,
          value: value.slice(index * size, (index + 1) * size),
        }));
  await context.clearCookies({ name: /^sb-.*-auth-token(\.\d+)?$/ });
  await context.addCookies(
    chunks.map((chunk) => ({
      ...chunk,
      domain: base.domain,
      path: base.path,
      expires: base.expires,
      httpOnly: base.httpOnly,
      secure: base.secure,
      sameSite: base.sameSite,
    })),
  );
  return claims.session_id as string;
}

/**
 * Holds one browser session's reads of one PostgREST path (`/rest/v1/task_types`,
 * `/rest/v1/rpc/…`) at the e2e server's Supabase proxy (`e2e/hold-proxy.ts`, 4C review M1) until
 * `release()`: the page that needs them cannot answer, so React streams its loading screen and
 * keeps it up, on the path a phone takes on a cold open, for as long as a check needs, and never
 * races the page. Hold a read only the **page** makes (never one the `(app)` layout awaits, or no
 * shell streams), for a session of the test's own (`ownSession`), so no other test is held.
 * `caught()` says whether the proxy has held one of those requests yet (the page's read reached
 * it). With `answer: "jwt-expired"` nothing waits: each of those reads is answered at once with
 * PostgREST's "JWT expired" (`PGRST303`, 6.6) until `release()`. Release it in `finally`: a hold is the open connection, so a test that dies releases it
 * too.
 */
export async function holdReads(
  path: string,
  session: string,
  answer: "wait" | "jwt-expired" = "wait",
  options: { afterWrite?: boolean } = {},
): Promise<{ caught: () => boolean; release: () => void; active: () => Promise<number> }> {
  let caught = false;
  const request = httpRequest(`${HOLD_PROXY_URL}/__hold`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  await new Promise<void>((resolve, reject) => {
    request.on("error", reject);
    request.on("response", (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`hold-proxy refused the hold of ${path}: ${response.statusCode}`));
        return;
      }
      let buffered = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        buffered += chunk;
        const lines = buffered.split("\n");
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line) as { hold?: number; caught?: string };
          if (event.hold !== undefined) resolve();
          if (event.caught !== undefined) caught = true;
        }
      });
    });
    request.end(JSON.stringify({ path, session, answer, afterWrite: options.afterWrite === true }));
  });
  return {
    caught: () => caught,
    release: () => {
      request.destroy();
    },
    /** How many holds the proxy still has on this path and session (0 once a release reached it). */
    active: async () => {
      const query = new URLSearchParams({ path, session });
      const answer = await fetch(`${HOLD_PROXY_URL}/__hold/active?${query.toString()}`);
      return (await answer.json()) as number;
    },
  };
}

/**
 * Watches one browser session's requests to Supabase at the e2e server's proxy (P2 item 6): every
 * path of that session (`ownSession`) is reported and passed on at once, nothing waits. `server()`
 * lists the paths the **server** asked for so far (a browser's own requests, by user agent, are
 * left out), so a spec can count the database requests a page request made. `stop()` in
 * `finally`: the watch is the open connection.
 */
export async function watchReads(
  session: string,
): Promise<{ server: () => readonly string[]; stop: () => void }> {
  const seen: string[] = [];
  const request = httpRequest(`${HOLD_PROXY_URL}/__hold`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  await new Promise<void>((resolve, reject) => {
    request.on("error", reject);
    request.on("response", (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`hold-proxy refused the watch: ${response.statusCode}`));
        return;
      }
      let buffered = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        buffered += chunk;
        const lines = buffered.split("\n");
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line) as { hold?: number; caught?: string; agent?: string };
          if (event.hold !== undefined) resolve();
          // A browser's request names its engine; the server's fetch does not.
          if (event.caught !== undefined && !/Mozilla\//.test(event.agent ?? "")) {
            seen.push(event.caught);
          }
        }
      });
    });
    request.end(JSON.stringify({ path: "*", session, answer: "watch" }));
  });
  return {
    server: () => [...seen],
    stop: () => {
      request.destroy();
    },
  };
}

/**
 * Holds every database read of one browser session (`ownSession`) at the e2e server's proxy as a
 * **wave** (v2.0 X3): PostgREST reads wait, unanswered, and each is reported; auth passes, so the
 * JWT check runs. With nothing answered, what arrives is a request's **first wave**: the reads it
 * starts before any answer could start another. `settled()` waits until no new read has come for
 * `quietMs` and returns them (the server's only; a browser's own requests are left out);
 * `release()` ends the hold, in `finally`: the hold is the open connection.
 */
export async function firstWave(session: string): Promise<{
  settled: (quietMs?: number) => Promise<string[]>;
  queries: () => string[];
  release: () => void;
}> {
  const seen: string[] = [];
  const queries: string[] = [];
  let lastAt = performance.now();
  const request = httpRequest(`${HOLD_PROXY_URL}/__hold`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  await new Promise<void>((resolve, reject) => {
    request.on("error", reject);
    request.on("response", (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`hold-proxy refused the wave: ${response.statusCode}`));
        return;
      }
      let buffered = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        buffered += chunk;
        const lines = buffered.split("\n");
        buffered = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line) as {
            hold?: number;
            caught?: string;
            query?: string;
            agent?: string;
          };
          if (event.hold !== undefined) resolve();
          if (event.caught !== undefined && !/Mozilla\//.test(event.agent ?? "")) {
            seen.push(event.caught);
            queries.push(`${event.caught}${event.query ?? ""}`);
            lastAt = performance.now();
          }
        }
      });
    });
    request.end(JSON.stringify({ path: "*", session, answer: "wave" }));
  });
  return {
    settled: async (quietMs = 1500) => {
      const started = performance.now();
      lastAt = Math.max(lastAt, started);
      while (performance.now() - lastAt < quietMs) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return [...seen];
    },
    /** Each read with its query string, to tell a duplicate from another query on one table. */
    queries: () => [...queries],
    release: () => {
      request.destroy();
    },
  };
}

/**
 * Removes the tasks a spec made (4B), by title prefix, with every child row, so the spec re-runs
 * on a used database. The audit rows about them stay (history; no foreign key). Service role,
 * local stack only: `tasks` has no API delete at all.
 */
export async function removeTasksTitled(prefix: string): Promise<void> {
  const tasks = await serviceSelect<{ id: string }>(
    `tasks?title=like.${encodeURIComponent(`${prefix}*`)}&select=id`,
  );
  if (tasks.length === 0) return;
  const ids = tasks.map((task) => task.id).join(",");
  // 4.6: a request converted into one of them points at it.
  await serviceRest(`task_requests?task_id=in.(${ids})`, { method: "DELETE" });
  // v5.0, v5.5: the files ticked to redo point at the review and at the file, of either kind.
  await serviceRest(`handin_redo?task_id=in.(${ids})`, { method: "DELETE" });
  await removeUploadRows(ids);
  await removeDriveLinkRows(ids);
  // The task's own folder in Drive, made for its first file of either kind.
  await serviceRest(`drive_folders?task_id=in.(${ids})`, { method: "DELETE" });
  for (const table of [
    "task_warnings",
    "handin_earlier_folders",
    "task_reviews",
    // v5.0: a hand-in's files and folders point at the task and its versions.
    "handin_files",
    "handin_folders",
    "task_submissions",
    "task_comments",
    "task_stages",
    "task_assignees",
  ]) {
    await serviceRest(`${table}?task_id=in.(${ids})`, { method: "DELETE" });
  }
  await serviceRest(`tasks?id=in.(${ids})`, { method: "DELETE" });
}

/**
 * Everything of these tasks' upload links, children before parents. Since v5.5 a file that came by one
 * points at the task's versions, so it goes before them.
 */
async function removeUploadRows(taskIds: string): Promise<void> {
  const of = async (table: string, column: string, parents: { id: string }[]) => {
    if (parents.length === 0) return;
    const ids = parents.map((parent) => parent.id).join(",");
    await serviceRest(`${table}?${column}=in.(${ids})`, { method: "DELETE" });
  };
  const at = `task_id=in.(${taskIds})&select=id`;
  await of("upload_alerts", "link_id", await serviceSelect(`upload_links?${at}`));
  await of("upload_folders", "uploader_id", await serviceSelect(`upload_uploaders?${at}`));
  for (const table of ["upload_files", "upload_uploaders", "upload_links"]) {
    await serviceRest(`${table}?task_id=in.(${taskIds})`, { method: "DELETE" });
  }
}

/** The Google Drive links pasted on these tasks (v5.5), with what was found behind them. */
async function removeDriveLinkRows(taskIds: string): Promise<void> {
  const links = await serviceSelect<{ id: string }>(
    `drive_links?task_id=in.(${taskIds})&select=id`,
  );
  if (links.length === 0) return;
  const ids = links.map((link) => link.id).join(",");
  for (const table of ["drive_link_alerts", "drive_link_items"]) {
    await serviceRest(`${table}?link_id=in.(${ids})`, { method: "DELETE" });
  }
  await serviceRest(`drive_links?id=in.(${ids})`, { method: "DELETE" });
}

/** A task type's id by its seeded name ("Normal", "Shoot / Site Visit", …). */
export async function taskTypeId(name: string): Promise<string> {
  const [row] = await serviceSelect<{ id: string }>(
    `task_types?name=eq.${encodeURIComponent(name)}&select=id`,
  );
  expect(row, `the task type ${name} is seeded`).toBeTruthy();
  return (row as { id: string }).id;
}

/**
 * A task type that takes no files (a call, a meeting: the Owner unticked "Takes files" in Settings),
 * made once and kept: nothing is deleted under other specs. Two specs asking at the same time get
 * the same one.
 */
export async function noFilesType(): Promise<string> {
  const name = "Walk check (takes no files)";
  const find = async () =>
    (
      await serviceSelect<{ id: string }>(
        `task_types?name=eq.${encodeURIComponent(name)}&select=id&order=id&limit=1`,
      )
    )[0]?.id;
  const found = await find();
  if (found) return found;
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  try {
    const made = await serviceInsert<{ id: string }>("task_types", {
      org_id: org!.id,
      name,
      kind: "normal",
      has_handin: false,
      position: 90,
    });
    return made.id;
  } catch (error) {
    const theirs = await find();
    if (theirs) return theirs;
    throw error;
  }
}

/**
 * Removes the task requests a spec suggested (4.6), by title prefix, whatever their state. A task
 * one became is the spec's own to remove (`removeTasksTitled`).
 */
export async function removeRequestsTitled(prefix: string): Promise<void> {
  await serviceRest(`task_requests?title=like.${encodeURIComponent(`${prefix}*`)}`, {
    method: "DELETE",
  });
}

/**
 * Removes the task templates a spec made (4.6), by name prefix; a task started from one forgets
 * it first (`tasks.template_id`). Service role, local stack only: templates are never deleted in
 * the app.
 */
export async function removeTemplatesNamed(prefix: string): Promise<void> {
  const templates = await serviceSelect<{ id: string }>(
    `task_templates?name=like.${encodeURIComponent(`${prefix}*`)}&select=id`,
  );
  if (templates.length === 0) return;
  const ids = templates.map((template) => template.id).join(",");
  await serviceUpdate(`tasks?template_id=in.(${ids})`, { template_id: null });
  await serviceRest(`task_templates?id=in.(${ids})`, { method: "DELETE" });
}

/**
 * Removes the task types a spec added (4C: archived, never deleted, in the app), with the task
 * fields and templates scoped to them. The spec removes its tasks first (`removeTasksTitled`).
 */
export async function removeTaskTypesNamed(prefix: string): Promise<void> {
  const types = await serviceSelect<{ id: string }>(
    `task_types?name=like.${encodeURIComponent(`${prefix}*`)}&select=id`,
  );
  if (types.length === 0) return;
  const ids = types.map((type) => type.id).join(",");
  await serviceRest(`task_templates?task_type_id=in.(${ids})`, { method: "DELETE" });
  await serviceRest(`field_definitions?task_type_id=in.(${ids})`, { method: "DELETE" });
  await serviceRest(`task_types?id=in.(${ids})`, { method: "DELETE" });
}

/**
 * Removes the freelancers a spec added (4C, ADR-0013: no email, so by name prefix), their
 * coordinator rows and any task row naming them first. A freelancer who was invited as an
 * employee has an email by then: `removeFixturePerson` removes them.
 */
export async function removeFreelancersNamed(prefix: string): Promise<void> {
  const members = await serviceSelect<{ id: string }>(
    `members?engagement=eq.freelance&full_name=like.${encodeURIComponent(`${prefix}*`)}&select=id`,
  );
  for (const { id } of members) {
    await serviceRest(`task_assignees?member_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`member_coordinators?member_id=eq.${id}`, { method: "DELETE" });
    await serviceRest(`members?id=eq.${id}`, { method: "DELETE" });
  }
}

/**
 * The id Next gives a server action in the build under test (its `next-action` header), from the
 * build's own manifest, so a trap catches that action and nothing else: the bell's count read when
 * Realtime first joins, or any background call added later, is never caught by mistake.
 */
export function actionId(filename: string, exportedName: string): string {
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), ".next/server/server-reference-manifest.json"), "utf8"),
  ) as { node: Record<string, { filename: string; exportedName: string }> };
  const ids = Object.entries(manifest.node)
    .filter(([, entry]) => entry.filename === filename && entry.exportedName === exportedName)
    .map(([id]) => id);
  if (ids.length !== 1) throw new Error(`${filename} ${exportedName}: ${ids.length} action ids`);
  return ids[0]!;
}

/**
 * Holds the next refresh of `path` (an RSC request for it that is not a prefetch) until the test
 * lets it go. `held` resolves once the refresh has reached the network and is waiting;
 * `answered` once the released answer has been read by the page.
 */
export async function holdNextRefresh(page: Page, path: string) {
  let reached: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    reached = resolve;
  });
  let let_go: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    let_go = resolve;
  });
  let caught = false;
  const handler = async (route: Route) => {
    const request = route.request();
    const headers = request.headers();
    const refresh =
      headers["rsc"] === "1" &&
      !headers["next-router-prefetch"] &&
      new URL(request.url()).pathname === path;
    if (!refresh || caught) return route.fallback();
    caught = true;
    reached();
    await released;
    await route.continue();
  };
  await page.route(`**${path}?*`, handler);
  await page.route(`**${path}`, handler);
  // A listener, not `waitForEvent`: a spec that never awaits `answered` (the re-read may be
  // dropped by a navigation and never finish) must not fail with "Test ended" at its end.
  const answered = new Promise<void>((resolve) => {
    const onFinished = (request: Request) => {
      if (
        request.headers()["rsc"] === "1" &&
        !request.headers()["next-router-prefetch"] &&
        new URL(request.url()).pathname === path
      ) {
        page.off("requestfinished", onFinished);
        resolve();
      }
    };
    page.on("requestfinished", onFinished);
  });
  return { held, release: () => let_go(), answered };
}

/**
 * Presses an icon of a Settings row on a laptop: they show on the row under the pointer (owner 23 Dec
 * 2026), so the pointer goes to the row first, as a person's does.
 */
export async function pressRowIcon(icon: Locator): Promise<void> {
  const row = icon.locator("xpath=ancestor::li[1]");
  // In the middle first: a row at the foot, under a band, would be scrolled between the two and lose the pointer.
  await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await row.hover({ position: { x: 24, y: 12 } });
  await icon.click();
}

/**
 * A Settings row's action (`ListRowActions`, C4/P2): from `md` up the row itself ("Edit Brief") or an
 * icon on it, the same action in the row's ⋯ sheet on a phone ("Actions for Brief", then "Edit").
 */
export async function rowAction(
  page: Page,
  row: Locator,
  name: string,
  action: "Edit" | "Rename" | "Archive" | "Delete" | "Move up" | "Move down",
): Promise<void> {
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await row.getByRole("button", { name: `Actions for ${name}` }).click();
    // The sheet is titled with the row's name.
    await page
      .getByRole("dialog", { name, exact: true })
      .getByRole("button", { name: action, exact: true })
      .click();
    return;
  }
  const label = action.startsWith("Move ")
    ? `Move ${name} ${action.slice(5)}`
    : `${action} ${name}`;
  await pressRowIcon(row.getByRole("button", { name: label, exact: true }));
}

/** Opens Thresholds groups (6b.6: closed rows with a summary at first glance). */
export async function openThresholdGroups(page: Page, ...titles: string[]): Promise<void> {
  for (const title of titles) {
    const group = page.locator('[data-slot="threshold-group"]', {
      has: page.locator("summary").getByText(title, { exact: true }),
    });
    if ((await group.getAttribute("open")) === null) {
      await group.locator("summary").click();
    }
    await expect(group).toHaveAttribute("open", "");
  }
}

/**
 * L9 (v1.8 V4): New task keeps its other fields under "More options" (a native `<details>`).
 * Opens it when the form has one and it is closed; a no-op on Edit (every field shown).
 */
export async function openMoreOptions(scope: Page | Locator): Promise<void> {
  const form = scope.locator('[data-slot="task-form"]:visible').first();
  await expect(form).toBeVisible();
  const more = form.locator('[data-slot="task-more-options"]');
  if ((await more.count()) === 0) return;
  if ((await more.getAttribute("open")) === null) await more.locator("summary").click();
  await expect(more).toHaveAttribute("open", "");
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * New task is **type first** (v6.0 "Admin calendar", the owner-approved sample): Type is the
 * form's first field and nothing else is asked until one is chosen. Picks `name` from its list
 * (a row is the type's name and what it asks for, so the name is matched from the row's start)
 * and waits for the form the type brings: the Title is enabled and the trigger shows the type.
 */
export async function chooseTaskType(page: Page, form: Locator, name: string): Promise<void> {
  const trigger = form.locator('[data-field="task-type"]');
  await trigger.click();
  await page
    .getByRole("option", { name: new RegExp(`^${escapeForRegExp(name)}(\\s|$)`) })
    .first()
    .click();
  await expect(trigger).toHaveText(name);
  await expect(form.getByLabel("Title")).toBeEnabled();
}

/** A new task's client, or "No client" picked on purpose: Create asks for one (owner, 26 Dec 2026). */
export async function chooseClient(page: Page, form: Locator, name = "No client"): Promise<void> {
  const trigger = form.getByLabel("Client (label)");
  await trigger.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(trigger).toHaveText(name);
  // On a phone the list's row lies where Create is: at once it would be the second half of a double tap.
  await phoneLooks(page);
}

/**
 * "Who's on it?" (v6.0): the people picker, as the screen has it. On a phone "Add a person" opens
 * the sheet over the form; from `md` up the list is the dialog's right-hand column and the tap
 * puts the caret in its search. Returns the picker either way.
 */
export async function openPeoplePicker(page: Page, form: Locator): Promise<Locator> {
  const sheet = page.locator('[data-slot="people-sheet"]');
  if (!(await sheet.isVisible())) {
    await form.getByRole("button", { name: "Add a person" }).click();
  }
  const picker = page.locator('[data-slot="people-picker"]:visible');
  await expect(picker).toBeVisible();
  return picker;
}

/** Closes the phone's "Who's on it?" sheet with its Done; a no-op beside a laptop's form. */
export async function closePeoplePicker(page: Page): Promise<void> {
  const sheet = page.locator('[data-slot="people-sheet"]');
  if (!(await sheet.isVisible())) return;
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
}

/** A person's row in "Who's on it?", by the start of their name. */
export function pickerRow(picker: Locator, name: string): Locator {
  return picker.locator('[data-slot="picker-row"]').filter({
    has: picker.page().getByRole("checkbox", { name: new RegExp(`^${escapeForRegExp(name)}`) }),
  });
}

/**
 * Puts people on the task through "Who's on it?" (v6.0): finds each by name, ticks them, and
 * closes the phone's sheet. Each must then be a chip in the form.
 */
export async function addTaskPeople(page: Page, form: Locator, names: string[]): Promise<void> {
  const picker = await openPeoplePicker(page, form);
  for (const name of names) {
    await picker.getByLabel("Find a person").fill(name);
    const box = picker.getByRole("checkbox", { name: new RegExp(`^${escapeForRegExp(name)}`) });
    await expect(box).toHaveCount(1);
    await box.check();
  }
  await picker.getByLabel("Find a person").fill("");
  await closePeoplePicker(page);
  for (const name of names) {
    await expect(form.locator('[data-slot="task-assignee"]').filter({ hasText: name })).toHaveCount(
      1,
    );
  }
}

/**
 * The one Templates page (6b.6 owner note): on a phone its sections are a segmented control (one
 * shown at a time); picks `key`'s segment there, a no-op on a laptop where every section shows.
 */
export async function templatesTab(
  page: Page,
  key: "presets" | "deliverables" | "projects" | "tasks",
): Promise<void> {
  // The page itself first (it streams in after its loading screen).
  await expect(page.locator('[data-slot="templates-library"]')).toBeVisible();
  const tabs = page.locator('[data-slot="template-tabs"]');
  if (!(await tabs.isVisible())) return;
  const tab = tabs.locator(`#tab-${key}`);
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** A deliverable's row on its project's page, by its exact name ("Reel 1", never "Reel 10"). */
export const itemRow = (page: Page, title: string): Locator =>
  page.locator('[data-slot="item-row"]').filter({ has: page.getByText(title, { exact: true }) });

/** The deliverable's panel, once open. */
export const itemPanel = (page: Page): Locator =>
  page.locator('[data-slot="review-sheet"]:has([data-slot="item-sheet"])');

/**
 * Opens a deliverable from its row (the calm Clients, owner 23 Dec 2026): the whole row opens its
 * panel; an Admin's row has one button beside that, so the opener is the row's first. Returned once
 * the panel has slid in: on a laptop it comes from the right, and mid-slide it reaches past the edge.
 */
export async function openItem(page: Page, title: string): Promise<Locator> {
  await itemRow(page, title).getByRole("button").first().click();
  const panel = itemPanel(page);
  await expect(panel).toBeVisible();
  await animationsSettled(page);
  return panel;
}

/** What the project's ring says ("50%: 1 of 2 deliverables done"): by the name, or by the month on a phone. */
export const cycleRing = (page: Page): Locator =>
  page.locator('[data-slot="cycle-ring"]').filter({ visible: true });

/** The Owner's project Billing (9.2; one line since the calm Clients): its line, then its panel. */
export const billingRow = (page: Page): Locator =>
  page.locator('[data-slot="project-billing-row"]');
export const billingPanel = (page: Page): Locator => page.locator('[data-slot="project-billing"]');

export async function openBilling(page: Page): Promise<Locator> {
  await billingRow(page).getByRole("button").click();
  await expect(billingPanel(page)).toBeVisible();
  await animationsSettled(page);
  return billingPanel(page);
}

/**
 * The time a person needs to see what has come before they tap again. A second tap on the same spot within a
 * quarter of a second, while a window opens or closes, is the second half of a double tap and does nothing
 * (`soft-motion.ts`, 25 Dec 2026); a script is there in 100 ms. Only where two targets lie on one spot.
 */
export const personLooks = (page: Page): Promise<void> => page.waitForTimeout(300);
/** The same where the two lie on one spot on a phone only: a sheet's button under the line just tapped. */
export async function phoneLooks(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1280) < 768) await personLooks(page);
}

/**
 * New project's steps (V5b PP-forms-7: 1 Basics, 2 Deliverables & stages, 3 Preview & create):
 * Next until the dialog is on step `to`, each step waited for.
 */
export async function newProjectStep(dialog: Locator, to: 1 | 2 | 3): Promise<void> {
  const current = dialog.locator('[data-slot="new-project-steps"] [aria-current="step"]');
  let at = Number((await current.innerText()).trim().charAt(0));
  while (at < to) {
    await dialog.locator('[data-slot="new-project-next"]').click();
    at += 1;
    await expect(current).toHaveText(new RegExp(`^${at} `));
  }
}

/** Create in the New project dialog: Next to its last step, then Create project. */
export async function createFromNewProject(dialog: Locator): Promise<void> {
  await newProjectStep(dialog, 3);
  await expect(dialog.locator('[data-slot="deliverables-preview"]:visible')).toBeVisible();
  await dialog.getByRole("button", { name: "Create project" }).click();
}

/**
 * v3.15 V1 (owner, 10 Dec 2026): Revenue folds two or more ₹0-of-₹0 months in a row into one line.
 * So that the six months are six rows whatever other specs leave, a priced retainer of its own
 * with a cycle in each of the five months before this one (the service role inserts past cycles,
 * as the revenue specs do: no function makes one).
 */
export async function revenueMonthsClient(name: string): Promise<void> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
    client_id: client.id,
  });
  const project = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: client.id,
    name: `${name} retainer`,
    recurrence: "monthly",
    stages: [],
    items: ["Months reel"],
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "billing_set_project", {
    project_id: project,
    amount: 10000,
    set_amount: true,
    category: null,
  });
  // Priced from five months back (a fixture's date moved back: the Owner's pricing starts this
  // month), so the cycles inserted below carry the amount.
  let end = addISTDays(`${todayIST().slice(0, 8)}01`, -1);
  let from = end;
  for (let back = 1; back <= 5; back += 1) from = addISTDays(`${from.slice(0, 8)}01`, -1);
  await serviceUpdate(`project_billing?project_id=eq.${project}`, {
    priced_from: `${addISTDays(from, 1).slice(0, 7)}-01`,
  });
  for (let back = 1; back <= 5; back += 1) {
    const start = `${end.slice(0, 8)}01`;
    const cycle = await serviceInsert<{ id: string }>("project_cycles", {
      org_id: org?.id,
      project_id: project,
      period_start: start,
      period_end: end,
      label: `Months ${start.slice(0, 7)}`,
      generated_by: "schedule",
    });
    // The month's potential is its cycle's deliverables, priced from the retainer: a plan item
    // (one inserted after its cycle is recorded as added, unpriced, so it is marked plan).
    const item = await serviceInsert<{ id: string }>("project_items", {
      org_id: org?.id,
      project_id: project,
      cycle_id: cycle.id,
      origin_cycle_id: cycle.id,
      title: "Months reel",
      position: "a",
      state: "open",
    });
    await serviceUpdate(`item_billing?item_id=eq.${item.id}`, { added: false });
    end = addISTDays(start, -1);
  }
}

/**
 * Loses the one code file that holds `mark` on its way to the page, until told otherwise: what a tap meets
 * when the connection dropped after the page. Needs `serviceWorkers: "block"`: the app's own service worker
 * answers for its code past a route.
 */
export async function loseCode(page: Page, mark: string) {
  let lose = true;
  let lost = 0;
  await page.route(/\/_next\/static\/chunks\/[^?]*\.js(\?|$)/, async (route) => {
    const answer = await route.fetch();
    if (!lose || !(await answer.text()).includes(mark)) return route.fulfill({ response: answer });
    lost += 1;
    return route.abort();
  });
  return {
    /** Asked for and lost at least once. */
    asked: () =>
      expect.poll(() => lost, { message: "asked for after the page" }).toBeGreaterThan(0),
    /** The connection is back. */
    arrive: () => {
      lose = false;
    },
  };
}

type Clip = { x: number; y: number; width: number; height: number };
/** A picture of the window, or a part of it, as red, green and blue, read in the page itself (no image library). */
export async function pixels(page: Page, clip?: Clip): Promise<Uint8Array> {
  const png = (await page.screenshot({ animations: "allow", ...(clip && { clip }) })).toString(
    "base64",
  );
  const read = await page.evaluate(async (png) => {
    const image = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob(),
    );
    const canvas = new OffscreenCanvas(image.width, image.height);
    const draw = canvas.getContext("2d")!;
    draw.drawImage(image, 0, 0);
    const { data } = draw.getImageData(0, 0, image.width, image.height);
    let text = "";
    for (let at = 0; at < data.length; at += 4)
      text += String.fromCharCode(data[at]!, data[at + 1]!, data[at + 2]!);
    return btoa(text);
  }, png);
  return new Uint8Array(Buffer.from(read, "base64"));
}
