/**
 * Makes a task's folder path in the connected Drive, each folder once (v4.0). Walks
 * `taskFolderPath`, reuses what the cache holds for **this** account, and creates only what is
 * missing, in order, recording each before making the next, so a run that stops half way
 * resumes where it stopped and never makes a folder twice.
 *
 * The owner's folder rules (Q1–Q4, 18 Nov): folders are made on first use (this walk); a task
 * already filed stays in the month it was first made in, so its cached folder is returned
 * before any month is looked at; a client folder whose cached name is not the client's name
 * now is renamed in Drive first, whether or not the task is filed (the folder stays the same).
 */
import { type FolderStep, taskFolderPath, type TaskFolderInput } from "./folders";

export type CachedFolder = {
  id: string;
  driveFolderId: string;
  name: string;
  /** When the folder was shared as "anyone with the link can view" (task folders only), or null. */
  sharedAt?: string | null;
  /** The cached row this folder sits in (`drive_folders.parent_id`), or null for MaxOff's top folder. */
  parentId?: string | null;
};

/** The folder cache (`drive_folders`, service role only), as the data layer gives it. */
export type FolderStore = {
  find(step: FolderStep, accountId: string): Promise<CachedFolder | null>;
  put(
    step: FolderStep,
    accountId: string,
    parent: CachedFolder | null,
    driveFolderId: string,
  ): Promise<CachedFolder>;
  /** Points a cached key at a new Drive folder (the cached one was gone); clears `sharedAt`. */
  replace(folder: CachedFolder, driveFolderId: string): Promise<CachedFolder>;
  /** A cached folder by its row id (review 3, R3: the chain above a task folder, as filed). */
  byId?(id: string): Promise<CachedFolder | null>;
  /** Records the new name of a cached folder just renamed in Drive. */
  rename(folder: CachedFolder, name: string): Promise<CachedFolder>;
  /** Records that a task folder is shared with its link (owner, 10 Dec 2026). */
  markShared?(folder: CachedFolder): Promise<void>;
};

export type FolderMaker = (input: {
  name: string;
  parentId: string | null;
}) => Promise<{ id: string }>;

export type FolderRenamer = (input: { folderId: string; name: string }) => Promise<void>;

/**
 * One maker per folder (walk, 10 Dec 2026): runs `make` only if this run holds the folder's claim,
 * else waits for the run that does and answers its folder (`drive_folder_claims`).
 */
export type FolderClaim = (
  key: string,
  make: () => Promise<{ id: string }>,
) => Promise<{ id: string }>;

/** A task-level folder's claim key: its place, as the cache keys it. */
export function taskFolderKey(step: FolderStep): string {
  return ["task", step.kind, step.clientId ?? "", step.month ?? "", step.taskId ?? ""].join(":");
}

export async function ensureTaskFolder(input: {
  store: FolderStore;
  make: FolderMaker;
  rename: FolderRenamer;
  /** One maker per folder across runs (`drive_folder_claims`); without it, `make` is called. */
  claim?: FolderClaim;
  /**
   * Drive refused a folder inside a cached one (it was deleted; review 3, R3): makes that folder,
   * and any gone above it, again and answers it. Without it the refusal is thrown.
   */
  remakeParent?: (parent: CachedFolder) => Promise<CachedFolder>;
  /** Whether an error is Drive's "that folder is not there" (a 404). */
  isGone?: (error: unknown) => boolean;
  accountId: string;
  /** MaxOff's top folder in that Drive (`drive_folders` kind `root`); Clients and Internal sit in it. */
  root: CachedFolder;
  folder: TaskFolderInput;
}): Promise<CachedFolder> {
  const path = taskFolderPath(input.folder);
  // Q3: a renamed client renames its folder, also when this task is already filed in it.
  const clientStep = path.find((step) => step.kind === "client");
  if (clientStep) {
    const client = await input.store.find(clientStep, input.accountId);
    if (client && client.name !== clientStep.name) {
      await input.rename({ folderId: client.driveFolderId, name: clientStep.name });
      await input.store.rename(client, clientStep.name);
    }
  }
  const taskStep = path.at(-1);
  // Q2: filed once, a task's folder stays where it is, whatever month it is now.
  const filed = taskStep ? await input.store.find(taskStep, input.accountId) : null;
  if (filed) return filed;

  let parent: CachedFolder = input.root;
  for (const step of path) {
    const cached = await input.store.find(step, input.accountId);
    if (cached) {
      parent = cached;
      continue;
    }
    const makeIn = (under: CachedFolder) => {
      const ask = { name: step.name, parentId: under.driveFolderId };
      return input.claim
        ? input.claim(taskFolderKey(step), () => input.make(ask))
        : input.make(ask);
    };
    let made: { id: string };
    try {
      made = await makeIn(parent);
    } catch (error) {
      if (!input.remakeParent || !input.isGone?.(error)) throw error;
      parent = await input.remakeParent(parent);
      made = await makeIn(parent);
    }
    // `put` returns the row that won, so a race with another run reuses its folder.
    parent = await input.store.put(step, input.accountId, parent, made.id);
  }
  return parent;
}
