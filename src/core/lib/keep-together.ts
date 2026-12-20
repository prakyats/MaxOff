/**
 * Keeps a short line's pieces whole when it wraps (owner's v6.5 walk, 20 Dec 2026): a time range
 * ("10 – 11 am", "11 am – 1 pm") and a date ("Sun 20", "Tue 22 Dec") never split inside, and a line
 * never starts with the "·" separator (it stays with the words before it). The words are the same;
 * only the spaces that must not break become non-breaking. For display only: a domain's words and
 * their tests keep ordinary spaces. Pure.
 */
const NBSP = "\u00a0";

const CLOCK = String.raw`\d{1,2}(?::\d{2})?`;
const MERIDIEM = String.raw`(?:am|pm)`;
/** "10 – 11 am", "11 am – 1 pm", "10:30 – 11:45 am". */
const TIME_RANGE = new RegExp(
  String.raw`\b${CLOCK}(?: ${MERIDIEM})? – ${CLOCK} ${MERIDIEM}\b`,
  "g",
);
/** A lone time "2 pm", "2:30 pm" (after ranges, which already hold theirs). */
const TIME = new RegExp(String.raw`\b${CLOCK} ${MERIDIEM}\b`, "g");
const DAY = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
/** "Sun 20", "Tue 22 Dec", "Fri 30 Oct". */
const DATE = new RegExp(String.raw`\b${DAY} \d{1,2}(?: ${MONTH})?\b`, "g");

const glue = (match: string) => match.replace(/ /g, NBSP);

export function keepTogether(text: string): string {
  return text
    .replace(TIME_RANGE, glue)
    .replace(TIME, glue)
    .replace(DATE, glue)
    .replace(/ · /g, `${NBSP}· `);
}
