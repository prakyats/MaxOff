import "server-only";

import type { ServiceSupabase } from "@/core/db/service";
import {
  copiedFile,
  copiesMarked,
  type CopiedFile,
  copyFile,
  DriveKeyRefusedError,
  DriveNoAnswerError,
  driveTrouble,
  type KeyedId,
  listFolder,
  makeCopyFolder,
  newFileIds,
  olderCopyName,
  patientFetch,
  type SourceItem,
  sourceItem,
  strangerChildren,
  strangerItem,
} from "@/core/drive/copy";
import { readDriveEnv } from "@/core/drive/env";
import type { TaskFolderInput } from "@/core/drive/folders";
import {
  DriveApiError,
  type Fetch,
  folderUsable,
  renameFolder,
  setTrashed,
} from "@/core/drive/google";
import { fileFacts } from "@/core/drive/resumable";
import { type DriveConnection, driveCalls, refreshDriveQuota } from "@/core/drive/server";
import { decryptToken, encryptToken } from "@/core/drive/token-crypto";
import { DriveUnavailableError, readyTaskFolder } from "@/core/drive/upload-session";
import { captureException, flushCaptured } from "@/core/observability/capture";
import { type Clock, systemClock } from "@/core/time";

import {
  connectedAccount,
  type CopyItem,
  type FindItem,
  type HeldLink,
  type LinkStore,
  linkStore,
  type ListedItem,
  serviceClient,
  type Step,
} from "../data/service";

/**
 * The copier (v5.5, WORKFLOWS §5D and §8 `drive_copy`): what is behind a pasted Drive link is copied on Google's
 * side into the task's folder of the studio Drive, a little every minute. **The database says what comes next and
 * keeps it all** (`drive_link_next`); a run only asks Google and reports, so one that is cut off anywhere loses
 * nothing: a copy it asked for is looked for before it is asked for again.
 *
 * A link is read as a stranger would read it, with an API key and no account. The studio's account only copies,
 * and says whose a file is, so nobody can reach a private folder through the studio by pasting its address.
 */

/** No new copy starts after this long; those on their way may finish. */
export const RUN_MS = 45_000;
/** Google makes a big copy inside one call: after this long the call is left and the copy looked for later. */
export const CALL_MS = 120_000;
/** Copies asked for at once, for the whole studio. */
export const AT_ONCE = 3;
/** What a tap starts at once only looks and lists: the every-minute job does the rest. */
export const LOOK_MS = 20_000;
/** Google busy with a copy: the waits inside one run, doubling up to this. Then the whole studio rests. */
const LONGEST_WAIT_MS = 32_000;
/** Ids for new files asked of Google at a time. */
const IDS = 100;
/** One more than a link may hold: its folder is not read further. */
const MOST = 20_001;
const PAGE = 1_000;
/** Google's own count of the space is read again when the last one is older. */
const QUOTA_MS = 10 * 60_000;
/** The every-minute job is down when it last ran longer ago: Mark done stops waiting for copies then, too. */
const DOWN_MS = 15 * 60_000;

export type CopierDeps = {
  store: LinkStore;
  /** A Drive call on the organisation's connected account; null: there is no usable connection. */
  drive: (orgId: string) => Promise<DriveAsk | null>;
  /** Has Google's own count of the space read again when the last one is old; `now`: whatever its age. */
  freshSpace: (orgId: string, now?: boolean) => Promise<void>;
  /** The task's folder on that account, there and usable. */
  place: (
    orgId: string,
    folder: TaskFolderInput,
  ) => Promise<{ folderId: string; accountId: string }>;
  fetchImpl: Fetch;
  apiKey: string;
  /** Seals the resource keys: with an item's id, one opens somebody's file. */
  tokenKey: string;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
};
type DriveAsk = <T>(call: (connection: DriveConnection) => Promise<T>) => Promise<T | null>;

export type CopierReport = {
  /** False: Drive or the key isn't set up here, so nothing was claimed. */
  on: boolean;
  links: number;
  copied: number;
  /** Runs that ended because Google was busy, didn't answer, or something failed. */
  held: number;
};

/** How a run with one link ended. */
type End = "done" | "time" | "busy" | "failed" | "off";

/** The every-minute job: the links that are due, three copies at once, sharing them when several are due. */
export async function runCopier(deps: CopierDeps): Promise<CopierReport> {
  const report: CopierReport = { on: true, links: 0, copied: 0, held: 0 };
  const stopAt = deps.clock().getTime() + RUN_MS;
  let off = false;
  while (!off && deps.clock().getTime() < stopAt) {
    const links = await deps.store.claim(null, AT_ONCE);
    if (links.length === 0) break;
    report.links += links.length;
    const orgs = new Set(links.map((link) => link.orgId));
    await Promise.all([...orgs].map((orgId) => deps.freshSpace(orgId)));
    const slots = links.map((_, i) => Math.floor((AT_ONCE + links.length - 1 - i) / links.length));
    const runs = await Promise.all(links.map((link, i) => runHeld(deps, link, slots[i]!, stopAt)));
    for (const run of runs) {
      report.copied += run.copied;
      if (run.end !== "done" && run.end !== "time") report.held += 1;
      // No usable connection: these links are due again at once, so the job ends here.
      off ||= run.end === "off";
    }
  }
  return report;
}

/** What a tap asks for at once: the link looked at and listed, or its left-out copy put away. Never a copy. */
export async function lookAtLink(deps: CopierDeps, linkId: string): Promise<void> {
  const [link] = await deps.store.claim(linkId, 1);
  if (link) await runHeld(deps, link, 0, deps.clock().getTime() + LOOK_MS);
}

/** One link, until nothing is left to do with it or the time is up. Never throws; always lets go. */
async function runHeld(
  deps: CopierDeps,
  link: HeldLink,
  slots: number,
  stopAt: number,
): Promise<{ end: End; copied: number }> {
  const run = new LinkRun(deps, link, slots, stopAt);
  let end: End;
  try {
    end = await run.go();
  } catch (error) {
    // A look that a tap started ends with its time, wherever it is.
    end = endOf(error, slots === 0 || deps.clock().getTime() >= stopAt);
    if (end === "failed" && (!isGoogle(error) || error instanceof DriveKeyRefusedError)) {
      captureException(error);
    }
  }
  try {
    if (end === "busy" || end === "failed") await deps.store.waits(link, end === "busy");
    else await deps.store.release(link, end === "time");
  } catch (error) {
    // The lease ends by itself after five minutes, or another run holds the link by now.
    if (!isLeaseLost(error)) captureException(error);
  }
  return { end, copied: run.copied };
}

/** What an error that is about no single file means for the run. */
function endOf(error: unknown, timeIsUp: boolean): End {
  if (error instanceof DriveUnavailableError) return "off";
  if (isLeaseLost(error)) return "done";
  if (!isGoogle(error)) return "failed";
  if (error instanceof DriveNoAnswerError && error.timedOut && timeIsUp) return "time";
  const trouble = driveTrouble(error);
  return trouble === "slow_down" || trouble === "daily_limit" || trouble === "source_busy"
    ? "busy"
    : "failed";
}

/** A refusal of Google's, or no answer at all: not a fault of ours. */
const isGoogle = (error: unknown) =>
  error instanceof DriveApiError || error instanceof DriveNoAnswerError;
/** The database's "Another run holds this link." (`app.drive_link_held`). */
const isLeaseLost = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error && error.message === "CONFLICT";

class LinkRun {
  copied = 0;
  private readonly ids: string[] = [];
  private readonly onTheirWay = new Set<Promise<void>>();
  private asks: Promise<DriveAsk | null> | null = null;
  /** A copy after which no other may start in this run (Google rests, the Drive is full). */
  private halted = false;
  /** What broke a copy in the background: the run ends with it, once the others are in. */
  private failure: unknown = null;
  private lastStep: Step["do"] | null = null;

  constructor(
    private readonly deps: CopierDeps,
    private readonly link: HeldLink,
    private readonly slots: number,
    private readonly stopAt: number,
  ) {}

  async go(): Promise<End> {
    let end: End = "done";
    try {
      end = await this.turns();
    } catch (error) {
      this.failure ??= error;
    }
    await Promise.all(this.onTheirWay);
    if (this.failure) throw this.failure;
    return end;
  }

  private async turns(): Promise<End> {
    while (!this.halted && !this.failure) {
      if (this.timeIsUp()) return "time";
      const free = this.slots - this.onTheirWay.size;
      if (this.slots > 0 && free <= 0) {
        await Promise.race(this.onTheirWay);
        continue;
      }
      const step = await this.deps.store.next(this.link, this.ids, free);
      if ("used" in step) this.ids.splice(0, step.used);
      if (step.do === "copy") {
        for (const item of step.items) this.send(this.copy(item, step.root));
      } else if (step.do !== "ids" && this.onTheirWay.size > 0) {
        // Nothing more to hand out while copies are on their way: what they bring decides.
        await Promise.race(this.onTheirWay);
      } else if (step.do === "nothing") {
        return "done";
      } else {
        await this.step(step);
      }
    }
    return "done";
  }

  private send(copy: Promise<void>) {
    const settled: Promise<void> = copy
      .catch((error: unknown) => {
        this.failure ??= error;
      })
      .finally(() => this.onTheirWay.delete(settled));
    this.onTheirWay.add(settled);
  }

  private timeIsUp = (more = 0) => this.deps.clock().getTime() + more >= this.stopAt;

  private async step(step: Exclude<Step, { do: "copy" | "nothing" }>): Promise<void> {
    const before = this.lastStep;
    this.lastStep = step.do;
    switch (step.do) {
      case "ids":
        this.ids.push(...(await this.ask((token) => newFileIds(this.deps.fetchImpl, token, IDS))));
        return;
      case "space":
        // Asked for twice running: what Google answered couldn't be kept. Tried again later, never round and round.
        if (before === "space") throw new Error("The studio Drive's space could not be read again");
        return this.deps.freshSpace(this.link.orgId, true);
      case "look":
        return this.look(await this.keyed(step.source_id, step.source_key));
      case "list":
        return this.list(
          step.item,
          await this.keyed(step.source_id, step.source_key),
          await this.keyed(step.root.id, step.root.key),
        );
      case "place": {
        const folder = await this.deps.store.folderOf(this.link);
        const { folderId, accountId } = await this.deps.place(this.link.orgId, folder);
        return this.deps.store.placed(this.link, folderId, accountId);
      }
      case "make":
        return this.make(step.items);
      case "find":
        await Promise.all(step.items.slice(0, AT_ONCE).map((item) => this.find(item)));
        return;
      case "aside":
        return this.aside(step.items);
      default:
        return this.putAway(step);
    }
  }

  /** A Drive call as the studio's account. */
  private async ask<T>(call: (accessToken: string, accountId: string) => Promise<T>): Promise<T> {
    const asks = await (this.asks ??= this.deps.drive(this.link.orgId));
    const answer = await asks?.(async ({ accessToken, accountId }) => ({
      value: await call(accessToken, accountId),
    }));
    if (!answer) throw new DriveUnavailableError();
    return answer.value;
  }

  private async keyed(id: string, sealed: string | null): Promise<KeyedId> {
    return { id, resourceKey: sealed ? await decryptToken(sealed, this.deps.tokenKey) : null };
  }

  /** The pasted item: what a stranger sees, then what the studio's account knows of it. */
  private async look(pasted: KeyedId): Promise<void> {
    const { store, fetchImpl, apiKey } = this.deps;
    const seen = await strangerItem(fetchImpl, apiKey, pasted);
    if (!seen) return store.looked(this.link, { problem: "private" });
    if (seen.kind === "shortcut") return store.looked(this.link, { problem: "shortcut" });
    const known = await this.ask((token) => sourceItem(fetchImpl, token, pasted));
    if (!known) return store.looked(this.link, { problem: "private" });
    return store.looked(this.link, {
      kind: seen.kind,
      name: seen.name,
      size: known.sizeBytes,
      md5: known.md5,
      owned: known.ownedByMe,
      can_copy: known.canCopy,
      changed_at: known.modifiedAt,
      arrived_at: known.createdAt,
    });
  }

  /**
   * One folder of the source: everything a stranger sees in it, with the studio's account's facts. What only the
   * studio's account sees is counted and never named. What only a stranger sees (Google may list a folder as
   * empty to an account, with no error) is taken all the same.
   */
  private async list(item: string, folder: KeyedId, root: KeyedId): Promise<void> {
    const { store, fetchImpl, apiKey } = this.deps;
    const open = await strangerChildren(fetchImpl, apiKey, { folder, keys: [root], most: MOST });
    if (open === "too_many") return store.fails(this.link, "too_many");
    if (!open) {
      return folder.id === root.id
        ? store.looked(this.link, { problem: "private" })
        : store.missed(this.link, item, "cannot_list");
    }
    const left = new Map(open);
    let hidden = 0;
    let pageToken: string | null = null;
    do {
      const page = await this.ask((token) =>
        listFolder(fetchImpl, token, { folder, pageToken, keys: [root] }),
      ).catch((error: unknown) => {
        if (error instanceof DriveApiError && error.status === 404) {
          return { items: [], nextPageToken: null };
        }
        throw error;
      });
      const rows: ListedItem[] = [];
      for (const found of page.items) {
        if (left.delete(found.id)) rows.push(await this.row(found));
        else if (!open.has(found.id)) hidden += 1;
      }
      pageToken = page.nextPageToken;
      const last = !pageToken && left.size === 0;
      if (rows.length > 0 || last) await store.listed(this.link, item, rows, last, hidden);
    } while (pageToken);
    const rest = [...left.values()];
    for (let at = 0; at < rest.length; at += PAGE) {
      const rows = await Promise.all(
        rest
          .slice(at, at + PAGE)
          .map(async (found) => ({ ...(await this.row(found)), owned: false, can_copy: null })),
      );
      await store.listed(this.link, item, rows, at + PAGE >= rest.length, hidden);
    }
  }

  private async row(found: SourceItem): Promise<ListedItem> {
    return {
      id: found.id,
      key: found.resourceKey ? await encryptToken(found.resourceKey, this.deps.tokenKey) : null,
      name: found.name,
      kind: found.kind,
      size: found.sizeBytes,
      md5: found.md5,
      changed_at: found.modifiedAt,
      arrived_at: found.createdAt,
      owned: found.ownedByMe,
      can_copy: found.canCopy,
      can_list: found.canList,
    };
  }

  private async make(folders: Extract<Step, { do: "make" }>["items"]): Promise<void> {
    const { store, fetchImpl } = this.deps;
    const made: string[] = [];
    // One after the other: a run makes at most ten here, and Google minds bursts of new folders.
    for (const folder of folders) {
      try {
        await this.ask((token) =>
          makeCopyFolder(fetchImpl, token, {
            id: folder.drive_id,
            name: folder.name,
            parentId: folder.parent_id,
            marker: folder.item,
          }),
        );
        made.push(folder.item);
      } catch (error) {
        if (made.length > 0) await store.made(this.link, made.splice(0));
        const trouble = isGoogle(error) ? driveTrouble(error) : null;
        if (trouble === "no_space") return store.fails(this.link, "no_room");
        // The folder it goes into isn't there any more.
        if (trouble === "no_access") return this.folderGone(folder.parent_id);
        if (trouble !== "folder_limit" && trouble !== "refused") throw error;
        await store.missed(this.link, folder.item, trouble);
      }
    }
    if (made.length > 0) await store.made(this.link, made);
  }

  /** One file. Every way it can end is recorded; only a lost lease or a dead connection gets out. */
  private async copy(item: CopyItem, root: { id: string; key: string | null }): Promise<void> {
    const { store, fetchImpl, sleep } = this.deps;
    const source = await this.keyed(item.source_id, item.source_key);
    const keys = [await this.keyed(root.id, root.key)];
    for (let wait = 1_000; ; wait *= 2) {
      try {
        // A Google document takes no chosen id: one an earlier try left behind is found by its marker.
        const earlier = item.kind === "doc" ? await this.earlier(item) : null;
        const made =
          earlier ??
          (await this.ask((token) =>
            copyFile(fetchImpl, token, {
              source,
              keys,
              targetId: item.drive_id,
              parentId: item.parent_id,
              name: item.name,
              marker: item.item,
            }),
          ));
        const copy = made === "taken" ? await this.earlier(item) : made;
        if (!copy) return await store.missed(this.link, item.item, "lost");
        return await this.settle(item, copy, source);
      } catch (error) {
        if (!isGoogle(error)) throw error;
        const trouble = driveTrouble(error);
        if (trouble === "slow_down" && wait <= LONGEST_WAIT_MS && !this.timeIsUp(wait)) {
          await sleep(wait);
          if (!this.halted) continue;
        }
        return await this.troubled(item, trouble, error);
      }
    }
  }

  /** What a refused or unanswered copy leaves behind. */
  private async troubled(
    item: CopyItem,
    trouble: ReturnType<typeof driveTrouble>,
    error: unknown,
  ): Promise<void> {
    const { store, fetchImpl } = this.deps;
    switch (trouble) {
      case "slow_down":
      case "daily_limit":
        this.halted = true;
        return store.rests(this.link, [item.item], trouble === "daily_limit" ? trouble : "busy");
      case "no_space":
        this.halted = true;
        return store.fails(this.link, "no_room");
      case "no_access": {
        // Google says the same of an original that is gone and of a folder that is.
        if (await this.ask((token) => folderUsable(fetchImpl, token, item.parent_id))) {
          return store.missed(this.link, item.item, "no_access");
        }
        return this.folderGone(item.parent_id);
      }
      case "source_busy":
      case "folder_limit":
        return store.missed(this.link, item.item, trouble);
      case "refused": {
        const off = error instanceof DriveApiError && error.reason === "cannotCopyFile";
        return store.missed(this.link, item.item, off ? "copy_off" : "refused");
      }
      default: {
        // Google may still be making a big one: looked for in ten minutes, never asked for twice.
        if (error instanceof DriveNoAnswerError && error.timedOut) return;
        const copy = await this.earlier(item);
        if (copy) return this.settle(item, copy, null);
        return store.missed(this.link, item.item, "again");
      }
    }
  }

  /** The folder a copy goes into was removed in the studio's Drive: that one alone, or the whole copy with it. */
  private async folderGone(folderId: string): Promise<void> {
    const { store, fetchImpl } = this.deps;
    const top = await store.topOf(this.link);
    if (
      top &&
      top !== folderId &&
      (await this.ask((token) => folderUsable(fetchImpl, token, top)))
    ) {
      return store.folderGone(this.link, folderId);
    }
    this.halted = true;
    return store.fails(this.link, "folder_removed");
  }

  /** The copy an earlier try made, if it is there. */
  private async earlier(item: CopyItem | FindItem): Promise<CopiedFile | null> {
    const { fetchImpl } = this.deps;
    const id = item.drive_id;
    if (id) return this.ask((token) => copiedFile(fetchImpl, token, id));
    const [first] = await this.ask((token) =>
      copiesMarked(fetchImpl, token, { parentId: item.parent_id, marker: item.item }),
    );
    return first ?? null;
  }

  /** A copy that is there is checked against its original, by the database. */
  private async settle(
    item: CopyItem | FindItem,
    copy: CopiedFile,
    source: KeyedId | null,
  ): Promise<void> {
    const { store, fetchImpl } = this.deps;
    if (copy.trashed) {
      const there = await this.ask((token) => folderUsable(fetchImpl, token, item.parent_id));
      if (!there) return this.folderGone(item.parent_id);
    }
    const facts = { id: copy.id, size: copy.size, md5: copy.md5 };
    let said = await store.copied(this.link, item.item, facts);
    if (said === "differs") {
      const from = source ?? (await this.keyed(item.source_id, item.source_key));
      const now = await this.ask((token) => sourceItem(fetchImpl, token, from));
      if (!now) return store.missed(this.link, item.item, "no_access");
      said = await store.copied(this.link, item.item, facts, {
        size: now.sizeBytes,
        md5: now.md5,
        changed_at: now.modifiedAt,
      });
    }
    if (said === "checked") this.copied += 1;
  }

  /** A copy asked for by a run that never heard the answer, or one Google had no checksum for yet. */
  private async find(item: FindItem): Promise<void> {
    const copy = await this.earlier(item);
    if (copy) return this.settle(item, copy, null);
    return this.deps.store.missed(this.link, item.item, "again");
  }

  /** Older copies whose original was replaced keep their place, under a name that says so. */
  private async aside(items: Extract<Step, { do: "aside" }>["items"]): Promise<void> {
    const { store, fetchImpl } = this.deps;
    for (const item of items) {
      try {
        await this.ask((token) =>
          renameFolder(fetchImpl, token, {
            folderId: item.drive_id,
            name: olderCopyName(item.name),
          }),
        );
      } catch (error) {
        // Removed in Drive meanwhile: nothing to rename.
        if (!(error instanceof DriveApiError && error.status === 404)) throw error;
      }
      await store.asided(this.link, [item.item]);
    }
  }

  /** Leave out and Put back: the link's one top item, to Drive's trash or out of it. Never the source. */
  private async putAway(step: Extract<Step, { do: "trash" | "untrash" }>): Promise<void> {
    const { store, fetchImpl } = this.deps;
    const said = await this.ask(async (token, accountId) => {
      if (step.account_sub !== accountId) return "other_account" as const;
      const facts = await fileFacts(fetchImpl, token, step.drive_id);
      if (!facts) return "gone" as const;
      const trash = step.do === "trash";
      // Moved out of the task's folder by hand since: somebody wants it where it is now.
      if (trash && step.parent_id && !facts.parents.includes(step.parent_id))
        return "moved" as const;
      if (facts.trashed !== trash) {
        await setTrashed(fetchImpl, token, { fileId: step.drive_id, trashed: trash });
      }
      return "ok" as const;
    });
    if (said === "ok") return store.cleaned(this.link, { ok: true, there: true });
    if (said === "gone") return store.cleaned(this.link, { ok: true, there: false });
    return store.cleaned(this.link, { ok: false, error: said });
  }
}

function copierDeps(service: ServiceSupabase, whole: AbortSignal | null): CopierDeps | null {
  const env = readDriveEnv();
  if (env.mode === "off" || !env.apiKey) return null;
  const fetchImpl = patientFetch(fetch, CALL_MS, whole);
  return {
    store: linkStore(service),
    async drive(orgId) {
      const row = await connectedAccount(service, orgId);
      if (!row) return null;
      if (jobIsDown(row.copier_ran_at, systemClock())) captureException(new CopierDownError());
      return driveCalls({ service, row, fetchImpl, clock: systemClock });
    },
    async freshSpace(orgId, now = false) {
      try {
        const at = systemClock();
        const row = await connectedAccount(service, orgId);
        const read = row?.quota_checked_at ? Date.parse(row.quota_checked_at) : 0;
        if (!now && at.getTime() - read < QUOTA_MS) return;
        if (now && !row) throw new DriveUnavailableError();
        await refreshDriveQuota({ service, orgId, fetchImpl, now: at });
      } catch (error) {
        if (now) throw error;
        // Copying goes by the last count; the daily check says when Drive can't be read at all.
        if (!isGoogle(error)) captureException(error);
      }
    },
    place: (orgId, task) =>
      readyTaskFolder({ service, orgId, task, fetchImpl, now: systemClock() }),
    fetchImpl,
    apiKey: env.apiKey,
    tokenKey: env.tokenKey,
    clock: systemClock,
    // Not all at the same moment again: Google was busy because of too many at once.
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms * (0.75 + Math.random() / 2))),
  };
}

/**
 * A timer that no longer fires reports nothing by itself. So a person's tap on a link finds it out for us: one issue
 * in Sentry, however many taps. It is ours to put right, so it is never said to people.
 */
export class CopierDownError extends Error {
  constructor() {
    super("drive_copy has not run for 15 minutes: pasted Drive links are not being copied");
    this.name = "CopierDownError";
  }
}

/** It has run before, and not for 15 minutes (each run stamps `drive_account.copier_ran_at` first). */
export function jobIsDown(ranAt: string | null, now: Date): boolean {
  return ranAt !== null && now.getTime() - Date.parse(ranAt) > DOWN_MS;
}

/** `drive_copy` (WORKFLOWS §8): every minute, behind `/api/cron/drive-copy`. */
export async function driveCopyJob(): Promise<CopierReport> {
  const deps = copierDeps(serviceClient(), null);
  return deps ? runCopier(deps) : { on: false, links: 0, copied: 0, held: 0 };
}

/** The look a tap starts, after its answer: at most twenty seconds, and never a copy. */
export async function lookNow(linkId: string): Promise<void> {
  try {
    const deps = copierDeps(serviceClient(), AbortSignal.timeout(LOOK_MS));
    if (deps) await lookAtLink(deps, linkId);
  } catch (error) {
    captureException(error); // The every-minute job looks at it then.
  }
  // Nothing else keeps the Worker awake now: what was reported on the way is sent first.
  await flushCaptured();
}
