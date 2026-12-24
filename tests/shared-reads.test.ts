import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Two equal reads of one page are two requests: every database request carries its 10 s limit as a signal
 * (`src/core/db/timeout.ts`), and Next shares no `fetch` that has one. So a page that shows the New task
 * form reads what the form's setup reads through the same functions (`tasks/reads.ts`), once per request.
 */
const APP = join(process.cwd(), "src", "app");
const files = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(APP, file), "utf8") }));

const READS = files.find(({ file }) => file.endsWith(join("tasks", "reads.ts")))!.text;
const SETUP = files.find(({ file }) => file.endsWith("task-form-setup.ts"))!.text;
const pages = files.filter(
  ({ file, text }) => text.includes("loadTaskFormSetup(") && !file.endsWith("task-form-setup.ts"),
);

/** What the setup reads, by the plain function each shared reader wraps: `readHolidays` → `listHolidays`. */
const plain = [...READS.matchAll(/export const (read\w+) = cache\((\w+)\);/g)]
  .filter(([, reader]) => SETUP.includes(`${reader}(`))
  .map(([, , name]) => name!);

describe("a page with the New task form reads nothing twice", () => {
  it("knows the setup's reads and the pages that show it", () => {
    expect(plain).toEqual(
      expect.arrayContaining(["listTaskTypes", "listDirectory", "getSettings", "listHolidays"]),
    );
    expect(pages.length).toBeGreaterThan(1);
  });

  it("the setup itself uses the shared readers only", () => {
    for (const name of plain) expect(SETUP).not.toMatch(new RegExp(`\\b${name}\\(`));
  });

  it.each(pages.map(({ file, text }) => [file, text]))("%s", (_, text) => {
    for (const name of plain) expect(text).not.toMatch(new RegExp(`\\b${name}\\(`));
  });

  it("the Calendar reads the team once, whichever read of it: the form takes the page's own", () => {
    const { text } = pages.find(({ file }) => file.endsWith(join("calendar", "page.tsx")))!;
    expect(text.match(/\bread(Team|Directory)\(\)/g)).toEqual(["readTeam()", "readDirectory()"]);
    expect(text).toMatch(/const team = scope === "owner" \? readTeam\(\) : readDirectory\(\);/);
    expect(text).toContain("loadTaskFormSetup(viewer, team)");
  });
});
