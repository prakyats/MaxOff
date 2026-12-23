import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { expect, test } from "./fixtures";

import { compare, type Finding } from "../scripts/lib/page-inventory/compare.mjs";
import { startLock } from "../scripts/lib/page-inventory/lock.mjs";
import { namesOf } from "../scripts/lib/page-inventory/names.mjs";
import { openerCheck, provedOpeners } from "../scripts/lib/page-inventory/openers.mjs";
import { KEPT, pagesFor, ROLES, WIDTHS } from "../scripts/lib/page-inventory/routes.mjs";
import { makeRows } from "../scripts/lib/page-inventory/rows.mjs";
import { istDay } from "../scripts/lib/page-inventory/stack.mjs";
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

const FOLDER = "e2e/inventory";
const APPROVED = `${FOLDER}/removed-with-approval.txt`;
/** `pnpm inventory`: the files are written, unless something is gone without a yes. */
const WRITE = process.env.INVENTORY === "write";
/** Pages of a role read in one test, so each stays well inside a test's time. */
const AT_ONCE = 5;
const LABELS = { owner: "owner", admin: "admin", staff: "crew" } as const;

type Walk = Awaited<ReturnType<typeof startWalk>>;
type Reader = { role: (typeof ROLES)[number]; width: (typeof WIDTHS)[number]; walk: Walk };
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
});

test("a studio of its own, and its people signed in", async ({ browser, baseURL }) => {
  const app = baseURL ?? "";
  const studio = await makeStudio({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    publishable: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    secret: process.env.SUPABASE_SECRET_KEY ?? "",
    jwt: localSecret(),
  });
  await makeRows(studio);
  ids = {
    ...studio.ids,
    yesterday: istDay(-1),
    lastMonth: istDay(-Number(istDay().slice(8))).slice(0, 7),
  };
  const lock = await startLock(app);
  unlock = lock.close;
  const words = wordsReader(await namesOf(studio));
  const canOpen = openerCheck(provedOpeners(process.cwd()));
  for (const width of WIDTHS) {
    const walks = await Promise.all(
      ROLES.map((role) =>
        startWalk({
          browser,
          app,
          base: lock.base,
          role,
          width,
          person: studio.people[role],
          words,
          canOpen,
          tabs: 1,
          follow: false,
          sure: 1,
        }),
      ),
    );
    readers.push(...ROLES.map((role, index) => ({ role, width, walk: walks[index]! })));
  }
});

for (const width of WIDTHS) {
  const most = Math.max(
    ...ROLES.map((role) => KEPT.filter(([, roles]) => roles.includes(role)).length),
  );
  for (let from = 0; from < most; from += AT_ONCE) {
    test(`the pages at ${width} px, from the ${from + 1}. on`, async () => {
      await Promise.all(
        readers
          .filter((reader) => reader.width === width)
          .map(({ role, walk }) =>
            walk.read(pagesFor(role, ids, KEPT).slice(from, from + AT_ONCE)),
          ),
      );
    });
  }
}

for (const width of WIDTHS) {
  for (const role of ROLES) {
    test(`${LABELS[role]}, ${width} px: nothing is gone without the owner's yes`, async () => {
      const reader = readers.find((each) => each.role === role && each.width === width);
      const now = reader!.walk.found();
      expect(now.warnings, "every page answered and came to rest").toEqual([]);
      const file = `${FOLDER}/${LABELS[role]}-${width}.txt`;
      const kept = existsSync(file) ? fromText(readFileSync(file, "utf8")) : { places: [] };
      const { findings, added } = compare({ ...now, ...kept, role, width }, now);
      const yes = approvedRemovals(readFileSync(APPROVED, "utf8")).filter(
        ({ who }) => who === "all" || who === LABELS[role],
      );
      const allowed = ({ page, what }: Finding) =>
        yes.some((removal) => removal.page === page && removal.what === what);
      const gone = findings
        .filter((each) => (each.status === "gone" || each.status === "unseen") && !allowed(each))
        .map(
          ({ page, place, part, what }) =>
            `${istDay()} | ${LABELS[role]} | ${page} | ${what} | (his words) (stood in ${[place, part].filter(Boolean).join(", ") || "the page itself"})`,
        );
      expect(gone, `gone. Put it back, or with the owner's yes a line each in ${APPROVED}`).toEqual(
        [],
      );
      if (WRITE) {
        writeFileSync(file, toText(now, "What this role finds on each page (`pnpm inventory`)."));
        return;
      }
      const changed = [
        ...findings
          .filter((each) => each.status !== "gone" && each.status !== "unseen")
          .map(({ page, what, now: where }) => `${page}: ${what} is now ${where}`),
        ...added.map(({ page, what }) => `${page}: new: ${what}`),
      ];
      expect(changed, `nothing lost, but ${file} is out of date: run \`pnpm inventory\``).toEqual(
        [],
      );
    });
  }
}
