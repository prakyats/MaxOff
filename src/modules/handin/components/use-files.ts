"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import type { Result } from "@/core/errors/result";
import { postInBackground } from "@/core/http/background";
import { answered } from "@/core/ui/action/answered";
import { signedOutShown } from "@/core/ui/connection/app-updated";
import { unasked } from "@/core/ui/navigation/reread";
import { toastResult } from "@/core/ui/toast";
import { anySending, rereadPage } from "@/core/upload/sending";

import { leaveOutFile, putBackFile, retryFileCleanup } from "../actions/handin";
import type { CleanupOutcome } from "../data/handin";
import { sameFileKey } from "../domain/files";
import { isSending, type ListedFile, sentSoFar, uploadRows } from "../domain/rows";
import { sizeOf, versionSummary } from "../domain/summary";

import {
  addFiles,
  addingFor,
  dropUnknown,
  leaveOutHere,
  readyEngine,
  sendAgain,
  setLeaving,
  settleLeaving,
  useAdding,
  type Whose,
} from "./adding";

/** How long after a file's end the page is read again, so a folder's many ends make one read. */
const SETTLE_MS = 1500;
/** The same while more files are on their way: at most this often. */
const SETTLE_SENDING_MS = 30_000;

/**
 * A version's files as the card and its panel show them, and what can be done with them: the server's
 * list and this device's own in one (`uploadRows`), kept live while MaxOff stays open.
 */
export function useFiles({
  taskId,
  version,
  viewerId,
  onBehalfOf,
  listed,
  open,
  mayAdd,
}: Whose & {
  /** The version in view, as the server has it; its left-out files too. */
  listed: readonly ListedFile[];
  /** The task takes work: the version isn't handed in yet. */
  open: boolean;
  mayAdd: boolean;
}) {
  const router = useRouter();
  const whose = useMemo<Whose>(
    () => ({ taskId, version, viewerId, onBehalfOf }),
    [taskId, version, viewerId, onBehalfOf],
  );
  const { files, leaving, hold } = useAdding(whose);
  const rows = useMemo(
    () => uploadRows({ listed, sending: files.values(), leaving, open }),
    [listed, files, leaving, open],
  );
  const sending = isSending(files.values());
  const { bytesDone, bytesTotal, ...soFar } = sentSoFar(files.values());
  /** Files whose Put back or Try again is on its way. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  // The engine's code comes in while nothing is happening, so the first pick starts at once.
  useEffect(() => {
    if (mayAdd) readyEngine();
  }, [mayAdd]);

  // A file's end reads the page again: its name in Drive and Mark done's line are the server's. Seldom
  // while others are on their way, and never without a connection or a session: a read that fails loads the
  // whole page, and one from somebody signed out puts the sign-in page in its place (v7.5).
  useEffect(() => {
    const adding = addingFor(whose);
    let timer: number | null = null;
    let readAt = performance.now();
    let already: string[] = [];
    const readSoon = () => {
      timer ??= window.setTimeout(() => {
        timer = null;
        const lately = performance.now() - readAt < SETTLE_SENDING_MS;
        const cannot = !navigator.onLine || signedOutShown();
        if (cannot || (anySending() && lately)) return readSoon();
        readAt = performance.now();
        already = [];
        void rereadPage(() => unasked(() => router.refresh(), "here"));
      }, SETTLE_MS);
    };
    const settle = (name?: string) => {
      if (name !== undefined) {
        // Someone else's got there first: this one's row goes, so it is said, in one line for them all.
        already = [...already, name];
        toast(alreadyIn(already), { id: `already-in-${whose.taskId}` });
      }
      readSoon();
    };
    adding.settled.add(settle);
    return () => {
      adding.settled.delete(settle);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [whose, router]);

  useEffect(() => {
    const out = listed.filter((file) => file.state === "left_out").map((file) => file.id);
    settleLeaving(addingFor(whose), out);
  }, [whose, listed]);

  function add(chosen: readonly File[]) {
    const known = listed.filter((file) => file.state === "done" && !leaving.has(file.id));
    const already = addFiles(addingFor(whose), chosen, {
      inDrive: new Set(known.map((file) => sameFileKey(file))),
      out: new Set(
        listed
          .filter((file) => ["left_out", "missing_in_drive", "failed"].includes(file.state))
          .map((file) => file.id),
      ),
    });
    if (already.length > 0) toast(alreadyIn(already));
  }

  /**
   * ✕, once its question is answered (or at once, while the server doesn't know the file yet). False: it
   * didn't happen, for a reason that may pass, so the question stays.
   */
  async function leaveOut(key: string): Promise<boolean> {
    const adding = addingFor(whose);
    const row = rows.find((one) => one.key === key);
    // The id may have come in since the row was drawn.
    const id = row?.id ?? adding.files.get(key)?.id ?? null;
    if (id === null) {
      dropUnknown(adding, key);
      return true;
    }
    // A call that never got there is said in the question itself, which stays too (it throws).
    const result = await leaveOutHere(adding, { key, id }, () =>
      leaveOutFile({ fileId: id, onBehalfOf }),
    );
    if (!result.ok && result.error.code === "INTERNAL") return toastResult(result);
    if (!result.ok) router.refresh();
    const name = row?.driveName ?? row?.name ?? "The file";
    sayOutcome(name, result, () => void putBack(id, name));
    return true;
  }

  const putBack = (id: string, name: string) =>
    finishing(id, name, () => putBackFile({ fileId: id, onBehalfOf }));
  /** Try again: a trash, a stop or a Put back that Drive refused. */
  const finishCleanup = (id: string, name: string) =>
    finishing(id, name, () => retryFileCleanup({ fileId: id, onBehalfOf }));

  async function finishing(id: string, name: string, run: () => Promise<Result<CleanupOutcome>>) {
    setBusy((now) => new Set(now).add(id));
    try {
      const result = await answered(run);
      if (result.ok && result.data.step === "untrash" && result.data.ok) {
        setLeaving(addingFor(whose), id, false);
      }
      sayOutcome(name, result);
    } finally {
      setBusy((now) => new Set([...now].filter((one) => one !== id)));
    }
  }

  function sayOutcome(name: string, result: Result<CleanupOutcome>, undo?: () => void) {
    if (!result.ok) {
      toastResult(result);
      return;
    }
    const said = outcomeWords(name, result.data);
    if (!said.ok) toast.error(said.text);
    else {
      toast.success(
        said.text,
        undo && result.data.step === "trash"
          ? { duration: 6000, action: { label: "Put back", onClick: undo } }
          : undefined,
      );
    }
    router.refresh();
  }

  return {
    rows,
    /** The files picked on this visit, by their rows' keys. */
    recent: useMemo(() => new Set(files.keys()), [files]),
    hold,
    sending,
    /** One was left out by a tap, and the page hasn't read it as left out yet. */
    leaving: leaving.size > 0,
    /** This visit's own: how many are in, of how many, and how much once some of it is ("3.1 of 5.4 GB"). */
    soFar: { ...soFar, amount: bytesDone > 0 ? sizeOf(bytesDone, bytesTotal) : null },
    /** "14 files · 5.4 GB". */
    totalOf: versionSummary,
    add,
    again: (keys: readonly string[]) => sendAgain(addingFor(whose), keys),
    leaveOut,
    putBack,
    finishCleanup,
    busy,
  };
}

export type Files = ReturnType<typeof useFiles>;

/** What a pick says beyond its rows: the files that were in already. */
function alreadyIn(names: readonly string[]): string {
  return names.length === 1
    ? `${names[0]} is already in.`
    : `${names.length} files were already in.`;
}

/** What Drive did (or refused) after Leave it out, Put back or Try again (owner 18 Dec 2026). */
export function outcomeWords(name: string, outcome: CleanupOutcome): { ok: boolean; text: string } {
  const said = (ok: boolean, text: string) => ({ ok, text });
  switch (outcome.step) {
    case "none":
      return said(true, `${name} left out`);
    case "trash":
      if (outcome.gone) return said(true, `${name} is left out. It was no longer in Drive.`);
      if (outcome.checkDrive)
        return said(
          false,
          `${name} is left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.`,
        );
      return outcome.ok
        ? said(true, "Moved to Drive's trash")
        : said(
            false,
            `${name} is left out, but Drive didn't move it to the trash. Try again on the file.`,
          );
    case "untrash":
      if (outcome.gone)
        return said(
          false,
          `${name} is no longer in Drive, so it stays left out. Add it again to hand it in; the task can be marked done without it.`,
        );
      if (outcome.checkDrive)
        return said(
          false,
          `${name} is still left out. Check Drive: MaxOff couldn't find this file there, so it put nothing back.`,
        );
      return outcome.ok
        ? said(true, `${name} is back`)
        : said(false, `Drive didn't put ${name} back. Tap Put back to try again.`);
    case "cancel":
      if (outcome.gone || outcome.ok) return said(true, `${name} left out`);
      if (outcome.checkDrive)
        return said(
          false,
          `${name} is left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.`,
        );
      return said(
        false,
        `${name} is left out, but Drive didn't stop its upload. Try again on the file.`,
      );
  }
}

/**
 * "Removed in Drive": asked once a reviewer has the files handed in on screen, never on the page's first
 * render (WORKFLOWS §5C); the page is read again only when Google answered for some file.
 */
export function useDriveCheck(taskId: string, on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    let live = true;
    void postInBackground<{ checked: number }>("/api/handin/check", { taskId }).then((result) => {
      if (live && result.ok && result.data.checked > 0) {
        unasked(() => router.refresh(), "here");
      }
    });
    return () => {
      live = false;
    };
  }, [taskId, on, router]);
}
