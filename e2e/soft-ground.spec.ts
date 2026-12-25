import { chromium } from "@playwright/test";

import { expect, test } from "./fixtures";
import { hydrated, pixels, storageStateFor } from "./helpers";

/**
 * Soft's light belongs to the screen (owner, 24 Dec 2026: the violet one came up from below as the page
 * scrolled, and the strip under the bell cut the blue one in a straight line). Everybody had looked at the
 * pages from their top only, without a scrollbar. So here the empty ground is read pixel by pixel at five
 * scroll places, in a browser that shows its scrollbar as a laptop with a mouse does.
 */
test.describe.configure({ mode: "parallel" });

const HEIGHT = 720;
/** The browser lays a fine grain over every gradient (against bands): neighbours differ by up to 3 of 255. */
const GRAIN = 5;
for (const theme of ["dark", "light"] as const) {
  for (const width of [1024, 1280, 1920]) {
    test(`Soft, ${theme}, ${width} px: the light stands still at every scroll place, and nothing cuts it`, async ({
      isMobile,
      baseURL,
    }) => {
      test.skip(Boolean(isMobile), "it opens its own laptop window");
      const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
      try {
        const context = await browser.newContext({
          baseURL: baseURL!,
          viewport: { width, height: HEIGHT },
          colorScheme: theme,
          bypassCSP: true,
          storageState: storageStateFor("owner"),
        });
        const page = await context.newPage();
        await page.goto("/me/guide");
        await hydrated(page);
        // Only the ground is left: the page's own words, the menu and the bell are away, the strip is not.
        const ground = async (height: number) => {
          await page.evaluate(
            ({ height, theme }) => {
              document.documentElement.classList.toggle("dark", theme === "dark");
              const style =
                document.getElementById("only-ground") ?? document.createElement("style");
              style.id = "only-ground";
              style.textContent = `
                [data-slot="sidebar"], [data-slot="top-bar-controls"], body > :not([data-slot="app-shell"]) { visibility: hidden !important }
                main > * { display: none !important }
                main { height: ${height}px; flex: none !important }`;
              document.head.append(style);
            },
            { height, theme },
          );
          await page.waitForTimeout(100);
        };
        await ground(3_000);
        const last = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        expect(last, "a long page").toBeGreaterThan(2_000);
        const at = async (y: number) => {
          await page.evaluate(async (y) => {
            window.scrollTo(0, y);
            for (let frame = 0; frame < 3; frame += 1)
              await new Promise((next) => requestAnimationFrame(next));
          }, y);
          return pixels(page);
        };
        const top = await at(0);

        // No step anywhere: two neighbours differ by a hair only, also where the scrollbar begins.
        const steps: string[] = [];
        // The scrollbar's thumb lies on the light, in the middle of its last 14 px.
        const thumb = (x: number) => x >= width - 11 && x < width - 3;
        const differ = (a: Uint8Array, i: number, b: Uint8Array, j: number) =>
          Math.max(...[0, 1, 2].map((c) => Math.abs(a[i * 3 + c]! - b[j * 3 + c]!)));
        for (let y = 0; y < HEIGHT; y += 1)
          for (let x = 0; x < width; x += 1) {
            const here = y * width + x;
            if (thumb(x) || thumb(x + 1)) continue;
            if (x + 1 < width && differ(top, here, top, here + 1) >= GRAIN)
              steps.push(`beside ${x},${y}`);
            if (y + 1 < HEIGHT && differ(top, here, top, here + width) >= GRAIN)
              steps.push(`under ${x},${y}`);
          }
        expect(steps.slice(0, 5), "a step in the light").toEqual([]);

        // The same picture at every other place, with the strip over it, and on a page too short to scroll.
        const same = (name: string, now: Uint8Array) => {
          let worst = 0;
          let where = "";
          for (let i = 0; i < width * HEIGHT; i += 1) {
            if (thumb(i % width)) continue;
            const by = differ(top, i, now, i);
            if (by > worst) [worst, where] = [by, `${i % width},${Math.floor(i / width)}`];
          }
          expect(
            worst,
            `${name}: the light moved, or something lies on it, at ${where}`,
          ).toBeLessThan(GRAIN);
        };
        for (const y of [24, HEIGHT, Math.round(last / 2), last])
          same(`scrolled ${y}`, await at(y));
        await ground(100);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(HEIGHT);
        same("a short page", await pixels(page));
      } finally {
        await browser.close();
      }
    });
  }
}
