"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { Result } from "@/core/errors/result";
import { getInBackground } from "@/core/http/background";
import { describeError, toastResult, toastThrown } from "@/core/ui/toast";
import { useReadAgain } from "@/core/ui/use-read-again";
import { rereadPage } from "@/core/upload/sending";

import {
  leaveOutDriveLink,
  pasteDriveLink,
  putBackDriveLink,
  retryDriveLink,
  startDriveLink,
} from "../actions/drive-links";
import type { HandinRead } from "../data/handin";
import type { DriveLink } from "../domain/drive-links";
import { type ListedLink, linkName, readAgainIn } from "../domain/drive-rows";

/** How long the message after ✕ stays, with its Put back. */
const UNDO_MS = 6000;

/** What the page's own parts hang on: which links there are, and where each one stands. */
const standing = (links: readonly DriveLink[]) =>
  links
    .map((link) =>
      [
        link.id,
        link.state,
        link.problem,
        link.started,
        link.stuck,
        link.missing,
        link.cleanup,
      ].join(),
    )
    .join(";");

/**
 * A version's pasted Google Drive links, live (v5.5, WORKFLOWS §5D): read again every 2 seconds while one is
 * looked at and every 10 while it is copied, with the card on screen (ARCHITECTURE §10a's exception for a
 * task's Uploads); nothing runs once nothing moves. The page itself is read again only when a link's standing
 * changes, for the parts that hang on it (Mark done, the folder in Drive).
 */
export function useDriveLinks({
  taskId,
  version,
  onBehalfOf,
  listed,
  connected,
  root,
}: {
  taskId: string;
  /** The version in view. */
  version: number;
  onBehalfOf: string | null;
  /** Its links as the page read them; the left-out ones too. */
  listed: readonly ListedLink[];
  /** The studio's Drive is connected. */
  connected: boolean;
  root: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const [links, setLinks] = useState(listed);
  const [online, setOnline] = useState(connected);
  /** The read after a paste failed: asked again soon, so the link is there. */
  const [awaited, setAwaited] = useState(false);
  /** Links whose tap is on its way. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  // The page's own fresh read replaces the card's.
  const [fromPage, setFromPage] = useState(listed);
  if (listed !== fromPage) {
    setFromPage(listed);
    setLinks(listed);
    setOnline(connected);
  }

  const names = useMemo(() => new Map(listed.map((link) => [link.pastedBy, link.by])), [listed]);
  /** What the page was last read again for, so a change it never shows is asked for once. */
  const asked = useRef("");

  const reread = useCallback(async (): Promise<ListedLink[] | null> => {
    const read = await getInBackground<HandinRead>("/api/handin/versions", { task: taskId });
    if (!read.ok) return null;
    const now = read.data.versions.find((one) => one.version === version)?.driveLinks ?? [];
    const named = now.map((link) => ({ ...link, by: names.get(link.pastedBy) ?? "Someone" }));
    setLinks(named);
    setAwaited(false);
    setOnline(read.data.drive === "connected");
    const stands = standing(named);
    if (stands !== standing(listed) && stands !== asked.current) {
      asked.current = stands;
      void rereadPage(() => router.refresh());
    }
    return named;
  }, [taskId, version, names, listed, router]);

  useReadAgain(root, awaited ? 2_000 : readAgainIn(links, { connected: online }), reread);

  async function tap(
    id: string,
    run: (input: { linkId: string; onBehalfOf: string | null }) => Promise<Result<unknown>>,
    success?: string,
  ): Promise<boolean> {
    setBusy((now) => new Set(now).add(id));
    try {
      const result = await run({ linkId: id, onBehalfOf });
      if (success === undefined || !result.ok) toastResult(result);
      else toast.success(success);
      await reread();
      return result.ok;
    } catch (error) {
      toastThrown(error);
      return false;
    } finally {
      setBusy((now) => new Set([...now].filter((one) => one !== id)));
    }
  }

  /**
   * Puts a link into the version and starts looking at it. The answer is the link's id, or why not, in words for
   * under the box. An answer that never came back is no reason to paste twice: the link is there after all.
   * `id` is Google's own, as the box read it.
   */
  async function paste(pasted: {
    text: string;
    id: string;
  }): Promise<{ id: string } | { problem: string }> {
    const result = await pasteDriveLink({ taskId, text: pasted.text, onBehalfOf });
    if (result.ok) {
      if ((await reread()) === null) setAwaited(true);
      return { id: result.data.linkId };
    }
    const mine = (await reread())?.find(
      (link) => link.mine && link.state !== "left_out" && link.url?.includes(pasted.id),
    );
    if (mine) return { id: mine.id };
    const { title, description } = describeError(result.error);
    return { problem: description ?? title };
  }

  const start = (id: string, success: string) => tap(id, startDriveLink, success);
  const retry = (id: string) => tap(id, retryDriveLink);
  const putBack = (id: string, name: string) => tap(id, putBackDriveLink, `${name} is back`);

  /** ✕. False: it didn't happen, and whoever asked keeps asking. */
  async function leaveOut(link: ListedLink, quietly = false): Promise<boolean> {
    const name = linkName(link);
    const result = await leaveOutDriveLink({ linkId: link.id, onBehalfOf });
    if (!result.ok) toastResult(result);
    else if (!quietly) {
      const message = toast.success(`${name} left out`, { duration: UNDO_MS });
      if (link.started) void offerPutBack(message, link.id, name);
    }
    await reread();
    return result.ok || result.error.code !== "INTERNAL";
  }

  /** The message gains Put back once Drive has the copy in its trash, a moment after ✕: before, it is refused. */
  async function offerPutBack(message: string | number, id: string, name: string) {
    const until = performance.now() + UNDO_MS - 1000;
    while (root.current && performance.now() < until) {
      const now = (await reread())?.find((link) => link.id === id);
      if (now?.canPutBack) {
        const action = { label: "Put back", onClick: () => void putBack(id, name) };
        toast.success(`${name} left out`, { id: message, duration: UNDO_MS, action });
        return;
      }
      // Gone from Drive, moved elsewhere, or refused: its row says so, with what helps.
      if (now && (now.cleanup === null || now.cleanupFailed)) return;
      await new Promise((go) => window.setTimeout(go, 1000));
    }
  }

  return {
    rows: links.filter((link) => link.state !== "left_out"),
    /** Left out once its copy was asked for: before that there was nothing to put back. */
    leftOut: links.filter((link) => link.state === "left_out" && link.started),
    connected: online,
    awaited,
    busy,
    paste,
    start,
    retry,
    leaveOut,
    putBack,
    reread,
  };
}

export type DriveLinks = ReturnType<typeof useDriveLinks>;
