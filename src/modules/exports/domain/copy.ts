import type { ExportMode } from "./everything";

/** The Full / Since toggle's two choices. */
export const EVERYTHING_MODES: readonly { value: ExportMode; label: string }[] = [
  { value: "full", label: "Full" },
  { value: "since_last", label: "Since my last export" },
];

/** The card's words, once (ux-copy: each says what happens). */
export const EVERYTHING_COPY = {
  title: "Everything, for your AI assistant",
  // The design's words (docs/design/exports-sample.html, the master card).
  body: "One file with all of MaxOff as it stands right now. Give it to an AI to plan tomorrow.",
  includes:
    "Includes: today so far · what waits for you · open, overdue and tomorrow's tasks · client " +
    "work, stuck and undated · the team's month · expenses to pay · revenue · tomorrow's events",
  build: "Export everything (.md) · as of now",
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
