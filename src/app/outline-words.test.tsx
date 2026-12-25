import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SHELL_ROLES, type ShellRole } from "@/core/ui/shell/viewer";
import { ViewerRole } from "@/core/ui/shell/viewer-role";

vi.mock("server-only", () => ({}));
// One turn of the server's loop before it is drawn (`head-first.tsx`): nothing to see.
vi.mock("@/core/ui/shell/head-first", () => ({
  HeadFirst: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("next/navigation", async (actual) => ({
  ...(await actual<object>()),
  usePathname: () => "/",
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * What the loading screens say (24 Dec 2026, ARCHITECTURE §14.1). Every role's variant goes to everybody who
 * opens the address (`ByRole`), so an outline carries no word that only the Owner's page may say: money
 * above all. What is the Owner's alone is a grey bar (`GhostWords`).
 */
const appDir = path.resolve(__dirname, "(main)/(app)");
const files = readdirSync(appDir, { recursive: true, encoding: "utf8" }).filter(
  (file) =>
    path.basename(file) === "loading.tsx" &&
    readFileSync(path.join(appDir, file), "utf8").includes("<ByRole "),
);

/** The Owner's words an Admin's variant hasn't: the page's own introduction, and the frames' names. */
const OWNERS_WORDS: Readonly<Record<string, readonly string[]>> = {
  "clients/[id]/(tabs)/(index)/loading.tsx": [
    "Loading the deliverables summary",
    "Deliverables summary",
    "Custom range",
    "By project",
  ],
  "reports/(index)/loading.tsx": [
    "About this screen",
    "(month) so far",
    "12 working days left, including today",
    "56% of working days gone · 48% done",
    "00 not done",
    "this month",
    "None completed late this month",
    "employees, by primary owner",
    "Reports on the team and the work, by month and by day.",
    "Client work",
    "Tasks",
    "Tasks by person",
    "Team",
    "More reports",
    "Loading reports",
  ],
  "today/(index)/loading.tsx": ["Loading"],
  "settings/(index)/loading.tsx": [
    "Everything configurable lives here: company, days off, thresholds, notifications, lists, fields, templates and integrations.",
  ],
};
const MONTH = new RegExp(
  Array.from({ length: 12 }, (_, month) =>
    new Date(Date.UTC(2026, month, 15)).toLocaleString("en", { month: "long", timeZone: "UTC" }),
  ).join("|"),
  "g",
);
/** A bar's stand-in (`ghostText`), or a sample drawn unseen: no word in it. */
const SAYS_NOTHING = /^[xX\d\s\p{P}\p{S}]*$/u;

/** Every text and spoken label of a role's variant. */
function wordsOf(Loading: ComponentType, role: ShellRole): Set<string> {
  const html = renderToStaticMarkup(
    <ViewerRole role={role} name="Asha Rao">
      <Loading />
    </ViewerRole>,
  );
  const spoken = [...html.matchAll(/ (?:aria-label|title|alt)="([^"]+)"/g)].map(
    ([, text]) => text!,
  );
  return new Set(
    [...html.split(/<[^>]*>/), ...spoken]
      .map((text) => text.replace(MONTH, "(month)").trim())
      .filter((text) => text !== ""),
  );
}

describe("a loading screen's words", () => {
  it("finds the outlines that differ by role", () => {
    expect(files.length).toBeGreaterThanOrEqual(20);
  });

  it.each(files)(
    "%s: no money, and nothing of the Owner's alone that isn't listed",
    async (file) => {
      const { default: Loading } = (await import(path.join(appDir, file))) as {
        default: ComponentType;
      };
      const words = Object.fromEntries(
        SHELL_ROLES.map((role) => [role, wordsOf(Loading, role)]),
      ) as Record<ShellRole, Set<string>>;
      for (const role of SHELL_ROLES) {
        expect(words[role].size, `${role} is drawn something`).toBeGreaterThan(0);
        const money = [...words[role]].filter((text) =>
          /revenue|money|₹|priced|billing/i.test(text),
        );
        expect(money, role).toEqual([]);
      }
      const owners = [...words.owner].filter(
        (text) => !words.admin.has(text) && !SAYS_NOTHING.test(text),
      );
      expect(owners.filter((text) => !(OWNERS_WORDS[file] ?? []).includes(text))).toEqual([]);
    },
  );
});
