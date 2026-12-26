import { describe, expect, it } from "vitest";

import {
  copiedFile,
  copiesMarked,
  COPY_MARKER,
  copyFile,
  copyProblem,
  DriveKeyRefusedError,
  DriveNoAnswerError,
  driveTrouble,
  listFolder,
  makeCopyFolder,
  newFileIds,
  olderCopyName,
  patientFetch,
  resourceKeyHeader,
  SHORTCUT_MIME,
  sourceItem,
  strangerChildren,
  strangerItem,
} from "./copy";
import { FakeDrive, type FakeItem } from "./fake-drive.test-util";
import { DriveApiError, DriveAuthError } from "./google";

const DOC = "application/vnd.google-apps.document";

function drive() {
  const google = new FakeDrive();
  const target = google.studioFolder("22 - Brand reel");
  return { google, target, token: google.token };
}

describe("what a pasted item is", () => {
  it("reads a file with its size, checksum and whether it may be copied", async () => {
    const { google, token } = drive();
    const file = google.add({ name: "A001.mov", size: 5, md5: "B".repeat(32), canCopy: false });
    await expect(sourceItem(google.fetch, token, file_(file))).resolves.toMatchObject({
      id: file.id,
      name: "A001.mov",
      kind: "file",
      sizeBytes: 5,
      md5: "b".repeat(32),
      canCopy: false,
      ownedByMe: false,
      trashed: false,
    });
  });

  it("tells folders, Google documents and shortcuts apart", async () => {
    const { google, token } = drive();
    const folder = google.folder("Day 1");
    const doc = google.add({ name: "Shot list", mimeType: DOC, md5: null });
    const link = google.add({
      name: "Music",
      mimeType: SHORTCUT_MIME,
      size: null,
      md5: null,
      shortcut: { targetId: "1TargetTargetTarget", targetResourceKey: "0-key" },
    });
    const app = google.add({
      name: "Board",
      mimeType: "application/vnd.google-apps.drive-sdk.1234",
      size: null,
      md5: null,
    });
    // A folder is not "copied" itself, so Google's "cannot copy" on it means nothing.
    await expect(sourceItem(google.fetch, token, file_(folder))).resolves.toMatchObject({
      kind: "folder",
      canCopy: true,
      sizeBytes: null,
    });
    await expect(sourceItem(google.fetch, token, file_(doc))).resolves.toMatchObject({
      kind: "doc",
      md5: null,
    });
    await expect(sourceItem(google.fetch, token, file_(link))).resolves.toMatchObject({
      kind: "shortcut",
      shortcut: { targetId: "1TargetTargetTarget", targetResourceKey: "0-key" },
    });
    await expect(sourceItem(google.fetch, token, file_(app))).resolves.toMatchObject({
      kind: "shortcut",
      shortcut: null,
    });
  });

  it("answers null when Google shows the studio nothing, and throws on an outage", async () => {
    const { google, token } = drive();
    const file = google.add({ name: "private.mov", visible: false });
    await expect(sourceItem(google.fetch, token, file_(file))).resolves.toBeNull();
    await expect(
      sourceItem(google.fetch, token, { id: "1NoSuchFile", resourceKey: null }),
    ).resolves.toBeNull();
    google.faults = [{ when: () => true, refuse: { status: 503 } }];
    await expect(sourceItem(google.fetch, token, file_(file))).rejects.toMatchObject({
      status: 503,
    });
  });

  it("sends the resource key a link-shared item needs", async () => {
    const { google, token } = drive();
    const file = google.add({ name: "old.mov", resourceKey: "0-abc" });
    await expect(
      sourceItem(google.fetch, token, { id: file.id, resourceKey: null }),
    ).resolves.toBeNull();
    await expect(
      sourceItem(google.fetch, token, { id: file.id, resourceKey: "0-abc" }),
    ).resolves.toMatchObject({ name: "old.mov", resourceKey: "0-abc" });
  });

  it("builds the header Google documents, and never lets a key break out of it", () => {
    expect(
      resourceKeyHeader([
        { id: "a", resourceKey: "1" },
        { id: "b", resourceKey: null },
        { id: "c", resourceKey: "2" },
        { id: "a", resourceKey: "1" },
      ]),
    ).toEqual({ "X-Goog-Drive-Resource-Keys": "a/1,c/2" });
    expect(resourceKeyHeader([{ id: "a", resourceKey: null }])).toEqual({});
    expect(resourceKeyHeader([{ id: "a", resourceKey: "x\r\nX-Evil: 1" }])).toEqual({});
  });
});

describe("as a stranger", () => {
  const as = (google: FakeDrive) => [google.fetch, google.apiKey] as const;

  it("sees what anyone with the link sees, and sends no account", async () => {
    const { google } = drive();
    const open = google.add({ name: "open.mov", size: 5 });
    const shared = google.add({ name: "shared with the studio.mov", open: false });
    const binned = google.add({ name: "binned.mov", trashed: true });
    await expect(strangerItem(...as(google), file_(open))).resolves.toMatchObject({
      name: "open.mov",
      sizeBytes: 5,
    });
    await expect(strangerItem(...as(google), file_(shared))).resolves.toBeNull();
    await expect(strangerItem(...as(google), file_(binned))).resolves.toBeNull();
    expect(google.calls.every((call) => call.headers.authorization === undefined)).toBe(true);
    // The key is in a header: an address may end up in a log.
    expect(google.calls.some((call) => call.query.has("key"))).toBe(false);
  });

  it("lists a whole folder, and tells a closed or limited one from an empty one", async () => {
    const { google } = drive();
    const day = google.folder("Day 1");
    for (let i = 0; i < 5; i += 1) google.add({ name: `${i}.mov`, parents: [day.id] });
    google.add({ name: "closed.mov", parents: [day.id], open: false });
    google.pageSize = 2;
    const children = (folder: FakeItem, most = 100) =>
      strangerChildren(...as(google), { folder: file_(folder), most });
    const seen = await children(day);
    expect(seen instanceof Map && [...seen.values()].map((item) => item.name)).toEqual([
      "0.mov",
      "1.mov",
      "2.mov",
      "3.mov",
      "4.mov",
    ]);
    await expect(children(google.folder("Empty"))).resolves.toEqual(new Map());
    await expect(children(google.folder("Limited", { canList: false }))).resolves.toBeNull();
    await expect(children(google.folder("Closed", { open: false }))).resolves.toBeNull();
    await expect(children(day, 3)).resolves.toBe("too_many");
  });

  it.each([
    ["too many were asked at once", { status: 403, reason: "rateLimitExceeded" }],
    ["Google is down", { status: 503 }],
  ])("%s: never read as a private link", async (_, refuse) => {
    const { google } = drive();
    const file = google.add({ name: "open.mov" });
    google.faults = [{ when: () => true, refuse }];
    const look = strangerItem(...as(google), file_(file));
    await expect(look).rejects.toBeInstanceOf(DriveApiError);
    await expect(look).rejects.not.toBeInstanceOf(DriveKeyRefusedError);
  });

  it.each([
    ["a wrong key", { status: 400, reason: "badRequest", message: "API key not valid." }],
    [
      "the Drive API switched off in the key's project",
      { status: 403, reason: "accessNotConfigured", message: "…in project 1234567890 before…" },
    ],
    [
      "a key for another API",
      { status: 403, reason: "forbidden", message: "Requests to this API … are blocked." },
    ],
    [
      "a key for websites only",
      { status: 403, reason: "forbidden", message: "Requests from referer <empty> are blocked." },
    ],
    ["a page instead of an answer", { status: 403 }],
  ])("%s: MaxOff's to put right, never the link's fault", async (_, refuse) => {
    const { google } = drive();
    const file = google.add({ name: "open.mov" });
    google.faults = [{ when: () => true, refuse }];
    const look = strangerItem(...as(google), file_(file));
    await expect(look).rejects.toBeInstanceOf(DriveKeyRefusedError);
    // Google's words can name the key's project: they go nowhere.
    await expect(look).rejects.not.toThrow(/project|referer|API key/i);
  });

  it.each([
    ["sign in first", { status: 401, reason: "required", message: "Login Required" }],
    ["not for you", { status: 403, reason: "insufficientFilePermissions" }],
    ["for members of its shared drive", { status: 403, reason: "teamDriveMembershipRequired" }],
    ["no such file, says Google", { status: 404, reason: "notFound" }],
  ])("%s: the link isn't open", async (_, refuse) => {
    const { google } = drive();
    const file = google.add({ name: "closed.mov" });
    google.faults = [{ when: () => true, refuse }];
    await expect(strangerItem(...as(google), file_(file))).resolves.toBeNull();
  });
});

describe("no answer", () => {
  it("is told as one: the line dropped, or the call gave up", async () => {
    const { google, token } = drive();
    const file = google.add({ name: "a.mov" });
    google.faults = [{ when: () => true, times: 1, drop: "before" }];
    const patient = patientFetch(google.fetch, 20);
    await expect(sourceItem(patient, token, file_(file))).rejects.toMatchObject({
      name: "DriveNoAnswerError",
      timedOut: false,
    });
    google.faults = [{ when: () => true, hang: "before" }];
    await expect(sourceItem(patient, token, file_(file))).rejects.toMatchObject({ timedOut: true });
    const over = patientFetch(google.fetch, 60_000, AbortSignal.timeout(10));
    await expect(sourceItem(over, token, file_(file))).rejects.toMatchObject({ timedOut: true });
    expect(driveTrouble(new DriveNoAnswerError(true))).toBe("unanswered");
  });

  it("one that stops in its middle is no answer: not a closed link, not half a folder", async () => {
    const { google, token } = drive();
    const day = google.folder("Day 1");
    for (let n = 0; n < 5; n += 1) google.add({ name: `${n}.jpg`, parents: [day.id] });
    google.pageSize = 2;
    /** Google's answer up to its middle, and then the line drops, or something else comes back. */
    const cut = (which: (url: string) => boolean, then: "drop" | "page"): typeof fetch =>
      (async (input: string, init: RequestInit) => {
        const answer = await google.fetch(input, init);
        if (!which(String(input))) return answer;
        if (then === "page") return new Response("<html>Sorry…</html>", { status: 200 });
        const half = (await answer.text()).slice(0, 40);
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(half));
            controller.error(new TypeError("terminated"));
          },
        });
        return new Response(body, { status: 200, headers: answer.headers });
      }) as typeof fetch;
    const noAnswer = { name: "DriveNoAnswerError", timedOut: false };
    for (const then of ["drop", "page"] as const) {
      const always = patientFetch(
        cut(() => true, then),
        5_000,
      );
      await expect(strangerItem(always, google.apiKey, file_(day))).rejects.toMatchObject(noAnswer);
      await expect(sourceItem(always, token, file_(day))).rejects.toMatchObject(noAnswer);
      const second = patientFetch(
        cut((url) => url.includes("pageToken"), then),
        5_000,
      );
      await expect(
        strangerChildren(second, google.apiKey, { folder: file_(day), most: 100 }),
      ).rejects.toMatchObject(noAnswer);
    }
    const whole = patientFetch(google.fetch, 5_000);
    await expect(
      strangerChildren(whole, google.apiKey, { folder: file_(day), most: 100 }),
    ).resolves.toHaveProperty("size", 5);
  });
});

describe("the name an older copy gets", () => {
  it.each([
    ["clip.mp4", "clip (older copy).mp4"],
    ["v1 - Day 1", "v1 - Day 1 (older copy)"],
    ["archive.tar.gz", "archive.tar (older copy).gz"],
    [".env", " (older copy).env"],
    ["Mr. Kim's notes", "Mr. Kim's notes (older copy)"],
  ])("%s becomes %s", (name, older) => expect(olderCopyName(name)).toBe(older));
});

describe("listing a folder", () => {
  it("reads every page and leaves out what is in the bin", async () => {
    const { google, token } = drive();
    const folder = google.folder("Day 1");
    for (let i = 0; i < 5; i += 1) google.add({ name: `${i}.mov`, parents: [folder.id] });
    google.add({ name: "binned.mov", parents: [folder.id], trashed: true });
    google.pageSize = 2;
    const names: string[] = [];
    let pageToken: string | null = null;
    let pages = 0;
    do {
      const page = await listFolder(google.fetch, token, { folder: file_(folder), pageToken });
      names.push(...page.items.map((item) => item.name));
      pageToken = page.nextPageToken;
      pages += 1;
    } while (pageToken);
    expect(names).toEqual(["0.mov", "1.mov", "2.mov", "3.mov", "4.mov"]);
    expect(pages).toBe(3);
    const query = google.calls[0]!.query;
    expect(query.get("pageSize")).toBe("1000");
    expect(query.get("supportsAllDrives")).toBe("true");
    expect(query.get("includeItemsFromAllDrives")).toBe("true");
  });

  it("refuses a listing Google calls incomplete", async () => {
    const { google, token } = drive();
    const folder = google.folder("Day 1");
    const partial = async () =>
      new Response(JSON.stringify({ files: [], incompleteSearch: true }), { status: 200 });
    const listing = listFolder(partial, token, { folder: file_(folder), pageToken: null });
    await expect(listing).rejects.toMatchObject({ reason: "incompleteSearch" });
    await listing.catch((error: unknown) => expect(driveTrouble(error)).toBe("unanswered"));
  });
});

describe("copying one file", () => {
  it("copies it on Google's side into the named folder, under the chosen id, with the marker", async () => {
    const { google, target, token } = drive();
    const file = google.add({ name: "A001.mov", size: 42 });
    const [id] = await newFileIds(google.fetch, token, 1);
    const copy = await copyFile(google.fetch, token, {
      source: file_(file),
      targetId: id!,
      parentId: target.id,
      name: "v1 - A001.mov",
      marker: "row-1",
      description: "Copied by MaxOff",
    });
    expect(copy).toEqual({
      id,
      size: 42,
      md5: file.md5,
      parents: [target.id],
      trashed: false,
    });
    expect(google.items.get(id!)).toMatchObject({
      name: "v1 - A001.mov",
      owner: "studio",
      appProperties: { [COPY_MARKER]: "row-1" },
      description: "Copied by MaxOff",
    });
    // The original is untouched.
    expect(google.items.get(file.id)).toEqual(file);
  });

  it("makes no second copy when the first answer never came", async () => {
    const { google, target, token } = drive();
    const file = google.add({ name: "A001.mov" });
    const [id] = await newFileIds(google.fetch, token, 1);
    const ask = () =>
      copyFile(google.fetch, token, {
        source: file_(file),
        targetId: id!,
        parentId: target.id,
        name: file.name,
        marker: "row-1",
      });
    google.faults = [{ when: (call) => call.path.endsWith("/copy"), times: 1, drop: "after" }];
    await expect(ask()).rejects.toThrow("fetch failed");
    await expect(ask()).resolves.toBe("taken");
    expect(google.copies()).toHaveLength(1);
    await expect(copiedFile(google.fetch, token, id!)).resolves.toMatchObject({ md5: file.md5 });
  });

  it("finds a Google document's earlier copy by its marker", async () => {
    const { google, target, token } = drive();
    const doc = google.add({ name: "Shot list", mimeType: DOC, md5: null });
    const ask = () =>
      copyFile(google.fetch, token, {
        source: file_(doc),
        targetId: null,
        parentId: target.id,
        name: doc.name,
        marker: "row-7",
      });
    google.faults = [{ when: (call) => call.path.endsWith("/copy"), times: 1, drop: "after" }];
    await expect(ask()).rejects.toThrow("fetch failed");
    const found = await copiesMarked(google.fetch, token, { parentId: target.id, marker: "row-7" });
    expect(found).toHaveLength(1);
    await expect(
      copiesMarked(google.fetch, token, { parentId: target.id, marker: "row-8" }),
    ).resolves.toEqual([]);
  });

  it("makes a folder once, whatever the first answer was", async () => {
    const { google, target, token } = drive();
    const [id] = await newFileIds(google.fetch, token, 1);
    const make = () =>
      makeCopyFolder(google.fetch, token, {
        id: id!,
        name: "v1 - Day 1",
        parentId: target.id,
        marker: "row-2",
      });
    google.faults = [{ when: (call) => call.method === "POST", times: 1, drop: "after" }];
    await expect(make()).rejects.toThrow("fetch failed");
    await expect(make()).resolves.toEqual({ id });
    expect(google.children(target.id)).toHaveLength(1);
  });

  it("asks for at most 1,000 ids", async () => {
    const { google, token } = drive();
    await expect(newFileIds(google.fetch, token, 5_000)).resolves.toHaveLength(1000);
  });
});

describe("is a copy whole?", () => {
  const good = { id: "x", size: 10, md5: "a".repeat(32), parents: ["p"], trashed: false };
  const file = { kind: "file", sizeBytes: 10, md5: "a".repeat(32), parentId: "p" } as const;
  it.each([
    [good, file, null],
    [null, file, "missing"],
    [{ ...good, trashed: true }, file, "missing"],
    [{ ...good, parents: ["q"] }, file, "wrong_folder"],
    [{ ...good, size: 9 }, file, "mismatch"],
    [{ ...good, md5: "b".repeat(32) }, file, "mismatch"],
    // A copy with no checksum is not taken on trust when the original has one.
    [{ ...good, md5: null }, file, "mismatch"],
    [{ ...good, size: 99, md5: null }, { ...file, kind: "doc" as const }, null],
  ])("%j against %j: %s", (copy, expected, problem) => {
    expect(copyProblem(copy, expected)).toBe(problem);
  });
});

describe("what a refusal means", () => {
  const refused = (status: number, reason: string | null = null, message = "x") =>
    new DriveApiError(message, status, reason);
  it.each([
    [new DriveAuthError("no"), "reconnect"],
    [refused(403, "userRateLimitExceeded"), "slow_down"],
    [refused(403, "rateLimitExceeded"), "slow_down"],
    [refused(429), "slow_down"],
    // The project's own cap, not the 750 GB a day.
    [refused(403, "dailyLimitExceeded"), "slow_down"],
    [refused(403, "userRateLimitExceeded", "Daily upload limit reached"), "daily_limit"],
    [refused(403, "storageQuotaExceeded"), "no_space"],
    [refused(404, "notFound"), "no_access"],
    [refused(404), "no_access"],
    [refused(403, "appNotAuthorizedToFile"), "no_access"],
    [refused(403, "downloadQuotaExceeded"), "source_busy"],
    [refused(403, "numChildrenInNonRootLimitExceeded"), "folder_limit"],
    [refused(403, "cannotCopyFile"), "refused"],
    [refused(400, "invalid"), "refused"],
    [refused(500), "unanswered"],
    [refused(503, null), "unanswered"],
    [new TypeError("fetch failed"), "unanswered"],
    [new DOMException("timed out", "TimeoutError"), "unanswered"],
  ])("%s", (error, trouble) => {
    expect(driveTrouble(error)).toBe(trouble);
  });

  it("carries Google's own reason out of a real answer", async () => {
    const { google, target, token } = drive();
    const file = google.add({ name: "locked.mov", canCopy: false });
    const copy = copyFile(google.fetch, token, {
      source: file_(file),
      targetId: null,
      parentId: target.id,
      name: file.name,
      marker: "row-1",
    });
    await expect(copy).rejects.toMatchObject({ status: 403, reason: "cannotCopyFile" });
    google.token = "another";
    await expect(sourceItem(google.fetch, token, file_(file))).rejects.toBeInstanceOf(
      DriveAuthError,
    );
  });
});

function file_(item: { id: string; resourceKey: string | null }) {
  return { id: item.id, resourceKey: item.resourceKey };
}
