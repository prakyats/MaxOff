/**
 * What a pretend Google Drive can't answer about pasted links (v5.5, WORKFLOWS §5D), asked of the real one:
 * **staging's connection and its test Gmail only**, by hand, from the Preview workflow's `drive-copy-check` job. It
 * runs the app's own code (`core/drive/copy.ts`), reads staging's connection, and writes nothing in MaxOff's database.
 *
 * It makes one folder of its own inside that Drive's MaxOff folder, with small files of random bytes, and puts that
 * folder in Drive's trash when it is done.
 *
 * - The connection renews. Run it again more than 8 days after staging was connected: a Google app that is still
 *   "in testing" loses its connections after 7.
 * - The app in use can work in the MaxOff folder, whichever of the two apps made it (ADR-0020).
 * - A stranger, with the API key alone, sees what is shared with anyone and nothing else.
 * - What a stranger's list of a folder holds when one folder in it is limited to some people.
 * - A copy has its checksum at once; the same id again, also at the same moment, makes no second file.
 * - Somebody else's files, copied and checked: `DRIVE_CHECK_LINKS`, one or more links with spaces between them, made in
 *   another Google account. Left out: that part is skipped, and said to be.
 *
 * Environment (the staging GitHub environment): SUPABASE_URL, SUPABASE_SECRET_KEY, and the Drive settings as the app
 * reads them (`core/drive/env.ts`). Nothing secret is printed; the job masks the links' ids before this starts, and
 * what Google says about somebody's file is never repeated: its words may hold the file's id, and the log is public.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";

import { afterAll, describe, expect, it } from "vitest";

import {
  copiedFile,
  copiesMarked,
  copyFile,
  copyProblem,
  makeCopyFolder,
  newFileIds,
  sourceItem,
  strangerChildren,
  strangerItem,
  type KeyedId,
} from "@/core/drive/copy";
import { driveApp, readDriveEnv } from "@/core/drive/env";
import {
  about,
  createFolder,
  DRIVE_SCOPE,
  DriveApiError,
  driveCall,
  folderUsable,
  refreshAccess,
  setTrashed,
  shareWithLink,
} from "@/core/drive/google";
import { readPastedLink } from "@/core/drive/pasted-link";
import { openResumableSession } from "@/core/drive/resumable";
import { decryptToken } from "@/core/drive/token-crypto";
import { formatFileStamp, systemClock } from "@/core/time";

/** Staging's Supabase project, the one this may read (or a rehearsal on this machine). */
const STAGING_PROJECT_REF = "jcejebyjaqwcumyzrhge";
const MB = 1_000_000;
/** The test Gmail has Google's free 15 GB; the studio's Drive has far more. */
const TEST_DRIVE_AT_MOST = 20_000 * MB;

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** One line for the run's summary: what was found, never an id, a name or an address. */
function tell(line: string): void {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `- ${line}\n`);
  process.stdout.write(`${line}\n`);
}

/** Somebody else's file or folder: a failure is told by its status and reason alone. */
async function quietly<T>(what: string, call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    throw new Error(
      error instanceof DriveApiError
        ? `${what}: Google answered ${error.status}${error.reason ? ` (${error.reason})` : ""}.`
        : `${what}: no answer from Google.`,
    );
  }
}

type Made = KeyedId & { md5: string; size: number };
const drive = {
  token: "",
  root: "",
  /** The check's own folder, and the one its copies go into. */
  folder: "",
  copies: "",
  /** Shared with anyone; `inside` in it, `limited` in it and closed to strangers again. */
  open: "",
  limited: "",
  apiKey: "",
};
const files: Record<string, Made> = {};

async function put(name: string, folderId: string, size: number): Promise<Made> {
  const bytes = randomBytes(size);
  const { sessionUrl } = await openResumableSession(fetch, drive.token, {
    target: { folderId, name, size, mimeType: "application/octet-stream" },
    policy: { maxBytes: 100 * MB, allowedTypes: [] },
    origin: "https://maxoff-staging.example",
  });
  const answer = await fetch(sessionUrl, {
    method: "PUT",
    headers: { "content-range": `bytes 0-${size - 1}/${size}` },
    body: new Uint8Array(bytes),
  });
  const file = (await answer.json()) as { id: string; md5Checksum: string };
  return { id: file.id, resourceKey: null, md5: file.md5Checksum.toLowerCase(), size };
}

const id = async () => (await newFileIds(fetch, drive.token, 1))[0]!;

describe("the connection", () => {
  it("is staging's own, and renews", async () => {
    const url = new URL(env("SUPABASE_URL"));
    const here = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    expect(here || url.hostname === `${STAGING_PROJECT_REF}.supabase.co`, "staging only").toBe(
      true,
    );

    const key = env("SUPABASE_SECRET_KEY");
    const answer = await fetch(
      `${url.origin}/rest/v1/drive_account?state=eq.connected&select=refresh_token_encrypted,root_folder_id,oauth_app,connected_at`,
      { headers: { apikey: key, authorization: `Bearer ${key}` } },
    );
    const rows = (await answer.json()) as {
      refresh_token_encrypted: string;
      root_folder_id: string;
      oauth_app: string;
      connected_at: string;
    }[];
    expect(rows, "one connected account").toHaveLength(1);
    const account = rows[0]!;

    const settings = readDriveEnv();
    if (settings.mode === "off") throw new Error(settings.reason);
    expect(settings.apiKey, "GOOGLE_DRIVE_API_KEY").not.toBeNull();
    drive.apiKey = settings.apiKey!;
    const app = driveApp(account.oauth_app);
    const client = app && settings.apps[app];
    if (!client) throw new Error("The settings of the app that made this connection aren't here.");

    const now = systemClock();
    const grant = await refreshAccess(
      fetch,
      {
        refreshToken: await decryptToken(account.refresh_token_encrypted, settings.tokenKey),
        client,
      },
      now,
    );
    // Asked before anything is made there: the studio's own account connected on staging by mistake stops here.
    const { totalBytes } = await about(fetch, grant.accessToken);
    expect(
      here || (totalBytes !== null && totalBytes <= TEST_DRIVE_AT_MOST),
      "the small test Gmail's Drive, never the studio's",
    ).toBe(true);
    drive.token = grant.accessToken;
    drive.root = account.root_folder_id;
    const days = Math.floor((now.getTime() - Date.parse(account.connected_at)) / 86_400_000);
    tell(
      `Connected ${days} ${days === 1 ? "day" : "days"} ago through ${app === "personal" ? "the studio's own app" : "MaxOff's first app"}; it renews.`,
    );
    expect(grant.scopes, "the whole Drive, which copying other people's files needs").toContain(
      DRIVE_SCOPE,
    );
  });

  it("works in the MaxOff folder", async () => {
    expect(await folderUsable(fetch, drive.token, drive.root)).toBe(true);
    const space = await about(fetch, drive.token);
    expect(space.usedBytes).toBeGreaterThanOrEqual(0);
    const made = await createFolder(fetch, drive.token, {
      name: `MaxOff check ${formatFileStamp(systemClock())} (safe to delete)`,
      parentId: drive.root,
    });
    drive.folder = made.id;
    drive.copies = (
      await createFolder(fetch, drive.token, { name: "copies", parentId: drive.folder })
    ).id;
    tell("The app in use sees MaxOff's folder and makes folders in it.");
  });
});

describe("a stranger's look", () => {
  it("sees what is shared with anyone, and nothing else", async () => {
    drive.open = (
      await createFolder(fetch, drive.token, { name: "open", parentId: drive.folder })
    ).id;
    const inside = await createFolder(fetch, drive.token, {
      name: "inside",
      parentId: drive.open,
    });
    files.one = await put("one.bin", drive.open, 300_000);
    files.two = await put("two.bin", inside.id, 200_000);
    files.closed = await put("closed.bin", drive.folder, 100_000);
    await shareWithLink(fetch, drive.token, drive.open);

    const seen = await strangerItem(fetch, drive.apiKey, { id: drive.open, resourceKey: null });
    expect(seen?.kind).toBe("folder");
    expect(seen?.canList).toBe(true);
    const listed = await strangerChildren(fetch, drive.apiKey, {
      folder: { id: drive.open, resourceKey: null },
      most: 100,
    });
    if (!(listed instanceof Map)) throw new Error("A stranger can't look inside an open folder.");
    expect([...listed.values()].map((item) => item.name).sort()).toEqual(["inside", "one.bin"]);
    // What is shared with nobody, though the studio's own account sees it.
    expect(await sourceItem(fetch, drive.token, files.closed)).not.toBeNull();
    expect(await strangerItem(fetch, drive.apiKey, files.closed)).toBeNull();
    tell("With the key alone: the open folder and what is in it are seen, a closed file is not.");
  });

  it("tells what a folder shows when one in it is limited to some people", async () => {
    drive.limited = (
      await createFolder(fetch, drive.token, { name: "limited", parentId: drive.open })
    ).id;
    files.three = await put("three.bin", drive.limited, 100_000);
    const refused = await driveCall(
      fetch,
      drive.token,
      `/files/${encodeURIComponent(drive.limited)}?fields=id`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ inheritedPermissionsDisabled: true }),
      },
    ).then(
      () => null,
      (error: Error) => error.message,
    );
    if (refused !== null) {
      tell("NOT CHECKED: Google didn't let the check limit a folder; try it by hand on the walk.");
      return;
    }
    const listed = await strangerChildren(fetch, drive.apiKey, {
      folder: { id: drive.open, resourceKey: null },
      most: 100,
    });
    if (!(listed instanceof Map)) throw new Error("A stranger can't look inside an open folder.");
    const shown = listed.get(drive.limited);
    // Hidden, or shown and closed: the count of what isn't open to anyone comes from comparing the two lists.
    expect(shown?.canList ?? false).toBe(false);
    expect(await strangerItem(fetch, drive.apiKey, files.three)).toBeNull();
    tell(
      `A limited folder is ${shown ? "shown to a stranger, closed" : "hidden from a stranger completely"}; what is in it can't be opened.`,
    );
  });
});

describe("a copy on Google's side", () => {
  const copy = (source: Made, targetId: string, marker: string) =>
    copyFile(fetch, drive.token, {
      source,
      targetId,
      parentId: drive.copies,
      name: "copy.bin",
      marker,
    });

  it("has its checksum at once, and the same id again makes no second file", async () => {
    const source = files.one!;
    const target = await id();
    const marker = randomUUID();
    const made = await copy(source, target, marker);
    if (made === "taken") throw new Error("A new id was taken already.");
    expect(made.id).toBe(target);
    expect(
      copyProblem(made, {
        kind: "file",
        sizeBytes: source.size,
        md5: source.md5,
        parentId: drive.copies,
      }),
    ).toBeNull();
    expect(await copy(source, target, marker)).toBe("taken");
    tell("A copy has its size and checksum in Google's first answer; the same id again: refused.");
  });

  it("asked for twice at the same moment, makes one file", async () => {
    files.big = await put("big.bin", drive.folder, 60 * MB);
    const source = files.big;
    const target = await id();
    const marker = randomUUID();
    const answers = await Promise.allSettled([
      copy(source, target, marker),
      copy(source, target, marker),
    ]);
    const kinds = answers.map((one) =>
      one.status === "rejected" ? "refused" : one.value === "taken" ? "taken" : "copied",
    );
    const there = await copiedFile(fetch, drive.token, target);
    expect(
      copyProblem(there, {
        kind: "file",
        sizeBytes: source.size,
        md5: source.md5,
        parentId: drive.copies,
      }),
    ).toBeNull();
    // Google's search may be a few seconds behind; the marker finds the one copy, never two.
    let marked = await copiesMarked(fetch, drive.token, { parentId: drive.copies, marker });
    for (let i = 0; i < 10 && marked.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      marked = await copiesMarked(fetch, drive.token, { parentId: drive.copies, marker });
    }
    expect(marked.map((one) => one.id)).toEqual([target]);
    tell(`The same copy asked for twice at once: ${kinds.join(" and ")}; one file in Drive.`);
  });

  it("makes a folder under a chosen id once", async () => {
    const target = await id();
    const folder = { id: target, name: "folder", parentId: drive.copies, marker: randomUUID() };
    expect(await makeCopyFolder(fetch, drive.token, folder)).toEqual({ id: target });
    expect(await makeCopyFolder(fetch, drive.token, folder)).toEqual({ id: target });
    tell("A folder asked for twice under one id: one folder.");
  });
});

describe("somebody else's files", () => {
  const links = (process.env.DRIVE_CHECK_LINKS ?? "").split(/\s+/).filter(Boolean);

  it.skipIf(links.length === 0)("are copied and checked", async () => {
    for (const [n, text] of links.entries()) {
      const link = readPastedLink(text);
      if (!link.ok) throw new Error(`Link ${n + 1} isn't a Google Drive link.`);
      const item = { id: link.id, resourceKey: link.resourceKey };
      const seen = await quietly(`Link ${n + 1}`, strangerItem(fetch, drive.apiKey, item));
      if (!seen) {
        const known =
          (await quietly(`Link ${n + 1}`, sourceItem(fetch, drive.token, item))) !== null;
        tell(
          `Link ${n + 1}: private to a stranger${known ? ", though the studio's account sees it" : ""}. MaxOff would ask for it to be opened.`,
        );
        continue;
      }
      let sources = [seen];
      if (seen.kind === "folder") {
        const listed = await quietly(
          `Link ${n + 1}'s folder`,
          strangerChildren(fetch, drive.apiKey, { folder: item, most: 1_000 }),
        );
        if (!(listed instanceof Map)) throw new Error(`Link ${n + 1}: a closed folder.`);
        sources = [...listed.values()];
      }
      const small = sources
        .filter((one) => one.kind === "file" && one.canCopy && (one.sizeBytes ?? 0) <= 200 * MB)
        .slice(0, 3);
      for (const [k, source] of small.entries()) {
        const targetId = await id();
        const made = await quietly(
          `Link ${n + 1}, file ${k + 1}`,
          copyFile(fetch, drive.token, {
            source,
            keys: [item],
            targetId,
            parentId: drive.copies,
            name: `from link ${n + 1}`,
            marker: randomUUID(),
          }),
        );
        if (made === "taken") throw new Error("A new id was taken already.");
        expect(
          copyProblem(made, {
            kind: "file",
            sizeBytes: source.sizeBytes,
            md5: source.md5,
            parentId: drive.copies,
          }),
        ).toBeNull();
      }
      tell(
        `Link ${n + 1}: a ${seen.kind} with ${sources.length} ${sources.length === 1 ? "item" : "items"} a stranger sees; ${small.length} copied, each with the original's size and checksum.`,
      );
    }
  });

  it.runIf(links.length === 0)("are not checked: no links were given", () => {
    tell("NOT CHECKED: files of another Google account (DRIVE_CHECK_LINKS isn't set).");
  });
});

afterAll(async () => {
  if (!drive.folder) return;
  await setTrashed(fetch, drive.token, { fileId: drive.folder, trashed: true });
  tell("The check's folder is in that Drive's trash.");
});
