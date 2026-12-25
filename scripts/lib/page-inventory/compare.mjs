// Page inventory: two readings of the same rows, the live build and the new one, side by side. For
// everything a role had on a page it says where it is now: the same place, another place (and how many
// taps from where it was), the same thing in other words, or gone. **Every spot counts on its own:**
// "3 overdue" beside a client and "3 overdue" beside a task are two things, matched one to one, so one
// of them going is seen although the words still stand on the page. Pure
// (`tests/page-inventory.test.ts`).

import { beyond } from "./words.mjs";

/** @typedef {import("./walk.mjs").Inventory} Inventory */
/** @typedef {import("./walk.mjs").Place} Place */
/** @typedef {import("./walk.mjs").Item} Item */
/** @typedef {import("./walk.mjs").Row} Row */
/** @typedef {{ place: Place, item: Item }} Spot */
/**
 * @typedef {{
 *   status: "gone" | "line" | "unseen" | "moved" | "heard" | "reworded" | "fewer" | "number",
 *   page: string, address: string, place: string, part: string, what: string, kind: string,
 *   now: string, taps: number | null, beside?: string, lines?: string[], numbers?: string[],
 *   left?: true,
 * }} Finding `beside`: what it stood with in one row, when only that is lost, and `lines` the records
 *   whose rows those are; `numbers`: what a lone
 *   figure said, so a reader knows which one it was; "unseen": it stood behind a button that is still
 *   there, and this reading did not see what the button opens now; "line": one record's line went from
 *   a list that is still there, `what` says whose; `left`: moved nowhere, it left this page and another
 *   one had it all along
 * @typedef {{ page: string, place: string, what: string }} Added
 * @typedef {{ findings: Finding[], same: number, added: Added[], here: Added[] }} Comparison `added`: words
 *   this role had on no page; `here`: new on that page, though another page says the same
 */

const PRESSED = new Set(["button", "tab", "item", "select", "choice", "field", "option"]);
const isText = (/** @type {Item} */ item) => item.to === undefined && !PRESSED.has(item.kind);
/** The buttons every sheet and dialog has: gone with it, never worth a line of their own. */
const EVERY_LAYER = /^(cancel|close|back|discard|keep editing)$/i;

const HEARD = "a picture, or nothing to see: only a screen reader still says it";

/** Words only: a capital, a dot, a quote or an arrow is no difference. */
export const bare = (/** @type {string} */ text) =>
  text
    .toLowerCase()
    .replace(/[.…:!?›→"“”'’()+·]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const plainFact = (/** @type {string} */ fact) => fact.replace(/^\[(.*)\]$/, "$1");
const said = (/** @type {string} */ fact) => bare(plainFact(fact));
export const onlyData = (/** @type {string} */ text) =>
  !/[A-Za-z]/.test(text.replace(/\{\w+\}|<\w+>|₹#/g, ""));
const saysAFigure = (/** @type {string} */ text) => /#|<length>|<time>|<date>|₹/.test(text);
const placeName = (/** @type {Place} */ place) =>
  place.opened.map((name) => `“${name}”`).join(" › ");
const idOf = (/** @type {{ page: string, opened: string[] }} */ place) =>
  JSON.stringify([place.page, place.opened]);
/** What a thing is: a link its words and where it goes, a control its name, a text its words. */
const keyOf = (/** @type {Item} */ item) =>
  item.to !== undefined
    ? `to ${item.to}|${bare(item.name)}`
    : PRESSED.has(item.kind)
      ? `press ${bare(item.name)}`
      : `say ${bare(item.name)}`;
const withoutView = (/** @type {string} */ address) => address.replace(/[?#].*$/, "");
/** "Review of “Asha: Comp leave”": whose line's button opened a place, and the button's own name. */
const LINE_OF = / of “([^”]*)”$/;
const lineOf = (/** @type {string} */ opener) => LINE_OF.exec(opener)?.[1]?.split(": ")[0];
const buttonOf = (/** @type {string} */ opener) => opener.replace(LINE_OF, "");
/** The part's own name, whatever it stands in, its count left out: "Leave 3 waiting" is "Leave waiting". */
const lastOf = (/** @type {string} */ part) =>
  bare(part.split(" › ").at(-1) ?? "")
    .replace(/#/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const samePart = (/** @type {string} */ a, /** @type {string} */ b) =>
  a === b || (a !== "" && b !== "" && lastOf(a) === lastOf(b));

/** One list, whatever it calls its halves: "Team today › Booked" and "Team today › Everyone else". */
const sameList = (/** @type {string} */ a, /** @type {string} */ b) => {
  const above = (/** @type {string} */ part) => part.split(" › ").slice(0, -1).join(" › ");
  return samePart(a, b) || (above(a) !== "" && above(a) === above(b));
};
/** What the rows of a part are about, and the other names they say. */
const mains = (/** @type {readonly string[][]} */ rows) =>
  rows.flatMap((names) => names.slice(0, 1));
const others = (/** @type {readonly string[][]} */ rows) => rows.flatMap((names) => names.slice(1));

/** How alike two pieces of text are, by their words: 0 to 1. */
export function likeness(/** @type {string} */ a, /** @type {string} */ b) {
  const words = (/** @type {string} */ text) =>
    new Set(
      bare(text)
        .split(/[^a-z0-9{}<>#₹]+/)
        .filter(Boolean),
    );
  const [x, y] = [words(a), words(b)];
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared += 1;
  return (2 * shared) / (x.size + y.size);
}

/**
 * How many taps from a page to a place of the same role: a link or a press is one.
 * @param {Inventory} inventory
 */
function tapsIn(inventory) {
  const frame = inventory.places
    .filter((place) => place.page === "every page")
    .flatMap((place) => place.items);
  /** @type {Map<string, Set<string>>} */
  const next = new Map();
  /** @type {Map<string, string[]>} */
  const pages = new Map();
  const at = (/** @type {string} */ address, /** @type {Place} */ place) => {
    const list = pages.get(address);
    if (list) list.push(idOf(place));
    else pages.set(address, [idOf(place)]);
  };
  for (const place of inventory.places) {
    if (place.opened.length > 0) continue;
    at(place.address, place);
    if (withoutView(place.address) !== place.address) at(`${withoutView(place.address)}?`, place);
  }
  const opens = (/** @type {string} */ to) =>
    pages.get(to) ?? pages.get(withoutView(to)) ?? pages.get(`${withoutView(to)}?`) ?? [];
  const ids = new Set(inventory.places.map(idOf));
  for (const place of inventory.places) {
    const from = idOf(place);
    const reach = next.get(from) ?? new Set();
    for (const item of [...place.items, ...frame])
      if (item.to !== undefined) for (const id of opens(item.to)) reach.add(id);
    next.set(from, reach);
    for (let depth = place.opened.length - 1; depth >= 0; depth -= 1) {
      const above = JSON.stringify([place.page, place.opened.slice(0, depth)]);
      if (depth > 0 && !ids.has(above)) continue;
      next.set(above, (next.get(above) ?? new Set()).add(from));
      break;
    }
    if (place.page === "every page" && place.opened.length > 0) {
      for (const page of ids)
        if (JSON.parse(page)[1].length === 0)
          next.set(page, (next.get(page) ?? new Set()).add(from));
    }
  }
  /** @type {Map<string, Map<string, number>>} */
  const known = new Map();
  return (/** @type {string} */ page, /** @type {Place} */ to) => {
    if (to.page === "every page" && to.opened.length === 0) return 0;
    const start = JSON.stringify([page, []]);
    let away = known.get(start);
    if (!away) {
      away = new Map([[start, 0]]);
      const line = [start];
      for (let here = line.shift(); here !== undefined; here = line.shift()) {
        for (const beyond of next.get(here) ?? []) {
          if (away.has(beyond)) continue;
          away.set(beyond, (away.get(here) ?? 0) + 1);
          line.push(beyond);
        }
      }
      known.set(start, away);
    }
    return away.get(idOf(to)) ?? null;
  };
}

/**
 * The place in the new build that is this one: opened the same way; a sheet by its title; the same
 * record's panel, whatever opens it now ("Review", or the line itself); a list folded out by a button
 * that says a little more or less ("Show all 12", "Show all 12 · 1 on leave"); or the same inside.
 */
function twinOf(/** @type {Place} */ place, /** @type {Place[]} */ after) {
  const same = after.find((other) => idOf(other) === idOf(place));
  if (same || place.opened.length === 0) return same;
  const layers = after.filter((other) => other.opened.length > 0);
  const keys = new Set(place.items.map(keyOf));
  const shareOf = (/** @type {Place} */ other) => {
    const theirs = new Set(other.items.map(keyOf));
    const shared = [...keys].filter((key) => theirs.has(key)).length;
    return { shared, share: shared / Math.max(1, Math.min(keys.size, theirs.size)) };
  };
  const nearest = (/** @type {Place[]} */ some, /** @type {number} */ least) => {
    let best = /** @type {{ other: Place, share: number } | null} */ (null);
    for (const other of some) {
      const { shared, share } = shareOf(other);
      if (share >= least && (least < 0.6 || shared >= 3) && (best === null || share > best.share))
        best = { other, share };
    }
    return best?.other;
  };
  // The panel of one line, and what is opened in it: only the same line's.
  const line = place.opened.map(lineOf).find(Boolean);
  if (line) {
    const theirs = layers.filter((other) => other.opened.map(lineOf).includes(line));
    const button = bare(buttonOf(place.opened.at(-1) ?? ""));
    const deeper = theirs.filter(
      (other) =>
        other.opened.length === place.opened.length &&
        (place.opened.length === 1 || bare(buttonOf(other.opened.at(-1) ?? "")) === button),
    );
    const found = nearest(deeper.length > 0 ? deeper : theirs, 0.3);
    if (found) return found;
  }
  // What folds out on the page itself has the page's title, which says nothing about it.
  const pageTitle = after.find((other) => other.opened.length === 0)?.title;
  const titled =
    place.title && place.title !== pageTitle && !onlyData(place.title)
      ? layers.find((other) => other.title === place.title)
      : undefined;
  if (titled) return titled;
  const opener = bare(place.opened.at(-1) ?? "");
  const way = JSON.stringify(place.opened.slice(0, -1));
  const alike = layers.find((other) => {
    if (JSON.stringify(other.opened.slice(0, -1)) !== way) return false;
    const theirs = bare(other.opened.at(-1) ?? "");
    const [short, long] = opener.length < theirs.length ? [opener, theirs] : [theirs, opener];
    return short.split(" ").length >= 2 && long.startsWith(`${short} `);
  });
  return alike ?? nearest(layers, 0.6);
}

/**
 * The pairs with the best scores, each side used once.
 * @template L, N
 * @param {{ live: L, fresh: N, score: number }[]} pairs
 */
function bestPairs(pairs) {
  /** @type {Map<L, N>} */
  const matched = new Map();
  const taken = new Set();
  for (const { live, fresh } of [...pairs].sort((a, b) => b.score - a.score)) {
    if (matched.has(live) || taken.has(fresh)) continue;
    matched.set(live, fresh);
    taken.add(fresh);
  }
  return { matched, taken };
}

/** Every thing of one place matched, one to one, with the same words in the new place. */
function matchPlace(/** @type {Place} */ place, /** @type {Place | undefined} */ twin) {
  /** @type {Map<string, Item[]>} */
  const theirs = new Map();
  const put = (/** @type {string} */ key, /** @type {Item} */ item) =>
    theirs.set(key, [...(theirs.get(key) ?? []), item]);
  for (const item of twin?.items ?? []) {
    put(keyOf(item), item);
    // A text may have become a button's or a link's words: the words are still there to read.
    if (!isText(item)) put(`say ${bare(item.name)}`, item);
  }
  /** @type {{ live: Item, fresh: Item, score: number }[]} */
  const pairs = [];
  for (const item of place.items) {
    for (const other of theirs.get(keyOf(item)) ?? []) {
      const score =
        (item.part === other.part ? 8 : samePart(item.part, other.part) ? 6 : 0) +
        (item.slot !== "" && item.slot === other.slot ? 3 : 0) +
        ((item.of ?? "") === (other.of ?? "") ? 1 : 0) +
        (item.kind === other.kind ? 0.5 : 0) +
        (item.heard === other.heard ? 0.25 : 0);
      pairs.push({ live: item, fresh: other, score });
    }
  }
  return bestPairs(pairs);
}

/**
 * @param {Inventory} live
 * @param {Inventory} fresh
 * @returns {Comparison}
 */
export function compare(live, fresh) {
  const taps = tapsIn(fresh);
  /** @type {Finding[]} */
  const findings = [];
  let same = 0;

  // The new build's things: by what they are, by their words, by where they go.
  /** @type {Map<string, Spot[]>} */
  const byKey = new Map();
  /** @type {Map<string, Spot[]>} */
  const byWords = new Map();
  /** @type {Map<string, Spot[]>} */
  const byTarget = new Map();
  const put = (
    /** @type {Map<string, Spot[]>} */ map,
    /** @type {string} */ key,
    /** @type {Spot} */ spot,
  ) => {
    const list = map.get(key);
    if (list) list.push(spot);
    else map.set(key, [spot]);
  };
  for (const place of fresh.places) {
    for (const item of place.items) {
      put(byKey, keyOf(item), { place, item });
      put(byWords, bare(item.name), { place, item });
      if (item.to !== undefined) put(byTarget, item.to, { place, item });
    }
  }
  /** A slot many parts share (a badge, a dialog's title) says nothing about which thing it is. */
  /** @type {Map<string, Set<string>>} */
  const slotParts = new Map();
  for (const { page, items } of [...live.places, ...fresh.places]) {
    for (const { slot, part } of items) {
      slotParts.set(
        slot,
        (slotParts.get(slot) ?? new Set()).add(`${page.split("/")[1]}|${lastOf(part)}`),
      );
    }
  }
  const ownSlot = (/** @type {string} */ slot) =>
    slot !== "" && (slotParts.get(slot)?.size ?? 0) <= 5;

  const nearest = (/** @type {string} */ page, /** @type {Spot[]} */ spots) => {
    let best = /** @type {(Spot & { taps: number | null }) | null} */ (null);
    for (const spot of spots) {
      const away = taps(page, spot.place);
      if (best === null || (away !== null && (best.taps === null || away < best.taps)))
        best = { ...spot, taps: away };
    }
    return best;
  };
  const whereIs = (/** @type {string} */ page, /** @type {Place} */ place) => {
    const inside = place.opened.length > 0 ? `in ${placeName(place)}` : "";
    const on =
      place.page === "every page"
        ? "the frame round every page"
        : place.page === page
          ? "this page"
          : place.page;
    return [on, inside].filter(Boolean).join(", ");
  };
  /** The page's own screen with another record or on another day: no way there from this one. */
  const addresses = new Map(live.places.map((place) => [place.page, place.address]));
  const sameScreen = (/** @type {string} */ page, /** @type {Place} */ place) =>
    place.page !== page && place.address === addresses.get(page);
  /** What the live build had where: a thing that stood in both places did not move, it went from one. */
  const before = new Set(
    live.places.flatMap((place) =>
      place.items.map((item) => JSON.stringify([idOf(place), keyOf(item)])),
    ),
  );
  const wasThere = (/** @type {Spot} */ { place, item }) =>
    before.has(JSON.stringify([idOf(place), keyOf(item)]));
  /**
   * The same thing in another place of the role, never one that already answers for another spot of
   * this page. Words alone prove little ("Edit", "Late"): the address, the record it is about, its
   * own spot in the code or its part's name make it the same thing; so do three words of its own, in
   * a place that did not say them before.
   */
  const elsewhere = (
    /** @type {string} */ page,
    /** @type {Item} */ item,
    /** @type {ReadonlySet<Item>} */ spoken,
  ) => {
    const spots = [
      ...(byKey.get(keyOf(item)) ?? []),
      ...(isText(item) ? (byWords.get(bare(item.name)) ?? []) : []),
    ].filter((spot) => !spoken.has(spot.item) && !sameScreen(page, spot.place));
    const about = item.of ? withoutView(item.of) : "";
    return nearest(
      page,
      spots.filter((spot) => {
        const { place, item: other } = spot;
        if (item.to !== undefined && other.to === item.to) return true;
        if (
          about !== "" &&
          (withoutView(place.address) === about || (other.of && withoutView(other.of) === about))
        )
          return true;
        if (ownSlot(item.slot) && item.slot === other.slot) return true;
        if (about === "" && item.part !== "" && samePart(item.part, other.part)) return true;
        return bare(item.name).split(" ").length >= 3 && !wasThere(spot);
      }),
    );
  };

  /** The rows of one part, by the records they name. */
  const rowsIn = (/** @type {Place | undefined} */ place, /** @type {string} */ part) =>
    Object.entries(place?.whose ?? {})
      .filter(([other]) => samePart(other, part))
      .flatMap(([, rows]) => rows);
  const liveById = new Map(live.places.map((place) => [idOf(place), place]));
  /** The names of `had` that `now` has no line for: neither of its own nor on one it shares now. */
  const linesLost = (/** @type {string[][]} */ had, /** @type {string[][]} */ now) =>
    beyond(beyond(mains(had), mains(now)), beyond(others(now), others(had)));
  /** Every part of the new build that names a record, and whether it says more of it than before. */
  const linesOf = (/** @type {string} */ name) =>
    fresh.places.flatMap((place) =>
      Object.entries(place.whose ?? {})
        .filter(([, rows]) => rows.some((names) => names.includes(name)))
        .map(([part, rows]) => ({
          place,
          part,
          come: linesLost(rows, rowsIn(liveById.get(idOf(place)), part)).includes(name),
        })),
    );

  /** The pages a record has of its own. @type {Map<string, Set<string>>} */
  const pagesOf = new Map();
  for (const { record, page, opened } of fresh.places)
    if (record !== undefined && opened.length === 0)
      pagesOf.set(record, (pagesOf.get(record) ?? new Set()).add(page));

  for (const page of new Set(live.places.map((place) => place.page))) {
    const had = live.places.filter((place) => place.page === page);
    const after = fresh.places.filter((place) => place.page === page);
    if (after.length === 0) {
      findings.push({
        status: "gone",
        page,
        address: had[0]?.address ?? page,
        place: "",
        part: "",
        what: "the whole page",
        kind: "page",
        now: "",
        taps: null,
      });
    }
    // Everything of the page matched first, so a thing in other words is looked for only among what
    // no live thing answers for.
    const places = had.map((place) => {
      const twin = twinOf(place, after);
      return { place, twin, ...matchPlace(place, twin) };
    });
    /** @type {Set<Item>} */
    const spoken = new Set(places.flatMap(({ taken }) => [...taken]));
    const news = after.flatMap((place) =>
      place.items.filter((item) => !spoken.has(item)).map((item) => ({ place, item })),
    );

    for (const { place, twin, matched } of places) {
      // The button that opened this is still on the page, and nothing was seen behind it: not proved
      // safe in the new build, or it took no press. That is no word on what was in there.
      const opener = bare(buttonOf(place.opened.at(-1) ?? ""));
      const unseen =
        !twin &&
        place.opened.length > 0 &&
        after.some(
          (other) =>
            other.opened.length === place.opened.length - 1 &&
            other.items.some(
              (item) =>
                PRESSED.has(item.kind) && item.to === undefined && bare(item.name) === opener,
            ),
        );
      const { address } = place;
      const finding = (/** @type {Item} */ item) => ({
        page,
        address,
        place: placeName(place),
        part: item.part,
        what: item.to === undefined ? item.name : `${item.name} → ${item.to}`,
        kind: item.kind,
        ...(item.numbers && onlyData(item.name) ? { numbers: item.numbers } : {}),
      });
      // A part whose things now stand together under another heading has a new name; its things are
      // where they were.
      /** @type {Map<string, string>} */
      const renamed = new Map();
      const parts = new Set(place.items.map((item) => item.part));
      const newParts = new Set((twin?.items ?? []).map((item) => item.part));
      for (const part of parts) {
        if ([...newParts].some((other) => samePart(part, other))) continue;
        /** @type {Map<string, number>} */
        const to = new Map();
        let all = 0;
        for (const [item, other] of matched) {
          if (item.part !== part) continue;
          all += 1;
          to.set(other.part, (to.get(other.part) ?? 0) + 1);
        }
        const [most] = [...to].sort((a, b) => b[1] - a[1]);
        if (most && most[1] >= 2 && most[1] * 2 >= all) renamed.set(part, most[0]);
      }
      /** What is still said in its own part: only that can be missing from a row and nowhere else. */
      /** @type {Set<string>} */
      const here = new Set();
      /** @type {Map<string, string>} */
      const otherWords = new Map();
      /** @type {Item[]} */
      const lost = [];
      for (const item of place.items) {
        // Data on its own in a row ("{person}", "#") is judged with its row, where it means something.
        if (item.row && isText(item) && onlyData(item.name)) continue;
        if (place.opened.length > 0 && EVERY_LAYER.test(item.name)) continue;
        const other = matched.get(item);
        if (!other) {
          lost.push(item);
          continue;
        }
        if (
          samePart(item.part, other.part) ||
          renamed.get(item.part) === other.part ||
          item.part === "" ||
          other.part === ""
        ) {
          same += 1;
          here.add(`${item.part}|${bare(item.name)}`);
          if (!item.heard && other.heard) {
            findings.push({
              status: "heard",
              ...finding(item),
              now: HEARD,
              taps: 0,
            });
          }
          if (
            item.numbers &&
            other.numbers &&
            item.numbers.join() !== other.numbers.join() &&
            // The bell counts down as its alerts are opened: another number after every page.
            !/bell/.test(item.slot) &&
            !(item.to ?? "").startsWith("/notifications")
          ) {
            const gone = item.numbers.filter((each) => !other.numbers?.includes(each));
            const come = other.numbers.filter((each) => !item.numbers?.includes(each));
            findings.push({
              status: "number",
              ...finding(item),
              now: `${gone.join(", ") || "–"} → ${come.join(", ") || "–"}`,
              taps: 0,
            });
          }
        } else {
          findings.push({
            status: "moved",
            ...finding(item),
            now: `this page, under “${other.part}”`,
            taps: 0,
          });
        }
      }

      // The same thing in other words, best matches first, each new thing once.
      const { matched: worded, taken } = bestPairs(
        lost.flatMap((item) =>
          news.flatMap((spot) => {
            const { item: other } = spot;
            const alike = likeness(item.name, other.name);
            const spotOfCode = item.slot !== "" && item.slot === other.slot;
            const near =
              (spot.place === twin ? 0.2 : 0) + (samePart(item.part, other.part) ? 0.3 : 0);
            const pair = (/** @type {number} */ score) => [{ live: item, fresh: spot, score }];
            if (item.to !== undefined) {
              if (other.to === item.to && (alike >= 0.34 || spotOfCode))
                return pair(1 + alike + near);
              return isText(other) && alike >= 0.6 ? pair(alike + near) : [];
            }
            if (PRESSED.has(item.kind)) {
              if (!PRESSED.has(other.kind)) return [];
              return spotOfCode || alike >= 0.5 ? pair((spotOfCode ? 0.6 : 0) + alike + near) : [];
            }
            if (PRESSED.has(other.kind)) return [];
            return alike >= 0.5 && (spotOfCode || near >= 0.3 || alike >= 0.66)
              ? pair(alike + (spotOfCode ? 0.3 : 0) + near)
              : [];
          }),
        ),
      );
      for (const spot of taken) spoken.add(/** @type {Spot} */ (spot).item);

      for (const item of lost) {
        const base = finding(item);
        const spot = worded.get(item);
        const found = elsewhere(page, item, spoken);
        if (found && (found.place.page === page || !spot)) {
          findings.push({
            status: "moved",
            ...base,
            now: `${whereIs(page, found.place)}${wasThere(found) ? ", as before" : ""}`,
            taps: found.taps,
            ...(wasThere(found) && found.place.page !== page ? { left: true } : {}),
          });
          continue;
        }
        if (spot) {
          here.add(`${item.part}|${bare(item.name)}`);
          otherWords.set(`${item.part}|${bare(item.name)}`, bare(spot.item.name));
          const inPart =
            samePart(item.part, spot.item.part) || spot.item.part === ""
              ? ""
              : `, under “${spot.item.part}”`;
          findings.push({
            status: "reworded",
            ...base,
            now: `“${spot.item.name}”${spot.place === twin ? inPart : `, ${whereIs(page, spot.place)}`}`,
            taps: taps(page, spot.place),
          });
          continue;
        }
        // Said more than once in this part before, and still said once: fewer, not gone.
        const still = (twin?.items ?? []).filter((other) => bare(other.name) === bare(item.name));
        if (
          still.some(
            (other) => samePart(item.part, other.part) || renamed.get(item.part) === other.part,
          )
        ) {
          findings.push({
            status: "fewer",
            ...base,
            now: "still said here, one time fewer",
            taps: 0,
          });
          continue;
        }
        const target = item.to === undefined ? null : nearest(page, byTarget.get(item.to) ?? []);
        if (target && !saysAFigure(item.name)) {
          findings.push({
            // Another page's link to the same place is a way there, not this one in other words.
            status: target.place.page === page ? "reworded" : "moved",
            ...base,
            now: `“${target.item.name}”, ${whereIs(page, target.place)}`,
            taps: target.taps,
          });
          continue;
        }
        const other = still.find((each) => each.part !== "")?.part;
        // The words stand somewhere else, with nothing to show that it is the same thing: said, so the
        // reader can look, and still gone.
        const also = nearest(
          page,
          (byKey.get(keyOf(item)) ?? []).filter(
            (each) => !spoken.has(each.item) && !sameScreen(page, each.place),
          ),
        );
        if (unseen) {
          findings.push({ status: "unseen", ...base, now: "", taps: null });
          continue;
        }
        findings.push({
          status: "gone",
          ...base,
          now: target
            ? `the words are gone; “${target.item.name}” (${whereIs(page, target.place)}) opens the same page`
            : other
              ? `gone from here; the same words under “${other}” were there before too`
              : also
                ? `gone from here; the same words stand in ${whereIs(page, also.place)}, perhaps for something else`
                : "",
          taps: null,
        });
      }

      // Rows: what stood together. A row that said two things and now says one at a time is not seen
      // above, because both are still said in the part; nor is a word that went from one record's line
      // while the lines of others still say it.
      const knowsRecords = (twin?.rows ?? []).some((other) => other.about !== undefined);
      const inPart = (/** @type {Row} */ other, /** @type {Row} */ row) =>
        samePart(other.part, row.part) || renamed.get(row.part) === other.part;
      /** @type {Map<string, Finding>} */
      const told = new Map();
      for (const row of place.rows) {
        const facts = row.says.map(
          (fact) => otherWords.get(`${row.part}|${said(fact)}`) ?? said(fact),
        );
        const ofRecord = (twin?.rows ?? []).filter((other) => other.about === row.about);
        const inList = ofRecord.filter((other) => inPart(other, row));
        const byName = row.about !== undefined && knowsRecords;
        const candidates = byName ? (inList.length > 0 ? inList : ofRecord) : (twin?.rows ?? []);
        let best = /** @type {{ row: Row, score: number, missing: number[] } | null} */ (null);
        for (const other of candidates) {
          const has = new Set(other.says.map(said));
          // Data on its own is there when any fact of the row holds it: "{person}" in "by {person}".
          const holds = (/** @type {string} */ fact) =>
            has.has(fact) ||
            (onlyData(fact) &&
              fact.split(" ").every((word) => [...has].some((words) => words.includes(word))));
          const missing = facts.flatMap((fact, index) => (holds(fact) ? [] : [index]));
          const score =
            facts.length -
            missing.length +
            (other.to !== "" && other.to === row.to ? 0.5 : 0) +
            (inPart(other, row) ? 1 : 0);
          if (best === null || score > best.score) best = { row: other, score, missing };
        }
        // The whole row went: said above thing by thing, or below as one record's line.
        if (!best || (!byName && best.score < 2)) continue;
        // Another list's line about the same record, with nothing in common, is not this one: a day of the week's
        // strip and that person's booking of today.
        if (byName && inList.length === 0 && best.missing.length === facts.length) continue;
        const missing = best.missing;
        for (const index of missing) {
          const fact = row.says[index] ?? "";
          const words = said(fact);
          // Said above already when its part does not say it any more.
          if (!onlyData(plainFact(fact)) && !here.has(`${row.part}|${words}`)) continue;
          // Where the same record still says it: its own page first, then another row about it.
          const about = row.to === "" ? null : withoutView(row.to);
          const own = byName ? pagesOf.get(row.about ?? "") : undefined;
          const spots = fresh.places
            .filter((other) => other !== twin && !sameScreen(page, other))
            .filter(
              (other) =>
                ((own ? own.has(other.page) : withoutView(other.address) === about) &&
                  other.items.some((item) => bare(item.name) === words)) ||
                other.rows.some(
                  (each) =>
                    (byName && each.about !== undefined
                      ? each.about === row.about
                      : about !== null && withoutView(each.to) === about) &&
                    each.says.map(said).includes(words),
                ),
            )
            .map((other) => ({ place: other, item: /** @type {Item} */ (other.items[0]) }));
          const full = nearest(page, spots);
          const heard = (best.row.hears ?? []).map(said).includes(words);
          const now = heard ? HEARD : full ? whereIs(page, full.place) : "";
          const key = JSON.stringify([row.part, words, now]);
          const known = told.get(key);
          if (known) {
            if (row.about !== undefined && known.lines && !known.lines.includes(row.about))
              known.lines.push(row.about);
            continue;
          }
          /** @type {Finding} */
          const lost = {
            status: heard ? "heard" : full ? "moved" : "gone",
            page,
            address,
            place: placeName(place),
            part: row.part,
            what: plainFact(fact),
            kind: "row",
            now,
            taps: heard ? 0 : (full?.taps ?? null),
            beside: row.says
              .filter((_, at) => at !== index && !missing.includes(at))
              .map(plainFact)
              .join(" + "),
            ...(byName ? { lines: [row.about ?? ""] } : {}),
          };
          told.set(key, lost);
          findings.push(lost);
        }
      }

      // Whose line went from a list that is still there. Its words are other lines' words too, so
      // nothing above says it.
      for (const [part, rows] of Object.entries(place.whose ?? {})) {
        if (!twin) break;
        const now = Object.entries(twin.whose ?? {})
          .filter(([other]) => samePart(other, part) || renamed.get(part) === other)
          .flatMap(([, theirs]) => theirs);
        for (const name of linesLost(rows, now)) {
          const spots = linesOf(name)
            .filter((spot) => !sameScreen(page, spot.place))
            .map((spot) => ({
              ...spot,
              here: spot.place.page === page,
              taps: taps(page, spot.place),
            }))
            .sort((a, b) => (a.taps ?? 99) - (b.taps ?? 99));
          const come = spots.find((spot) => spot.here && spot.come);
          // The same list, folded elsewhere: it is as near as it was.
          if (come && sameList(come.part, part) && (come.taps ?? 99) <= place.opened.length)
            continue;
          const still = spots.find((spot) => spot.here) ?? spots[0];
          const spot = come ?? still;
          const under = spot?.part ? `, under “${spot.part}”` : "";
          findings.push({
            status: "line",
            page,
            address,
            place: placeName(place),
            part,
            what: name,
            kind: "line",
            now:
              !come && mains(now).includes(name)
                ? "one line fewer about it here"
                : spot
                  ? `${whereIs(page, spot.place)}${under}${spot.come ? "" : ", as before"}`
                  : "",
            taps: spot?.taps ?? null,
          });
        }
      }

      // How many rows a part shows before it folds, where the lines do not say whose they are.
      for (const [part, count] of Object.entries(place.lines)) {
        const lines = twin?.lines ?? {};
        if (twin?.whose && place.whose?.[part]?.length === count) continue;
        const now =
          lines[part] ??
          Object.entries(lines).find(
            ([other]) => samePart(other, part) || renamed.get(part) === other,
          )?.[1];
        if (now === undefined || now >= count) continue;
        findings.push({
          status: "fewer",
          page,
          address,
          place: placeName(place),
          part,
          what: `${count} rows`,
          kind: "rows",
          now: `${now} rows`,
          taps: 0,
        });
      }
    }
  }

  const had = new Set(live.places.flatMap((place) => place.items.map(keyOf)));
  const hadHere = new Set(
    live.places.flatMap((place) => place.items.map((item) => `${place.page} ${keyOf(item)}`)),
  );
  /** @type {Added[]} */
  const added = [];
  /** @type {Added[]} */
  const here = [];
  for (const place of fresh.places) {
    for (const item of place.items) {
      const key = keyOf(item);
      const onIt = `${place.page} ${key}`;
      if (hadHere.has(onIt) || (isText(item) && onlyData(item.name))) continue;
      hadHere.add(onIt);
      (had.has(key) ? here : added).push({
        page: place.page,
        place: placeName(place),
        what: item.to === undefined ? item.name : `${item.name} → ${item.to}`,
      });
      had.add(key);
    }
  }
  return { findings, same, added, here };
}

const SECTIONS = /** @type {const} */ ([
  ["gone", "GONE"],
  ["line", "Lines gone from a list: whose they were, and where that record still has one"],
  ["unseen", "Not seen: the button is still there, what it opens was not read. Look by hand"],
  ["heard", "Not to be read any more: only a screen reader still says it"],
  ["moved", "Moved"],
  ["reworded", "Reworded"],
  ["fewer", "Still there, but fewer (rows shown, or the same words said twice in one part)"],
  ["number", "Same words, another number (both builds read the same rows)"],
]);
const HELP = "/me/guide";
/** @type {Record<string, string>} */
const LABELS = { owner: "Owner", admin: "Admin", staff: "Crew" };

/**
 * The table the owner's rule asks for, as Markdown: gone first, then moved, then reworded. The same
 * finding for several roles and widths is one line; a sheet whose things all went the same way is one.
 * @param {{ role: string, width: number, comparison: Comparison, closed?: string[] }[]} parts `closed`:
 *   the buttons of the live build the tool did not open (`Inventory.notOpened`)
 * @param {{ live: string, fresh: string, note?: string }} names
 */
export function table(parts, names) {
  // One change is one line, for whoever it concerns: the same list with "Show all" pressed, the same
  // page on another day and the same screen with another record say it again.
  /** @typedef {Finding & { who: Set<string>, again: Set<string> }} Line */
  /** @type {Map<string, Line[]>} */
  const changes = new Map();
  const anyLine = (/** @type {string} */ place) => place.replace(/ of “[^”]*”(?=”)/g, "");
  const onPage = (/** @type {string} */ page) => page.replace(/ \([^()]*\)$/, "");
  const again = (/** @type {Line[]} */ group) => {
    const pages = new Set(
      group.flatMap((line) => [...line.again].map((each) => each.split(" ")[0])),
    );
    for (const line of group) pages.delete(onPage(line.page));
    const views = new Set(
      group.flatMap((line) =>
        [...line.again].filter((each) => each.split(" ")[0] === onPage(line.page)),
      ),
    );
    const says = [
      ...(views.size > 0
        ? [`in ${views.size} more ${views.size === 1 ? "view" : "views"} of it`]
        : []),
      ...(pages.size > 0
        ? [`on ${pages.size} more ${pages.size === 1 ? "page" : "pages"} like it`]
        : []),
    ];
    return says.length > 0 ? ` (and ${says.join(", and ")})` : "";
  };
  const all = parts
    .flatMap(({ role, width, comparison }) =>
      comparison.findings.map((finding) => ({ ...finding, by: `${role} ${width}` })),
    )
    .sort(
      (a, b) =>
        Number(onPage(a.page) !== a.page) - Number(onPage(b.page) !== b.page) ||
        a.place.length - b.place.length,
    );
  for (const { by, ...finding } of all) {
    const key = JSON.stringify([
      finding.status,
      finding.address,
      lastOf(finding.part),
      finding.what,
      finding.lines ? "of a line" : (finding.beside ?? ""),
      /^(moved|reworded|line)$/.test(finding.status) ? finding.now : "",
    ]);
    const known = changes.get(key) ?? [];
    changes.set(key, known);
    // The panels of many lines are one place here: "Review" of whoever it is.
    const here = anyLine(finding.place);
    const line = known.find(
      ({ place }) =>
        place === "" || here === anyLine(place) || here.startsWith(`${anyLine(place)} › `),
    );
    if (!line) {
      known.push({ ...finding, who: new Set([by]), again: new Set() });
      continue;
    }
    line.who.add(by);
    if (finding.lines) line.lines = [...new Set([...(line.lines ?? []), ...finding.lines])];
    if (line.page !== finding.page || line.place !== finding.place)
      line.again.add(`${finding.page} ${finding.place}`);
  }
  const lines = [...changes.values()].flat();
  const who = (/** @type {Set<string>} */ set) => {
    /** @type {Map<string, string[]>} */
    const byRole = new Map();
    for (const entry of [...set].sort()) {
      const [role = "", width = ""] = entry.split(" ");
      byRole.set(role, [...(byRole.get(role) ?? []), width]);
    }
    return Object.keys(LABELS)
      .filter((role) => byRole.has(role))
      .map((role) => {
        const widths = byRole.get(role) ?? [];
        const only = widths.length === 1 ? (widths[0] === "375" ? " (phone)" : " (laptop)") : "";
        return `${LABELS[role]}${only}`;
      })
      .join(", ");
  };
  /** @type {Map<string, Line[]>} */
  const groups = new Map();
  for (const line of lines) {
    const alone =
      line.status === "line"
        ? line.part
        : line.place === "" || (line.status !== "moved" && line.status !== "unseen")
          ? `${line.part}|${line.what}|${line.beside ?? ""}`
          : "";
    const key = JSON.stringify([
      line.status,
      line.page,
      line.place,
      alone,
      line.now,
      who(line.who),
    ]);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const order = SECTIONS.map(([status]) => /** @type {string} */ (status));
  const sorted = [...groups.values()].sort((a, b) => {
    const [x, y] = [a[0], b[0]];
    if (!x || !y) return 0;
    return (
      order.indexOf(x.status) - order.indexOf(y.status) ||
      x.page.localeCompare(y.page) ||
      x.place.localeCompare(y.place) ||
      x.part.localeCompare(y.part) ||
      x.what.localeCompare(y.what)
    );
  });
  const cell = (/** @type {string} */ text) => text.replace(/\|/g, "\\|");
  const say = (/** @type {Finding} */ line) => {
    if (line.lines) {
      const more = line.lines.length - 1;
      return `“${line.what}”, on the line of “${line.lines[0]}”${more > 0 ? ` and ${more} more` : ""}`;
    }
    if (line.beside !== undefined) return `“${line.what}”, in the row that says “${line.beside}”`;
    if (line.kind === "page" || line.kind === "rows") return line.what;
    if (line.kind === "line") return `“${line.what}”`;
    const figure = line.numbers ? ` (it said ${line.numbers.join(", ")})` : "";
    return `${line.kind === "text" ? "" : `${line.kind} `}“${line.what}”${figure}`;
  };
  const count = (/** @type {string} */ status) =>
    lines.filter((line) => line.status === status).length;
  const out = [
    `# ${names.live} → ${names.fresh}`,
    "",
    ...(names.note ? [names.note, ""] : []),
    `**Gone ${count("gone")} · moved ${count("moved")} · reworded ${count("reworded")}** · lines gone from a list ${count("line")} · only heard ${count("heard")} · not seen ${count("unseen")} · fewer ${count("fewer")} · other number ${count("number")} · the same ${parts.reduce((sum, part) => sum + part.comparison.same, 0)} (each role and width counted).`,
    "",
  ];
  const rows = (/** @type {typeof sorted} */ part) => {
    out.push("| Who | Page | Where on it | What | Now | Taps |", "|---|---|---|---|---|---|");
    for (const group of part) {
      const line = group[0];
      if (!line) continue;
      const inParts = [...new Set(group.map((each) => each.part))];
      const spot =
        [line.place, inParts.length === 1 ? inParts[0] : ""].filter(Boolean).join(" · ") +
        again(group);
      out.push(
        `| ${who(line.who)} | ${cell(line.page)} | ${cell(spot)} | ${cell(group.map(say).join("; "))} | ${cell(line.now || (line.status === "unseen" ? "not read" : "nowhere for this role"))} | ${line.taps ?? ""} |`,
      );
    }
    out.push("");
  };
  const isHelp = (/** @type {typeof sorted[number]} */ group) =>
    group[0]?.page.startsWith(HELP) ?? false;
  for (const [status, title] of SECTIONS) {
    const part = sorted.filter((group) => group[0]?.status === status && !isHelp(group));
    if (part.length === 0) continue;
    out.push(`## ${title}`, "");
    rows(part);
  }
  // The guide's texts are rewritten with the screens they are about: apart, so they hide nothing.
  const help = sorted.filter(isHelp);
  if (help.length > 0) {
    out.push(
      `<details><summary>In "How MaxOff works": ${help.length} lines of its text</summary>`,
      "",
    );
    rows(help);
    out.push("</details>", "");
  }
  /** @type {Map<string, Added & { who: Set<string> }>} */
  const news = new Map();
  for (const { role, width, comparison } of parts) {
    for (const each of comparison.added) {
      const key = JSON.stringify([each.page, each.place, each.what]);
      const known = news.get(key) ?? { ...each, who: new Set() };
      known.who.add(`${role} ${width}`);
      news.set(key, known);
    }
  }
  if (news.size > 0) {
    out.push(`<details><summary>New in ${names.fresh}: ${news.size}</summary>`, "");
    for (const each of [...news.values()].sort(
      (a, b) => a.page.localeCompare(b.page) || a.what.localeCompare(b.what),
    )) {
      out.push(
        `- ${who(each.who)} · ${each.page}${each.place ? ` · ${each.place}` : ""}: ${each.what}`,
      );
    }
    out.push("", "</details>", "");
  }
  // What the live build has behind a button nobody opened is on no line above.
  /** @type {Map<string, Set<string>>} */
  const closed = new Map();
  for (const { role, width, closed: names = [] } of parts) {
    for (const name of names) {
      closed.set(name, (closed.get(name) ?? new Set()).add(`${role} ${width}`));
    }
  }
  if (closed.size > 0) {
    out.push(
      `<details><summary>Buttons of ${names.live} the tool did not open: ${closed.size}. What they open is not compared.</summary>`,
      "",
    );
    for (const [name, set] of [...closed].sort(([a], [b]) => a.localeCompare(b)))
      out.push(`- ${who(set)} · ${name}`);
    out.push("", "</details>", "");
  }
  return out.join("\n");
}
