"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getInBackground } from "@/core/http/background";
import { systemClock } from "@/core/time/clock";
import { useAction } from "@/core/ui/action/use-action";
import { describeError, toastResult, toastThrown } from "@/core/ui/toast";

import {
  copyUploadLink,
  getUploadLink,
  markFilesReceived,
  renewUploadLink,
  stopUploadLink,
} from "../actions/links";
import type { UploadCard, UploadCardLink, UploadCardUploader } from "../domain/card";
import {
  CARD_POLL_MS,
  cardIsMoving,
  everyoneSent,
  madeWithOldKey,
  sendersInView,
  stillUploadingWords,
} from "../domain/card-view";

/** How long a tapped Copy link says "Copied". */
const COPIED_MS = 2000;

/**
 * A task's upload link, live (v4.5, WORKFLOWS §5B): the Owner and the task's Admins see who is sending
 * what as it comes in. It is read again every few seconds while something moves, the card is on screen
 * and the page visible (`root`), and once when the page comes back into view; nothing runs while nothing
 * moves (the written exception to ARCHITECTURE §10a). The link's address is never kept: it is asked for
 * by each Copy, and shown only when the browser refused to copy it.
 */
export function useUploadLink({
  taskId,
  mine,
  initial,
  readAt,
  inView,
  senderIds,
  before,
  root,
}: {
  taskId: string;
  /** The viewer may see the link: the Owner and the task's Admins. */
  mine: boolean;
  /** Null when the page's own read failed, and for anyone who may not see it. */
  initial: UploadCard | null;
  /** When the page read it, so the first paint is the server's own. */
  readAt: number;
  /** The link last made belongs to the version in view, not to one handed in before it. */
  inView: boolean;
  /** Everyone the read names for that version: something of theirs is in, on any of its links. */
  senderIds: readonly string[];
  /** The versions before it: when each was handed in, and whoever sent files for it. */
  before: readonly { handedInAt: string | null; senders: readonly string[] }[];
  root: RefObject<HTMLElement | null>;
}) {
  const [card, setCard] = useState(initial);
  const [at, setAt] = useState(readAt);
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState(false);
  /** The whole address, after a copy the browser refused, and the link it is of. */
  const [shown, setShown] = useState<{ linkId: string; url: string } | null>(null);
  const undoCopied = useRef<number | null>(null);

  // The page's own fresh read (a new notification for this task brings one) replaces the card's; one
  // that failed leaves what is known.
  const [fromPage, setFromPage] = useState(initial);
  if (initial !== fromPage) {
    setFromPage(initial);
    if (initial !== null || !mine) {
      setCard(initial);
      setAt(readAt);
    }
  }

  const reread = useCallback(async (): Promise<UploadCard | null> => {
    const read = await getInBackground<UploadCard>("/api/uploads/card", { task: taskId });
    if (!read.ok) return null;
    setCard(read.data);
    setAt(systemClock().getTime());
    return read.data;
  }, [taskId]);

  const known = card !== null;
  useEffect(() => {
    if (!known) return;
    let last = 0;
    const onBack = () => {
      if (document.visibilityState !== "visible") return;
      const now = performance.now();
      if (now - last < CARD_POLL_MS) return;
      last = now;
      void reread();
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };
  }, [known, reread]);

  useWhileMoving(root, card !== null && cardIsMoving(card), reread);

  useEffect(
    () => () => {
      if (undoCopied.current !== null) window.clearTimeout(undoCopied.current);
    },
    [],
  );

  const live = workingLink(card);

  /** Whoever sent files for the version in view, and whoever is sending on the link that works. */
  const senders: UploadCardUploader[] = sendersInView(
    card?.uploaders ?? [],
    live !== null || inView,
    senderIds,
    before,
  );

  const [refused, setRefused] = useState<string | null>(null);
  const making = useAction(async () => {
    // One whose seal never landed works for nobody: it is replaced. A task has one at a time.
    const result = isOpen(card)
      ? await renewUploadLink({ taskId })
      : await getUploadLink({ taskId });
    const now = await reread();
    setShown(null);
    // Somebody else made it a moment ago: it is there to copy all the same.
    if (result.ok || workingLink(now)) return setRefused(null);
    const { title, description } = describeError(result.error);
    setRefused(description ?? title);
  });

  /**
   * Copies the link. `shown`: the browser refused, so the whole address is there to copy by hand
   * (`address`). A tap's own work: it says what went wrong.
   */
  async function copy(): Promise<"copied" | "shown" | "failed"> {
    if (!live || copying) return "failed";
    setCopying(true);
    try {
      const asked = copyUploadLink({ linkId: live.id });
      const done = await writeWhenReady(asked);
      const result = await asked;
      if (!toastResult(result)) {
        // Somebody else stopped it, most likely: the card shows what there is now.
        void reread();
        return "failed";
      }
      setShown(done || !result.ok ? null : { linkId: live.id, url: result.data.url });
      if (!done) return "shown";
    } catch (error) {
      toastThrown(error);
      return "failed";
    } finally {
      setCopying(false);
    }
    setCopied(true);
    if (undoCopied.current !== null) window.clearTimeout(undoCopied.current);
    undoCopied.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    toast.success("Link copied");
    return "copied";
  }

  /**
   * Stops the link; `tell`, by name, is also told that the files are in: whoever marks the task done.
   * False: it still works, so the question stays.
   */
  async function stop(tell: string | null): Promise<boolean> {
    if (!live) {
      // Somebody else did while the question was open.
      toast("This link is already stopped.");
      return true;
    }
    const result = tell
      ? await markFilesReceived({ linkId: live.id, markDone: false, lateReason: null })
      : await stopUploadLink({ linkId: live.id });
    const stopped = toastResult<unknown>(result, {
      success: tell ? `Link stopped. ${tell} has been told.` : "Link stopped",
    });
    const now = await reread();
    return stopped || (now !== null && workingLink(now) === null);
  }

  return {
    card,
    at: new Date(at),
    live,
    /** Nobody stopped it, and it works for nobody: it isn't sealed with the key of now. */
    oldKey: madeWithOldKey(card) && !making.pending,
    /** The version in view's link has stopped: who did and when is said, also when nobody used it. */
    stoppedHere: card?.state === "stopped" && inView,
    senders,
    /** Files on their way right now, in words, for the question before Stop link. */
    stillUploading: live === null ? null : stillUploadingWords(senders),
    allSent: live !== null && card !== null && everyoneSent(card),
    /** The address is on its way to the clipboard. */
    copying,
    copied,
    /** To copy by hand, while its link still works. */
    address: live !== null && shown?.linkId === live.id ? shown.url : null,
    reread,
    /** Making the link: `run` it from the tap that asks for one. */
    making,
    /** Why it wasn't made, in words. */
    refused,
    copy,
    stop,
  };
}

export type UploadLink = ReturnType<typeof useUploadLink>;

function isOpen(card: UploadCard | null): boolean {
  return card?.state === "active" || card?.state === "looks_finished";
}

/** The link that works: the server has put its seal on it (one whose seal never landed opens nothing). */
function workingLink(card: UploadCard | null): UploadCardLink | null {
  return isOpen(card) && card?.link?.sealed ? card.link : null;
}

/**
 * Writes the address to the clipboard while the tap still counts as the person's (Safari refuses a write
 * after an `await`): a `ClipboardItem` holding the answer's promise where the browser has one, else a
 * plain write once the answer is in. False when the browser refused.
 */
async function writeWhenReady(
  asked: Promise<{ ok: true; data: { url: string } } | { ok: false }>,
): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const text = asked.then((result) => {
        if (!result.ok) throw new Error("no link");
        return new Blob([result.data.url], { type: "text/plain" });
      });
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
      return true;
    }
    const result = await asked;
    if (!result.ok || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(result.data.url);
    return true;
  } catch {
    return false;
  }
}

/** Reads again while `moving`, with the card on screen and the page visible (WORKFLOWS §5B.3). */
function useWhileMoving(
  root: RefObject<HTMLElement | null>,
  moving: boolean,
  reread: () => Promise<unknown>,
) {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const element = root.current;
    if (!moving || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setOnScreen(entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [root, moving]);

  useEffect(() => {
    if (!moving || !onScreen) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const next = () => {
      timer = setTimeout(async () => {
        if (stopped) return;
        if (document.visibilityState === "visible") await reread();
        if (!stopped) next();
      }, CARD_POLL_MS);
    };
    next();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [moving, onScreen, reread]);
}
