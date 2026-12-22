import { describe, expect, it } from "vitest";

import {
  copiedFile,
  copiesMarked,
  COPY_MARKER,
  copyFile,
  copyProblem,
  driveTrouble,
  listFolder,
  makeCopyFolder,
  newFileIds,
  resourceKeyHeader,
  SHORTCUT_MIME,
  sourceItem,
} from "./copy";
import { FakeDrive } from "./fake-drive.test-util";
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
