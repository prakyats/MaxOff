"use client";

import { UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type DragEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { postInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import {
  createFileHasher,
  createUploadEngine,
  type ItemState,
  type OpenedSession,
  type SessionRefusal,
  type UploadEngine,
  type UploadItem,
  xhrSendChunk,
} from "@/core/upload";

import type { StartAnswer } from "../data/handin";
import { cleanRelativePath, sameFileKey, typeLabel } from "../domain/files";
import { formatSize, progressLines, statusOf } from "../domain/summary";

import { leaveOutFile } from "../actions/handin";

import { HandinLeaveOut } from "./handin-card";
import { createHold, type Hold, type HoldReason } from "./hold";
import { registerStopper } from "./stop-upload";
import { markFinished, markHeld, unmarkFinished } from "./live-status";

/**
 * v5.0: adding files to the open version (the approved sample §1, §3, §4). The phone's picker, or
 * on a laptop files and whole folders (dropped or chosen, folders kept). Each file goes straight
 * to Google through the shared engine (`core/upload`, v4.5's); MaxOff's server only opens each
 * session and records what Google says. Files already in this version (same folder, name and
 * size) are skipped as "Already added". While anything is on its way: the overall progress, the
 * keep-open band, and the browser's own warning on leaving the page.
 */

type Row = { key: string; name: string; relativePath: string; size: number; state: ItemState };

const REFUSED_WORDS: Record<string, string> = {
  limit: "Waiting for a free slot. Try again in a moment.",
  no_space: "The studio's Drive is nearly full. The Owner has been told.",
  stopped: "Files can't be added to this task now.",
  already_sent: "Already added",
  empty: "This file is empty.",
  bad_name: "This file's name can't be used.",
  too_big: "This file is too big.",
  type_not_allowed: "This kind of file isn't accepted.",
};

/** The band above the files while Google takes no more of them (WORKFLOWS §5C). */
const HOLD_WORDS: Record<HoldReason, { title: string; text: string }> = {
  daily_limit: {
    title: "Paused by Google's daily upload limit.",
    text: "Keep MaxOff open: the files carry on by themselves when Google allows it. Or add them again later.",
  },
  busy: {
    title: "Google is busy.",
    text: "Keep MaxOff open: the files carry on by themselves in a moment.",
  },
};

function folderOf(file: File): string {
  // A laptop's folder pick or drop gives "Top/Day 1/clip.mp4": the folders are kept.
  const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
  const parts = path.split("/").slice(0, -1).join("/");
  const cleaned = cleanRelativePath(parts);
  return cleaned.ok ? cleaned.path : "";
}

/** A row still on its way (or stopped short of Drive) can be left out from the row itself. */
const LEAVABLE: ReadonlySet<ItemState["state"]> = new Set([
  "waiting",
  "uploading",
  "paused",
  "failed",
]);

function rowStatus(state: ItemState): {
  label: string;
  tone: "info" | "success" | "danger" | "neutral";
} {
  switch (state.state) {
    case "waiting":
      return statusOf("waiting");
    case "uploading":
      // Before the first byte leaves: the file is read and Google's session is made (on a
      // version's first file, its folders too), a wait of seconds (walk 18 Dec, N3).
      if (state.sent === 0 && !state.inFlight) return { label: "Starting…", tone: "info" };
      return {
        label: `Uploading ${Math.floor((state.sent / Math.max(state.total, 1)) * 100)}%`,
        tone: "info",
      };
    case "paused":
      return statusOf("paused");
    case "done":
      return statusOf("done");
    case "failed":
      return statusOf("failed");
    case "refused":
      if (state.refused === "left_out") return { label: "Left out", tone: "neutral" };
      return state.refused === "already_sent"
        ? statusOf("already_added")
        : { label: "Not added", tone: "neutral" };
  }
}

/**
 * One upload engine per task (and per freelancer acted for), kept at **module level**, outside
 * React (advisor, 25 Nov): moving around MaxOff unmounts the card but not the engine, so the
 * files keep going; coming back to the task re-attaches to it and shows the live progress. Only
 * a full unload stops them, and the leave-page warning covers that. No pill elsewhere (v7.5 idea).
 */
type Store = {
  engine: UploadEngine;
  /** The server's id of each file this engine sends, to its key (Leave out stops it by id). */
  keyOf: Map<string, string>;
  /** And back: each key's server id, once its session opened (the row's own Leave out). */
  fileOf: Map<string, string>;
  /** Keys left out here: a session that opens after that is left out on the server at once. */
  leftOut: Set<string>;
  /** Left-out files chosen again, until the page lists the new one: counted here meanwhile. */
  again: Set<string>;
  rows: ReadonlyMap<string, Row>;
  meta: Map<string, { name: string; relativePath: string; size: number }>;
  listeners: Set<() => void>;
  /** Called when a file settles: the mounted card re-reads the page (one at a time). */
  settled: Set<() => void>;
  /** Files Google takes no more of for now: they wait here and start again by themselves. */
  hold: Hold<UploadItem>;
};

const stores = new Map<string, Store>();
const EMPTY: ReadonlyMap<string, Row> = new Map();

function storeFor(taskId: string, onBehalfOf: string | null): Store {
  const id = `${taskId}:${onBehalfOf ?? ""}`;
  const existing = stores.get(id);
  if (existing) return existing;
  const store: Store = {
    rows: new Map(),
    meta: new Map(),
    keyOf: new Map(),
    fileOf: new Map(),
    leftOut: new Set(),
    again: new Set(),
    listeners: new Set(),
    settled: new Set(),
    hold: createHold<UploadItem>({
      release: (items) => {
        for (const item of items) markHeld(taskId, item.key, false);
        store.engine.add(items);
      },
      known: (key) => store.fileOf.has(key),
      // The band above the files is drawn from the rows' own store.
      onChange: () => {
        store.rows = new Map(store.rows);
        for (const listener of store.listeners) listener();
      },
    }),
    engine: createUploadEngine({
      // v4.5's engine pieces: each file's MD5 read off the page's thread, and a chunk's progress
      // told as it leaves the device (a stalled chunk is given up and sent again).
      hashFile: createFileHasher(),
      sendChunk: xhrSendChunk,
      openSession: async (
        item: UploadItem,
        context?: { sessionGone: boolean },
      ): Promise<OpenedSession | SessionRefusal> => {
        // Google took no more a moment ago: this one waits with the others, without asking.
        const why = store.hold.reason();
        if (why) return waits(item, why);
        // Asked for before (it waited, or its session was lost): the server says if it was left out.
        const known = store.fileOf.get(item.key);
        const result = await postInBackground<StartAnswer>("/api/handin/start", {
          taskId,
          name: item.file.name,
          relativePath: item.relativePath,
          size: item.file.size,
          mimeType: item.file.type || null,
          onBehalfOf,
          ...(context?.sessionGone ? { sessionGone: true } : {}),
          ...(known ? { fileId: known } : {}),
        });
        if (!result.ok) return { refused: "stopped" };
        const answer = result.data;
        if (answer.kind === "open" || answer.kind === "wait") {
          store.keyOf.set(answer.fileId, item.key);
          store.fileOf.set(item.key, answer.fileId);
          if (store.leftOut.has(item.key)) {
            // Left out while its session was opening (the owner's re-walk, 19 Dec 2026): the server
            // leaves it out too, so it never holds Mark done; nothing is sent. One the page knew
            // before is left out by the tap itself.
            if (answer.fileId !== known) void leaveOutFile({ fileId: answer.fileId, onBehalfOf });
            return { refused: "left_out" };
          }
          if (answer.kind === "wait") return waits(item, answer.reason);
          store.hold.accepted();
          return { sessionUrl: answer.sessionUrl, fileId: answer.fileId, resumed: answer.resumed };
        }
        if (answer.kind === "already_added") return { refused: "already_sent" };
        // Left out on another device while it waited: the card still lists it as on its way.
        if (answer.refused === "left_out") settle();
        return { refused: answer.refused };
      },
      report: async (event) => {
        if (event.kind === "progress") {
          await postInBackground("/api/handin/progress", {
            fileId: event.fileId,
            bytes: event.sent,
          });
        } else if (event.kind === "done") {
          await postInBackground("/api/handin/finish", {
            fileId: event.fileId,
            driveFileId: event.driveFileId,
            localMd5: event.localMd5,
          });
          settle();
        } else {
          await postInBackground("/api/handin/fail", { fileId: event.fileId, reason: "gave_up" });
          settle();
        }
      },
      onChange: (key, state) => {
        const facts = store.meta.get(key);
        if (!facts) return;
        // For the engine a held file is refused; for the person it waits, and starts by itself.
        const waiting = state.state === "refused" && store.hold.has(key);
        set(store, key, { key, ...facts, state: waiting ? { state: "waiting" } : state });
        if (state.state === "done") markFinished(taskId, key);
      },
    }),
  };
  // The page re-reads once the server has the file's end (finish or fail), not when the browser
  // does: the finish checks the file with Google first, and a re-read before it showed the row
  // still "Uploading" (owner's walk, 18 Dec 2026).
  function settle() {
    for (const listener of store.settled) listener();
  }
  function waits(item: UploadItem, why: HoldReason): SessionRefusal {
    store.hold.add(item.key, item, why);
    markHeld(taskId, item.key, true);
    return { refused: "limit" };
  }
  stores.set(id, store);
  registerStopper((fileId) => {
    const key = store.keyOf.get(fileId);
    if (!key) return false;
    stop(taskId, store, key);
    return true;
  });
  return store;
}

/** Stops one file for good: sending, queued, or waiting for Google. */
function stop(taskId: string, store: Store, key: string) {
  store.leftOut.add(key);
  store.engine.cancel(key);
  if (!store.hold.remove(key)) return;
  markHeld(taskId, key, false);
  const row = store.rows.get(key);
  if (row) set(store, key, { ...row, state: { state: "refused", refused: "left_out" } });
}

/** A file chosen again after it ended: nothing of its last try is carried over. */
function startsAgain(taskId: string, store: Store, key: string) {
  store.leftOut.delete(key);
  const last = store.fileOf.get(key);
  if (last) store.keyOf.delete(last);
  store.fileOf.delete(key);
  unmarkFinished(taskId, key);
}

function set(store: Store, key: string, row: Row) {
  store.rows = new Map(store.rows).set(key, row);
  for (const listener of store.listeners) listener();
}

export function HandinAdder({
  taskId,
  onBehalfOf,
  alreadyInDrive,
  listed = [],
  leftOut = [],
}: {
  taskId: string;
  onBehalfOf: string | null;
  /** `sameFileKey` of every file already in Drive for the open version. */
  alreadyInDrive: readonly string[];
  /** `sameFileKey` of every file the card lists in the open version (uploading or in Drive). */
  listed?: readonly string[];
  /** `sameFileKey` of every file left out of the open version: no longer counted here. */
  leftOut?: readonly string[];
}) {
  const router = useRouter();
  const storeKey = `${taskId}:${onBehalfOf ?? ""}`;
  // The store is made on the first add (an event); a store already running is re-attached.
  const rows = useSyncExternalStore(
    (onChange) => {
      const store = stores.get(storeKey);
      if (!store) return () => undefined;
      store.listeners.add(onChange);
      return () => store.listeners.delete(onChange);
    },
    () => stores.get(storeKey)?.rows ?? EMPTY,
    () => EMPTY,
  );
  const [attached, setAttached] = useState(0);
  const [dragging, setDragging] = useState(false);
  // v5.0 layout (the approved sample): with nothing added yet the add area is one row of buttons,
  // so the brief stays on the first screen; the large drop area opens once a file is added or
  // dragged over the page, and a drop anywhere on the page is taken.
  const [expanded, setExpanded] = useState(false);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const inDrive = useMemo(() => new Set(alreadyInDrive), [alreadyInDrive]);
  const onCard = useMemo(() => new Set(listed), [listed]);
  const outOfHandin = useMemo(() => new Set(leftOut), [leftOut]);
  const known = useRef(inDrive);
  useEffect(() => {
    known.current = inDrive;
  }, [inDrive]);

  // While mounted, a settled file re-reads the page (debounced), so it moves into the list above.
  useEffect(() => {
    const store = stores.get(storeKey);
    if (!store) return;
    let timer: number | null = null;
    const settle = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => router.refresh(), 1500);
    };
    store.settled.add(settle);
    return () => {
      store.settled.delete(settle);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [storeKey, router, attached]);

  // Once the page lists a file chosen again, its new row says how it stands.
  useEffect(() => {
    const again = stores.get(storeKey)?.again;
    for (const key of onCard) again?.delete(key);
  }, [storeKey, onCard]);

  const all = [...rows.values()];
  const compact = !expanded && !dragging && all.length === 0 && listed.length === 0;
  // A file left out is no longer part of the hand-in: the counter matches Mark done's line.
  const again = stores.get(storeKey)?.again;
  const list = all.filter((row) => !outOfHandin.has(row.key) || again?.has(row.key));
  const busy = list.some((row) => row.state.state === "uploading" || row.state.state === "waiting");
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function add(files: readonly File[]) {
    const fresh = !stores.has(storeKey);
    const store = storeFor(taskId, onBehalfOf);
    if (fresh) setAttached((n) => n + 1);
    const items: UploadItem[] = [];
    for (const file of files) {
      const relativePath = folderOf(file);
      const key = sameFileKey({ relativePath, name: file.name, size: file.size });
      const facts = { name: file.name, relativePath, size: file.size };
      store.meta.set(key, facts);
      if (known.current.has(key)) {
        set(store, key, { key, ...facts, state: { state: "refused", refused: "already_sent" } });
        continue;
      }
      const current = store.rows.get(key)?.state.state;
      const out = outOfHandin.has(key);
      if (current === "waiting" || current === "uploading" || current === "paused") {
        if (!out || store.again.has(key)) continue;
        // Left out on another device while it was on its way here, and now chosen again: that one is
        // let go, and this is a new file.
        stop(taskId, store, key);
      }
      if (current === "done" && !out) continue;
      startsAgain(taskId, store, key);
      // Left out before and chosen again: a new file of the version.
      if (out) store.again.add(key);
      items.push({ key, file, relativePath });
    }
    if (items.length > 0) store.engine.add(items);
  }

  /** A row not yet known to the server: stopped here; its session, if it opens, is left out. */
  function leaveOutHere(key: string) {
    const store = stores.get(storeKey);
    if (store) stop(taskId, store, key);
  }

  function fileOf(key: string): string | undefined {
    return stores.get(storeKey)?.fileOf.get(key);
  }

  function retry(key: string) {
    stores.get(storeKey)?.engine.retry(key);
  }

  // Files dragged anywhere over the page open the drop area; dropped anywhere, they are added.
  const addRef = useRef(add);
  useEffect(() => {
    addRef.current = add;
  });
  useEffect(() => {
    const carriesFiles = (event: globalThis.DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const over = (event: globalThis.DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setExpanded(true);
    };
    const drop = (event: globalThis.DragEvent) => {
      if (!carriesFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      setDragging(false);
      addRef.current(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    add(Array.from(event.dataTransfer.files));
  }

  // A file the card already lists (uploading or in Drive) shows there once, not here too; a
  // failed or paused one stays here, with its Retry. One left out while the card still lists it
  // "Uploading" stays there alone until the page re-reads it as left out (the Owner's re-check,
  // 19 Dec 2026: for a moment it showed twice, "Uploading" and "Left out").
  const visible = list.filter((row) => {
    const state = row.state;
    if (state.state === "done") return !inDrive.has(row.key) && !onCard.has(row.key);
    if (state.state === "uploading" || state.state === "waiting") return !onCard.has(row.key);
    if (state.state === "refused" && state.refused === "left_out") return !onCard.has(row.key);
    return true;
  });
  const progress = {
    done: list.filter((row) => row.state.state === "done").length,
    total: list.filter((row) => row.state.state !== "refused").length,
    bytesDone: list.reduce(
      (sum, row) =>
        sum +
        (row.state.state === "done"
          ? row.size
          : row.state.state === "uploading" || row.state.state === "paused"
            ? row.state.sent
            : 0),
      0,
    ),
    bytesTotal: list
      .filter((row) => row.state.state !== "refused")
      .reduce((sum, row) => sum + row.size, 0),
  };
  const paused = list.some((row) => row.state.state === "paused");
  const lines = progressLines(progress, 0, paused);
  const hold = stores.get(storeKey)?.hold.reason() ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-3" data-slot="handin-adder">
      {busy || progress.total > 0 ? (
        <div className="flex min-w-0 flex-col gap-2" data-slot="handin-progress">
          <span className="text-lg font-semibold tabular-nums">{lines.headline}</span>
          <div className="bg-neutral-soft flex h-2 overflow-hidden rounded-full" aria-hidden>
            <i
              className="bg-success block h-full"
              style={{
                width: `${progress.bytesTotal ? (progress.bytesDone / progress.bytesTotal) * 100 : 0}%`,
              }}
            />
          </div>
          <span className="text-muted-foreground text-xs tabular-nums">{lines.detail}</span>
        </div>
      ) : null}
      {busy ? (
        <p
          className="bg-attention-soft rounded-md px-3 py-2 text-xs"
          role="status"
          data-slot="handin-keep-open"
          data-hold={hold ?? undefined}
        >
          {hold ? (
            <>
              <span className="text-attention font-semibold">{HOLD_WORDS[hold].title}</span>{" "}
              {HOLD_WORDS[hold].text}
            </>
          ) : (
            <>
              <span className="text-attention font-semibold">Keep MaxOff open</span> until every
              file says In Drive. Closing it stops the upload.
            </>
          )}
        </p>
      ) : null}
      {visible.length > 0 ? (
        <ul className="flex min-w-0 flex-col" aria-label="Files you're adding">
          {visible.map((row) => {
            const status = rowStatus(row.state);
            const reason =
              row.state.state === "refused"
                ? row.state.refused === "already_sent"
                  ? null
                  : (REFUSED_WORDS[row.state.refused] ?? null)
                : row.state.state === "failed"
                  ? row.state.reason
                  : null;
            return (
              <li
                key={row.key}
                className="border-border flex min-h-[60px] min-w-0 items-center gap-3 border-t py-2 first:border-t-0"
                data-slot="handin-local-file"
                data-state={row.state.state}
                data-known={fileOf(row.key) ? "" : undefined}
              >
                <span
                  aria-hidden
                  className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold"
                >
                  {typeLabel(row.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-medium [overflow-wrap:anywhere]">{row.name}</span>
                  <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                    {[row.relativePath, formatSize(row.size), reason].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {row.state.state === "failed" && row.state.canRetry ? (
                  <Button variant="destructive" size="sm" onClick={() => retry(row.key)}>
                    Retry
                  </Button>
                ) : (
                  <StatusBadge status={row.state.state} tone={status.tone} label={status.label} />
                )}
                {/* Leave out on the row itself while it is on its way (owner's re-walk, 19 Dec). */}
                {LEAVABLE.has(row.state.state) ? (
                  <HandinLeaveOut
                    fileId={fileOf(row.key) ?? null}
                    name={row.name}
                    onBehalfOf={onBehalfOf}
                    uploading
                    onBeforeKnown={() => leaveOutHere(row.key)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-slot="handin-drop"
        data-compact={compact ? "true" : "false"}
        className={cn(
          compact
            ? "flex min-w-0 flex-wrap items-center gap-2"
            : "md:border-control-border flex min-w-0 flex-col items-start gap-2 md:items-center md:rounded-lg md:border md:border-dashed md:p-5 md:text-center",
          dragging && "md:bg-muted",
        )}
      >
        <span
          className={cn(
            "hidden md:flex md:flex-col md:items-center md:gap-1",
            compact && "md:hidden",
          )}
        >
          <UploadIcon aria-hidden className="text-muted-foreground size-5" />
          <span className="text-sm">Drop files or folders here</span>
        </span>
        <div className={cn("flex flex-wrap gap-2", !compact && "md:justify-center")}>
          <Button
            className="h-auto min-h-11 whitespace-normal md:h-8 md:min-h-0"
            onClick={() => filesInput.current?.click()}
            data-slot="handin-add"
          >
            <span className="md:hidden">
              {progress.total > 0 ? "Add more" : "Add photos and videos"}
            </span>
            <span className="hidden md:inline">Choose files</span>
          </Button>
          <Button
            className="hidden h-11 md:inline-flex md:h-8"
            onClick={() => folderInput.current?.click()}
            data-slot="handin-add-folder"
          >
            Choose a folder
          </Button>
        </div>
        <span className="text-muted-foreground hidden text-xs md:inline">
          {compact
            ? "or drop them anywhere on this page"
            : "Any file, any size. Folders are kept as they are."}
        </span>
        <input
          ref={filesInput}
          type="file"
          multiple
          hidden
          data-slot="handin-file-input"
          onChange={(event) => {
            add(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          {...{ webkitdirectory: "" }}
          onChange={(event) => {
            add(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
