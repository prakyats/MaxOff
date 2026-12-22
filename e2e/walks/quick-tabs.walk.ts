import { expect, type Page, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";

/**
 * The walk's first step many times over, counted instead of judged (v4.10.2, 22 Dec 2026): the tabs
 * tapped one after the other while the home screen is still arriving. It answers one question on a
 * deployed Worker: how often React reports error 419 there (the page's stream ended before a late
 * part had come, so the browser drew that part itself), on a branch's preview and on main's, side by
 * side. An empty screen is counted too. It fails only on another error, or on an error screen.
 */
const ROUNDS = 8;

async function countEmptyFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const look = () => {
      const area = document.querySelector('#main > [data-slot="route"]');
      if (area && !(area.textContent ?? "").trim()) sessionStorage.setItem("empty", "1");
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    // What the page looked like when the error came: still arriving, or over?
    window.addEventListener("error", (event) => {
      if (!event.message.includes("#419")) return;
      const at = `${document.readyState} on ${location.pathname} after ${Math.round(performance.now())} ms`;
      sessionStorage.setItem("at419", `${sessionStorage.getItem("at419") ?? ""}[${at}]`);
    });
  });
}

test("quick tabs, counted", async ({ context }, info) => {
  test.setTimeout(240_000);
  const first = await context.newPage();
  await first.goto(HOME);
  await hydrated(first);
  await justLooking(first);
  await first.close();

  const counts = { rounds: 0, with419: 0, empty: 0 };
  const others: string[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await countEmptyFrames(page);
    await page.goto(HOME, { waitUntil: "commit" });
    for (const path of ["/tasks", "/calendar", HOME]) {
      const tab = page.locator(`[data-nav="${path.slice(1)}"]:visible`).first();
      if (info.project.name.startsWith("phone")) await tab.tap();
      else await tab.click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    const seen = await page.evaluate(() => ({
      empty: sessionStorage.getItem("empty") !== null,
      at419: sessionStorage.getItem("at419"),
    }));
    counts.rounds += 1;
    if (errors.some((message) => message.includes("#419"))) counts.with419 += 1;
    if (seen.empty) counts.empty += 1;
    others.push(...errors.filter((message) => !message.includes("#419")));
    process.stderr.write(`quick tabs ${info.project.name} #${round}: ${seen.at419 ?? "clean"}\n`);
    await page.close();
  }
  process.stderr.write(`quick tabs ${info.project.name}: ${JSON.stringify(counts)}\n`);
  expect(others, "no other error").toEqual([]);
});
