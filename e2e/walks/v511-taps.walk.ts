import { randomBytes } from "node:crypto";

import { type Browser, expect, type Page, type Request, test } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import { hydrated, scrollByHand } from "../helpers";
import { type Api, asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { CREW, FREELANCER, is, type Row, settle, TITLE } from "./v511-taps";

/**
 * Where the time goes between a tap and what it brings (31 Dec 2026): on v5.1.1's preview the Crew's button after "Noted
 * for …" was not there within 5 s, once, and a sign-in took 2 to 6 s. Both are measured on this branch's preview and on
 * main's, taking turns, on one machine. Nothing is judged by a limit: a tap with no request after it was **lost**, one with
 * a request had a **slow answer**, and its milliseconds stand beside it.
 *
 * Run it as `owner`, at the laptop width. A practice Crew member ("Walk Meera") signs in through the form and marks a practice
 * freelancer's tasks; both are switched off and every task is cancelled at the end, passed or failed. Times and paths only.
 */
const TASKS = Number(process.env.TAPS ?? 10);
const SIGN_INS = Number(process.env.SIGN_INS ?? 2);
/**
 * On one's own machine only: the action's answer held back (`slow`), or a live update being read as the button is tapped, slow (`read`) or
 * refused once (`refused`). */
const TROUBLE = process.env.TROUBLE ?? "";
const WAIT_MS = 30_000;
const say = (line: string) => process.stdout.write(`walk ${line}\n`);
const ms = (from: number, to: number) => `${Math.round(to - from)}`;

const clients = () =>
  stagingClients({
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey:
      process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });

/** The practice Crew member, active, with this password. */
async function crewMember(owner: Api, password: string): Promise<string> {
  const { service, anon } = clients();
  const [known] = await owner<Row[]>(`members?${is("email", CREW.email)}&select=id,status`);
  if (known) {
    const { error } = await service.auth.admin.updateUserById(known.id, { password });
    if (error) throw new Error(`the practice person has no sign-in: ${error.message}`);
    if (known.status !== "active") await owner("rpc/member_reactivate", { member_id: known.id });
    return known.id;
  }
  const { data, error } = await service.auth.admin.createUser({
    email: CREW.email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`the practice person was not made: ${error.message}`);
  await owner("rpc/member_invite", {
    user_id: data.user.id,
    email: CREW.email,
    full_name: CREW.name,
    role: "staff",
  });
  await anon.auth.signInWithPassword({ email: CREW.email, password });
  const accepted = await anon.rpc("member_accept_invite");
  if (accepted.error) throw new Error(`they did not join: ${accepted.error.message}`);
  await anon.auth.signOut();
  await service.from("member_onboarding").delete().eq("member_id", data.user.id);
  return data.user.id;
}

/** The practice freelancer, active, looked after by the practice Crew member. */
async function freelancer(owner: Api, crew: string): Promise<string> {
  const [there] = await owner<Row[]>(`members?${is("full_name", FREELANCER)}&select=id,status`);
  if (!there)
    return owner<string>("rpc/member_add_freelancer", {
      full_name: FREELANCER,
      coordinator_id: crew,
    });
  const now = await owner<{ coordinator_id: string }[]>(
    `member_coordinators?member_id=eq.${there.id}&to_at=is.null&select=coordinator_id`,
  );
  if (!now.some((one) => one.coordinator_id === crew))
    await owner("rpc/member_set_coordinator", { member_id: there.id, coordinator_id: crew });
  if (there.status !== "active") await owner("rpc/member_reactivate", { member_id: there.id });
  return there.id;
}

type Seen = { what: string; at: number; answered: number; over: number; status: string };
/** Every request of the app's own from now on, with when it left, was answered and was over. */
function watch(page: Page): Seen[] {
  const seen: Seen[] = [];
  const open = new Map<Request, Seen>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== new URL(page.url()).hostname || url.pathname.startsWith("/_next/")) return;
    const headers = request.headers();
    if (headers["next-router-prefetch"] !== undefined) return;
    const kind =
      headers["next-action"] !== undefined
        ? "action"
        : headers["rsc"] !== undefined
          ? "page"
          : request.isNavigationRequest()
            ? "load"
            : null;
    if (!kind) return;
    const path = url.pathname.replace(/[0-9a-f-]{36}/g, ":id");
    const one = {
      what: `${kind} ${path}`,
      at: performance.now(),
      answered: 0,
      over: 0,
      status: "",
    };
    seen.push(one);
    open.set(request, one);
  });
  page.on("response", (response) => {
    const one = open.get(response.request());
    if (one) Object.assign(one, { answered: performance.now(), status: `${response.status()}` });
  });
  const over = (request: Request) => {
    const one = open.get(request);
    if (one) one.over = performance.now();
    if (one && !one.status) one.status = "failed";
  };
  page.on("requestfinished", over);
  page.on("requestfailed", over);
  return seen;
}
const told = (seen: Seen[], tap: number) =>
  seen
    .filter((one) => one.at >= tap)
    .map(
      (one) =>
        `${one.what} +${ms(tap, one.at)} ${one.status || "-"} ${one.answered ? ms(one.at, one.answered) : "-"}/${one.over ? ms(one.at, one.over) : "-"}`,
    )
    .join(" · ") || "NO REQUEST";

/** The form, the tap on "Sign in", My Day on the screen. */
async function signIn(browser: Browser, base: string, password: string, label: string) {
  const context = await browser.newContext({
    baseURL: base,
    timezoneId: "Asia/Kolkata",
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  // Nothing waits without end: the clean-up needs its time.
  context.setDefaultTimeout(WAIT_MS);
  const page = await context.newPage();
  keep(page);
  await page.goto("/login");
  await page.getByLabel("Email").fill(CREW.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const button = page.getByRole("button", { name: "Sign in" });
  const alive = await button.evaluate((one) =>
    Object.keys(one).some((key) => key.startsWith("__reactProps")),
  );
  const seen = watch(page);
  const tap = performance.now();
  await button.click();
  const there = await page.waitForURL(/\/my-day$/, { timeout: WAIT_MS, waitUntil: "commit" }).then(
    () => performance.now(),
    () => null,
  );
  say(
    `[sign-in] ${label}: form alive ${alive}, My Day ${there === null ? `NOT after ${WAIT_MS}` : ms(tap, there)} ms: ${told(seen, tap)}`,
  );
  expect(there, "signed in").not.toBeNull();
  await hydrated(page);
  await justLooking(page);
  return { page, close: () => context.close() };
}

/** The page's requests that have no answer yet, and how often the page was loaded: kept from its first moment. */
const rooms = new WeakMap<Page, { open: Map<Request, number>; loads: number }>();
function keep(page: Page): void {
  const kept = { open: new Map<Request, number>(), loads: 0 };
  rooms.set(page, kept);
  // Not what the app asks for ahead of a tap.
  page.on("request", (request) => {
    if (request.headers()["next-router-prefetch"] === undefined)
      kept.open.set(request, performance.now());
  });
  page.on("requestfinished", (request) => kept.open.delete(request));
  page.on("requestfailed", (request) => kept.open.delete(request));
  page.on("load", () => (kept.loads += 1));
}
const loads = (page: Page) => rooms.get(page)?.loads ?? 0;
const stillOut = (page: Page) =>
  [...(rooms.get(page)?.open ?? [])]
    .map(([request, at]) => {
      const path = new URL(request.url()).pathname.replace(/[0-9a-f-]{36}/g, ":id");
      const kind = request.headers()["next-action"] ? "action" : request.resourceType();
      return `${kind} ${path.slice(0, 40)} for ${Math.round((performance.now() - at) / 1000)} s`;
    })
    .join(" · ") || "none";

/** What stands on the screen: its address and its parts, never a word of it. */
async function screen(page: Page): Promise<string> {
  const path = new URL(page.url()).pathname.replace(/[0-9a-f-]{36}/g, ":id");
  return `at ${path}, ${await parts(page)}, requests still open: ${stillOut(page)}`;
}
const parts = (page: Page) =>
  page
    .evaluate(() => {
      const shown = (query: string) =>
        [...document.querySelectorAll(query)].filter((one) => one.checkVisibility()).length;
      const step = document.querySelector('[data-slot="task-next-step"]');
      return [
        `outlines ${shown('[data-slot="skeleton"]')}`,
        `next step ${step ? (step.checkVisibility() ? "shown" : "hidden") : "none"}`,
        `its buttons ${shown('[data-slot="task-next-step"] button')}`,
        `busy ${shown('[data-slot="task-next-step"] [aria-busy="true"], [data-slot="task-next-step"] button[disabled]')}`,
        `windows ${shown('[role="dialog"], [role="alertdialog"]')}`,
        `failed ${shown('[data-slot="action-failed"], [data-slot="error-state"]')}`,
        `page alive ${document.documentElement.hasAttribute("data-nav-ready")}`,
        `moving ${document.documentElement.hasAttribute("data-nav-pending")}`,
      ].join(", ");
    })
    .catch(() => "the page is between two loads");

/** One button of the task's next step: tapped as the first walk did, until the one after it stands. */
async function tapped(page: Page, name: string, next: string, label: string): Promise<boolean> {
  const step = page.locator('[data-slot="task-next-step"]');
  const button = step.getByRole("button", { name });
  // A page read that is refused loads the whole page anew: then this one is gone in the middle of the look.
  const look = async () => {
    await scrollByHand(page, button);
    return button.evaluate((one) => Object.keys(one).some((key) => key.startsWith("__reactProps")));
  };
  let alive: boolean | null = null;
  const loaded = loads(page);
  const until = performance.now() + WAIT_MS;
  while (alive === null) {
    try {
      alive = await look();
    } catch (error) {
      // Whatever it was, in its own first words: the log is public, and they name no person.
      say(`[look] ${label}: ${String(error).split("\n")[0]!.slice(0, 120)}; ${await screen(page)}`);
      if (performance.now() > until) return false;
      await page.waitForTimeout(1_000);
    }
  }
  if (loads(page) > loaded) say(`[load] ${label}: the page was loaded anew before the tap`);
  const seen = watch(page);
  const tap = performance.now();
  try {
    await button.click({ timeout: WAIT_MS });
  } catch {
    say(`[tap] ${label}: NOT TAPPED after ${WAIT_MS} ms; ${await screen(page)}`);
    return false;
  }
  const there = await step
    .getByRole("button", { name: next })
    .waitFor({ timeout: WAIT_MS })
    .then(
      () => performance.now(),
      () => null,
    );
  const what = !seen.some((one) => one.what.startsWith("action") && one.at >= tap)
    ? "LOST TAP"
    : there === null
      ? `NEXT NOT after ${WAIT_MS}`
      : `next ${ms(tap, there)}`;
  if (there === null) say(`[screen] ${label}: ${await screen(page)}`);
  say(`[tap] ${label}: ${what} ms, alive ${alive}: ${told(seen, tap)}`);
  return there !== null;
}

test("taps and sign-ins, this branch and main in turns", async ({ page, browser }, info) => {
  test.skip(info.project.name.startsWith("phone"), "the laptop's");
  test.setTimeout(16 * 60_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const owner = await asMember(page);
  const here = new URL(page.url()).origin;
  // Main's own preview, beside the branch's; on one's own machine there is one server.
  const main = here.includes(".workers.dev")
    ? here.replace(/\/\/[a-z0-9-]+-maxoff-staging\./, "//main-maxoff-staging.")
    : null;
  const sides = [["branch", here], ...(main && main !== here ? [["main", main]] : [])] as [
    string,
    string,
  ][];
  for (const [side, base] of sides) {
    const answer = await page.request.get(`${base}/api/deployment`);
    say(
      `[side] ${side}: ${answer.ok() ? ((await answer.json()) as { id: string }).id : "own server"}`,
    );
  }
  const missed: string[] = [];
  await settle(owner);
  try {
    const password = randomBytes(18).toString("base64url");
    const crew = await crewMember(owner, password);
    const who = await freelancer(owner, crew);
    const [type] = await owner<Row[]>(
      "task_types?name=eq.Normal&archived_at=is.null&select=id&limit=1",
    );
    const signedIn = new Map<string, Awaited<ReturnType<typeof signIn>>>();
    for (let turn = 1; turn <= SIGN_INS; turn += 1)
      for (const [side, base] of sides) {
        await signedIn.get(side)?.close();
        signedIn.set(side, await signIn(browser, base, password, `${side} ${turn}`));
      }
    for (const { page: room } of signedIn.values()) await trouble(room);
    const enough = performance.now() + 10 * 60_000;
    for (let turn = 1; turn <= TASKS; turn += 1) {
      // Always time left to take everything back.
      if (performance.now() > enough) {
        say(`[stop] after ${turn - 1} of ${TASKS} tasks: the time is up`);
        break;
      }
      // Main first in every turn: it was main's page that stood still (run 52825541656).
      for (const [side] of [...sides].reverse()) {
        const task = await owner<string>("rpc/task_create", {
          title: `${TITLE} ${side} ${turn}`,
          description: null,
          task_type_id: type!.id,
          client_id: null,
          priority: "medium",
          due_at: istInstant(addISTDays(todayIST(), 5), "18:00"),
          assignee_ids: [who],
          primary_owner_id: who,
        });
        const room = signedIn.get(side)!.page;
        await room.goto(`/tasks/${task}`);
        await hydrated(room);
        for (const [name, next] of [
          [`Noted for ${FREELANCER}`, `Start work for ${FREELANCER}`],
          [`Start work for ${FREELANCER}`, `Mark done for ${FREELANCER}`],
        ] as const) {
          await readUnderway(room, owner, task);
          if (!(await tapped(room, name, next, `${side} ${turn} ${name.split(" ")[0]}`))) {
            missed.push(`${side} ${turn}`);
            break;
          }
        }
      }
    }
    for (const room of signedIn.values()) await room.close();
  } finally {
    await settle(owner);
  }
  expect(missed, "every tap brought the next button within 30 s").toEqual([]);
});

/** What is made slow or refused on purpose, on one's own machine. */
let armed = false;
async function trouble(page: Page): Promise<void> {
  if (!TROUBLE) return;
  await page.route("**/tasks/*", async (route) => {
    const headers = route.request().headers();
    if (TROUBLE === "slow" && headers["next-action"] !== undefined) {
      const answer = await route.fetch();
      await new Promise((done) => setTimeout(done, 3_000));
      return route.fulfill({ response: answer });
    }
    if (!armed || headers["rsc"] !== "1" || headers["next-router-prefetch"] !== undefined)
      return route.fallback();
    armed = false;
    if (TROUBLE === "refused") return route.abort("connectionreset");
    await new Promise((done) => setTimeout(done, 2_000));
    return route.fallback();
  });
}
/** A notice for the Crew member, so the page is being read again as the button is tapped. */
async function readUnderway(page: Page, owner: Api, task: string): Promise<void> {
  if (TROUBLE !== "read" && TROUBLE !== "refused") return;
  armed = true;
  await owner("task_comments", { task_id: task, body: "Walk: is it noted?" });
  for (let tries = 0; armed && tries < 100; tries += 1) await page.waitForTimeout(50);
  if (armed) say("[trouble] no reading came");
  armed = false;
}
