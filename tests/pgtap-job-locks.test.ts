import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A pgTAP file that includes `lib/lock-job-tables.psql` holds, to its end, every table the scheduled
 * jobs write, so a job's first write waits for the file. From there on the file may not ask any
 * table for a lock that a plain read blocks (ACCESS EXCLUSIVE): a job that has read the table and
 * now waits to write holds that read lock, and the two wait for each other. pgTAP 71 did, with
 * `drop trigger` (CI run 50238122588, 18 Dec 2026: "deadlock detected"). To switch a trigger off,
 * `alter table … disable trigger` needs less than the file already holds.
 */
const TESTS = join(process.cwd(), "supabase", "tests");
const INCLUDE = "\\ir lib/lock-job-tables.psql";

const TABLE = String.raw`(?:public|app|auth|storage|cron|realtime)\.\w+`;
const NEEDS_ACCESS_EXCLUSIVE = [
  String.raw`drop\s+trigger\s+(?:if\s+exists\s+)?\S+\s+on\s+${TABLE}`,
  String.raw`truncate\s+(?:table\s+)?(?:only\s+)?${TABLE}`,
  String.raw`drop\s+table\s+(?:if\s+exists\s+)?${TABLE}`,
  String.raw`(?:create|alter|drop)\s+policy\s[^;]*?\son\s+${TABLE}`,
  String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${TABLE}\s+(?!(?:disable|enable)\s+trigger\b)`,
  String.raw`lock\s+(?:table\s+)?${TABLE}[^;]*\saccess\s+exclusive`,
].map((pattern) => new RegExp(String.raw`\b${pattern}`, "gi"));

/** The statements after the include that need ACCESS EXCLUSIVE, as "line: statement". */
function strongerLocks(sql: string): string[] {
  const start = sql.indexOf(INCLUDE);
  if (start < 0) return [];
  // Comments and quoted text say nothing the server runs; their length stays, so the lines do.
  const run = sql.replace(/--[^\n]*|'(?:[^']|'')*'/g, (text) => text.replace(/[^\n]/g, " "));
  return NEEDS_ACCESS_EXCLUSIVE.flatMap((pattern) =>
    [...run.matchAll(pattern)]
      .filter((match) => match.index > start)
      .map((match) => `${sql.slice(0, match.index).split("\n").length}: ${match[0].trim()}`),
  );
}

describe("pgTAP files that hold the scheduled jobs' tables", () => {
  const files = readdirSync(TESTS).filter((name) => name.endsWith(".test.sql"));
  const holding = files.filter((name) => readFileSync(join(TESTS, name), "utf8").includes(INCLUDE));

  it("ask no table for a stronger lock while a job may be waiting on them", () => {
    expect(holding.length, "the files that hold the jobs' tables").toBeGreaterThan(50);
    const found = holding.flatMap((name) =>
      strongerLocks(readFileSync(join(TESTS, name), "utf8")).map((at) => `${name}:${at}`),
    );
    expect(found).toEqual([]);
  });

  it("the check sees each kind of statement, and lets the weaker ones through", () => {
    const after = (statement: string) => strongerLocks(`begin;\n${INCLUDE}\n${statement}\n`);
    for (const statement of [
      "drop trigger boom on public.notifications;",
      "truncate public.notifications;",
      "drop table if exists public.clients;",
      'create policy "p" on public.clients for select using (true);',
      "alter table public.members add column x integer;",
      "lock table public.members in access exclusive mode;",
      "select lives_ok($$ drop trigger boom on public.notifications $$);",
    ])
      expect(after(statement), statement).toHaveLength(1);
    for (const statement of [
      "alter table public.notifications disable trigger boom;",
      "alter table public.projects enable trigger user;",
      "create trigger boom before insert on public.notifications for each row execute function f();",
      "drop table claimed;",
      "-- drop trigger boom on public.notifications;",
      "select has_table_privilege('authenticated', 'public.files', 'truncate, references');",
    ])
      expect(after(statement), statement).toEqual([]);
    expect(strongerLocks("drop trigger boom on public.notifications;"), "no lock held").toEqual([]);
  });
});
