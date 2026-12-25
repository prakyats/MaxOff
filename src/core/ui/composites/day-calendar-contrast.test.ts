import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { contrastRgb, hexToRgb, readTokens } from "@/core/ui/theme/tint-contrast";

/**
 * v7.2 (owner 23 Dec 2026: the coming days were too faint to read): a day still ahead is drawn at 60 %
 * strength in a person's month and in End of day's month, and its number reads at AA (4.5:1) in both
 * themes.
 */
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const css = read("../../../app/(main)/globals.css");
const CALENDARS = {
  "a person's month": [read("./day-calendar.tsx"), /ahead: "bg-transparent opacity-(\d+)"/],
  "End of day": [
    read("../../../app/(main)/(app)/reports/end-of-day/eod-calendar.tsx"),
    /EOD_CELL_CLASS, "border-border opacity-(\d+)"/,
  ],
} as const;

describe("the days ahead on a month's calendar", () => {
  for (const [name, [source, pattern]] of Object.entries(CALENDARS)) {
    for (const [theme, selector] of [
      ["light", ":root"],
      ["dark", ".dark"],
    ] as const) {
      it(`${name}, ${theme}: the number reads at AA`, () => {
        const strength = Number(source.match(pattern)?.[1]) / 100;
        expect(strength).toBe(0.6);
        const tokens = readTokens(css, selector);
        const ink = hexToRgb(tokens.foreground as string);
        // On the card, and on the page behind it: whichever is worse.
        for (const behind of ["card", "background"] as const) {
          const paper = hexToRgb(tokens[behind] as string);
          const faded = ink.map(
            (value, index) => value * strength + (paper[index] as number) * (1 - strength),
          ) as typeof ink;
          const ratio = contrastRgb(faded, paper);
          expect(ratio, `${theme} on ${behind} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});
