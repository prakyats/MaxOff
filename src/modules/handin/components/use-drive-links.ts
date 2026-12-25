"use client";

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { getInBackground } from "@/core/http/background";
import { thrownMessage } from "@/core/ui/action/network-error";
import { reportLazyFailure } from "@/core/ui/lazy/lazy-failed";
import { useOwnReread } from "@/core/ui/navigation/own-reread";
import { useReadEvery } from "@/core/ui/use-read-every";

import type { HandinRead } from "../data/handin";
import type { DriveLink } from "../domain/drive-links";
import { type ListedLink, readAgainIn } from "../domain/drive-rows";
import { cardSays, pageCame, pageFollows, standing } from "../domain/page-follows";

import type { DriveLinkTaps } from "./drive-link-taps";

/** Soon after a tap: what it did is known by then, mostly. */
const AFTER_TAP_MS = 1000;
/** An answer was lost: asked until one comes. */
const LOST_MS = 2000;
/** Each time without one it waits twice as long, up to this. */
const LOST_MOST_MS = 30_000;
/** A read that hangs is lost. Longer than MaxOff itself waits for the database (10 s). */
const READ_MS = 15_000;

/** Who pasted it, and for whom: a freelancer's coordinator pastes for each of them. */
const whose = (link: DriveLink) => `${link.pastedBy} for ${link.onBehalfOf ?? ""}`;

/**
 * A version's pasted Google Drive links, live (v5.5, WORKFLOWS §5D): read again every 2 seconds while one is
 * looked at and every 10 while it is copied, with the card on screen (ARCHITECTURE §10a's exception for a
 * task's Uploads); nothing runs once nothing moves. The page itself is read again only when what its own parts
 * hang on has changed (`page-follows.ts`). What a tap does is in `drive-link-taps.ts`, which loads after the page.
 */
export function useDriveLinks({
  taskId,
  version,
  onBehalfOf,
  listed,
  says,
  connected,
  mayPaste,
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
  /** The viewer may paste one now. */
  mayPaste: boolean;
  root: RefObject<HTMLElement | null>;
}) {
  // Owed until it is made: files on their way or no signal only put it off.
  const rereadPage = useOwnReread({ overForms: true });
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
    // Without a link there is nothing to be unsure of, however the task changes.
    if (says !== known && listed.length + links.length > 0) setUnsure((soon) => soon ?? LOST_MS);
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
      const read = await getInBackground<HandinRead>(
        "/api/handin/versions",
        { task: taskId },
        { giveUpMs: READ_MS },
      );
      if (!read.ok) {
        setUnsure((ms) => (ms === null ? null : Math.min(ms * 2, LOST_MOST_MS)));
        return null;
      }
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
      if (answer.read) rereadPage();
      return now;
    },
    [taskId, version, rereadPage],
  );

  const pace = readAgainIn(links, { connected: online });
  useReadEvery(root, unsure === null ? pace : null, reread);
  // Also with the card scrolled away: what it is unsure of may be what Mark done says.
  const anywhere = useRef<HTMLElement>(null);
  useReadEvery(anywhere, unsure, reread);

  // What a tap does comes in while nothing is happening, so the first one acts at once.
  const tappable = mayPaste || listed.length > 0;
  useEffect(() => {
    if (tappable) void import("./drive-link-taps").catch(() => undefined);
  }, [tappable]);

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

  /** What the taps do. A tap whose code can't be fetched says so, like one whose answer was lost. */
  const taps = () =>
    import("./drive-link-taps").then(
      (module) => module.driveLinkTaps({ taskId, onBehalfOf, root, reread, setLinks, setUnsure }),
      (error: unknown) => {
        reportLazyFailure(error);
        throw error;
      },
    );
  /** A tap on a link that waits for its answer nowhere else: what went wrong is said in a message. */
  const tap = (id: string, act: (to: DriveLinkTaps) => Promise<unknown>) =>
    once(id, async () => act(await taps())).catch((error: unknown) => {
      toast.error(thrownMessage(error));
    });
  const putBack = (id: string, name: string) => tap(id, (to) => to.putBack(id, name));

  return {
    rows: named.filter((link) => link.state !== "left_out"),
    /** Left out once its copy was asked for: before that there was nothing to put back. */
    leftOut: named.filter((link) => link.state === "left_out" && link.started),
    connected: online,
    /** The next read is on its way: a link that isn't there may only not be known yet. */
    awaited: unsure !== null,
    busy,
    paste: async (pasted: { text: string; id: string }) => (await taps()).paste(pasted),
    /** "Copy 118 files": true once its copy was asked for. */
    start: async (id: string, success: string) => {
      const to = await taps();
      const started = await once(id, () => to.start(id, success));
      void to.settle(started === true);
      return started === true;
    },
    retry: (id: string) => tap(id, (to) => to.retry(id)),
    /** ✕: see `drive-link-taps.ts` for what it answers. */
    leaveOut: async (link: ListedLink, quietly = false) =>
      (await once(link.id, async () =>
        (await taps()).leaveOut(link, { quietly, onPutBack: putBack }),
      )) ?? {
        done: false,
        started: null,
      },
    putBack,
    reread,
  };
}

export type DriveLinks = ReturnType<typeof useDriveLinks>;
