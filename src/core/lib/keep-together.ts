/**
 * Keeps a short line's pieces whole when it wraps (owner's v6.5 walk, 20 Dec 2026): a time range
 * ("10 – 11 am", "11 am – 1 pm"), a time ("2 pm") and a date ("Sun 20", "Tue 22 Dec") never split
 * inside, and a line never starts with the "·" separator (it stays with the words before it).
 * `keepTogetherParts` splits the line into the whole pieces and the rest; `core/ui` `KeepTogether`
 * draws each whole piece in a span that does not wrap (a non-breaking space is not enough: a browser
 * may still break after the en dash). The words are the same. For display only. Pure.
 */
const NBSP = "\u00a0";

const CLOCK = String.raw`\d{1,2}(?::\d{2})?`;
const MERIDIEM = String.raw`(?:am|pm)`;
const TIME_RANGE = String.raw`${CLOCK}(?: ${MERIDIEM})? – ${CLOCK} ${MERIDIEM}`;
const TIME = String.raw`${CLOCK} ${MERIDIEM}`;
const DAY = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
const DATE = String.raw`${DAY} \d{1,2}(?: ${MONTH})?`;
/** The first alternative that matches wins: a range before a lone time. */
const WHOLE = new RegExp(String.raw`\b(?:${TIME_RANGE}|${TIME}|${DATE})\b`, "g");

export type KeepTogetherPart = { text: string; whole: boolean };

export function keepTogetherParts(text: string): KeepTogetherPart[] {
  const parts: KeepTogetherPart[] = [];
  const loose = (piece: string) => {
    // The separator stays with the words before it.
    if (piece) parts.push({ text: piece.replace(/ · /g, `${NBSP}· `), whole: false });
  };
  let at = 0;
  for (const match of text.matchAll(WHOLE)) {
    const start = match.index ?? 0;
    loose(text.slice(at, start));
    parts.push({ text: match[0], whole: true });
    at = start + match[0].length;
  }
  loose(text.slice(at));
  return parts;
}
