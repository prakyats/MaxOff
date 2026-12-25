import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SOFT_QUERY } from "../viewport/use-soft-look";
import { contrastRgb, hexToRgb, over, type Rgb } from "./tint-contrast";

/**
 * Soft, the laptop's look (`soft.css`; owner, 22 Dec 2026): who gets it, that it sets only values
 * the parts read, and that every word reads at AA on its see-through sheets, wherever a light falls.
 */
const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
const soft = read("../../../app/(main)/soft.css").trim();
const globals = read("../../../app/(main)/globals.css");

/** A laptop: the layout with the side menu, and a mouse or a trackpad as the main pointer. */
const LAPTOP = "@media (width > 48rem) and (hover: hover) and (pointer: fine) {";

/** The text inside the braces that open at `selector {`. */
function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`${selector} not found`);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let at = open; at < css.length; at += 1) {
    if (css[at] === "{") depth += 1;
    if (css[at] === "}") depth -= 1;
    if (depth === 0) return css.slice(open + 1, at);
  }
  throw new Error(`${selector} never closes`);
}

function values(css: string): Record<string, string> {
  return Object.fromEntries(
    [...css.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]?.trim()]),
  );
}

const root = values(block(globals, ":root"));
const light = { ...root, ...values(block(soft, 'html[data-look="soft"]')) };
const THEMES = {
  light,
  dark: {
    ...light,
    ...values(block(globals, "\n.dark")),
    ...values(block(soft, 'html[data-look="soft"]')),
    ...values(block(soft, 'html[data-look="soft"].dark')),
  },
};
type Values = Record<string, string>;

function colour(theme: Values, name: string): { rgb: Rgb; alpha: number } {
  const value = theme[name] ?? "";
  const other = /^var\(--([a-z0-9-]+)\)$/.exec(value)?.[1];
  if (other) return colour(theme, other);
  if (value.startsWith("#")) return { rgb: hexToRgb(value), alpha: 1 };
  if (value === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  const parts = /^rgb\(\s*(\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\s*\)$/.exec(value);
  if (!parts) throw new Error(`--${name}: ${value} is not a plain colour`);
  return {
    rgb: [Number(parts[1]), Number(parts[2]), Number(parts[3])],
    alpha: Number(parts[4] ?? 1),
  };
}
const paint = (theme: Values, names: readonly string[], page: Rgb) =>
  names.reduce<Rgb>((under, name) => {
    const { rgb, alpha } = colour(theme, name);
    return over(rgb, alpha, under);
  }, page);

/**
 * The page, and the page under each of its lights where it is strongest under a word: the middle of the blue
 * one is the window's corner, behind the bell.
 */
const LIGHTS = { "glow-warm": 1, "glow-blue": 0.9 };
function pages(theme: Values): Rgb[] {
  const plain = colour(theme, "background").rgb;
  const lit = Object.entries(LIGHTS).map(([light, reach]) => {
    const { rgb, alpha } = colour(theme, light);
    return over(rgb, alpha * reach, plain);
  });
  return [plain, ...lit];
}

const WORDS = ["foreground", "muted-foreground"];
const ON: readonly (readonly [fills: string[], words: string[]])[] = [
  [[], WORDS],
  [["card"], WORDS],
  [["card", "muted"], WORDS],
  [["card", "neutral-soft"], WORDS],
  [["card", "button-fill"], WORDS],
  [["card", "row-unread"], WORDS],
  [["card", "today"], WORDS],
  [["cell"], WORDS],
  [["muted"], WORDS],
  [["popover"], WORDS],
  [["popover", "muted"], WORDS],
  [["sidebar"], WORDS],
  [[], ["destructive"]],
  [["card"], ["destructive"]],
  [["popover"], ["destructive"]],
  [["button-fill"], ["foreground"]],
  [["muted", "segment"], ["foreground"]],
  [["sidebar", "sidebar-accent"], ["foreground"]],
  ...["danger", "attention", "success", "info", "neutral"].flatMap((tone) =>
    ["card", "popover"].map(
      (sheet) =>
        [
          [sheet, `${tone}-soft`],
          [tone, "foreground"],
        ] as [string[], string[]],
    ),
  ),
];

describe("Soft reaches a laptop only", () => {
  it("everything in soft.css sits inside the one laptop rule", () => {
    expect(soft.startsWith(LAPTOP)).toBe(true);
    expect(`${LAPTOP}${block(soft, LAPTOP.slice(0, -2))}}`).toBe(soft);
  });

  it("the parts' own soft: classes follow the same rule", () => {
    expect(block(globals, "@custom-variant soft").trim().startsWith(LAPTOP)).toBe(true);
  });

  it("and so does useSoftLook, for what is built another way", () => {
    expect(`@media ${SOFT_QUERY} {`).toBe(LAPTOP);
  });

  it("gives a card its edge as a value: a border-color here would win over every state's own line", () => {
    const rules = [...soft.matchAll(/([^{};]+)\{([^{}]*)\}/g)];
    const wins = rules.filter(
      ([, on, sets]) => /\.border\b|\.bg-/.test(on!) && /border-color/.test(sets!),
    );
    expect(wins.map(([, on]) => on?.trim())).toEqual([]);
  });

  it("sets only values the parts read", () => {
    const known = new Set(Object.keys(values(globals)));
    const unknown = Object.keys(values(soft)).filter((name) => !known.has(name));
    expect(unknown).toEqual([]);
  });
});

describe("words on Soft's sheets read at AA, wherever a light falls", () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    it(name, () => {
      const low = pages(theme).flatMap((page, at) =>
        ON.flatMap(([fills, words]) =>
          words
            .map((word) => ({
              where: `${word} on ${fills.join(" + ") || "the page"}, light ${at}`,
              ratio: contrastRgb(colour(theme, word).rgb, paint(theme, fills, page)),
            }))
            .filter(({ where, ratio }) => ratio < (where.startsWith("foreground") ? 7 : 4.5)),
        ),
      );
      expect(low).toEqual([]);
    });

    it(`${name}: a label on the page itself ("Primary contact" beside a name)`, () => {
      const plain = colour(theme, "background").rgb;
      const low = ["danger", "attention", "success", "info", "neutral"]
        .map((tone) => ({
          tone,
          ratio: contrastRgb(colour(theme, tone).rgb, paint(theme, [`${tone}-soft`], plain)),
        }))
        .filter(({ ratio }) => ratio < 4.5);
      expect(low).toEqual([]);
    });

    it(`${name}: a red line chosen in a menu, on its own tint`, () => {
      const red = colour(theme, "destructive").rgb;
      const tint = name === "dark" ? 0.2 : 0.1;
      const line = over(red, tint, colour(theme, "popover").rgb);
      expect(contrastRgb(red, line)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("a card stands out from the page without its shadow, wherever a light falls", () => {
  it("dark: 1.2 to 1 by its glass alone", () => {
    const low = pages(THEMES.dark)
      .map((page) => contrastRgb(paint(THEMES.dark, ["card"], page), page))
      .filter((ratio) => ratio < 1.2);
    expect(low).toEqual([]);
  });
});

describe("the line of a box to tick, and of a field, is 3 to 1, on the page and on every sheet, wherever a light falls", () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    it(name, () => {
      const low = pages(theme).flatMap((page, at) =>
        ["control-border", "input"].flatMap((line) =>
          [[], ["card"], ["popover"], ["popover", "muted"]]
            .map((fills) => ({
              where: `${line} on ${fills.join(" + ") || "the page"}, light ${at}`,
              ratio: contrastRgb(colour(theme, line).rgb, paint(theme, fills, page)),
            }))
            .filter(({ ratio }) => ratio < 3),
        ),
      );
      expect(low).toEqual([]);
    });
  }
});

/** A new switch can't take the general corner by habit: its button then sits unevenly in its bar. */
describe("the switches", () => {
  it("draw their buttons with the bar's own corner", () => {
    const src = fileURLToPath(new URL("../../../", import.meta.url));
    const chosen = globSync("**/*.{ts,tsx}", { cwd: src })
      .filter((file) => !file.includes(".test."))
      .map((file) => ({ file, text: readFileSync(`${src}/${file}`, "utf8") }))
      .filter(({ text }) => text.includes("bg-segment text-foreground"));
    expect(chosen.length).toBeGreaterThan(10);
    // Revenue's cell is in its layout file, which the page and its outline share.
    const without = chosen.filter(({ text }) => !/rounded-segment|REVENUE_FILTER_CELL/.test(text));
    expect(without.map(({ file }) => file)).toEqual([]);
    expect(read("../../../modules/revenue/components/revenue-layout.ts")).toContain(
      "rounded-segment",
    );
  });
});
