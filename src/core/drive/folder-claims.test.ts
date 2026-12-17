import { describe, expect, it, vi } from "vitest";

import type { ServiceSupabase } from "@/core/db/service";

import { ensureSubfolders, type SubfolderStore } from "./resumable";

vi.mock("server-only", () => ({}));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => null }));

const { DriveBusyError, folderClaims } = await import("./server");

const NOW = new Date("2026-12-10T10:00:00Z");

/** `drive_folder_claim` and `drive_folder_claim_done` as the database answers them. */
function claimsDb() {
  const rows = new Map<string, { state: "making" | "made"; id: string | null }>();
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const key = `${String(args.p_account_sub)}|${String(args.p_key)}`;
    if (fn === "drive_folder_claim") {
      const row = rows.get(key);
      if (!row) {
        rows.set(key, { state: "making", id: null });
        return { data: { state: "yours" }, error: null };
      }
      if (row.state === "made") {
        return { data: { state: "made", drive_folder_id: row.id }, error: null };
      }
      return { data: { state: "wait" }, error: null };
    }
    const row = rows.get(key)!;
    if (row.state === "made") return { data: row.id, error: null };
    rows.set(key, { state: "made", id: String(args.p_drive_folder_id) });
    return { data: args.p_drive_folder_id, error: null };
  };
  return { rows, service: { rpc } as unknown as ServiceSupabase };
}

describe("one maker per Drive folder (walk, 10 Dec 2026)", () => {
  it("ten parallel starts into a new folder tree make each folder once", async () => {
    const db = claimsDb();
    const claim = folderClaims(
      db.service,
      "org-1",
      "sub-1",
      () => new Date("2026-12-10T10:00:00Z"),
      () => new Promise((resolve) => setTimeout(resolve, 1)),
    );
    let made = 0;
    const make = async (folder: { name: string; parentId: string }) => {
      made += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { id: `${folder.parentId}/${folder.name}#${made}` };
    };
    // Each start sees an empty cache, as parallel starts do (the snapshot was taken before).
    const empty: SubfolderStore = { find: async () => null, put: async (_path, id) => id };
    const ids = await Promise.all(
      Array.from({ length: 10 }, () =>
        ensureSubfolders({
          parentDriveId: "task-folder",
          top: "Walk Tester",
          relativePath: "Portfolio/src",
          store: empty,
          make,
          claim,
        }),
      ),
    );
    // Three levels (Walk Tester, Portfolio, src): three folders made, every start in the same one.
    expect(made).toBe(3);
    expect(new Set(ids).size).toBe(1);
  });

  it("two uploaders on one task each get their own folder", async () => {
    const db = claimsDb();
    const claim = folderClaims(db.service, "org-1", "sub-1", () => NOW);
    const make = async (folder: { name: string; parentId: string }) => ({
      id: `${folder.parentId}/${folder.name}`,
    });
    const empty: SubfolderStore = { find: async () => null, put: async (_path, id) => id };
    const [sam, jo] = await Promise.all(
      ["Sam", "Jo"].map((top) =>
        ensureSubfolders({
          parentDriveId: "task",
          top,
          relativePath: "",
          store: empty,
          make,
          claim,
        }),
      ),
    );
    expect(sam).toBe("task/Sam");
    expect(jo).toBe("task/Jo");
  });

  it("a folder another run keeps making too long: busy, never a second folder", async () => {
    const db = claimsDb();
    db.rows.set("sub-1|stuck", { state: "making", id: null });
    const claim = folderClaims(
      db.service,
      "org-1",
      "sub-1",
      () => NOW,
      async () => undefined,
    );
    const make = vi.fn(async () => ({ id: "second" }));
    await expect(claim("stuck", make)).rejects.toBeInstanceOf(DriveBusyError);
    expect(make).not.toHaveBeenCalled();
  });

  it("a folder that could not be made lets its claim go, so the next run makes it at once (review 2, R8)", async () => {
    const db = claimsDb();
    const calls: string[] = [];
    const inner = db.service as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
    };
    const service = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push(fn);
        if (fn === "drive_folder_claim_release") {
          db.rows.delete(`${String(args.p_account_sub)}|${String(args.p_key)}`);
          return { data: null, error: null };
        }
        return inner.rpc(fn, args);
      },
    } as unknown as ServiceSupabase;
    const claim = folderClaims(service, "org-1", "sub-release", () => NOW);
    await expect(
      claim("task:x", async () => {
        throw new Error("Google said no");
      }),
    ).rejects.toThrow("Google said no");
    expect(calls).toContain("drive_folder_claim_release");
    await expect(claim("task:x", async () => ({ id: "made-later" }))).resolves.toEqual({
      id: "made-later",
    });
  });
});
