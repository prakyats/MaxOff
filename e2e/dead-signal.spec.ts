import type { BrowserContext, Locator, Page, Request } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addISTDays, todayIST } from "../src/core/time";
import {
  addTaskPeople,
  answerStartPrompt,
  chooseClient,
  chooseTaskType,
  hideAndShow,
  pageLive,
  resetAttendanceAndLeave,
  signIn,
  startPrompt,
  storageStateFor,
  withoutLiveUpdates,
} from "./helpers";

/**
 * The owner's walk of v4.24.0 (24 Dec 2026): on a dead signal the whole page was replaced by "You're offline",
 * and a filled-in New task with it. MaxOff read the screen again by itself as it came back into view, and Next
 * answers a read that fails by loading the whole page. Nothing the app reads by itself may do that
 * (`own-reread.ts`): the page and every typed word stay, and the read is made up for later.
 */
const deadNow = new WeakSet<BrowserContext>();
const DEAD = {
  "no connection": {
    lose: (context: BrowserContext) => context.setOffline(true),
    back: (context: BrowserContext) => context.setOffline(false),
  },
  /**
   * The browser thinks it is online, and nothing gets through. The route stays when the signal is back and lets
   * everything pass: taking it away can hold a request that is just leaving for ever (`must-know.md`).
   */
  "a dead signal": {
    lose: async (context: BrowserContext) => {
      deadNow.add(context);
      await context.route("**/*", (route) =>
        deadNow.has(context) ? route.abort() : route.fallback(),
      );
    },
    back: async (context: BrowserContext) => void deadNow.delete(context),
  },
};

const isRereadOf = (request: Request, path: string) =>
  request.headers()["rsc"] === "1" &&
  !request.headers()["next-router-prefetch"] &&
  new URL(request.url()).pathname === path;

/** Put away for half a minute and more, and taken out again. */
async function comeBack(page: Page) {
  await page.clock.fastForward(31_000);
  await hideAndShow(page);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

const mark = (page: Page) =>
  page.evaluate(() => void Object.assign(window, { sameDocument: true }));
const marked = (page: Page) =>
  page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument === true);

const FORMS = [
  {
    role: "owner",
    path: "/tasks",
    opens: "New task",
    field: async (form: Locator) => {
      await chooseTaskType(form.page(), form, "Normal");
      return form.getByLabel("Title");
    },
  },
  {
    role: "owner",
    path: "/clients",
    opens: "New client",
    field: async (form: Locator) => form.getByLabel("Client name"),
  },
  {
    role: "staff",
    path: "/leave",
    opens: "Request leave",
    field: async (form: Locator) => form.getByLabel("Reason (optional)"),
  },
] as const;

for (const [name, signal] of Object.entries(DEAD)) {
  for (const { role, path, opens, field } of FORMS) {
    test.describe(`${opens}, ${name}`, () => {
      // Its requests are counted: held up by the app's service worker, one can go unseen.
      test.use({ storageState: storageStateFor(role), serviceWorkers: "block" });

      test("coming back to MaxOff leaves the page and the words, and reads it again later", async ({
        page,
        context,
      }) => {
        await withoutLiveUpdates(page);
        await page.clock.install();
        await page.goto(path);
        await answerStartPrompt(page);
        await pageLive(page);
        await mark(page);
        await page.getByRole("button", { name: opens }).filter({ visible: true }).first().click();
        const form = page.getByRole("dialog", { name: opens });
        const words = await field(form);
        await words.fill("Typed before the signal went");

        await signal.lose(context);
        await comeBack(page);
        await page.waitForTimeout(2_500);
        expect(await marked(page), "the page was loaded anew").toBe(true);
        await expect(words).toHaveValue("Typed before the signal went");

        // The signal is back: nothing is read over the open form; once it is closed, the screen is.
        const reread: string[] = [];
        page.on("request", (request) => {
          if (isRereadOf(request, path)) reread.push(request.url());
        });
        await signal.back(context);
        await comeBack(page);
        await page.waitForTimeout(2_500);
        expect(reread, "read again over typed words").toEqual([]);
        await page.goBack();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: /^Discard/ })
          .click();
        await expect(form).toBeHidden();
        await expect.poll(() => reread.length, { timeout: 10_000 }).toBeGreaterThan(0);
        expect(await marked(page)).toBe(true);
      });
    });
  }
}

const PEOPLE: Record<string, string> = {
  desktop: "20000000-0000-4000-8000-000000000032",
  mobile: "20000000-0000-4000-8000-000000000033",
  "mobile-lg": "20000000-0000-4000-8000-000000000034",
};

test.describe("My Day before Start day", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const [name, signal] of Object.entries(DEAD)) {
    test(`${name}: the prompt stays, and its button says what happened`, async ({
      page,
      context,
    }, info) => {
      // One of `refresh.spec.ts`'s own people, before their day.
      const id = PEOPLE[info.project.name] ?? "";
      await resetAttendanceAndLeave(id);
      try {
        await page.clock.install();
        await signIn(page, `refresh-${info.project.name}@maxoff.local`, "refresh-local-password", {
          day: "stop",
        });
        await page.goto("/my-day");
        await pageLive(page);
        await mark(page);
        const start = startPrompt(page).locator('[data-slot="start-day"]');
        await expect(start).toBeVisible();
        await signal.lose(context);
        await comeBack(page);
        await page.waitForTimeout(1_500);
        expect(await marked(page), "the page was loaded anew").toBe(true);
        await start.click();
        await expect(
          page.getByText(
            name === "no connection" ? "No network, tap again." : "Couldn't reach MaxOff.",
          ),
        ).toBeVisible();
        await page.waitForTimeout(1_500);
        expect(await marked(page)).toBe(true);
      } finally {
        await signal.back(context);
        await resetAttendanceAndLeave(id);
      }
    });
  }
});

/** MaxOff was updated while this tab was put away: it answers, and with another version. */
test.describe("back with a signal, on a newer MaxOff", () => {
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  test("nothing typed: it is read as ever; with typed words the page stays, and the notice offers the reload", async ({
    page,
  }) => {
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto("/clients");
    await answerStartPrompt(page);
    await pageLive(page);
    await mark(page);
    const notice = page.locator('[data-slot="app-updated"]');
    await page.route("**/api/deployment", (route) =>
      route.fulfill({ json: { id: "a-newer-build" } }),
    );
    // Next loads the new version with this read, as its answer names the other build (faked here only for the
    // question, so it stays a read).
    const read = page.waitForRequest((request) => isRereadOf(request, "/clients"));
    await comeBack(page);
    await read;
    await expect(notice).toHaveCount(0);

    await page
      .getByRole("button", { name: "New client" })
      .filter({ visible: true })
      .first()
      .click();
    const name = page.getByRole("dialog", { name: "New client" }).getByLabel("Client name");
    await name.fill("Typed before the update");
    const reread: string[] = [];
    page.on("request", (request) => {
      if (isRereadOf(request, "/clients")) reread.push(request.url());
    });
    await comeBack(page);
    await page.waitForTimeout(2_500);
    expect(reread).toEqual([]);
    await expect(notice).toContainText("MaxOff was updated");
    await expect(name).toHaveValue("Typed before the update");
    expect(await marked(page)).toBe(true);
  });
});

/** The part of an element that can be seen: inside the window, its sheet, and not under pinned buttons. */
const wholeInView = (element: Locator) =>
  element.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const at = (x: number, y: number) => {
      const top = document.elementFromPoint(x, y);
      return top !== null && (node.contains(top) || top.contains(node));
    };
    const x = box.left + box.width / 2;
    return at(x, box.top + 2) && at(x, box.bottom - 2);
  });

test.describe("after a lost answer, a phone shows the line with its Retry, and the buttons, whole", () => {
  test.skip(({ isMobile }) => !isMobile, "a phone's sheet");

  for (const height of [667, 759, 812]) {
    test.describe(`${height} px high`, () => {
      test.describe("New task", () => {
        test.use({ storageState: storageStateFor("owner") });
        test("Retry stands above Create task", async ({ page, context }, info) => {
          await page.setViewportSize({ width: 375, height });
          await page.goto("/tasks");
          await answerStartPrompt(page);
          await pageLive(page);
          await page.getByRole("button", { name: "New task" }).click();
          const form = page.locator('[data-slot="task-form-dialog"]');
          await chooseTaskType(page, form, "Normal");
          await form.getByLabel("Title").fill("Never sent");
          await addTaskPeople(page, form, [`Test Task Staff (${info.project.name})`]);
          await form.getByLabel("Deadline").fill(addISTDays(todayIST(), 6));
          await DEAD["a dead signal"].lose(context);
          await chooseClient(page, form);
          await form.getByRole("button", { name: "Create task" }).click();
          const retry = form.getByRole("button", { name: "Retry" });
          await expect(retry).toBeVisible();
          await page.waitForTimeout(400);
          expect(await wholeInView(retry), "Retry").toBe(true);
          expect(await wholeInView(form.getByRole("button", { name: "Create task" }))).toBe(true);
          expect(await wholeInView(form.getByRole("button", { name: "Cancel" })), "Cancel").toBe(
            true,
          );
        });
      });

      test.describe("Request leave", () => {
        test.use({ storageState: storageStateFor("staff") });
        test("Cancel is not cut off", async ({ page, context }) => {
          await page.setViewportSize({ width: 375, height });
          await page.goto("/leave");
          await answerStartPrompt(page);
          await pageLive(page);
          await page.getByRole("button", { name: "Request leave" }).first().click();
          const form = page.getByRole("dialog", { name: "Request leave" });
          await form.getByLabel("Reason (optional)").fill("Never sent");
          await DEAD["a dead signal"].lose(context);
          await form.getByRole("button", { name: "Request leave" }).click();
          await expect(form.locator('[data-slot="action-failed"]')).toBeVisible();
          await page.waitForTimeout(400);
          expect(await wholeInView(form.locator('[data-slot="action-failed"]')), "the line").toBe(
            true,
          );
          expect(await wholeInView(form.getByRole("button", { name: "Cancel" })), "Cancel").toBe(
            true,
          );
        });
      });
    });
  }
});
