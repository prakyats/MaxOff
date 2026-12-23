import { expect } from "@playwright/test";

import { hydrated, uploadsReady } from "../helpers";
import { asMember } from "./as-member";
import { test } from "./as-role";
import { makeTask, MARK, openTasks, TO_SEND_BACK } from "./owner-uploads";
import { justLooking } from "./role";
import { closePanel, crewMember, find, isPhone, panel, place, press, question } from "./task-steps";
import { fileRow, inDrive, photos } from "./uploads-steps";

/**
 * One look at two places of the Uploads release on its last preview (24 Dec 2026), after `owner-uploads`: the
 * Crew's number on a version that was sent back, and a file that is kept after a Leave out that never got there.
 * `owner-uploads-clear` takes its task away with the others.
 */
const KEPT = `${MARK} · A file that is kept`;

test.describe.configure({ mode: "serial" });
test.beforeEach(({}, info) => {
  test.setTimeout(180_000);
  test.skip(isPhone(info), "once, at the laptop width");
});

test.describe("the Crew member", () => {
  test.use({ role: "staff" });
  test("version 1, sent back, still says how many came by the link", async ({ page }, info) => {
    expect(await find(page, info, TO_SEND_BACK), "the task is there").toBe(true);
    await press(
      info,
      place(page).locator('[data-slot="uploads-version"]').first().getByRole("button"),
    );
    const before = panel(page).locator('[data-slot="uploads-earlier"]', { hasText: "Version 1" });
    await expect(before.getByRole("listitem").filter({ hasText: "received by link" })).toHaveText(
      "1 file received by link",
    );
    await expect(before).not.toContainText("Walk Sender");
    await closePanel(page);
  });
});

test.describe("the Admin", () => {
  test.use({ role: "admin" });
  test("makes a task for one more file", async ({ page }) => {
    await page.goto("/today");
    await hydrated(page);
    await justLooking(page);
    const api = await asMember(page);
    const [me] = await api<{ id: string }[]>(
      "member_directory?role=eq.admin&status=eq.active&select=id&order=created_at&limit=1",
    );
    await makeTask(api, KEPT, await crewMember(), me!.id);
    expect((await openTasks(api)).map(({ title }) => title)).toContain(KEPT);
  });
});

test.describe("the Crew member, a bad line", () => {
  test.use({ role: "staff" });
  test("Leave out never gets there: Keep it, and the file goes on into Drive", async ({
    page,
  }, info) => {
    expect(await find(page, info, KEPT), "the task is there").toBe(true);
    await uploadsReady(page);
    const [photo] = await photos(page, ["kept.jpg"]);
    // A line slow enough to meet the file on its way.
    const line = await page.context().newCDPSession(page);
    const speed = (bytes: number) =>
      line.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: bytes,
      });
    await speed(4_000);
    await place(page).locator('[data-slot="uploads-files-input"]').setInputFiles([photo!]);
    const row = fileRow(page, "kept.jpg");
    await expect(row).toContainText(/Uploading \d+%/);
    // The tap's own call is lost; the route stays, and lets everything through afterwards.
    let lost = true;
    await page.route("**/tasks/**", (route) =>
      lost && route.request().headers()["next-action"] ? route.abort() : route.fallback(),
    );
    await press(info, row.getByRole("button", { name: /^Leave out/ }));
    await press(info, question(page).getByRole("button", { name: "Leave it out" }));
    await expect(question(page).getByRole("alert")).toBeVisible();
    lost = false;
    await press(info, question(page).getByRole("button", { name: "Keep it" }));
    await expect(question(page)).toBeHidden();
    await expect(row).toContainText(/Uploading|Starting|Waiting/);
    await speed(-1);
    await inDrive(page, "kept.jpg");
  });
});
