// Page inventory: two readings of the same rows, the live build and the new one, side by side. For
// everything a role had on a page it says where it is now: the same place, another place (and how many
// taps from where it was), the same thing in other words, or gone. Pure (`tests/page-inventory.test.ts`).

/** @typedef {import("./walk.mjs").Inventory} Inventory */
/** @typedef {import("./walk.mjs").Place} Place */
/** @typedef {import("./walk.mjs").Item} Item */
/** @typedef {import("./walk.mjs").Row} Row */
/**
 * @typedef {{
 *   status: "gone" | "moved" | "reworded",
 *   page: string, place: string, part: string, what: string, kind: string,
 *   now: string, taps: number | null, beside?: string,
 * }} Finding `beside`: what it stood with in one row, when only that is lost
 * @typedef {{ page: string, place: string, what: string }} Added
 * @typedef {{ findings: Finding[], same: number, added: Added[] }} Comparison
 */

const PRESSED = new Set(["button", "tab", "item", "select", "choice", "field", "option"]);
const isText = (/** @type {Item} */ item) => item.to === undefined && !PRESSED.has(item.kind);
/** The buttons every sheet and dialog has: gone with it, never worth a line of their own. */
const EVERY_LAYER = /^(cancel|close|back|discard|keep editing)$/i;

/** Words only: a capital, a dot, a quote or an arrow is no difference. */
export const bare = (/** @type {string} */ text) =>
  text
    .toLowerCase()
    .replace(/[.…:!?›→"“”'’()+]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const onlyData = (/** @type {string} */ text) =>
  !/[A-Za-z]/.test(text.replace(/\{\w+\}|<\w+>|₹#/g, ""));
const saysAFigure = (/** @type {string} */ text) => /#|<length>|<time>|<date>|₹/.test(text);
const placeName = (/** @type {Place} */ place) =>
  place.opened.map((name) => `“${name}”`).join(" › ");
const idOf = (/** @type {{ page: string, opened: string[] }} */ place) =>
  JSON.stringify([place.page, place.opened]);
/** A link is its words and where it goes, a control its name, a text its words. */
const keyOf = (/** @type {Item} */ item) =>
  item.to !== undefined
    ? `to ${item.to}|${bare(item.name)}`
    : PRESSED.has(item.kind)
      ? `press ${bare(item.name)}`
      : `say ${bare(item.name)}`;
const withoutView = (/** @type {string} */ address) => address.replace(/[?#].*$/, "");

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

/** The place in the new build that is this one: opened the same way, by the same title, or the same inside. */
function twinOf(/** @type {Place} */ place, /** @type {Place[]} */ after) {
  const same = after.find((other) => idOf(other) === idOf(place));
  if (same || place.opened.length === 0) return same;
  const layers = after.filter((other) => other.opened.length > 0);
  const titled =
    place.title && !onlyData(place.title)
      ? layers.find((other) => other.title === place.title)
      : undefined;
  if (titled) return titled;
  const keys = new Set(place.items.map(keyOf));
  let best = /** @type {{ other: Place, share: number } | null} */ (null);
  for (const other of layers) {
    const theirs = new Set(other.items.map(keyOf));
    const shared = [...keys].filter((key) => theirs.has(key)).length;
    const share = shared / Math.max(1, Math.min(keys.size, theirs.size));
    if (shared >= 3 && share >= 0.6 && (best === null || share > best.share))
      best = { other, share };
  }
  return best?.other;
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
  /** @typedef {{ place: Place, item: Item }} Spot */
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
  const nearest = (/** @type {string} */ page, /** @type {Spot[] | undefined} */ spots) => {
    let best = /** @type {(Spot & { taps: number | null }) | null} */ (null);
    for (const spot of spots ?? []) {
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
  /**
   * The same words elsewhere, about the same kind of record: a fact of a client's row is there on a
   * client's page or in another row that opens a client. Loose words ("Due") prove nothing elsewhere.
   */
  const elsewhere = (
    /** @type {string} */ page,
    /** @type {Item} */ item,
    /** @type {boolean} */ words,
  ) => {
    const spots =
      (words && isText(item) ? byWords.get(bare(item.name)) : byKey.get(keyOf(item))) ?? [];
    if (!item.of) return nearest(page, spots);
    const about = spots.filter(
      (spot) =>
        spot.item.of === item.of ||
        spot.place.address === item.of ||
        withoutView(spot.place.address) === withoutView(item.of),
    );
    return (
      nearest(page, about) ?? (bare(item.name).split(" ").length >= 3 ? nearest(page, spots) : null)
    );
  };

  for (const page of new Set(live.places.map((place) => place.page))) {
    const before = live.places.filter((place) => place.page === page);
    const after = fresh.places.filter((place) => place.page === page);
    if (after.length === 0) {
      findings.push({
        status: "gone",
        page,
        place: "",
        part: "",
        what: "the whole page",
        kind: "page",
        now: "",
        taps: null,
      });
    }
    const liveKeys = new Set(before.flatMap((place) => place.items.map(keyOf)));
    /** What the new page says that the live one did not: where a thing in other words is looked for. */
    const news = after.flatMap((place) =>
      place.items.filter((item) => !liveKeys.has(keyOf(item))).map((item) => ({ place, item })),
    );

    for (const place of before) {
      const twin = twinOf(place, after);
      const twinKeys = new Set((twin?.items ?? []).map(keyOf));
      const twinWords = new Set((twin?.items ?? []).map((item) => bare(item.name)));
      /** @type {Map<string, string>} */
      const otherWords = new Map();
      const here = new Set();
      /** @type {Item[]} */
      const lost = [];
      const done = new Set();
      for (const item of place.items) {
        const key = keyOf(item);
        if (done.has(key)) continue;
        done.add(key);
        // Data on its own ("{person}", "#") is judged in its row, where it means something.
        if (isText(item) && onlyData(item.name)) continue;
        if (place.opened.length > 0 && EVERY_LAYER.test(item.name)) continue;
        if (twinKeys.has(key) || (isText(item) && twinWords.has(bare(item.name)))) {
          same += 1;
          here.add(bare(item.name));
        } else lost.push(item);
      }

      // The same thing in other words, best matches first, each new thing once.
      const pairs = lost.flatMap((item) =>
        news.flatMap((spot) => {
          const { item: other } = spot;
          const alike = likeness(item.name, other.name);
          const spotOfCode = item.slot !== "" && item.slot === other.slot;
          const near = spot.place === twin ? 0.2 : 0;
          if (item.to !== undefined) {
            if (other.to === item.to && (alike >= 0.34 || spotOfCode))
              return [{ item, spot, score: 1 + alike + near }];
            if (isText(other) && alike >= 0.6) return [{ item, spot, score: alike + near }];
            return [];
          }
          if (PRESSED.has(item.kind)) {
            if (!PRESSED.has(other.kind)) return [];
            return spotOfCode || alike >= 0.5
              ? [{ item, spot, score: (spotOfCode ? 0.6 : 0) + alike + near }]
              : [];
          }
          if (PRESSED.has(other.kind)) return [];
          return alike >= 0.5 &&
            (spotOfCode || item.part === other.part || alike >= 0.66 || near > 0)
            ? [{ item, spot, score: alike + (spotOfCode ? 0.3 : 0) + near }]
            : [];
        }),
      );
      pairs.sort((a, b) => b.score - a.score);
      /** @type {Map<Item, { place: Place, item: Item }>} */
      const worded = new Map();
      const taken = new Set();
      for (const { item, spot } of pairs) {
        if (worded.has(item) || taken.has(spot.item)) continue;
        worded.set(item, spot);
        taken.add(spot.item);
      }

      for (const item of lost) {
        const finding = {
          page,
          place: placeName(place),
          part: item.part,
          what: item.to === undefined ? item.name : `${item.name} → ${item.to}`,
          kind: item.kind,
        };
        const found = elsewhere(page, item, true);
        const spot = worded.get(item);
        if (found && (found.place.page === page || !spot)) {
          findings.push({
            status: "moved",
            ...finding,
            now: whereIs(page, found.place),
            taps: found.taps,
          });
          if (found.place === twin) here.add(bare(item.name));
          continue;
        }
        if (spot) {
          here.add(bare(item.name));
          otherWords.set(bare(item.name), bare(spot.item.name));
          findings.push({
            status: "reworded",
            ...finding,
            now: `“${spot.item.name}”${spot.place === twin ? "" : `, ${whereIs(page, spot.place)}`}`,
            taps: taps(page, spot.place),
          });
          continue;
        }
        const target = item.to === undefined ? null : nearest(page, byTarget.get(item.to));
        if (target && !saysAFigure(item.name)) {
          findings.push({
            status: "reworded",
            ...finding,
            now: `“${target.item.name}”, ${whereIs(page, target.place)}`,
            taps: target.taps,
          });
          continue;
        }
        findings.push({
          status: "gone",
          ...finding,
          now: target
            ? `the words are gone; “${target.item.name}” (${whereIs(page, target.place)}) opens the same page`
            : "",
          taps: null,
        });
      }

      // Rows: what stood together. A row that said two things and now says one at a time is not seen
      // above, because both are still somewhere on the page.
      const said = (/** @type {string} */ fact) => bare(fact.replace(/^\[(.*)\]$/, "$1"));
      /** @type {Set<string>} */
      const told = new Set();
      for (const row of place.rows) {
        const facts = row.says.map((fact) => otherWords.get(said(fact)) ?? said(fact));
        let best = /** @type {{ row: Row, score: number, missing: number[] } | null} */ (null);
        for (const other of twin?.rows ?? []) {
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
            (other.part === row.part ? 0.25 : 0);
          if (best === null || score > best.score) best = { row: other, score, missing };
        }
        if (!best || best.score < 1) continue; // the whole row went: said above, thing by thing
        const missing = best.missing;
        for (const index of missing) {
          const fact = row.says[index] ?? "";
          const words = said(fact);
          // Said above already when it is nowhere on the page.
          if (!onlyData(fact.replace(/^\[(.*)\]$/, "$1")) && !here.has(words)) continue;
          const key = JSON.stringify([row.part, words]);
          if (told.has(key)) continue;
          told.add(key);
          // Where the same record still says it: its own page first, then another row about it.
          const own =
            row.to === ""
              ? []
              : fresh.places.filter(
                  (other) =>
                    withoutView(other.address) === withoutView(row.to) &&
                    other.items.some((item) => bare(item.name) === words),
                );
          const rows =
            row.to === ""
              ? []
              : fresh.places.filter(
                  (other) =>
                    other !== twin &&
                    other.rows.some(
                      (each) => each.to === row.to && each.says.map(said).includes(words),
                    ),
                );
          const full = nearest(
            page,
            [...own, ...rows].map((other) => ({
              place: other,
              item: /** @type {Item} */ (other.items[0]),
            })),
          );
          findings.push({
            status: full ? "moved" : "gone",
            page,
            place: placeName(place),
            part: row.part,
            what: fact.replace(/^\[(.*)\]$/, "$1"),
            kind: "row",
            now: full ? whereIs(page, full.place) : "",
            taps: full?.taps ?? null,
            beside: row.says
              .filter((_, at) => at !== index && !missing.includes(at))
              .map((each) => each.replace(/^\[(.*)\]$/, "$1"))
              .join(" + "),
          });
        }
      }
    }
  }

  const had = new Set(live.places.flatMap((place) => place.items.map(keyOf)));
  /** @type {Added[]} */
  const added = [];
  for (const place of fresh.places) {
    for (const item of place.items) {
      const key = keyOf(item);
      if (had.has(key) || (isText(item) && onlyData(item.name))) continue;
      had.add(key);
      added.push({
        page: place.page,
        place: placeName(place),
        what: item.to === undefined ? item.name : `${item.name} → ${item.to}`,
      });
    }
  }
  return { findings, same, added };
}

const ORDER = { gone: 0, moved: 1, reworded: 2 };
/** @type {Record<string, string>} */
const LABELS = { owner: "Owner", admin: "Admin", staff: "Crew" };

/**
 * The table the owner's rule asks for, as Markdown: gone first, then moved, then reworded. The same
 * finding for several roles and widths is one line; a sheet whose things all went the same way is one.
 * @param {{ role: string, width: number, comparison: Comparison }[]} parts
 * @param {{ live: string, fresh: string, note?: string }} names
 */
export function table(parts, names) {
  /** @type {Map<string, Finding & { who: Set<string> }>} */
  const lines = new Map();
  for (const { role, width, comparison } of parts) {
    for (const finding of comparison.findings) {
      const key = JSON.stringify([
        finding.status,
        finding.page,
        finding.place,
        finding.part,
        finding.what,
        finding.now,
        finding.beside ?? "",
      ]);
      const line = lines.get(key) ?? { ...finding, who: new Set() };
      line.who.add(`${role} ${width}`);
      lines.set(key, line);
    }
  }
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
        return `${LABELS[role]}${widths.length === 1 ? (widths[0] === "375" ? " (phone)" : " (laptop)") : ""}`;
      })
      .join(", ");
  };
  /** @type {Map<string, (Finding & { who: Set<string> })[]>} */
  const groups = new Map();
  for (const line of lines.values()) {
    const key = JSON.stringify([
      line.status,
      line.page,
      line.place,
      line.place === "" || line.status === "reworded"
        ? `${line.part}|${line.what}|${line.beside ?? ""}`
        : "",
      line.now,
      who(line.who),
    ]);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const sorted = [...groups.values()].sort((a, b) => {
    const [x, y] = [a[0], b[0]];
    if (!x || !y) return 0;
    return (
      ORDER[x.status] - ORDER[y.status] ||
      x.page.localeCompare(y.page) ||
      x.place.localeCompare(y.place) ||
      x.part.localeCompare(y.part) ||
      x.what.localeCompare(y.what)
    );
  });
  const cell = (/** @type {string} */ text) => text.replace(/\|/g, "\\|");
  const say = (/** @type {Finding} */ line) =>
    line.beside !== undefined
      ? `“${line.what}”, in the row that says “${line.beside}”`
      : `${line.kind === "text" || line.kind === "page" ? "" : `${line.kind} `}${line.kind === "page" ? line.what : `“${line.what}”`}`;
  const count = (/** @type {string} */ status) =>
    [...lines.values()].filter((line) => line.status === status).length;
  const out = [
    `# ${names.live} → ${names.fresh}`,
    "",
    ...(names.note ? [names.note, ""] : []),
    `**Gone ${count("gone")} · moved ${count("moved")} · reworded ${count("reworded")}** · the same ${parts.reduce((sum, part) => sum + part.comparison.same, 0)} (each role and width counted).`,
    "",
  ];
  const titles = { gone: "GONE", moved: "Moved", reworded: "Reworded" };
  for (const status of /** @type {const} */ (["gone", "moved", "reworded"])) {
    const part = sorted.filter((group) => group[0]?.status === status);
    if (part.length === 0) continue;
    out.push(
      `## ${titles[status]}`,
      "",
      "| Who | Page | Where on it | What | Now | Taps |",
      "|---|---|---|---|---|---|",
    );
    for (const group of part) {
      const line = group[0];
      if (!line) continue;
      const parts = [...new Set(group.map((each) => each.part))];
      const spot = [line.place, parts.length === 1 ? parts[0] : ""].filter(Boolean).join(" · ");
      out.push(
        `| ${who(line.who)} | ${cell(line.page)} | ${cell(spot)} | ${cell(group.map(say).join("; "))} | ${cell(line.now || "nowhere for this role")} | ${line.taps ?? ""} |`,
      );
    }
    out.push("");
  }
  const news = new Map();
  for (const { role, width, comparison } of parts) {
    for (const each of comparison.added) {
      const key = JSON.stringify([each.page, each.place, each.what]);
      news.set(key, { ...each, who: (news.get(key)?.who ?? new Set()).add(`${role} ${width}`) });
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
  return out.join("\n");
}
