"use client";

import { useCallback, useSyncExternalStore } from "react";

import type { UploadEngine, UploadItem } from "@/core/upload";
import { hiddenInFolder, pathOfFile } from "@/core/upload/folders";

import { cleanFileName, cleanRelativePath, sameFileKey } from "../domain/files";
import type { SendingFile, SendState } from "../domain/rows";

import type { Hold, HoldReason } from "./hold";

/**
 * The files this device is sending to a task (v5.0; one list with the server's since v5.5), kept at
 * **module level**, outside React (advisor, 25 Nov): moving around MaxOff unmounts the card, not the
 * upload, so files keep going, and coming back to the task shows where they are. Only closing or
 * reloading MaxOff stops them, and the browser's own warning covers that.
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

export type Adding = {
  taskId: string;
  /** The freelancer the files are added for, when the viewer hands in for them. */
  onBehalfOf: string | null;
  files: Map<string, SendingFile>;
  items: Map<string, UploadItem>;
  /** The server's id of a file, to its key. */
  keyOf: Map<string, string>;
  /** Keys left out before the server knew them: left out there as soon as it does. */
  leftOut: Set<string>;
  leaving: Set<string>;
  hold: Hold<UploadItem> | null;
  engine: Promise<UploadEngine> | null;
  view: AddingView;
  soon: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
  /** Called once the server has a file's end: the mounted card reads the page again. */
  settled: Set<() => void>;
};

const NOTHING: AddingView = { files: new Map(), leaving: new Set(), hold: null };
/** One per task, and per freelancer added for. */
const tasks = new Map<string, Adding>();
const idOf = (taskId: string, onBehalfOf: string | null) => `${taskId}:${onBehalfOf ?? ""}`;

export function addingFor(taskId: string, onBehalfOf: string | null): Adding {
  const id = idOf(taskId, onBehalfOf);
  const existing = tasks.get(id);
  if (existing) return existing;
  const adding: Adding = {
    taskId,
    onBehalfOf,
    files: new Map(),
    items: new Map(),
    keyOf: new Map(),
    leftOut: new Set(),
    leaving: new Set(),
    hold: null,
    engine: null,
    view: NOTHING,
    soon: null,
    listeners: new Set(),
    settled: new Set(),
  };
  tasks.set(id, adding);
  return adding;
}

export function useAdding(taskId: string, onBehalfOf: string | null): AddingView {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const adding = addingFor(taskId, onBehalfOf);
      adding.listeners.add(onChange);
      return () => adding.listeners.delete(onChange);
    },
    [taskId, onBehalfOf],
  );
  return useSyncExternalStore(
    subscribe,
    () => tasks.get(idOf(taskId, onBehalfOf))?.view ?? NOTHING,
    () => NOTHING,
  );
}

/** Tells the card. */
export function publish(adding: Adding): void {
  if (adding.soon !== null) clearTimeout(adding.soon);
  adding.soon = null;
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

/** The server's id for a file, once it has answered. */
export function setId(adding: Adding, key: string, id: string): void {
  const file = adding.files.get(key);
  if (!file || file.id === id) return;
  adding.keyOf.set(id, key);
  adding.files.set(key, { ...file, id });
  publish(adding);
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

export type Picked = {
  /** Files already in Drive, or already on their way from here. */
  already: string[];
  /** Hidden and system files a folder brought along (.DS_Store, Thumbs.db): left out. */
  hidden: number;
};

/**
 * Adds chosen or dropped files, each with its row at once. `inDrive`: the keys of the files the version
 * already has; `out`: the ids of those left out of it, or removed in Drive, which may be added again.
 */
export function addFiles(
  adding: Adding,
  files: readonly File[],
  { inDrive, out }: { inDrive: ReadonlySet<string>; out: ReadonlySet<string> },
): Picked {
  const picked: Picked = { already: [], hidden: 0 };
  const items: UploadItem[] = [];
  for (const file of files) {
    const path = pathOfFile(file);
    if (hiddenInFolder(path)) {
      picked.hidden += 1;
      continue;
    }
    // As the server stores them, so this device's row and the server's are the same file.
    const name = cleanFileName(file.name) ?? file.name;
    const folders = cleanRelativePath(path.split("/").slice(0, -1).join("/"));
    const relativePath = folders.ok ? folders.path : "";
    const key = sameFileKey({ relativePath, name, size: file.size });
    const before = adding.files.get(key);
    const state = before?.send.state;
    if (state === "waiting" || state === "uploading" || state === "paused") continue;
    const gone = before?.id ? adding.leaving.has(before.id) || out.has(before.id) : false;
    if (inDrive.has(key) || (state === "done" && !gone)) {
      picked.already.push(name);
      continue;
    }
    // Picked again after it ended: nothing of its last try is carried over.
    adding.leftOut.delete(key);
    if (before?.id) adding.keyOf.delete(before.id);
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
  return picked;
}

/** Try again: what this device still has is sent from the start, or from where Google has it. */
export function sendAgain(adding: Adding, keys: readonly string[]): void {
  for (const key of keys) {
    const file = adding.files.get(key);
    const item = adding.items.get(key);
    if (!file || !item) continue;
    setSend(adding, key, { state: "waiting" });
    engineOf(adding).then(
      // A failed upload carries on where Google has it; any other asks MaxOff afresh.
      (engine) =>
        engine.snapshot().get(key)?.state === "failed" ? engine.retry(key) : engine.add([item]),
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
