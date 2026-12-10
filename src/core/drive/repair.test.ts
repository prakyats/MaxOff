import { beforeEach, describe, expect, it } from "vitest";

import type { CachedFolder } from "./ensure";
import { FOLDER_CHECK_MS, forgetChecks, repairIfGone, type RepairInput } from "./repair";

/** A small Drive: folder ids that are gone, the folders made, and every question asked. */
function drive(gone: string[]) {
  const missing = new Set(gone);
  const asked: string[] = [];
  const made: { name: string; parentId: string | null; id: string }[] = [];
  return {
    asked,
    made,
    usable: async (id: string) => {
      asked.push(id);
      return !missing.has(id);
    },
    make: async (folder: { name: string; parentId: string | null }) => {
      const id = `new-${made.length + 1}`;
      made.push({ ...folder, id });
      return { id };
    },
  };
}

const folder = (id: string, name: string, driveFolderId: string): CachedFolder => ({
  id,
  name,
  driveFolderId,
  sharedAt: id === "task" ? "2026-12-10T00:00:00Z" : null,
});

/** MaxOff → Clients → Acme → 2026-12 → the task, then the uploader's Sam/Day 1. */
function setup(gone: string[]) {
  const d = drive(gone);
  const chain = [
    folder("root", "MaxOff", "d-root"),
    folder("clients", "Clients", "d-clients"),
    folder("client", "Acme", "d-client"),
    folder("month", "2026-12", "d-month"),
    folder("task", "Shoot", "d-task"),
  ];
  const replacedTask: Record<string, string> = {};
  const replacedSub: Record<string, string> = {};
  const input: RepairInput = {
    taskFolder: chain.at(-1)!,
    taskChain: async () => chain,
    sub: { keys: ["", "Day 1"], names: ["Sam", "Day 1"], ids: ["d-sam", "d-day1"] },
    usable: d.usable,
    make: d.make,
    replaceTask: async (cached, id) => {
      replacedTask[cached.id] = id;
      return { ...cached, driveFolderId: id, sharedAt: null };
    },
    replaceSub: async (path, id) => {
      replacedSub[path] = id;
      return id;
    },
    now: 1_000_000,
  };
  return { d, input, replacedTask, replacedSub };
}

beforeEach(() => forgetChecks());

describe("a folder binned or deleted in Drive (review 3, R3)", () => {
  it("a usable folder is asked about once, then not again for 10 minutes", async () => {
    const { d, input } = setup([]);
    expect(await repairIfGone(input)).toMatchObject({ parentId: "d-day1", remade: 0 });
    await repairIfGone({ ...input, now: input.now + FOLDER_CHECK_MS - 1 });
    expect(d.asked).toEqual(["d-day1"]);
    await repairIfGone({ ...input, now: input.now + FOLDER_CHECK_MS });
    expect(d.asked).toEqual(["d-day1", "d-day1"]);
    expect(d.made).toEqual([]);
  });

  it("a binned task folder: the next file lands in a fresh task folder, shared again", async () => {
    // A bin takes everything under it: the uploader's folders are gone too.
    const { d, input, replacedTask, replacedSub } = setup(["d-task", "d-sam", "d-day1"]);
    const result = await repairIfGone(input);
    expect(d.made).toEqual([
      { name: "Shoot", parentId: "d-month", id: "new-1" },
      { name: "Sam", parentId: "new-1", id: "new-2" },
      { name: "Day 1", parentId: "new-2", id: "new-3" },
    ]);
    expect(replacedTask).toEqual({ task: "new-1" });
    expect(replacedSub).toEqual({ "": "new-2", "Day 1": "new-3" });
    expect(result.parentId).toBe("new-3");
    expect(result.taskFolder.driveFolderId).toBe("new-1");
    // Cleared, so the caller shares the new task folder.
    expect(result.taskFolder.sharedAt).toBeNull();
  });

  it("a deleted uploader subfolder is made again; the task's folders are left alone", async () => {
    const { d, input, replacedTask, replacedSub } = setup(["d-day1"]);
    const result = await repairIfGone(input);
    expect(d.made).toEqual([{ name: "Day 1", parentId: "d-sam", id: "new-1" }]);
    expect(replacedTask).toEqual({});
    expect(replacedSub).toEqual({ "Day 1": "new-1" });
    expect(result.parentId).toBe("new-1");
  });

  it("a binned client folder: the chain is rebuilt from the client down", async () => {
    const { d, input, replacedTask, replacedSub } = setup([
      "d-client",
      "d-month",
      "d-task",
      "d-sam",
      "d-day1",
    ]);
    const result = await repairIfGone(input);
    expect(d.made.map((one) => [one.name, one.parentId])).toEqual([
      ["Acme", "d-clients"],
      ["2026-12", "new-1"],
      ["Shoot", "new-2"],
      ["Sam", "new-3"],
      ["Day 1", "new-4"],
    ]);
    expect(Object.keys(replacedTask)).toEqual(["client", "month", "task"]);
    expect(Object.keys(replacedSub)).toEqual(["", "Day 1"]);
    expect(result.parentId).toBe("new-5");
  });

  it("each folder made again goes through a claim keyed by the folder it replaces", async () => {
    const { input } = setup(["d-day1"]);
    const keys: string[] = [];
    await repairIfGone({
      ...input,
      claim: async (key, make) => {
        keys.push(key);
        return make();
      },
    });
    expect(keys).toEqual(["replace:d-day1"]);
  });
});
