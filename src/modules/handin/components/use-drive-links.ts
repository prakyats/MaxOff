"use client";

import { useRouter } from "next/navigation";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { type ListedLink, linkName, readAgainIn } from "../domain/drive-rows";
import { cardSays, pageCame, pageFollows, standing } from "../domain/page-follows";

/** Soon after a tap: what it did is known by then, mostly. */
const AFTER_TAP_MS = 1000;
/** An answer was lost: asked until one comes. */
const LOST_MS = 2000;
/** How long the message after ✕ stays, with its Put back. */
const UNDO_MS = 6000;
/** How long Put back is followed for its message; after that the link's own row says how it goes. */
const PUT_BACK_MS = 20_000;

/** Who pasted it, and for whom: a freelancer's coordinator pastes for each of them. */
const whose = (link: DriveLink) => `${link.pastedBy} for ${link.onBehalfOf ?? ""}`;

/**
 * A version's pasted Google Drive links, live (v5.5, WORKFLOWS §5D): read again every 2 seconds while one is
 * looked at and every 10 while it is copied, with the card on screen (ARCHITECTURE §10a's exception for a
 * task's Uploads); nothing runs once nothing moves. The page itself is read again only when what its own parts
 * hang on has changed (`page-follows.ts`).
 */
export function useDriveLinks({
  taskId,
  version,
  onBehalfOf,
  listed,
  says,
  connected,
  root,
}: {
  taskId: string;
  /** The version in view. */
  version: number;
  onBehalfOf: string | null;
  /** Its links as the page read them; the left-out ones too. */
  listed: readonly ListedLink[];
  /** What the page's own parts hang on, as the page read it (`standing`). */
  says: string;
  /** The studio's Drive is connected. */
  connected: boolean;
  root: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const [links, setLinks] = useState<readonly DriveLink[]>(listed);
  const [online, setOnline] = useState(connected);
  /** What the card was told last, by its own read or by the page's. */
  const [known, setKnown] = useState(says);
  /** The card isn't sure of what it shows: when it is asked again. */
  const [unsure, setUnsure] = useState<number | null>(null);
  /** The card has read itself since a tap: the page that comes with the tap's answer is older than that. */
  const [ahead, setAhead] = useState(false);
  /** Links whose tap is on its way. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** The same, known within the tap: a double tap acts once. */
  const running = useRef(new Set<string>());
  // The page's own read replaces the card's, unless a tap brought it along. Where they differ it may still be the
  // older one, only later in: one more read says, or a link that waits for nobody would stay as it was before.
  const [fromPage, setFromPage] = useState({ listed, version });
  if (listed !== fromPage.listed) {
    setFromPage({ listed, version });
    if (ahead) setAhead(false);
    if (!ahead || version !== fromPage.version) {
      setLinks(listed);
      setOnline(connected);
      setKnown(says);
    }
    if (says !== known) setUnsure((soon) => soon ?? LOST_MS);
  }
  const follows = useRef(pageFollows(says));
  useEffect(() => {
    follows.current = pageCame(follows.current, says);
  }, [listed, says]);

  /** The page knows the names. A link it hasn't seen yet has whoever pasted another one's. */
  const named = useMemo(() => {
    const names = new Map(
      listed.flatMap((link) => [
        [link.id, link.by],
        [whose(link), link.by],
      ]),
    );
    return links.map((link): ListedLink => ({
      ...link,
      by: names.get(link.id) ?? names.get(whose(link)) ?? "Someone",
    }));
  }, [links, listed]);
  /** The reads in their order: an old answer that lands late undoes nothing. */
  const reads = useRef({ asked: 0, shown: 0 });

  /** `tapped`: right after a tap that was taken. Its answer brings the page along, so the next read compares. */
  const reread = useCallback(
    async (tapped = false): Promise<readonly DriveLink[] | null> => {
      const turn = ++reads.current.asked;
      const read = await getInBackground<HandinRead>("/api/handin/versions", { task: taskId });
      if (!read.ok) return null;
      const now = read.data.versions.find((one) => one.version === version)?.driveLinks ?? [];
      if (turn < reads.current.shown) return now;
      reads.current.shown = turn;
      const stands = standing(read.data, now);
      setLinks(now);
      setOnline(read.data.drive === "connected");
      setKnown(stands);
      setAhead(tapped);
      setUnsure(tapped ? AFTER_TAP_MS : null);
      if (tapped) return now;
      const answer = cardSays(follows.current, stands);
      follows.current = answer.next;
      if (answer.read)
        void rereadPage(() => router.refresh()).then((went) => {
          if (went) return;
          // Files are on their way and nobody could say that the server is the same: with the next read.
          follows.current = { ...follows.current, asked: null };
          setUnsure(LOST_MS);
        });
      return now;
    },
    [taskId, version, router],
  );

  const pace = readAgainIn(links, { connected: online });
  useReadAgain(root, unsure === null ? pace : null, reread);
  // Also with the card scrolled away: what it is unsure of may be what Mark done says.
  const anywhere = useRef<HTMLElement>(null);
  useReadAgain(anywhere, unsure, reread);

  /** What a tap has done. Without an answer nobody knows, so the card is asked until it has one. */
  async function settle(taken: boolean): Promise<readonly DriveLink[] | null> {
    const now = await reread(taken);
    if (now === null) setUnsure(LOST_MS);
    return now;
  }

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

  /**
   * After a tap on it: reads every second until `answer` says something of the link, the card is gone or the time
   * is up.
   */
  async function follow<T>(
    id: string,
    ms: number,
    answer: (link: DriveLink | undefined) => T | null,
  ): Promise<T | null> {
    const until = performance.now() + ms;
    for (let first = true; ; first = false) {
      const now = await reread(first);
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
    const there = async () =>
      (await settle(false))?.find(
        (link) => link.mine && link.state !== "left_out" && link.url?.includes(pasted.id),
      );
    let result: Awaited<ReturnType<typeof pasteDriveLink>>;
    try {
      result = await pasteDriveLink({ taskId, text: pasted.text, onBehalfOf });
    } catch (error) {
      const link = await there();
      if (link) return { id: link.id };
      throw error;
    }
    if (result.ok) {
      await settle(true);
      return { id: result.data.linkId };
    }
    const link = await there();
    if (link) return { id: link.id };
    const { title, description } = describeError(result.error);
    return { problem: description ?? title, again: result.error.code === "INTERNAL" };
  }

  /** "Copy 118 files": its row begins with the answer, so the window needs to wait for nothing more. */
  async function start(id: string, success: string): Promise<boolean> {
    const started = await once(id, async () => {
      try {
        if (!toastResult(await startDriveLink({ linkId: id, onBehalfOf }), { success }))
          return false;
      } catch (error) {
        toastThrown(error);
        return false;
      }
      setLinks((now) =>
        now.map((one) => (one.id === id ? { ...one, started: true, canStart: false } : one)),
      );
      return true;
    });
    void settle(started === true);
    return started === true;
  }

  const retry = (id: string) =>
    once(id, async () => {
      let taken = false;
      try {
        taken = toastResult(await retryDriveLink({ linkId: id, onBehalfOf }));
      } catch (error) {
        toastThrown(error);
      }
      await settle(taken);
    });

  /** Out of Drive's trash and on with its copy: said once it is so. If Drive refuses, its row says that. */
  const putBack = (id: string, name: string) =>
    once(id, async () => {
      let taken = false;
      try {
        taken = toastResult(await putBackDriveLink({ linkId: id, onBehalfOf }));
      } catch (error) {
        toastThrown(error);
      }
      if (!taken) return void (await settle(false));
      const back = await follow(id, PUT_BACK_MS, (link) =>
        !link || link.cleanupFailed || link.gone ? "no" : link.state !== "left_out" ? "yes" : null,
      );
      if (back === "yes") toast.success(`${name} is back`);
    });

  /**
   * ✕. `done` false: it didn't happen, and whoever asked keeps asking. `started`: nobody had asked for its copy when
   * this card last looked, so the person wasn't asked anything, but somebody has since: it stays, to be asked first.
   */
  async function leaveOut(
    link: ListedLink,
    quietly = false,
  ): Promise<{ done: boolean; started: ListedLink | null }> {
    const name = linkName(link);
    const left = await once(link.id, async () => {
      let result: Awaited<ReturnType<typeof leaveOutDriveLink>>;
      try {
        result = await leaveOutDriveLink({
          linkId: link.id,
          onBehalfOf,
          unstarted: !link.started,
        });
      } catch (error) {
        void settle(false);
        throw error;
      }
      const since = !result.ok && result.error.code === "CONFLICT";
      if (!since) toastResult(result);
      const message =
        result.ok && !quietly ? toast.success(`${name} left out`, { duration: UNDO_MS }) : null;
      const now = await settle(result.ok);
      if (message !== null && link.started) void offerPutBack(message, link.id, name);
      if (since) {
        const fresh = now?.find((one) => one.id === link.id) ?? link;
        return { done: false, started: { ...fresh, by: link.by, started: true } };
      }
      return { done: result.ok || result.error.code !== "INTERNAL", started: null };
    });
    return left ?? { done: false, started: null };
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
    rows: named.filter((link) => link.state !== "left_out"),
    /** Left out once its copy was asked for: before that there was nothing to put back. */
    leftOut: named.filter((link) => link.state === "left_out" && link.started),
    connected: online,
    /** The next read is on its way: a link that isn't there may only not be known yet. */
    awaited: unsure !== null,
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
