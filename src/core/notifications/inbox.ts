import "server-only";

import { cache } from "react";

import { getSessionBundle } from "@/core/auth/session-bundle";
import { createServerSupabase } from "@/core/db/server";
import { systemClock } from "@/core/time";

import type { ServerUnread } from "./read-receipts";

/**
 * The member's own notifications (task 5.1, kickoff 5 decision 4; DATA-MODEL §9): the bell's
 * unread count, the history screen's pages and the read receipts. Read and written as the member:
 * RLS hands them their own rows only, and the API may set `read_at` alone (a read is view state,
 * not audited). Rows are written by `app.notify()` inside the transitions, never here.
 */

/** Alerts' entries per read: the first screen, then each "Show older" (V5b-D). */
export const INBOX_PAGE_SIZE = 20;

/**
 * One entry of the Alerts list (5B decision 10, `notifications_inbox`): a notification, or a run
 * of consecutive ones about the same record on the same IST day, drawn as its newest row.
 */
export interface InboxRow {
  /** The newest row's id: what the entry opens (`/open?n=`) or reads. */
  id: string;
  kind: string;
  title: string;
  body: string | null;
  /** An app route the row opens (through `/open`); null when there is nothing to open. */
  link: string | null;
  createdAt: string;
  /** How many notifications the entry holds (1 for most). */
  runSize: number;
  /** Their kinds, sorted. */
  runKinds: string[];
  /** The ids still unread, newest first: the entry is unread while any is. */
  runUnread: string[];
  /**
   * Who caused the newest row (V5b-D: their photo leads the row), with the name and photo the
   * viewer's directory shows (null when they are not in it); null for a job's alert.
   */
  actor: { id: string; name: string | null; avatarFileId: string | null } | null;
  /** It holds a request the member still has to decide (23 Dec 2026): the hourglass. */
  waiting: boolean;
  /** The id of what it is about, so a task handed in twice is one task; null without one. */
  record: string | null;
  /** An older entry of its kind, by the same person, on the same IST day comes after it (under this filter). */
  more: boolean;
  /** Everything it stands for is one person's doing, so its number is theirs. */
  oneActor: boolean;
}

/** Where "Show older" carries on: the newest row of the last entry shown (V5b-D, keyset). */
export interface InboxCursor {
  at: string;
  id: string;
}

/**
 * How many of the member's notifications are unread: the bell's count (the bar's Alerts for
 * Staff, the title bar's and the top bar's bell for the Owner and Admins). On a screen it is the
 * shell's bundle's (`getSessionBundle()`, P2): the layout's nav counts, each title bar's bell and
 * Alerts share that one call. With the server's clock when it was counted, so the device knows
 * which of its own reads the count already holds.
 */
export const readUnread = cache(async (): Promise<ServerUnread> => {
  return (await getSessionBundle()).unread;
});

/**
 * The count read on its own, for a background route outside the screens
 * (`GET /api/notifications/unread`), which must not pay for the shell's other counts.
 */
export async function readUnreadAlone(): Promise<ServerUnread> {
  // Stamped before the count is asked: a read written before this moment is in it (the device's
  // read receipts, `read-receipts.ts`, compare the two).
  const countedAt = systemClock().getTime();
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return { count: count ?? 0, countedAt };
}

/**
 * The member's Alerts in keyset pages, newest first (`notifications_inbox_page`, V5b-D): the first
 * `INBOX_PAGE_SIZE` entries, or with `before` the ones after that entry ("Show older"), so a new
 * alert never shifts or repeats a row. Same-record runs are made by the database, and each entry
 * carries its actor's name and photo from the same read, and whether it still waits for them. `next` is
 * where the next "Show older" starts; null at the end. `unreadOnly`: the "Unread" filter. `roster`: the
 * active team's full names, for short ones that can't be mistaken; empty for the Crew, whose alerts keep
 * their whole text (23 Dec 2026).
 */
export async function listInboxPage({
  unreadOnly = false,
  before = null,
}: {
  unreadOnly?: boolean;
  before?: InboxCursor | null;
} = {}): Promise<{ rows: InboxRow[]; next: InboxCursor | null; roster: string[] }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("notifications_inbox_page", {
    p_unread_only: unreadOnly,
    // The generated types mark a function's arguments not-null; null means the first page.
    p_before_at: (before?.at ?? null) as string,
    p_before_id: (before?.id ?? null) as string,
    // One more than a page: whether there is anything older.
    p_limit: INBOX_PAGE_SIZE + 1,
  });
  if (error) throw error;
  const rows = data.slice(0, INBOX_PAGE_SIZE).map((row): InboxRow => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    // A function's columns are typed not-null; these may be null.
    body: (row.body as string | null) ?? null,
    link: (row.link as string | null) ?? null,
    createdAt: row.created_at,
    runSize: row.run_size,
    runKinds: row.run_kinds,
    runUnread: row.run_unread,
    actor: (row.actor_id as string | null)
      ? {
          id: row.actor_id,
          name: (row.actor_name as string | null) ?? null,
          avatarFileId: (row.actor_avatar_file_id as string | null) ?? null,
        }
      : null,
    waiting: row.waiting,
    record: (row.record as string | null) ?? null,
    more: row.more,
    oneActor: row.one_actor,
  }));
  const last = rows.at(-1);
  return {
    rows,
    next: data.length > INBOX_PAGE_SIZE && last ? { at: last.createdAt, id: last.id } : null,
    // On the first row only, and only for whoever reads the team.
    roster: (data[0]?.roster as string[] | null | undefined) ?? [],
  };
}

/**
 * One of the member's own notifications, marked read (a tap on it) and its link, for the
 * deep-link entry. Null when it is not theirs or does not exist (RLS): nothing is marked.
 */
export async function markOneRead(
  id: string,
): Promise<{ link: string | null; marked: boolean } | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: systemClock().toISOString() })
    .eq("id", id)
    .is("read_at", null)
    .select("link")
    .maybeSingle();
  if (error) throw error;
  if (data) return { link: data.link, marked: true };
  // Already read: still theirs to open.
  const { data: row, error: readError } = await supabase
    .from("notifications")
    .select("link")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;
  return row ? { link: row.link, marked: false } : null;
}

/**
 * A row holding a run about one record, opened (5B decision 10): that notification and every
 * unread one about the same record are read, as opening the record does (kickoff 5 decision 4),
 * so the row is not left unread behind a page that marks nothing. How many were marked, and the
 * link. Null when it is not theirs.
 */
export async function markRunRead(
  id: string,
): Promise<{ link: string | null; marked: number } | null> {
  const opened = await markOneRead(id);
  if (!opened) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("notifications")
    .select("entity, entity_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  const rest =
    data?.entity && data.entity_id ? await rpcMarkRecordRead(data.entity, data.entity_id) : 0;
  return { link: opened.link, marked: (opened.marked ? 1 : 0) + rest };
}

/**
 * How many of the member's unread rows are about one record: what opening it takes off the bell
 * on the device at once (owner decision 2026-10-01), and whether there is anything to mark.
 */
export async function countUnreadAbout(entity: string, entityId: string): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("entity", entity)
    .eq("entity_id", entityId)
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Opening a record marks the member's unread rows about it read (`notifications_mark_read`). */
export async function rpcMarkRecordRead(entity: string, entityId: string): Promise<number> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("notifications_mark_read", {
    entity,
    entity_id: entityId,
  });
  if (error) throw error;
  return data;
}

/** "Mark all read" (`notifications_mark_all_read`): how many were marked. */
export async function rpcMarkAllRead(): Promise<number> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("notifications_mark_all_read");
  if (error) throw error;
  return data;
}
