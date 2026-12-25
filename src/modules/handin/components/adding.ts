"use client";

import { useCallback, useSyncExternalStore } from "react";

import type { Result } from "@/core/errors/result";
import type { UploadEngine, UploadItem } from "@/core/upload";
import { pathOfFile } from "@/core/upload/folders";
import { setSending } from "@/core/upload/sending";

import { cleanFileName, cleanRelativePath, sameFileKey } from "../domain/files";
import { isSending, NOT_WHOLE, type SendingFile, type SendState } from "../domain/rows";

import type { Hold, HoldReason } from "./hold";

/**
 * The files this device is sending to a task (v5.0; one list with the server's since v5.5), kept at
 * **module level**, outside React (advisor, 25 Nov): moving around MaxOff unmounts the card, not the
 * upload, so files keep going, and coming back to the task shows where they are: a file in Drive stays
 * listed here too, because the page may come back older than its end. Only closing or reloading MaxOff
 * stops them, and the browser asks before that, on whatever screen it is (`core/upload/sending`).
 *
 * This part is small and comes with the page, so a picked file has its row at once; the engine that
 * sends it (`adding-engine.ts`) loads after the page.
 */

/** What the card reads: a new object whenever something changed. */
export type AddingView = {
  files: ReadonlyMap<string, SendingFile>;
  /** Ids being left out right now: gone from the tap, not from the page's next read. */
  leaving: ReadonlySet<string>;
  /** Google takes no more for now: the files wait and carry on by themselves. */
  hold: HoldReason | null;
};

/**
 * Whose files, and for what: a version's stay with it, so the next one starts empty, and so does the next
 * person to sign in on this device.
 */
export type Whose = {
  taskId: string;
  version: number;
  viewerId: string;
  /** The freelancer the files are added for, when the viewer hands in for them. */
  onBehalfOf: string | null;
};

export type Adding = Whose & {
  files: Map<string, SendingFile>;
  items: Map<string, UploadItem>;
  /** Keys left out before the server knew them: left out there as soon as it does. */
  leftOut: Set<string>;
  leaving: Set<string>;
  /** The ids the page's own list has as left out. */
  listedOut: ReadonlySet<string>;
  hold: Hold<UploadItem> | null;
  engine: Promise<UploadEngine> | null;
  view: AddingView;
  soon: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
  /**
   * Called once the server has a file's end: the mounted card reads the page again. `already`: the file
   * was in Drive before this device sent it.
   */
  settled: Set<(already?: string) => void>;
};

const NOTHING: AddingView = { files: new Map(), leaving: new Set(), hold: null };
const all = new Map<string, Adding>();
const idOf = ({ taskId, version, viewerId, onBehalfOf }: Whose) =>
  [taskId, version, viewerId, onBehalfOf ?? ""].join(":");

export function addingFor(whose: Whose): Adding {
  const id = idOf(whose);
  const existing = all.get(id);
  if (existing) return existing;
  const adding: Adding = {
    ...whose,
    files: new Map(),
    items: new Map(),
    leftOut: new Set(),
    leaving: new Set(),
    listedOut: new Set(),
    hold: null,
    engine: null,
    view: NOTHING,
    soon: null,
    listeners: new Set(),
    settled: new Set(),
  };
  all.set(id, adding);
  return adding;
}

export function useAdding(whose: Whose): AddingView {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const adding = addingFor(whose);
      adding.listeners.add(onChange);
      return () => adding.listeners.delete(onChange);
    },
    [whose],
  );
  return useSyncExternalStore(
    subscribe,
    () => all.get(idOf(whose))?.view ?? NOTHING,
    () => NOTHING,
  );
}

/** Tells the card, and the app around it whether files are on their way. */
export function publish(adding: Adding): void {
  if (adding.soon !== null) clearTimeout(adding.soon);
  adding.soon = null;
  setSending(adding, isSending(adding.files.values()) ? () => stopAll(adding) : null);
  adding.view = {
    files: new Map(adding.files),
    leaving: new Set(adding.leaving),
    hold: adding.hold?.reason() ?? null,
  };
  for (const listener of adding.listeners) listener();
}

/** How often progress alone redraws the card: a folder of many files reports many times a second. */
const PROGRESS_MS = 200;

/** A file's new standing on this device. */
export function setSend(adding: Adding, key: string, send: SendState): void {
  const file = adding.files.get(key);
  if (!file) return;
  adding.files.set(key, { ...file, send });
  const onlyFurther = file.send.state === "uploading" && send.state === "uploading";
  if (!onlyFurther) publish(adding);
  else adding.soon ??= setTimeout(() => publish(adding), PROGRESS_MS);
}

/**
 * MaxOff's answer to a file Google has: in, not what was sent (it says why with its own list), or not taken
 * (its place in the version is gone). One left out or picked again meanwhile stays as it is.
 */
export function finished(
  adding: Adding,
  id: string,
  outcome: "done" | "failed" | "not_taken",
): void {
  const file = [...adding.files.values()].find((one) => one.id === id);
  if (file?.send.state !== "finishing") return;
  if (outcome === "done") {
    adding.items.delete(file.key);
    setSend(adding, file.key, { state: "done" });
  } else {
    const canRetry = outcome === "not_taken";
    setSend(adding, file.key, { state: "failed", reason: NOT_WHOLE, canRetry });
  }
}

/**
 * The server's id for a file, once it has answered. False: it was left out from elsewhere before that answer
 * was here, and the page's list has it so already; it stops here too.
 */
export function setId(adding: Adding, key: string, id: string): boolean {
  const file = adding.files.get(key);
  if (!file || file.id === id) return true;
  adding.files.set(key, { ...file, id });
  publish(adding);
  return !adding.listedOut.has(id);
}

function engineOf(adding: Adding): Promise<UploadEngine> {
  adding.engine ??= import("./adding-engine").then((module) => module.startEngine(adding));
  // An import that failed (no connection) is tried again by the next file.
  adding.engine.catch(() => {
    adding.engine = null;
  });
  return adding.engine;
}

/** The engine's code, fetched while nothing is happening, so a later pick starts at once. */
export function readyEngine(): void {
  void import("./adding-engine").catch(() => undefined);
}

function send(adding: Adding, items: readonly UploadItem[]): void {
  engineOf(adding).then(
    (engine) => engine.add(items.filter((item) => !adding.leftOut.has(item.key))),
    () => {
      for (const item of items) {
        setSend(adding, item.key, {
          state: "failed",
          reason: "MaxOff couldn't be reached",
          canRetry: true,
        });
      }
    },
  );
}

/**
 * Adds chosen or dropped files, each with its row at once: all of them, a folder's hidden ones too (the
 * team's own files are never left out without their word). `inDrive`: the keys of the files the version
 * already has; `out`: the ids of those that aren't in after all (left out, removed in Drive, or damaged on
 * the way), which may be added again. Answers with the names of those already in Drive.
 */
export function addFiles(
  adding: Adding,
  files: readonly File[],
  { inDrive, out }: { inDrive: ReadonlySet<string>; out: ReadonlySet<string> },
): string[] {
  const already: string[] = [];
  const items: UploadItem[] = [];
  for (const file of files) {
    // As the server stores them, so this device's row and the server's are the same file.
    const name = cleanFileName(file.name) ?? file.name;
    const folders = cleanRelativePath(pathOfFile(file).split("/").slice(0, -1).join("/"));
    const relativePath = folders.ok ? folders.path : "";
    const key = sameFileKey({ relativePath, name, size: file.size });
    const before = adding.files.get(key);
    const state = before?.send.state;
    if (before && isSending([before])) continue;
    const gone = before?.id ? adding.leaving.has(before.id) || out.has(before.id) : false;
    if (inDrive.has(key) || (state === "done" && !gone)) {
      already.push(name);
      continue;
    }
    // Picked again after it ended: nothing of its last try is carried over.
    adding.leftOut.delete(key);
    const item: UploadItem = { key, file, relativePath };
    adding.items.set(key, item);
    adding.files.set(key, {
      key,
      id: null,
      name,
      relativePath,
      size: file.size,
      send: { state: "waiting" },
    });
    items.push(item);
  }
  if (items.length > 0) {
    publish(adding);
    send(adding, items);
  }
  return already;
}

/**
 * Try again: what this device still has is sent from where Google has it. MaxOff is asked first either way,
 * so it knows the file is on its way again and Mark done waits for it.
 */
export function sendAgain(adding: Adding, keys: readonly string[]): void {
  for (const key of keys) {
    const file = adding.files.get(key);
    const item = adding.items.get(key);
    if (!file || !item) continue;
    setSend(adding, key, { state: "waiting" });
    engineOf(adding).then(
      (engine) => engine.add([item]),
      () =>
        setSend(adding, key, {
          state: "failed",
          reason: "MaxOff couldn't be reached",
          canRetry: true,
        }),
    );
  }
}

/** Stops one file for good on this device: sending, queued, or waiting for Google. */
export function stopSending(adding: Adding, key: string): void {
  if (!adding.files.has(key)) return;
  adding.hold?.remove(key);
  void adding.engine?.then((engine) => engine.cancel(key)).catch(() => undefined);
  setSend(adding, key, { state: "refused", refused: "left_out" });
}

/** Signing out: nothing of theirs goes on. Picked again, each file carries on from where Google has it. */
function stopAll(adding: Adding): void {
  // The engine first, or each place that comes free would start the next file.
  void adding.engine?.then((engine) => engine.dispose()).catch(() => undefined);
  adding.engine = null;
  for (const file of adding.files.values()) if (isSending([file])) stopSending(adding, file.key);
}

/**
 * Leaves out a file MaxOff knows: it stops here first (once Google's session is gone the engine would open
 * another), then MaxOff is asked. When that never got there, or MaxOff couldn't, it goes on from where it
 * was. When MaxOff refused (somebody else left it out, or handed the version in), its own list says how it
 * stands.
 */
export async function leaveOutHere<T>(
  adding: Adding,
  { key, id }: { key: string; id: string },
  ask: () => Promise<Result<T>>,
): Promise<Result<T>> {
  const before = adding.files.get(key)?.send ?? null;
  const goesOn = () => {
    setLeaving(adding, id, false);
    if (before) carryOn(adding, key, before);
  };
  setLeaving(adding, id, true);
  stopSending(adding, key);
  try {
    const result = await ask();
    if (!result.ok && result.error.code === "INTERNAL") goesOn();
    else if (!result.ok) setLeaving(adding, id, false);
    return result;
  } catch (error) {
    goesOn();
    throw error;
  }
}

/** It wasn't left out after all: it goes on from where it was. */
function carryOn(adding: Adding, key: string, before: SendState): void {
  const wasComing = ["waiting", "uploading", "paused", "finishing"].includes(before.state);
  if (wasComing && adding.items.has(key)) sendAgain(adding, [key]);
  else setSend(adding, key, before);
}

/** A file the server has not answered for yet: nothing was sent, so it just goes. */
export function dropUnknown(adding: Adding, key: string): void {
  adding.leftOut.add(key);
  stopSending(adding, key);
}

/** Being left out now (or not after all): the row goes with the tap, and comes back if refused. */
export function setLeaving(adding: Adding, id: string, on: boolean): void {
  if (on) adding.leaving.add(id);
  else adding.leaving.delete(id);
  publish(adding);
}

/**
 * The page's own list has them as left out now. This device forgets that it did it, so one put back from
 * another device shows here again; and one it was still sending was left out from elsewhere, so it stops:
 * picked again, it is a new file.
 */
export function settleLeaving(adding: Adding, leftOut: Iterable<string>): void {
  const out = new Set(leftOut);
  adding.listedOut = out;
  let any = false;
  for (const id of out) any = adding.leaving.delete(id) || any;
  for (const file of adding.files.values()) {
    if (file.id !== null && out.has(file.id) && isSending([file])) stopSending(adding, file.key);
  }
  if (any) publish(adding);
}
