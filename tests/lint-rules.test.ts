import { readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/**
 * Proves the architecture rules in `eslint.config.mjs` (ARCHITECTURE §3.1, ADR-0011,
 * CLAUDE.md rules 2 and 3, the overlay rule of §14.1 and the design tokens of docs/DESIGN.md §8). Each fixture under `tests/lint-fixtures/src` mirrors a real path,
 * so it is classified exactly like `src/`. `denied-*` files must trip the listed rules and
 * nothing else; every other fixture must lint clean. The folder is in ESLint's global ignores,
 * so `pnpm lint` never fails on it: only this test looks at it.
 */
const ROOT = process.cwd();
const FIXTURES = join(ROOT, "tests", "lint-fixtures", "src");

const BOUNDARIES = "boundaries/dependencies";
const IMPORTS = "@typescript-eslint/no-restricted-imports";
const GLOBALS = "no-restricted-globals";
const SYNTAX = "no-restricted-syntax";
const BACKGROUND_ACTION = "maxoff/no-background-action";
const ANSWERED_ACTION = "maxoff/answered-action";
const OWN_REREAD = "maxoff/own-reread";
const DESIGN_TOKENS = "maxoff/design-tokens";

const EXPECTED: Record<string, readonly string[]> = {
  // app (and files directly under src/) → core and module index.ts only
  "app/denied-module-internal.ts": [BOUNDARIES],
  "app/denied-module-permissions.ts": [BOUNDARIES],
  // ...plus one client component file at a time from components/ (task 2.8), nothing else
  "app/denied-module-domain.ts": [BOUNDARIES],
  "app/denied-module-actions.ts": [BOUNDARIES],
  "modules/leave/components/denied-cross-components.ts": [BOUNDARIES],
  "app/denied-db.ts": [BOUNDARIES],
  "app/api/cron/denied-service.ts": [BOUNDARIES],
  // 3c.1: only core/db/health.ts is reachable from app (app/api/health/allowed-health.ts)
  "app/api/health/denied-service.ts": [BOUNDARIES],
  "denied-root-db.ts": [BOUNDARIES],
  // core never imports modules; only the listed core areas hold a database client
  "core/ui/denied-module.ts": [BOUNDARIES],
  "core/errors/denied-db.ts": [BOUNDARIES],
  // modules reach each other through index.ts; only data/ touches the database
  "modules/tasks/denied-index-type-cross.ts": [BOUNDARIES],
  "modules/tasks/actions/denied-cross-internal.ts": [BOUNDARIES],
  "modules/tasks/actions/denied-db.ts": [BOUNDARIES],
  "modules/tasks/actions/denied-supabase.ts": [IMPORTS],
  "modules/tasks/tests/denied-cross-internal.ts": [BOUNDARIES],
  "modules/tasks/tests/denied-db.ts": [BOUNDARIES],
  // money relations are named only inside modules/revenue
  "modules/tasks/components/denied-money.ts": [SYNTAX],
  "modules/tasks/components/denied-money-template.ts": [SYNTAX],
  "modules/tasks/components/denied-money-embedded.ts": [SYNTAX],
  "modules/tasks/components/denied-money-advances.ts": [SYNTAX],
  "modules/tasks/components/denied-money-item-values.ts": [SYNTAX],
  // ...the two later views and every money function too (9.2 review)
  "modules/tasks/components/denied-money-project-lines.ts": [SYNTAX],
  "modules/tasks/components/denied-money-advances-view.ts": [SYNTAX],
  "modules/tasks/components/denied-money-function-read.ts": [SYNTAX],
  "modules/tasks/components/denied-money-function-path.ts": [SYNTAX],
  "modules/tasks/components/denied-money-functions.ts": [SYNTAX],
  "modules/tasks/components/denied-money-app-functions.ts": [SYNTAX],
  // ...and the month close's snapshot (v3.5; ADR-0007 amendment 2026-11-25)
  "modules/tasks/components/denied-money-month-snapshots.ts": [SYNTAX],
  "modules/reports/data/denied-money-month-snapshots.ts": [SYNTAX],
  "modules/tasks/components/denied-money-month-close.ts": [SYNTAX],
  "modules/tasks/components/denied-money-month-correct.ts": [SYNTAX],
  "modules/tasks/components/denied-money-month-reminder.ts": [SYNTAX],
  "modules/tasks/components/denied-money-v25-functions.ts": [SYNTAX],
  // expense claims are named only inside modules/expenses (ADR-0007 amendment)
  "modules/tasks/components/denied-expense.ts": [SYNTAX],
  // domain is platform-free (ADR-0011)
  "modules/tasks/domain/denied-react.ts": [IMPORTS],
  "modules/tasks/domain/denied-next.ts": [IMPORTS],
  "modules/tasks/domain/denied-server-only.ts": [IMPORTS],
  "modules/tasks/domain/denied-supabase.ts": [IMPORTS],
  "modules/tasks/domain/denied-dom-global.ts": [GLOBALS],
  "modules/tasks/domain/denied-core-ui.ts": [BOUNDARIES],
  "modules/tasks/domain/denied-db.ts": [BOUNDARIES],
  // overlays come from core/ui/primitives, whose roots register with the back controller
  "modules/tasks/components/denied-radix.ts": [IMPORTS],
  "modules/tasks/components/denied-radix-scoped.ts": [IMPORTS],
  "core/ui/denied-radix.ts": [IMPORTS],
  "modules/tasks/data/denied-radix.ts": [IMPORTS],
  "modules/tasks/domain/denied-radix.ts": [IMPORTS],
  // the action colour rule: buttons get colour from a variant, not classes (outside primitives)
  // (a colour class is also a raw colour: docs/DESIGN.md §8)
  "modules/tasks/components/denied-button-colour.tsx": [SYNTAX, DESIGN_TOKENS],
  "modules/tasks/components/denied-button-hex.tsx": [SYNTAX, DESIGN_TOKENS],
  // the design tokens and nothing else (docs/DESIGN.md §8): colours, type, radii, shadows
  "modules/tasks/components/denied-design-palette.tsx": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-hex.ts": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-colour-function.ts": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-font-size.tsx": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-font-step.tsx": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-radius.tsx": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-shadow.tsx": [DESIGN_TOKENS],
  "modules/tasks/components/denied-design-inline-style.tsx": [DESIGN_TOKENS],
  // a view's address is written only through replaceViewAddress (ARCHITECTURE §14.2 d)
  "modules/tasks/components/denied-view-address.ts": [SYNTAX],
  // a server action only from a tap: never from an effect or a timer (ARCHITECTURE §4.4)
  "modules/tasks/components/denied-background-action.tsx": [BACKGROUND_ACTION, ANSWERED_ACTION],
  // a component waits for an action only where a lost connection is caught (ARCHITECTURE §14.1)
  "modules/tasks/components/denied-unanswered-action.tsx": [ANSWERED_ACTION],
  // nothing the app reads again by itself may replace the page (ARCHITECTURE §14.2 i)
  "modules/tasks/components/denied-own-reread.tsx": [OWN_REREAD],
};

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Fixtures that hold several cases: the number of errors each must raise (one per name or shape). */
const EXPECTED_COUNTS: Record<string, number> = {
  "modules/tasks/components/denied-money-functions.ts": 8,
  "modules/tasks/components/denied-money-app-functions.ts": 3,
  "modules/tasks/components/denied-money-month-close.ts": 5,
  "modules/tasks/components/denied-money-month-correct.ts": 5,
  "modules/tasks/components/denied-money-month-reminder.ts": 2,
  "modules/tasks/components/denied-money-v25-functions.ts": 3,
  "modules/tasks/components/denied-unanswered-action.tsx": 6,
  "modules/tasks/components/denied-own-reread.tsx": 5,
};

const toPosix = (path: string) => path.replaceAll("\\", "/");
const isDenied = (file: string) => basename(file).startsWith("denied-");

describe("architecture lint rules", async () => {
  const eslint = new ESLint({ cwd: ROOT, ignore: false });
  const results = await eslint.lintFiles(walk(FIXTURES));
  const byFile = new Map(
    results.map((r) => [
      toPosix(relative(FIXTURES, r.filePath)),
      r.messages.filter((m) => m.severity === 2).map((m) => m.ruleId ?? m.message),
    ]),
  );

  it("lints every fixture", () => {
    expect([...byFile.keys()].sort()).toEqual(
      walk(FIXTURES)
        .map((f) => toPosix(relative(FIXTURES, f)))
        .sort(),
    );
  });

  it("every denied fixture is listed in EXPECTED", () => {
    const denied = [...byFile.keys()].filter(isDenied).sort();
    expect(denied).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const [file, rules] of Object.entries(EXPECTED)) {
    it(`${file} trips ${rules.join(" + ")}`, () => {
      expect([...new Set(byFile.get(file))].sort()).toEqual([...rules].sort());
    });
  }

  // A fixture that lists several names must be caught once per name: the Set above would pass with
  // only one of them in the list.
  for (const [file, count] of Object.entries(EXPECTED_COUNTS)) {
    it(`${file} is caught ${count} times, once per name`, () => {
      expect(byFile.get(file)).toHaveLength(count);
    });
  }

  for (const file of [...byFile.keys()].filter((f) => !isDenied(f)).sort()) {
    it(`${file} is clean`, () => {
      expect(byFile.get(file)).toEqual([]);
    });
  }
});
