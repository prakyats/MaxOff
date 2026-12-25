import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  NETWORK_ERROR_CREATE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
} from "../src/core/ui/action/network-error";
import {
  answerStartPrompt,
  asksForScreen,
  expectBackStack,
  expectPageOnTop,
  hydrated,
  inviteFixturePerson,
  itemRow,
  memberIdOf,
  openBilling,
  openItem,
  openMyProfile,
  pageHeader,
  removeClientFixture,
  removeFixturePerson,
  rpcAs,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  templatesTab,
  USERS,
  personLooks,
} from "./helpers";

/**
 * A tap whose answer never comes (v7.0, "Reliable anywhere"; ARCHITECTURE §14.1). Some 20 forms and
 * buttons kept a waiting flag of their own around a bare call: with the signal gone they stayed on
 * "Saving…" and their dialog could not be closed; as many Restores, moves and Undos said nothing. The
 * rule is the source's (`maxoff/answered-action`); these are the shapes it stands for: a form in a
 * dialog, one in a sheet, one that would change things twice, a button, a menu's move, and the forms
 * React runs itself, which lost their whole page.
 */
type Lost =
  /** The request never got there. */
  | "gone"
  /** It was done, and the answer was lost on the way back. */
  | "done"
  /** The answer broke off after its first letters. */
  | "cut"
  /** On its way, until `drop()` loses it or `arrive()` lets it through. */
  | "held";

/**
 * The signal, for every tap that saves: `lose` its answer until it is `back`. Reads pass. One route for
 * the whole test: with none left Playwright stops looking, and a tap just after the next one is added
 * could slip past it.
 */
async function signal(page: Page) {
  let how: Lost | null = null;
  let dead = false;
  let end: (how: "lost" | "there") => void = () => undefined;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (dead) return route.abort("internetdisconnected");
    const saves = request.method() === "POST" && request.headers()["next-action"];
    if (how === null || !saves) return route.fallback();
    if (how === "held") {
      const ended = await new Promise<"lost" | "there">((resolve) => (end = resolve));
      return ended === "there" ? route.fallback() : route.abort("internetdisconnected");
    }
    if (how === "gone") return route.abort("internetdisconnected");
    const response = await route.fetch();
    if (how === "done") return route.abort("internetdisconnected");
    return route.fulfill({ response, body: (await response.body()).subarray(0, 6) });
  });
  return {
    lose: (next: Lost = "gone") => {
      how = next;
    },
    /** Nothing gets through any more, and the browser still thinks it is online. */
    die: () => {
      dead = true;
    },
    drop: () => end("lost"),
    arrive: () => end("there"),
    back: () => {
      how = null;
      dead = false;
    },
  };
}

/** Whether the page is still the one it was: `MaxOff` never loads itself anew. */
async function samePage(page: Page) {
  await page.evaluate(() => Object.assign(window, { __samePage: true }));
  return () =>
    expect(
      page.evaluate(() => "__samePage" in window),
      "the page was not loaded again",
    ).resolves.toBe(true);
}

// A tap sent through the service worker never meets `page.route`, so its answer could not be lost.
test.use({ serviceWorkers: "block" });

const named = (info: TestInfo, what: string) => `Lost answer ${info.project.name} ${what}`;

/** The line that says no answer came, by the form's buttons. */
const failedLine = (scope: Locator) => scope.locator('[data-slot="action-failed"]');

/** An Active client of the seeded Admin's with one project of two undated deliverables. */
async function projectOf(client: string) {
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: client,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: row.id });
  const projectId = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "project_create", {
    client_id: row.id,
    name: "Monthly reels",
    stages: [],
    recurrence: "monthly",
    items: ["Reel A", "Reel B"],
  });
  return { projectId, path: `/clients/${row.id}/projects/${projectId}` };
}

test.describe("a project's forms and buttons, as its Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("the button comes back, what was typed stays, and one back leaves once it is saved", async ({
    page,
  }, info) => {
    const client = named(info, "project");
    const { projectId, path } = await projectOf(client);
    const items = () =>
      serviceSelect<{ title: string; planned_date: string | null }>(
        `project_items?project_id=eq.${projectId}&select=title,planned_date&order=title`,
      );
    try {
      await serviceUpdate(`project_items?project_id=eq.${projectId}`, {
        planned_date: "2030-01-10",
      });
      await page.goto(path);
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);

      // A form in a dialog: it stayed on "Saving…" and could not be closed.
      phone.lose();
      await page.getByRole("button", { name: "Actions for Monthly reels" }).click();
      await page.getByRole("menuitem", { name: "Edit details" }).click();
      const edit = page.getByRole("dialog", { name: "Edit details" });
      await edit.getByLabel("Project name").fill("Monthly reels, renamed");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(failedLine(edit)).toContainText(NETWORK_ERROR_MESSAGE);
      await expect(edit.getByRole("button", { name: "Save changes" })).toBeEnabled();
      await expect(edit.getByLabel("Project name")).toHaveValue("Monthly reels, renamed");
      phone.back();
      await failedLine(edit).getByRole("button", { name: "Retry" }).click();
      await expect(edit).toBeHidden();
      await expectPageOnTop(page);
      await expect
        .poll(() => serviceSelect(`projects?id=eq.${projectId}&select=name`))
        .toEqual([{ name: "Monthly reels, renamed" }]);

      // A form in a sheet: a deliverable's own.
      const sheet = await openItem(page, "Reel A");
      await sheet.locator('[data-slot="item-edit"]').click();
      phone.lose();
      await sheet.getByLabel("Title").fill("Reel A, new cut");
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      await expect(failedLine(sheet)).toContainText(NETWORK_ERROR_MESSAGE);
      await expect(sheet.getByLabel("Title")).toHaveValue("Reel A, new cut");

      // A menu's move, from the same sheet's facts: one tap, answered in a message.
      phone.back();
      await failedLine(sheet).getByRole("button", { name: "Retry" }).click();
      await expect(sheet.getByRole("heading", { name: "Reel A, new cut" })).toBeVisible();
      await expect(sheet.locator('[data-slot="item-edit"]')).toBeVisible();
      phone.lose();
      await sheet.locator('[data-slot="item-more"]').click();
      await page.getByRole("menuitem", { name: "Move down" }).click();
      await expect(
        page.locator("[data-sonner-toast]", { hasText: NETWORK_ERROR_MESSAGE }),
      ).toBeVisible();
      phone.back();
      await sheet.locator('[data-slot="sheet-close"]').click();
      await expect(sheet).toBeHidden();
      await expectPageOnTop(page);

      // The two messages lie over the foot of a phone's screen and go by themselves; a pointer on one would
      // hold it there. In a month's last week the page asks about the next month, and Reel B stands under them.
      await page.mouse.move(0, 0);
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

      // A change that would be made twice: the answer lost on the way back offers no Retry.
      await page.getByRole("button", { name: "Select", exact: true }).click();
      await page.getByRole("checkbox", { name: "Select Reel A, new cut" }).click();
      await page.getByRole("checkbox", { name: "Select Reel B" }).click();
      const bar = page.locator('[data-slot="bulk-bar"]');
      await bar.getByRole("button", { name: "Edit 2" }).click();
      await page.getByRole("menuitem", { name: "Move planned dates…" }).click();
      const bulk = page.locator('[data-slot="bulk-edit-sheet"]');
      await bulk.getByLabel("By how many days").fill("5");
      phone.lose("done");
      await bulk.getByRole("button", { name: "Move 2 deliverables" }).click();
      await expect(failedLine(bulk)).toContainText(NETWORK_ERROR_CREATE_MESSAGE);
      await expect(failedLine(bulk).getByRole("button", { name: "Retry" })).toHaveCount(0);
      await expect(bulk.getByLabel("By how many days")).toHaveValue("5");
      phone.back();
      await bulk.getByRole("button", { name: "Cancel" }).click();
      await expect(bulk).toBeHidden();
      // The list is read again: it shows the new dates, so nobody moves them a second time.
      for (const title of ["Reel A, new cut", "Reel B"])
        await expect(itemRow(page, title)).toContainText("15 Jan");
      expect(await items()).toEqual([
        { title: "Reel A, new cut", planned_date: "2030-01-15" },
        { title: "Reel B", planned_date: "2030-01-15" },
      ]);
    } finally {
      await removeClientFixture(client);
    }
  });
});

/**
 * Leaving a form saves nothing, so it needs no connection, and MaxOff never loads itself anew because of
 * it: on a page behind the form files may be on their way, or a message not sent yet (24 Dec 2026).
 */
test.describe("a form is left without a connection", () => {
  test.use({ storageState: storageStateFor("admin") });
  const question = (page: Page, name: string) => page.getByRole("alertdialog", { name });

  test("Discard and Close work offline, and on a dead signal, and the page stays", async ({
    page,
    context,
  }, info) => {
    await page.goto("/clients");
    await answerStartPrompt(page);
    await hydrated(page);
    const phone = await signal(page);
    const stays = await samePage(page);
    const form = page.getByRole("dialog", { name: "New client" });
    const opened = async () => {
      await page.getByRole("button", { name: "New client" }).click();
      await form.getByLabel("Client name").fill(named(info, "left"));
    };
    const cancel = () => form.getByRole("button", { name: "Cancel" }).click();

    // Offline, nothing sent.
    await opened();
    await context.setOffline(true);
    await cancel();
    await question(page, "Discard this client?")
      .getByRole("button", { name: "Discard client" })
      .click();
    await expect(form).toBeHidden();
    await expectPageOnTop(page);
    await context.setOffline(false);

    // The answer lost, then offline.
    await opened();
    phone.lose();
    await form.getByRole("button", { name: "Create client" }).click();
    await expect(failedLine(form)).toContainText(NETWORK_ERROR_MESSAGE);
    await context.setOffline(true);
    await cancel();
    await question(page, "It may already be saved").getByRole("button", { name: "Close" }).click();
    await expect(form).toBeHidden();
    await expectPageOnTop(page);
    await context.setOffline(false);

    // The answer lost, and nothing gets through though the browser says it is online: MaxOff is asked
    // before the page is read again, and does not answer.
    await opened();
    await form.getByRole("button", { name: "Create client" }).click();
    await expect(failedLine(form)).toBeVisible();
    phone.die();
    const asked = page.waitForEvent("requestfailed", (request) =>
      request.url().endsWith("/api/deployment"),
    );
    await cancel();
    await question(page, "It may already be saved").getByRole("button", { name: "Close" }).click();
    await expect(form).toBeHidden();
    await asked;
    await expect(pageHeader(page)).toContainText("Clients");
    await stays();
  });

  test("a change whose answer is lost: a date and a detail say it may be saved, and closing shows them", async ({
    page,
  }, info) => {
    const client = named(info, "dates");
    const { path } = await projectOf(client);
    const ofClient = path.replace(/\/projects.*/, "");
    try {
      await page.goto(ofClient);
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);
      const ask = question(page, "It may already be saved");
      const needs = page.locator('[data-slot="client-needs-dates"]');
      await page.locator('[data-slot="client-needs-dates-set"]').click();
      const dates = page.locator('[data-slot="client-set-dates"]');
      await dates.locator('[data-slot="set-dates-picks"] button').first().click();
      phone.lose("done");
      await dates.getByRole("button", { name: "Save 1 date" }).click();
      await expect(failedLine(dates)).toBeVisible();
      await dates.getByRole("button", { name: "Cancel" }).click();
      await ask.getByRole("button", { name: "Close" }).click();
      await expect(dates).toBeHidden();
      await expect(needs.getByRole("heading")).toHaveText("1 deliverable needs a date");
      await expectPageOnTop(page);

      phone.back();
      await page.goto(`${ofClient}/about`);
      await hydrated(page);
      const details = page.locator('[data-slot="client-details"]');
      await details.getByRole("button", { name: "Edit" }).first().click();
      await details.getByLabel("Phone").fill("+91 98000 00000");
      phone.lose("done");
      await details.getByRole("button", { name: "Save", exact: true }).click();
      const confirm = question(page, "Save these changes?");
      await confirm.getByRole("button", { name: "Save", exact: true }).click();
      await expect(failedLine(confirm)).toBeVisible();
      await confirm.getByRole("button", { name: "Keep editing" }).click();
      await expect(confirm).toBeHidden();
      // Cancel lies right where Keep editing was.
      await personLooks(page);
      await details.getByRole("button", { name: "Cancel" }).click();
      await ask.getByRole("button", { name: "Close" }).click();
      await expect(details).toContainText("+91 98000 00000");
      await expectPageOnTop(page);
    } finally {
      await removeClientFixture(client);
    }
  });

  test("a line added to a list, its answer lost: the question says it may be there, and the list shows it", async ({
    page,
  }, info) => {
    const client = named(info, "lines");
    const { path } = await projectOf(client);
    try {
      await page.goto(path);
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);
      const lines = async () => {
        await page.getByRole("button", { name: "Actions for Monthly reels" }).click();
        await page.getByRole("menuitem", { name: "Deliverables list" }).click();
      };
      const list = page.locator('[data-slot="review-sheet"]', { hasText: "Deliverables list" });
      await lines();
      const row = list.getByLabel("Name of Reel B");
      await row.fill("Reel B, long");
      phone.lose("done");
      await row.press("Enter");
      await expect(
        page.locator("[data-sonner-toast]", { hasText: NETWORK_ERROR_MESSAGE }),
      ).toBeVisible();
      await list.locator('[data-slot="sheet-close"]').click();
      const ask = question(page, "It may already be saved");
      await expect(ask).toContainText("Close and check before you send it again.");
      await ask.getByRole("button", { name: "Close" }).click();
      await expect(list).toBeHidden();
      await expectPageOnTop(page);
      phone.back();
      await lines();
      await expect(list.getByLabel("Name of Reel B, long")).toBeVisible();

      // An add: Add stays live with the name back in its field, so the open list itself is read again and
      // shows the line that is there already.
      phone.lose("done");
      await list.getByLabel("New deliverable").fill("Reel C");
      await list.getByRole("button", { name: "Add", exact: true }).click();
      await page
        .getByRole("dialog", { name: /^Also add "Reel C"/ })
        .getByRole("button", { name: /^From / })
        .click();
      await expect(list).toContainText(NETWORK_ERROR_CREATE_MESSAGE);
      await expect(list.getByLabel("Name of Reel C")).toBeVisible();
    } finally {
      await removeClientFixture(client);
    }
  });
});

/**
 * While a form is being sent, no way out closes it or says that nothing was sent (24 Dec 2026): the claim's
 * and the billing sheets' "busy" was held back with the action's own transition, and a deliverable's sheet
 * didn't look at it.
 */
test.describe("back while it is being sent", () => {
  /** Back and the cross leave the form as it is; the answer is then lost, and the question says so. */
  async function staysWhileSent(page: Page, form: Locator, phone: { drop: () => void }) {
    const asks = page.getByRole("alertdialog");
    await page.goBack();
    await expect(form).toBeVisible();
    await form.locator('[data-slot="dialog-close"], [data-slot="sheet-close"]').first().click();
    await expect(form).toBeVisible();
    await expect(asks).toHaveCount(0);
    phone.drop();
    await expect(failedLine(form)).toBeVisible();
    await page.goBack();
    await expect(asks).toContainText("It may already be saved");
    await asks.getByRole("button", { name: "Close" }).click();
    await expect(asks).toHaveCount(0);
  }

  test.describe("as Crew", () => {
    test.use({ storageState: storageStateFor("staff") });

    test("an expense claim", async ({ page }) => {
      await page.goto("/leave/expenses");
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);
      await page.getByRole("button", { name: "Add expense" }).click();
      const form = page.locator('[data-slot="expense-claim-dialog"]');
      await form.getByLabel("Amount (₹)").fill("90");
      await form.getByLabel("Category").click();
      await page.getByRole("option", { name: "Travel", exact: true }).click();
      await form.getByLabel("What was it for?").fill("Never sent: the signal is held");
      phone.lose("held");
      await form.getByRole("button", { name: "Add claim" }).click();
      await expect(form.locator("button[type=submit]")).toBeDisabled();
      await staysWhileSent(page, form, phone);
      await expect(form).toBeHidden();
      await expectPageOnTop(page);
    });
  });

  test.describe("as the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("a billing amount, and a deliverable's own details", async ({ page }, info) => {
      const client = named(info, "sent");
      const { path } = await projectOf(client);
      try {
        await page.goto(path);
        await hydrated(page);
        const phone = await signal(page);
        const billing = await openBilling(page);
        await billing.getByRole("button", { name: "Set amount" }).first().click();
        const amount = page.locator('[data-slot="billing-sheet"]');
        await amount
          .getByRole("textbox", { name: /Amount/ })
          .first()
          .fill("60000");
        phone.lose("held");
        await amount.locator("button[type=submit]").click();
        await expect(amount.locator("button[type=submit]")).toBeDisabled();
        await staysWhileSent(page, amount, phone);
        await expect(amount).toBeHidden();
        await expect(billing).toBeVisible();
        await page.goBack();
        await expect(billing).toBeHidden();

        phone.back();
        const sheet = await openItem(page, "Reel A");
        await sheet.locator('[data-slot="item-edit"]').click();
        await sheet.getByLabel("Title").fill("Reel A, held");
        phone.lose("held");
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await expect(sheet.getByRole("button", { name: "Cancel" })).toBeDisabled();
        await staysWhileSent(page, sheet, phone);
        // Back on its facts, and one more back closes the sheet.
        await expect(sheet.locator('[data-slot="item-edit"]')).toBeVisible();
        await page.goBack();
        await expect(sheet).toBeHidden();
        await expectPageOnTop(page);
      } finally {
        await removeClientFixture(client);
      }
    });
  });
});

test.describe("Me's profile", () => {
  test.use({ storageState: storageStateFor("staff") });
  // One person's one phone number: side by side, each took the other's away.
  test.describe.configure({ mode: "default" });

  test("in its sheet, closed with the cross after a lost save: Me is read again and shows what there is", async ({
    page,
  }) => {
    const id = await memberIdOf(USERS.staff.email);
    // Its own start: a run cut off, or the check beside it, may have left the number it types.
    await serviceUpdate(`members?id=eq.${id}`, { phone: null });
    try {
      await page.goto("/me");
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);
      await openMyProfile(page);
      const sheet = page.getByRole("dialog", { name: "Your profile" });
      await sheet.getByRole("button", { name: "Edit profile" }).click();
      await sheet.getByLabel("Phone").fill("+91 97000 00024");
      phone.lose("done");
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      const confirm = page.getByRole("alertdialog", { name: "Save these changes?" });
      await confirm.getByRole("button", { name: "Save", exact: true }).click();
      await expect(failedLine(confirm)).toBeVisible();
      await confirm.getByRole("button", { name: "Keep editing" }).click();
      await sheet.getByRole("button", { name: "Close" }).click();
      const ask = page.getByRole("alertdialog", { name: "It may already be saved" });
      await ask.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();
      await expectPageOnTop(page);
      phone.back();
      await openMyProfile(page);
      await expect(sheet).toContainText("+91 97000 00024");
    } finally {
      await serviceUpdate(`members?id=eq.${id}`, { phone: null });
    }
  });

  test("a save slower than 8 seconds, and a back meanwhile: saved is saved, the form does not stay", async ({
    page,
  }) => {
    test.slow();
    const id = await memberIdOf(USERS.staff.email);
    // Its own start: a run cut off, or the check beside it, may have left the number it types.
    await serviceUpdate(`members?id=eq.${id}`, { phone: null });
    try {
      // On the page itself, as a person's or a client's details are.
      await page.goto("/me?welcome=1");
      await answerStartPrompt(page);
      await hydrated(page);
      const phone = await signal(page);
      const sheet = page.locator('[data-slot="editable-record"]');
      const edit = sheet.getByRole("button", { name: "Edit profile" });
      await edit.click();
      await sheet.getByLabel("Phone").fill("+91 97000 00025");
      phone.lose("held");
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      const confirm = page.getByRole("alertdialog", { name: "Save these changes?" });
      await confirm.getByRole("button", { name: "Save", exact: true }).click();
      await expect(confirm.locator('[data-slot="action-slow"]')).toBeVisible({ timeout: 12_000 });
      // From 8 seconds on, a refused back no longer gives the layer its history entry again.
      await page.waitForTimeout(1_000);
      await page.goBack();
      await expect(confirm).toBeVisible();
      await page.waitForTimeout(500);
      phone.arrive();
      await expect(page.getByText("Profile saved")).toBeVisible();
      await expect(confirm).toBeHidden();
      await expect(edit).toBeVisible();
      await expect(sheet).toContainText("+91 97000 00025");
    } finally {
      await serviceUpdate(`members?id=eq.${id}`, { phone: null });
    }
  });
});

test.describe("the Owner's settings and people", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a new preset whose answer breaks off halfway: the form stays, not the error screen", async ({
    page,
  }, info) => {
    const name = named(info, "preset");
    const clean = () => serviceDelete(`stage_presets?name=eq.${encodeURIComponent(name)}`);
    await clean();
    try {
      await page.goto("/settings/templates");
      await hydrated(page);
      await templatesTab(page, "presets");
      const phone = await signal(page);
      phone.lose("cut");
      await page.locator('[data-slot="add-stage-preset"]').click();
      const form = page.getByRole("dialog", { name: "Add a stage preset" });
      await form.getByLabel("Name").fill(name);
      await form.getByRole("textbox", { name: "Stage 1", exact: true }).fill("Script");
      await form.getByRole("button", { name: "Add preset" }).click();
      await expect(failedLine(form)).toContainText(NETWORK_ERROR_CREATE_MESSAGE);
      await expect(form.getByLabel("Name")).toHaveValue(name);
      await expect(form.getByRole("button", { name: "Add preset" })).toBeEnabled();
      phone.back();
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(form).toBeHidden();
      await expectPageOnTop(page);
    } finally {
      await clean();
    }
  });

  test("back while a form saves, and the save is lost: what was typed stays, and back asks", async ({
    page,
  }, info) => {
    const name = named(info, "client");
    await page.goto("/settings");
    await page.goto("/clients");
    await hydrated(page);
    const phone = await signal(page);
    await page.getByRole("button", { name: "New client" }).first().click();
    const form = page.getByRole("dialog", { name: "New client" });
    await form.getByLabel("Client name").fill(name);
    phone.lose("held");
    await form.locator("button[type=submit]").click();
    await expect(form.locator("button[type=submit]")).toBeDisabled();
    // A form does not close while it saves; the back took its history entry all the same, and a
    // second, impatient one left the page.
    await page.goBack();
    await expect(form).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => history.state?.maxoffOverlay ?? null))
      .not.toBeNull();
    await page.goBack();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(form).toBeVisible();
    phone.drop();
    await expect(failedLine(form)).toContainText(NETWORK_ERROR_MESSAGE);
    await page.goBack();
    // Not "Discard …? has not been sent": nobody knows.
    const ask = page.getByRole("alertdialog", { name: "It may already be saved" });
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(form.getByLabel("Client name")).toHaveValue(name);
    phone.back();
    await page.goBack();
    await ask.getByRole("button", { name: "Close" }).click();
    await expect(form).toBeHidden();
    await expectPageOnTop(page);
    await expectBackStack(page, [{ url: /\/settings$/ }]);
  });

  test("the company's name, typed with no signal, stays in its field and says so", async ({
    page,
  }) => {
    await page.goto("/settings/company");
    await hydrated(page);
    const field = page.getByLabel("Company name");
    const saved = await field.inputValue();
    const phone = await signal(page);
    phone.lose();
    await field.fill(`${saved} typed in the lift`);
    await page.getByRole("button", { name: "Save company" }).click();
    await expect(page.locator('[data-slot="form-alert"]')).toHaveText(NETWORK_ERROR_MESSAGE);
    await expect(field).toHaveValue(`${saved} typed in the lift`);
    phone.back();
    // Put back by hand: the name the app shows everywhere never changed.
    await field.fill(saved);
    await page.getByRole("button", { name: "Save company" }).click();
    await expect(page.getByText("Company profile saved")).toBeVisible();
    await expect(page.locator('[data-slot="form-alert"]')).toHaveCount(0);
  });

  test("Copy invite link with no signal: the dialog says so, and the page stays", async ({
    page,
  }, info) => {
    const email = `lost-answer-${info.project.name}@maxoff.local`;
    const name = named(info, "person");
    await removeFixturePerson(email);
    try {
      const { id } = await inviteFixturePerson(email, name, "staff");
      await page.goto(`/people/${id}`);
      await hydrated(page);
      const phone = await signal(page);
      phone.lose();
      await page.locator('[data-slot="person-menu"]').click();
      await page.getByRole("menuitem", { name: "Copy invite link" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(NETWORK_ERROR_MESSAGE);
      phone.back();
      await dialog.getByRole("button", { name: "Done" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(pageHeader(page)).toContainText(name);
    } finally {
      await removeFixturePerson(email);
    }
  });
});

test.describe("a screen on its way", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("that breaks off halfway says why, and Try again brings it", async ({ page }) => {
    await page.goto("/tasks");
    await hydrated(page);
    let breaks = true;
    await page.route("**/clients*", async (route) => {
      if (!breaks || !asksForScreen(route.request(), "/clients")) return route.fallback();
      const response = await route.fetch();
      const body = await response.body();
      return route.fulfill({ response, body: body.subarray(0, Math.floor(body.length / 2)) });
    });
    await page.evaluate(() => {
      (
        window as unknown as { next: { router: { push: (href: string) => void } } }
      ).next.router.push("/clients");
    });
    await expect(page.getByText("Couldn't reach MaxOff", { exact: true })).toBeVisible();
    await expect(page.getByText("Check your connection and try again.")).toBeVisible();
    breaks = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(pageHeader(page)).toContainText("Clients");
    await expect(page).toHaveURL(/\/clients$/);
  });
});

test("signing in with no signal: the form says so, and the next tap signs in", async ({ page }) => {
  await page.goto("/login");
  // Before the page has taken over, the browser would send the form itself.
  await expect(page.locator("html")).toHaveAttribute("data-nav-ready", "");
  const phone = await signal(page);
  phone.lose();
  await page.getByLabel("Email").fill(USERS.owner.email);
  await page.getByLabel("Password", { exact: true }).fill(USERS.owner.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: NETWORK_ERROR_MESSAGE })).toBeVisible();
  phone.back();
  await signIn(page, USERS.owner.email, USERS.owner.password);
});
