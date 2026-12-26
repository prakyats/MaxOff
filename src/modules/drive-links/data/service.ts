import "server-only";

import { z } from "zod";

import { createServiceSupabase, type ServiceSupabase } from "@/core/db/service";
import type { TaskFolderInput } from "@/core/drive/folders";
import { ACCOUNT_COLUMNS, type AccountRow } from "@/core/drive/server";
import { systemClock, todayIST } from "@/core/time";

/**
 * The copier's side of a pasted Drive link (v5.5, DATA-MODEL §8c), by service role only. **The database decides
 * what comes next** (`drive_link_next`) and keeps every state; the Worker asks Google and reports what it
 * heard. Each call names the lease the run holds the link by, so a run that lost it can change nothing.
 */

export const serviceClient = createServiceSupabase;

/**
 * The organisation's connected Drive, when Google last said how full it is, and when the every-minute job last ran;
 * null: no Drive is usable.
 */
export async function connectedAccount(
  service: ServiceSupabase,
  orgId: string,
): Promise<(AccountRow & { quota_checked_at: string | null }) | null> {
  const { data, error } = await service
    .from("drive_account")
    .select(`${ACCOUNT_COLUMNS}, quota_checked_at`)
    .eq("org_id", orgId)
    .eq("state", "connected")
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** A link one run holds: five minutes, and five more with each call that names its lease. */
export type HeldLink = { linkId: string; lease: string; orgId: string };

const item = z.string().min(1);
const source = { source_id: z.string().min(1), source_key: z.string().nullable() };
/** The pasted folder: its key opens what is in it. */
const root = z.object({ id: z.string().min(1), key: z.string().nullable() });

const stepSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("nothing") }),
  z.object({ do: z.literal("ids") }),
  z.object({ do: z.literal("space") }),
  z.object({ do: z.literal("look"), ...source }),
  z.object({ do: z.literal("list"), item, ...source, root }),
  z.object({ do: z.literal("place") }),
  z.object({
    do: z.literal("make"),
    used: z.number(),
    items: z.array(z.object({ item, drive_id: item, name: z.string(), parent_id: item })),
  }),
  z.object({
    do: z.literal("copy"),
    used: z.number(),
    root,
    items: z.array(
      z.object({
        item,
        kind: z.enum(["file", "doc"]),
        drive_id: z.string().nullable(),
        ...source,
        size: z.number().nullable(),
        parent_id: item,
        name: z.string(),
      }),
    ),
  }),
  z.object({
    do: z.literal("find"),
    items: z.array(
      z.object({
        item,
        kind: z.enum(["file", "doc"]),
        drive_id: z.string().nullable(),
        asked: z.boolean(),
        parent_id: item,
        ...source,
      }),
    ),
  }),
  z.object({
    do: z.literal("aside"),
    items: z.array(z.object({ item, drive_id: item, name: z.string() })),
  }),
  z.object({
    do: z.enum(["trash", "untrash"]),
    drive_id: item,
    parent_id: z.string().nullable(),
    account_sub: z.string().nullable(),
  }),
]);

/** What a run does next with the link it holds. */
export type Step = z.infer<typeof stepSchema>;
export type CopyItem = Extract<Step, { do: "copy" }>["items"][number];
export type FindItem = Extract<Step, { do: "find" }>["items"][number];

/** One thing a folder of the source holds, as reported (`drive_link_listed`). */
export type ListedItem = {
  id: string;
  /** Its resource key, sealed. */
  key: string | null;
  name: string;
  kind: "folder" | "file" | "doc" | "shortcut";
  size: number | null;
  md5: string | null;
  changed_at: string | null;
  arrived_at: string | null;
  owned: boolean;
  /** Null: not known (Google will say when it is copied). */
  can_copy: boolean | null;
  can_list: boolean;
};

/** The pasted item itself (`drive_link_looked`). */
export type Looked =
  | { problem: "private" | "shortcut" }
  | {
      kind: "folder" | "file" | "doc";
      name: string;
      size: number | null;
      md5: string | null;
      owned: boolean;
      can_copy: boolean;
      changed_at: string | null;
      arrived_at: string | null;
    };

/** A copy as Google reports it. */
export type CopyFacts = { id: string; size: number | null; md5: string | null };
/** The original, read again. */
export type SourceNow = { size: number | null; md5: string | null; changed_at: string | null };

/** Why a file or folder wasn't copied or made: `again` and `lost` are tried again, `source_busy` waits. */
export type Missed =
  | "again"
  | "lost"
  | "source_busy"
  | "copy_off"
  | "cannot_list"
  | "no_access"
  | "refused"
  | "folder_limit"
  // Its copy is in the bin of the studio's Drive.
  | "gone";

export function linkStore(service: ServiceSupabase) {
  const by = (link: HeldLink) => ({ p_link_id: link.linkId, p_lease: link.lease });
  const must = <T>({ data, error }: { data: T; error: unknown }): T => {
    if (error) throw error;
    return data;
  };
  return {
    /** The links due now, or this one: each held for this run alone. */
    async claim(linkId: string | null, limit: number): Promise<HeldLink[]> {
      const held = must(
        await service.rpc("drive_links_claim", {
          ...(linkId ? { p_link_id: linkId } : {}),
          p_limit: limit,
        }),
      );
      return (held ?? []).map((row) => ({
        linkId: row.link_id,
        lease: row.lease,
        orgId: row.org_id,
      }));
    },
    async next(link: HeldLink, ids: readonly string[], slots: number): Promise<Step> {
      return stepSchema.parse(
        must(
          await service.rpc("drive_link_next", { ...by(link), p_ids: [...ids], p_slots: slots }),
        ),
      );
    },
    async looked(link: HeldLink, found: Looked): Promise<void> {
      must(await service.rpc("drive_link_looked", { ...by(link), p_found: found }));
    },
    async listed(
      link: HeldLink,
      folder: string,
      items: readonly ListedItem[],
      done: boolean,
      notOpen: number,
    ): Promise<void> {
      must(
        await service.rpc("drive_link_listed", {
          ...by(link),
          p_folder: folder,
          p_items: [...items],
          p_done: done,
          p_not_open: notOpen,
        }),
      );
    },
    async placed(link: HeldLink, parentId: string, accountId: string): Promise<void> {
      must(
        await service.rpc("drive_link_placed", {
          ...by(link),
          p_parent_id: parentId,
          p_account_sub: accountId,
        }),
      );
    },
    async made(link: HeldLink, items: readonly string[]): Promise<void> {
      must(await service.rpc("drive_link_made", { ...by(link), p_items: [...items] }));
    },
    /** `differs`: the original must be read again and passed as `now`. */
    async copied(
      link: HeldLink,
      itemId: string,
      copy: CopyFacts,
      now: SourceNow | null = null,
    ): Promise<string> {
      const said = must(
        await service.rpc("drive_link_copied", {
          ...by(link),
          p_item: itemId,
          p_copy: copy,
          ...(now ? { p_source: now } : {}),
        }),
      );
      return said ?? "";
    },
    async missed(link: HeldLink, itemId: string, why: Missed): Promise<void> {
      must(await service.rpc("drive_link_missed", { ...by(link), p_item: itemId, p_reason: why }));
    },
    /** Somebody removed this folder of the copy in the studio's Drive: it, and what was to go into it, isn't copied. */
    async folderGone(link: HeldLink, folderId: string): Promise<void> {
      must(await service.rpc("drive_link_folder_gone", { ...by(link), p_drive_id: folderId }));
    },
    /** The copy's one top item in the studio's Drive. */
    async topOf(link: HeldLink): Promise<string | null> {
      const row = must(
        await service.from("drive_links").select("drive_id").eq("id", link.linkId).single(),
      );
      return row!.drive_id;
    },
    /** Google takes no more copies for now, for the whole studio. */
    async rests(
      link: HeldLink,
      items: readonly string[],
      why: "busy" | "daily_limit",
    ): Promise<void> {
      must(await service.rpc("drive_link_rests", { ...by(link), p_items: [...items], p_why: why }));
    },
    async fails(link: HeldLink, why: "no_room" | "folder_removed" | "too_many"): Promise<void> {
      must(await service.rpc("drive_link_fails", { ...by(link), p_problem: why }));
    },
    async asided(link: HeldLink, items: readonly string[]): Promise<void> {
      must(await service.rpc("drive_link_asided", { ...by(link), p_items: [...items] }));
    },
    /** How a left-out link's step in Drive ended. `there`: Drive has the item. */
    async cleaned(
      link: HeldLink,
      outcome: { ok: true; there: boolean } | { ok: false; error: string },
    ): Promise<void> {
      must(
        await service.rpc("drive_link_cleaned", {
          ...by(link),
          p_ok: outcome.ok,
          p_there: outcome.ok ? outcome.there : true,
          ...(outcome.ok ? {} : { p_error: outcome.error }),
        }),
      );
    },
    /** A step that is about no single file got no answer: let go, and tried again later. */
    async waits(link: HeldLink, busy: boolean): Promise<void> {
      must(await service.rpc("drive_link_waits", { ...by(link), p_busy: busy }));
    },
    /** The run lets go. `again`: its time was up with work left. */
    async release(link: HeldLink, again: boolean): Promise<void> {
      must(await service.rpc("drive_link_release", { ...by(link), p_again: again }));
    },
    /** The task's folder in Drive, as the upload link's and the hand-in's files ask for it. */
    async folderOf(link: HeldLink): Promise<TaskFolderInput> {
      const row = must(
        await service
          .from("drive_links")
          .select("tasks!inner(id, title, clients(id, name))")
          .eq("id", link.linkId)
          .single(),
      );
      const task = one(row!.tasks)!;
      const client = one(task.clients);
      return {
        client: client ? { id: client.id, name: client.name } : null,
        today: todayIST(systemClock),
        task: { id: task.id, title: task.title },
      };
    },
  };
}
export type LinkStore = ReturnType<typeof linkStore>;

const one = <T>(value: T | T[] | null): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : value;
