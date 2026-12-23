import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME } from "./role";

/**
 * Times for the Owner's walk of App speed on staging, where nobody opens a screen 20 times: two made-up
 * releases, twenty openings a screen each, sent as a phone's are (`app_speed_add`, as the member signed
 * in; run it once, as any role). Their numbers are lower than any real release's, so the first real one
 * comes after them, and they go by themselves after 30 days. The numbers are the approved picture's.
 */
const RELEASES = ["v0.1.0", "v0.2.0"] as const;
const SCREENS: Readonly<Record<string, readonly [before: number, now: number]>> = {
  "/calendar": [295, 340],
  "/clients/:id": [274, 280],
  "/reports": [230, 240],
  "/tasks": [235, 220],
  "/approvals": [219, 215],
  "/people": [202, 205],
  "/tasks/:id": [206, 200],
  "/clients": [193, 195],
  "/leave/attendance": [190, 190],
  "/today": [188, 180],
  "/my-day": [164, 160],
  "/notifications": [149, 150],
};
/** Twenty times around `ms`, whose middle one is `ms` itself. */
const around = (ms: number) => Array.from({ length: 20 }, (_, index) => ms + (index - 9) * 3);

test.skip(({ isMobile }) => isMobile, "sent once, at the laptop width");

test("App speed has two releases to compare", async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  let sent = 0;
  for (const [release, version] of RELEASES.entries()) {
    for (const [screen, times] of Object.entries(SCREENS)) {
      await api("rpc/app_speed_add", {
        p_version: version,
        p_times: { [screen]: around(times[release]!) },
      });
      sent += 1;
    }
  }
  expect(sent).toBe(RELEASES.length * Object.keys(SCREENS).length);
  process.stdout.write(`walk: times for ${Object.keys(SCREENS).length} screens, two releases\n`);
});
