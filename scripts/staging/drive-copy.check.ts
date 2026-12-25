/**
 * What a pretend Google Drive can't answer about pasted links (v5.5, WORKFLOWS §5D), asked of the real one:
 * **staging's connection only**, by hand, from the Preview workflow's `drive-copy-check` job. It runs the app's own
 * code (`core/drive/copy.ts`), reads staging's connection, and writes nothing in MaxOff's database.
 *
 * It works in a test account's Drive, or in the one its owner named (`check-account.ts`). There it makes one folder of
 * its own inside the MaxOff folder, with about 60 MB of random bytes, copies included, and puts that folder in Drive's
 * trash when it is done (`check-clean-up.ts`), also when it was cancelled. Nothing else in that Drive is listed, opened or changed, and one folder in its own is open to
 * anyone with its link only while the stranger's look lasts.
 *
 * - The connection renews. Run it again more than 8 days after staging was connected: a Google app that is still
 *   "in testing" loses its connections after 7.
 * - The app in use can work in the MaxOff folder, whichever of the two apps made it (ADR-0020).
 * - A stranger, with the API key alone, sees what is shared with anyone and nothing else.
 * - What a stranger's list of a folder holds when one folder in it is limited to some people.
 * - A copy has its checksum at once; the same id again, also at the same moment, makes no second file.
 * - Somebody else's files, copied and checked: `DRIVE_CHECK_LINKS`, one or more links with spaces between them, made in
 *   another Google account. A link to something the connected account owns itself is refused. Left
 *   out: that part is skipped, and said to be.
 *
 * A wrong answer is red, and the questions after it are asked all the same: one run answers them all.
 *
 * Environment (the staging GitHub environment): SUPABASE_URL, SUPABASE_SECRET_KEY, and the Drive settings as the app
 * reads them (`core/drive/env.ts`), DRIVE_CHECK_ACCOUNT and DRIVE_CHECK_LINKS. The log is public, so nothing of the
 * Drive is printed: no address, name or id. The job masks the links' ids before this starts, a failure at Google is
 * told by its status and reason alone (its words may hold a file's id), and values are compared, never shown.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, describe, it } from "vitest";

import {
  copiedFile,
  copiesMarked,
  copyFile,
  copyProblem,
  listFolder,
  makeCopyFolder,
  newFileIds,
  sourceItem,
  strangerChildren,
  strangerItem,
  type KeyedId,
  type SourceItem,
} from "@/core/drive/copy";
import {
  createFolder,
  DRIVE_SCOPE,
  driveCall,
  folderUsable,
  shareWithLink,
} from "@/core/drive/google";
import { readPastedLink } from "@/core/drive/pasted-link";
import { openResumableSession } from "@/core/drive/resumable";
import { formatFileStamp, systemClock } from "@/core/time";

import { cleanUp, closeToLink, type Made as MadeThere, Said, told } from "./check-clean-up";
import { connect, remember, sure, tell } from "./drive-connection";

const MB = 1_000_000;
/** Big enough for two copies asked for at once to overlap; with its copy, most of what the check writes. */
const BIG = 29 * MB;

/** A failure is told by its status and reason alone. */
async function quietly<T>(what: string, call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    throw error instanceof Said ? error : new Said(told(what, error));
  }
}
/** Google takes a moment until a change of sharing holds everywhere: asked every 2 seconds, for a minute if not longer. */
async function holdsSoon(holds: () => Promise<boolean>, seconds = 60): Promise<boolean> {
  for (let i = 0; i < seconds / 2; i += 1) {
    if (await holds()) return true;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  return holds();
}

/** The check's own folder is there, and the one its copies go into. */
const placed = () => drive.copies !== "";

/**
 * One question to Google. A wrong answer is red and the others are asked all the same, so one run answers them all;
 * a question whose folder or file was never made is skipped.
 */
const step = (name: string, run: () => Promise<void>, ready: () => boolean = () => true) =>
  it(name, (context) => {
    if (!ready()) context.skip("what it needs was not made");
    return quietly(name, run());
  });

type Made = KeyedId & { md5: string; size: number };
const drive = {
  token: "",
  root: "",
  /** The check's own folder, and the one its copies go into. */
  folder: "",
  copies: "",
  /** Shared with anyone; `inside` in it, `limited` in it and closed to strangers again. */
  open: "",
  shared: false,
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

/** Nobody but the account sees the open folder any more. */
async function closeAgain(): Promise<void> {
  if (!drive.shared) return;
  await closeToLink(fetch, drive.token, drive.open);
  drive.shared = false;
}

/** A stranger's list of the open folder, or null: they can't look inside it. */
async function openList(): Promise<Map<string, SourceItem> | null> {
  const listed = await strangerChildren(fetch, drive.apiKey, {
    folder: { id: drive.open, resourceKey: null },
    most: 100,
  });
  return listed instanceof Map ? listed : null;
}
const WHOLE = "both";
/** What of the check's own two is in that list, in numbers and kinds: never a name. */
function openLook(listed: Map<string, SourceItem> | null): string {
  if (listed === null) return "closed";
  const names = [...listed.values()].map((item) => item.name);
  const [folder, file] = [names.includes("inside"), names.includes("one.bin")];
  const others = names.length - Number(folder) - Number(file);
  const own =
    folder && file ? WHOLE : folder ? "the folder only" : file ? "the file only" : "neither";
  return others > 0 ? `${own}, and ${others} more` : own;
}

const id = async () => (await newFileIds(fetch, drive.token, 1))[0]!;

describe("the connection", () => {
  step("is staging's own, and renews", async () => {
    const { token, root, app, apiKey, scopes, connectedAt } = await connect();
    if (apiKey === null) throw new Said("GOOGLE_DRIVE_API_KEY is not set, or not a key.");
    Object.assign(drive, { token, root, apiKey });
    const days = Math.floor((systemClock().getTime() - Date.parse(connectedAt)) / 86_400_000);
    tell(
      `Connected ${days} ${days === 1 ? "day" : "days"} ago through ${app === "personal" ? "the studio's own app" : "MaxOff's first app"}; it renews.`,
    );
    sure(
      scopes.includes(DRIVE_SCOPE),
      "The connection may not see the whole Drive, which copying other people's files needs.",
    );
  });

  step(
    "works in the MaxOff folder",
    async () => {
      sure(await folderUsable(fetch, drive.token, drive.root), "MaxOff's folder isn't usable.");
      // Its id is chosen and kept before Google is asked: a run cancelled at any moment leaves nothing unknown behind.
      const folder = await id();
      remember({ folder });
      drive.folder = folder;
      await makeCopyFolder(fetch, drive.token, {
        id: folder,
        name: `MaxOff check ${formatFileStamp(systemClock())} (safe to delete)`,
        parentId: drive.root,
        marker: randomUUID(),
      });
      drive.copies = (
        await createFolder(fetch, drive.token, { name: "copies", parentId: drive.folder })
      ).id;
      tell("The app in use sees MaxOff's folder and makes folders in it.");
    },
    () => drive.token !== "",
  );
});

describe("a stranger's look", () => {
  step(
    "sees what is shared with anyone, and nothing else",
    async () => {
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
      remember({ folder: drive.folder, open: drive.open });
      drive.shared = true;
      await shareWithLink(fetch, drive.token, drive.open);

      const open = { id: drive.open, resourceKey: null };
      sure(
        await holdsSoon(async () => {
          const seen = await strangerItem(fetch, drive.apiKey, open);
          return seen?.kind === "folder" && seen.canList;
        }),
        "A stranger doesn't see an open folder.",
      );
      // The folder may be open before what is in it: how long that takes is said, for whoever taps Check again at once.
      const opened = systemClock().getTime();
      const looks: string[] = [];
      const complete = await holdsSoon(async () => {
        const look = openLook(await openList());
        const after = Math.round((systemClock().getTime() - opened) / 1_000);
        if (looks.at(-1)?.split(": ")[1] !== look) looks.push(`after ${after} s: ${look}`);
        return look === WHOLE;
      }, 90);
      tell(
        `What a stranger's list of the folder just opened shows, of a folder and a file: ${looks.join("; ")}.`,
      );
      sure(complete, "A stranger's list of the open folder is another one, also after 90 seconds.");
      // What is shared with nobody, though the connected account sees it.
      sure(
        (await sourceItem(fetch, drive.token, files.closed)) !== null,
        "The connected account doesn't see its own file.",
      );
      sure(
        (await strangerItem(fetch, drive.apiKey, files.closed)) === null,
        "A stranger sees a file that is shared with nobody.",
      );
      tell("With the key alone: the open folder and what is in it are seen, a closed file is not.");
    },
    placed,
  );

  step(
    "tells what a folder shows when one in it is limited to some people",
    async () => {
      drive.limited = (
        await createFolder(fetch, drive.token, { name: "limited", parentId: drive.open })
      ).id;
      files.three = await put("three.bin", drive.limited, 100_000);
      // Seen first: what a slow list doesn't show yet would pass for hidden.
      sure(
        await holdsSoon(
          async () =>
            (await openList())?.has(drive.limited) === true &&
            (await strangerItem(fetch, drive.apiKey, files.three!)) !== null,
          90,
        ),
        "A stranger doesn't see a folder that was just made in the open one.",
      );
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
        tell(
          "NOT CHECKED: Google didn't let the check limit a folder; try it by hand on the walk.",
        );
        return;
      }
      sure(
        await holdsSoon(
          async () => (await strangerItem(fetch, drive.apiKey, files.three!)) === null,
        ),
        "A stranger sees a file in a limited folder.",
      );
      // Hidden, or shown and closed: the count of what isn't open to anyone comes from comparing the two lists.
      let shown: SourceItem | undefined;
      sure(
        await holdsSoon(async () => {
          const listed = await openList();
          shown = listed?.get(drive.limited);
          return listed !== null && !shown?.canList;
        }),
        "A stranger can look inside a limited folder.",
      );
      tell(
        `A limited folder is ${shown ? "shown to a stranger, closed" : "hidden from a stranger completely"}; what is in it can't be opened.`,
      );
    },
    () => drive.shared,
  );

  step(
    "ends when the folder is closed again",
    async () => {
      await closeAgain();
      sure(
        await holdsSoon(async () => (await strangerItem(fetch, drive.apiKey, files.one!)) === null),
        "A stranger still sees the folder that was closed.",
      );
      tell("Closed again: a stranger sees nothing of it.");
    },
    () => drive.shared,
  );
});

/** The copy is there and is what its original is. */
function whole(
  copy: Parameters<typeof copyProblem>[0],
  { sizeBytes, md5 }: { sizeBytes: number | null; md5: string | null },
): void {
  const problem = copyProblem(copy, { kind: "file", sizeBytes, md5, parentId: drive.copies });
  sure(problem === null, `The copy isn't what its original is (${problem}).`);
}

describe("a copy on Google's side", () => {
  const copy = (source: Made, targetId: string, marker: string) =>
    copyFile(fetch, drive.token, {
      source,
      targetId,
      parentId: drive.copies,
      name: "copy.bin",
      marker,
    });

  step(
    "has its checksum at once, and the same id again makes no second file",
    async () => {
      const source = files.one!;
      const target = await id();
      const marker = randomUUID();
      const made = await copy(source, target, marker);
      if (made === "taken") throw new Said("A new id was taken already.");
      sure(made.id === target, "The copy has another id than it was given.");
      whole(made, { sizeBytes: source.size, md5: source.md5 });
      sure((await copy(source, target, marker)) === "taken", "The same id made a second file.");
      tell(
        "A copy has its size and checksum in Google's first answer; the same id again: refused.",
      );
    },
    () => files.one !== undefined,
  );

  step(
    "asked for twice at the same moment, makes one file",
    async () => {
      files.big = await put("big.bin", drive.folder, BIG);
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
      whole(there, { sizeBytes: source.size, md5: source.md5 });
      // Google's search may be a few seconds behind; the marker finds the one copy, never two.
      let marked = await copiesMarked(fetch, drive.token, { parentId: drive.copies, marker });
      for (let i = 0; i < 10 && marked.length === 0; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        marked = await copiesMarked(fetch, drive.token, { parentId: drive.copies, marker });
      }
      sure(
        marked.length === 1 && marked[0]!.id === target,
        `Google found ${marked.length} copies.`,
      );
      tell(`The same copy asked for twice at once: ${kinds.join(" and ")}; one file in Drive.`);
    },
    placed,
  );

  step(
    "makes a folder under a chosen id once",
    async () => {
      const target = await id();
      const folder = { id: target, name: "folder", parentId: drive.copies, marker: randomUUID() };
      for (let time = 1; time <= 2; time += 1) {
        const made = await makeCopyFolder(fetch, drive.token, folder);
        sure(made.id === target, "The folder has another id than it was given.");
      }
      tell("A folder asked for twice under one id: one folder.");
    },
    placed,
  );
});

describe("somebody else's files", () => {
  const links = (process.env.DRIVE_CHECK_LINKS ?? "").split(/\s+/).filter(Boolean);

  async function copyTheirs() {
    for (const [n, text] of links.entries()) {
      const link = readPastedLink(text);
      if (!link.ok) throw new Said(`Link ${n + 1} isn't a Google Drive link.`);
      const item = { id: link.id, resourceKey: link.resourceKey };
      const known = await quietly(`Link ${n + 1}`, sourceItem(fetch, drive.token, item));
      sure(
        !known?.ownedByMe,
        `Link ${n + 1} is the connected account's own. Make it in another Google account.`,
      );
      const seen = await quietly(`Link ${n + 1}`, strangerItem(fetch, drive.apiKey, item));
      if (!seen) {
        tell(
          `Link ${n + 1}: private to a stranger${known ? ", though the connected account sees it" : ""}. MaxOff would ask for it to be opened.`,
        );
        continue;
      }
      let sources = [seen];
      if (seen.kind === "folder") {
        const listed = await quietly(
          `Link ${n + 1}'s folder`,
          strangerChildren(fetch, drive.apiKey, { folder: item, most: 1_000 }),
        );
        if (!(listed instanceof Map)) throw new Said(`Link ${n + 1}: a closed folder.`);
        sources = [...listed.values()];
      }
      // As MaxOff does it: what a stranger sees is taken, and whether it may be copied is the account's to say
      // (Google answers that for whoever asks). What the account doesn't list is tried all the same.
      const mine = new Map(known ? [[known.id, known]] : []);
      if (seen.kind === "folder") {
        let pageToken: string | null = null;
        do {
          const page: Awaited<ReturnType<typeof listFolder>> = await quietly(
            `Link ${n + 1}'s folder`,
            listFolder(fetch, drive.token, { folder: item, pageToken, keys: [item] }),
          );
          for (const one of page.items) mine.set(one.id, one);
          pageToken = page.nextPageToken;
        } while (pageToken);
      }
      const plain = sources.filter((one) => one.kind === "file");
      const may = plain.filter((one) => mine.get(one.id)?.canCopy !== false);
      const small = may.filter((one) => (one.sizeBytes ?? 0) <= 200 * MB).slice(0, 3);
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
        if (made === "taken") throw new Said("A new id was taken already.");
        whole(made, source);
      }
      const yes = (it: boolean | undefined) => (it === undefined ? "not said" : it ? "yes" : "no");
      for (const [k, one] of sources.slice(0, 5).entries()) {
        const asked = await quietly(
          `Link ${n + 1}, item ${k + 1}`,
          sourceItem(fetch, drive.token, one),
        );
        tell(
          `Link ${n + 1}, item ${k + 1}: ${one.kind}. A stranger is told it may copy it: ${yes(one.canCopy)}. The connected ` +
            `account lists it: ${yes(mine.has(one.id))}, and may copy it: ${yes(mine.get(one.id)?.canCopy)}; asked for by ` +
            `itself it is seen: ${yes(asked !== null)}, and may be copied: ${yes(asked?.canCopy)}.`,
        );
      }
      tell(
        `Link ${n + 1}: a ${seen.kind}; a stranger sees ${sources.length} in it, ${plain.length} of them plain files; ` +
          (small.length > 0
            ? `${small.length} copied, each with the original's size and checksum.`
            : "none copied."),
      );
      sure(
        small.length > 0,
        `Nothing of link ${n + 1} was copied: somebody else's files aren't proven.`,
      );
    }
  }

  if (links.length > 0) step("are copied and checked", copyTheirs, placed);
  else
    it("are not checked: no links were given", () => {
      tell("NOT CHECKED: files of another Google account (DRIVE_CHECK_LINKS isn't set).");
    });
});

// Also when the check stopped halfway; a cancelled run is cleaned up by the job's last step (`drive-copy.clean.ts`).
afterAll(async () => {
  if (!drive.folder) return;
  const made: MadeThere = { folder: drive.folder, open: drive.shared ? drive.open : undefined };
  await cleanUp({ fetchImpl: fetch, token: drive.token }, made);
  tell("The check's folder is in that Drive's trash.");
}, 300_000);
