import { describe, expect, it } from "vitest";

import { countsTable, sinceInstant, stagingCounts } from "../scripts/lib/staging-counts.mjs";

/** `preview.yml`'s `staging-counts` job: numbers beside fixed words, and nothing that names anyone. */
type Row = Record<string, string | null>;
const PEOPLE: Record<string, Row[]> = {
  members: [
    { status: "active", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z" },
    { status: "active", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-12-20T00:00:00Z" },
    { status: "invited", created_at: "2026-12-18T18:30:00Z", updated_at: "2026-12-20T00:00:00Z" },
    { status: "active", created_at: "2026-12-18T18:29:59Z", updated_at: "2026-12-18T18:29:59Z" },
  ],
  upload_links: [
    { created_at: "2026-12-01T00:00:00Z", stopped_at: null },
    { created_at: "2026-12-20T00:00:00Z", stopped_at: null },
    { created_at: "2026-12-20T00:00:00Z", stopped_at: "2026-12-21T00:00:00Z" },
  ],
  upload_files: [{ state: "done" }, { state: "missing_in_drive" }, { state: "uploading" }],
  drive_account: [{ state: "connected", connected_at: "2026-11-25T16:00:00Z" }],
  activity_log: [
    {
      entity: "members",
      action: "update",
      at: "2026-12-20T00:00:00Z",
      diff: "someone@example.com",
    },
    {
      entity: "members",
      action: "update",
      at: "2026-12-21T00:00:00Z",
      diff: "someone@example.com",
    },
    {
      entity: "members",
      action: "insert",
      at: "2026-12-10T00:00:00Z",
      diff: "someone@example.com",
    },
    { entity: "upload_links", action: "copied", at: "2026-12-20T00:00:00Z", diff: null },
  ],
};

/** PostgREST as far as the counts use it: filters, a count, and a page of rows. */
function service() {
  const asked: string[] = [];
  const from = (table: string) => {
    let rows = [...(PEOPLE[table] ?? [])];
    let columns = "*";
    let head = false;
    const keep = (test: (row: Row) => boolean) => {
      rows = rows.filter(test);
      return query;
    };
    const ms = (value: string | null | undefined) => Date.parse(value ?? "");
    const query = {
      select(what: string, options: { head?: boolean } = {}) {
        columns = what;
        head = options.head === true;
        asked.push(`${table}:${what}:${head ? "count" : "rows"}`);
        return query;
      },
      eq: (column: string, value: string) => keep((row) => row[column] === value),
      in: (column: string, values: string[]) => keep((row) => values.includes(row[column] ?? "")),
      is: (column: string, value: null) => keep((row) => row[column] === value),
      gte: (column: string, value: string) => keep((row) => ms(row[column]) >= ms(value)),
      lt: (column: string, value: string) => keep((row) => ms(row[column]) < ms(value)),
      order: () => query,
      range: (first: number, last: number) => {
        rows = rows.slice(first, last + 1);
        return query;
      },
      then: (done: (answer: unknown) => unknown) =>
        done({
          count: head ? rows.length : null,
          data: head ? null : rows.map((row) => ({ [columns]: row[columns] })),
          error: null,
        }),
    };
    return query;
  };
  return { client: { from }, asked };
}

describe("the staging counts", () => {
  it("count from that day's first instant in India", async () => {
    const { client, asked } = service();
    const counts = await stagingCounts(client, "2026-12-19");
    expect(counts.members).toEqual({ all: 4, active: 3, added: 1, changed: 1 });
    expect(counts.links).toEqual({ open: 2, openMade: 1, made: 2, received: 2 });
    expect(counts.drive).toEqual({ connected: 1, connectedSince: 0 });
    expect(counts.history).toEqual({
      members: { update: 2 },
      upload_links: { copied: 1 },
      drive_account: {},
    });
    // Rows are read for the history's action word alone; everything else is asked for as a count.
    expect(new Set(asked.filter((a) => a.endsWith(":rows")))).toEqual(
      new Set(["activity_log:action:rows"]),
    );
  });

  it("print numbers and MaxOff's own words only", async () => {
    const table = countsTable(await stagingCounts(service().client, "2026-12-19"));
    expect(table).toContain("| Members added since 2026-12-19 | 1 |");
    expect(table).toContain("| Upload links open now, made since 2026-12-19 | 1 |");
    expect(table).toContain("| Files received by upload links | 2 |");
    expect(table).toContain("| Google Drive connected again since 2026-12-19 | no |");
    expect(table).toContain("| History since 2026-12-19: members | update 2 |");
    expect(table).toContain("| History since 2026-12-19: drive_account | none |");
    expect(table).not.toContain("@");
  });

  it("take a real day only", () => {
    expect(sinceInstant("2026-12-19")).toBe("2026-12-19T00:00:00+05:30");
    for (const bad of ["", "19 Dec 2026", "2026-13-01", "2026-12-19;x"]) {
      expect(() => sinceInstant(bad)).toThrow(/YYYY-MM-DD/);
    }
  });
});
