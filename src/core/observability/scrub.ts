import type { Breadcrumb, BreadcrumbHint, ErrorEvent } from "@sentry/nextjs";

import { elementPath, isElementPath } from "./element-path";

/**
 * ARCHITECTURE §18: error reports never carry money or personal data, and nobody's name (v7.5).
 * Everything below runs before an event leaves the app, on every runtime (server, edge, browser).
 *
 * - Request bodies, form data, cookies, headers and query strings are dropped; URLs are
 *   reduced to their path, and a file's own name is cut from its storage address.
 * - The user is reduced to `{ id }` (a member id), never a name, email or IP.
 * - Any field whose key looks financial, or holds what a person typed or is called, is replaced,
 *   however deep it sits. Rupee amounts, email addresses, phone numbers and quoted values are
 *   replaced inside every string.
 * - What was tapped is said by tag and `data-slot` only, never by its label, and what the app or a
 *   library logged is not repeated at all.
 * - Google Drive access is replaced too (v5.5): the tokens themselves, sealed ones, upload addresses,
 *   Drive links and file ids (a link-shared file opens for anyone who has its id).
 *   Scrubbing too much is fine; too little is not.
 *
 * `scrub-names.test.ts` holds it with the installed SDK: known names go in by every way a report
 * collects something, and none may come out.
 */
export const FINANCIAL_KEY = /amount|value|billing|revenue|price|rate|fee|inr|money/i;

/** Keys that hold what a person typed or is called: `full_name`, `clientName`, `title`, `details`… */
export const PERSONAL_KEY =
  /(?:name|title|client|label|detail|details|hint|notes?|reason|body|text|comment|description|location|place|address|phone|e-?mail|subject|query|search|fragment)$/i;

export const SCRUBBED = "[scrubbed]";

const STRING_PATTERNS: readonly (readonly [RegExp, string])[] = [
  // Google Drive (v5.5). The addresses first, so an id inside one goes with it.
  [/https?:\/\/(?:drive|docs|drive\.usercontent)\.google\.com\/[^\s"'<>]*/gi, SCRUBBED], // Drive links
  [/https?:\/\/www\.googleapis\.com\/upload\/[^\s"'<>]*/gi, SCRUBBED], // an upload address is a credential
  [/\bya29\.[\w.-]+/g, SCRUBBED], // access tokens
  [/\b1\/\/[\w-]+/g, SCRUBBED], // refresh tokens
  [/\bGOCSPX-[\w-]+/g, SCRUBBED], // client secrets
  [/\bv1\.[\w-]{10,}\.[\w-]{10,}/g, SCRUBBED], // sealed by `core/drive/token-crypto`
  // A Drive id: 25 or more letters, digits, "-" and "_" in one run, mixing capitals, small letters
  // and digits. MaxOff's own ids and names never mix all three, so they stay readable.
  [/(?<![\w-])(?=[\w-]*[A-Z])(?=[\w-]*[a-z])(?=[\w-]*\d)[\w-]{25,}(?![\w-])/g, SCRUBBED],
  // Money: ₹12,000 (or a bare rupee sign), Rs. 500, INR 12,000, 500/-, 2.5 lakh, and any number with
  // its thousands grouped (12,000 or 1,20,000), which is how an amount is written with no sign.
  [/₹\s?[\d,.]*/g, SCRUBBED],
  [/\b(?:Rs\.?|INR)\s?[\d,.]+/g, SCRUBBED],
  [/\b\d[\d,.]*\s?\/-/g, SCRUBBED],
  [/\b\d[\d,.]*\s?(?:lakhs?|lacs?|crores?)\b/gi, SCRUBBED],
  [/\b\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\b/g, SCRUBBED],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, SCRUBBED], // email addresses
  [/\+\d[\d\s().-]{7,18}\d/g, SCRUBBED], // a phone number with its country code, any country
  // An Indian mobile number, with up to two spaces, dashes, dots or slashes between its digits, never
  // part of an id.
  [
    /(^|[^\dA-Za-z])(?:91[\s./-]{0,2}|0)?[6-9]\d(?:[\s./-]{0,2}\d){8}(?![\dA-Za-z])/g,
    `$1${SCRUBBED}`,
  ],
  // A number with its first part in brackets, and a landline with its city's code.
  [/\(\d{2,5}\)[\s-]?\d{3,5}[\s-]?\d{2,5}(?![\dA-Za-z])/g, SCRUBBED],
  [/(^|[^\dA-Za-z-])0\d{2,4}[\s-]?\d{3,4}[\s-]?\d{3,4}(?![\dA-Za-z-])/g, `$1${SCRUBBED}`],
  // A row's values in a database message: "Key (name)=(…) already exists", "Failing row contains (…)".
  // They may run over a line.
  [/(\)=\(|\bcontains \()(?:[^\n]*\)|[^)]*(?:\)|$))/g, `$1${SCRUBBED})`],
  // A file's own name (any characters): what follows its id in the storage key, `<org>/<yyyy>/<mm>/<id>/<name>`.
  [/([\da-f-]{36}\/\d{4}\/\d{2}\/[\da-f-]{36}\/)[^<\n]*/gi, `$1${SCRUBBED}`],
];
const MAX_DEPTH = 12;
/** What broke is said at the start of a text: a longer one is cut here. */
const MAX_LENGTH = 10_000;

/** Text in quotes. A `'` inside a word (`Asha's`) neither opens nor closes one. */
const QUOTED = /(^|\W)("[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|`[^`\n]*`|'(?:[^'\n]|'(?=\w))*'(?!\w))/g;
/** The words that say the quoted word beside them is code: a database object, or what a browser names in an error. */
const CODE_BEFORE =
  /\b(?:constraint|relation|column|column reference|record|has no field|function|table|schema|policy|role|index|trigger|module|reading|setting|property|execute|construct|relationship between) $|\b(?:execute|property) '[\w$.]+' (?:on|of) $|\brelationship between '[\w$.]+' and $|\b(?:column|property) (?:on|of) $/i;
const CODE_AFTER = /^ (?:column|table|function|relation|property)\b/;
const CODE_WORD = /^.[\w$.@/:-]{1,120}.$/;
/** One sign in quotes (`Unexpected token '<'`) is nobody's name. */
const ONE_SIGN = /^.[^\w\s].$/;
/** Quotes that open on one line and close on another, or never: everything after the opening one. */
const OPEN_QUOTE = /"[^"]*(?:"|$)|“[^”]*(?:”|$)|‘[^’]*(?:’|$)/g;
/** Safari quotes the piece of source that failed: `undefined is not an object (evaluating 'e.list.map')`. */
const SOURCE_BEFORE = /\(evaluating $/;

function isCode(quoted: string, before: string, after: string): boolean {
  if (SOURCE_BEFORE.test(before) || ONE_SIGN.test(quoted)) return true;
  return CODE_WORD.test(quoted) && (CODE_BEFORE.test(before) || CODE_AFTER.test(after));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Replaces money, emails, phone numbers, Drive access, file names and quoted values inside a string; the rest of
 * the message stays. A quoted value is somebody's words unless the word before it says it is code
 * (`constraint "clients_name_key"`, `reading 'map'`).
 */
export function scrubString(value: string): string {
  const plain = STRING_PATTERNS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    value.length > MAX_LENGTH ? `${value.slice(0, MAX_LENGTH)}…` : value,
  );
  // The pairs that close on their own line are set aside by number, so what is left is a quote that
  // does not.
  const pairs: string[] = [];
  const rest = plain.replace(QUOTED, (match, before: string, quoted: string, at: number) => {
    const code = isCode(quoted, plain.slice(0, at) + before, plain.slice(at + match.length));
    pairs.push(code ? quoted : `${quoted.charAt(0)}${SCRUBBED}${quoted.charAt(quoted.length - 1)}`);
    return `${before}\uE000${pairs.length - 1}\uE001`;
  });
  return rest
    .replace(OPEN_QUOTE, `"${SCRUBBED}"`)
    .replace(/\uE000(\d+)\uE001/g, (_, at: string) => pairs[Number(at)] ?? SCRUBBED);
}

/**
 * Origin + path only: query strings and fragments can carry filter values or search text. A Drive id
 * in the path (`/drive/v3/files/<id>`) goes too.
 */
export function scrubUrl(value: string): string {
  try {
    const url = new URL(value, "http://relative.invalid");
    // A Google Drive link opens the file for anyone who has it, so all of it goes.
    if (/^(?:drive|docs|drive\.usercontent)\.google\.com$/i.test(url.hostname)) return SCRUBBED;
    // MaxOff's own paths never need escaping: an escaped part is somebody's words.
    const path = scrubString(url.pathname)
      .split("/")
      .map((part) => (part.includes("%") ? SCRUBBED : part))
      .join("/");
    return url.origin === "http://relative.invalid" ? path : `${url.origin}${path}`;
  } catch {
    return SCRUBBED;
  }
}

/**
 * Keys whose string value is a URL or a path with a possible query string, wherever they sit.
 * `request_path` is what `@sentry/nextjs` puts in `contexts.nextjs` for `onRequestError`; the
 * staging diagnostic showed it carrying the full query string (ARCHITECTURE §18.2).
 */
const URL_KEYS = new Set(["url", "from", "to", "href", "request_path"]);

/**
 * Recursively replaces financial and personal keys, reduces URL keys to origin + path and scrubs
 * strings. Leaves everything else untouched. `names: "sdk"` is for what the SDK itself describes
 * (the browser's name, the system's), where a `name` is nobody's.
 */
export function scrubValue(value: unknown, depth = 0, names: "ours" | "sdk" = "ours"): unknown {
  if (typeof value === "string") return scrubString(value);
  if (depth >= MAX_DEPTH) return SCRUBBED;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1, names));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (FINANCIAL_KEY.test(key)) out[key] = SCRUBBED;
      else if (URL_KEYS.has(key) && typeof inner === "string") out[key] = scrubUrl(inner);
      else if (names === "ours" && PERSONAL_KEY.test(key) && inner !== null && inner !== undefined)
        out[key] = SCRUBBED;
      else out[key] = scrubValue(inner, depth + 1, names);
    }
    return out;
  }
  return value;
}

function scrubData(data: Record<string, unknown>): Record<string, unknown> {
  return scrubValue(data) as Record<string, unknown>;
}

/** The categories a request is recorded under: the browser's two, and the server SDK's own. */
const NETWORK = new Set(["fetch", "xhr", "http"]);

/**
 * `beforeBreadcrumb`: what a report says about the moments before it.
 * - a request keeps its method, status and path only (`http` is the server SDK's name for one, with
 *   its query string in a field of its own);
 * - a tap or a key keeps the element's tag and `data-slot`s, read from the element itself: the SDK
 *   writes its label, title and alternative text into the line whatever it is told;
 * - what was logged is left out: it is in the browser's console or Workers Logs already;
 * - a move keeps its paths; everything else is scrubbed like event data.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb, hint?: BreadcrumbHint): Breadcrumb | null {
  const category = breadcrumb.category ?? "";
  if (category === "console") return null;
  const out: Breadcrumb = { ...breadcrumb };
  if (category.startsWith("ui.")) {
    delete out.data;
    const tapped = (hint?.event as { target?: unknown } | undefined)?.target;
    if (tapped) out.message = elementPath(tapped);
    else if (!isElementPath(out.message ?? "")) out.message = SCRUBBED;
    return out;
  }
  if (typeof out.message === "string") out.message = scrubString(out.message);
  if (!out.data) return out;
  if (NETWORK.has(category) || out.type === "http") {
    const { status_code, url } = out.data;
    out.data = scrubData({ method: out.data.method ?? out.data["http.method"], status_code, url });
    return out;
  }
  out.data = scrubData(out.data);
  return out;
}

/** What the SDK describes about where it runs. Anything else in `contexts` is the app's own. */
const SDK_CONTEXTS = new Set([
  "app",
  "browser",
  "cloud_resource",
  "culture",
  "device",
  "gpu",
  "nextjs",
  "os",
  "react",
  "runtime",
]);
/** A trace only links reports together: its ids, never the address or the search it started from. */
const TRACE_FIELDS = ["trace_id", "span_id", "parent_span_id", "op", "status", "origin"];

function scrubContexts(contexts: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(contexts)) {
    if (key === "trace" && isRecord(inner)) {
      out[key] = Object.fromEntries(
        TRACE_FIELDS.flatMap((f) => (f in inner ? [[f, inner[f]]] : [])),
      );
    } else out[key] = scrubValue(inner, 1, SDK_CONTEXTS.has(key) ? "sdk" : "ours");
  }
  return out;
}

/** `beforeSend`: the whole event, applied last so nothing added by integrations slips through. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const out: ErrorEvent = { ...event };

  if (out.request) {
    const { url, method } = out.request;
    out.request = {
      ...(url !== undefined ? { url: scrubUrl(url) } : {}),
      ...(method !== undefined ? { method } : {}),
    };
  }

  if (out.user) out.user = out.user.id !== undefined ? { id: out.user.id } : {};

  if (out.message !== undefined) out.message = scrubString(out.message);
  if (out.logentry) {
    const { message } = out.logentry;
    out.logentry = message !== undefined ? { message: scrubString(message) } : {};
  }
  if (out.transaction !== undefined)
    out.transaction = scrubString(out.transaction.split(/[?#]/, 1)[0] ?? "");
  if (out.extra) out.extra = scrubValue(out.extra) as NonNullable<ErrorEvent["extra"]>;
  if (out.contexts)
    out.contexts = scrubContexts(out.contexts) as NonNullable<ErrorEvent["contexts"]>;
  if (out.tags) out.tags = scrubValue(out.tags) as NonNullable<ErrorEvent["tags"]>;
  if (out.breadcrumbs)
    out.breadcrumbs = out.breadcrumbs.flatMap((crumb) => scrubBreadcrumb(crumb) ?? []);
  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((item) =>
        typeof item.value === "string" ? { ...item, value: scrubString(item.value) } : item,
      ),
    };
  }
  return out;
}
