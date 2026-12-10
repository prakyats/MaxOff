/**
 * A cached folder that was binned or deleted in Drive (review 3, R3; advisor 10 Dec 2026: files
 * opened into a binned folder are emptied by Google after 30 days, so this is data loss, not
 * tidiness). Before a session opens, the folder the file goes into is asked about, at most once
 * every 10 minutes per Worker. A bin or a delete takes everything under it, so when that folder is
 * gone the chain is walked from the top, and from the first folder gone down each is made again and
 * its cache row pointed at the new one (`drive_folder_replace`, `upload_folder_replace`). Every
 * remake goes through the folder claims, keyed by the folder it replaces, so parallel starts make
 * each replacement once.
 */
import type { CachedFolder, FolderClaim } from "./ensure";
import type { SubfolderChain } from "./resumable";

/**
 * How long a folder found usable is not asked about again, in this Worker: a minute (owner's
 * re-check walk: a folder binned minutes after its last check took new files into the bin). One
 * metadata call per folder per minute.
 */
export const FOLDER_CHECK_MS = 60_000;
/** Folders remembered at most (a Worker lives for many uploads, never this many folders). */
const CHECKED_MAX = 5_000;

const checked = new Map<string, number>();

/** Whether `folderId` was found usable less than `FOLDER_CHECK_MS` ago (and records it if asked). */
export function recentlyChecked(folderId: string, now: number): boolean {
  const at = checked.get(folderId);
  return at !== undefined && now - at < FOLDER_CHECK_MS;
}

export function markChecked(folderId: string, now: number): void {
  if (checked.size >= CHECKED_MAX) checked.clear();
  checked.set(folderId, now);
}

/**
 * Forgets every check: a received copy was just found gone (a folder may have been binned), so the
 * next session asks Drive about its folder again.
 */
export function forgetChecks(): void {
  checked.clear();
}

export type RepairInput = {
  /** The task's folder (as ensured for this upload). */
  taskFolder: CachedFolder;
  /**
   * The task's folder and every cached folder above it, top first (MaxOff's folder first). Read
   * only when the file's folder is gone.
   */
  taskChain: () => Promise<CachedFolder[]>;
  /** The uploader's folders under the task folder, top first. */
  sub: SubfolderChain;
  usable: (driveFolderId: string) => Promise<boolean>;
  make: (folder: { name: string; parentId: string | null }) => Promise<{ id: string }>;
  claim?: FolderClaim | undefined;
  replaceTask: (folder: CachedFolder, driveFolderId: string) => Promise<CachedFolder>;
  replaceSub: (relativePath: string, driveFolderId: string) => Promise<string>;
  now: number;
  /** Something under the chain is known gone (Drive refused a folder in it): ask, whatever the cache. */
  force?: boolean;
};

/** What the repair left: the task folder now, and the Drive id the file goes into. */
export type Repaired = { taskFolder: CachedFolder; parentId: string; remade: number };

/**
 * The folder the file goes into, made usable again. Asks Google only when that folder was not
 * found usable in the last 10 minutes; when it is there, nothing else is asked.
 */
export async function repairIfGone(input: RepairInput): Promise<Repaired> {
  const task = input.taskFolder;
  const target = input.sub.ids.at(-1) ?? task.driveFolderId;
  const untouched = { taskFolder: task, parentId: target, remade: 0 };
  if (!input.force && recentlyChecked(target, input.now)) return untouched;
  if (await input.usable(target)) {
    markChecked(target, input.now);
    return untouched;
  }

  const remake = (key: string, folder: { name: string; parentId: string | null }) =>
    input.claim ? input.claim(key, () => input.make(folder)) : input.make(folder);

  let remade = 0;
  // The task's chain, top first: the first folder gone and everything under it is made again.
  const chain = await input.taskChain();
  if (chain.at(-1)?.id !== task.id)
    throw new Error("repairIfGone: the chain does not end at the task");
  let gone = -1;
  for (const [i, folder] of chain.entries()) {
    if (!(await input.usable(folder.driveFolderId))) {
      gone = i;
      break;
    }
  }
  if (gone >= 0) {
    for (let i = gone; i < chain.length; i += 1) {
      const folder = chain[i]!;
      const parentId = i === 0 ? null : chain[i - 1]!.driveFolderId;
      const made = await remake(`replace:${folder.driveFolderId}`, { name: folder.name, parentId });
      chain[i] = await input.replaceTask(folder, made.id);
      remade += 1;
    }
  }
  const taskFolder = chain.at(-1)!;

  // The uploader's folders: all of them when the task folder was made again; otherwise from the
  // first one gone.
  const ids = [...input.sub.ids];
  let from = gone >= 0 ? 0 : -1;
  if (from < 0) {
    for (const [i, id] of ids.entries()) {
      if (!(await input.usable(id))) {
        from = i;
        break;
      }
    }
  }
  if (from >= 0) {
    for (let i = from; i < ids.length; i += 1) {
      const parentId = i === 0 ? taskFolder.driveFolderId : ids[i - 1]!;
      const made = await remake(`replace:${ids[i]!}`, {
        name: input.sub.names[i] ?? "",
        parentId,
      });
      ids[i] = await input.replaceSub(input.sub.keys[i] ?? "", made.id);
      remade += 1;
    }
  }
  const parentId = ids.at(-1) ?? taskFolder.driveFolderId;
  markChecked(parentId, input.now);
  return { taskFolder, parentId, remade };
}
