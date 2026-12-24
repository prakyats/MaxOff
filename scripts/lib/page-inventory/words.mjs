// Page inventory: words made comparable. Two builds are read with the same rows but minutes apart,
// and the saved inventory is compared on another day, so everything that is **data** becomes a
// placeholder: people, clients, titles, dates, times, amounts, counts. What is left is what the page
// itself says. Pure: no browser, no database (`tests/page-inventory.test.ts`).

/** @typedef {{ names: readonly (readonly [string, string])[] }} Dictionary */

const MONTH =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const WEEKDAY =
  "(?:Mon(?:day)?|Tue(?:s(?:day)?)?|Wed(?:nesday)?|Thu(?:rs(?:day)?)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)";
const CLOCK = "\\d{1,2}(?::\\d{2})?\\s?(?:am|pm|AM|PM)";
const DAY = `(?:${WEEKDAY},? )?\\d{1,2} ${MONTH}(?:,? \\d{4})?`;
const UNIT =
  "(?:minutes?|mins?|min|m|hours?|hrs?|hr|h|seconds?|secs?|sec|s|days?|d|weeks?|months?)";
/** First names of the seeds that are also plain words: replaced only where a name stands alone. */
const WORDS_TOO = new Set(["Test", "Local", "Gone", "Reset", "Leaver", "Aa"]);

/** In this order: a range before its ends, a date before its number. */
const RULES = /** @type {readonly (readonly [RegExp, string])[]} */ ([
  [/\bhttps?:\/\/[^\s)]+/g, "<address>"],
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, "<email>"],
  [/\+?\b\d{5}\s?\d{5}\b/g, "<phone>"],
  [/₹\s?-?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakh|crore|cr|k|L)\b)?/g, "₹#"],
  [/#[0-9a-fA-F]{6}\b/g, "<colour>"],
  [/\b\d{4}-\d{2}-\d{2}\b/g, "<date>"],
  [/\b\d{1,2}:\d{2}\s?[–-]\s?\d{1,2}:\d{2}\b(?!\s?(?:am|pm))/g, "<time>"],
  [
    new RegExp(`\\b\\d{1,2}(?::\\d{2})?(?:\\s?(?:am|pm))?\\s?(?:[–-]|to)\\s?${CLOCK}`, "g"),
    "<time>",
  ],
  [new RegExp(`\\b${CLOCK}`, "g"), "<time>"],
  [/\b(?:noon|midnight)\b/g, "<time>"],
  [
    new RegExp(`\\b(?:${WEEKDAY},? )?\\d{1,2}(?: ${MONTH}(?:,? \\d{4})?)?\\s?[–-]\\s?${DAY}`, "g"),
    "<date>",
  ],
  [new RegExp(`\\b${DAY}\\b`, "g"), "<date>"],
  [new RegExp(`\\b${MONTH} \\d{1,2}(?:, \\d{4})?\\b`, "g"), "<date>"],
  [new RegExp(`\\b${MONTH}(?: \\d{4})?\\s?[–-]\\s?${MONTH}(?: \\d{4})?\\b`, "g"), "<month>"],
  [new RegExp(`\\b${MONTH} \\d{4}\\b`, "g"), "<month>"],
  [new RegExp(`\\b${WEEKDAY}\\b(?: \\d{1,2}\\b)?`, "g"), "<date>"],
  [
    new RegExp(
      // "May" and "Mar" alone may be another word.
      `\\b(?:Jan(?:uary)?|Feb(?:ruary)?|March|Apr(?:il)?|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b`,
      "g",
    ),
    "<month>",
  ],
  [new RegExp(`\\b\\d+(?:\\.\\d+)?½?\\s?${UNIT}\\b(?:\\s\\d+\\s?${UNIT}\\b)*`, "g"), "<length>"],
  [/\b(?:just now|a moment ago)\b/g, "<length> ago"],
  [/\d+(?:,\d+)*(?:\.\d+)?½?|½/g, "#"],
]);

/** Plain spaces, one at a time. */
export function tidy(/** @type {string} */ text) {
  return text.replace(/[\s\u00a0\u2009\u202f\u200b]+/g, " ").trim();
}

const escape = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A reader of one database's words. `names` is [text, placeholder] ("Asha Rao", "{person}"),
 * longest first so "Monthly reels 2" never leaves its "2" behind.
 * @param {Iterable<readonly [string, string]>} names
 */
export function wordsReader(names) {
  const all = [...names].map(
    ([name, placeholder]) => /** @type {const} */ ([tidy(name), placeholder]),
  );
  /** @type {Map<string, string>} */
  const known = new Map();
  /** One name for every way a person is written: "Ravi Kumar" and "Ravi K" are "Ravi K", or "Ravi". */
  /** @type {Map<string, string>} */
  const oneName = new Map();
  const people = new Set(all.flatMap(([name, kind]) => (kind === "{person}" ? [name] : [])));
  const namesakes = (/** @type {string} */ first) =>
    [...people].filter((name) => name.split(" ")[0] === first).length;
  /** First names stand alone on calm rows ("Asha · 2 – 4 pm"): replaced only as a whole fact. */
  /** @type {Set<string>} */
  const firstNames = new Set();
  for (const [text, placeholder] of all) {
    if (text.length < 3) continue;
    known.set(text, placeholder);
    if (placeholder !== "{person}") continue;
    const [first, ...rest] = text.split(" ");
    if (!first || rest.length === 0) continue;
    firstNames.add(first);
    const plainWord = first.length <= 3 || WORDS_TOO.has(first);
    if (!plainWord && !known.has(first)) known.set(first, placeholder);
    const last = (rest.at(-1) ?? "").replace(/[^A-Za-z]/g, "").charAt(0);
    const one = namesakes(first) > 1 && last ? `${first} ${last}` : first;
    oneName.set(text, one);
    for (const part of rest) {
      const initial = part.replace(/[^A-Za-z]/g, "").charAt(0);
      if (!initial) continue;
      for (const form of [`${first} ${initial}`, `${first} ${initial}.`]) {
        firstNames.add(form);
        if (!plainWord && !known.has(form)) known.set(form, placeholder);
        if (initial === last) oneName.set(form, one);
      }
    }
  }
  const sorted = [...known.keys()].sort((a, b) => b.length - a.length);
  const pattern =
    sorted.length > 0
      ? new RegExp(`(?<![\\w{])(?:${sorted.map(escape).join("|")})(?![\\w}])`, "g")
      : null;
  const firstPattern =
    firstNames.size > 0
      ? new RegExp(
          `(?<=^|· |, |\\b(?:by|to|with|for|from|and|Hello,|morning,|afternoon,|evening,) )(?:${[
            ...firstNames,
          ]
            .sort((a, b) => b.length - a.length)
            .map(escape)
            .join("|")})(?=$| ·|[’'‘]s\\b|[,:]| (?:is|and|has|was|booked|asked|on)\\b)`,
          "g",
        )
      : null;

  const named = (/** @type {string} */ raw) => {
    let text = tidy(raw);
    if (pattern) text = text.replace(pattern, (found) => known.get(found) ?? found);
    if (firstPattern) text = text.replace(firstPattern, "{person}");
    return text;
  };
  /** One piece of text as the page says it, its data replaced. */
  const read = (/** @type {string} */ raw) => {
    let text = named(raw);
    for (const [rule, placeholder] of RULES) text = text.replace(rule, placeholder);
    return plain(text);
  };
  /** The counts and amounts in it, as they stand: two builds on the same rows must say the same. */
  const numbers = (/** @type {string} */ raw) => {
    let text = named(raw);
    /** @type {string[]} */
    const found = [];
    for (const [rule, placeholder] of RULES) {
      text = text.replace(rule, (match) => {
        if (placeholder === "#" || placeholder === "₹#") found.push(match.replace(/\s/g, ""));
        return placeholder;
      });
    }
    return found;
  };
  /**
   * The records a text names, as [what it is, its name], in the order of the page, people named by
   * their first name last.
   */
  const about = (/** @type {string} */ raw) => {
    /** @type {[string, string][]} */
    const found = [];
    const keep = (/** @type {string} */ name, /** @type {string} */ kind) => {
      found.push([kind, oneName.get(name) ?? name]);
      return kind;
    };
    let text = tidy(raw);
    if (pattern) text = text.replace(pattern, (name) => keep(name, known.get(name) ?? ""));
    if (firstPattern) text.replace(firstPattern, (name) => keep(name, "{person}"));
    return found;
  };
  return { read, numbers, about };
}

/**
 * One word for one and for many, so "1 open task" and "3 open tasks" are the same words, and a
 * list of names is one: "{person}, {person} and # more" says who, however many there are.
 */
function plain(/** @type {string} */ text) {
  return text
    .replace(/(?:#|<length>|\{person\})(?: [^·#<{]*)?/g, (part) =>
      part
        .replace(
          /\b(are|were|have)\b/g,
          (verb) => ({ are: "is", were: "was", have: "has" })[verb] ?? verb,
        )
        .replace(/\b([A-Za-z]{2,}[^s\s])s\b/g, (word, stem) =>
          /(?:i|u|a|les)s$/.test(word) ? word : stem,
        ),
    )
    .replace(/(\{\w+\})(?:(?:, | and | & | \+ )\1)+/g, "$1")
    .replace(/(<date>)(?:(?:, | and )<date>)+/g, "$1")
    .replace(/#(?:[/,.–-]#)+/g, (run) => (run.includes("/") ? "#/#" : "#"))
    .replace(/\s+/g, " ")
    .trim();
}

/** A line's facts: "2 open tasks · 1 overdue" says two things. */
export function factsOf(/** @type {string} */ text) {
  return text
    .split(/\s+[·•|]\s+|\s+[—›→,]\s+/)
    .map((part) => part.trim().replace(/^[,;:–-]\s*|\s*[,;–-]$/g, ""))
    .filter((part) => part.length > 0);
}

/** Only data or marks, no word of the page's own: "#", "{person}", "<date>". */
export function isOnlyData(/** @type {string} */ text) {
  return !/[A-Za-z]/.test(text.replace(/\{\w+\}|<\w+>|₹#/g, ""));
}

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Where a link goes, its data replaced: "/clients/:id/projects/:id?cycle=:id". Another site keeps
 * its host only. Query keys are sorted; a value that is data becomes a placeholder.
 */
export function addressOf(/** @type {string} */ href, /** @type {string} */ base) {
  let url;
  try {
    url = new URL(href, base);
  } catch {
    return href;
  }
  if (url.protocol === "mailto:" || url.protocol === "tel:")
    return `${url.protocol}<${url.protocol.slice(0, -1)}>`;
  if (url.origin !== new URL(base).origin) return `${url.protocol}//${url.host}/…`;
  const path = url.pathname
    .replace(ID, ":id")
    .replace(/\/\d{4}-\d{2}-\d{2}(?=\/|$)/g, "/:date")
    .replace(/\/\d{4}-\d{2}(?=\/|$)/g, "/:month");
  const query = [...url.searchParams.entries()]
    .map(([key, value]) => `${key}=${valueOf(value)}`)
    .sort()
    .join("&");
  return `${path}${query ? `?${query}` : ""}${url.hash.replace(ID, ":id")}`;
}

function valueOf(/** @type {string} */ value) {
  if (value.startsWith("/")) return addressOf(value, "http://local");
  return value
    .replace(ID, ":id")
    .replace(/\d{4}-\d{2}-\d{2}/g, ":date")
    .replace(/\d{4}-\d{2}/g, ":month")
    .replace(/\d+/g, "#");
}

/** What a list has that the other does not, name by name, each as often as it is missing. */
export function beyond(
  /** @type {readonly string[]} */ names,
  /** @type {readonly string[]} */ other,
) {
  const left = [...other];
  return names.filter((name) => {
    const at = left.indexOf(name);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}
