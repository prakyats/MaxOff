import { describe, expect, it, vi } from "vitest";

import { istInstant } from "@/core/time";
import type { TaskToDecide } from "@/modules/tasks";

import { adminTaskItem, ownerTaskItem } from "./items";

// The barrels carry the modules' reads; only their words run here.
vi.mock("server-only", () => ({}));

const TODAY = "2026-12-22";
const names = { ravi: "Ravi Subramaniam", asha: "Asha Nair" };
const task = (over: {
  version?: number;
  onBehalfOf?: string | null;
  lateReason?: string | null;
  submission?: null;
}) =>
  ({
    row: {
      id: "t1",
      title: "Team headshots",
      state: "admin_approved",
      dueAt: istInstant("2026-12-21", "17:00"),
      primaryOwnerId: "ravi",
      submittedAt: istInstant("2026-12-21", "17:20"),
      heldAt: null,
    },
    submission:
      over.submission === null
        ? null
        : {
            id: "s1",
            version: over.version ?? 1,
            submittedBy: "ravi",
            onBehalfOf: over.onBehalfOf ?? null,
            at: istInstant("2026-12-21", "17:20"),
            note: "All 14 portraits.",
          },
    lateReason: over.lateReason ?? null,
    adminApprovedAt: null,
  }) as unknown as TaskToDecide;
const read = (files: Record<string, number> = {}) => ({ names, faces: {}, files });

describe("a task waiting for the Owner (22 Dec 2026)", () => {
  it("is its name and its deadline; who, by full name, and when are the panel's (23 Dec 2026)", () => {
    const item = ownerTaskItem(task({}), read({ s1: 3 }), TODAY);
    expect(item.subtitle).toBe("Due Mon 21 Dec");
    expect(item.handedIn).toBe("Ravi Subramaniam, 21 Dec, 5:20 pm · v1");
    expect(item).toMatchObject({ fileCount: 3, submissionId: "s1", note: "All 14 portraits." });
    expect(item.approvedLabel).toBe("Approved Team headshots");
    // Which version: beside the files the panel lists, or in words from the second on.
    expect(ownerTaskItem(task({ version: 2 }), read({ s1: 14 }), TODAY).handedIn).toBe(
      "Ravi Subramaniam, 21 Dec, 5:20 pm · v2",
    );
    expect(ownerTaskItem(task({ version: 2 }), read(), TODAY).handedIn).toBe(
      "Ravi Subramaniam, 21 Dec, 5:20 pm, version 2",
    );
    expect(ownerTaskItem(task({}), read(), TODAY).handedIn).toBe(
      "Ravi Subramaniam, 21 Dec, 5:20 pm",
    );
    expect(ownerTaskItem(task({ lateReason: "Rain" }), read(), TODAY).subtitle).toBe(
      "Due Mon 21 Dec · late",
    );
  });
});

describe("a task an Admin checks", () => {
  it("keeps every detail in the row: who, when, its version's files and a late hand-in", () => {
    const item = adminTaskItem(task({ version: 2, lateReason: "Rain" }), read({ s1: 14 }));
    expect(item.subtitle).toBe("Done by Ravi Subramaniam, 21 Dec, 5:20 pm · v2 · 14 files · late");
    expect(item.statusLabel).toBe("Waiting for your check");
    expect(item.approvedLabel).toBe("Checked Team headshots: on to the Owner");
    // No files: the words say which version.
    expect(adminTaskItem(task({ version: 2 }), read()).subtitle).toBe(
      "Done by Ravi Subramaniam, 21 Dec, 5:20 pm, version 2",
    );
    expect(adminTaskItem(task({ submission: null }), read()).subtitle).toBe(
      "Done, 21 Dec, 5:20 pm",
    );
  });
});
