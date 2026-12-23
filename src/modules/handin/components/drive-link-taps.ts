import type { RefObject } from "react";
import { toast } from "sonner";

import { describeError, toastResult, toastThrown } from "@/core/ui/toast";

import {
  leaveOutDriveLink,
  pasteDriveLink,
  putBackDriveLink,
  retryDriveLink,
  startDriveLink,
} from "../actions/drive-links";
import type { DriveLink } from "../domain/drive-links";
import { type ListedLink, linkName } from "../domain/drive-rows";

/** An answer was lost: the links are read until one comes. */
const LOST_MS = 2000;
/** How long the message after ✕ stays, with its Put back. */
const UNDO_MS = 6000;
/** How long Put back is followed for its message; after that the link's own row says how it goes. */
const PUT_BACK_MS = 20_000;

/** The card the links are on, as `use-drive-links.ts` holds it. */
export type DriveLinksCard = {
  taskId: string;
  onBehalfOf: string | null;
  /** Empty once the card is gone. */
  root: RefObject<HTMLElement | null>;
  /** Reads the links now; null: no answer. `tapped`: right after a tap that was taken. */
  reread: (tapped?: boolean) => Promise<readonly DriveLink[] | null>;
  setLinks: (change: (now: readonly DriveLink[]) => readonly DriveLink[]) => void;
  /** The card isn't sure of what it shows, and asks again in so many ms. */
  setUnsure: (ms: number) => void;
};

/**
 * What a tap on a pasted Google Drive link does (v5.5, WORKFLOWS §5D). Its own file because it loads after the
 * page: the card shows its links without it, and the task page's first load has a limit.
 */
export function driveLinkTaps({
  taskId,
  onBehalfOf,
  root,
  reread,
  setLinks,
  setUnsure,
}: DriveLinksCard) {
  /** What a tap has done. Without an answer nobody knows, so the card is asked until it has one. */
  async function settle(taken: boolean): Promise<readonly DriveLink[] | null> {
    const now = await reread(taken);
    if (now === null) setUnsure(LOST_MS);
    return now;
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
    try {
      if (!toastResult(await startDriveLink({ linkId: id, onBehalfOf }), { success })) return false;
    } catch (error) {
      toastThrown(error);
      return false;
    }
    setLinks((now) =>
      now.map((one) => (one.id === id ? { ...one, started: true, canStart: false } : one)),
    );
    return true;
  }

  async function retry(id: string): Promise<void> {
    let taken = false;
    try {
      taken = toastResult(await retryDriveLink({ linkId: id, onBehalfOf }));
    } catch (error) {
      toastThrown(error);
    }
    await settle(taken);
  }

  /** Out of Drive's trash and on with its copy: said once it is so. If Drive refuses, its row says that. */
  async function putBack(id: string, name: string): Promise<void> {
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
  }

  /**
   * ✕. `done` false: it didn't happen, and whoever asked keeps asking. `started`: nobody had asked for its copy when
   * this card last looked, so the person wasn't asked anything, but somebody has since: it stays, to be asked first.
   * `quietly`: no message. `onPutBack`: the message's own Put back.
   */
  async function leaveOut(
    link: ListedLink,
    { quietly, onPutBack }: { quietly: boolean; onPutBack: (id: string, name: string) => void },
  ): Promise<{ done: boolean; started: ListedLink | null }> {
    const name = linkName(link);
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
    if (message !== null && link.started)
      void offerPutBack(message, link.id, name, () => onPutBack(link.id, name));
    if (since) {
      const fresh = now?.find((one) => one.id === link.id) ?? link;
      return { done: false, started: { ...fresh, by: link.by, started: true } };
    }
    return { done: result.ok || result.error.code !== "INTERNAL", started: null };
  }

  /** The message gains Put back once Drive has the copy in its trash, a moment after ✕: before, it is refused. */
  async function offerPutBack(
    message: string | number,
    id: string,
    name: string,
    onClick: () => void,
  ) {
    const can = await follow(id, UNDO_MS - 1000, (link) =>
      // Gone from Drive, moved elsewhere, or refused: its row says so, with what helps.
      link?.canPutBack
        ? "yes"
        : link && (link.cleanup === null || link.cleanupFailed)
          ? "no"
          : null,
    );
    if (can !== "yes") return;
    const action = { label: "Put back", onClick };
    toast.success(`${name} left out`, { id: message, duration: UNDO_MS, action });
  }

  return { settle, paste, start, retry, putBack, leaveOut };
}

export type DriveLinkTaps = ReturnType<typeof driveLinkTaps>;
