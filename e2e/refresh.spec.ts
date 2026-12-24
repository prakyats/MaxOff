import { type Request, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { todayIST } from "../src/core/time";
import {
  expectPageOnTop,
  hideAndShow,
  holdScreenOnce,
  hydrated,
  memberIdOf,
  pageHeader,
  patchAs,
  resetAttendanceAndLeave,
  resetExpenseClaims,
  rpcAs,
  serviceSelect,
  signIn,
  storageStateFor,
} from "./helpers";

/**
 * Refresh on return (ARCHITECTURE §14.2 i, task 2.7b). Pull-to-refresh is off on purpose, so the
 * app re-fetches its server data in place when it comes back into view: what someone else
 * changed meanwhile is there, with no reload, and whatever was open stays open. At most once
 * every 30 seconds; the throttle and the Undo guard are unit-tested (`refresh-on-return.test.ts`,
 * `delayed-sends.test.ts`), and the clock is fast-forwarded here past the throttle.
 *
 * Each project owns one seeded person (`refresh-<project>@…`) who renames themselves while the
 * Owner has their page open. The spec puts the name back first, so it re-runs without db:reset.
 */

const PASSWORD = "refresh-local-password";
const IDS: Record<string, string> = {
  desktop: "20000000-0000-4000-8000-000000000032",
  mobile: "20000000-0000-4000-8000-000000000033",
  "mobile-lg": "20000000-0000-4000-8000-000000000034",
};
const person = (info: TestInfo) => ({
  id: IDS[info.project.name] ?? "",
  email: `refresh-${info.project.name}@maxoff.local`,
  name: `Test Refresh (${info.project.name})`,
});

async function renameAs(info: TestInfo, fullName: string) {
  const { id, email } = person(info);
  await patchAs(email, PASSWORD, `members?id=eq.${id}`, { full_name: fullName });
}

/** The page's own data fetched again: an RSC request for it that is not a link prefetch. */
function isRefreshOf(request: Request, path: string): boolean {
  const headers = request.headers();
  return (
    headers["rsc"] === "1" &&
    !headers["next-router-prefetch"] &&
    new URL(request.url()).pathname === path
  );
}

test.use({ storageState: storageStateFor("owner") });

test("a change made by someone else shows up after the app comes back", async ({ page }, info) => {
  const { id, name } = person(info);
  await renameAs(info, name);
  await page.clock.install();
  await page.goto(`/people/${id}`);
  await hydrated(page);
  await expect(pageHeader(page).getByRole("heading", { name })).toBeVisible();

  const renamed = `${name} renamed`;
  await renameAs(info, renamed);
  const refreshes: string[] = [];
  page.on("request", (request) => {
    if (isRefreshOf(request, `/people/${id}`)) refreshes.push(request.url());
  });

  // Back within 30 seconds of the page being rendered: throttled, nothing is fetched.
  await hideAndShow(page);

  // Later: the page refreshes in place. A reload would lose this marker.
  await page.evaluate(() => {
    (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
  });
  await page.clock.fastForward(31_000);
  await hideAndShow(page);
  await expect(pageHeader(page).getByRole("heading", { name: renamed })).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument),
    "refreshed in place, never reloaded",
  ).toBe(true);
  expect(refreshes, "one refresh: the first return was inside the 30 seconds").toHaveLength(1);

  await renameAs(info, name);
});

test("what is open stays open through the refresh", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the detail sheet is the phone's layout of the team list");
  await page.clock.install();
  await page.goto("/people");
  await hydrated(page);
  await page.getByRole("button", { name: "More for Local Staff" }).click();
  const sheet = page.locator('[data-slot="detail-sheet"]');
  await expect(sheet).toBeVisible();

  await page.clock.fastForward(31_000);
  const refreshed = page.waitForRequest((request) => isRefreshOf(request, "/people"));
  await hideAndShow(page);
  await refreshed;
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/people$/);
});

test("a form closes at once, and the app goes on, while the screen is still being read again", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/people");
  await hydrated(page);
  const add = page.getByRole("button", { name: "Add person", exact: true });
  const form = page.locator('[data-slot="dialog-content"]');
  await add.click();
  await expect(form).toBeVisible();

  await page.clock.fastForward(31_000);
  const read = await holdScreenOnce(page, "/people");
  await hideAndShow(page);
  await expect.poll(read.asked, { message: "the screen is asked for again" }).toBe(true);
  // On a weak signal that answer takes seconds. Until it came, a back closed nothing, and after a form's
  // ✕ no tap was answered: Next restored the page already on screen, and waited for it (v7.0).
  await page.goBack();
  await expect(form).toBeHidden({ timeout: 1_000 });
  await add.click();
  await expect(form).toBeVisible({ timeout: 1_000 });
  await form.getByRole("button", { name: "Close", exact: true }).click();
  await expect(form).toBeHidden({ timeout: 1_000 });
  await expectPageOnTop(page);
  await add.click();
  await expect(form).toBeVisible({ timeout: 1_000 });
  await read.release();
  await expect(form).toBeVisible();
  await expect(page).toHaveURL(/\/people$/);
});

test('"Discard" closes its form at once, while the screen is still being read again', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/clients");
  await hydrated(page);
  await page.getByRole("button", { name: "New client" }).first().click();
  const form = page.getByRole("dialog", { name: "New client" });
  // Nothing typed yet: the return reads the screen again under the form (over typed words it waits,
  // `dead-signal.spec.ts`). The words come while that is on its way.
  await page.clock.fastForward(31_000);
  const read = await holdScreenOnce(page, "/clients");
  await hideAndShow(page);
  await expect.poll(read.asked, { message: "the screen is asked for again" }).toBe(true);
  await form.getByLabel("Client name").fill("Typed, never saved");
  await page.goBack();
  const ask = page.getByRole("alertdialog", { name: "Discard this client?" });
  await expect(ask).toBeVisible();
  // What a commit closed before its first await was drawn together with the router's re-read (v7.0).
  await ask.getByRole("button", { name: "Discard client" }).click();
  await expect(ask).toBeHidden({ timeout: 1_000 });
  await expect(form).toBeHidden({ timeout: 1_000 });
  await expectPageOnTop(page);
  await read.release();
});

test.describe("a form opened from an empty list", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("stays open, with what was typed, when the list fills behind it", async ({ page }, info) => {
    // The empty list has a button of its own, which goes with it: the form went too, and on a slow
    // signal that is the next claim, started while the first was still coming in.
    const { email } = person(info);
    const memberId = await memberIdOf(email);
    await resetExpenseClaims(memberId);
    await resetAttendanceAndLeave(memberId);
    const [travel] = await serviceSelect<{ id: string }>(
      "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
    );
    try {
      await page.clock.install();
      await signIn(page, email, PASSWORD);
      const comesBack = async () => {
        await page.clock.fastForward(31_000);
        await hideAndShow(page);
      };

      await page.goto("/leave/expenses");
      await hydrated(page);
      await expect(page.getByText("No expense claims yet")).toBeVisible();
      await page.getByRole("button", { name: "Add expense" }).click();
      const claim = page.locator('[data-slot="expense-claim-dialog"]');
      await expect(claim).toBeVisible();
      // The first claim comes in, here from their laptop. (Over typed words the return reads nothing: they
      // are typed while its answer is on the way.)
      const claims = await holdScreenOnce(page, "/leave/expenses");
      await rpcAs(email, PASSWORD, "expense_claim_submit", {
        expense_date: todayIST(),
        amount: 80,
        category_id: travel?.id,
        note: "Tea for the crew",
      });
      await comesBack();
      await expect.poll(claims.asked).toBe(true);
      await claim.getByLabel("Amount (₹)").fill("250");
      await claim.getByLabel("What was it for?").fill("Auto to the shoot");
      await claims.release();
      await expect(page.locator("main h2", { hasText: "Waiting for the Owner" })).toHaveCount(1);
      await expect(claim.getByLabel("Amount (₹)")).toHaveValue("250");
      await expect(claim.getByLabel("What was it for?")).toHaveValue("Auto to the shoot");

      // The same for a note of extra work.
      await page.goto("/leave/extra-work");
      await hydrated(page);
      await expect(page.getByText("No extra work noted yet")).toBeVisible();
      await page.getByRole("button", { name: "Add note" }).click();
      const note = page.locator('[data-slot="extra-work-note-dialog"]');
      await expect(note).toBeVisible();
      const notes = await holdScreenOnce(page, "/leave/extra-work");
      await rpcAs(email, PASSWORD, "extra_work_note_submit", {
        kind: "overtime",
        work_date: todayIST(),
        note: "Late colour pass",
      });
      await comesBack();
      await expect.poll(notes.asked).toBe(true);
      await note.getByLabel("What you worked on").fill("Colour grade for the wedding film");
      await notes.release();
      await expect(page.locator('main [data-slot="extra-work-note"]')).toHaveCount(1);
      await expect(note.getByLabel("What you worked on")).toHaveValue(
        "Colour grade for the wedding film",
      );
    } finally {
      await resetExpenseClaims(memberId);
      await resetAttendanceAndLeave(memberId);
    }
  });
});
