import { randomBytes } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { DriveNoAnswerError, patientFetch, SHORTCUT_MIME } from "@/core/drive/copy";
import { FakeDrive, type FakeCall, type FakeItem } from "@/core/drive/fake-drive.test-util";
import { decryptToken, encryptToken } from "@/core/drive/token-crypto";

import type { CopierDeps } from "../actions/copier";
import type { HeldLink, LinkStore, ListedItem, Step } from "../data/service";

/**
 * One run of the copier against a pretend Google (`FakeDrive`): what is asked, what is reported for each answer,
 * and how a run ends. What comes next is the database's (pgTAP 212); here it is a list of steps. The whole of it,
 * with the real database, is `e2e/drive-links.spec.ts`.
 */
vi.mock("server-only", () => ({}));
const captureException = vi.fn();
const reportStoppedJobs = vi.fn(async () => undefined);
vi.mock("@/core/notifications/job-runs", () => ({ reportStoppedJobs: () => reportStoppedJobs() }));
vi.mock("@/core/observability/capture", () => ({
  captureException: (...args: unknown[]) => captureException(...args) as unknown,
}));

const { lookAtLink, lookNow, RUN_MS, runCopier } = await import("../actions/copier");

const LINK: HeldLink = { linkId: "link-1", lease: "lease-1", orgId: "org-1" };
const DOC = "application/vnd.google-apps.document";
const FOLDER_STEP = "11111111-1111-4111-8111-111111111111";
const TOKEN_KEY = randomBytes(32).toString("base64");

/** What the database says while a copy is on its way and nothing else is to be done. */
const NOTHING: Step = { do: "nothing" };
type Next = Step | (() => Step);

function bench(steps: Next[], links: HeldLink[] = [LINK]) {
  const google = new FakeDrive();
  const target = google.studioFolder("22 - Brand reel");
  const queue = [...steps];
  let now = Date.parse("2026-12-22T06:00:00Z");
  const slept: number[] = [];
  const store = {
    claim: vi.fn<LinkStore["claim"]>().mockResolvedValue([]).mockResolvedValueOnce(links),
    next: vi.fn<LinkStore["next"]>(async () => {
      const step = queue.shift() ?? { do: "nothing" };
      return typeof step === "function" ? step() : step;
    }),
    looked: vi.fn<LinkStore["looked"]>(async () => undefined),
    listed: vi.fn<LinkStore["listed"]>(async () => undefined),
    placed: vi.fn<LinkStore["placed"]>(async () => undefined),
    made: vi.fn<LinkStore["made"]>(async () => undefined),
    copied: vi.fn<LinkStore["copied"]>(async () => "checked"),
    missed: vi.fn<LinkStore["missed"]>(async () => undefined),
    rests: vi.fn<LinkStore["rests"]>(async () => undefined),
    fails: vi.fn<LinkStore["fails"]>(async () => undefined),
    folderGone: vi.fn<LinkStore["folderGone"]>(async () => undefined),
    topOf: vi.fn<LinkStore["topOf"]>(async () => null),
    asided: vi.fn<LinkStore["asided"]>(async () => undefined),
    cleaned: vi.fn<LinkStore["cleaned"]>(async () => undefined),
    waits: vi.fn<LinkStore["waits"]>(async () => undefined),
    release: vi.fn<LinkStore["release"]>(async () => undefined),
    folderOf: vi.fn<LinkStore["folderOf"]>(async () => ({
      client: null,
      today: "2026-12-22",
      task: { id: "task-1", title: "Brand reel" },
    })),
  };
  const deps: CopierDeps = {
    store,
    drive: async () => (call) =>
      call({
        orgId: "org-1",
        accountId: "studio-account",
        accessToken: google.token,
        rootFolderId: null,
      }),
    freshSpace: vi.fn<CopierDeps["freshSpace"]>(async () => undefined),
    place: async () => ({ folderId: target.id, accountId: "studio-account" }),
    fetchImpl: patientFetch(google.fetch, 5_000),
    apiKey: google.apiKey,
    tokenKey: TOKEN_KEY,
    clock: () => new Date(now),
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
  };
  return {
    google,
    target,
    store,
    deps,
    slept,
    /** Time passes on Google's side. */
    pass: (ms: number) => {
      now += ms;
    },
  };
}
type Bench = ReturnType<typeof bench>;

const look = (item: FakeItem): Step => ({
  do: "look",
  source_id: item.id,
  source_key: null,
});
const list = (folder: FakeItem, root = folder): Step => ({
  do: "list",
  item: FOLDER_STEP,
  source_id: folder.id,
  source_key: null,
  root: { id: root.id, key: null },
});
let copies = 0;
/** The database's "copy this one": its id for the copy chosen beforehand, as `drive_link_next` does. */
function copyOf(b: Bench, source: FakeItem, more: { kind?: "file" | "doc"; name?: string } = {}) {
  copies += 1;
  const kind = more.kind ?? "file";
  return {
    item: `00000000-0000-4000-8000-${String(copies).padStart(12, "0")}`,
    kind,
    drive_id: kind === "doc" ? null : `1Chosen${String(copies).padStart(20, "0")}`,
    source_id: source.id,
    source_key: null,
    size: source.size,
    parent_id: b.target.id,
    name: more.name ?? source.name,
  };
}
const copy = (...items: ReturnType<typeof copyOf>[]): Step => ({
  do: "copy",
  used: 0,
  root: { id: "root-folder-id", key: null },
  items,
});
const isCopy = (call: FakeCall) => call.path.endsWith("/copy");
const listed = (b: Bench) => b.store.listed.mock.calls.flatMap(([, , items]) => [...items]);

beforeEach(() => captureException.mockReset());

describe("the pasted item", () => {
  it("is read as a stranger reads it, then as the studio's account", async () => {
    const b = bench([]);
    const file = b.google.add({ name: "A001.mov", size: 5, md5: "b".repeat(32), canCopy: false });
    b.store.next.mockResolvedValueOnce(look(file));
    await runCopier(b.deps);
    expect(b.store.looked).toHaveBeenCalledExactlyOnceWith(LINK, {
      kind: "file",
      name: "A001.mov",
      size: 5,
      md5: "b".repeat(32),
      owned: false,
      can_copy: false,
      changed_at: "2026-12-01T04:00:00.000Z",
      arrived_at: "2026-12-01T04:00:00.000Z",
    });
    expect(b.store.release).toHaveBeenCalledExactlyOnceWith(LINK, false);
  });

  it("is private when only the studio's account can open it, and nothing of it is kept", async () => {
    const b = bench([]);
    const secret = b.google.folder("Salaries 2026", { open: false });
    b.store.next.mockResolvedValueOnce(look(secret));
    await runCopier(b.deps);
    expect(b.store.looked).toHaveBeenCalledExactlyOnceWith(LINK, { problem: "private" });
    // The studio's account wasn't even asked.
    expect(b.google.calls.every((call) => call.headers.authorization === undefined)).toBe(true);
  });

  it("is private when it is in its owner's bin, and a shortcut is said to be one", async () => {
    const b = bench([]);
    const binned = b.google.folder("Old", { trashed: true });
    const shortcut = b.google.add({
      name: "Music",
      mimeType: SHORTCUT_MIME,
      size: null,
      md5: null,
      shortcut: { targetId: "1TargetTargetTarget" },
    });
    b.store.next.mockResolvedValueOnce(look(binned)).mockResolvedValueOnce(look(shortcut));
    await runCopier(b.deps);
    expect(b.store.looked.mock.calls.map(([, found]) => found)).toEqual([
      { problem: "private" },
      { problem: "shortcut" },
    ]);
  });

  it("needs its key when it has one, which is stored sealed", async () => {
    const b = bench([]);
    const old = b.google.add({ name: "Old link.mov", resourceKey: "0-key" });
    b.store.next.mockResolvedValueOnce(look(old)).mockResolvedValueOnce({
      do: "look",
      source_id: old.id,
      source_key: await encryptToken("0-key", TOKEN_KEY),
    });
    await runCopier(b.deps);
    expect(b.store.looked.mock.calls.map(([, found]) => found)).toEqual([
      { problem: "private" },
      expect.objectContaining({ name: "Old link.mov" }),
    ]);
  });
});

describe("a folder of the source", () => {
  it("is listed whole, page by page, with whose each file is", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    for (let n = 0; n < 2_300; n += 1) b.google.add({ name: `${n}.jpg`, parents: [day.id] });
    b.google.folder("CAM A", { parents: [day.id] });
    b.google.add({ name: "ours.mov", parents: [day.id], owner: "studio" });
    b.google.add({ name: "Shot list", mimeType: DOC, md5: null, parents: [day.id] });
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    const calls = b.store.listed.mock.calls;
    expect(calls.map(([, folder, items, done]) => [folder, items.length, done])).toEqual([
      [FOLDER_STEP, 1_000, false],
      [FOLDER_STEP, 1_000, false],
      [FOLDER_STEP, 303, true],
    ]);
    expect(new Set(listed(b).map((item) => item.id)).size).toBe(2_303);
    expect(
      listed(b)
        .filter((item) => item.owned)
        .map((item) => item.name),
    ).toEqual(["ours.mov"]);
    expect(listed(b).filter((item) => item.kind === "folder")).toHaveLength(1);
    expect(listed(b).find((item) => item.name === "Shot list")).toMatchObject({ kind: "doc" });
  });

  it("counts what only the studio can see, and never names it", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    b.google.add({ name: "open.mov", parents: [day.id] });
    b.google.add({ name: "Passport scan.pdf", parents: [day.id], open: false });
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    expect(b.store.listed).toHaveBeenCalledExactlyOnceWith(
      LINK,
      FOLDER_STEP,
      [expect.objectContaining({ name: "open.mov" })],
      true,
      1,
    );
    expect(JSON.stringify(b.store.listed.mock.calls)).not.toContain("Passport");
  });

  it("says which folder inside is limited, and never takes an empty answer for an empty folder", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    const limited = b.google.folder("CAM B", { parents: [day.id], canList: false });
    b.google.add({ name: "hidden.mov", parents: [limited.id] });
    const empty = b.google.folder("Empty", { parents: [day.id] });
    b.store.next
      .mockResolvedValueOnce(list(day))
      .mockResolvedValueOnce(list(limited, day))
      .mockResolvedValueOnce(list(empty, day));
    await runCopier(b.deps);
    expect(listed(b).find((item) => item.name === "CAM B")).toMatchObject({ can_list: false });
    expect(b.store.missed).toHaveBeenCalledExactlyOnceWith(LINK, FOLDER_STEP, "cannot_list");
    expect(b.store.listed.mock.calls.at(-1)).toEqual([LINK, FOLDER_STEP, [], true, 0]);
  });

  it("the pasted one, just opened: asked again for a few seconds before it is called empty", async () => {
    const day = (b: Bench) => {
      const folder = b.google.folder("Day 1");
      b.google.add({ name: "a.mov", parents: [folder.id] });
      return folder;
    };
    const late = bench([]);
    late.google.lag = 2;
    late.store.next.mockResolvedValueOnce(list(day(late)));
    await runCopier(late.deps);
    expect(listed(late).map((item) => item.name)).toEqual(["a.mov"]);
    expect(late.slept).toEqual([2_000, 3_000]);

    // Longer than that: empty for now, and the database looks again by itself (pgTAP 212, 5a).
    const later = bench([]);
    later.google.lag = 100;
    later.store.next.mockResolvedValueOnce(list(day(later)));
    await runCopier(later.deps);
    expect(later.slept).toEqual([2_000, 3_000, 5_000]);
    expect(later.store.listed.mock.calls.at(-1)?.[2]).toEqual([]);

    // One inside another may well be empty: not waited for.
    const inside = bench([]);
    const root = day(inside);
    const empty = inside.google.folder("Empty", { parents: [root.id] });
    inside.store.next.mockResolvedValueOnce(list(empty, root));
    await runCopier(inside.deps);
    expect(inside.slept).toEqual([]);
  });

  it("takes what a stranger sees when Google lists nothing to the studio's account", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    for (let n = 0; n < 1_200; n += 1) {
      b.google.add({ name: `${n}.jpg`, parents: [day.id], visible: false });
    }
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    expect(b.store.listed.mock.calls.map(([, , items, done]) => [items.length, done])).toEqual([
      [1_000, false],
      [200, true],
    ]);
    // Whether it may be copied isn't known: Google says so when it is.
    expect(listed(b).every((item) => item.can_copy === null && !item.owned)).toBe(true);
  });

  it("the pasted folder itself closed since: private again", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1", { open: false });
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    expect(b.store.looked).toHaveBeenCalledExactlyOnceWith(LINK, { problem: "private" });
    expect(b.store.listed).not.toHaveBeenCalled();
  });

  it("stops at more than 20,000 files, before it has read them all", async () => {
    const b = bench([]);
    const day = b.google.folder("Everything");
    for (let n = 0; n < 25_000; n += 1) b.google.add({ name: `${n}`, parents: [day.id] });
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    expect(b.store.fails).toHaveBeenCalledExactlyOnceWith(LINK, "too_many");
    expect(b.google.calls).toHaveLength(21);
  });

  it("keeps the keys of what is in it, sealed", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    b.google.add({ name: "old.mov", parents: [day.id] });
    const [item] = b.google.children(day.id);
    // Google shows a key to whoever may see the item by its folder.
    const show = b.google.fetch;
    b.deps.fetchImpl = async (input, init) => {
      const answer = await show(input, init);
      const body = (await answer.json()) as { files?: Record<string, unknown>[] };
      for (const file of body.files ?? []) file.resourceKey = "0-secret";
      return Response.json(body);
    };
    b.store.next.mockResolvedValueOnce(list(day));
    await runCopier(b.deps);
    const [row] = listed(b) as [ListedItem];
    expect(row.id).toBe(item!.id);
    expect(row.key).not.toContain("secret");
    await expect(decryptToken(row.key!, TOKEN_KEY)).resolves.toBe("0-secret");
  });
});

describe("where the copy goes", () => {
  it("is the task's folder, then each folder under the id chosen for it", async () => {
    const b = bench([]);
    b.store.next.mockResolvedValueOnce({ do: "place" }).mockResolvedValueOnce({ do: "ids" });
    b.store.next.mockImplementationOnce(async (_, ids) => {
      expect(ids).toHaveLength(100);
      return {
        do: "make",
        used: 1,
        items: [{ item: "f1", drive_id: ids[0]!, name: "v1 - Day 1", parent_id: b.target.id }],
      };
    });
    await runCopier(b.deps);
    const [folder] = b.google.children(b.target.id);
    expect(folder).toMatchObject({
      name: "v1 - Day 1",
      owner: "studio",
      appProperties: { maxoff_copy: "f1" },
    });
    expect(b.store.made).toHaveBeenCalledExactlyOnceWith(LINK, ["f1"]);
    // The used id is not offered twice.
    expect(b.store.next.mock.calls[3]![1]).toHaveLength(99);
    expect(b.store.placed).toHaveBeenCalledExactlyOnceWith(LINK, b.target.id, "studio-account");
  });

  it("a folder an earlier run made is the same folder, and one removed since ends it with Try again", async () => {
    const b = bench([]);
    const made = b.google.studioFolder("v1 - Day 1", [b.target.id]);
    const make = (parent: string, id = made.id): Step => ({
      do: "make",
      used: 0,
      items: [{ item: "f1", drive_id: id, name: "v1 - Day 1", parent_id: parent }],
    });
    b.store.next
      .mockResolvedValueOnce(make(b.target.id))
      .mockResolvedValueOnce(make("1GoneGoneGone", "1Another0000000"));
    await runCopier(b.deps);
    expect(b.google.children(b.target.id)).toHaveLength(1);
    expect(b.store.made).toHaveBeenCalledExactlyOnceWith(LINK, ["f1"]);
    expect(b.store.fails).toHaveBeenCalledExactlyOnceWith(LINK, "folder_removed");
  });
});

describe("copying", () => {
  it("copies three at once and never more, and asks for the next as one lands", async () => {
    const b = bench([]);
    const files = Array.from({ length: 8 }, (_, n) => b.google.add({ name: `${n}.mov`, size: 10 }));
    const waiting = files.map((file) => copyOf(b, file));
    let now = 0;
    let most = 0;
    const real = b.deps.fetchImpl;
    b.deps.fetchImpl = async (input, init) => {
      if (!String(input).includes("/copy")) return real(input, init);
      now += 1;
      most = Math.max(most, now);
      await new Promise((resolve) => setTimeout(resolve, 2 + (now % 3)));
      now -= 1;
      return real(input, init);
    };
    b.store.next.mockImplementation(async (_link, _ids, free) => {
      const items = waiting.splice(0, free);
      return items.length > 0 ? copy(...items) : { do: "nothing" };
    });
    const report = await runCopier(b.deps);
    expect(most).toBe(3);
    expect(report).toEqual({ on: true, links: 1, copied: 8, held: 0 });
    expect(b.google.children(b.target.id).map((file) => file.name)).toHaveLength(8);
    expect(b.store.copied).toHaveBeenCalledTimes(8);
  });

  it("starts nothing new when its time is up, lets the open one finish, and comes back", async () => {
    const b = bench([]);
    const [one, two] = [b.google.add({ name: "1.mov" }), b.google.add({ name: "2.mov" })];
    b.store.next.mockResolvedValueOnce(copy(copyOf(b, one))).mockImplementation(async () => {
      b.pass(RUN_MS);
      return copy(copyOf(b, two));
    });
    await runCopier(b.deps);
    expect(b.store.next).toHaveBeenCalledTimes(2);
    expect(b.google.called("POST", /\/copy$/)).toHaveLength(2);
    expect(b.store.release).toHaveBeenCalledExactlyOnceWith(LINK, true);
  });

  it("the line drops after Google did it: the copy is found, and there is one", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "clip.mov", size: 7 }));
    b.google.faults = [{ when: isCopy, times: 1, drop: "after" }];
    b.store.next.mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.store.copied).toHaveBeenCalledExactlyOnceWith(LINK, item.item, {
      id: item.drive_id,
      size: 7,
      md5: expect.any(String) as string,
    });
    expect(b.google.children(b.target.id)).toHaveLength(1);
  });

  it("the line drops before Google did it: asked for again later, under the same id", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "clip.mov" }));
    b.google.faults = [{ when: isCopy, times: 1, drop: "before" }];
    b.store.next
      .mockResolvedValueOnce(copy(item))
      .mockResolvedValueOnce(NOTHING)
      .mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.store.missed).toHaveBeenCalledExactlyOnceWith(LINK, item.item, "again");
    expect(b.google.children(b.target.id).map((file) => file.id)).toEqual([item.drive_id]);
  });

  it("no answer in time: left as asked for, never asked twice in the run", async () => {
    const b = bench([]);
    b.deps.fetchImpl = patientFetch(b.google.fetch, 20);
    const item = copyOf(b, b.google.add({ name: "90 GB.mov" }));
    b.google.faults = [{ when: isCopy, hang: "after" }];
    b.store.next.mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.store.missed).not.toHaveBeenCalled();
    expect(b.store.copied).not.toHaveBeenCalled();
    expect(b.google.called("POST", /\/copy$/)).toHaveLength(1);
    // Ten minutes later it is looked for, and there.
    b.google.faults = [];
    b.store.claim.mockResolvedValueOnce([LINK]);
    b.store.next.mockResolvedValueOnce({
      do: "find",
      items: [{ ...item, asked: true }],
    });
    await runCopier(b.deps);
    expect(b.store.copied).toHaveBeenCalledOnce();
    expect(b.google.children(b.target.id)).toHaveLength(1);
  });

  it("looked for and in Drive's bin, in a folder that is fine: not in, and Try again makes a new one", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "90 GB.mov" }));
    b.store.next.mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    b.store.copied.mockClear();
    b.google.items.get(item.drive_id!)!.trashed = true;
    b.store.claim.mockResolvedValueOnce([LINK]);
    b.store.next.mockResolvedValueOnce({ do: "find", items: [{ ...item, asked: true }] });
    await runCopier(b.deps);
    expect(b.store.missed).toHaveBeenCalledExactlyOnceWith(LINK, item.item, "gone");
    expect(b.store.copied).not.toHaveBeenCalled();
    expect(b.store.folderGone).not.toHaveBeenCalled();
  });

  it("looked for and not there: asked for again", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "clip.mov" }));
    b.store.next.mockResolvedValueOnce({ do: "find", items: [{ ...item, asked: true }] });
    await runCopier(b.deps);
    expect(b.store.missed).toHaveBeenCalledExactlyOnceWith(LINK, item.item, "again");
  });

  it("a Google document is copied once, though the first try never answered", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "Shot list", mimeType: DOC, md5: null }), {
      kind: "doc",
    });
    b.google.faults = [{ when: isCopy, times: 1, drop: "after" }];
    b.store.next
      .mockResolvedValueOnce(copy(item))
      .mockResolvedValueOnce(NOTHING)
      .mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.google.children(b.target.id)).toHaveLength(1);
    expect(b.store.copied).toHaveBeenCalledTimes(2);
  });

  it("Google busy: waits longer each time and goes on; the whole studio rests when it lasts", async () => {
    const b = bench([]);
    const [one, two] = [b.google.add({ name: "1.mov" }), b.google.add({ name: "2.mov" })];
    const busy = {
      status: 403,
      reason: "userRateLimitExceeded",
      message: "User rate limit exceeded.",
    };
    b.google.faults = [{ when: isCopy, times: 3, refuse: busy }];
    const [first, second] = [copyOf(b, one), copyOf(b, two)];
    b.store.next.mockResolvedValueOnce(copy(first));
    await runCopier(b.deps);
    expect(b.slept).toEqual([1_000, 2_000, 4_000]);
    expect(b.store.copied).toHaveBeenCalledOnce();

    b.slept.length = 0;
    b.google.faults = [{ when: isCopy, refuse: busy }];
    b.store.claim.mockResolvedValueOnce([LINK]);
    b.store.next.mockResolvedValueOnce(copy(second));
    await runCopier(b.deps);
    expect(b.slept).toEqual([1_000, 2_000, 4_000, 8_000, 16_000]);
    expect(b.store.rests).toHaveBeenCalledExactlyOnceWith(LINK, [second.item], "busy");
    expect(b.store.missed).not.toHaveBeenCalled();
  });

  it("the day's limit, in Google's words: no waiting for it", async () => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "clip.mov" }));
    b.google.faults = [
      {
        when: isCopy,
        refuse: { status: 403, reason: "uploadLimitExceeded", message: "Upload limit" },
      },
    ];
    b.store.next.mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.slept).toEqual([]);
    expect(b.store.rests).toHaveBeenCalledExactlyOnceWith(LINK, [item.item], "daily_limit");
  });

  it.each([
    ["its owner turned copying off", { canCopy: false }, "copy_off"],
    ["the original is gone", { visible: false }, "no_access"],
  ] as const)("%s: named, and the rest goes on", async (_, item, why) => {
    const b = bench([]);
    const bad = copyOf(b, b.google.add({ name: "bad.mov", ...item }));
    const good = copyOf(b, b.google.add({ name: "good.mov" }));
    b.store.next.mockResolvedValueOnce(copy(bad, good));
    const report = await runCopier(b.deps);
    expect(b.store.missed).toHaveBeenCalledExactlyOnceWith(LINK, bad.item, why);
    expect(report.copied).toBe(1);
  });

  it.each([
    [
      "Google says the Drive is full",
      (b: Bench): void => void (b.google.usedBytes = b.google.totalBytes),
      "no_room",
    ],
    [
      "the task's folder was deleted",
      (b: Bench): void => void b.google.items.delete(b.target.id),
      "folder_removed",
    ],
    [
      "the task's folder is in the bin",
      (b: Bench): void => void (b.target.trashed = true),
      "folder_removed",
    ],
  ] as const)("%s: the link ends, and says so", async (_, happens, why) => {
    const b = bench([]);
    const item = copyOf(b, b.google.add({ name: "clip.mov", size: 10 }));
    happens(b);
    b.store.next.mockResolvedValueOnce(copy(item));
    await runCopier(b.deps);
    expect(b.store.fails).toHaveBeenCalledExactlyOnceWith(LINK, why);
    expect(b.store.copied).not.toHaveBeenCalled();
  });

  it("one folder of the copy removed in Drive: that one is told, and the rest goes on", async () => {
    const b = bench([]);
    const top = b.google.studioFolder("v1 - Day 1", [b.target.id]);
    const camA = b.google.studioFolder("CAM A", [top.id]);
    b.store.topOf.mockResolvedValue(top.id);
    camA.trashed = true;
    const into = (folder: FakeItem, name: string) => ({
      ...copyOf(b, b.google.add({ name })),
      parent_id: folder.id,
    });
    const [inside, beside] = [into(camA, "a.mov"), into(top, "b.mov")];
    b.store.next.mockResolvedValueOnce(copy(inside, beside));
    const report = await runCopier(b.deps);
    expect(b.store.folderGone).toHaveBeenCalledExactlyOnceWith(LINK, camA.id);
    expect(b.store.fails).not.toHaveBeenCalled();
    expect(report.copied).toBe(1);
    // A folder that was to be made in it, too.
    b.google.items.delete(camA.id);
    b.store.claim.mockResolvedValueOnce([LINK]);
    b.store.next.mockResolvedValueOnce({
      do: "make",
      used: 0,
      items: [{ item: "f1", drive_id: "1NewFolderNewFolder", name: "Audio", parent_id: camA.id }],
    });
    await runCopier(b.deps);
    expect(b.store.folderGone).toHaveBeenCalledTimes(2);
    // The top of the copy: the whole of it.
    top.trashed = true;
    b.store.claim.mockResolvedValueOnce([LINK]);
    b.store.next.mockResolvedValueOnce(copy(into(top, "c.mov")));
    await runCopier(b.deps);
    expect(b.store.fails).toHaveBeenCalledExactlyOnceWith(LINK, "folder_removed");
  });

  it("before a link is refused for want of room, Google's own count is read again, whatever its age", async () => {
    const b = bench([{ do: "space" }]);
    await runCopier(b.deps);
    // Once as every run begins (an old count only), once because the database asked.
    expect(vi.mocked(b.deps.freshSpace).mock.calls).toEqual([["org-1"], ["org-1", true]]);
    expect(b.store.next).toHaveBeenCalledTimes(2);
    expect(b.store.release).toHaveBeenCalledExactlyOnceWith(LINK, false);
  });

  it("a count that can't be read, or can't be kept, is tried again later: never refused on the old one, never round and round", async () => {
    const silent = bench([{ do: "space" }]);
    vi.mocked(silent.deps.freshSpace).mockImplementation(async (_, now) => {
      if (now) throw new DriveNoAnswerError(false);
    });
    await runCopier(silent.deps);
    expect(silent.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, false);

    const unkept = bench([{ do: "space" }, { do: "space" }, { do: "space" }]);
    const report = await runCopier(unkept.deps);
    expect(unkept.store.next).toHaveBeenCalledTimes(2);
    expect(unkept.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, false);
    expect(captureException).toHaveBeenCalledOnce();
    expect(report.held).toBe(1);
    expect(unkept.store.fails).not.toHaveBeenCalled();
  });

  it("a copy that differs: the original is read again before it is called wrong", async () => {
    const b = bench([]);
    const file = b.google.add({ name: "clip.mov", size: 10, md5: "a".repeat(32) });
    const item = copyOf(b, file);
    b.store.copied.mockResolvedValueOnce("differs").mockResolvedValueOnce("again");
    b.store.next.mockResolvedValueOnce(copy(item));
    const report = await runCopier(b.deps);
    expect(b.store.copied.mock.calls[1]).toEqual([
      LINK,
      item.item,
      { id: item.drive_id, size: 10, md5: "a".repeat(32) },
      { size: 10, md5: "a".repeat(32), changed_at: file.modifiedTime },
    ]);
    expect(report.copied).toBe(0);
  });

  it("an older copy gets a name that says so; one removed since needs none", async () => {
    const b = bench([]);
    const old = b.google.add({ name: "clip.mov", owner: "studio", parents: [b.target.id] });
    b.store.next.mockResolvedValueOnce({
      do: "aside",
      items: [
        { item: "i1", drive_id: old.id, name: "clip.mov" },
        { item: "i2", drive_id: "1GoneGoneGone", name: "b.mov" },
      ],
    });
    await runCopier(b.deps);
    expect(b.google.items.get(old.id)?.name).toBe("clip (older copy).mov");
    expect(b.store.asided.mock.calls.map(([, items]) => items)).toEqual([["i1"], ["i2"]]);
  });
});

describe("Leave out and Put back", () => {
  const put = (what: "trash" | "untrash", item: string, b: Bench, account = "studio-account") =>
    void b.store.next.mockResolvedValueOnce({
      do: what,
      drive_id: item,
      parent_id: b.target.id,
      account_sub: account,
    });

  it("moves the one top item to Drive's trash and back, and never touches the source", async () => {
    const b = bench([]);
    const source = b.google.add({ name: "clip.mov" });
    const top = b.google.studioFolder("v1 - Day 1", [b.target.id]);
    put("trash", top.id, b);
    await lookAtLink(b.deps, LINK.linkId);
    expect(b.google.items.get(top.id)?.trashed).toBe(true);
    b.store.claim.mockResolvedValueOnce([LINK]);
    put("untrash", top.id, b);
    await lookAtLink(b.deps, LINK.linkId);
    expect(b.google.items.get(top.id)?.trashed).toBe(false);
    expect(b.store.cleaned.mock.calls.map(([, outcome]) => outcome)).toEqual([
      { ok: true, there: true },
      { ok: true, there: true },
    ]);
    expect(b.google.called("PATCH", /files/).every((call) => call.path.endsWith(top.id))).toBe(
      true,
    );
    expect(source.trashed).toBe(false);
  });

  it("leaves one somebody moved elsewhere in Drive where it is; says when it is gone", async () => {
    const b = bench([]);
    const top = b.google.studioFolder("v1 - Day 1", [b.google.studioFolder("Finals").id]);
    put("trash", top.id, b);
    put("trash", "1GoneGoneGone", b);
    put("trash", top.id, b, "another-account");
    await lookAtLink(b.deps, LINK.linkId);
    expect(top.trashed).toBe(false);
    expect(b.store.cleaned.mock.calls.map(([, outcome]) => outcome)).toEqual([
      { ok: false, error: "moved" },
      { ok: true, there: false },
      { ok: false, error: "other_account" },
    ]);
  });
});

describe("how a run ends", () => {
  it("a tap's look never copies, and ends with its time", async () => {
    const b = bench([]);
    const day = b.google.folder("Day 1");
    b.google.faults = [{ when: (call) => call.query.has("q"), hang: "before" }];
    b.deps.fetchImpl = patientFetch(b.google.fetch, 5_000, AbortSignal.timeout(20));
    b.store.next.mockResolvedValueOnce(look(day)).mockResolvedValueOnce(list(day));
    await lookAtLink(b.deps, LINK.linkId);
    expect(b.store.claim).toHaveBeenCalledExactlyOnceWith(LINK.linkId, 1);
    expect(b.store.next.mock.calls.map(([, , slots]) => slots)).toEqual([0, 0]);
    // Due again at once: the every-minute job lists it.
    expect(b.store.release).toHaveBeenCalledExactlyOnceWith(LINK, true);
    expect(b.store.waits).not.toHaveBeenCalled();
  });

  it("Google down while looking: tried again later, and it isn't a crash of ours", async () => {
    const b = bench([]);
    b.google.faults = [{ when: () => true, refuse: { status: 503 } }];
    b.store.next.mockResolvedValueOnce(look(b.google.folder("Day 1")));
    const report = await runCopier(b.deps);
    expect(b.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, false);
    expect(b.store.release).not.toHaveBeenCalled();
    expect(report.held).toBe(1);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("Google busy while listing: as long as it says so, it is not a failure", async () => {
    const b = bench([]);
    b.google.faults = [{ when: () => true, refuse: { status: 429, reason: "rateLimitExceeded" } }];
    b.store.next.mockResolvedValueOnce(look(b.google.folder("Day 1")));
    await runCopier(b.deps);
    expect(b.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, true);
  });

  it("MaxOff's key refused: told to us, never to people as a private link", async () => {
    const b = bench([]);
    b.deps.apiKey = "wrong";
    b.store.next.mockResolvedValueOnce(look(b.google.folder("Day 1")));
    await runCopier(b.deps);
    expect(b.store.looked).not.toHaveBeenCalled();
    expect(b.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, false);
    expect(captureException).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "DriveKeyRefusedError" }),
    );
  });

  it("a fault of ours is reported, once the open copies are in", async () => {
    const b = bench([]);
    const [one, two] = [b.google.add({ name: "1.mov" }), b.google.add({ name: "2.mov" })];
    b.store.next.mockResolvedValueOnce(copy(copyOf(b, one), copyOf(b, two)));
    b.store.copied.mockRejectedValueOnce(new Error("boom")).mockResolvedValue("checked");
    await runCopier(b.deps);
    expect(captureException).toHaveBeenCalledExactlyOnceWith(new Error("boom"));
    expect(b.store.copied).toHaveBeenCalledTimes(2);
    expect(b.store.waits).toHaveBeenCalledExactlyOnceWith(LINK, false);
  });

  it("another run holds the link by now: nothing more is written, and nothing reported", async () => {
    const b = bench([]);
    const lost = { message: "CONFLICT", code: "P0001" };
    b.store.next.mockRejectedValueOnce(lost);
    b.store.release.mockRejectedValueOnce(lost);
    await runCopier(b.deps);
    expect(b.store.waits).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("the Drive waits to be reconnected: the job ends instead of asking again and again", async () => {
    const b = bench([]);
    b.deps.drive = async () => null;
    b.store.claim.mockReset().mockResolvedValue([LINK]);
    b.store.next.mockResolvedValue(look(b.google.folder("Day 1")));
    const report = await runCopier(b.deps);
    expect(b.store.claim).toHaveBeenCalledOnce();
    expect(b.store.release).toHaveBeenCalledExactlyOnceWith(LINK, false);
    expect(report.held).toBe(1);
  });

  it("several links due share the three places, so a small one never waits for a big one", async () => {
    const links = ["a", "b", "c"].map((id) => ({ ...LINK, linkId: id }));
    const b = bench([], links);
    await runCopier(b.deps);
    expect(b.store.next.mock.calls.map(([link, , slots]) => [link.linkId, slots])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 1],
    ]);
    const two = bench([], links.slice(0, 2));
    await runCopier(two.deps);
    expect(two.store.next.mock.calls.map(([, , slots]) => slots)).toEqual([2, 1]);
  });
});

describe("the look a tap starts, after its answer", () => {
  it("also notices a timer that has stopped, which sends what was reported; it never throws", async () => {
    reportStoppedJobs.mockClear();
    // Nothing is set up here, so there is nothing to look with.
    await expect(lookNow("11111111-1111-4111-8111-111111111112")).resolves.toBeUndefined();
    expect(reportStoppedJobs).toHaveBeenCalledOnce();
  });
});
