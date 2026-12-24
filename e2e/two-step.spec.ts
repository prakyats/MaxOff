import type { Page, TestInfo } from "@playwright/test";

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
  twoStepButton,
  twoStepLine as line,
  twoStepStatus as status,
} from "./two-step-screens";

/**
 * Two-step sign-in (v7.5, ADR-0019), off until the Owner turns it on: then a must for the Owner, and each
 * Admin's own choice. The whole way through the screens, in the order it happens: off; the Owner sets their
 * own code up and turns it on; whoever was signed in carries on, and an Admin who chose nothing signs in as
 * always; an Admin turns it on in Me, and every sign-in of theirs after asks for the code; Crew and a new Admin
 * are not asked; a forgotten password; a lost phone, reset by the Owner; an Admin turns theirs off in Me; the
 * Owner off, and on again; an Admin made Crew. What a sign-in without its code may read or do in the database is pgTAP 208's, for
 * every table and function.
 *
 * The switch is the whole organisation's, so this file runs in the serial chain (`WORKING_HOURS_SPECS`,
 * playwright.config.ts: 1280, then 375, then 430 px, one test at a time), and puts back what it changes:
 * the switch, the Owner's authenticator and saved session, and its own Admin.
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
/** Invited as an Admin before the switch is turned on, joins while it is, and never chooses it. */
const joinerOf = (info: TestInfo) => ({
  email: `two-step-joiner-${info.project.name}@maxoff.local`,
  name: `Test Joiner (${info.project.name})`,
});
let inviteLink = "";
let joinerPassword = "";
const isPhone = (info: TestInfo) => /-(375|430)$/.test(info.project.name);

type Saved = Awaited<ReturnType<ReturnType<Page["context"]>["storageState"]>>;
/** What each person's phone holds: the key the set-up screen gave, by email. */
const phones = new Map<string, string>();
/** Sessions kept from one test to the next. */
const sessions = new Map<"owner" | "admin before", Saved>();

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

async function signInWithCode(page: Page, email: string): Promise<void> {
  await enterPassword(page, email, password);
  await codeScreen(page, "Enter your code");
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
}

/** An Admin turns it on in Me, with a new key on their phone. */
async function chooseIt(page: Page, email: string): Promise<void> {
  await meSays(page, "Off");
  phones.set(email, await turnOnFromMe(page));
}

/** How many sign-ins of this person are on record. */
async function logins(email: string): Promise<number> {
  const id = await memberIdOf(email);
  return (await serviceSelect(`session_events?member_id=eq.${id}&kind=eq.login&select=id`)).length;
}

/** The second in which this person last signed in, as the server wrote it down. */
async function lastSignIn(email: string): Promise<number> {
  const id = await memberIdOf(email);
  const [login] = await serviceSelect<{ at: string }>(
    `session_events?member_id=eq.${id}&kind=eq.login&select=at&order=at.desc&limit=1`,
  );
  return second(new Date(login!.at));
}

const second = (at: Date) => Math.floor(at.getTime() / 1000);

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
  const joiner = joinerOf(info);
  inviteLink = (await inviteFixturePerson(joiner.email, joiner.name, "admin")).link;
});

test.afterAll(async ({ browser }, info) => {
  await switchedOff();
  await removeAuthenticators(await memberIdOf(USERS.owner.email));
  await removeFixturePerson(adminOf(info).email);
  await removeFixturePerson(joinerOf(info).email);
  // The Owner's first code ended the session every other spec starts from: a new one in its place.
  const context = await browser.newContext({ baseURL: info.project.use.baseURL as string });
  const page = await context.newPage();
  await signIn(page, USERS.owner.email, USERS.owner.password);
  await context.storageState({ path: storageStateFor("owner") });
  await context.close();
});

test("off, as it is for everybody until the Owner turns it on", async ({ page }, info) => {
  const admin = adminOf(info);
  await enterPassword(page, admin.email, password);
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
  sessions.set("admin before", await page.context().storageState());
  // An Admin reads how it stands, and has nothing to open: the switch is the Owner's.
  await meSays(page, "Off");
  await expect(line(page)).not.toHaveAttribute("href", /./);
  await expect(line(page).locator("svg")).toHaveCount(0);
  // The code screen is nobody's while no code is owed, nor the set-up while there is nothing to turn on.
  await page.goto("/second-step");
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/second-step?setup=1");
  await expect(page).toHaveURL(/\/me$/);
  await page.goto("/settings/sign-in");
  await expect(page).toHaveURL(/\/forbidden(\?|$)/);
});

test("the Owner sets up their own code first, and that turns it on", async ({ page }, info) => {
  const { email, password } = USERS.owner;
  if (isPhone(info)) await runInstalled(page);
  await signIn(page, email, password);
  await page.goto("/me");
  await hydrated(page);
  await line(page).click();
  await expect(page).toHaveURL(/\/settings\/sign-in$/);
  await expect(status(page)).toHaveText("· Off");

  // Back closes the question; nothing is on yet.
  await twoStepButton(page).click();
  const ask = page.getByRole("dialog", { name: "Turn on two-step sign-in?" });
  await expect(ask).toContainText("Each Admin can then turn it on for themselves, in Me.");
  await expectBackStack(page, [{ closes: ask, url: /\/settings\/sign-in$/ }]);
  // "Not now" on the set-up comes back here.
  await twoStepButton(page).click();
  await ask.getByRole("button", { name: "Set up my code" }).click();
  await expect(page).toHaveURL(/\/second-step\?setup=1$/);
  await codeScreen(page, "Set up two-step sign-in");
  await expect(page.getByText("Keep the key. A lost phone needs it.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByRole("link", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/settings\/sign-in$/);
  await expect(status(page)).toHaveText("· Off");

  await twoStepButton(page).click();
  await ask.getByRole("button", { name: "Set up my code" }).click();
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
  await expect(page).toHaveURL(/\/settings\/sign-in$/);
  await expect(status(page)).toHaveText("· On");
  await expect(page.locator('[data-slot="two-step"]')).toContainText("Each Admin chooses in Me.");
  expect(await asked(), "the Owner, and no Admin").toEqual([email]);
  sessions.set("owner", await page.context().storageState());
  // The set-up is no part of the way back.
  await expectBackStack(page, [{ url: /\/me$/ }]);
  await hydrated(page);
  await expect(line(page)).toHaveText("Two-step sign-inOn");
  await page.goto("/settings");
  await expect(page.locator("#settings-line-sign-in")).toHaveText("Two-step sign-in is on");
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

test("Crew sign in as always", async ({ page }) => {
  const { email, password } = USERS.staff;
  await enterPassword(page, email, password);
  await expect(page).toHaveURL(/\/my-day$/);
  await answerStartPrompt(page);
  await page.goto("/me");
  await hydrated(page);
  await expect(page.locator('[data-slot="me-settings"]')).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  await page.goto("/second-step?setup=1");
  await expect(page).toHaveURL(/\/my-day$/);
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

test("somebody invited as an Admin joins with a password, and may choose it later", async ({
  page,
}, info) => {
  joinerPassword = password;
  await followAuthLink(page, inviteLink);
  await chooseNewPassword(page, joinerPassword);
  await expect(page).toHaveURL(/\/me\?welcome=1$/);
  await hydrated(page);
  await expect(line(page)).toHaveText("Two-step sign-inOff");
  await expect(line(page)).toHaveAttribute("href", "/second-step?setup=1");
  expect(await asked()).not.toContain(joinerOf(info).email);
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

test("a lost phone: the Owner resets it, and a password is enough until it is on again", async ({
  browser,
  page,
  baseURL,
}, info) => {
  const admin = adminOf(info);
  await signInWithCode(page, admin.email);
  await hydrated(page);
  const refreshToken = refreshTokenFrom(await page.context().cookies());
  // Another device of theirs, at the code when the reset comes.
  const other = await browser.newContext({
    baseURL: baseURL as string,
    storageState: { cookies: [], origins: [] },
  });
  const waiting = await other.newPage();
  await enterPassword(waiting, admin.email, password);
  await codeScreen(waiting, "Enter your code");

  const owner = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("owner") as Saved,
  });
  const screen = await owner.newPage();
  await screen.goto(`/people/${await memberIdOf(admin.email)}`);
  await hydrated(screen);
  const menu = screen.getByRole("button", { name: `Actions for ${admin.name}` });
  await menu.click();
  await screen.getByRole("menuitem", { name: "Reset two-step sign-in" }).click();
  const ask = screen.getByRole("alertdialog", {
    name: `Reset ${admin.name}'s two-step sign-in?`,
  });
  await expect(ask).toContainText(
    `Only a password signs ${admin.name} in until they turn it on again.`,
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
  await expect(page).toHaveURL(/\/login$/);
  await code(waiting).fill(phoneCode(admin.email));
  await waiting.getByRole("button", { name: "Continue" }).click();
  await expect(waiting).toHaveURL(/\/login\?reason=ended$/);
  await expect(waiting.locator('[data-slot="form-alert"]')).toHaveText("Please sign in again.");
  await other.close();

  await enterPassword(page, admin.email, password);
  await expect(page).toHaveURL(/\/today$/);
  await chooseIt(page, admin.email);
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
  expect(await asked()).toContain(email);
  await code(page).fill(phoneCode(email));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("Two-step sign-in is off")).toBeVisible();
  await expect(ask).toHaveCount(0);
  await expect(line(page)).toHaveText("Two-step sign-inOff");
  expect(await asked(), "the Owner's stays on").toEqual([USERS.owner.email]);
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

test("the Owner turns it off with a code, and on again: whoever has a code is asked again", async ({
  browser,
  page,
  baseURL,
}, info) => {
  const owner = await browser.newContext({
    baseURL: baseURL as string,
    storageState: sessions.get("owner") as Saved,
  });
  const screen = await owner.newPage();
  await screen.goto("/settings/sign-in");
  await hydrated(screen);
  await expect(status(screen)).toHaveText("· On");
  await twoStepButton(screen).click();
  const ask = screen.getByRole("dialog", { name: "Turn off two-step sign-in?" });
  await expect(ask).toContainText("Everyone keeps the code they set up");
  await code(screen).fill(wrongCodeFor(phones.get(USERS.owner.email) as string));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(ask.getByText("That code didn't work.")).toBeVisible();
  expect(await asked()).toContain(USERS.owner.email);
  await code(screen).fill(phoneCode(USERS.owner.email));
  await ask.getByRole("button", { name: "Turn off" }).click();
  await expect(screen.getByText("Two-step sign-in is off")).toBeVisible();
  await expect(ask).toHaveCount(0);
  await expect(status(screen)).toHaveText("· Off");
  expect(await asked()).toEqual([]);

  const { email } = adminOf(info);
  await enterPassword(page, email, password);
  await expect(page).toHaveURL(/\/today$/);
  await answerStartPrompt(page);
  await meSays(page, "Off");
  await expect(line(page)).not.toHaveAttribute("href", /./);

  // They kept their app, so Auth still takes no new password without its code.
  await page.context().clearCookies();
  await openResetLink(page, email, baseURL);
  await expect(page).toHaveURL(/\/second-step\?next=%2Fset-password$/);
  await codeScreen(page, "Enter your code");
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await chooseNewPassword(page, newPassword());
  await expect(page).toHaveURL(/\/today$/);

  // Signed in while it is off, with the password alone.
  const laptop = await browser.newContext({
    baseURL: baseURL as string,
    storageState: { cookies: [], origins: [] },
  });
  const open = await laptop.newPage();
  const signIns = await logins(email);
  await enterPassword(open, email, password);
  await expect(open).toHaveURL(/\/today$/);
  await expect.poll(() => logins(email)).toBe(signIns + 1);

  // A token says when it signed in by the second, and one from the very second it is turned on is asked
  // (pgTAP 207). So this one's second, as the server wrote it down, is over first.
  const signedIn = await lastSignIn(email);
  await expect.poll(() => second(wallClock())).toBeGreaterThan(signedIn);

  // On again, with the code the Owner has: for the Admin who has one, not for the one who never chose it.
  await twoStepButton(screen).click();
  await screen
    .getByRole("dialog", { name: "Turn on two-step sign-in?" })
    .getByRole("button", { name: "Set up my code" })
    .click();
  await codeScreen(screen, "Enter your code");
  await code(screen).fill(phoneCode(USERS.owner.email));
  await screen.getByRole("button", { name: "Turn on" }).click();
  await expect(screen).toHaveURL(/\/settings\/sign-in$/);
  await expect(status(screen)).toHaveText("· On");
  await owner.close();
  expect(await asked()).toEqual([USERS.owner.email, email].sort());
  // Whoever is signed in carries on; the next sign-in asks.
  await open.goto("/tasks");
  await expect(open).toHaveURL(/\/tasks$/);
  await laptop.close();
  await page.context().clearCookies();
  await enterPassword(page, email, password);
  await codeScreen(page, "Enter your code");
  await page.context().clearCookies();
  await enterPassword(page, joinerOf(info).email, joinerPassword);
  await expect(page).not.toHaveURL(/\/second-step/);
});

test("an Admin made Crew is asked for no code any more, not even where they stand", async ({
  page,
  baseURL,
}, info) => {
  const { email } = adminOf(info);
  const before = await logins(email);
  await enterPassword(page, email, password);
  await codeScreen(page, "Enter your code");
  await serviceUpdate(`members?email=eq.${encodeURIComponent(email)}`, { role: "staff" });
  expect(await asked()).toEqual([USERS.owner.email]);
  // The code screen is still open: what they enter no longer matters, and this is their sign-in.
  await code(page).fill(phoneCode(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/my-day$/);
  expect(await logins(email)).toBe(before + 1);
  // Nor before a new password.
  await page.context().clearCookies();
  await openResetLink(page, email, baseURL);
  await expect(page).toHaveURL(/\/set-password$/);
});
