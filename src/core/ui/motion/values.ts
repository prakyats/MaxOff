/**
 * How long a thing moves, by its size, and the one curve (docs/DESIGN.md §7). The same numbers as the
 * `--motion-*` tokens in `globals.css` (`values.test.ts` keeps the two equal): what leaves is faster
 * than what comes in.
 */
export const MOTION = { fast: 120, out: 160, base: 200, slow: 280 } as const;
export const MOTION_EASE = "cubic-bezier(0.22, 0.8, 0.24, 1)";
