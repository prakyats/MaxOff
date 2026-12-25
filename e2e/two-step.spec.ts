import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  answerStartPrompt,
  confirmLinkFrom,
  expectBackStack,
  expectNoHorizontalScroll,
  followAuthLink,
  hydrated,
  inviteFixturePerson,
  latestEmailTo,
  loseCode,
  memberIdOf,
  refreshTokenFrom,
  removeAuthenticators,
  removeFixturePerson,
  runInstalled,
  serviceDelete,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  supabaseAuth,
  USERS,
} from "./helpers";
import { wallClock } from "./run-state";
import { codeFrom, wrongCodeFor } from "./totp";
import {
  chooseNewPassword,
  codeBox as code,
  codeScreen,
  enterPassword,
  keyOnScreen,
  turnOnFromMe,
  twoStepLine as line,
} from "./two-step-screens";

/**
 * Two-step sign-in (v7.5, ADR-0019): each person's own, in Me, for every role, and off until they turn it on
 * (owner 24 Dec 2026). The whole way through the screens, in the order it happens: off; the Owner turns theirs
 * on; whoever was signed in carries on, and an Admin who chose nothing signs in as always; an Admin turns theirs
 * on, and every sign-in of theirs after asks for the code; somebody invited as Crew joins, turns theirs on, and
 * starts their day behind it; a forgotten password; Crew's lost phone, reset by the Owner; an Admin and the Owner
 * turn theirs off, each for themselves; an app still set up while it is off; a new role. What a sign-in without
 * its code may read or do in the database is pgTAP 208's, for every table and function.
 *
 * It signs in as the Owner the other files share, so this file runs in the serial chain (`WORKING_HOURS_SPECS`,
 * playwright.config.ts: 1280, then 375, then 430 px, one test at a time), and puts back what it changes:
 * the Owner's own two-step sign-in, authenticator and saved session, and its own people.
 */
// Signing in and out loads documents on purpose, and /second-step sends whoever owes nothing home from inside
// the page.
test.use({ storageState: { cookies: [], origins: [] }, documentLoads: "allowed" });
test.describe.configure({ mode: "serial" });

let password = "two-step-local-password";
const adminOf = (info: TestInfo) => ({
  email: `two-step-${info.project.name}@maxoff.local`,
  name: `Test Two-step (${info.project.name})`,
});
/** Invited before anybody turned it on, joins after, and has their own. */
const crewOf = (info: TestInfo) => ({
  email: `two-step-crew-${info.project.name}@maxoff.local`,
  name: `Test Joiner (${info.project.name})`,
});
let inviteLink = "";
const crewPassword = "two-step-crew-password";
const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);

/** An older set-up's entry may stand in the app beside theirs. */
const OLD_ENTRY = "Two MaxOff entries in your app? Use the other one, and delete the old one.";
/** On the screen whole, and nothing over it. */
async function inReach(button: Locator): Promise<void> {
  await expect(button).toBeInViewport({ ratio: 1 });
  await button.click({ trial: true });
}

type Saved = Awaited<ReturnType<ReturnType<Page["context"]>["storageState"]>>;
/** What each person's phone holds: the key the set-up screen gave, by email. */
const phones = new Map<string, string>();
/** Sessions kept from one test to the next. */
const sessions = new Map<"owner" | "admin before" | "crew", Saved>();

/** Whose sign-ins ask for a code, as the database has it. */
async function asked(): Promise<string[]> {
  const rows = await serviceSelect<{ email: string }>(
    "members?second_step_since=not.is.null&select=email",
  );
  return rows.map((row) => row.email).sort();
}
const switchedOff = () =>
  serviceUpdate("members?second_step_since=not.is.null", { second_step_since: null });

/** Adds the key to this person's phone, as they would by hand. Returns it. */
async function addToPhone(page: Page, email: string): Promise<string> {
  const key = await keyOnScreen(page);
  phones.set(email, key);
  return key;
}

const phoneCode = (email: string) => codeFrom(phones.get(email) as string);

/** Me, with its line as it should be. */
async function meSays(page: Page, how: "On" | "Off"): Promise<void> {
  await page.goto("/me");
  await hydrated(page);
  await expect(line(page)).toHaveText(`Two-step sign-in${how}`);
}

async function passCode(page: Page, email: string): Promise<void> {
  await codeScreen(page, "Enter your code");
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

async function signInWithCode(page: Page, email: string): Promise<void> {
  await enterPassword(page, email, password);
  await passCode(page, email);
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
}

/** Somebody turns it on in Me, with a new key on their phone. */
async function chooseIt(page: Page, email: string): Promise<void> {
  await meSays(page, "Off");
  phones.set(email, await turnOnFromMe(page));
}

/** How many sign-ins of this person are on record. */
async function logins(email: string): Promise<number> {
  const id = await memberIdOf(email);
  return (await serviceSelect(`session_events?member_id=eq.${id}&kind=eq.login&select=id`)).length;
}

/** Whether a session still lives, asked as its device does when its token runs out. */
async function stillLives(refreshToken: string): Promise<boolean> {
  const { url, apikey } = supabaseAuth();
  const again = await fetch(`${url}/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return again.ok;
}

test.beforeAll(async ({}, info) => {
  await switchedOff();
  await removeAuthenticators(await memberIdOf(USERS.owner.email));
  const admin = adminOf(info);
  const { id } = await inviteFixturePerson(admin.email, admin.name, "admin");
  await acceptFixtureInvite(id, admin.email, password);
  // Here for a while already: their sign-in lands on Today, not on a new joiner's welcome.
  await serviceDelete(`member_onboarding?member_id=eq.${id}`);
  const crew = crewOf(info);
  inviteLink = (await inviteFixturePerson(crew.email, crew.name, "staff")).link;
});

test.afterAll(async ({ browser }, info) => {
  await switchedOff();
  await removeAuthenticators(await memberIdOf(USERS.owner.email));
  await removeFixturePerson(adminOf(info).email);
  await removeFixturePerson(crewOf(info).email);
  // The Owner's first code ended the session every other spec starts from: a new one in its place.
  const context = await browser.newContext({ baseURL: info.project.use.baseURL as string });
  const page = await context.newPage();
  await signIn(page, USERS.owner.email, USERS.owner.password);
  await context.storageState({ path: storageStateFor("owner") });
  await context.close();
});

test("off, as it is for everybody until they turn it on", async ({ page }, info) => {
  const admin = adminOf(info);
  await enterPassword(page, admin.email, password);
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
  sessions.set("admin before", await page.context().storageState());
  await meSays(page, "Off");
  await expect(line(page)).toHaveAttribute("href", "/second-step?setup=1");
  // The code screen is nobody's while no code is owed, and its old address in Settings is Me's.
  await page.goto("/second-step");
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/settings/sign-in");
  await expect(page).toHaveURL(/\/me$/);
});

test("the Owner turns theirs on in Me, and nobody else's changes", async ({ page }, info) => {
  const { email, password } = USERS.owner;
  if (isPhone(info)) await runInstalled(page);
  await signIn(page, email, password);
  // "Not now" on the set-up comes back here, and nothing is on.
  await meSays(page, "Off");
  await line(page).click();
  await expect(page).toHaveURL(/\/second-step\?setup=1$/);
  await codeScreen(page, "Set up two-step sign-in");
  await expect(page.getByText("Keep the key. A lost phone needs it.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(line(page)).toHaveText("Two-step sign-inOff");

  await line(page).click();
  await codeScreen(page, "Set up two-step sign-in");
  if (isPhone(info)) {
    await expect(page.locator('[data-slot="second-step-open"]')).toHaveAttribute(
      "href",
      /^otpauth:\/\/totp\/MaxOff%20%28test%29:/,
    );
  } else {
    await expect(page.getByAltText("QR code for your authenticator app")).toBeVisible();
  }
  const key = await addToPhone(page, email);

  // Too short, then wrong: each says so beside the box, and nothing is on.
  await code(page).fill("123");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Enter the 6 digits from your authenticator app.")).toBeVisible();
  await code(page).fill(wrongCodeFor(key));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await expect(code(page)).toBeFocused();
  await expect(code(page)).toHaveValue("");
  expect(await asked()).toEqual([]);

  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(line(page)).toHaveText("Two-step sign-inOn");
  expect(await asked(), "the Owner, and nobody else").toEqual([email]);
  sessions.set("owner", await page.context().storageState());
  // The set-up is no part of the way back.
  await expectBackStack(page, [{ url: /\/today$/ }]);
});

test("whoever was signed in carries on, and an Admin who chose nothing signs in as always", async ({
  browser,
  page,
  baseURL,
}, info) => {
  const context = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("admin before") as Saved,
  });
  const before = await context.newPage();
  await meSays(before, "Off");
  await before.goto("/tasks");
  await expect(before).toHaveURL(/\/tasks$/);
  expect((await context.request.get("/api/notifications/unread")).status()).toBe(200);
  await context.close();

  await enterPassword(page, adminOf(info).email, password, { next: "/tasks/all" });
  await expect(page).toHaveURL(/\/tasks\/all$/);
});

test("an Admin turns it on in Me, if they want it", async ({ page }, info) => {
  const { email } = adminOf(info);
  const id = await memberIdOf(email);
  if (isPhone(info)) await runInstalled(page);
  await enterPassword(page, email, password);
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);

  // "Not now" leaves it as it was.
  await meSays(page, "Off");
  await line(page).click();
  await expect(page).toHaveURL(/\/second-step\?setup=1$/);
  await codeScreen(page, "Set up two-step sign-in");
  // Somebody can reset an Admin's, so the key is not theirs to keep.
  await expect(page.getByText("Keep the key.")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(line(page)).toHaveText("Two-step sign-inOff");
  expect(await asked()).toEqual([USERS.owner.email]);
  // A tap made before the page is live takes this page's place too (`pre-hydration.ts`).
  await expect(line(page)).toHaveAttribute("data-view-link", "");
  await expect(line(page)).toHaveAttribute("data-live", "");

  await line(page).click();
  await codeScreen(page, "Set up two-step sign-in");
  // They took so long that Auth let go of the key: the screen says so, with a new one.
  const runOut = await addToPhone(page, email);
  await removeAuthenticators(id);
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("That key has run out.")).toBeVisible();
  const key = page.locator('[data-slot="second-step-key"]:visible');
  await expect(key).not.toHaveText(runOut);
  phones.set(email, await key.innerText());
  // On the way back from the app the phone loads MaxOff again, with a key of its own: the one they added counts.
  await page.reload();
  await codeScreen(page, "Set up two-step sign-in");
  expect(await keyOnScreen(page)).not.toBe(phones.get(email));
  await code(page).fill(wrongCodeFor(phones.get(email) as string));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("If MaxOff was in your app already")).toBeVisible();
  expect(await asked()).toEqual([USERS.owner.email]);
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(line(page)).toHaveText("Two-step sign-inOn");
  expect(await asked(), "the Owner, and this Admin").toEqual([USERS.owner.email, email].sort());
  // The set-up is no part of the way back, and once it is on there is nothing to set up.
  await expectBackStack(page, [{ url: /\/today$/ }]);
  await page.goto("/second-step?setup=1");
  await expect(page).toHaveURL(/\/me$/);
  // Another device of theirs signed in without a code: Auth ends that session, and they sign in again there.
  const other = (sessions.get("admin before") as Saved).cookies;
  expect(await stillLives(refreshTokenFrom(other))).toBe(false);
});

test("then every sign-in asks for the code, and nothing opens before", async ({ page }, info) => {
  const { email } = adminOf(info);
  const before = await logins(email);
  await enterPassword(page, email, password, { next: "/tasks/all" });
  await expect(page).toHaveURL(/\/second-step\?next=%2Ftasks%2Fall$/);
  await codeScreen(page, "Enter your code");
  await expectNoHorizontalScroll(page);
  // Nothing of the app is theirs yet: every screen comes back here, and every read is refused.
  for (const path of ["/today", "/me", "/tasks", "/clients"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/second-step$/);
  }
  expect((await page.request.get("/api/notifications/unread")).status()).toBe(401);
  expect(await logins(email), "not a sign-in yet").toBe(before);

  await page.goto("/second-step?next=%2Ftasks%2Fall");
  await codeScreen(page, "Enter your code");
  await page.getByRole("button", { name: "Lost your phone?" }).click();
  await expect(page.locator('[data-slot="second-step-lost-help"]')).toHaveText(
    "Ask the Owner to reset it. Then turn it on again in Me.",
  );
  await code(page).fill(wrongCodeFor(phones.get(email) as string));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await expect(page.getByText(OLD_ENTRY)).toBeVisible();
  // With the longest of its words, the button is still there to tap.
  await expectNoHorizontalScroll(page);
  await inReach(page.getByRole("button", { name: "Continue" }));

  // The two halves an app shows, with their space.
  const digits = phoneCode(email);
  await code(page).fill(`${digits.slice(0, 3)} ${digits.slice(3)}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/tasks\/all$/);
  expect(await logins(email), "recorded once the code has passed").toBe(before + 1);
});

test("Sign out leaves the code screen", async ({ page }, info) => {
  await enterPassword(page, adminOf(info).email, password);
  await codeScreen(page, "Enter your code");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
  await page.goto("/second-step");
  await expect(page).toHaveURL(/\/login\?next=%2Fsecond-step$/);
});

/** Another password: Auth refuses the one they have. */
const newPassword = () => (password = `${password}-2`);

/** Opens the newest "set your password" email of this person, asked for on the sign-in page. */
async function openResetLink(page: Page, email: string, baseURL: string | undefined) {
  const asked = wallClock();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByText("a link is on its way")).toBeVisible();
  await followAuthLink(page, confirmLinkFrom(await latestEmailTo(email, asked), baseURL));
}

test("Crew: invited, they join with a password, and turn theirs on in Me", async ({
  page,
}, info) => {
  const { email } = crewOf(info);
  if (isPhone(info)) await runInstalled(page);
  await followAuthLink(page, inviteLink);
  await chooseNewPassword(page, crewPassword);
  await expect(page).toHaveURL(/\/me\?welcome=1$/);
  await hydrated(page);
  await expect(line(page)).toHaveText("Two-step sign-inOff");
  expect(await asked()).not.toContain(email);

  await line(page).click();
  await codeScreen(page, "Set up two-step sign-in");
  // The Owner can reset theirs, so the key is not theirs to keep.
  await expect(page.getByText("Keep the key.")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  // Back in the welcome they left, with its steps still to do: after "Not now", and once it is on.
  const welcome = page.locator('[data-slot="welcome"]');
  await page.getByRole("link", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/me\?welcome=1$/);
  await expect(welcome).toBeVisible();
  phones.set(email, await turnOnFromMe(page));
  await expect(page).toHaveURL(/\/me\?welcome=1$/);
  await expect(welcome).toBeVisible();
  expect(await asked(), "each their own").toEqual(
    [USERS.owner.email, adminOf(info).email, email].sort(),
  );
});

test("Crew: a new sign-in asks for the code before the day starts", async ({ page }, info) => {
  const { email } = crewOf(info);
  // Here for a while already: their sign-in lands on My Day, not on a new joiner's welcome.
  await serviceDelete(`member_onboarding?member_id=eq.${await memberIdOf(email)}`);
  await enterPassword(page, email, crewPassword);
  // Nothing of the day behind it: only the code, and what to do without the phone.
  await codeScreen(page, "Enter your code");
  await expect(page).toHaveURL(/\/second-step$/);
  await expectNoHorizontalScroll(page);
  await expect(page.locator('[data-slot^="start-day"]')).toHaveCount(0);
  await page.goto("/my-day");
  await codeScreen(page, "Enter your code");
  await page.getByRole("button", { name: "Lost your phone?" }).click();
  await expect(page.locator('[data-slot="second-step-lost-help"]')).toHaveText(
    "Ask the Owner to reset it. Then turn it on again in Me.",
  );
  await passCode(page, email);
  await expect(page).toHaveURL(/\/my-day$/);
  await answerStartPrompt(page);
  sessions.set("crew", await page.context().storageState());
});

test("a forgotten password: the code comes before a new one", async ({ page, baseURL }, info) => {
  const { email } = adminOf(info);
  await openResetLink(page, email, baseURL);
  await expect(page).toHaveURL(/\/second-step\?next=%2Fset-password$/);
  await codeScreen(page, "Enter your code");
  // The link alone sets none.
  await page.goto("/set-password");
  await expect(page).toHaveURL(/\/second-step\?next=%2Fset-password$/);
  await codeScreen(page, "Enter your code");
  await page.getByRole("button", { name: "Lost your phone?" }).click();
  await expect(page.locator('[data-slot="second-step-lost-help"]')).toHaveText(
    "Ask the Owner to reset it. Then ask for a new link.",
  );
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await chooseNewPassword(page, newPassword());
  await expect(page).toHaveURL(/\/today$/);
});

test("Crew's lost phone: the Owner resets it, and a password is enough until it is on again", async ({
  browser,
  baseURL,
}, info) => {
  const crew = crewOf(info);
  // The lost phone, signed in since the last test.
  const lost = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("crew") as Saved,
  });
  const page = await lost.newPage();
  await page.goto("/my-day");
  await hydrated(page);
  const refreshToken = refreshTokenFrom(await lost.cookies());
  // Another device of theirs, at the code when the reset comes.
  const other = await browser.newContext({
    baseURL: baseURL as string,
    storageState: { cookies: [], origins: [] },
  });
  const waiting = await other.newPage();
  await enterPassword(waiting, crew.email, crewPassword);
  await codeScreen(waiting, "Enter your code");

  const owner = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("owner") as Saved,
  });
  const screen = await owner.newPage();
  await screen.goto(`/people/${await memberIdOf(crew.email)}`);
  await hydrated(screen);
  const menu = screen.getByRole("button", { name: `Actions for ${crew.name}` });
  await menu.click();
  await screen.getByRole("menuitem", { name: "Reset two-step sign-in" }).click();
  const ask = screen.getByRole("alertdialog", {
    name: `Reset ${crew.name}'s two-step sign-in?`,
  });
  await expect(ask).toContainText(
    `Only a password signs ${crew.name} in until they turn it on again.`,
  );
  await ask.getByRole("button", { name: "Reset" }).click();
  await expect(screen.getByText("Two-step sign-in is reset")).toBeVisible();
  // Nothing is left to reset.
  await expect(ask).toHaveCount(0);
  await menu.click();
  await expect(screen.getByRole("menuitem", { name: "Change sign-in email" })).toBeVisible();
  await expect(screen.getByRole("menuitem", { name: "Reset two-step sign-in" })).toHaveCount(0);
  await owner.close();

  // The lost phone's session is over.
  expect(await stillLives(refreshToken)).toBe(false);
  // On the phone itself, MaxOff still open: the next tap ends at sign-in. So does a code sent from the other.
  await page.locator('[data-nav="tasks"]:visible').first().click();
  await expect(page).toHaveURL(/\/login\?reason=ended$/);
  await expect(page.locator('[data-slot="form-alert"]')).toHaveText("Please sign in again.");
  await code(waiting).fill(phoneCode(crew.email));
  await waiting.getByRole("button", { name: "Continue" }).click();
  await expect(waiting).toHaveURL(/\/login\?reason=ended$/);
  await expect(waiting.locator('[data-slot="form-alert"]')).toHaveText("Please sign in again.");
  await other.close();

  await enterPassword(page, crew.email, crewPassword);
  await expect(page).toHaveURL(/\/my-day$/);
  await chooseIt(page, crew.email);
  await lost.close();
});

test("an Admin turns it off in Me, with a code: a password is enough, everywhere they are", async ({
  browser,
  page,
  baseURL,
}, info) => {
  const { email } = adminOf(info);
  if (isPhone(info)) await runInstalled(page);
  await signInWithCode(page, email);
  const other = await browser.newContext({
    baseURL: baseURL as string,
    storageState: { cookies: [], origins: [] },
    serviceWorkers: "block",
  });
  const elsewhere = await other.newPage();
  await signInWithCode(elsewhere, email);
  // The question's code lost on the way: the tap says so, and the next one asks.
  const lost = await loseCode(elsewhere, "two-step-turn-off");
  await meSays(elsewhere, "On");
  await lost.asked();
  await line(elsewhere).click();
  await expect(
    elsewhere.locator("[data-sonner-toast]", { hasText: "Couldn't reach MaxOff" }).first(),
  ).toBeVisible();
  lost.arrive();
  await line(elsewhere).click();
  await expect(elsewhere.getByRole("dialog", { name: "Turn off two-step sign-in?" })).toBeVisible();

  await meSays(page, "On");
  await line(page).click();
  const ask = page.getByRole("dialog", { name: "Turn off two-step sign-in?" });
  await expect(ask).toContainText("Then only your password signs you in.");
  await expectNoHorizontalScroll(page);
  await expectBackStack(page, [{ closes: ask, url: /\/me$/ }]);
  await line(page).click();
  await code(page).fill(wrongCodeFor(phones.get(email) as string));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(ask.getByText("That code didn't work.")).toBeVisible();
  await expect(ask.getByText(OLD_ENTRY)).toBeVisible();
  await ask.getByRole("button", { name: "Lost your phone?" }).click();
  await expect(ask.locator('[data-slot="second-step-lost-help"]')).toHaveText(
    "Ask the Owner to reset it. Then turn it on again in Me.",
  );
  await expectNoHorizontalScroll(page);
  await inReach(ask.getByRole("button", { name: "Turn off" }));
  if (isPhone(info)) {
    // The room a keyboard leaves on a small phone.
    const whole = page.viewportSize()!;
    await page.setViewportSize({ ...whole, height: 400 });
    await inReach(ask.getByRole("button", { name: "Turn off" }));
    // What the button lies over is reached by scrolling to it.
    await inReach(ask.getByRole("button", { name: "Lost your phone?" }));
    await page.setViewportSize(whole);
  }
  expect(await asked()).toContain(email);
  await code(page).fill(phoneCode(email));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("Two-step sign-in is off")).toBeVisible();
  await expect(ask).toHaveCount(0);
  await expect(line(page)).toHaveText("Two-step sign-inOff");
  expect(await asked(), "nobody else's changes").toEqual(
    [USERS.owner.email, crewOf(info).email].sort(),
  );
  // Nobody is signed out by it: not here, nor on their other device.
  await page.goto("/tasks");
  await expect(page).toHaveURL(/\/tasks$/);
  expect(await stillLives(refreshTokenFrom(await page.context().cookies()))).toBe(true);
  expect(await stillLives(refreshTokenFrom(await other.cookies()))).toBe(true);
  await other.close();

  await page.context().clearCookies();
  await enterPassword(page, email, password);
  await expect(page).toHaveURL(/\/today$/);
  // Off is off: a forgotten password takes no code either.
  await page.context().clearCookies();
  await openResetLink(page, email, baseURL);
  await chooseNewPassword(page, newPassword());
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
  await chooseIt(page, email);
});

test("the Owner turns theirs off with a code, and nobody else's changes", async ({
  browser,
  page,
  baseURL,
}, info) => {
  const { email } = USERS.owner;
  const owner = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("owner") as Saved,
  });
  const screen = await owner.newPage();
  await meSays(screen, "On");
  await line(screen).click();
  const ask = screen.getByRole("dialog", { name: "Turn off two-step sign-in?" });
  await expect(ask).toContainText("Then only your password signs you in.");
  await ask.getByRole("button", { name: "Lost your phone?" }).click();
  await expect(ask.locator('[data-slot="second-step-lost-help"]')).toContainText(
    "Add the key you kept to your new phone",
  );
  await code(screen).fill(phoneCode(email));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(screen.getByText("Two-step sign-in is off")).toBeVisible();
  await expect(line(screen)).toHaveText("Two-step sign-inOff");
  await owner.close();
  expect(await asked()).toEqual([adminOf(info).email, crewOf(info).email].sort());

  await enterPassword(page, email, USERS.owner.password);
  await expect(page).toHaveURL(/\/today$/);
  await page.context().clearCookies();
  await enterPassword(page, adminOf(info).email, password);
  await codeScreen(page, "Enter your code");
});

test("an app still set up while it is off: its code before a new password, and to turn it on", async ({
  page,
  baseURL,
}, info) => {
  // Set up, and the choice itself never arrived: Auth takes no new password without the code of an app it knows.
  const { email } = adminOf(info);
  await serviceUpdate(`members?email=eq.${encodeURIComponent(email)}`, { second_step_since: null });
  await openResetLink(page, email, baseURL);
  await expect(page).toHaveURL(/\/second-step\?next=%2Fset-password$/);
  await passCode(page, email);
  await chooseNewPassword(page, newPassword());
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
  await meSays(page, "Off");
  await line(page).click();
  await codeScreen(page, "Enter your code");
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(line(page)).toHaveText("Two-step sign-inOn");
  expect(await asked()).toContain(email);
});

test("a new role changes nothing: theirs is still on", async ({ page }, info) => {
  const { email } = adminOf(info);
  const before = await logins(email);
  await enterPassword(page, email, password);
  await codeScreen(page, "Enter your code");
  await serviceUpdate(`members?email=eq.${encodeURIComponent(email)}`, { role: "staff" });
  expect(await asked()).toContain(email);
  await passCode(page, email);
  await expect(page).toHaveURL(/\/my-day$/);
  expect(await logins(email)).toBe(before + 1);
  await answerStartPrompt(page);
  await meSays(page, "On");
});
