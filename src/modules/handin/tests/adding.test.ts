import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UploadItem } from "@/core/upload";

/** What the engine was told, in order. */
const told: string[] = [];
vi.mock("../components/adding-engine", () => ({
  startEngine: () => ({
    add: (items: UploadItem[]) => told.push(...items.map((item) => `add ${item.file.name}`)),
    cancel: (key: string) => told.push(`cancel ${key.split("\u0000")[1] ?? key}`),
    retry: (key: string) => told.push(`retry ${key}`),
    snapshot: () => new Map(),
  }),
}));

import {
  addFiles,
  type Adding,
  addingFor,
  carryOn,
  setId,
  setLeaving,
  setSend,
  settleLeaving,
  stopSending,
  type Whose,
} from "../components/adding";
import { uploadRows } from "../domain/rows";

const NOTHING_KNOWN = { inDrive: new Set<string>(), out: new Set<string>() };
const file = (name: string) => new File(["abc"], name);
const pick = (adding: Adding, ...names: string[]) =>
  addFiles(adding, names.map(file), NOTHING_KNOWN);
const keyOf = (adding: Adding, name: string) =>
  [...adding.files.values()].find((one) => one.name === name)!.key;

let task = 0;
let whose: Whose;
beforeEach(() => {
  told.length = 0;
  task += 1;
  whose = { taskId: `task-${task}`, version: 1, viewerId: "rohan", onBehalfOf: null };
});

describe("what this device remembers of a task's files", () => {
  it("stays with its version: the next one starts empty, so nothing of v1 shows, or counts, in v2", () => {
    const v1 = addingFor(whose);
    pick(v1, "reel.mp4");
    setId(v1, keyOf(v1, "reel.mp4"), "f1");
    setSend(v1, keyOf(v1, "reel.mp4"), { state: "done" });

    const v2 = addingFor({ ...whose, version: 2 });
    expect(
      uploadRows({ listed: [], sending: v2.files.values(), leaving: v2.leaving, open: true }),
    ).toEqual([]);
    // The same file again is a file of v2, not "already in".
    expect(pick(v2, "reel.mp4").already).toEqual([]);
    expect(v2.files.size).toBe(1);
  });

  it("stays with the person: whoever signs in next on this device starts empty", () => {
    pick(addingFor(whose), "reel.mp4");
    expect(addingFor(whose).files.size).toBe(1);
    expect(addingFor({ ...whose, viewerId: "sneha" }).files.size).toBe(0);
  });

  it("is let go once every file is in and nobody is looking", () => {
    const done = addingFor(whose);
    pick(done, "a.mp4");
    setSend(done, keyOf(done, "a.mp4"), { state: "done" });
    const waiting = addingFor({ ...whose, version: 2 });
    pick(waiting, "b.mp4");
    addingFor({ ...whose, version: 3 });
    expect(addingFor(whose)).not.toBe(done);
    // One that still has to go is kept: it carries on while its page is away.
    expect(addingFor({ ...whose, version: 2 })).toBe(waiting);
  });
});

describe("Leave out on this device", () => {
  it("that never reached MaxOff: the file goes on from where it was", async () => {
    const adding = addingFor(whose);
    pick(adding, "reel.mp4");
    const key = keyOf(adding, "reel.mp4");
    const before = { state: "uploading", sent: 4, total: 9 } as const;
    setSend(adding, key, before);
    stopSending(adding, key);
    carryOn(adding, key, before);
    expect(adding.files.get(key)?.send).toEqual({ state: "waiting" });
    await vi.waitFor(() => expect(told).toHaveLength(3));
    // Stopped first, then sent again: never the other way round.
    expect(told.map((one) => one.split(" ")[0])).toEqual(["add", "cancel", "add"]);
  });

  it("that never reached MaxOff, of a file already in: it is in again", () => {
    const adding = addingFor(whose);
    pick(adding, "reel.mp4");
    const key = keyOf(adding, "reel.mp4");
    setSend(adding, key, { state: "done" });
    stopSending(adding, key);
    carryOn(adding, key, { state: "done" });
    expect(adding.files.get(key)?.send).toEqual({ state: "done" });
  });

  it("is forgotten once the page's own list has it, so a Put back from elsewhere shows here too", () => {
    const adding = addingFor(whose);
    setLeaving(adding, "f1", true);
    // The list is older than the tap: still hidden here.
    settleLeaving(adding, []);
    expect(adding.view.leaving.has("f1")).toBe(true);
    settleLeaving(adding, ["f1"]);
    expect(adding.view.leaving.has("f1")).toBe(false);
  });
});
