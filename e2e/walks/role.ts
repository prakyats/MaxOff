import { expect, type Page } from "@playwright/test";

/** Where "/" lands for the walk's role (`WALK_ROLE`): the Crew's home is My Day. */
export const HOME = (process.env.WALK_ROLE ?? "owner") === "staff" ? "/my-day" : "/today";

/**
 * An Admin or Crew member with no started day is asked "Started working?" over the whole page once
 * the app is ready. Answered with Just looking, which records nothing. Call it after a screen the test
 * opened is live and before the first tap: closing the question steps back in history. Answered once, it
 * stays away for half an hour (`promptSnoozeKey`), and then this does nothing.
 */
export async function justLooking(page: Page): Promise<void> {
  if ((await page.locator('[data-slot="start-day-prompt-mount"]').count()) === 0) return;
  const answered = await page.evaluate(() =>
    Object.keys(localStorage).some((key) => key.startsWith("maxoff:start-day-prompt:")),
  );
  if (answered) return;
  const answer = page.locator('[data-slot="just-looking"]');
  await answer.click();
  await expect(answer).toBeHidden();
}
