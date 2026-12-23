#!/usr/bin/env node
// "Nothing lost" (owner, 23 Dec 2026): lists every button, link, tab, menu item, column and figure of
// every page, for each role at laptop and phone width, and compares two builds, so a redesign can't
// drop anything without the owner's yes. How it works and how to run it: docs/runbooks/page-inventory.md.
//
//   node scripts/page-inventory.mjs rows [--scene <name>]         # make the rows (local database)
//   node scripts/page-inventory.mjs read --base http://localhost:3201 --source <checkout> --out <folder>
//        [--scene <name>] [--role owner,admin,staff] [--width 1280,375] [--only <regex>] [--tabs 2]
//   node scripts/page-inventory.mjs compare --live <folder> --new <folder> [--out table.md]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { chromium } from "@playwright/test";

import { compare, table } from "./lib/page-inventory/compare.mjs";
import { startLock } from "./lib/page-inventory/lock.mjs";
import { openerCheck, provedOpeners, routesOf } from "./lib/page-inventory/openers.mjs";
import { pagesFor, PAGES, ROLES, WIDTHS } from "./lib/page-inventory/routes.mjs";
import { makeRows } from "./lib/page-inventory/rows.mjs";
import { SCENES } from "./lib/page-inventory/scenes.mjs";
import { api, istDay, PEOPLE } from "./lib/page-inventory/stack.mjs";
import { walk } from "./lib/page-inventory/walk.mjs";
import { wordsReader } from "./lib/page-inventory/words.mjs";

/** @typedef {import("./lib/page-inventory/walk.mjs").Inventory} Inventory */

/** @type {Record<string, string>} */
const args = {};
const [mode, ...rest] = process.argv.slice(2);
for (let i = 0; i < rest.length; i += 2) {
  const key = rest[i];
  const value = rest[i + 1];
  if (!key?.startsWith("--") || value === undefined) throw new Error(`bad argument ${key}`);
  args[key.slice(2)] = value;
}
const say = (/** @type {string} */ line) => process.stdout.write(`${line}\n`);

const stack = {
  url: process.env.API_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  publishable:
    process.env.PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  secret: process.env.SECRET_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "",
};

const idsFile = args.ids ?? "page-inventory-ids.json";
const scene = args.scene === undefined ? null : SCENES[args.scene];
if (scene === undefined) {
  throw new Error(`no scene ${args.scene}: ${Object.keys(SCENES).join(" | ")}`);
}

if (mode === "rows") {
  if (scene) {
    await scene.change?.(api(stack), scene.before ? {} : JSON.parse(readFileSync(idsFile, "utf8")));
  } else {
    const ids = await makeRows(stack, { log: (line) => say(`  ${line}`) });
    writeFileSync(args.out ?? idsFile, `${JSON.stringify(ids, null, 2)}\n`);
  }
} else if (mode === "read") {
  const { base, source, out } = args;
  if (!base || !source || !out) throw new Error("read needs --base, --source and --out");
  const lastMonth = `${istDay().slice(0, 8)}01`;
  const ids = {
    ...(scene?.before ? {} : JSON.parse(readFileSync(idsFile, "utf8"))),
    yesterday: istDay(-1),
    lastMonth: new Date(Date.parse(lastMonth) - 86_400_000).toISOString().slice(0, 7),
  };
  const started = performance.now();
  const canOpen = openerCheck(provedOpeners(source));
  const words = wordsReader(await namesOf());
  const roles = (args.role ?? ROLES.join(","))
    .split(",")
    .filter((role) => !scene || scene.roles.includes(role));
  const widths = (args.width ?? WIDTHS.join(",")).split(",").map(Number);
  mkdirSync(out, { recursive: true });
  const listed = new Set(PAGES.map(([path]) => path.replace(/\?.*/, "").replace(/:\w+/g, "[id]")));
  const missing = routesOf(source).filter(
    (route) =>
      !listed.has(route.replace(/\[\w+\]/g, "[id]")) &&
      !/^\/($|login|forgot|set-password|auth|offline|upload|forbidden|open|\[\.\.\.)/.test(route),
  );
  if (missing.length > 0) say(`Pages on nobody's list: ${missing.join(", ")}`);
  const browser = await chromium.launch();
  const lock = await startLock(base);
  try {
    await Promise.all(
      roles.flatMap((role) =>
        widths.map(async (width) => {
          const known = /** @type {"owner" | "admin" | "staff"} */ (role);
          const inventory = await walk({
            browser,
            app: base,
            base: lock.base,
            role,
            width,
            person: PEOPLE[known],
            pages: scene
              ? pagesFor(known, ids, (page) => scene.pages.test(page))
              : pagesFor(known, ids),
            words,
            canOpen,
            // The Owner and the Admins have twice the Crew's pages.
            tabs: Number(args.tabs ?? (role === "staff" ? 1 : 2)),
            only: args.only ? new RegExp(args.only) : null,
            follow: args.follow !== "no" && !scene,
            log: args.log === "yes" ? say : () => {},
          });
          if (args.scene) {
            // The same page on another day: a place of its own, and the frame is the one known.
            inventory.places = inventory.places
              .filter(({ page }) => page !== "every page")
              .map((place) => ({ ...place, page: `${place.page} (${args.scene})` }));
          }
          writeFileSync(
            join(
              out,
              `${role}-${width}${args.scene ? `.${args.scene.replace(/ /g, "-")}` : ""}.json`,
            ),
            `${JSON.stringify(inventory, null, 1)}\n`,
          );
          say(
            `${role} ${width}: ${inventory.places.length} places, ${inventory.places.reduce((sum, place) => sum + place.items.length, 0)} things, ` +
              `${inventory.presses} presses, ${inventory.stopped.length} stopped, ${inventory.warnings.length} warnings, ${Math.round((performance.now() - started) / 1000)} s`,
          );
        }),
      ),
    );
  } finally {
    await browser.close();
    await lock.close();
  }
  if (lock.refused.length > 0) say(`Refused by the lock: ${[...new Set(lock.refused)].join(", ")}`);
} else if (mode === "compare") {
  const { live, new: fresh, out } = args;
  if (!live || !fresh) throw new Error("compare needs --live and --new");
  /** One role at one width, its scenes among its pages. @returns {Inventory | null} */
  const inventoryOf = (/** @type {string} */ folder, /** @type {string} */ name) => {
    const all = readdirSync(folder)
      .filter((file) => file === `${name}.json` || file.startsWith(`${name}.`))
      .sort((a, b) => a.length - b.length)
      .map(
        (file) => /** @type {Inventory} */ (JSON.parse(readFileSync(join(folder, file), "utf8"))),
      );
    const [first] = all;
    return first
      ? {
          ...first,
          places: all.flatMap(({ places }) => places),
          notOpened: [...new Set(all.flatMap(({ notOpened }) => notOpened))].sort(),
        }
      : null;
  };
  /** @type {Parameters<typeof table>[0]} */
  const parts = [];
  for (const role of ROLES) {
    for (const width of WIDTHS) {
      const before = inventoryOf(live, `${role}-${width}`);
      const after = inventoryOf(fresh, `${role}-${width}`);
      if (!before || !after) continue;
      parts.push({
        role,
        width,
        comparison: compare(before, after),
        closed: before.notOpened,
      });
    }
  }
  const text = table(parts, {
    live: args.liveName ?? basename(live),
    fresh: args.newName ?? basename(fresh),
  });
  if (out) writeFileSync(out, `${text}\n`);
  else say(text);
  const gone = parts.reduce(
    (sum, part) =>
      sum + part.comparison.findings.filter((finding) => finding.status === "gone").length,
    0,
  );
  say(`${parts.length} readings compared, ${gone} gone`);
} else {
  throw new Error("usage: page-inventory.mjs rows | read | compare …");
}

/** Every name in the database that a page may print, with the word that stands for it. */
async function namesOf() {
  const db = api(stack);
  /** @type {[string, string][]} */
  const names = [];
  const add = (
    /** @type {any[]} */ rows,
    /** @type {string} */ column,
    /** @type {string} */ placeholder,
  ) => {
    for (const row of rows)
      if (typeof row[column] === "string") names.push([row[column], placeholder]);
  };
  const all = async (/** @type {string} */ path) => {
    /** @type {any[]} */
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const page = await db.select(`${path}&limit=1000&offset=${from}`);
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  };
  add(await all("members?select=full_name"), "full_name", "{person}");
  add(await all("clients?select=name"), "name", "{client}");
  add(await all("clients?select=legal_name"), "legal_name", "{client}");
  add(await all("client_contacts?select=name"), "name", "{contact}");
  add(await all("projects?select=name"), "name", "{project}");
  add(await all("project_items?select=title&title=not.like.Reel*"), "title", "{deliverable}");
  add(await all("tasks?select=title&title=not.like.Measure*"), "title", "{task}");
  add(await all("task_requests?select=title"), "title", "{task}");
  add(await all("project_templates?select=name"), "name", "{template}");
  add(await all("tasks?select=location&location=not.is.null"), "location", "{place}");
  add(await all("task_stages?select=name"), "name", "{stage}");
  add(await all("project_item_stage_list?select=name"), "name", "{stage}");
  return names;
}
