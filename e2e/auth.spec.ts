import { expect, test } from "./fixtures";

import {
  acceptFixtureInvite,
  answerStartPrompt,
  confirmLinkFrom,
  followAuthLink,
  hydrated,
  inviteFixturePerson,
  latestEmailTo,
  removeFixturePerson,
  serviceUpdate,
  setPasswordFor,
  signIn,
  USERS,
} from "./helpers";
import { wallClock } from "./run-state";

/**
 * Sign in, sign out, the deactivated path and the recovery link (task 1.2), against
 * `next start` with the seeded local users. Every test here starts signed out.
 */
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("signed out", () => {
  // The Worker's own "__name is not defined" (20 Dec 2026) never shows here: only wrangler's bundle
  // had it. `tests/wrangler-keep-names.test.ts` holds that, and the smoke walk on a preview.
  test("the sign-in page runs its scripts without an error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    // The theme script ran: the page carries its theme class before anyone touches it.
    await expect(page.locator("html")).toHaveAttribute("class", /\b(light|dark)\b/);
    expect(errors).toEqual([]);
  });

  // A reset, or a code entered elsewhere, at that very moment: the password was right, the session is over.
  test("a sign-in that is over at once says to sign in again, and the next one opens", async ({
    page,
  }, info) => {
    const email = `ended-at-once-${info.project.name}@maxoff.local`;
    const password = "ended-local-password";
    const { id } = await inviteFixturePerson(email, "Test Ended At Once");
    try {
      await acceptFixtureInvite(id, email, password);
      await serviceUpdate(`members?id=eq.${id}`, { signed_out_at: "2099-01-01T00:00:00Z" });
      await page.goto("/login");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.locator('[data-slot="form-alert"]')).toHaveText("Please sign in again.");
      await expect(page).toHaveURL(/\/login\?reason=ended$/);

      await serviceUpdate(`members?id=eq.${id}`, { signed_out_at: null });
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).not.toHaveURL(/\/login/);
    } finally {
      await removeFixturePerson(email);
    }
  });

  test("a shell route redirects to sign in and comes back afterwards", async ({ page }) => {
    await page.goto("/people");
    await expect(page).toHaveURL(/\/login\?next=%2Fpeople$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await page.getByLabel("Email").fill(USERS.owner.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
  });

  test("a wrong password stays on the page with one neutral message", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(USERS.owner.email);
    await page.getByLabel("Password", { exact: true }).fill("definitely-not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator('[data-slot="form-alert"]')).toContainText(
      "Email or password is incorrect.",
    );
    await expect(page).toHaveURL(/\/login$/);
  });

  test("an unknown email gets the same message", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@maxoff.local");
    await page.getByLabel("Password", { exact: true }).fill("definitely-not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator('[data-slot="form-alert"]')).toContainText(
      "Email or password is incorrect.",
    );
  });

  test("a deactivated member is refused even with the right password", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(USERS.deactivated.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.deactivated.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator('[data-slot="form-alert"]')).toContainText(
      "This account is not active. Ask the Owner.",
    );
    await expect(page).toHaveURL(/\/login$/);
    // The session Supabase opened was ended again: the shell is still closed.
    await page.goto("/my-day");
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test("an unsafe next value is ignored", async ({ page }) => {
    await page.goto("/login?next=https://evil.example/phish");
    await page.getByLabel("Email").fill(USERS.staff.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.staff.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/my-day$/);
  });
});

test.describe("signed in", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the desktop path; the phone's is below");

  test("the Owner opening My Day lands on Today, never on No access; an Admin and the Crew keep My Day", async ({
    page,
    reloadGuard,
  }) => {
    // The Owner has no day (the Owner's re-check, 19 Dec 2026): an old link or a typed /my-day.
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await expect(page).toHaveURL(/\/today$/);
    // The redirect is answered from inside the page after the shell has streamed, so Next finishes
    // it as a document load, as it does the bounce to /forbidden it replaces.
    reloadGuard.allow(/\/today$/);
    await page.goto("/my-day");
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole("heading", { name: "No access" })).toHaveCount(0);
    // A redirect, not a page in history: back leaves the Today it landed on, not for /my-day.
    await page.goBack();
    await expect(page).not.toHaveURL(/\/my-day/);

    for (const who of [USERS.admin, USERS.staff]) {
      await page.context().clearCookies();
      await signIn(page, who.email, who.password);
      await page.goto("/my-day");
      await expect(page).toHaveURL(/\/my-day$/);
    }
  });

  test("Sign out of this device lives under Me only, asks first and closes the shell", async ({
    page,
  }) => {
    await signIn(page, USERS.admin.email, USERS.admin.password);
    await expect(page).toHaveURL(/\/today$/);

    // The header offers Me, not a sign-out (kickoff 3b decision 1; v3.4: the avatar is a link).
    await expect(
      page.locator('[data-slot="top-bar"]:visible').getByText(/Log out|Sign out/),
    ).toHaveCount(0);

    await page.goto("/me");
    await page.getByRole("button", { name: "Sign out" }).click();
    // Notifications stop on the device, so it asks first (task 1.5, reworded in 3b.1).
    const confirm = page.getByRole("alertdialog", { name: "Sign out of this device?" });
    await expect(confirm).toContainText(
      "For a lost or shared device. Notifications stop reaching this device",
    );
    await confirm.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
    await expect(page.locator('[data-slot="form-alert"], [role="status"]').first()).toContainText(
      "You're signed out of this device",
    );

    await page.goto("/today");
    await expect(page).toHaveURL(/\/login\?next=%2Ftoday$/);
  });

  test("a tap that saves, once this device's session has ended: the page keeps what was typed and says so (v7.5)", async ({
    page,
    reloadGuard,
  }) => {
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/settings/company");
    await hydrated(page);
    const name = page.getByLabel("Company name");
    const before = await name.inputValue();
    await name.fill(`${before} typed`);
    const save = page.getByRole("button", { name: "Save company" });
    const notice = page.locator('[data-slot="signed-out-notice"]');

    await page.context().clearCookies();
    await save.click();
    await expect(notice).toContainText("You're signed out");
    await expect(page).toHaveURL(/\/settings\/company$/);
    await expect(name).toHaveValue(`${before} typed`);

    // Signed in from another tab, the same tap works and the notice goes.
    const other = await page.context().newPage();
    await signIn(other, USERS.owner.email, USERS.owner.password);
    await other.close();
    await name.fill(before);
    await save.click();
    await expect(page.getByText("Company profile saved")).toBeVisible();
    await expect(notice).toHaveCount(0);

    // A link opens the sign-in page, without the notice; signing in there goes on to it.
    await page.context().clearCookies();
    await save.click();
    await expect(notice).toBeVisible();
    await page.getByRole("link", { name: "People", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fpeople$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(notice).toHaveCount(0);
    await page.getByLabel("Email").fill(USERS.owner.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/people$/);
    await expect(notice).toHaveCount(0);

    // Or from here: Sign in comes back to this page.
    await page.goto("/settings/company");
    await hydrated(page);
    await page.context().clearCookies();
    await save.click();
    await expect(notice).toBeVisible();
    reloadGuard.allow(/\/login\?next=%2Fsettings%2Fcompany$/);
    await notice.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fcompany$/);
    await page.getByLabel("Email").fill(USERS.owner.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/settings\/company$/);
  });

  test("a sign-in page left open while another tab signs in goes on to the app (v7.5)", async ({
    page,
    reloadGuard,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    const other = await page.context().newPage();
    await signIn(other, USERS.owner.email, USERS.owner.password);
    await other.close();
    reloadGuard.allow(/\/(today)?$/);
    await page.getByLabel("Email").fill(USERS.owner.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/today$/);
  });

  test("the sign-in pages send a member home", async ({ page }) => {
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/today$/);
    await page.goto("/forgot-password");
    await expect(page).toHaveURL(/\/today$/);
  });
});

test("signed out with a form open over the page: the notice closes nothing, and Sign in comes back here (v7.5)", async ({
  page,
  reloadGuard,
}) => {
  await signIn(page, USERS.owner.email, USERS.owner.password);
  await page.clock.install();
  await page.goto("/clients");
  await hydrated(page);
  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.getByRole("dialog", { name: "New client" });
  const name = dialog.getByLabel("Client name");
  await name.fill("Typed before");

  await page.context().clearCookies();
  await dialog.getByRole("button", { name: "Create client" }).click();
  const notice = page.locator('[data-slot="signed-out-notice"]');
  await expect(notice).toContainText("You're signed out");
  await notice.getByText("You're signed out").click();
  await expect(name).toHaveValue("Typed before");

  // Back from another app a minute later, the page asks for nothing by itself: the words stay. A read ahead of
  // a link is not that, and on a busy machine the last ones leave as late as here.
  const asked: string[] = [];
  page.on("request", (request) => {
    const { rsc, "next-router-prefetch": ahead } = request.headers();
    if (rsc === "1" && !ahead) asked.push(request.url());
  });
  await page.clock.fastForward(60_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(1_500);
  expect(asked).toEqual([]);
  await expect(name).toHaveValue("Typed before");

  // Signed in from another tab meanwhile, Sign in goes straight back to the page.
  const other = await page.context().newPage();
  await signIn(other, USERS.owner.email, USERS.owner.password);
  await other.close();
  reloadGuard.allow(/\/(login\?next=%2F)?clients$/);
  await notice.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/clients$/);
  await hydrated(page);
  await expect(notice).toHaveCount(0);
});

test.describe("Staff on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout only");

  test("signs in and lands on My Day", async ({ page }) => {
    await signIn(page, USERS.staff.email, USERS.staff.password);
    await expect(page).toHaveURL(/\/my-day$/);
    await expect(page.locator("[data-slot='bottom-nav']")).toBeVisible();
  });

  test("signs out of this device from the Me tab", async ({ page }) => {
    await signIn(page, USERS.staff.email, USERS.staff.password);
    await page.goto("/me");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
  });
});

test.describe("recovery link", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "one run is enough");
  // Changes this user's password, so its steps run in order, and it puts the seeded password
  // back when it is done (2.6), so the next run finds the person as the seed left them.
  test.describe.configure({ mode: "serial" });

  test.afterAll(async () => {
    await setPasswordFor(USERS.reset.id, USERS.reset.password);
  });

  test("forgot password → email link → set password → signed in", async ({ page, baseURL }) => {
    const requested = wallClock();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(USERS.reset.email);
    await page.getByRole("button", { name: "Send me a link" }).click();
    await expect(page.locator('[data-slot="form-alert"], [role="status"]').first()).toContainText(
      "a link is on its way",
    );

    const link = confirmLinkFrom(await latestEmailTo(USERS.reset.email, requested), baseURL);

    // The page, then Continue (3cB review): the tap is what verifies the one-time token.
    await followAuthLink(page, link);
    await expect(page).toHaveURL(/\/set-password$/);

    const newPassword = `reset-new-${crypto.randomUUID().slice(0, 8)}`;
    await page.getByLabel("New password").fill("short");
    await page.getByLabel("Repeat it").fill("short");
    await page.getByRole("button", { name: "Save password and sign in" }).click();
    await expect(page.locator('[data-slot="field-error"]').first()).toContainText(
      "at least 12 characters",
    );

    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Repeat it").fill(`${newPassword}x`);
    await page.getByRole("button", { name: "Save password and sign in" }).click();
    await expect(page.locator('[data-slot="field-error"]').first()).toContainText("don't match");

    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Repeat it").fill(newPassword);
    await page.getByRole("button", { name: "Save password and sign in" }).click();
    // First open of the day for this person: the Start-day prompt (3b.1) asks on My Day.
    await answerStartPrompt(page);
    await expect(page).toHaveURL(/\/my-day$/);

    // The link was one-time: Continue on it again lands on sign in with the reason.
    await page.context().clearCookies();
    await followAuthLink(page, link);
    await expect(page).toHaveURL(/\/login\?reason=link$/);
    await expect(page.locator('[data-slot="form-alert"]')).toContainText(
      "expired or was already used",
    );

    await signIn(page, USERS.reset.email, newPassword);
    await expect(page).toHaveURL(/\/my-day$/);
  });

  test("a deactivated member's link opens nothing", async ({ page, baseURL }) => {
    const requested = wallClock();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(USERS.deactivated.email);
    await page.getByRole("button", { name: "Send me a link" }).click();
    await expect(page.locator('[data-slot="form-alert"], [role="status"]').first()).toContainText(
      "a link is on its way",
    );

    const link = confirmLinkFrom(await latestEmailTo(USERS.deactivated.email, requested), baseURL);

    // GoTrue issued the link (it knows nothing about members); the app ends the session at once.
    await followAuthLink(page, link);
    await expect(page).toHaveURL(/\/login\?reason=inactive$/);
    await expect(page.locator('[data-slot="form-alert"]')).toContainText("not active");
    await page.goto("/set-password");
    await expect(page).toHaveURL(/\/login\?next=%2Fset-password$/);
  });

  test("an unknown email gets the same answer", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("nobody@maxoff.local");
    await page.getByRole("button", { name: "Send me a link" }).click();
    await expect(page.locator('[data-slot="form-alert"], [role="status"]').first()).toContainText(
      "a link is on its way",
    );
  });
});

test.describe("set password without a link", () => {
  test("goes back to sign in", async ({ page }) => {
    await page.goto("/set-password");
    await expect(page).toHaveURL(/\/login\?next=%2Fset-password$/);
  });
});
