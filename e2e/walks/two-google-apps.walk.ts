import { expect, type Locator, type Page, test } from "@playwright/test";

import { expectNoHorizontalScroll, hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Settings → Google Drive with a second Google app beside the first (ADR-0020), walked on its branch
 * preview as the walk's role, at the laptop width and at 375 px. It only looks: the sign-in itself is
 * the Owner's, on Google's own page (docs/handoff/phase-v55.md). The connected account's address is
 * hidden before anything is drawn, so no picture of the walk shows it, and no check prints it.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const FIRST_APP = "https://www.googleapis.com/auth/drive.file";
const OWN_APP = "https://www.googleapis.com/auth/drive";

async function press(target: Locator, project: string): Promise<void> {
  if (project.startsWith("phone")) await target.tap();
  else await target.click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('[data-slot="drive-email"] { visibility: hidden }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  if (ROLE === "owner") return;
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
});

/** Where the sign-in would lead, asked without going there. */
async function signInLeadsTo(page: Page): Promise<URL> {
  const answer = await page.request.get("/api/drive/connect", { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(answer.status());
  return new URL(answer.headers()["location"] ?? "", page.url());
}

test("the Owner reads what is true of the connection, and each button leads to the right Google app", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's screen");
  const errors = otherErrors(page);
  await page.goto("/settings");
  await hydrated(page);
  await press(page.locator('#main a[href="/settings/drive"]:visible').first(), info.project.name);
  await expect(page).toHaveURL(/\/settings\/drive$/);
  await hydrated(page);
  const card = page.locator('[data-slot="drive-connection"]');
  await expect(card).toBeVisible();
  // Handed-in files are named, and nothing promises that archiving comes later.
  await expect(card.getByText(/files handed in on tasks/i)).toHaveCount(1);
  await expect(page.getByText(/archiv/i)).toHaveCount(0);

  const connected =
    (await card.getByRole("heading", { name: "Connected", exact: true }).count()) > 0;
  const through = card.locator('[data-slot="drive-through"]');
  const notice = card.locator('[data-slot="drive-notice"]');
  await expect(card.locator('[data-slot="drive-app-faults"]')).toHaveCount(0);
  const to = await signInLeadsTo(page);
  expect(to.hostname).toBe("accounts.google.com");
  // Back to this very preview, the address Google knows (a local try runs beside the address it was built for).
  const back = new URL("/api/drive/callback", page.url());
  if (back.hostname !== "localhost")
    expect(to.searchParams.get("redirect_uri")).toBe(back.toString());
  const own = to.searchParams.get("scope") === OWN_APP;
  if (!own) expect(to.searchParams.get("scope")).toBe(FIRST_APP);
  info.annotations.push({
    type: "state",
    description: `${connected ? "connected" : "not connected"}, the studio's own app is ${own ? "set up" : "not set up"} here`,
  });

  if (!own) {
    // Until its settings exist, nothing of the second app shows.
    await expect(through).toHaveCount(0);
    await expect(notice).toHaveCount(0);
  } else if ((await through.count()) > 0) {
    await expect(through).toHaveText("Through the studio's own Google app.");
    await expect(card.getByRole("link", { name: "Reconnect" })).toHaveCount(0);
  } else {
    // Still on the first app (or not connected): one solid button, and what Google will ask.
    await expect(notice).toContainText(
      "Google will ask to let MaxOff see, edit, create and delete",
    );
    if (connected)
      await expect(notice).toContainText("Reconnect once, with this same Google account");
    await expect(card.locator('a[data-variant="primary"]')).toHaveCount(1);
  }
  // Another account only while the first app is the one in use.
  await expect(card.getByRole("link", { name: "Use another account" })).toHaveCount(
    connected && !own ? 1 : 0,
  );
  await expectNoHorizontalScroll(page);
  await info.attach("the connection", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
  expect(errors, "no script on the way threw").toEqual([]);

  // Back goes to Settings, as from every section.
  await press(page.locator('[data-slot="page-back"]:visible'), info.project.name);
  await expect(page).toHaveURL(/\/settings$/);
});

test("an Admin and the Crew can't open it, nor start the sign-in", async ({ page }) => {
  test.skip(ROLE === "owner", "for the others");
  await page.goto("/settings/drive");
  await expect(page).toHaveURL(/\/forbidden(\?|$)/);
  expect((await signInLeadsTo(page)).pathname).toBe("/forbidden");
});
