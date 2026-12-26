import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Result } from "@/core/errors/result";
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
  leaveOutHere,
  setId,
  setLeaving,
  setSend,
  settleLeaving,
  type Whose,
} from "../components/adding";
import { type SendState, uploadRows } from "../domain/rows";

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

describe("what is chosen is what is sent", () => {
  it("a folder's every file, the hidden ones too: nothing of the team's is left out by itself", () => {
    const adding = addingFor(whose);
    const inFolder = (path: string) =>
      Object.defineProperty(file(path.split("/").at(-1)!), "webkitRelativePath", { value: path });
    const said = addFiles(
      adding,
      ["Day 1/clip.mp4", "Day 1/.DS_Store", "Day 1/Thumbs.db", "Day 1/.git/HEAD"].map(inFolder),
      NOTHING_KNOWN,
    );
    expect(said).toEqual([]);
    expect([...adding.files.values()].map((one) => `${one.relativePath}/${one.name}`)).toEqual([
      "Day 1/clip.mp4",
      "Day 1/.DS_Store",
      "Day 1/Thumbs.db",
      "Day 1/.git/HEAD",
    ]);
  });

  it("only what is in Drive already is not sent again, and named", () => {
    const adding = addingFor(whose);
    pick(adding, "reel.mp4");
    const key = keyOf(adding, "reel.mp4");
    expect(
      addFiles(addingFor({ ...whose, version: 2 }), [file("reel.mp4"), file("b.mp4")], {
        ...NOTHING_KNOWN,
        inDrive: new Set([key]),
      }),
    ).toEqual(["reel.mp4"]);
  });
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
    expect(pick(v2, "reel.mp4")).toEqual([]);
    expect(v2.files.size).toBe(1);
  });

  it("stays with the person: whoever signs in next on this device starts empty", () => {
    pick(addingFor(whose), "reel.mp4");
    expect(addingFor(whose).files.size).toBe(1);
    expect(addingFor({ ...whose, viewerId: "sneha" }).files.size).toBe(0);
  });

  it("stays while another task is open: the page may come back older than the file's end", () => {
    const reel = addingFor(whose);
    pick(reel, "reel.mp4");
    setId(reel, keyOf(reel, "reel.mp4"), "f1");
    setSend(reel, keyOf(reel, "reel.mp4"), { state: "done" });
    addingFor({ ...whose, taskId: "another" });
    const rows = uploadRows({
      listed: [],
      sending: addingFor(whose).files.values(),
      leaving: new Set(),
      open: true,
    });
    expect(rows.map((row) => [row.name, row.status])).toEqual([["reel.mp4", "in"]]);
  });
});

describe("Leave out on this device", () => {
  const FAILED: Result<null> = { ok: false, error: { code: "INTERNAL", message: "" } };
  const REFUSED: Result<null> = { ok: false, error: { code: "INVALID_STATE", message: "" } };

  /** One file on its way, with its id. */
  function sent(send: SendState = { state: "uploading", sent: 4, total: 9 }) {
    const adding = addingFor(whose);
    pick(adding, "reel.mp4");
    const key = keyOf(adding, "reel.mp4");
    setId(adding, key, "f1");
    setSend(adding, key, send);
    return { adding, key, file: { key, id: "f1" }, send: () => adding.files.get(key)?.send };
  }

  it("goes with the tap: hidden, and stopped before MaxOff is asked", async () => {
    const { adding, file, send } = sent();
    const seen: unknown[] = [];
    await leaveOutHere(adding, file, async () => {
      seen.push(adding.view.leaving.has("f1"), send()?.state);
      return { ok: true, data: null };
    });
    expect(seen).toEqual([true, "refused"]);
    expect(adding.view.leaving.has("f1")).toBe(true);
  });

  it.each([
    ["never reached MaxOff", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["MaxOff couldn't do", () => Promise.resolve(FAILED)],
  ])("that %s: the file goes on from where it was", async (_, ask) => {
    const { adding, file, send } = sent();
    await leaveOutHere(adding, file, ask).catch(() => undefined);
    expect(send()).toEqual({ state: "waiting" });
    expect(adding.view.leaving.has("f1")).toBe(false);
    await vi.waitFor(() => expect(told).toHaveLength(3));
    // Stopped first, then sent again: never the other way round.
    expect(told.map((one) => one.split(" ")[0])).toEqual(["add", "cancel", "add"]);
  });

  it("that MaxOff couldn't do, of a file already in: it is in again", async () => {
    const { adding, file, send } = sent({ state: "done" });
    await leaveOutHere(adding, file, async () => FAILED);
    expect(send()).toEqual({ state: "done" });
  });

  it("refused (somebody else left it out first): it stays stopped, and the page's list says the rest", async () => {
    const { adding, file, send } = sent();
    await leaveOutHere(adding, file, async () => REFUSED);
    expect(send()?.state).toBe("refused");
    expect(adding.view.leaving.has("f1")).toBe(false);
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

  it("from elsewhere, before MaxOff's answer about the file was here: it stops as soon as it is known", () => {
    const adding = addingFor(whose);
    pick(adding, "reel.mp4", "clip.mp4");
    settleLeaving(adding, ["f1"]);
    expect(setId(adding, keyOf(adding, "reel.mp4"), "f1")).toBe(false);
    expect(setId(adding, keyOf(adding, "clip.mp4"), "f2")).toBe(true);
    // Put back meanwhile: the list says so, and it goes on.
    settleLeaving(adding, []);
    pick(adding, "later.mp4");
    expect(setId(adding, keyOf(adding, "later.mp4"), "f1")).toBe(true);
  });
});
