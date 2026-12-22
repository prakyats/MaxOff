"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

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
import { type ListedLink, linkName, readAgainIn, standings } from "../domain/drive-rows";

/** How long the message after ✕ stays, with its Put back. */
const UNDO_MS = 6000;
/** How long Put back is followed for its message; after that the link's own row says how it goes. */
const PUT_BACK_MS = 20_000;

/** Who pasted it, and for whom: a freelancer's coordinator pastes for each of them. */
const whose = (link: DriveLink) => `${link.pastedBy} for ${link.onBehalfOf ?? ""}`;

/**
 * A version's pasted Google Drive links, live (v5.5, WORKFLOWS §5D): read again every 2 seconds while one is
 * looked at and every 10 while it is copied, with the card on screen (ARCHITECTURE §10a's exception for a
 * task's Uploads); nothing runs once nothing moves. The page itself is read again only when a link's standing
 * changes (`standings`), for the parts that hang on it; a tap's own answer brings the page with it.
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
  /** The card isn't sure of what it shows (the read after a paste failed, say): it is asked again soon. */
  const [awaited, setAwaited] = useState(false);
  /** Links whose tap is on its way. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** The same, known within the tap: a double tap acts once. */
  const running = useRef(new Set<string>());
  // The page's own read replaces the card's. Where they differ it may be the older one, only later in: one more
  // read says, or a link that waits for nobody would stay as it was a moment before.
  const [fromPage, setFromPage] = useState(listed);
  if (listed !== fromPage) {
    setFromPage(listed);
    if (standings(listed) !== standings(links)) setAwaited(true);
    setLinks(listed);
    setOnline(connected);
  }

  const names = useMemo(
    () =>
      new Map(
        listed.flatMap((link) => [
          [link.id, link.by],
          [whose(link), link.by],
        ]),
      ),
    [listed],
  );
  /** What the page was last read again for, so a change it never shows is asked for once. */
  const asked = useRef("");
  /** The reads in their order: an old answer that lands late undoes nothing. */
  const reads = useRef({ asked: 0, shown: 0 });

  /** `page` false: right after a tap that was taken, whose answer has the page in it. */
  const reread = useCallback(
    async (page = true): Promise<ListedLink[] | null> => {
      const turn = ++reads.current.asked;
      const read = await getInBackground<HandinRead>("/api/handin/versions", { task: taskId });
      if (!read.ok) return null;
      const now = read.data.versions.find((one) => one.version === version)?.driveLinks ?? [];
      const named = now.map((link) => ({
        ...link,
        by: names.get(link.id) ?? names.get(whose(link)) ?? "Someone",
      }));
      if (turn < reads.current.shown) return named;
      reads.current.shown = turn;
      setLinks(named);
      setAwaited(false);
      setOnline(read.data.drive === "connected");
      const stands = standings(named);
      if (page && stands !== standings(listed) && stands !== asked.current) {
        asked.current = stands;
        void rereadPage(() => router.refresh());
      }
      return named;
    },
    [taskId, version, names, listed, router],
  );

  useReadAgain(root, awaited ? 2_000 : readAgainIn(links, { connected: online }), reread);

  /** One tap on a link at a time; null: another is on its way. */
  async function once<T>(id: string, run: () => Promise<T>): Promise<T | null> {
    if (running.current.has(id)) return null;
    running.current.add(id);
    setBusy(new Set(running.current));
    try {
      return await run();
    } finally {
      running.current.delete(id);
      setBusy(new Set(running.current));
    }
  }

  /** Reads every second until `answer` says something of the link, the card is gone or the time is up. */
  async function follow<T>(
    id: string,
    ms: number,
    answer: (link: ListedLink | undefined) => T | null,
  ): Promise<T | null> {
    const until = performance.now() + ms;
    for (;;) {
      const now = await reread();
      const said = now ? answer(now.find((link) => link.id === id)) : null;
      if (said !== null || !root.current || performance.now() > until) return said;
      await new Promise((go) => window.setTimeout(go, 1000));
    }
  }

  /**
   * Puts a link into the version and starts looking at it. The answer is the link's id, or why not, in words for
   * under the box; `again`: nothing is wrong with the link, so it may be asked once more. An answer that never came
   * back is no reason to paste twice: the link is there after all. `id` is Google's own, as the box read it.
   */
  async function paste(pasted: {
    text: string;
    id: string;
  }): Promise<{ id: string } | { problem: string; again: boolean }> {
    const result = await pasteDriveLink({ taskId, text: pasted.text, onBehalfOf });
    if (result.ok) {
      if ((await reread(false)) === null) setAwaited(true);
      return { id: result.data.linkId };
    }
    const mine = (await reread())?.find(
      (link) => link.mine && link.state !== "left_out" && link.url?.includes(pasted.id),
    );
    if (mine) return { id: mine.id };
    const { title, description } = describeError(result.error);
    return { problem: description ?? title, again: result.error.code === "INTERNAL" };
  }

  /** "Copy 118 files": its row begins with the answer, so the window needs to wait for nothing more. */
  async function start(id: string, success: string): Promise<boolean> {
    const started = await once(id, async () => {
      try {
        const result = await startDriveLink({ linkId: id, onBehalfOf });
        if (!result.ok) {
          toastResult(result);
          return false;
        }
        toast.success(success);
        setLinks((now) =>
          now.map((one) => (one.id === id ? { ...one, started: true, canStart: false } : one)),
        );
        return true;
      } catch (error) {
        toastThrown(error);
        return false;
      }
    });
    void reread(started !== true);
    return started === true;
  }

  const retry = (id: string) =>
    once(id, async () => {
      try {
        const result = await retryDriveLink({ linkId: id, onBehalfOf });
        toastResult(result);
        await reread(!result.ok);
      } catch (error) {
        toastThrown(error);
      }
    });

  /** Out of Drive's trash and on with its copy: said once it is so. If Drive refuses, its row says that. */
  const putBack = (id: string, name: string) =>
    once(id, async () => {
      try {
        const result = await putBackDriveLink({ linkId: id, onBehalfOf });
        if (!result.ok) {
          toastResult(result);
          await reread();
          return;
        }
        const back = await follow(id, PUT_BACK_MS, (link) =>
          !link || link.cleanupFailed || link.gone
            ? "no"
            : link.state !== "left_out"
              ? "yes"
              : null,
        );
        if (back === "yes") toast.success(`${name} is back`);
      } catch (error) {
        toastThrown(error);
      }
    });

  /** ✕. False: it didn't happen, and whoever asked keeps asking. */
  async function leaveOut(link: ListedLink, quietly = false): Promise<boolean> {
    const name = linkName(link);
    const done = await once(link.id, async () => {
      const result = await leaveOutDriveLink({ linkId: link.id, onBehalfOf });
      if (!result.ok) toastResult(result);
      else if (!quietly) {
        const message = toast.success(`${name} left out`, { duration: UNDO_MS });
        if (link.started) void offerPutBack(message, link.id, name);
      }
      await reread(!result.ok);
      return result.ok || result.error.code !== "INTERNAL";
    });
    return done === true;
  }

  /** The message gains Put back once Drive has the copy in its trash, a moment after ✕: before, it is refused. */
  async function offerPutBack(message: string | number, id: string, name: string) {
    const can = await follow(id, UNDO_MS - 1000, (link) =>
      // Gone from Drive, moved elsewhere, or refused: its row says so, with what helps.
      link?.canPutBack
        ? "yes"
        : link && (link.cleanup === null || link.cleanupFailed)
          ? "no"
          : null,
    );
    if (can !== "yes") return;
    const action = { label: "Put back", onClick: () => void putBack(id, name) };
    toast.success(`${name} left out`, { id: message, duration: UNDO_MS, action });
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
