import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; expense_date: string; created_at: string; state: string };

const db = vi.hoisted(() => ({ rows: [] as unknown[], reads: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/core/db/server", () => ({
  // The newest expense first, `limit` of them, of the states asked for: what the table would answer.
  createServerSupabase: async () => ({
    from: () => {
      let states: string[] | null = null;
      let most = Infinity;
      const order: string[] = [];
      const query = {
        select: () => query,
        eq: () => query,
        order: (column: string) => (order.push(column), query),
        limit: (count: number) => ((most = count), query),
        in: (_: string, wanted: string[]) => ((states = wanted), query),
        then: (done: (answer: { data: unknown; error: null }) => unknown) => {
          db.reads.push(`${order.join(",")} ${most} ${states ? states.join("+") : "all"}`);
          const data = (db.rows as Row[])
            .filter((row) => !states || states.includes(row.state))
            .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
            .slice(0, most);
          return Promise.resolve({ data, error: null }).then(done);
        },
      };
      return query;
    },
  }),
}));

import { listOwnClaims } from "../data/claims";

const row = (id: string, day: number, state: string) => ({
  id,
  member_id: "m",
  expense_date: new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10),
  amount: "100",
  note: id,
  receipt_file_id: null,
  state,
  decision_reason: null,
  paid_on: state === "paid" ? "2026-12-01" : null,
  created_at: "2026-12-01T10:00:00Z",
  category: { name: "Travel" },
});
const ids = async () => (await listOwnClaims("m")).map((claim) => claim.id);

describe("listOwnClaims (owner 23 Dec 2026)", () => {
  beforeEach(() => {
    db.reads = [];
  });

  it("reads the newest hundred, once, for whoever has fewer", async () => {
    db.rows = [row("old", 1, "approved"), row("new", 90, "paid"), row("back", 40, "withdrawn")];
    expect(await ids()).toEqual(["new", "back", "old"]);
    expect(db.reads).toEqual(["expense_date,created_at 100 all"]);
  });

  it("lets only unpaid claims go past the hundred: never one rejected, taken back or paid", async () => {
    const newest = Array.from({ length: 100 }, (_, index) =>
      row(`paid${index}`, 300 - index, "paid"),
    );
    db.rows = [
      ...newest,
      row("still owed", 20, "approved"),
      row("still waits", 10, "submitted"),
      row("refused", 30, "rejected"),
      row("taken back", 31, "withdrawn"),
      row("paid long ago", 32, "paid"),
    ];
    const listed = await ids();
    expect(listed.slice(0, 100)).toEqual(newest.map((claim) => claim.id));
    expect(listed.slice(100)).toEqual(["still owed", "still waits"]);
    expect(db.reads).toHaveLength(2);
  });

  it("lists an unpaid claim among the hundred once", async () => {
    db.rows = Array.from({ length: 101 }, (_, index) =>
      row(`c${index}`, 300 - index, index === 3 ? "approved" : "paid"),
    );
    const listed = await ids();
    expect(listed).toHaveLength(100);
    expect(listed.filter((id) => id === "c3")).toHaveLength(1);
  });
});
