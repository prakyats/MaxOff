import type { ExportMode } from "./everything";

/** The Full / Since toggle's two choices. */
export const EVERYTHING_MODES: readonly { value: ExportMode; label: string }[] = [
  { value: "full", label: "Full" },
  { value: "since_last", label: "Since my last export" },
];

/** The card's words, once (ux-copy: each says what happens). */
export const EVERYTHING_COPY = {
  title: "Everything, for your AI assistant",
  // v3.15 O2 (owner, 10 Dec 2026): the subtitle in one line of plain words.
  body: "One file with everything in MaxOff, for your AI assistant.",
  includes:
    "Includes: today so far · what waits for you · open, overdue and tomorrow's tasks · client " +
    "work, stuck and undated · the team's month · expenses to pay · revenue · tomorrow's events",
  // v3.15 O2: the button's own words, nothing after them.
  build: "Export everything (.md)",
  building: "Building…",
  copy: "Copy for AI",
  share: "Share to…",
  download: "Download .md",
  again: "Build again",
} as const;

/** The Includes line, per mode: both are drawn in one cell, so the card's height never depends on the mode. */
export const INCLUDES_BY_MODE: Record<ExportMode, string> = {
  full: `${EVERYTHING_COPY.includes} · what changed in the last 7 days`,
  since_last: `${EVERYTHING_COPY.includes} · what changed since your last export`,
};
