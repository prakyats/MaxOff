import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type BrowserContextOptions, devices } from "@playwright/test";

import { expect, test } from "./fixtures";
import { expectSettled, hydrated, storageStateFor } from "./helpers";

/**
 * Soft is the laptop's look (owner, 22 Dec 2026): "The phone look will stay as it is." So a phone,
 * held either way, a tablet of any size and a window as narrow as a phone keep every value they
 * have. The sign-in page is enough: the values sit on <html>, and every page reads the same ones.
 */
const window_ = (width: number): BrowserContextOptions => ({
  viewport: { width, height: 800 },
  isMobile: false,
  hasTouch: false,
});
const LAPTOP: [string, BrowserContextOptions][] = [
  ["a laptop", window_(1280)],
  ["the narrowest window with the side menu", window_(769)],
];
const OTHERS: [string, BrowserContextOptions][] = [
  ["a window as narrow as the phone's layout", window_(768)],
  ["a phone, 375 wide", { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } }],
  ["a phone, 430 wide", { ...devices["Pixel 5"], viewport: { width: 430, height: 932 } }],
  ["a phone held sideways", { ...devices["iPhone 14 Pro Max landscape"] }],
  ["a tablet", { ...devices["iPad Mini"] }],
  ["a large tablet held sideways", { ...devices["iPad Pro 11 landscape"] }],
];

test.describe("who gets Soft", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "each case opens its own window");

  for (const [list, soft] of [
    [LAPTOP, true],
    [OTHERS, false],
  ] as const) {
    for (const [who, options] of list) {
      test(`${who}: ${soft ? "Soft" : "the look it has"}`, async ({ browser }) => {
        const context = await browser.newContext({
          ...options,
          storageState: { cookies: [], origins: [] },
        });
        const page = await context.newPage();
        await page.goto("/login");
        const look = await page.evaluate(() => {
          const read = getComputedStyle(document.documentElement);
          const value = (name: string) => read.getPropertyValue(name).trim();
          return {
            rem: ["--button-h", "--title-size", "--radius"].map((name) => parseFloat(value(name))),
            ground: value("--ground"),
          };
        });
        if (soft) {
          expect(look.rem).toEqual([2.25, 1.875, 1.5]);
          expect(look.ground).toContain("radial-gradient");
        } else {
          expect(look).toEqual({ rem: [2, 1.5, 0.625], ground: "none" });
        }
        await context.close();
      });
    }
  }
});

/**
 * The keyboard on a laptop zoomed to 200 % (a 1920 px screen is then 960 wide). In Soft the bell floats
 * and what scrolls under it fades away, so what takes the focus has to stop below that strip.
 */
test("Soft at 200 %: going back with Shift+Tab, the focus is never under the bell's strip", async ({
  browser,
  isMobile,
}) => {
  test.skip(Boolean(isMobile), "it opens its own laptop window");
  const context = await browser.newContext({
    ...window_(960),
    viewport: { width: 960, height: 540 },
    storageState: storageStateFor("owner"),
  });
  const page = await context.newPage();
  await page.goto("/me/guide");
  await hydrated(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const under: string[] = [];
  let inMain = 0;
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press("Shift+Tab");
    const at = await page.evaluate(() => {
      const focus = document.activeElement;
      const strip = document.querySelector('[data-slot="top-bar"]')!.getBoundingClientRect().bottom;
      if (!focus?.closest("main") || window.scrollY === 0) return null;
      return { top: focus.getBoundingClientRect().top - strip, name: focus.textContent ?? "" };
    });
    if (!at) continue;
    inMain += 1;
    if (at.top < 0) under.push(`${at.name.slice(0, 40)}: ${Math.round(at.top)} px`);
  }
  expect(inMain, "the walk went up the page").toBeGreaterThan(20);
  expect(under).toEqual([]);
  await context.close();
});

/**
 * What the reading of 24 Dec found: Soft's own rules must not take a state away, or let a press through
 * to what they hide. The parts are put on the page with the classes the app gives them, so the test needs
 * no data and holds for every place that uses them.
 */
test("Soft: what the bell's strip hides cannot be pressed, and what shows can", async ({
  browser,
  isMobile,
}) => {
  test.skip(Boolean(isMobile), "it opens its own laptop window");
  const context = await browser.newContext({
    ...window_(1280),
    storageState: storageStateFor("owner"),
  });
  const page = await context.newPage();
  await page.goto("/me/guide");
  await hydrated(page);
  /** What a click lands on at this height, with a button lying there, once the page has scrolled by `y`. */
  const hit = (y: number, height: number) =>
    page.evaluate(
      async ([y, height]) => {
        window.scrollTo(0, y!);
        document.querySelector("[data-test-button]")?.remove();
        const button = Object.assign(document.createElement("button"), { textContent: "Approve" });
        button.dataset["testButton"] = "";
        const at = document.querySelector("main")!.getBoundingClientRect().left + 60;
        button.style.cssText = `position:absolute;left:${at + window.scrollX}px;top:${height! - 4 + window.scrollY}px;width:120px;height:8px;z-index:1`;
        document.querySelector("main")!.append(button);
        const box = button.getBoundingClientRect();
        const by = height! - box.top - 4;
        button.style.translate = `${at - box.left}px ${by}px`;
        for (let frame = 0; frame < 3; frame += 1)
          await new Promise((next) => requestAnimationFrame(next));
        const on = document.elementFromPoint(at + 60, height!);
        return on === button
          ? "the button"
          : (on?.closest("[data-slot]")?.getAttribute("data-slot") ?? "");
      },
      [y, height] as const,
    );
  expect(await hit(300, 10), "hidden, at the strip's head").toBe("top-bar");
  expect(await hit(300, 45), "hidden, at the end of its solid part").toBe("top-bar");
  expect(await hit(300, 60), "hidden, where the bell's sheet ends").toBe("top-bar");
  expect(await hit(300, 90), "below the strip").toBe("the button");
  expect(await hit(0, 45), "at the page's top the title's own buttons are there").toBe(
    "the button",
  );
  await context.close();
});

/**
 * Every class of the app that gives a border a colour of its own ("border-l-danger",
 * "has-[:checked]:border-strong"…). A plain line and a quiet button's edge say nothing, and Soft draws
 * both another way on a sheet on purpose.
 */
function borderColours(): string[] {
  const found = new Set<string>();
  const src = join(process.cwd(), "src");
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".tsx") && !file.endsWith(".ts")) continue;
    if (/\.test\.|[\\/]tests[\\/]/.test(file)) continue;
    for (const [token] of readFileSync(join(src, file), "utf8").matchAll(
      /[^\s"'`]*\bborder-[a-z][^\s"'`]*/g,
    ))
      if (!token.includes("$") && !/border-(border|button-line)\b/.test(token)) found.add(token);
  }
  return [...found];
}

for (const theme of ["light", "dark"] as const) {
  test(`Soft, ${theme}: a card's edge never takes the place of a line that says something`, async ({
    browser,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "it opens its own laptop window");
    const context = await browser.newContext({
      ...window_(1280),
      colorScheme: theme,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.goto("/login");
    // Each class on a bare box and on a card: where it gives the bare box a colour of its own, the card
    // shows the same one. A box holds a ticked field, for what a choice says once it is chosen.
    const { said, lost } = await page.evaluate(
      ({ classes, theme }) => {
        document.documentElement.classList.toggle("dark", theme === "dark");
        const sides = ["Top", "Right", "Bottom", "Left"] as const;
        const colours = (tag: string, className: string) => {
          const box = document.createElement(tag);
          box.className = className;
          box.innerHTML = '<input type="checkbox" checked>';
          document.body.append(box);
          const read = getComputedStyle(box);
          const all = sides.map((side) => read[`border${side}Color`]);
          box.remove();
          return all;
        };
        const said: string[] = [];
        const lost: string[] = [];
        for (const tag of ["div", "label"]) {
          const plain = colours(tag, "border");
          for (const one of classes) {
            const own = colours(tag, `border ${one}`);
            const card = colours(tag, `bg-card border ${one}`);
            sides.forEach((side, at) => {
              if (own[at] === plain[at]) return;
              said.push(one);
              if (card[at] !== own[at])
                lost.push(`${tag} ${one}, ${side}: ${card[at]} for ${own[at]}`);
            });
          }
        }
        return { said: [...new Set(said)], lost };
      },
      { classes: borderColours(), theme },
    );
    expect(said, "the ones we know are read").toEqual(
      expect.arrayContaining([
        "border-l-danger",
        "border-l-attention",
        "border-foreground",
        "border-control-border",
        "has-[:checked]:border-strong",
      ]),
    );
    expect(lost).toEqual([]);

    // The others of a choice have a box one can see, and a line inside a sheet is no white edge.
    const [sheet, choice, inside] = await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = `<div class="border-border bg-card border"><p class="border-border border-t">a</p></div><label class="border-border bg-card border">b</label>`;
      document.body.append(box);
      return [".bg-card", "label", "p"].map(
        (one) => getComputedStyle(box.querySelector(one)!).borderTopColor,
      );
    });
    if (theme === "light") {
      expect(choice, "a choice's box").not.toBe(sheet);
      expect(inside, "a line inside a sheet").not.toBe(sheet);
    }
    await context.close();
  });
}

test("Soft: more contrast gives every button its line back, less motion lets a panel appear in place", async ({
  browser,
  isMobile,
}) => {
  test.skip(Boolean(isMobile), "it opens its own laptop window");
  for (const theme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      ...window_(1280),
      colorScheme: theme,
      contrast: "more",
      reducedMotion: "reduce",
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.goto("/login");
    const { lines, control, travel } = await page.evaluate((theme) => {
      document.documentElement.classList.toggle("dark", theme === "dark");
      const read = (part: Element) => getComputedStyle(part);
      const box = document.createElement("div");
      const button = `<button class="border-button-line border">Edit</button>`;
      box.innerHTML = `${button}<div class="bg-card">${button}</div><div class="bg-popover">${button}</div><i style="border:1px solid var(--control-border)"></i>
        <div class="soft-panel data-open:animate-in soft:data-[side=right]:data-open:slide-in-from-right-24" data-side="right" data-state="open"></div>`;
      document.body.append(box);
      return {
        lines: [...box.querySelectorAll("button")].map((one) => read(one).borderTopColor),
        control: read(box.querySelector("i")!).borderTopColor,
        travel: read(box.querySelector(".soft-panel")!).getPropertyValue("--tw-enter-translate-x"),
      };
    }, theme);
    expect(lines, theme).toEqual([control, control, control]);
    expect(travel.trim(), "the panel's way in").toBe("0");
    await context.close();
  }
});

/**
 * The menu's side (owner, 24 Dec 2026, "Yes, build 2, fine line"): the page itself a little quieter, from the
 * window's top to its foot, and one fine line to the page. Read from what is drawn, half-way down.
 */
for (const theme of ["light", "dark"] as const) {
  test(`Soft, ${theme}: the menu's side is a little quieter than the page, with a fine line between`, async ({
    browser,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "it opens its own laptop window");
    const context = await browser.newContext({
      ...window_(1280),
      storageState: storageStateFor("owner"),
    });
    const page = await context.newPage();
    await page.addInitScript((value) => window.localStorage.setItem("theme", value), theme);
    await page.goto("/me/guide");
    await hydrated(page);
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
    const side = (await page.locator('[data-slot="sidebar"]').boundingBox())!;
    expect([side.y, side.height], "from the window's top to its foot").toEqual([0, 800]);
    const at = async (x: number) => {
      const pixel = await page.screenshot({ clip: { x, y: 400, width: 1, height: 1 } });
      return page.evaluate(async (data) => {
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const canvas = new OffscreenCanvas(1, 1).getContext("2d")!;
        canvas.drawImage(bitmap, 0, 0);
        const [r = 0, g = 0, b = 0] = canvas.getImageData(0, 0, 1, 1).data;
        return r + g + b;
      }, pixel.toString("base64"));
    };
    const end = side.x + side.width;
    const [menu, line, open] = [await at(end - 4), await at(end - 1), await at(end + 4)];
    expect(open - menu, "quieter than the page").toBeGreaterThan(0);
    expect(open - menu, "and only a little").toBeLessThan(45);
    // The line is the page's opposite: lighter in dark, darker in light.
    const over = theme === "dark" ? line - open : menu - line;
    expect(over, "the line can be seen").toBeGreaterThan(30);
    await expect(page.locator('[data-slot="sidebar"]')).toHaveCSS("border-radius", "0px");
    await context.close();
  });
}

/**
 * A switch's chosen button turns round one centre with the bar behind it (owner, 25 Dec 2026: "it should follow
 * the shape of the background"): its corner is the bar's less the gap between them, in every look and width.
 */
test("in every switch the chosen button follows the shape of its bar", async ({ browser }) => {
  const context = await browser.newContext({ storageState: storageStateFor("owner") });
  const page = await context.newPage();
  const phone = page.viewportSize()!.width < 768;
  for (const [path, switches] of [
    ["/notifications", 1],
    ["/reports/client-work", 2],
    ["/reports/revenue", 1],
    ["/reports/exports", 1],
    ["/settings/custom-fields", 1],
    ...(phone ? ([["/settings/templates", 1]] as const) : ([["/calendar?view=month", 1]] as const)),
  ] as const) {
    await page.goto(path);
    await hydrated(page);
    // A loading screen draws the same switches, and measured as it goes they have no corner at all.
    await expectSettled(page);
    const chosen = page.locator('main [class*="bg-segment"]:visible');
    await expect(chosen, path).toHaveCount(switches);
    for (const button of await chosen.all()) {
      const { bar, gap, own } = await button.evaluate((node) => {
        // A corner is never rounder than half its box.
        const corner = (part: Element) => {
          const { height, width } = part.getBoundingClientRect();
          return Math.min(
            parseFloat(getComputedStyle(part).borderTopLeftRadius),
            height / 2,
            width / 2,
          );
        };
        const behind = node.parentElement!;
        return {
          bar: corner(behind),
          gap: node.getBoundingClientRect().top - behind.getBoundingClientRect().top,
          own: corner(node),
        };
      });
      expect(Math.abs(bar - gap - own), `${path}: ${bar} less ${gap}, not ${own}`).toBeLessThan(
        0.6,
      );
    }
  }
  await context.close();
});
