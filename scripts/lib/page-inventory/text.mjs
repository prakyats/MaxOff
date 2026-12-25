// Page inventory: the saved inventory as a file a person can read and a pull request can show, line by
// line: what each page of a role has at one width. `fromText` reads back what `toText` wrote, all that
// the comparison needs. Pure (`tests/page-inventory.test.ts`).

/** @typedef {import("./walk.mjs").Inventory} Inventory */
/** @typedef {import("./walk.mjs").Place} Place */
/** @typedef {import("./walk.mjs").Item} Item */
/** @typedef {import("./walk.mjs").Row} Row */

const quoted = (/** @type {string} */ text) => `“${text}”`;
const inParts = (/** @type {string} */ text) =>
  [...text.matchAll(/“(.*?)”(?= › “| \+ “|$)/g)].map((match) => match[1] ?? "");

/**
 * @param {Pick<Inventory, "role" | "width" | "places">} inventory
 * @param {string} heading
 */
export function toText({ role, width, places }, heading) {
  const out = [`# ${role} ${width}`, `# ${heading}`];
  // Always in one order, so a page kept as it was doesn't move about in the file.
  const nameOf = (/** @type {Place} */ { page, opened }) => JSON.stringify([page, opened]);
  for (const place of [...places].sort((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1))) {
    const opened = place.opened.length > 0 ? ` › ${place.opened.map(quoted).join(" › ")}` : "";
    out.push("", `== ${place.page}${opened}`);
    if (place.address !== place.page) out.push(`address ${place.address}`);
    if (place.title) out.push(`title ${place.title}`);
    if (place.record !== undefined) out.push(`about ${place.record}`);
    /** @type {Map<string, string[]>} */
    const parts = new Map();
    for (const item of place.items) {
      const line = [
        `${item.kind} ${quoted(item.name)}`,
        item.to === undefined ? "" : `→ ${item.to}`,
        item.slot ? `[${item.slot}]` : "",
        item.of ? `of ${item.of}` : "",
        item.row ? "in a row" : "",
        item.heard ? "only heard" : "",
      ];
      const list = parts.get(item.part) ?? [];
      list.push(`  ${line.filter(Boolean).join(" ")}`);
      parts.set(item.part, list);
    }
    for (const row of place.rows) {
      const line = [
        `row ${row.about === undefined ? "" : `${row.about}: `}${row.says.map(quoted).join(" + ")}`,
        row.to ? `→ ${row.to}` : "",
        row.slot ? `[${row.slot}]` : "",
      ];
      const heard = (row.hears ?? []).map((fact) => `  heard in it ${quoted(fact)}`);
      const list = parts.get(row.part) ?? [];
      list.push(`  ${line.filter(Boolean).join(" ")}`, ...heard.map((fact) => `  ${fact}`));
      parts.set(row.part, list);
    }
    for (const [part, lines] of [...parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      out.push(...(part ? [`-- ${part}`] : []), ...lines);
  }
  return `${out.join("\n")}\n`;
}

const TAIL = /(?: → (\S+))?(?: \[([^\]]*)\])?(?: of (\S+))?( in a row)?( only heard)?$/;

/** @returns {Pick<Inventory, "role" | "width" | "places">} */
export function fromText(/** @type {string} */ text) {
  const lines = text.split("\n");
  const [, role = "", width = "0"] = /^# (\w+) (\d+)$/.exec(lines[0] ?? "") ?? [];
  /** @type {Place[]} */
  const places = [];
  /** @type {Place | null} */
  let place = null;
  let part = "";
  for (const line of lines) {
    if (line.startsWith("== ")) {
      const rest = line.slice(3);
      const at = rest.indexOf(" › “");
      const page = at < 0 ? rest : rest.slice(0, at);
      const opened = at < 0 ? [] : inParts(rest.slice(at + 3));
      place = { page, address: page, opened, title: "", items: [], rows: [], lines: {} };
      places.push(place);
      part = "";
      continue;
    }
    if (!place) continue;
    if (line.startsWith("address ")) place.address = line.slice(8);
    else if (line.startsWith("title ")) place.title = line.slice(6);
    else if (line.startsWith("about ")) place.record = line.slice(6);
    else if (line.startsWith("-- ")) part = line.slice(3);
    else if (line.startsWith("    heard in it ")) {
      const row = place.rows.at(-1);
      if (row) row.hears = [...(row.hears ?? []), ...inParts(line.slice(16))];
    } else if (line.startsWith("  ")) {
      const end = line.lastIndexOf("”") + 1;
      const [, kind = "", about, said = ""] =
        /^ {2}(\w+) (?:([^“]+): )?(“.*)$/.exec(line.slice(0, end)) ?? [];
      const [, to, slot = "", of, row, heard] = TAIL.exec(line.slice(end)) ?? [];
      if (kind === "row") {
        place.rows.push({
          part,
          to: to ?? "",
          slot,
          says: inParts(said),
          ...(about === undefined ? {} : { about }),
        });
        if (about !== undefined) {
          place.whose ??= {};
          (place.whose[part] ??= []).push([about]);
        }
        continue;
      }
      place.items.push({
        kind,
        name: said.slice(1, -1),
        ...(to === undefined ? {} : { to }),
        part,
        slot,
        ...(of === undefined ? {} : { of }),
        ...(row ? { row: /** @type {const} */ (true) } : {}),
        ...(heard ? { heard: /** @type {const} */ (true) } : {}),
      });
    }
  }
  return { role, width: Number(width), places };
}

/**
 * The removals the owner has said yes to: one a line, "date | who | page | what | the owner's words".
 * `who` is owner, admin, crew or all; `what` as the test says it. Lines without a date are notes.
 * @returns {{ date: string, who: string, page: string, what: string, words: string }[]}
 */
export function approvedRemovals(/** @type {string} */ text) {
  return text.split("\n").flatMap((line, index) => {
    if (!/^\d{4}-\d{2}-\d{2}\b/.test(line)) return [];
    const [date = "", who = "", page = "", what = "", ...words] = line
      .split(" | ")
      .map((cell) => cell.trim());
    const said = words.join(" | ");
    if (!who || !page || !what || !said)
      throw new Error(`removed with approval, line ${index + 1}: date | who | page | what | words`);
    return [{ date, who, page, what, words: said }];
  });
}
