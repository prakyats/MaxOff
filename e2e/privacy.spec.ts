import { expect, test } from "./fixtures";
import {
  expectBackStack,
  hydrated,
  runInstalled,
  type SessionRole,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * The staff privacy notice (v7.5, owner 2026-11-26 and 2026-12-22; docs/PRIVACY.md): every role reads
 * it at Me → Your information, five lines that open in place. Nothing about it is on a home screen.
 */
const LINES = ["What we keep", "Why", "Who sees it", "How long", "Your rights"];

for (const role of ["owner", "admin", "staff"] satisfies SessionRole[]) {
  test.describe(`the privacy notice (${role})`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("five lines in Me, each opening to the rest; nothing on the home screen", async ({
      page,
    }) => {
      await page.goto(USERS[role].home);
      await hydrated(page);
      await expect(page.getByText("Your information")).toHaveCount(0);

      await page.goto("/me");
      await hydrated(page);
      await page.locator('[data-slot="me-privacy-link"]').click();
      await expect(page).toHaveURL(/\/me\/privacy$/);
      const notice = page.locator('[data-slot="privacy-notice"]');
      await expect(notice.locator("summary")).toHaveCount(LINES.length);
      for (const [index, line] of LINES.entries()) {
        await expect(notice.locator("summary").nth(index)).toContainText(line);
      }
      const howLong = notice.locator("details").nth(LINES.indexOf("How long"));
      await expect(howLong.getByText("Attendance, leave and claims: 8 years.")).toBeHidden();
      await howLong.locator("summary").click();
      await expect(howLong.getByText("Attendance, leave and claims: 8 years.")).toBeVisible();
      await expect(howLong.getByText("Error reports: at most 90 days.")).toBeVisible();
      // Opening a line is not a page: one back returns to Me.
      await page.goBack();
      await expect(page).toHaveURL(/\/me$/);
    });

    test("installed: one back returns to Me, whatever was opened", async ({ page, isMobile }) => {
      test.skip(!isMobile, "the installed back gesture is the phone's (375 and 430)");
      await runInstalled(page);
      await page.goto("/me");
      await hydrated(page);
      await page.locator('[data-slot="me-privacy-link"]').click();
      await expect(page).toHaveURL(/\/me\/privacy$/);
      await expect(page.getByRole("heading", { name: "Your information", level: 1 })).toBeVisible();
      await page.locator('[data-slot="privacy-notice"] summary').first().click();
      await expectBackStack(page, [{ url: /\/me$/ }]);
    });
  });
}
