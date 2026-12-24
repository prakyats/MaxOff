#!/usr/bin/env node
// "Nothing lost" (owner, 23 Dec 2026): lists every button, link, tab, menu item, column and figure of
// every page, for each role at laptop and phone width, and compares two builds, so a redesign can't
// drop anything without the owner's yes. How it works and how to run it: docs/runbooks/page-inventory.md.
//
//   node scripts/page-inventory.mjs studio --studio studio.json   # an organisation of its own (local)
//   node scripts/page-inventory.mjs rows --studio studio.json [--scene <name>]             # its rows
//   node scripts/page-inventory.mjs read --studio studio.json --base http://localhost:3201 \
//        --source <checkout> --out <folder> [--scene <name>] [--role owner,admin,staff]
//        [--also "<page>=<role>,<role>;…"]
//        [--width 1280,375] [--only <regex>] [--tabs 2] [--cookies "maxoff-sidebar=rail"]
//   node scripts/page-inventory.mjs compare --live <folder> --new <folder> [--out table.md]
//   node scripts/page-inventory.mjs save      # `pnpm inventory`: writes e2e/inventory/ from this checkout
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { chromium } from "@playwright/test";

import { compare, table } from "./lib/page-inventory/compare.mjs";
import { startLock } from "./lib/page-inventory/lock.mjs";
import { namesOf } from "./lib/page-inventory/names.mjs";
import { openerCheck, provedOpeners, routesOf } from "./lib/page-inventory/openers.mjs";
import { NOT_LISTED, pagesFor, PAGES, ROLES, WIDTHS } from "./lib/page-inventory/routes.mjs";
import { makeRows } from "./lib/page-inventory/rows.mjs";
import { SCENES } from "./lib/page-inventory/scenes.mjs";
import { istDay } from "./lib/page-inventory/stack.mjs";
import { makeStudio, studioApi } from "./lib/page-inventory/studio.mjs";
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
  jwt: process.env.JWT_SECRET ?? "",
};

const file = args.studio ?? "page-inventory-studio.json";
/** A page of the reading that did not answer: its words are not gone, they were never seen. */
const isBroken = (/** @type {string} */ warning) => /: answered with 5\d\d$/.test(warning);
const scene = args.scene === undefined ? null : SCENES[args.scene];
if (scene === undefined) {
  throw new Error(`no scene ${args.scene}: ${Object.keys(SCENES).join(" | ")}`);
}
/** The studio as it was saved. @returns {import("./lib/page-inventory/studio.mjs").Studio} */
const savedStudio = () => {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  return { ...saved, db: studioApi(stack, saved.ids) };
};
const save = (/** @type {import("./lib/page-inventory/studio.mjs").Studio} */ studio) =>
  writeFileSync(file, `${JSON.stringify({ ...studio, db: undefined }, null, 2)}\n`);

if (mode === "studio") {
  save(await makeStudio(stack));
} else if (mode === "rows") {
  const studio = savedStudio();
  if (scene) await scene.change?.(studio);
  else await makeRows(studio, { log: (line) => say(`  ${line}`) });
  save(studio);
} else if (mode === "read") {
  const { base, source, out } = args;
  if (!base || !source || !out) throw new Error("read needs --base, --source and --out");
  const studio = savedStudio();
  const lastMonth = `${istDay().slice(0, 8)}01`;
  const ids = {
    ...studio.ids,
    yesterday: istDay(-1),
    lastMonth: new Date(Date.parse(lastMonth) - 86_400_000).toISOString().slice(0, 7),
  };
  const started = performance.now();
  const canOpen = openerCheck(provedOpeners(source));
  const words = wordsReader(await namesOf(studio));
  const roles = (args.role ?? ROLES.join(","))
    .split(",")
    .filter((role) => !scene || scene.roles.includes(role));
  const widths = (args.width ?? WIDTHS.join(",")).split(",").map(Number);
  mkdirSync(out, { recursive: true });
  let broken = 0;
  let opened = 0;
  // Pages only one of the two builds has: --also "/clients/:client/about=owner,admin;/x=staff".
  const every = [
    ...PAGES,
    ...(args.also ?? "")
      .split(";")
      .filter(Boolean)
      .map((each) => {
        const [page = "", roles = ""] = each.split("=");
        return /** @type {typeof PAGES[number]} */ ([page, roles.split(",")]);
      }),
  ];
  const listed = new Set(every.map(([path]) => path.replace(/\?.*/, "").replace(/:\w+/g, "[id]")));
  const missing = routesOf(source).filter(
    (route) => !listed.has(route.replace(/\[\w+\]/g, "[id]")) && !NOT_LISTED.test(route),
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
            person: studio.people[known],
            pages: scene
              ? pagesFor(
                  known,
                  ids,
                  every.filter(([page]) => scene.pages.test(page)),
                )
              : pagesFor(known, ids, every),
            words,
            canOpen,
            // Each as many as its share of the pages, so all three are done at about the same time.
            tabs: Number(args.tabs ?? { owner: 3, admin: 2, staff: 1 }[known]),
            only: args.only ? new RegExp(args.only) : null,
            follow: args.follow !== "no" && !scene,
            // What the device remembers: --cookies "maxoff-sidebar=rail", the laptop's narrow menu.
            cookies: Object.fromEntries(
              (args.cookies ?? "")
                .split(";")
                .filter(Boolean)
                .map((each) => each.split("=")),
            ),
            log: args.log === "yes" ? say : () => {},
          });
          if (args.scene) {
            // The same page on another day: a place of its own, and the frame is the one known.
            inventory.places = inventory.places
              .filter(({ page }) => page !== "every page")
              .map((place) => ({ ...place, page: `${place.page} (${args.scene})` }));
          }
          broken += inventory.warnings.filter(isBroken).length;
          opened += inventory.places.length;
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
  if (broken > 0) {
    // The database or the server went away: what is missing here is missing from the reading.
    say(`Not a reading: ${broken} pages answered with an error (their names are in "warnings").`);
    process.exitCode = 1;
  }
  if (args.only && opened === 0) {
    say(`Not a reading: no page is called ${args.only}.`);
    process.exitCode = 1;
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
    const failed = all.flatMap(({ warnings }) => warnings.filter(isBroken));
    if (failed.length > 0 && args.anyway !== "yes")
      throw new Error(
        `${folder} ${name} is not a whole reading (--anyway yes compares it all the same): ${failed.slice(0, 5).join("; ")}`,
      );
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
} else if (mode === "save") {
  // The permanent test itself, told to write: what is gone without a yes still stops it.
  const { status } = spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "z-nothing-lost", "--project=working-hours-430", "--no-deps"],
    { stdio: "inherit", shell: true, env: { ...process.env, INVENTORY: "write" } },
  );
  process.exitCode = status ?? 1;
} else {
  throw new Error("usage: page-inventory.mjs studio | rows | read | compare | save …");
}
