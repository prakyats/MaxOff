import type { Browser, Locator, Page } from "@playwright/test";

/**
 * A laptop with a touchscreen: a mouse that hovers, and a finger too (the owner's; 24 Dec 2026). Playwright's
 * `hasTouch` makes a tablet of it (no mouse), so the browser is told itself: Blink's pointer types (coarse 2,
 * fine 4) and hover types.
 */
const BOTH_POINTERS =
  "--blink-settings=primaryPointerType=4,availablePointerTypes=6,primaryHoverType=2,availableHoverTypes=3";

type Launch = { args?: string[] | undefined };

/** Such a laptop's browser, launched as this run launches its own. The caller closes it. */
export function touchLaptop<T extends Launch>(
  chromium: { launch: (options: T & { args: string[] }) => Promise<Browser> },
  options: T,
): Promise<Browser> {
  return chromium.launch({ ...options, args: [...(options.args ?? []), BOTH_POINTERS] });
}

/** A finger's tap, as the browser itself makes one of it (what `hover` shows included). */
export async function fingerTap(page: Page, target: Locator, at?: { x: number }): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("nothing to tap");
  const point = { x: at?.x ?? box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
