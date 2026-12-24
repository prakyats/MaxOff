// Page inventory: opens every page one role can open, at one width, and lists what is there. It
// presses only what says itself that it opens something, or what the build's own source proves only
// changes the screen (`openers.mjs`); a submit or a solid commit button never. As a second lock every
// request that is not a plain read is stopped in the browser before it leaves.
import { stopWrites } from "./lock.mjs";
import { comeToRest, pageMark, readPage, standing } from "./reader.mjs";
import { addressOf, beyond, factsOf, isOnlyData } from "./words.mjs";
import { watchWork } from "./work.mjs";

/** @typedef {import("./reader.mjs").Thing} Thing */
/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Browser} Browser */
/**
 * @typedef {{
 *   read(text: string): string, numbers(text: string): string[],
 *   about(text: string): [string, string][],
 * }} Words
 * @typedef {{
 *   kind: string, name: string, to?: string, part: string, slot: string, of?: string,
 *   row?: true, heard?: true, numbers?: string[],
 * }} Item one thing in one spot: the same words in two parts of a page are two items. `of`: what its
 *   row opens, so "3 overdue" of a client is not taken for a task's; `row`: it stands in a row;
 *   `heard`: only a screen reader says it, the eye sees a picture or nothing;
 *   `numbers`: the counts and amounts it said, as they stood
 * @typedef {{
 *   part: string, to: string, slot: string, says: string[], hears?: string[], about?: string,
 * }} Row `says`: what the eye reads in it; `hears`: what only a screen reader says of its pictures;
 *   `about`: the record it is a line of, by its name in the studio
 * @typedef {{
 *   page: string, address: string, opened: string[], title: string, items: Item[], rows: Row[],
 *   lines: Record<string, number>, whose?: Record<string, string[][]>, record?: string,
 * }} Place `page`: the page by its record's state ("/tasks/:taskDone"); `address`: as links write it;
 *   `opened`: what was pressed on the page to get here, empty for the page itself; `lines`: how many
 *   rows each part shows; `whose`: the records each of them names, what it is about first;
 *   `record`: the one the page is about, when its title names it
 * @typedef {{
 *   role: string, width: number, places: Place[],
 *   notOpened: string[], stopped: string[], warnings: string[], presses: number, reloads: string[],
 * }} Inventory
 */

/** Presses one page may take, and how deep: a sheet, a menu in it, a dialog from that menu. */
const MOST_PRESSES = 250;
/** The same control under names that are data (a month's days): so many are opened, the rest is said. */
const MOST_ALIKE = 4;
const DEEPEST = 3;
/** What a task did and what was said on it: opened on the first three of its states in the list. */
const ITS_PAST = /^(Chat|History)\b/;
/** Never pressed, whatever the source says of a button by the same name. */
const NEVER =
  /^(start (day|work)|sign out|log ?out|enable|turn on|send|approve$|delete$|save\b|install|refresh$|reload)/i;

/** Opens nothing worth a look: a way out of a layer, a guide's picture made larger. */
const PLAIN = /^(cancel$|enlarge\b|move \{)/i;

/** What a row is about, when it names several records: the first of these. A place is no record. */
const RECORDS = [
  "{task}",
  "{deliverable}",
  "{project}",
  "{template}",
  "{contact}",
  "{client}",
  "{person}",
];
const mainOf = (/** @type {readonly string[]} */ names) => names[0] ?? "";
/** The names in a row, each once, what the row is about first. */
const recordsOf = (/** @type {[string, string][]} */ named) => {
  const main = RECORDS.flatMap((kind) => named.filter(([each]) => each === kind))[0]?.[1];
  const records = named.flatMap(([kind, name]) => (RECORDS.includes(kind) ? [name] : []));
  return main === undefined ? [] : [...new Set([main, ...records])];
};

/** The page's things and rows in words that hold for any data. */
export function readable(
  /** @type {Thing[]} */ things,
  /** @type {{ words: Words, base: string }} */ { words, base },
) {
  /** @type {Map<string, Item>} */
  const items = new Map();
  /** @type {Map<number, { part: string, to: string, slot: string, says: Set<string>, hears: Set<string> }>} */
  const rows = new Map();
  /** @type {Map<number, [string, string][]>} */
  const named = new Map();
  /** @type {Map<number, string>} */
  const opens = new Map();
  for (const thing of things) {
    if (thing.row !== 0 && thing.to !== undefined && !opens.has(thing.row))
      opens.set(thing.row, addressOf(thing.to, base));
  }
  for (const thing of things) {
    const part = partOf(thing.at, words);
    const to = thing.to === undefined ? undefined : addressOf(thing.to, base);
    const of = opens.get(thing.row);
    // A control is named by its first fact; what else it says stands beside it ("Show all 12 · 1 on leave").
    // The build says its own name on Me ("Version main · 36b4b95"): that the line stands there is what counts.
    const said = thing.slot === "app-version" ? "Version <build>" : (thing.seen ?? thing.name);
    const facts = factsOf(said)
      .map((fact) => ({ name: words.read(fact), numbers: words.numbers(fact) }))
      .filter(({ name }) => /[\p{L}\p{N}#]/u.test(name));
    for (const [index, { name, numbers }] of facts.entries()) {
      // A button that can't be pressed, a view that is not the one a page opens with: another thing.
      const state = index > 0 ? "" : thing.off ? " (off)" : thing.on ? " (on)" : "";
      /** @type {Item} */
      const item = {
        kind: index === 0 ? thing.kind : "text",
        name: `${name}${state}`,
        ...(index === 0 && to !== undefined ? { to } : {}),
        part,
        slot: thing.slot,
        ...((index > 0 || to === undefined) && (to ?? of) ? { of: to ?? of ?? "" } : {}),
        ...(thing.row === 0 ? {} : { row: /** @type {const} */ (true) }),
        ...(thing.heard ? { heard: /** @type {const} */ (true) } : {}),
      };
      const key = JSON.stringify(item);
      const all = [
        ...(items.get(key)?.numbers ?? []),
        ...(numbers.length > 0 ? [numbers.join(" ")] : []),
      ];
      items.set(key, all.length > 0 ? { ...item, numbers: [...new Set(all)].sort() } : item);
    }
    if (thing.row === 0) continue;
    named.set(thing.row, [...(named.get(thing.row) ?? []), ...words.about(thing.name)]);
    const row = rows.get(thing.row) ?? {
      part,
      to: "",
      slot: thing.slot,
      says: new Set(),
      hears: new Set(),
    };
    if (to && !row.to) row.to = to;
    for (const [index, { name }] of facts.entries()) {
      (thing.heard ? row.hears : row.says).add(
        index > 0 || thing.kind === "text" || thing.kind === "link" ? name : `[${name}]`,
      );
    }
    rows.set(thing.row, row);
  }
  /** @type {Map<string, Row>} */
  const shapes = new Map();
  /** @type {Record<string, number>} */
  const lines = {};
  /** @type {Record<string, string[][]>} */
  const whose = {};
  for (const [id, row] of rows) {
    if (row.says.size === 0) continue;
    lines[row.part] = (lines[row.part] ?? 0) + 1;
    const records = recordsOf(named.get(id) ?? []);
    if (records.length > 0) (whose[row.part] ??= []).push(records);
    if (row.says.size < 2) continue;
    const hears = [...row.hears].filter((fact) => !row.says.has(fact)).sort();
    const shape = {
      part: row.part,
      to: row.to,
      slot: row.slot,
      says: [...row.says].sort(),
      ...(hears.length > 0 ? { hears } : {}),
      ...(records[0] === undefined ? {} : { about: records[0] }),
    };
    shapes.set(JSON.stringify([shape.part, shape.to, shape.says, hears, shape.about]), shape);
  }
  return {
    items: [...items.values()].sort(inOrder),
    rows: [...shapes.values()].sort(inOrder),
    lines: Object.fromEntries(Object.entries(lines).sort(inOrder)),
    whose,
  };
}

function inOrder(/** @type {unknown} */ a, /** @type {unknown} */ b) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The numbers controls are marked with never start over: a page opened again has none of the old ones. */
let nextRef = 1;
/** @returns {Promise<ReturnType<typeof readPage>>} */
async function look(/** @type {Page} */ page, /** @type {boolean} */ inLayer) {
  const found = await page.evaluate(readPage, { inLayer, from: nextRef });
  nextRef = Math.max(nextRef, found.next);
  return found;
}

/** "Checking their day…": the page is still looking something up. */
/** What a page says once every part folded away is folded out: the place it is listed in. */
const FOLDED_OUT = "what is folded away";

const LOOKING_UP = /^(checking|loading|looking up|reading|getting) .*…$/i;

/** What the lock stopped since it was last asked (`lock.mjs`), in the page. */
function takeStopped() {
  const list = /** @type {{ __inventoryStopped?: string[] }} */ (/** @type {unknown} */ (window))
    .__inventoryStopped;
  return list?.splice(0) ?? [];
}

/** "Needs you · 3 › Needs you" is one part: its name without its count, said once. */
function partOf(/** @type {string[]} */ at, /** @type {{ read(text: string): string }} */ words) {
  /** @type {string[]} */
  const parts = [];
  for (const name of at) {
    const plain = words
      .read(name)
      .replace(/(?:\s·)?\s\(?#\)?$/, "")
      .trim();
    if (plain && !isOnlyData(plain) && parts.at(-1) !== plain) parts.push(plain);
  }
  return parts.join(" › ");
}

/**
 * @typedef {{
 *   browser: Browser, app: string, base: string, role: string, width: number, person: { email: string, password: string },
 *   words: Words,
 *   canOpen: (control: { own?: string | undefined, slot: string, name: string }) => boolean,
 *   tabs?: number, only?: RegExp | null, follow?: boolean, log?: (line: string) => void,
 *   most?: number, deepest?: number, sure?: number, kinds?: number, narrow?: number,
 *   menus?: boolean, cookies?: Record<string, string>, within?: number,
 * }} WalkOptions `follow`: open what the pages link to as well; `most`, `deepest`: presses a page may
 *   take and how deep; `sure`: on how many pages a sheet must say the same before it is taken to say it
 *   on the rest; `kinds`: behind the same button on many lines, so many kinds of line are opened;
 *   `menus`: only what opens a menu is pressed, and what folds a part of the page out, all of those at once; `narrow`: each page once more in a window that wide, without loading it again or pressing anything;
 *   `cookies`: what the device remembers from before ("maxoff-sidebar": "rail", the narrow menu);
 *   `within`: the most ms one page may take, so that a stuck one is named with what it was at (0: no limit)
 * @typedef {{ path: string, page: string }} Listed
 */

/** Every page in the list, as one person at one width. @returns {Promise<Inventory>} */
export async function walk(/** @type {WalkOptions & { pages: Listed[] }} */ { pages, ...options }) {
  const going = await startWalk(options);
  try {
    await going.read(pages);
    return going.found();
  } finally {
    await going.close();
  }
}

/**
 * Signs in, and reads the pages it is asked for: `read` may be called again with others.
 * @param {WalkOptions} options
 * @returns {Promise<{ read: (pages: Listed[]) => Promise<void>, found: (at?: number) => Inventory, close: () => Promise<void> }>}
 */
export async function startWalk({
  browser,
  app,
  base,
  role,
  width,
  person,
  words,
  canOpen,
  tabs = 2,
  only = null,
  follow = true,
  log = () => {},
  most = MOST_PRESSES,
  deepest = DEEPEST,
  sure = Infinity,
  kinds = 6,
  narrow = 0,
  menus = false,
  cookies = {},
  within = 0,
}) {
  const phone = width < 768;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 812 : 900 },
    ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
    // A request sent through the service worker would pass the lock below by.
    serviceWorkers: "block",
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    reducedMotion: "reduce",
    bypassCSP: true, // for the style below
  });
  await context.addCookies(
    Object.entries(cookies).flatMap(([name, value]) =>
      [app, base].map((url) => ({ name, value, url })),
    ),
  );
  // Nothing takes time to slide in or fade out: a sheet is there, and gone, at once.
  await context.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent =
      "*, *::before, *::after { animation-duration: 1ms !important; animation-delay: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important; }";
    const add = () => (document.head ?? document.documentElement).append(style);
    if (document.documentElement) add();
    else document.addEventListener("readystatechange", add, { once: true });
  });
  /** @type {Set<string>} */
  const stopped = new Set();
  /** @type {Set<string>} */
  const notOpened = new Set();
  /** Left closed because so many like them were opened; said with `notOpened`. @type {Map<string, number>} */
  const alikeLeft = new Map();
  /** @type {string[]} */
  const warnings = [];
  /** @type {Map<string, Place>} */
  const places = new Map();
  /** The same pages in the narrow window. @type {Map<string, Place>} */
  const narrowPlaces = new Map();
  /**
   * Sheets already looked into, by all they say: the same sheet on another page is not opened up
   * again, and what was found in it is copied there at the end, whichever page came first.
   * @type {Map<string, { depth: number, found: { deeper: string[], title: string, things: Thing[], sight?: Thing[], face?: string }[] }>}
   */
  const lookedInto = new Map();
  /** @type {{ page: string, opened: string[], face: string }[]} */
  const alike = [];
  /**
   * What each opener showed so far: a sheet or a list that said the same three times on three pages
   * says it on the others too. A menu is opened every time, since it follows its record's state.
   * @type {Map<string, { face: string, times: number, title: string, things: Thing[] }>}
   */
  const constant = new Map();
  let presses = 0;
  /** @type {string[]} */
  const reloads = [];

  try {
    // Signing in is the one thing written, on the app's own address; the session's cookie is good for
    // the locked one too.
    const first = await context.newPage();
    await first.goto(`${app}/login`);
    await first.getByLabel("Email").fill(person.email);
    await first.getByLabel("Password", { exact: true }).fill(person.password);
    await first.getByRole("button", { name: "Sign in" }).click();
    await first.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
    await first.close();
    await context.addInitScript(stopWrites);
    await context.addInitScript(watchWork);

    /** @type {{ path: string, page: string }[]} */
    const queue = [];
    /** @type {Set<string>} */
    const seen = new Set();
    /** @type {Map<string, string[]>} */
    const states = new Map();
    const queueUp = (/** @type {string} */ path, /** @type {string} */ asked = "") => {
      const address = addressOf(path, base);
      if (!asked) {
        if (!address.startsWith("/") || /^\/(api|auth|open|#)/.test(address)) return;
        // The same page in another view is worth a look for one plain choice ("?group=absent"), not
        // for each of a report's months, sorts and periods together.
        const query = new URL(address, base).searchParams;
        if (
          [...query.keys()].length > 1 ||
          [...query.values()].some((value) => value.startsWith(":"))
        )
          return;
      }
      const pattern = asked ? address : address.replace(/#.*$/, "");
      // A listed page is opened whatever its pattern: the same page with a record in another state.
      if (!asked && seen.has(pattern)) return;
      seen.add(pattern);
      if (only && !only.test(path) && !only.test(asked || pattern)) return;
      queue.push({ path, page: asked || pattern });
    };
    /** @type {Set<string>} */
    const listed = new Set();

    /** A tab of its own for each page: a tab remembers where it came from ("Back to Approvals"). */
    const newTool = async () => {
      const page = await context.newPage();
      /** What is on its way, by when it set off. @type {Map<import("@playwright/test").Request, number>} */
      const busy = new Map();
      page.on("request", (request) => {
        if (/^(image|media|font|websocket|eventsource|ping)$/.test(request.resourceType())) return;
        busy.set(request, performance.now());
      });
      let ended = 0;
      const over = (/** @type {import("@playwright/test").Request} */ request) => {
        if (busy.delete(request)) ended = performance.now();
      };
      page.on("requestfinished", over);
      page.on("requestfailed", over);
      // A request cut off by the next page never says that it ended; none is waited for longer than this.
      const waitedFor = () => [...busy.values()].some((since) => performance.now() - since < 3_000);
      return {
        page,
        /**
         * At rest: nothing on its way, nothing loading or moving, unchanged for `calm` ms; after a
         * press, once the page stands otherwise than `before` it.
         * @param {number} calm
         * @param {ReturnType<typeof pageMark>} [before]
         */
        async settled(calm, before) {
          const until = performance.now() + 9_000;
          while (performance.now() < until) {
            if (page.isClosed()) throw new Error("the page is closed");
            const rest = await page
              .evaluate(comeToRest, {
                calm,
                most: 3_000,
                ...(before ? { unlike: standing(before), patience: 250 } : {}),
              })
              .catch(() => false);
            // What is on its way will change the page: rest again once it has come, and was drawn.
            if (rest && !waitedFor() && performance.now() - ended > 120)
              return page.evaluate(pageMark);
            if (waitedFor()) await page.waitForTimeout(15);
          }
          return null;
        },
      };
    };
    const worker = async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const { path, page: name } = next;
        const tool = await newTool();
        const at = { step: "opening it" };
        /** @type {ReturnType<typeof setTimeout> | undefined} */
        let limit;
        const read = visit(tool, path, name, at);
        const late = new Promise((_, stop) => {
          if (within > 0)
            limit = setTimeout(
              () => stop(new Error(`stuck for ${within / 1000} seconds at ${at.step}`)),
              within,
            );
        });
        await Promise.race([read, late]).catch((error) => {
          warnings.push(
            `${name}: ${String(error instanceof Error ? error.message : error).split("\n")[0]}`,
          );
        });
        clearTimeout(limit);
        await tool.page.close();
        // Its page is closed: a visit that was stuck ends here, and has said so above.
        await read.catch(() => {});
      }
    };

    /** @type {Map<string, string>} */
    const addresses = new Map();
    const keep = (
      /** @type {string} */ page,
      /** @type {string[]} */ opened,
      /** @type {string} */ title,
      /** @type {Thing[]} */ things,
      /** @type {Thing[]} */ sight = things,
      into = places,
    ) => {
      const { items, rows, lines } = readable(things, { words, base });
      // Whose lines stand there counts all in sight: another day may have the very same line.
      const { whose } = readable(sight, { words, base });
      const id = JSON.stringify([page, opened]);
      const place = into.get(id);
      const record = recordsOf(words.about(title))[0];
      if (!place) {
        into.set(id, {
          page,
          address: addresses.get(page) ?? page,
          opened,
          title: words.read(title),
          items,
          rows,
          lines,
          whose,
          ...(record === undefined ? {} : { record }),
        });
        return;
      }
      // The same place in another state (two rows whose buttons share a name): one list of both.
      const add = (/** @type {any[]} */ to, /** @type {any[]} */ from) => {
        const have = new Set(to.map((entry) => JSON.stringify(entry)));
        for (const entry of from) if (!have.has(JSON.stringify(entry))) to.push(entry);
        to.sort(inOrder);
      };
      add(place.items, items);
      add(place.rows, rows);
      for (const [part, count] of Object.entries(lines)) {
        place.lines[part] = Math.max(place.lines[part] ?? 0, count);
      }
      for (const [part, records] of Object.entries(whose)) {
        const known = place.whose?.[part] ?? [];
        const more = new Set(beyond(records.map(mainOf), known.map(mainOf)));
        place.whose = {
          ...place.whose,
          [part]: [...known, ...records.filter((names) => more.has(mainOf(names)))],
        };
      }
    };

    const keyOf = (/** @type {Thing} */ thing) =>
      JSON.stringify([thing.kind, words.read(thing.name), partOf(thing.at, words), thing.slot]);

    /** What the row of each thing says, and whose it is: tells lines apart that carry the same button. */
    const linesIn = (/** @type {Thing[]} */ things) => {
      /** @type {Map<number, { says: Set<string>, names: [string, string][], words: string }>} */
      const lines = new Map();
      for (const thing of things) {
        if (thing.row === 0) continue;
        const line = lines.get(thing.row) ?? { says: new Set(), names: [], words: "" };
        const read = words.read(thing.name);
        line.says.add(read);
        line.names.push(...words.about(thing.name));
        // Its first words of its own, not a button's: "Comp leave", "Absent (proposed)".
        if (line.words === "" && thing.kind === "text")
          line.words = factsOf(read).find((fact) => !isOnlyData(fact)) ?? "";
        lines.set(thing.row, line);
      }
      const recordOf = (/** @type {Thing} */ thing) =>
        recordsOf(lines.get(thing.row)?.names ?? [])[0] ?? "";
      return {
        recordOf,
        kindOf: (/** @type {Thing} */ thing) =>
          [...(lines.get(thing.row)?.says ?? [])].sort().join("|"),
        /** What a person calls the line: a task's name; a person may have many, "Asha: Comp leave". */
        lineOf: (/** @type {Thing} */ thing) => {
          const line = lines.get(thing.row);
          const record = recordOf(thing);
          const person = line?.names.every(([kind]) => kind === "{person}") ?? false;
          return record && person && line?.words ? `${record}: ${line.words}` : record;
        },
      };
    };
    /** Everything in sight, line by line: the same words on another line are another thing. */
    const spotsOf = (/** @type {Thing[]} */ things) => {
      const { recordOf, kindOf } = linesIn(things);
      return new Map(
        things.map((thing) => [
          thing,
          `${keyOf(thing)}|${recordOf(thing)}|${recordOf(thing) ? kindOf(thing) : ""}`,
        ]),
      );
    };

    /** What may be pressed among `things`; what the source does not prove safe is said in `notOpened`. */
    const pressableIn = (/** @type {Thing[]} */ things, /** @type {string} */ where) =>
      things.filter((thing) => {
        if (thing.ref === undefined || thing.off || thing.commits) return false;
        if (menus && !thing.menu && !thing.fold) return false;
        if (!["button", "tab", "item", "select"].includes(thing.kind)) return false;
        const name = words.read(thing.name);
        if (/-close$/.test(thing.own ?? "")) return false;
        const opens =
          thing.opens || canOpen({ own: thing.own, slot: thing.slot, name: thing.name });
        // By its name it acts. Not so a fold: Help's "Save as a template" is a topic, and only opens.
        const acts = !thing.fold && NEVER.test(name);
        if (!acts && !thing.fold && !thing.opens && PLAIN.test(name)) return false;
        if (opens && !acts) return true;
        if (acts && !opens) return false;
        notOpened.add(`${where}: ${name || thing.slot}`);
        return false;
      });

    /**
     * What is worth pressing among `things`. The same button on many lines ("Review") is pressed once
     * for each kind of line, up to `kinds`: which line stands for its kind goes by the record's name,
     * never by its place in the list, so every reading opens the same ones.
     * @param {Thing[]} things
     * @param {Thing[]} among everything in sight, `things` included
     * @param {string} where
     * @param {Set<string>} pressed what was pressed on this page so far
     */
    const openersIn = (things, among, where, pressed) => {
      const { kindOf, recordOf } = linesIn(among);
      const open = pressableIn(things, where);
      /** @type {Map<string, Map<string, Thing>>} */
      const byKey = new Map();
      for (const thing of open) {
        const lines = byKey.get(keyOf(thing)) ?? new Map();
        const kind = kindOf(thing);
        if (pressed.has(`${keyOf(thing)}|${kind}`)) continue;
        const known = lines.get(kind);
        if (!known || recordOf(thing) < recordOf(known)) lines.set(kind, thing);
        byKey.set(keyOf(thing), lines);
      }
      /** @type {Map<string, number>} */
      const likes = new Map();
      const chosen = new Set();
      for (const [key, lines] of [...byKey].sort(([a], [b]) => (a < b ? -1 : 1))) {
        const own = [...lines.values()][0]?.own;
        const sorted = [...lines].sort(([a], [b]) => (a < b ? -1 : 1));
        for (const [index, [kind, thing]] of sorted.entries()) {
          // Under names that are data (a month's days) each is a key of its own: only so many of them.
          const like = own ? `${thing.kind} ${own} ${partOf(thing.at, words)}` : key;
          const many = index >= kinds || (likes.get(like) ?? 0) >= Math.max(MOST_ALIKE, kinds);
          // Behind each fold is a text of its own (Help's topics): none is left out.
          if (many && !thing.fold) {
            const what = `${where}: ${words.read(thing.name) || thing.slot}`;
            alikeLeft.set(what, (alikeLeft.get(what) ?? 0) + 1);
            continue;
          }
          likes.set(like, (likes.get(like) ?? 0) + 1);
          pressed.add(`${key}|${kind}`);
          chosen.add(thing);
        }
      }
      return open.filter((thing) => chosen.has(thing));
    };

    /** @typedef {{ url: string, mark: ReturnType<typeof pageMark>, own: Set<string>, pressed: Set<string> }} Home `own`: what the page says as it opens; `pressed`: the kinds of button looked behind so far */
    /** @typedef {{ page: Page, settled: (calm: number, before?: ReturnType<typeof pageMark>) => Promise<ReturnType<typeof pageMark> | null> }} Tool */

    let shellDone = false;
    const visit = async (
      /** @type {Tool} */ tool,
      /** @type {string} */ path,
      /** @type {string} */ where,
      /** @type {{ step: string }} */ at,
    ) => {
      const { page } = tool;
      const started = performance.now();
      const answer = await page.goto(base + path, { waitUntil: "commit" });
      at.step = "coming to rest";
      const mark = await tool.settled(150);
      const pattern = addressOf(path, base);
      addresses.set(where, pattern);
      if (!mark) warnings.push(`${where}: never came to rest`);
      const landed = addressOf(
        await page.evaluate(() => location.pathname + location.search),
        base,
      );
      if (
        landed.replace(/\?.*/, "") !== pattern.replace(/\?.*/, "") ||
        (answer?.status() ?? 200) >= 400
      ) {
        // Not this role's page: say so, list nothing.
        warnings.push(
          `${where}: answered with ${(answer?.status() ?? 200) >= 400 ? answer?.status() : landed}`,
        );
        return;
      }
      // Parts that load once they come into view.
      at.step = "scrolling through it";
      await page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
          window.scrollTo(0, y);
          await new Promise((next) => requestAnimationFrame(() => next(undefined)));
        }
        window.scrollTo(0, 0);
      });
      await tool.settled(100);
      at.step = "reading it";
      const view = await readAtRest(tool, false, where);
      const shell = view.things.filter((thing) => thing.shell);
      const own = view.things.filter((thing) => !thing.shell);
      keep(where, [], view.title, own);
      const lookRound = !shellDone;
      shellDone = true;
      if (lookRound) keep("every page", [], "", shell);
      if (follow) for (const thing of view.things) if (thing.to !== undefined) queueUp(thing.to);
      const budget = { left: most };
      const home = {
        url: base + path,
        mark: await page.evaluate(pageMark),
        own: new Set(spotsOf(view.things).values()),
        pressed: new Set(),
      };
      at.step = "opening its menus";
      if (lookRound) await explore(tool, home, "every page", [], shell, [], budget);
      // A view found on the way is read; its buttons are the ones of the page it is a view of.
      const pressable = menus ? own.filter((thing) => !thing.fold) : own;
      if (listed.has(where)) await explore(tool, home, where, [], pressable, [], budget, [], own);
      if (menus && listed.has(where) && (await foldOut(tool, where, view.things, places)))
        await foldIn(tool, home);
      if (narrow > 0) {
        at.step = `reading it at ${narrow} px`;
        await page.setViewportSize({ width: narrow, height: 812 });
        await tool.settled(100);
        const small = await readAtRest(tool, false, where);
        const inFrame = small.things.filter((thing) => thing.shell);
        const onPage = small.things.filter((thing) => !thing.shell);
        keep(where, [], small.title, onPage, onPage, narrowPlaces);
        if (lookRound) keep("every page", [], "", inFrame, inFrame, narrowPlaces);
        if (menus && listed.has(where)) await foldOut(tool, where, small.things, narrowPlaces);
      }
      if (most > 0 && budget.left <= 0) warnings.push(`${where}: stopped after ${most} presses`);
      log(
        `${role} ${width} ${where} ${most - budget.left} presses, ${Math.round(performance.now() - started)} ms`,
      );
    };

    /**
     * Folds out every part of the page that is folded away, all together, and lists what that shows: one
     * reading, where pressing one after another is a reading each. None is left out for being like the
     * others: behind each is a text of its own (24 Dec 2026: only four of Help's topics a section were
     * read). What is folded away inside such a part is folded out too.
     * @param {Tool} tool
     * @param {string} where
     * @param {Thing[]} things the page as it opens
     * @param {Map<string, Place>} into
     * @returns {Promise<boolean>} whether there was one
     */
    const foldOut = async (tool, where, things, into) => {
      const { page } = tool;
      const here = `${where} › ${FOLDED_OUT}`;
      await page.evaluate(() => {
        for (const el of document.querySelectorAll("[data-inventory-fold]"))
          el.removeAttribute("data-inventory-fold");
      });
      /** @type {Thing[] | null} */
      let view = null;
      let title = "";
      for (;;) {
        const folds = pressableIn(
          (view ?? things).filter((thing) => thing.fold && !thing.shell),
          view ? here : where,
        );
        const before = await page.evaluate(pageMark);
        const pressed = await page.evaluate(
          (refs) => {
            let count = 0;
            for (const ref of refs) {
              const el = document.querySelector(`[data-inventory-ref="${ref}"]`);
              if (!(el instanceof HTMLElement) || el.hasAttribute("data-inventory-fold")) continue;
              el.setAttribute("data-inventory-fold", "");
              el.click();
              count += 1;
            }
            return count;
          },
          folds.map(({ ref }) => ref),
        );
        // Pressed before and folded away again: opening another one closed it.
        if (folds.length > pressed)
          warnings.push(`${here}: ${folds.length - pressed} folded away again when others opened`);
        if (pressed === 0) break;
        presses += pressed;
        const after = (await tool.settled(60, before)) ?? before;
        if (after.layers > before.layers || after.at !== before.at) {
          warnings.push(`${where}: a fold opened something else than a part of the page`);
          return true;
        }
        const now = await readAtRest(tool, false, here);
        view = now.things;
        title = now.title;
      }
      if (view === null) return false;
      const own = new Set(spotsOf(things).values());
      const spots = spotsOf(view);
      const sight = view.filter((inside) => !inside.shell);
      const fresh = sight.filter((inside) => !own.has(spots.get(inside) ?? ""));
      if (fresh.length > 0) keep(where, [FOLDED_OUT], title, fresh, sight, into);
      return true;
    };

    /** The parts folded away again, an inner one first; the page opened anew when that is not how it stood. */
    const foldIn = async (/** @type {Tool} */ tool, /** @type {Home} */ home) => {
      const before = await tool.page.evaluate(pageMark);
      await tool.page.evaluate(() => {
        for (const el of [...document.querySelectorAll("[data-inventory-fold]")].reverse())
          if (el instanceof HTMLElement) el.click();
      });
      await tool.settled(60, before);
      await putBack(tool, home);
    };

    /**
     * Presses each opener once, lists what it shows, and puts the page back.
     * @param {Tool} tool
     * @param {Home} home
     * @param {string} where
     * @param {string[]} opened names pressed so far
     * @param {Thing[]} things what stands in this place
     * @param {string[]} trail the keys pressed so far, to come back to this place
     * @param {{ left: number }} budget
     * @param {{ face: string, from: number }[]} within the sheets being looked into on the way here
     * @param {Thing[]} among everything in sight there, `things` included
     */
    const explore = async (
      tool,
      home,
      where,
      opened,
      things,
      trail,
      budget,
      within = [],
      among = things,
    ) => {
      /** Lists a place, and what it adds to each sheet it was found in. */
      const note = (
        /** @type {string[]} */ path,
        /** @type {string} */ title,
        /** @type {Thing[]} */ found,
        /** @type {string} */ face = "",
        /** @type {Thing[]} */ sight = found,
      ) => {
        keep(where, path, title, found, sight);
        for (const sheet of within) {
          lookedInto.get(sheet.face)?.found.push({
            deeper: path.slice(sheet.from),
            title,
            things: found,
            // The lines in sight go with it: a copy without them once read as 20 names gone (24 Dec 2026).
            sight,
            ...(face ? { face } : {}),
          });
        }
      };
      const { page } = tool;
      const inLayer = trail.length > 0 && (await page.evaluate(pageMark)).layers > home.mark.layers;
      const todo = openersIn(
        things,
        among,
        [where, ...opened].join(" › "),
        inLayer ? new Set() : home.pressed,
      );
      const { lineOf } = linesIn(among);
      /** Where each stood among its likes, so it is found again after the page was put back. */
      const order = new Map(
        todo.map((thing) => [
          thing,
          among.filter((other) => keyOf(other) === keyOf(thing)).indexOf(thing),
        ]),
      );
      for (const thing of todo) {
        if (budget.left <= 0) return;
        const name = words.read(thing.name) || thing.slot;
        // Which line's: "Review of “Asha: Comp leave”", so each request keeps a place of its own.
        const step = lineOf(thing) ? `${name} of “${lineOf(thing)}”` : name;
        const state = states.get(addresses.get(where) ?? "")?.indexOf(where) ?? 0;
        if (opened.length === 0 && state >= 3 && ITS_PAST.test(name)) continue;
        const usual = opened.length === 0 ? constant.get(keyOf(thing)) : undefined;
        if (usual && usual.times >= sure) {
          keep(where, [step], usual.title, usual.things);
          alike.push({ page: where, opened: [step], face: usual.face });
          continue;
        }
        budget.left -= 1;
        presses += 1;
        const key = `${keyOf(thing)}#${order.get(thing)}`;
        const here = [where, ...opened].join(" › ");
        /** Presses it as the page stands: "" when it took the press, else why not. */
        const press = async () => {
          let target = await find(tool, home, trail, thing, key, inLayer);
          if (!target) return { target: 0, before: null, refusal: "it was not there again" };
          const before = await page.evaluate(pageMark);
          await page.evaluate(takeStopped);
          let refusal = await click(page, target);
          if (refusal !== "") {
            // Drawn anew since it was read (a part of the page that came late): the one there now.
            const now = await refOf(page, key, inLayer);
            if (now !== null && now !== target) {
              target = now;
              refusal = await click(page, target);
            }
          }
          return { target, before, refusal };
        };
        let { target, before, refusal } = await press();
        if (refusal !== "") {
          // A sheet still on its way out was over it: from the page as it opens, once more.
          await reopen(tool, home);
          ({ target, before, refusal } = await press());
        }
        if (refusal !== "" || before === null) {
          warnings.push(`${here}: "${name}" would not take a press (${refusal})`);
          await reopen(tool, home);
          continue;
        }
        const rest = await tool.settled(70, before);
        if (!rest) warnings.push(`${here}: "${name}" never came to rest`);
        let after = rest ?? (await page.evaluate(pageMark));
        // A menu that closed may only make way for the dialog its item opens.
        if (after.layers < before.layers) {
          const next = await tool.settled(150);
          if (!next) warnings.push(`${here}: what "${name}" opens never came to rest`);
          after = next ?? (await page.evaluate(pageMark));
        }
        for (const tried of await page.evaluate(takeStopped)) {
          // The app says by itself, a while after it opens, that it is open: no doing of this press.
          if (!tried.endsWith("/api/app-report")) stopped.add(`${here}: "${name}" tried ${tried}`);
        }
        const path = [...opened, step];
        if (after.at.replace(/\?.*/, "") !== before.at.replace(/\?.*/, "")) {
          // It goes to another page: a link in all but name.
          const place = places.get(JSON.stringify([where, opened]));
          const to = addressOf(after.at, base);
          for (const item of place?.items ?? [])
            if (item.name.replace(/ \(on\)$/, "") === name && item.kind === thing.kind)
              item.to ??= to;
          if (follow) queueUp(after.at);
        } else if (
          after.layers > before.layers ||
          (inLayer && after.layers > 0 && !(await sameLayer(page, target)))
        ) {
          const view = await readAtRest(tool, true, `${here} › ${name}`);
          if (follow)
            for (const inside of view.things) if (inside.to !== undefined) queueUp(inside.to);
          const face = JSON.stringify([
            // "Edit details" in a client's menu opens a form on one of its pages and leads there from
            // the others, and "Edit task" says another day on another task: a menu is the same one
            // only on the same page of the same record.
            view.layer === "menu" ? where : "",
            words.read(view.title),
            view.things
              .map(({ kind, name: says, on, off }) => {
                // Another day is another sheet: who is free in "Edit task" follows the task's deadline.
                const read = words.read(says);
                const plain = read.includes("<date>") ? says : read;
                return `${kind}${plain}${on ? " on" : ""}${off ? " off" : ""}`;
              })
              .sort(),
          ]);
          if (opened.length === 0 && view.layer !== "menu") {
            const before = constant.get(keyOf(thing));
            constant.set(keyOf(thing), {
              face,
              times: before?.face === face ? before.times + 1 : 1,
              title: view.title,
              things: view.things,
            });
          }
          if (thing.kind === "select" || trail.length + 1 >= deepest) {
            note(path, view.title, view.things);
          } else if ((lookedInto.get(face)?.depth ?? deepest) <= path.length) {
            note(path, view.title, view.things, face);
            alike.push({ page: where, opened: path, face });
          } else {
            // New, or seen only as deep as leaves less of it to look into.
            note(path, view.title, view.things);
            lookedInto.set(face, { depth: path.length, found: [] });
            await explore(tool, home, where, path, view.things, [...trail, key], budget, [
              ...within,
              { face, from: path.length },
            ]);
          }
        } else if (standing(after) !== standing(before)) {
          // The page itself changed: a tab, a view, a list opened out. Only what was not there is listed.
          const view = await readAtRest(tool, inLayer, `${here} › ${name}`);
          // Listed against the page as it opens, so the list is the same whatever was opened before it.
          const own = inLayer ? new Set(spotsOf(among).values()) : home.own;
          const spots = spotsOf(view.things);
          const fresh = view.things.filter(
            (inside) => !inside.shell && !own.has(spots.get(inside) ?? ""),
          );
          if (fresh.length > 0) {
            note(
              path,
              view.title,
              fresh,
              "",
              view.things.filter((inside) => !inside.shell),
            );
            if (follow) for (const inside of fresh) if (inside.to !== undefined) queueUp(inside.to);
            if (trail.length + 1 < deepest)
              await explore(
                tool,
                home,
                where,
                path,
                fresh,
                [...trail, key],
                budget,
                within,
                view.things,
              );
          }
        }
        if (inLayer) await stepBack(tool, before);
        // In a part folded out on the page: back to that, not to the page as it opened.
        else await putBack(tool, home, trail.length > 0 ? before : home.mark);
      }
    };

    /** What a place says, read again while it still says that it is looking something up. */
    const readAtRest = async (
      /** @type {Tool} */ tool,
      /** @type {boolean} */ inLayer,
      /** @type {string} */ here,
    ) => {
      const noAnswer = await tool.page.evaluate(
        () =>
          /** @type {{ __inventoryNoAnswer?: string[] }} */ (/** @type {unknown} */ (window))
            .__inventoryNoAnswer ?? [],
      );
      const waits = (/** @type {{ things: Thing[] }} */ view) =>
        view.things.some(({ name }) => LOOKING_UP.test(name) && !noAnswer.includes(name));
      let view = await look(tool.page, inLayer);
      for (let tries = 0; tries < 3 && waits(view); tries += 1) {
        await tool.settled(150);
        view = await look(tool.page, inLayer);
      }
      if (waits(view)) warnings.push(`${here}: read while it was still looking something up`);
      return view;
    };

    /** "" when it took the press, else why not: gone since, or what stands over it. */
    const click = async (/** @type {Page} */ page, /** @type {number} */ ref) => {
      const target = page.locator(`[data-inventory-ref="${ref}"]`).first();
      if (!(await target.isVisible().catch(() => false))) return "drawn anew";
      return target
        .click({ timeout: 2_000 })
        .then(() => "")
        .catch((/** @type {Error} */ error) =>
          (
            /<[^>\n]*> intercepts pointer events/.exec(error.message)?.[0] ??
            error.message.split("\n")[0] ??
            ""
          ).slice(0, 160),
        );
    };

    /** Whether the control just pressed still stands in the top layer. */
    const sameLayer = (/** @type {Page} */ page, /** @type {number} */ ref) =>
      page.evaluate((wanted) => {
        const layers = [
          ...document.querySelectorAll(
            '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
          ),
        ].filter((el) => el.getClientRects().length > 0);
        return layers.at(-1)?.querySelector(`[data-inventory-ref="${wanted}"]`) !== null;
      }, ref);

    /** Closes one layer; the place under it stays as it was. */
    const stepBack = async (
      /** @type {Tool} */ tool,
      /** @type {ReturnType<typeof pageMark>} */ before,
    ) => {
      for (let tries = 0; tries < 3; tries += 1) {
        const now = await tool.page.evaluate(pageMark);
        if (now.layers <= before.layers) return;
        await tool.page.keyboard.press("Escape");
        await tool.settled(40, now);
      }
    };

    /** The page as it stood: layers closed with Escape, or opened again when that is not enough. */
    const putBack = async (
      /** @type {Tool} */ tool,
      /** @type {Home} */ home,
      /** @type {ReturnType<typeof pageMark>} */ stood = home.mark,
    ) => {
      const { page } = tool;
      for (let tries = 0; tries < 4; tries += 1) {
        const now = await page.evaluate(pageMark);
        if (now.layers <= stood.layers) {
          // Its words are what they were (parts loaded for a sheet may stay in the page unseen).
          const { at, size, on, tall } = stood;
          if (now.at === at && now.size === size && now.on === on && now.tall === tall) return;
          break;
        }
        await page.keyboard.press("Escape");
        await tool.settled(40, now);
      }
      await reopen(tool, home);
    };

    /** The page opened again from its address. */
    const reopen = async (/** @type {Tool} */ tool, /** @type {Home} */ home) => {
      const { page } = tool;
      const now = await page.evaluate(pageMark);
      reloads.push(
        `${addressOf(home.url, base)}: ${JSON.stringify(home.mark)} → ${JSON.stringify(now)}`,
      );
      await page.goto(home.url, { waitUntil: "commit" });
      await tool.settled(200);
      home.mark = await page.evaluate(pageMark);
    };

    /**
     * The ref of a thing as the page stands now: the same element, or the one in its place after the
     * page was opened again and the way here pressed once more.
     * @param {Tool} tool
     * @param {Home} home
     * @param {string[]} trail
     * @param {Thing} thing
     * @param {string} key
     * @param {boolean} inLayer
     * @returns {Promise<number | null>}
     */
    const find = async (tool, home, trail, thing, key, inLayer) => {
      const { page } = tool;
      const there = await page
        .locator(`[data-inventory-ref="${thing.ref}"]`)
        .first()
        .isVisible()
        .catch(() => false);
      const layers = (await page.evaluate(pageMark)).layers;
      if (there && (!inLayer || layers > home.mark.layers)) return thing.ref ?? null;
      if (trail.length > 0) {
        await putBack(tool, home);
        for (const step of trail) {
          const ref = await refOf(
            page,
            step,
            (await page.evaluate(pageMark)).layers > home.mark.layers,
          );
          if (ref === null) return null;
          const stood = await page.evaluate(pageMark);
          await page
            .locator(`[data-inventory-ref="${ref}"]`)
            .first()
            .click({ timeout: 2_500 })
            .catch(() => undefined);
          await tool.settled(70, stood);
        }
      }
      return refOf(page, key, inLayer);
    };
    const refOf = async (
      /** @type {Page} */ page,
      /** @type {string} */ key,
      /** @type {boolean} */ inLayer,
    ) => {
      const view = await look(page, inLayer);
      const at = key.lastIndexOf("#");
      const likes = view.things.filter((thing) => keyOf(thing) === key.slice(0, at));
      return likes[Number(key.slice(at + 1))]?.ref ?? likes[0]?.ref ?? null;
    };

    const read = async (/** @type {Listed[]} */ pages) => {
      for (const { path, page } of pages) {
        const address = addressOf(path, base);
        states.set(address, [...(states.get(address) ?? []), page]);
        listed.add(page);
      }
      for (const { path, page } of pages) queueUp(path, page);
      await Promise.all(Array.from({ length: tabs }, worker));
    };

    // The same sheet on another page: what is a press or two further in it is there too.
    const copy = (
      /** @type {string} */ page,
      /** @type {string[]} */ opened,
      /** @type {string} */ face,
    ) => {
      for (const { deeper, title, things, sight, face: again } of lookedInto.get(face)?.found ??
        []) {
        const path = [...opened, ...deeper];
        if (path.length > deepest) continue;
        keep(page, path, title, things, sight ?? things);
        if (again) copy(page, path, again);
      }
    };
    const found = (at = width) => {
      for (const { page, opened, face } of alike.splice(0)) copy(page, opened, face);
      return {
        role,
        width: at,
        places: [...(at === narrow ? narrowPlaces : places).values()].sort((a, b) =>
          JSON.stringify([a.page, a.opened]) < JSON.stringify([b.page, b.opened]) ? -1 : 1,
        ),
        notOpened: [
          ...notOpened,
          ...[...alikeLeft].map(([what, count]) => `${what} (${count} more like it)`),
        ].sort(),
        stopped: [...stopped].sort(),
        warnings: [...warnings].sort(),
        presses,
        reloads,
      };
    };
    return { read, found, close: () => context.close() };
  } catch (error) {
    await context.close();
    throw error;
  }
}
