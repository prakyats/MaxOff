import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

const { owner, staff } = USERS;

/**
 * A task's outline carries the name of the line that was tapped (owner, 24 Dec 2026). On every kind of line it
 * is the page's own title or no name at all, never other words of the line; and what stands under it on a phone
 * is where the route's own outline has it (`tapped-title.tsx`).
 */
test("the outline's title is the tapped task's, on each kind of line", async ({ page }, info) => {
  test.slow();
  const prefix = `Tapped ${info.project.name}`;
  await removeTasksTitled(prefix);
  const title = `${prefix}: a name long enough to take two lines and more on any phone there is`;
  const day = addISTDays(todayIST(), 1);
  const crew = await memberIdOf(staff.email);
  const id = await rpcAs<string>(owner.email, owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(day, "18:00"),
    assignee_ids: [crew],
    primary_owner_id: crew,
    approving_admin_id: null,
  });
  await withoutLiveUpdates(page);
  let release = () => {};
  let held = Promise.resolve();
  await page.route(
    ({ pathname }) => pathname === `/tasks/${id}`,
    async (route) => {
      if (route.request().headers()["next-router-prefetch"] === undefined) await held;
      await route.continue().catch(() => undefined);
    },
  );
  let named = 0;
  for (const from of [
    "/tasks",
    `/tasks/all?q=${encodeURIComponent(prefix)}`,
    `/calendar?date=${day}`,
  ]) {
    await test.step(from, async () => {
      await page.goto(from);
      await hydrated(page);
      const line = page.locator(`#main a[href^="/tasks/${id}"]:visible`).first();
      // The phone's Tasks lists only the soonest, and a laptop's month opens a day in its window.
      if (
        !(await line.waitFor({ timeout: 5_000 }).then(
          () => true,
          () => false,
        ))
      )
        return;
      // The outlines are drawn a moment after the page (`TaskTapSkeleton`); the calendar draws none itself.
      if (from.startsWith("/tasks"))
        await expect(page.locator("html")).toHaveAttribute("data-tap-drawings", "ready");
      held = new Promise((done) => (release = () => done()));
      await line.click();
      const outline = page.locator('[data-slot="loading-task"]:visible').first();
      if (from.startsWith("/tasks")) await expect(outline).toBeVisible();
      else if (!(await outline.isVisible())) return release();
      const said = (await outline.locator("h1").textContent())?.trim() ?? "";
      expect(["", title], "the whole title or none").toContain(said);
      if (said !== "") {
        named += 1;
        if (info.project.name !== "desktop") {
          await expect(outline.locator('[data-slot="loading-task-title-full"]')).toHaveAttribute(
            "data-title",
            title,
          );
        }
      }
      release();
      await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
      await expect(page.locator("#main h1").first()).toHaveText(title);
    });
  }
  expect(named, "at least the lines of Tasks say it").toBeGreaterThan(0);
  await removeTasksTitled(prefix);
});
