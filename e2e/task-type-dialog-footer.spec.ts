import { expect, test } from "./fixtures";
import { animationsSettled, storageStateFor } from "./helpers";
import { decodePng } from "./png";

test.use({ storageState: storageStateFor("owner") });

test.describe("task types: the Edit dialog's footer at 1.5× (the Owner's re-check, 19 Dec 2026)", () => {
  // A Windows laptop at 150 %: the dialog's and the sticky footer's bottoms fell on a third of a
  // CSS pixel, and a 1 px line of the colour dots painted below Cancel and Save.
  test.use({ deviceScaleFactor: 1.5 });
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "the laptop's centred dialog");

  test("nothing of the dialog's body shows below Cancel and Save at 511, 515 and 531 px", async ({
    page,
  }) => {
    for (const [height, trim] of [
      [511, 0.67],
      [515, 0.67],
      [531, 0.67],
      [511, 0.33],
    ] as const) {
      await page.setViewportSize({ width: 1282, height });
      // A 150 % Windows window is a fractional number of CSS pixels tall (511.33), which a test
      // viewport cannot be: the dialog is trimmed by that fraction instead, so its bottom and the
      // footer's fall on a third of a pixel as they did on the Owner's laptop (479.33 at 511).
      await page.goto("/settings/task-types");
      await page.addStyleTag({
        content: `[data-slot="dialog-content"] { max-height: calc(100dvh - 4rem - ${trim}px) !important; }`,
      });
      await page.getByRole("button", { name: "Edit Meeting" }).click();
      const dialog = page.locator('[data-slot="dialog-content"]');
      await expect(dialog).toBeVisible();
      await animationsSettled(page);
      const at = await dialog.evaluate((el) => {
        el.scrollTop = 0;
        const box = el.getBoundingClientRect();
        const footer = el.querySelector('[data-slot="dialog-footer"]') as HTMLElement;
        const buttons = [...footer.querySelectorAll("button")].map((b) =>
          b.getBoundingClientRect(),
        );
        return {
          left: box.left,
          right: box.right,
          bottom: box.bottom,
          below: Math.max(...buttons.map((b) => b.bottom)),
          corner: parseFloat(getComputedStyle(el).borderBottomLeftRadius),
        };
      });
      const shot = decodePng(await page.screenshot());
      const scale = shot.width / 1282;
      // Every device row wholly inside the dialog, from under the buttons to its bottom edge,
      // clear of its rounded corners: the footer's own surface only, nothing of the body.
      const first = Math.ceil((at.below + 1) * scale);
      const last = Math.floor(at.bottom * scale) - 1;
      const side = Math.max(16, at.corner);
      const from = Math.ceil((at.left + side) * scale);
      const to = Math.floor((at.right - side) * scale);
      const stray: string[] = [];
      for (let y = first; y <= last; y += 1) {
        for (let x = from; x < to; x += 1) {
          const i = (y * shot.width + x) * 4;
          const [r, g, b] = [shot.data[i]!, shot.data[i + 1]!, shot.data[i + 2]!];
          if (Math.min(r, g, b) < 235) stray.push(`(${x},${y}) rgb(${r},${g},${b})`);
        }
      }
      expect(
        stray.slice(0, 5),
        `${height} px (−${trim}): rows ${first}–${last} under the footer`,
      ).toEqual([]);
      await page.keyboard.press("Escape");
    }
  });
});
