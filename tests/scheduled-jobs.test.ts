import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A backup never holds pg_cron's schema, so a restored database runs only the jobs the restore runbook
 * puts back by hand, and that list had fallen to 5 of 15 by v4.10.0. This holds it equal to the list pgTAP
 * 145 checks against the database itself.
 */
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const jobs = (text: string, row: RegExp) =>
  [...text.matchAll(row)].map(([, name, schedule, command]) => ({ name, schedule, command }));

describe("the pg_cron jobs", () => {
  it("the restore runbook puts back every scheduled job, at its time", () => {
    const scheduled = jobs(
      read("supabase/tests/145_job_tables_locked.test.sql"),
      /\('([a-z_]+)', '([^']+)', '([^']+)'\)/g,
    );
    const runbook = jobs(
      read("docs/runbooks/backup-restore.md"),
      /^select cron\.schedule\('([a-z_]+)', '([^']+)', \$\$(.+)\$\$\);$/gm,
    );
    expect(scheduled.length).toBeGreaterThan(0);
    expect(runbook).toEqual(scheduled);
  });
});
