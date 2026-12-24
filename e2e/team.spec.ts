import { expect, test } from "./fixtures";

import {
  followAuthLink,
  memberIdOf,
  onBaseURL,
  openMyProfile,
  refreshTokenFrom,
  removeFixturePerson,
  signIn,
  storageStateFor,
  supabaseAuth,
  USERS,
} from "./helpers";

/**
 * Team (task 1.3): invite → one-time link → set password → profile; Copy invite link
 * invalidating the previous link; edit; deactivation killing a live session's refresh token;
 * reactivation; what Admins and Staff see. Desktop only: the row menus are the desktop path.
 */
const INVITEE = { email: "invitee@maxoff.local", name: "Invited Person" };
const INVITEE_PASSWORD = "invitee-chosen-password";
/** Where the Owner moves that sign-in in the email-change test (1.4). */
const MOVED_EMAIL = "moved@maxoff.local";
/** The "the invite went to a typo" path (1.4): invited, address moved, link replaced. */
const TYPO_EMAIL = "typo@maxoff.local";
const FIXED_EMAIL = "fixed@maxoff.local";
/** `browser.newContext()` inherits the test's storage state; these tabs must start signed out. */
const SIGNED_OUT = { storageState: { cookies: [], origins: [] } };

test.describe("Owner", () => {
  test.use({ storageState: storageStateFor("owner") });
  // The phone path is cards and a detail sheet, covered by `mobile.spec.ts` (task 1.5);
  // these drive the desktop row menus, which a phone never shows.
  test.skip(({ isMobile }) => Boolean(isMobile), "the row menus are the desktop path");
  // Every test here changes the same rows, in order.
  test.describe.configure({ mode: "serial" });

  // The people this block creates, under every address they end up with, so the block runs
  // again on a database an earlier run used (2.6). One worker runs the block, so nothing races.
  // Only in the project that runs it: `isMobile` is a test-scoped option, so the skip above is
  // decided after the hooks, and the phone projects' `beforeAll` used to remove these people in
  // the middle of the desktop run (4C: "This person is not on the team" on the email change).
  test.beforeAll(async ({}, info) => {
    if (info.project.use.isMobile) return;
    for (const email of [
      INVITEE.email,
      MOVED_EMAIL,
      "pending@maxoff.local",
      TYPO_EMAIL,
      FIXED_EMAIL,
    ]) {
      await removeFixturePerson(email);
    }
  });

  let firstLink = "";
  let secondLink = "";

  test("invites someone and gets a one-time link", async ({ page, baseURL }) => {
    await page.goto("/people");
    await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.locator('[data-slot="field-error"]').first()).toBeVisible();

    await page.getByLabel("Email").fill(INVITEE.email);
    await page.getByLabel("Full name").fill(INVITEE.name);
    await page.getByLabel("Job title").click();
    await page.getByRole("option", { name: "Graphic Designer" }).click();
    await page.getByRole("button", { name: "Send invite" }).click();

    await expect(page.getByRole("heading", { name: `${INVITEE.name} is invited` })).toBeVisible();
    // No sending domain locally: the dialog says so and shows the link.
    await expect(page.getByText("Email is not set up yet")).toBeVisible();
    const shown = await page.locator('[data-slot="invite-link"]').inputValue();
    expect(shown).toContain("type=invite");
    firstLink = onBaseURL(shown, baseURL);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const row = page.getByRole("row", { name: new RegExp(INVITEE.name) });
    await expect(row).toContainText("Invited");
    await expect(row).toContainText("Graphic Designer");
    await expect(row).toContainText(INVITEE.email);
  });

  test("Copy invite link issues a fresh link; the earlier one stops working", async ({
    page,
    browser,
    baseURL,
  }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: `Actions for ${INVITEE.name}` }).click();
    await page.getByRole("menuitem", { name: "Copy invite link" }).click();
    const input = page.locator('[data-slot="invite-link"]');
    await expect(input).toBeVisible();
    secondLink = onBaseURL(await input.inputValue(), baseURL);
    expect(secondLink).not.toBe(firstLink);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const invitee = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await invitee.newPage();
      // Every link is opened as a person does (3cB review): the page, then Continue.
      await followAuthLink(tab, firstLink);
      await expect(tab).toHaveURL(/\/login\?reason=link$/);

      await followAuthLink(tab, secondLink);
      await expect(tab).toHaveURL(/\/set-password$/);
      await tab.getByLabel("New password").fill(INVITEE_PASSWORD);
      await tab.getByLabel("Repeat it").fill(INVITEE_PASSWORD);
      await tab.getByRole("button", { name: "Save password and sign in" }).click();
      await expect(tab).toHaveURL(/\/me\?welcome=1$/);
      await expect(tab.locator('[data-slot="welcome"]')).toContainText(INVITEE.email);
      await expect(tab.getByRole("heading", { name: /Welcome, Invited/ })).toBeVisible();

      // The link was one-time.
      await tab.context().clearCookies();
      await followAuthLink(tab, secondLink);
      await expect(tab).toHaveURL(/\/login\?reason=link$/);

      // A new joiner's walkthrough is still open: every sign-in lands on the welcome screen until
      // it is finished or skipped (owner 2026-10-06; onboarding.spec.ts proves both ends).
      await signIn(tab, INVITEE.email, INVITEE_PASSWORD);
      await expect(tab).toHaveURL(/\/me\?welcome=1$/);
    } finally {
      await invitee.close();
    }

    await page.reload();
    // Active says nothing (owner 23 Dec 2026): the word "Invited" is gone.
    const joined = page.getByRole("row", { name: new RegExp(INVITEE.name) });
    await expect(joined).toBeVisible();
    await expect(joined.locator('[data-slot="status-badge-label"]')).toHaveCount(0);
  });

  test("edits a member's name, role and job title on their page", async ({ page }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: `Actions for ${INVITEE.name}` }).click();
    // Edit opens the person's page in edit mode: the edit pattern, not a dialog (3.4).
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    await page.getByLabel("Full name").fill("Invited Person Jr");
    await page.getByLabel("Role").click();
    await page.getByRole("option", { name: "Admin" }).click();
    await page.getByLabel("Job title").click();
    await page.getByRole("option", { name: "Video Editor" }).click();
    await page.locator('[data-slot="save-record"]').click();
    // Save names each change before anything is written (2.9): a role change is a permission.
    const confirm = page.getByRole("alertdialog", { name: "Save these changes?" });
    await expect(confirm).toContainText(
      `${INVITEE.name}'s name will change from ${INVITEE.name} to Invited Person Jr.`,
    );
    await expect(confirm).toContainText(`${INVITEE.name}'s role will change from Crew to Admin.`);
    await expect(confirm).toContainText(
      `${INVITEE.name}'s job title will change from Graphic Designer to Video Editor.`,
    );
    await confirm.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.goto("/people");
    const row = page.getByRole("row", { name: /Invited Person Jr/ });
    await expect(row).toContainText("Admin");
    await expect(row).toContainText("Video Editor");
  });

  test("changes a member's sign-in email; they sign in with the new one and their old password", async ({
    page,
    browser,
  }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "Actions for Invited Person Jr" }).click();
    await page.getByRole("menuitem", { name: "Change sign-in email" }).click();
    await expect(
      page.getByRole("heading", { name: "Change the sign-in for Invited Person Jr" }),
    ).toBeVisible();

    // An address that is already someone's is refused, and nothing changes.
    await page.getByLabel("New address").fill(USERS.owner.email);
    await page.getByRole("button", { name: "Change sign-in" }).click();
    await expect(page.locator('[data-slot="form-alert"]')).toContainText("already signs in");

    await page.getByLabel("New address").fill(MOVED_EMAIL);
    await page.getByRole("button", { name: "Change sign-in" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const row = page.getByRole("row", { name: /Invited Person Jr/ });
    await expect(row).toContainText(MOVED_EMAIL);
    await expect(row).not.toContainText(INVITEE.email);

    const moved = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await moved.newPage();
      // The old address is nobody's sign-in any more.
      await tab.goto("/login");
      await tab.getByLabel("Email").fill(INVITEE.email);
      await tab.getByLabel("Password", { exact: true }).fill(INVITEE_PASSWORD);
      await tab.getByRole("button", { name: "Sign in" }).click();
      await expect(tab.locator('[data-slot="form-alert"]')).toBeVisible();
      await expect(tab).toHaveURL(/\/login/);

      // The password and the session rules are untouched: same password, new address. Their
      // walkthrough is still open, so the sign-in lands on the welcome screen (owner 2026-10-06).
      await signIn(tab, MOVED_EMAIL, INVITEE_PASSWORD);
      await expect(tab).toHaveURL(/\/me\?welcome=1$/);
    } finally {
      await moved.close();
    }
  });

  test("moving an invited person's address kills their pending link; Copy invite link replaces it", async ({
    page,
    browser,
    baseURL,
  }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await page.getByLabel("Email").fill(TYPO_EMAIL);
    await page.getByLabel("Full name").fill("Typo Person");
    await page.getByRole("button", { name: "Send invite" }).click();
    const staleLink = onBaseURL(
      await page.locator('[data-slot="invite-link"]').inputValue(),
      baseURL,
    );
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Actions for Typo Person" }).click();
    await page.getByRole("menuitem", { name: "Change sign-in email" }).click();
    await expect(page.getByRole("dialog")).toContainText("pending invite link stops working");
    await page.getByLabel("New address").fill(FIXED_EMAIL);
    await page.getByRole("button", { name: "Change sign-in" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("row", { name: /Typo Person/ })).toContainText(FIXED_EMAIL);

    // GoTrue drops the confirmation token when the address moves, so the link the old address
    // was sent is dead. The Owner sends a fresh one, which is how the new address hears of it.
    await page.getByRole("button", { name: "Actions for Typo Person" }).click();
    await page.getByRole("menuitem", { name: "Copy invite link" }).click();
    const input = page.locator('[data-slot="invite-link"]');
    await expect(input).toBeVisible();
    const freshLink = onBaseURL(await input.inputValue(), baseURL);
    await page.getByRole("button", { name: "Done" }).click();

    const invitee = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await invitee.newPage();
      await followAuthLink(tab, staleLink);
      await expect(tab).toHaveURL(/\/login\?reason=link$/);

      await followAuthLink(tab, freshLink);
      await expect(tab).toHaveURL(/\/set-password$/);
    } finally {
      await invitee.close();
    }
  });

  test("revoking an invite closes its link; after reactivation a new link works even though the old one was opened", async ({
    page,
    browser,
    baseURL,
  }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    await page.getByLabel("Email").fill("pending@maxoff.local");
    await page.getByLabel("Full name").fill("Pending Person");
    await page.getByRole("button", { name: "Send invite" }).click();
    const pendingLink = onBaseURL(
      await page.locator('[data-slot="invite-link"]').inputValue(),
      baseURL,
    );
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Actions for Pending Person" }).click();
    await page.getByRole("menuitem", { name: "Revoke invite" }).click();
    await expect(
      page.getByRole("heading", { name: "Revoke Pending Person's invite?" }),
    ).toBeVisible();
    // The confirmation's one red button names what it does (ARCHITECTURE §14.1).
    await page.getByRole("button", { name: "Revoke Pending Person's invite" }).click();
    await expect(page.getByRole("row", { name: /Pending Person/ })).toContainText("Deactivated");

    const pending = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await pending.newPage();
      // GoTrue verifies the token (and confirms the sign-in); the app ends the session at once.
      await followAuthLink(tab, pendingLink);
      await expect(tab).toHaveURL(/\/login\?reason=inactive$/);

      await page.getByRole("button", { name: "Actions for Pending Person" }).click();
      await page.getByRole("menuitem", { name: "Reactivate" }).click();
      await expect(page.getByRole("row", { name: /Pending Person/ })).toContainText("Invited");

      // The sign-in is confirmed now, so GoTrue issues a recovery token; same route, same accept step.
      await page.getByRole("button", { name: "Actions for Pending Person" }).click();
      await page.getByRole("menuitem", { name: "Copy invite link" }).click();
      const input = page.locator('[data-slot="invite-link"]');
      await expect(input).toBeVisible();
      const shown = await input.inputValue();
      expect(shown).toContain("type=recovery");
      await page.getByRole("button", { name: "Done" }).click();

      await followAuthLink(tab, onBaseURL(shown, baseURL));
      await expect(tab).toHaveURL(/\/set-password$/);
    } finally {
      await pending.close();
    }
  });

  test("deactivating someone kills their live session, refresh token included", async ({
    page,
    browser,
    request,
  }) => {
    const leaver = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await leaver.newPage();
      await signIn(tab, USERS.leaver.email, USERS.leaver.password);
      await expect(tab).toHaveURL(/\/my-day$/);

      // Positive control: the captured refresh token works before the deactivation.
      const auth = supabaseAuth();
      const refresh = await request.post(`${auth.url}/token?grant_type=refresh_token`, {
        headers: { apikey: auth.apikey },
        data: { refresh_token: refreshTokenFrom(await leaver.cookies()) },
      });
      expect(refresh.ok(), "a live member's refresh token is accepted").toBe(true);
      const { refresh_token: liveToken } = (await refresh.json()) as { refresh_token: string };
      expect(liveToken).toBeTruthy();

      await page.goto("/people");
      await page.getByRole("button", { name: "Actions for Leaver Staff" }).click();
      await page.getByRole("menuitem", { name: "Deactivate" }).click();
      await expect(page.getByRole("heading", { name: "Deactivate Leaver Staff?" })).toBeVisible();
      await page.getByLabel("Reason (optional)").fill("Left the company");
      await page.getByRole("button", { name: "Deactivate Leaver Staff" }).click();
      await expect(page.getByRole("row", { name: /Leaver Staff/ })).toContainText("Deactivated");

      // The open tab's next request ends at sign-in …
      await tab.goto("/my-day");
      await expect(tab).toHaveURL(/\/login\?reason=inactive$/);

      // … and the refresh token that worked a moment ago is gone at GoTrue itself.
      const refused = await request.post(`${auth.url}/token?grant_type=refresh_token`, {
        headers: { apikey: auth.apikey },
        data: { refresh_token: liveToken },
      });
      expect(refused.ok(), "the deactivated person's refresh token is refused").toBe(false);
      expect(await refused.text()).toContain("refresh_token_not_found");
    } finally {
      await leaver.close();
    }
  });

  test("reactivating brings them back, and they can sign in again", async ({ page, browser }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "Actions for Leaver Staff" }).click();
    await page.getByRole("menuitem", { name: "Reactivate" }).click();
    // "Deactivated" goes; Active says nothing (owner 23 Dec 2026).
    const back = page.getByRole("row", { name: /Leaver Staff/ });
    await expect(back.locator('[data-slot="status-badge-label"]')).toHaveCount(0);
    await expect(back).toBeVisible();

    const leaver = await browser.newContext(SIGNED_OUT);
    try {
      const tab = await leaver.newPage();
      await signIn(tab, USERS.leaver.email, USERS.leaver.password);
      await expect(tab).toHaveURL(/\/my-day$/);
    } finally {
      await leaver.close();
    }
  });
});

/**
 * A person without a job title shows their role alone (owner 2026-10-01) on a phone's card, and
 * on a laptop no second line at all (PP-people-1: never the role again; the Role column says it):
 * never "No job title" and never a dangling " · ", in the People list, on their Profile (the record's own "Not added") and in the edit select ("None").
 * Read-only: nothing is saved. Many seeded people have no title ("Test Review Bulk A" among them).
 */
test.describe("no job title", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the role stands alone in the list, the Profile says Not added, the select offers None", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/people");
    await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
    // The phone's card subtitle, or the desktop Name cell's second line.
    const lines = isMobile
      ? page.locator('[data-slot="data-cards"] li span.text-xs')
      : page.locator("table tbody tr td:first-child p.text-xs");
    await expect(lines.first()).toBeVisible();
    const texts = (await lines.allInnerTexts()).map((text) => text.trim());
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      expect(text, "no stray separator").not.toMatch(/(^·|·$|·\s*·)/);
      expect(text).not.toContain("No job title");
    }
    if (isMobile) {
      // A card's line is the only place a phone names the role: alone, without a title.
      expect(texts).toContain("Crew");
    } else {
      // PP-people-1: on a laptop the second line is the job title or nothing, never the role
      // again (the Role column says it).
      expect(texts).not.toContain("Crew");
      const untitled = page.getByRole("row", { name: /Test Review Bulk A/ });
      await expect(untitled.locator("td:first-child p.text-xs")).toHaveCount(0);
      await expect(untitled.getByRole("cell", { name: "Crew", exact: true })).toBeVisible();
    }
    await expect(page.getByText("No job title")).toHaveCount(0);

    const id = await memberIdOf("review-bulk-a@maxoff.local");
    await page.goto(`/people/${id}`);
    const profile = page.locator('[data-slot="editable-record"]', {
      has: page.getByRole("heading", { name: "Profile", exact: true }),
    });
    const jobTitle = profile.locator('[data-slot="person-facts"] > div', { hasText: "Job title" });
    await expect(jobTitle.locator("dd")).toHaveText("Not added");
    await profile.locator('[data-slot="edit-record"]').click();
    await profile.getByLabel("Job title").click();
    await expect(page.getByRole("option", { name: "None", exact: true })).toBeVisible();
    await expect(page.getByText("No job title")).toHaveCount(0);
  });

  test("a long sign-in email on a person's card goes on at the @", async ({ page, isMobile }) => {
    test.skip(Boolean(isMobile), "a phone gives it a whole line");
    await page.goto(`/people/${await memberIdOf("review-leave-mobile-lg@maxoff.local")}`);
    const profile = page.locator('[data-slot="person-profile"]');
    // The facts stand closest together while the form is open.
    await profile.getByRole("button", { name: "Edit" }).click();
    await expect(profile.getByLabel("Full name")).toBeVisible();
    const lines = await profile
      .locator('[data-slot="person-facts"] > div', { hasText: "Signs in as" })
      .locator("dd")
      .evaluate((cell) => {
        const found: { top: number; text: string }[] = [];
        const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let node = texts.nextNode(); node; node = texts.nextNode()) {
          for (let at = 0; at < (node.textContent ?? "").length; at += 1) {
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + 1);
            const top = Math.round(range.getBoundingClientRect().top);
            const line = found.at(-1);
            if (line?.top === top) line.text += range.toString();
            else found.push({ top, text: range.toString() });
          }
        }
        return found.map((line) => line.text);
      });
    expect(lines).toEqual(["review-leave-mobile-lg", "@maxoff.local"]);
  });
});

test.describe("Admin", () => {
  test.use({ storageState: storageStateFor("admin") });
  test.skip(
    ({ isMobile }) => Boolean(isMobile),
    "the table is the desktop path; cards are in mobile.spec.ts",
  );

  test("sees the team without emails or actions", async ({ page }) => {
    await page.goto("/people");
    await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
    await expect(page.getByRole("row", { name: /Local Staff/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add person", exact: true })).toHaveCount(0);
    await expect(page.getByText(USERS.owner.email)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
  });
});

test.describe("Staff", () => {
  test.use({ storageState: storageStateFor("staff") });
  // Runs on the phone project too: /me is a Staff screen (375px, CLAUDE.md Definition of Done).

  test("cannot open People, and sees their own profile read-only on Me", async ({ page }) => {
    await page.goto("/people");
    await expect(page).toHaveURL(/\/forbidden(\?|$)/);

    // Editing it is the edit pattern's own spec (2.9, e2e/edit-pattern.spec.ts), on people of
    // its own: this account is shared by every project.
    await page.goto("/me");
    await openMyProfile(page);
    const profile = page.locator('[data-slot="editable-record"]');
    await expect(profile).toContainText("Local Staff");
    await expect(profile.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
  });
});
