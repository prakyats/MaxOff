import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  chooseTaskType,
  holdReads,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  ownSession,
  removeFixturePerson,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";
import { addISTDays, todayIST } from "../src/core/time";

/**
 * One Approve, and the list left before it was answered (26 Dec 2026): a refusal or a lost answer was said
 * nowhere, and the old count stayed. It is said on the page the Owner is on by then, with what its row said, and that
 * page and the counts are read again. Nobody else's change helps here: the live updates bring nothing.
 */
test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });
// One after the other: they share one person. (A failed one doesn't stop the next, as "serial" would.)
test.describe.configure({ mode: "default" });

const email = (info: TestInfo) => `say-so-${info.project.name}@maxoff.local`;
const nameOf = (info: TestInfo) => `Sana Sayso (${info.project.name})`;

/** A person of this test's own, with a request waiting for the Owner. */
async function waitingLeave(info: TestInfo): Promise<string> {
  const person = await inviteFixturePerson(email(info), nameOf(info));
  const day = addISTDays(todayIST(), 330);
  const { id } = await serviceInsert<{ id: string }>("leave_requests", {
    member_id: person.id,
    type: "leave",
    start_date: day,
    end_date: day,
    state: "submitted",
    source: "form",
  });
  return id;
}
const stateOf = async (id: string) =>
  (await serviceSelect<{ state: string }>(`leave_requests?id=eq.${id}&select=state`))[0]?.state;

test.afterEach(async ({}, info) => removeFixturePerson(email(info)));

const link = (page: Page, path: string) =>
  page.locator(`a[href="${path}"]`).filter({ visible: true }).first();
const waiting = async (page: Page) =>
  Number.parseInt(
    (await page.locator('a[href="/approvals"] [data-slot="nav-badge"]').first().textContent()) ??
      "",
    10,
  );
// By their own id: the other widths have a Sana of their own waiting at the same time.
const rowOf = async (page: Page, info: TestInfo) =>
  page.locator(`[data-slot="approval-row"][data-member="${await memberIdOf(email(info))}"]`);
const told = (page: Page) =>
  page.locator('[data-sonner-toast][data-type="error"]').filter({ hasText: "Sana" });

/** Approve on the row, and the list left at once: the send goes with it. */
async function approveAndLeave(page: Page, info: TestInfo) {
  await withoutLiveUpdates(page);
  await page.goto("/approvals?all=leave");
  await hydrated(page);
  const row = (await rowOf(page, info)).filter({ visible: true });
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toHaveAttribute("data-state", "approved");
  await link(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
}

test("Approve, then another screen, and the request never arrives: it is said there, with what its row said", async ({
  page,
}, info) => {
  const id = await waitingLeave(info);
  await page.route("**/api/approvals/approve", (route) => route.abort("internetdisconnected"));
  await approveAndLeave(page, info);
  await expect(told(page)).toContainText(/Sana · \w{3} \d+ \w{3}/);
  await expect(told(page)).toContainText("it may or may not have been saved");
  expect(await stateOf(id)).toBe("submitted");
});

test("Approve, then another screen, and the server refuses: it is said there, with what its row said", async ({
  page,
}, info) => {
  const id = await waitingLeave(info);
  await page.route("**/api/approvals/approve", (route) =>
    route.fulfill({
      json: { ok: false, error: { code: "CONFLICT", message: "This was already decided." } },
    }),
  );
  await approveAndLeave(page, info);
  await expect(told(page)).toContainText("This was already decided.");
  expect(await stateOf(id)).toBe("submitted");
});

test("Approve, then another screen, and only the answer is lost: the count and the list come right", async ({
  page,
}, info) => {
  const id = await waitingLeave(info);
  await page.route("**/api/approvals/approve", async (route) => {
    await route.fetch();
    await route.abort("connectionreset");
  });
  // What waits for the Owner, as the database counts it. Somebody else's comes and goes meanwhile (the other
  // widths, on one local database), so the page's number is held against the count around the read that brought it.
  const count = async () => {
    const [row] = await rpcAs<Record<string, number | null>[]>(
      USERS.owner.email,
      USERS.owner.password,
      "session_bundle",
      {},
    );
    return Object.entries(row!)
      .filter(([kind]) => kind === "to_decide" || kind.startsWith("pending_"))
      .reduce((sum, [, waits]) => sum + (waits ?? 0), 0);
  };
  let around: number[] = [];
  await page.route(/\/tasks\?_rsc=/, async (route) => {
    const before = await count();
    const saved = (await stateOf(id)) === "approved";
    const response = await route.fetch();
    if (saved) around = [before, await count()];
    await route.fulfill({ response });
  });
  await approveAndLeave(page, info);
  await expect.poll(() => stateOf(id)).toBe("approved");
  await expect.poll(() => around.length, "the page is read again once it is saved").toBe(2);
  await expect
    .poll(async () => {
      const shown = await waiting(page);
      return shown >= Math.min(...around) && shown <= Math.max(...around);
    })
    .toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/approvals/);
  await expect(page.locator('[data-slot="approval-group"]').first()).toBeVisible();
  await expect(await rowOf(page, info)).toHaveCount(0);
});

/** MaxOff answers, its database doesn't: a page read again now would lose the menu, and the form with it. */
test("Approve, then another screen, with the database down: the menu and an open form stay as they are", async ({
  page,
}, info) => {
  await waitingLeave(info);
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  let lose: () => void = () => undefined;
  const lost = new Promise<void>((resolve) => (lose = resolve));
  await page.route("**/api/approvals/approve", async (route) => {
    await lost;
    await route.abort("connectionreset");
  });
  await approveAndLeave(page, info);
  await page.getByRole("button", { name: "New task" }).filter({ visible: true }).first().click();
  const form = page.locator('[data-slot="task-form-dialog"]');
  await chooseTaskType(page, form, "Normal");
  await form.getByLabel("Title").fill("Half a task");
  const refused = await Promise.all(
    ["/rest/v1/rpc/session_early", "/rest/v1/members"].map((read) =>
      holdReads(read, session, "jwt-expired"),
    ),
  );
  try {
    const asked = page.waitForResponse("**/api/notifications/unread");
    lose();
    await expect(told(page)).toBeVisible();
    // Long enough for a page read again to have failed.
    await page.waitForTimeout(3_000);
    await expect(form.getByLabel("Title")).toHaveValue("Half a task");
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    expect((await asked).ok()).toBe(false);
  } finally {
    for (const each of refused) each.release();
  }
  // It is still owed, and made once the database answers: at once when the person comes back to MaxOff.
  const reread = page.waitForResponse((answer) => /\/tasks\?_rsc=/.test(answer.url()));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await reread;
  await expect(form.getByLabel("Title")).toHaveValue("Half a task");
});
