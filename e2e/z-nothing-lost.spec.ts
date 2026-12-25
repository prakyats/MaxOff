import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { expect, test } from "./fixtures";

import { compare, type Finding } from "../scripts/lib/page-inventory/compare.mjs";
import { startLock } from "../scripts/lib/page-inventory/lock.mjs";
import { namesOf } from "../scripts/lib/page-inventory/names.mjs";
import { openerCheck, provedOpeners } from "../scripts/lib/page-inventory/openers.mjs";
import { inMotion, KEPT, pagesFor, ROLES, WIDTHS } from "../scripts/lib/page-inventory/routes.mjs";
import { makeRows } from "../scripts/lib/page-inventory/rows.mjs";
import { istDay, now as clock, scheduledJobs } from "../scripts/lib/page-inventory/stack.mjs";
import { makeStudio } from "../scripts/lib/page-inventory/studio.mjs";
import { approvedRemovals, fromText, toText } from "../scripts/lib/page-inventory/text.mjs";
import { startWalk } from "../scripts/lib/page-inventory/walk.mjs";
import { wordsReader } from "../scripts/lib/page-inventory/words.mjs";

/**
 * Nothing lost (owner, 23 Dec 2026: "whatever content, tabs, button, features … don't remove anything
 * explicitly without asking me"). What each role finds on MaxOff's pages is kept in `e2e/inventory/`,
 * one file a role and width. This reads the pages again and fails when something is gone that
 * `removed-with-approval.txt` does not name with the date and the owner's words. Something new, moved or
 * in other words only needs the file made again (`pnpm inventory`). Two whole builds, every button
 * pressed, are compared by `scripts/page-inventory.sh` (docs/runbooks/page-inventory.md).
 *
 * The rows live in a studio of their own, a second organisation, so nothing the other specs left shows
 * on its pages. With a second one there the history can no longer guess whose a service write is, so
 * this file is the **last** of the last project (its name, `NOTHING_LOST_SPECS` in
 * playwright.config.ts), and a database it ran on is reset before the suite runs there again.
 */
test.describe.configure({ mode: "serial" });
// It says in words what is gone; a recording of every page would take a third of its time.
test.use({ trace: "off" });

const FOLDER = "e2e/inventory";
const APPROVED = `${FOLDER}/removed-with-approval.txt`;
/** `pnpm inventory`: the files are written, unless something is gone without a yes. */
const WRITE = process.env.INVENTORY === "write";
/** Pages of a role read in one test, so each stays well inside a test's time. */
const AT_ONCE = 5;
const LABELS = { owner: "owner", admin: "admin", staff: "crew" } as const;

type Walk = Awaited<ReturnType<typeof startWalk>>;
type Reader = { role: (typeof ROLES)[number]; walk: Walk };
const readers: Reader[] = [];
let ids: Record<string, string> = {};
let unlock = async () => {};

/** What the local stack signs its tokens with: a throwaway, printed by `supabase status`. */
function localSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const status = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return /^JWT_SECRET="?([^"\n]+)/m.exec(status)?.[1] ?? "";
}

test.afterAll(async () => {
  for (const { walk } of readers) await walk.close();
  await unlock();
  scheduledJobs(true);
});

test("a studio of its own, and its people signed in", async ({ browser, baseURL }) => {
  const app = baseURL ?? "";
  scheduledJobs(false);
  const studio = await makeStudio({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    publishable: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    secret: process.env.SUPABASE_SECRET_KEY ?? "",
    jwt: localSecret(),
  });
  await makeRows(studio);
  ids = {
    ...studio.ids,
    today: istDay(),
    yesterday: istDay(-1),
    weeksAgo: istDay(-48),
    lastMonth: istDay(-Number(istDay().slice(8))).slice(0, 7),
  };
  const lock = await startLock(app);
  unlock = lock.close;
  const words = wordsReader(await namesOf(studio));
  const canOpen = openerCheck(provedOpeners(process.cwd()));
  const walks = await Promise.all(
    ROLES.map((role) =>
      startWalk({
        browser,
        app,
        base: lock.base,
        role,
        width: WIDTHS[0],
        narrow: WIDTHS[1],
        person: studio.people[role],
        words,
        canOpen,
        tabs: 1,
        follow: false,
        // Of what a press opens only the menus, one for each kind of line: the whole comparison opens the rest.
        menus: true,
        kinds: Infinity,
        deepest: 1,
        // Half a test's time: a page that gets stuck is named, and the others are still read.
        within: 15_000,
      }),
    ),
  );
  readers.push(...ROLES.map((role, index) => ({ role, walk: walks[index]! })));
});

const most = Math.max(
  ...ROLES.map((role) => KEPT.filter(([, roles]) => roles.includes(role)).length),
);
for (let from = 0; from < most; from += AT_ONCE) {
  test(`the pages, from the ${from + 1}. on`, async () => {
    await Promise.all(
      readers.map(({ role, walk }) =>
        walk.read(pagesFor(role, ids, KEPT).slice(from, from + AT_ONCE)),
      ),
    );
  });
}

test("nothing is gone without the owner's yes", () => {
  // Every role's and width's, so one run says it all.
  const wrong: string[] = [];
  const gone: string[] = [];
  const changed: string[] = [];
  const written: [string, string][] = [];
  // Pages whose words follow the month or the hour: told, not judged, and their lists stay as they were.
  const later: string[] = [];
  const moving = inMotion(istDay(), new Date(clock().getTime() + 330 * 60_000).getUTCHours());
  const removals = approvedRemovals(readFileSync(APPROVED, "utf8"));
  // What the reading left closed, so nobody takes it for read.
  const closed: string[] = [];
  for (const { role, walk } of readers) {
    const who = LABELS[role];
    // A page this role is sent away from is on no list; once it was on one, it is gone.
    const { warnings, notOpened } = walk.found();
    closed.push(...notOpened.map((what) => `${who}, ${what}`));
    wrong.push(
      ...warnings
        .filter((warning) => !warning.includes(": answered with /"))
        .map((warning) => `${who}, ${warning}`),
    );
    for (const width of WIDTHS) {
      const now = walk.found(width);
      const file = `${FOLDER}/${who}-${width}.txt`;
      const kept = existsSync(file) ? fromText(readFileSync(file, "utf8")) : { places: [] };
      const { findings, added, here } = compare({ ...now, ...kept, role, width }, now);
      const allowed = ({ page, what }: Finding) =>
        removals.some(
          (yes) => (yes.who === "all" || yes.who === who) && yes.page === page && yes.what === what,
        );
      for (const each of findings) {
        const lost =
          each.status === "gone" ||
          each.status === "unseen" ||
          // Another page had it all along: from this one it is gone.
          each.left === true ||
          (each.status === "line" && each.now === "");
        // A list in another order may fold away another line of it: still there, one tap further.
        if (each.status === "line" && !lost) continue;
        const spot = [each.place, each.part].filter(Boolean).join(", ") || "the page itself";
        if (moving(each.page))
          later.push(`${who} ${width}, ${each.page}: ${each.what} is ${lost ? "gone" : each.now}`);
        else if (!lost)
          changed.push(`${who} ${width}, ${each.page}: ${each.what} is now ${each.now}`);
        else if (!allowed(each))
          gone.push(
            `${istDay()} | ${who} | ${each.page} | ${each.what} | (the owner's words) (${width} px, stood in ${spot}${each.left ? `; still on ${each.now}` : ""})`,
          );
      }
      // Words another page says already are new here as well: a list without them would not miss them.
      for (const { page, what } of [...added, ...here])
        (moving(page) ? later : changed).push(`${who} ${width}, ${page}: new: ${what}`);
      const kinds = new Set(kept.places.map(({ page }) => page));
      const places = [
        ...now.places.filter(({ page }) => !(moving(page) && kinds.has(page))),
        ...kept.places.filter(({ page }) => moving(page)),
      ];
      written.push([
        file,
        toText({ ...now, places }, "What this role finds on each page (`pnpm inventory`)."),
      ]);
    }
  }
  // A menu or a folded part the source does not prove safe to press: said in the run's own words.
  if (closed.length > 0)
    process.stdout.write(
      `\nNot opened, so not read:\n${closed.map((what) => `  ${what}\n`).join("")}`,
    );
  if (later.length > 0)
    test.info().annotations.push({
      type: "not judged at this hour or on this day of the month",
      description: later.join("\n"),
    });
  expect.soft(wrong, "every page answered and came to rest").toEqual([]);
  expect
    .soft(gone, `gone. Put it back, or with the owner's yes a line each in ${APPROVED}`)
    .toEqual([]);
  if (WRITE) {
    if (wrong.length + gone.length > 0) return;
    for (const [file, text] of written) writeFileSync(file, text);
  } else
    expect(changed, "nothing lost, but the lists are out of date: run `pnpm inventory`").toEqual(
      [],
    );
});
