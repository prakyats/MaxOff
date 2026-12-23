import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { systemClock } from "../../src/core/time";
import { hydrated, taskView, uploadsReady } from "../helpers";
import { justLooking } from "./role";

/** What walks of a task's page share: how a person finds a task, and gets about on it. */

export const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");

export const status = (page: Page) => page.locator('[data-slot="task-status"]');
export const step = (page: Page, name: string | RegExp) =>
  page.locator('[data-slot="task-next-step"]').getByRole("button", { name });
export const standing = (page: Page) => page.locator('[data-slot="task-standing"]:visible');
export const place = (page: Page) => page.locator('[data-slot="uploads-place"]');
/** The card's panel, with everything in it. */
export const panel = (page: Page) => page.locator('[data-slot="uploads-details"]');
export const question = (page: Page) => page.getByRole("alertdialog");

/** A finger on a phone, a click on a laptop. */
export const press = (info: TestInfo, target: Locator) =>
  isPhone(info) ? target.tap() : target.click();

/** One picture a step, when asked for (`WALK_SHOTS=1`, a local run). */
export async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  if (process.env.WALK_SHOTS !== "1") return;
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

/** Opens the walk's task from All tasks, as a person looks for one. False: there is none open. */
export async function find(page: Page, info: TestInfo, title: string): Promise<boolean> {
  await page.goto("/tasks/all");
  await hydrated(page);
  await justLooking(page);
  const search = page.getByRole("searchbox", { name: "Search tasks" });
  const none = page.getByText(/^(No |Nothing )/).first();
  await expect(search.or(none).first()).toBeVisible();
  // Where nobody has a task yet there is nothing to search either.
  if (!(await search.isVisible())) return false;
  await search.fill(title);
  const row = page.getByRole("link", { name: title }).filter({ visible: true });
  await expect(row.or(none).first()).toBeVisible();
  if ((await row.count()) === 0) return false;
  await press(info, row.first());
  await onTask(page);
  return true;
}

/** To the work, the chat or the details, wherever this screen has them; back closes a phone's chat. */
export async function go(
  page: Page,
  info: TestInfo,
  view: "work" | "chat" | "details",
): Promise<void> {
  const sheet = page.locator('[data-slot="task-chat-sheet"]');
  if (view !== "chat" && (await sheet.isVisible())) {
    await page.goBack();
    await expect(sheet).toBeHidden();
  }
  const control = taskView(page, view);
  if (view === "chat" && isPhone(info)) {
    if (!(await sheet.isVisible())) await press(info, control);
    await expect(sheet).toBeVisible();
    return;
  }
  if ((await control.getAttribute("aria-current")) !== "true") await press(info, control);
  await expect(control).toHaveAttribute("aria-current", "true");
}

/** What of this task had been answered by now: the browser's own times, in ms since the page was opened. */
const answered = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((entry) => entry.name.includes(location.pathname) || entry.name.includes("/api/"))
      .slice(-14)
      .map((entry) => {
        const { startTime, responseStart, responseEnd } = entry as PerformanceResourceTiming;
        const what = entry.name.includes("/api/") ? new URL(entry.name).pathname : "the task";
        return `${what} ${[startTime, responseStart, responseEnd].map(Math.round).join("-")}`;
      })
      .concat(`now ${Math.round(performance.now())}`)
      .join(", "),
  );

/** In the job's log and its report; times only. */
async function note(page: Page, what: string): Promise<void> {
  const line = `${what}, ${systemClock().toISOString()}; its answers, ms: ${await answered(page)}`;
  test.info().annotations.push({ type: "late", description: line });
  process.stdout.write(`[walk] ${line}\n`);
}

/**
 * The task's page is there and answers. One whose outline stands longer than 5 s is noted with the time and
 * with what of it had arrived by then, and loaded once more, as a person would; the walk goes on.
 */
export async function onTask(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
  try {
    await uploadsReady(page);
  } catch {
    await note(page, "the outline stood over 5 s");
    await page.reload();
    await uploadsReady(page);
  }
}

/** What a tap's own re-read of the page brings: noted when it takes over 5 s, red when it never comes. */
export async function comes(page: Page, there: Locator, words: string): Promise<void> {
  try {
    await expect(there).toContainText(words);
  } catch {
    await note(page, `"${words}" wasn't there after 5 s`);
    await expect(there).toContainText(words, { timeout: 40_000 });
    await note(page, `"${words}" came`);
  }
}

/** Back closes the panel, and the task is still there. */
export async function closePanel(page: Page): Promise<void> {
  if (await panel(page).isVisible()) await page.goBack();
  await expect(panel(page)).toBeHidden();
}

/** ⋯, one of its lines. */
export async function choose(page: Page, info: TestInfo, line: string): Promise<void> {
  await press(info, page.getByRole("button", { name: "Task actions" }));
  await press(info, page.getByRole("menuitem", { name: line }));
}

export async function reason(
  page: Page,
  info: TestInfo,
  text: string,
  button: string,
): Promise<void> {
  const asked = page.getByRole("dialog").filter({ visible: true });
  await asked.getByRole("textbox").fill(text);
  await press(info, asked.getByRole("button", { name: button }));
  await expect(asked).toBeHidden();
}

/** Whom the walk signs in as for the Crew: the first active one, by id (never a name in a public log). */
export async function crewMember(): Promise<string> {
  if (process.env.WALK_CREW) return process.env.WALK_CREW;
  const { service } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const { data, error } = await service
    .from("members")
    .select("id")
    .eq("role", "staff")
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1);
  if (error || !data?.[0]) throw new Error("no active Crew member to put on the task");
  return data[0].id as string;
}

/** What a run that stopped half way left open is cancelled first, so this one starts from nothing. */
export async function clear(page: Page, info: TestInfo, title: string): Promise<void> {
  for (let left = 0; left < 5 && (await find(page, info, title)); left += 1) {
    await choose(page, info, "Cancel task");
    await reason(page, info, "Left open by an earlier walk.", "Cancel task");
    await expect(status(page)).toHaveText("Cancelled");
  }
}
