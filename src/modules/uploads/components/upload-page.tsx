"use client";

import { CheckIcon, MinusIcon, UploadIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { sizeWords } from "@/core/lib/size-words";
import { cn } from "@/core/lib/utils";
import type { ItemState, UploadEngine } from "@/core/upload";
import { AfterPage } from "@/core/ui/lazy/after-page";
import { Button } from "@/core/ui/primitives/button";

import type {
  DoneAnswer,
  ProgressAnswer,
  RegisterAnswer,
  ResolveAnswer,
  DeclareAnswer,
  SaidDoneAnswer,
  StartAnswer,
} from "../domain/api";
import { NAME_MAX } from "../domain/names";
import { showMoreWords } from "../domain/show-more";
import { FileName } from "./file-name";
import {
  callUpload,
  deviceKey,
  dropFromBatch,
  forgetBatch,
  readBatch,
  readToken,
  rememberBatch,
} from "./upload-client";
import {
  BANNER_WORDS,
  bannerOf,
  byFolder,
  engineOpening,
  ETA_START,
  type EtaState,
  etaStep,
  folderOf,
  hiddenInFolder,
  batchKey,
  interruptedWhileHidden,
  overallLine,
  receivedSizes,
  receivedTitle,
  overallOf,
  overallTitle,
  type PageFile,
  rowOf,
  rowOrder,
  tagOf,
  welcomeWords,
} from "./upload-page-model";

/**
 * How the page sends (owner, 10 Dec 2026: "speed can't be compromised", the line is the only
 * bottleneck): three large files at once; small ones from six open up to ten while that keeps the
 * line busier (the server allows twelve per uploader); chunks from 8 MiB up to 64 MiB on a fast,
 * clean line (`chunkCap`). Files are sent as they are, never re-encoded.
 */
const AT_ONCE = 3;
/** A file Google has, still being checked after this long, says so (review 1, M4). */
const CHECKING_LONG_MS = 3 * 60_000;
const OPEN_START = 6;
const OPEN_CAP = 10;
const CHUNK_START = 8 * 1024 * 1024;

/**
 * The largest chunk for this device: 64 MiB on a computer (a 2 GB file then uses 97 % of a
 * 100 Mbit/s line; 128 MiB gained 1 % for twice the memory), 32 MiB on a phone. A chunk grows only
 * while it takes under 8 s, so only a file with the line to itself on a fast line gets there.
 */
function chunkCap(): number {
  const MiB = 1024 * 1024;
  return window.matchMedia?.("(pointer: coarse)").matches ? 32 * MiB : 64 * MiB;
}
/** Rows shown before "+ N more" (the sample's lists). */
const FIRST_ROWS = 4;
/** The most rows "Show all" draws (walk fix F1). */
const ALL_ROWS = 200;
/** Ready files drawn at first, and each "Show more" adds (review 3, BS7). */
const READY_ROWS = 100;
/** Row changes are applied together, at most this often (walk fix F1). */
const ROW_UPDATE_MS = 250;

type Phase =
  | { kind: "loading" }
  | { kind: "bad" }
  | { kind: "busy"; seconds: number }
  /** The studio couldn't be reached when the page opened (review 1, S5): asked again by itself. */
  | { kind: "unreachable" }
  /** The address has no link in it (review 1, S6): nothing is asked of the server. */
  | { kind: "no_link" }
  | { kind: "name" }
  | { kind: "main" }
  | { kind: "thanks" };

/**
 * The uploader's page (v4.5, WORKFLOWS §5B.2; the approved sample §2–§4, screens A–R): no MaxOff
 * menus, the studio's name and the task's title only. A phone sends files; a laptop also sends
 * whole folders and takes a drop anywhere on the page. Bytes go from this browser to Google
 * through `core/upload`; MaxOff's API only opens sessions and records what happened.
 */
export function UploadPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [info, setInfo] = useState<ResolveAnswer | null>(null);
  /** The latest `info`, for callbacks made once. */
  const infoRef = useRef<ResolveAnswer | null>(null);
  useEffect(() => {
    infoRef.current = info;
  }, [info]);
  const [name, setName] = useState<string | null>(null);
  /** "Not ‹name›?" was tapped: the name being left, until a new one registers (review 1, S2). */
  const [switchingFrom, setSwitchingFrom] = useState<string | null>(null);
  const [files, setFiles] = useState<PageFile[]>([]);
  /** The latest `files`, for timers. */
  const filesRef = useRef<PageFile[]>([]);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  const [stopped, setStopped] = useState(false);
  /**
   * The link is gone (stopped or replaced): every waiting file is refused here, with no more calls
   * (review 1, M1: each one counted against the network as a bad link, until the network, and the
   * studio's new link with it, was blocked for 15 minutes).
   */
  const gone = useRef(false);
  const [carryingOn, setCarryingOn] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [readyRows, setReadyRows] = useState(FIRST_ROWS);
  const [privacy, setPrivacy] = useState(false);
  /** Hidden and system files left out of chosen folders (owner, 10 Dec 2026), and their sheet. */
  const [hidden, setHidden] = useState<File[]>([]);
  /** Empty files left out when chosen (review 1, M2): Google takes no empty file. */
  const [emptySkipped, setEmptySkipped] = useState(0);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const hiddenCount = useRef(0);
  useEffect(() => {
    hiddenCount.current = hidden.length;
  }, [hidden]);
  /** The batch this device chose before, from its own storage (walk fix R1). */
  const [batch, setBatch] = useState<string[] | null>(null);

  const token = useRef<string | null>(null);
  const key = useRef<string | null>(null);
  const engine = useRef<UploadEngine | null>(null);
  const blobs = useRef(new Map<string, File>());
  /** Engine key → page key, and page key → the engine key of its current attempt. */
  const engineToPage = useRef(new Map<string, string>());
  const attempts = useRef(new Map<string, number>());
  const fileIds = useRef(new Map<string, string>());
  /** The other way round: a server file id to its page key (a done report finds its row at once). */
  const pageOfFileId = useRef(new Map<string, string>());

  /**
   * Changes to rows, applied together at most four times a second in one pass over the list (walk
   * fix F1): applying each engine event on its own rebuilt and re-rendered the whole list several
   * times per file, which slowed a 757-file folder more and more as it went.
   */
  const pending = useRef(new Map<string, Array<(file: PageFile) => PageFile>>());
  const flushing = useRef<number | null>(null);
  const flush = useCallback(() => {
    flushing.current = null;
    const changes = pending.current;
    if (changes.size === 0) return;
    pending.current = new Map();
    setFiles((list) =>
      list.map((file) => {
        const mine = changes.get(file.key);
        return mine ? mine.reduce((next, change) => change(next), file) : file;
      }),
    );
  }, []);
  const patch = useCallback(
    (pageKey: string, change: (file: PageFile) => PageFile) => {
      const mine = pending.current.get(pageKey);
      if (mine) mine.push(change);
      else pending.current.set(pageKey, [change]);
      flushing.current ??= window.setTimeout(flush, ROW_UPDATE_MS);
    },
    [flush],
  );
  useEffect(
    () => () => {
      if (flushing.current !== null) window.clearTimeout(flushing.current);
    },
    [],
  );

  // ---- the link: resolve on arrival -------------------------------------------------------
  const resolve = useCallback(async (fresh = false) => {
    // Something after "#" that is not a link is a link that doesn't work (plan A6); only an
    // address with nothing there asks for the link (review 1, S6).
    const typed = window.location.hash.length > 1;
    const found = readToken() ?? token.current;
    if (!found) return setPhase({ kind: typed ? "bad" : "no_link" });
    token.current = found;
    key.current = await deviceKey(found, fresh);
    if (fresh) await forgetBatch(found);
    setBatch((await readBatch(found))?.files ?? null);
    const answer = await callUpload<ResolveAnswer>("resolve", found, { deviceKey: key.current });
    if (!answer.ok) {
      if (answer.error.code === "RATE_LIMITED") return setPhase({ kind: "busy", seconds: 60 });
      if (answer.error.code === "NOT_FOUND") return setPhase({ kind: "bad" });
      return setPhase({ kind: "unreachable" });
    }
    setInfo(answer.data);
    if (answer.data.uploader) {
      setName(answer.data.uploader.name);
      setPhase({ kind: "main" });
    } else {
      setName(null);
      setPhase({ kind: "name" });
    }
  }, []);

  useEffect(() => {
    void resolve();
  }, [resolve]);

  // S5 (review 1): the studio couldn't be reached on open: asked again every 10 s, and at once
  // when the connection comes back.
  const unreachable = phase.kind === "unreachable";
  useEffect(() => {
    if (!unreachable) return;
    const again = () => void resolve();
    const timer = window.setInterval(again, 10_000);
    window.addEventListener("online", again);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", again);
    };
  }, [unreachable, resolve]);

  // ---- the engine ---------------------------------------------------------------------------
  const addToEngine = useCallback((pageKeys: readonly string[]) => {
    const run = engine.current;
    if (!run) return;
    const items = [];
    for (const pageKey of pageKeys) {
      const blob = blobs.current.get(pageKey);
      if (!blob) continue;
      const attempt = (attempts.current.get(pageKey) ?? 0) + 1;
      attempts.current.set(pageKey, attempt);
      const engineKey = `${pageKey}#${attempt}`;
      engineToPage.current.set(engineKey, pageKey);
      items.push({ key: engineKey, file: blob, relativePath: relativeOf(blob) });
    }
    run.add(items);
  }, []);

  /**
   * Each waiting file's timer to be asked again, by file: cleared when the name changes (review 1,
   * N9), fired at once when the link turns out stopped.
   */
  const retryTimers = useRef(new Map<string, number>());
  const waitThenRetry = useCallback(
    (pageKey: string, reason: NonNullable<PageFile["waiting"]>, seconds: number) => {
      patch(pageKey, (file) => ({ ...file, waiting: reason }));
      window.clearTimeout(retryTimers.current.get(pageKey));
      const timer = window.setTimeout(() => {
        retryTimers.current.delete(pageKey);
        addToEngine([pageKey]);
      }, seconds * 1000);
      retryTimers.current.set(pageKey, timer);
    },
    [addToEngine, patch],
  );
  /** Failed starts per file, for the backoff (review 1, S1). */
  const startFails = useRef(new Map<string, number>());

  const startEngine = useCallback(async () => {
    if (engine.current) return engine.current;
    // The engine loads after the page (the first-load budget): fetched once files are chosen.
    const { createFileHasher, createUploadEngine, xhrSendChunk } = await loadEngine();
    if (engine.current) return engine.current;
    const pageOf = (engineKey: string) => engineToPage.current.get(engineKey) ?? engineKey;
    const pageOfFile = (fileId: string) => pageOfFileId.current.get(fileId) ?? null;
    engine.current = createUploadEngine({
      // Each file's MD5 is read on its own, off this page's thread (review 3, B5).
      hashFile: createFileHasher(),
      sendChunk: xhrSendChunk,
      concurrency: AT_ONCE,
      maxOpen: OPEN_START,
      openCap: OPEN_CAP,
      chunkBytes: CHUNK_START,
      maxChunkBytes: chunkCap(),
      onChange: (engineKey, state: ItemState) => {
        const pageKey = pageOf(engineKey);
        // An older attempt's news is not this file's any more.
        if (`${pageKey}#${attempts.current.get(pageKey) ?? 0}` !== engineKey) return;
        patch(pageKey, (file) => ({ ...file, engine: state }));
      },
      openSession: async (item, context) => {
        const pageKey = pageOf(item.key);
        const tok = token.current;
        const dev = key.current;
        if (!tok || !dev) throw new Error("no link");
        // A file that was waiting to try again says so no more: the link has stopped.
        const stoppedHere = () => {
          patch(pageKey, (file) => ({ ...file, waiting: null }));
          return { refused: "stopped" as const };
        };
        if (gone.current) return stoppedHere();
        const answer = await callUpload<StartAnswer>("start", tok, {
          deviceKey: dev,
          name: item.file.name,
          relativePath: item.relativePath,
          sizeBytes: item.file.size,
          mimeType: item.file.type || null,
          sessionGone: context?.sessionGone ?? false,
        });
        if (!answer.ok) {
          if (answer.error.code === "NOT_FOUND") {
            if (!gone.current) {
              gone.current = true;
              setStopped(true);
              // Every file still waiting to try again is settled now, not when its timer ends.
              const waiting = [...retryTimers.current.keys()].filter((key) => key !== pageKey);
              for (const timer of retryTimers.current.values()) window.clearTimeout(timer);
              retryTimers.current.clear();
              if (waiting.length > 0) window.setTimeout(() => addToEngine(waiting), 0);
            }
            return stoppedHere();
          }
          if (answer.error.code === "RATE_LIMITED") {
            waitThenRetry(pageKey, "too_many", 60);
            return { refused: "limit" };
          }
          // Couldn't reach the studio, or it failed: asked again by itself, 5 s, 10 s, 20 s…
          // up to a minute apart (review 1, S1), never a dead "Failed" for a passing outage.
          if (answer.error.code === "INTERNAL") {
            const fails = (startFails.current.get(pageKey) ?? 0) + 1;
            startFails.current.set(pageKey, fails);
            waitThenRetry(pageKey, "retrying", Math.min(60, 5 * 2 ** (fails - 1)));
            return { refused: "limit" };
          }
          throw new Error(answer.error.code);
        }
        startFails.current.delete(pageKey);
        const opened = engineOpening(answer.data);
        if ("session" in opened) {
          fileIds.current.set(pageKey, opened.session.fileId);
          pageOfFileId.current.set(opened.session.fileId, pageKey);
          patch(pageKey, (file) => ({ ...file, waiting: null, verdict: null }));
          return opened.session;
        }
        if (opened.wait) waitThenRetry(pageKey, opened.wait.reason, opened.wait.seconds);
        return { refused: opened.refused };
      },
      report: async (event) => {
        const tok = token.current;
        const dev = key.current;
        if (!tok || !dev) return;
        if (event.kind === "progress") {
          await callUpload<ProgressAnswer>("progress", tok, {
            deviceKey: dev,
            fileId: event.fileId,
            sent: event.sent,
          });
          return;
        }
        if (event.kind === "failed") {
          await callUpload("failed", tok, {
            deviceKey: dev,
            fileId: event.fileId,
            reason: event.reason.startsWith("unreadable") ? "unreadable" : "gave_up",
          });
          return;
        }
        const answer = await callUpload<DoneAnswer>("done", tok, {
          deviceKey: dev,
          fileId: event.fileId,
          driveFileId: event.driveFileId,
          localMd5: event.localMd5,
        });
        // The link is gone (review 3, B2): nothing more to ask; the studio's watch records a
        // file Google finished.
        if (!answer.ok && answer.error.code === "NOT_FOUND") {
          gone.current = true;
          setStopped(true);
          return;
        }
        // No answer the page can read, or the file is being checked: asked again (with backoff).
        if (!answer.ok) throw new Error(answer.error.code);
        if (answer.data.state === "checking") throw new Error("checking");
        const pageKey = pageOfFile(event.fileId);
        if (!pageKey) return;
        const verdict: DoneAnswer =
          answer.data.state === "incomplete"
            ? { state: "failed", reason: "size_mismatch" }
            : answer.data;
        patch(pageKey, (file) => ({ ...file, verdict }));
      },
    });
    return engine.current;
  }, [addToEngine, patch, waitThenRetry]);

  useEffect(() => () => engine.current?.dispose(), []);
  // Another link pasted into this tab changes only the part after "#", which loads nothing by
  // itself: the page starts again on the new link (the old one's files stay on their own page).
  useEffect(() => {
    const another = () => {
      if (window.location.hash.length > 1) window.location.reload();
    };
    window.addEventListener("hashchange", another);
    return () => window.removeEventListener("hashchange", another);
  }, []);
  // Fetched as soon as there is something to send, so Upload never waits for it.
  const anyChosen = files.length > 0;
  useEffect(() => {
    if (anyChosen) void loadEngine().catch(() => undefined);
  }, [anyChosen]);

  // ---- choosing and sending ------------------------------------------------------------------
  const choose = useCallback((chosen: readonly File[], all = false) => {
    const fresh: PageFile[] = [];
    // Hidden and system files inside a chosen folder wait in their own list (owner, 10 Dec 2026),
    // unless the person asked for them ("Send these too").
    const left = all ? [] : chosen.filter((blob) => hiddenInFolder(fullPathOf(blob)));
    const empty = chosen.filter((blob) => blob.size === 0 && !left.includes(blob));
    // A new batch (everything before it has finished) starts its own notes (owner's walk W5: "716
    // hidden system files skipped" stayed on a later batch); added to while a batch is going.
    const newBatch = !all && filesRef.current.every((file) => rowOf(file).finished);
    if (newBatch) {
      setHidden(left);
      setEmptySkipped(empty.length);
    } else {
      if (left.length > 0) setHidden((list) => [...list, ...left]);
      if (empty.length > 0) setEmptySkipped((n) => n + empty.length);
    }
    // The same file chosen again while it is still on its way (a double drop, "Add more" over the
    // same folder): left out, so one file never has two uploads (review 3, B3).
    const onTheirWay = new Set(
      filesRef.current
        .filter((file) => !rowOf(file).finished)
        .map((file) => batchKey(file.relativePath, file.name, file.size)),
    );
    for (const blob of chosen) {
      if (left.includes(blob) || blob.size === 0) continue;
      const blobKey = batchKey(relativeOf(blob), blob.name, blob.size);
      if (onTheirWay.has(blobKey)) continue;
      onTheirWay.add(blobKey);
      const pageKey = crypto.randomUUID();
      blobs.current.set(pageKey, blob);
      fresh.push({
        key: pageKey,
        name: blob.name,
        relativePath: relativeOf(blob),
        size: blob.size,
        queued: true,
        engine: null,
        verdict: null,
        waiting: null,
        notSent: false,
      });
    }
    if (fresh.length > 0) {
      // A file chosen again replaces its row that could not be sent (review 1, S11).
      const again = new Set(fresh.map((file) => batchKey(file.relativePath, file.name, file.size)));
      setFiles((list) => [
        ...list.filter(
          (file) =>
            !(rowOf(file).dead && again.has(batchKey(file.relativePath, file.name, file.size))),
        ),
        ...fresh,
      ]);
    }
    // R1 (walk): the whole batch, kept on this device for the screen after a close or a reload.
    const tok = token.current;
    if (tok && fresh.length > 0) {
      void rememberBatch(
        tok,
        fresh.map((file) => batchKey(file.relativePath, file.name, file.size)),
      );
    }
  }, []);

  /** "Send these too": the hidden files join the batch. */
  const sendHidden = useCallback(() => {
    const list = hidden;
    setHidden([]);
    setHiddenOpen(false);
    choose(list, true);
  }, [choose, hidden]);

  /**
   * Tells the server how many of this device's files it has not heard of yet (walk fix F2: the
   * Admin's card shows the whole batch, "40 of 757"), which also clears "I'm done" (F3). Awaited
   * before the files start, so a file is never counted twice; a failure only costs the count.
   */
  const declare = useCallback(async (list: readonly PageFile[]) => {
    const tok = token.current;
    const dev = key.current;
    if (!tok || !dev) return;
    // The server counts its own rows of this uploader already; a file chosen again after a reload
    // that matches one of them (by folder, name and size) is not counted twice (walk journey).
    const known = new Set(
      (infoRef.current?.uploader?.files ?? []).map((own) =>
        batchKey(own.relativePath, own.name, own.sizeBytes),
      ),
    );
    const pending = list.filter(
      (file) =>
        !fileIds.current.has(file.key) &&
        !rowOf(file).finished &&
        !known.has(batchKey(file.relativePath, file.name, file.size)),
    ).length;
    await callUpload<DeclareAnswer>("declare", tok, {
      deviceKey: dev,
      pending,
      hiddenSkipped: hiddenCount.current,
    }).catch(() => undefined);
  }, []);

  const upload = useCallback(async () => {
    // Its code could not be fetched (offline right now): the files stay ready to send.
    if (!(await startEngine().catch(() => null))) return;
    const queued = files.filter((file) => file.queued).map((file) => file.key);
    setFiles((list) => list.map((file) => (file.queued ? { ...file, queued: false } : file)));
    await declare(files);
    addToEngine(queued);
  }, [addToEngine, declare, files, startEngine]);

  /** Files whose Retry was tapped and not yet taken up: a second tap does nothing (review 3, B3). */
  const retrying = useRef(new Set<string>());
  const retry = useCallback(
    (file: PageFile, declareFirst = true) => {
      if (retrying.current.has(file.key)) return;
      retrying.current.add(file.key);
      window.setTimeout(() => retrying.current.delete(file.key), 2000);
      if (declareFirst) void declare(files);
      const pageKey = file.key;
      const current = `${pageKey}#${attempts.current.get(pageKey) ?? 0}`;
      if (file.verdict === null && file.engine?.state === "failed" && file.engine.canRetry) {
        engine.current?.retry(current);
        return;
      }
      patch(pageKey, (one) => ({ ...one, verdict: null, engine: null }));
      addToEngine([pageKey]);
    },
    [addToEngine, declare, files, patch],
  );

  // ---- the page's surroundings: offline, screen lock, leaving --------------------------------
  const overall = useMemo(() => overallOf(files), [files]);
  const moving = overall.moving && !stopped;

  const offline = useSyncExternalStore(subscribeOnline, isOffline, () => false);
  /** The bytes Google has confirmed: for the speed sampler and the "Carrying on" check. */
  const sentNow = useRef(0);
  useEffect(() => {
    sentNow.current = overall.confirmed;
  }, [overall.confirmed]);
  // M4 (review 1): a file Google has but MaxOff has checked for over 3 minutes says so.
  const checkingFrom = useRef(new Map<string, number>());
  const anyChecking = files.some((file) => file.engine?.state === "done" && !file.verdict);
  useEffect(() => {
    if (!anyChecking) return;
    const timer = window.setInterval(() => {
      const at = performance.now();
      const since = checkingFrom.current;
      for (const file of filesRef.current) {
        const checking = file.engine?.state === "done" && !file.verdict;
        if (!checking) {
          since.delete(file.key);
          continue;
        }
        const from = since.get(file.key) ?? at;
        since.set(file.key, from);
        if (!file.checkingLong && at - from > CHECKING_LONG_MS) {
          patch(file.key, (one) => ({ ...one, checkingLong: true }));
        }
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [anyChecking, patch]);

  // R1 (walk): the batch kept on this device is forgotten once all of it has arrived.
  const allIn =
    overall.total > 0 &&
    overall.allFinished &&
    overall.failed === 0 &&
    files.every((file) => !file.queued);
  useEffect(() => {
    if (allIn && token.current) void forgetBatch(token.current);
  }, [allIn]);

  useEffect(() => {
    if (!moving) return;
    // K: the browser's own "Leave site?" while files are going.
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    // The screen kept awake where the phone allows it; asked again when the page comes back.
    let lock: { release(): Promise<void> } | null = null;
    const wake = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
        };
        lock = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        lock = null;
      }
    };
    // F: "Carrying on" only after a real interruption while hidden (interruptedWhileHidden): a
    // desktop browser keeps uploading in a background tab, so a tab switch alone says nothing.
    let away: { at: number; sent: number; froze: boolean; wentOffline: boolean } | null = null;
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        away = { at: performance.now(), sent: sentNow.current, froze: false, wentOffline: false };
        return;
      }
      void wake();
      if (!away) return;
      const interrupted = interruptedWhileHidden({
        hiddenMs: performance.now() - away.at,
        sentAtHide: away.sent,
        sentAtShow: sentNow.current,
        froze: away.froze,
        wentOffline: away.wentOffline,
      });
      away = null;
      if (interrupted) {
        setCarryingOn(true);
        window.setTimeout(() => setCarryingOn(false), 6000);
      }
    };
    const froze = () => {
      if (away) away.froze = true;
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted && away) away.froze = true;
    };
    const dropped = () => {
      if (away) away.wentOffline = true;
    };
    void wake();
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("freeze", froze);
    window.addEventListener("pageshow", restored);
    window.addEventListener("offline", dropped);
    return () => {
      window.removeEventListener("beforeunload", ask);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("freeze", froze);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("offline", dropped);
      void lock?.release().catch(() => undefined);
    };
  }, [moving]);

  // "About 6 min left" (etaStep): sampled every 2 s, smoothed over about a minute, held steady.
  const [eta, setEta] = useState<EtaState>(ETA_START);
  const overallNow = useRef(overall);
  useEffect(() => {
    overallNow.current = overall;
  }, [overall]);
  useEffect(() => {
    if (!moving) return;
    // A new run starts its estimate afresh (on its first tick, not in the effect itself).
    let fresh = true;
    const timer = window.setInterval(() => {
      const now = overallNow.current;
      const from = fresh;
      fresh = false;
      setEta((state) =>
        etaStep(from ? ETA_START : state, {
          at: performance.now(),
          sent: now.confirmed,
          done: now.done,
          overall: now,
        }),
      );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [moving]);

  // ---- "I'm done" ------------------------------------------------------------------------------
  const [saying, setSaying] = useState(false);
  const [sayError, setSayError] = useState<string | null>(null);
  async function saidDone() {
    const tok = token.current;
    const dev = key.current;
    if (!tok || !dev) return;
    setSaying(true);
    setSayError(null);
    const answer = await callUpload<SaidDoneAnswer>("said-done", tok, { deviceKey: dev });
    setSaying(false);
    // S4 (review 1): a stopped link has the files already: thanks all the same. Anything else
    // says so on the page, so the tap is never silent.
    if (answer.ok || answer.error.code === "NOT_FOUND") setPhase({ kind: "thanks" });
    else setSayError("Couldn't tell the studio just now. Try again.");
  }

  function sendMore() {
    setFiles((list) => list.filter((file) => !rowOf(file).finished || file.queued));
    setPhase({ kind: "main" });
    // S7 (review 1): what this device has sent is read again, so "Welcome back" is never stale.
    void resolve();
  }

  // ---- screens -----------------------------------------------------------------------------
  if (phase.kind === "loading") return <Shell name={null} />;
  if (phase.kind === "bad") {
    return (
      <Shell name={null}>
        <Centre mark="stop" title="This upload link doesn't work any more" slot="upload-bad">
          The job may be finished, or the studio stopped the link. Ask the person who sent it to you
          for a new one.
        </Centre>
      </Shell>
    );
  }
  if (phase.kind === "busy") {
    return (
      <Shell name={null}>
        <Centre mark="stop" title="Slow down a moment" slot="upload-busy">
          Too many tries from this network in a short time. Reload this page in about a minute.
        </Centre>
      </Shell>
    );
  }
  if (phase.kind === "unreachable") {
    return (
      <Shell name={null}>
        <Centre mark="stop" title="Can't reach the studio" slot="upload-unreachable">
          Check your connection. This page tries again by itself.
        </Centre>
      </Shell>
    );
  }
  if (phase.kind === "no_link") {
    return (
      <Shell name={null}>
        <Centre mark="stop" title="This page needs your link" slot="upload-no-link">
          Open the link from the message you were sent. It ends with a long code after the # sign.
        </Centre>
      </Shell>
    );
  }
  if (!info) return <Shell name={null} />;

  if (phase.kind === "name") {
    return (
      <Shell name={null}>
        <NameStep
          company={info.studioName}
          title={info.taskTitle}
          driveDown={info.canStart === "drive_unavailable"}
          onPrivacy={() => setPrivacy(true)}
          backTo={switchingFrom}
          onBack={() => {
            setSwitchingFrom(null);
            setPhase({ kind: "main" });
          }}
          onRegister={async (typed) => {
            const tok = token.current;
            if (!tok) return "The link is gone. Open it again.";
            // A new name is a new uploader on this device: its own key from now on (S2).
            if (switchingFrom !== null) {
              key.current = await deviceKey(tok, true);
              await forgetBatch(tok);
              setBatch(null);
            }
            const dev = key.current;
            if (!dev) return "The link is gone. Open it again.";
            const answer = await callUpload<RegisterAnswer>("register", tok, {
              deviceKey: dev,
              name: typed,
            });
            if (!answer.ok) {
              if (answer.error.code === "NOT_FOUND") {
                setPhase({ kind: "bad" });
                return null;
              }
              return answer.error.message;
            }
            if ("refused" in answer.data) {
              return "This link has had too many new names today. Ask the person who sent it to you.";
            }
            setName(typed.trim());
            setSwitchingFrom(null);
            setPhase({ kind: "main" });
            return null;
          }}
        />
        <AfterPage load={loadPrivacy} props={{ open: privacy, onOpenChange: setPrivacy }} />
      </Shell>
    );
  }

  const shownName = name ?? "";
  if (phase.kind === "thanks") {
    return (
      <Shell name={shownName}>
        <Centre mark="tick" title={`Thanks, ${shownName}`} slot="upload-thanks">
          {info.studioName} has been told you&apos;ve finished: {overall.done}{" "}
          {overall.done === 1 ? "file" : "files"}, {sizeWords(overall.bytes)}.
        </Centre>
        <p className="text-muted-foreground text-center text-sm">
          Forgot something? You can still send it with this link.
        </p>
        <Dock>
          <Button variant="secondary" className="w-full md:w-auto" onClick={sendMore}>
            Send more files
          </Button>
        </Dock>
      </Shell>
    );
  }

  const queued = files.filter((file) => file.queued);
  const started = files.filter((file) => !file.queued);
  const received = started.length > 0 && overall.allFinished && overall.failed === 0 && !stopped;
  const banner = bannerOf(started, stopped) ?? startBanner(info, started.length > 0);
  const returning =
    info.uploader && files.length === 0 ? welcomeWords(info.uploader.files, batch) : null;
  const sorted = [...started].sort((a, b) => rowOrder(a) - rowOrder(b));

  return (
    <Shell
      name={shownName}
      onDrop={stopped ? undefined : choose}
      onChangeName={
        moving
          ? undefined
          : () => {
              // S2 (review 1): this device stays the current uploader until a new name registers;
              // "Back, I'm ‹name›" returns to it. Waiting files' timers stop now (N9).
              retryTimers.current.forEach((timer) => window.clearTimeout(timer));
              retryTimers.current.clear();
              setFiles([]);
              setSwitchingFrom(name);
              setPhase({ kind: "name" });
            }
      }
    >
      <TaskHeading company={info.studioName} title={info.taskTitle} />

      {moving ? (
        <Band tone="attention" slot="upload-keep-open">
          <b>Keep this page open until it says Done.</b> Closing it or locking your screen pauses
          the upload; it continues when you come back.
        </Band>
      ) : null}
      {carryingOn ? (
        <Band tone="info" slot="upload-carrying-on">
          <b>Carrying on.</b> The upload paused while your screen was off. Keep the screen on until
          it says Done.
        </Band>
      ) : null}
      {banner ? (
        <Band
          tone={banner === "stopped" ? "neutral" : "attention"}
          slot="upload-banner"
          data-banner={banner}
        >
          <b>{BANNER_WORDS[banner].title}</b>{" "}
          {banner === "stopped"
            ? `${overall.done} ${overall.done === 1 ? "file was" : "files were"} received. `
            : ""}
          {BANNER_WORDS[banner].text}
        </Band>
      ) : null}

      {returning ? (
        <section className="flex flex-col gap-3" data-slot="upload-welcome">
          <h2 className="text-lg font-semibold">Welcome back, {shownName}</h2>
          <p className="text-sm">{returning.line}</p>
          {returning.unfinished.length > 0 ? (
            <ul className="border-border rounded-lg border">
              {returning.unfinished.slice(0, FIRST_ROWS).map((file) => (
                <FileRow
                  key={`${file.relativePath}/${file.name}`}
                  name={file.name}
                  path={file.relativePath}
                  line="Not finished · choose it again"
                  label="Not sent"
                  tone="neutral"
                />
              ))}
              {returning.unfinished.length > FIRST_ROWS ? (
                <li className="text-muted-foreground border-border border-t px-3 py-2 text-sm">
                  + {returning.unfinished.length - FIRST_ROWS} more not sent
                </li>
              ) : null}
            </ul>
          ) : null}
        </section>
      ) : null}

      {received ? (
        <Centre mark="tick" title={receivedTitle(overall)} slot="upload-received">
          {overall.unsendable > 0 ? (
            <>
              {overall.unsendable} {overall.unsendable === 1 ? "file" : "files"} couldn&apos;t be
              sent: see the list.{" "}
            </>
          ) : null}
          {/* "I'm done" waits just below, so the page doesn't say only "close" (walk, 10 Dec). */}
          {receivedSizes(overall)} for {info.taskTitle}. You can close this page, or tell the studio
          you&apos;ve finished below.
        </Centre>
      ) : null}

      {/* Owner's walk: with hundreds of files, "Add more" sat below the whole list. Once files are
          chosen it stays at the top, beside what is chosen; Upload is in the sticky dock. */}
      {!stopped && !received && files.length > 0 ? (
        <Chooser compact empty={false} onChoose={choose} />
      ) : null}

      {started.length > 0 ? (
        <section className="flex flex-col gap-2" data-slot="upload-overall">
          {!received ? (
            <div className="flex flex-col gap-1">
              <span className="text-lg font-semibold tabular-nums" data-slot="upload-overall-title">
                {overallTitle(overall)}
              </span>
              <span
                className="text-muted-foreground text-sm tabular-nums"
                data-slot="upload-overall-line"
              >
                {overallLine(overall, { offline, secondsLeft: stopped ? null : eta.shown })}
              </span>
              <Meter done={overall.sent} total={overall.bytes} />
            </div>
          ) : null}
          <FileList
            files={sorted}
            showAll={showAll}
            onShowAll={() => setShowAll(true)}
            onRetry={stopped ? undefined : retry}
            onRemove={(file) => setFiles((list) => list.filter((one) => one.key !== file.key))}
          />
        </section>
      ) : null}

      {emptySkipped > 0 ? (
        <Band tone="neutral" slot="upload-empty">
          {emptySkipped} empty {emptySkipped === 1 ? "file" : "files"} skipped: there is nothing in{" "}
          {emptySkipped === 1 ? "it" : "them"} to send.
        </Band>
      ) : null}

      {hidden.length > 0 ? (
        <Band tone="neutral" slot="upload-hidden">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {hidden.length} hidden system {hidden.length === 1 ? "file" : "files"} skipped
            </span>
            <button
              type="button"
              className="pressable min-h-11 underline underline-offset-4 md:min-h-0"
              onClick={() => setHiddenOpen(true)}
            >
              See list
            </button>
          </span>
        </Band>
      ) : null}
      <AfterPage
        load={loadHiddenList}
        props={{
          open: hiddenOpen,
          onOpenChange: setHiddenOpen,
          files: hidden,
          onSend: stopped ? undefined : sendHidden,
        }}
      />

      {queued.length > 0 ? (
        <section className="flex flex-col gap-2" data-slot="upload-ready">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold tabular-nums">
              {queued.length} {queued.length === 1 ? "file" : "files"} ·{" "}
              {sizeWords(queued.reduce((n, f) => n + f.size, 0))}
            </span>
          </div>
          {/* At most readyRows drawn (review 3, BS7): a 757-file folder never paints them all. */}
          <ul className="border-border rounded-lg border">
            {queued.slice(0, readyRows).map((file) => (
              <FileRow
                key={file.key}
                name={file.name}
                path={file.relativePath}
                line={sizeWords(file.size)}
                remove={() => {
                  blobs.current.delete(file.key);
                  setFiles((list) => list.filter((one) => one.key !== file.key));
                  // BS8: a removed file also leaves the batch this device remembers.
                  if (token.current) {
                    void dropFromBatch(
                      token.current,
                      batchKey(file.relativePath, file.name, file.size),
                    );
                  }
                }}
              />
            ))}
          </ul>
          {queued.length > readyRows ? (
            // A view control (§14.2): no history entry. First the list's own "+ N more", then
            // READY_ROWS at a time, so a 2,000-file choice never paints every row.
            readyRows === FIRST_ROWS ? (
              <button
                type="button"
                className="pressable min-h-11 self-start text-left text-sm underline underline-offset-4"
                onClick={() => setReadyRows(READY_ROWS)}
                data-slot="upload-ready-more"
              >
                + {queued.length - readyRows} more
              </button>
            ) : (
              <Button
                variant="secondary"
                className="self-start"
                onClick={() => setReadyRows((n) => n + READY_ROWS)}
                data-slot="upload-ready-more"
              >
                {showMoreWords(READY_ROWS, queued.length - readyRows)}
              </Button>
            )
          ) : null}
        </section>
      ) : null}

      {!stopped && !received && files.length === 0 ? <Chooser empty onChoose={choose} /> : null}

      {offline && started.length > 0 ? (
        <Band tone="neutral" slot="upload-offline">
          <b>No connection.</b> Your files carry on from where they stopped when you&apos;re back
          online.
        </Band>
      ) : null}

      <Dock>
        {queued.length > 0 && !stopped ? (
          // pending: none (hands the files to the engine at once; each row shows its own progress)
          <Button
            variant="primary"
            className="w-full md:w-auto"
            onClick={() => void upload()}
            data-slot="upload-send"
          >
            Upload {queued.length} {queued.length === 1 ? "file" : "files"}
          </Button>
        ) : received ? (
          <>
            <p className="text-muted-foreground text-sm">
              Finished for this job? Tell the studio, so they don&apos;t wait for more. It&apos;s
              optional.
            </p>
            <div className="flex flex-col gap-2 md:flex-row">
              <Button
                variant="primary"
                pending={saying}
                pendingLabel="Telling the studio…"
                onClick={saidDone}
                data-slot="upload-said-done"
              >
                I&apos;m done
              </Button>
              <Button variant="secondary" onClick={sendMore}>
                Send more files
              </Button>
            </div>
            {sayError ? (
              <p className="text-danger text-sm" role="alert" data-slot="upload-said-done-error">
                {sayError}
              </p>
            ) : null}
          </>
        ) : overall.failed > 0 && !moving && !stopped ? (
          // pending: none (starts each file again at once; each row shows its own progress)
          <Button
            variant="primary"
            className="w-full md:w-auto"
            onClick={() => {
              // One count for the whole batch, then each file (review 1, N4).
              void declare(files);
              started.filter((file) => rowOf(file).retry).forEach((file) => retry(file, false));
            }}
          >
            Retry {overall.failed} {overall.failed === 1 ? "file" : "files"}
          </Button>
        ) : null}
      </Dock>
    </Shell>
  );
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
const isOffline = () => !navigator.onLine;

/** The upload engine's code, loaded after the page (ARCHITECTURE §19, the first-load diet). */
const loadEngine = () => import("@/core/upload");

/** The folder path the browser gives a file chosen in a folder or dropped with one. */
function relativeOf(file: File): string {
  return folderOf(fullPathOf(file));
}

/** "Shoot/Day 1/A001.mov" for a file in a chosen folder, its name alone otherwise. */
/** The two sheets opened by a tap, loaded after the page (the first-load budget). */
const loadPrivacy = () => import("./upload-page-sheets").then((module) => module.Privacy);
const loadHiddenList = () => import("./upload-page-sheets").then((module) => module.HiddenList);

function fullPathOf(file: File): string {
  const path = file as File & { webkitRelativePath?: string; maxoffPath?: string };
  return path.maxoffPath || path.webkitRelativePath || file.name;
}

/** What `resolve` said before any file starts: the Drive is out (R), or Google paused (O). */
function startBanner(
  info: ResolveAnswer,
  started: boolean,
): "drive_unavailable" | "daily_limit" | null {
  if (started) return null;
  if (info.canStart === "drive_unavailable") return "drive_unavailable";
  if (info.canStart === "paused") return "daily_limit";
  return null;
}

// ---- pieces ------------------------------------------------------------------------------------

function Shell({
  name,
  children,
  onDrop,
  onChangeName,
}: {
  name: string | null;
  children?: React.ReactNode;
  onDrop?: ((files: File[]) => void) | undefined;
  onChangeName?: (() => void) | undefined;
}) {
  const [over, setOver] = useState(false);
  /** Files found so far while a dropped folder is read (review 3, BS9); null when not reading. */
  const [reading, setReading] = useState<number | null>(null);
  return (
    <div
      className="bg-background text-foreground flex min-h-dvh flex-col"
      data-slot="upload-page"
      data-drop={over ? "over" : undefined}
      onDragOver={
        onDrop
          ? (event) => {
              event.preventDefault();
              setOver(true);
            }
          : undefined
      }
      onDragLeave={onDrop ? () => setOver(false) : undefined}
      onDrop={
        onDrop
          ? (event) => {
              event.preventDefault();
              setOver(false);
              setReading(0);
              void droppedFiles(event.dataTransfer, setReading)
                .then(onDrop)
                .finally(() => setReading(null));
            }
          : undefined
      }
    >
      <header className="border-border bg-background flex h-13 items-center gap-2.5 border-b px-4 pt-[env(safe-area-inset-top)] md:px-6">
        {/* MaxOff's page (owner, 10 Dec 2026): its mark and name, never the company's; the
            company's name is in the body, from Settings. */}
        <span className="flex flex-1 items-center gap-2" data-slot="upload-brand">
          <MaxOffMark />
          <span className="text-sm font-semibold tracking-tight">MaxOff</span>
        </span>
        {name ? (
          <span className="text-muted-foreground flex items-center gap-2 text-sm">
            <span className="hidden md:inline">Sending as</span>
            <span className="text-foreground font-medium" data-slot="upload-name">
              {name}
            </span>
            {onChangeName ? (
              <button
                type="button"
                aria-label={`Not ${name}? Use another name`}
                className="pressable inline-flex min-h-11 items-center px-1 underline underline-offset-4"
                onClick={onChangeName}
              >
                <span className="md:hidden">Not {name}?</span>
                <span className="hidden md:inline">change</span>
              </button>
            ) : null}
          </span>
        ) : null}
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6 md:py-6">
        {reading !== null ? (
          <Band tone="neutral" slot="upload-reading">
            <b>Reading the folder…</b> {reading} {reading === 1 ? "file" : "files"} found so far.
          </Band>
        ) : null}
        {children ?? <PageSkeleton />}
      </main>
    </div>
  );
}

/** While the link is being checked: screen A's shape, so nothing jumps when it arrives. */
function PageSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4" data-slot="upload-loading">
      <span className="bg-muted h-4 w-24 animate-pulse rounded" />
      <span className="bg-muted h-7 w-48 animate-pulse rounded" />
      <span className="bg-muted mt-2 h-11 w-full animate-pulse rounded-md" />
    </div>
  );
}

function Dock({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <div
      className="border-border bg-card sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:-mx-6 md:px-6"
      data-slot="upload-dock"
    >
      {children}
    </div>
  );
}

function Band({
  tone,
  slot,
  children,
  ...rest
}: {
  tone: "attention" | "info" | "neutral" | "danger";
  slot: string;
  children: React.ReactNode;
  "data-banner"?: string;
}) {
  return (
    <p
      role="status"
      data-slot={slot}
      {...rest}
      className={cn(
        "rounded-lg px-3 py-2.5 text-sm [&_b]:font-semibold",
        tone === "attention" && "bg-attention-soft [&_b]:text-attention",
        tone === "info" && "bg-info-soft [&_b]:text-info",
        tone === "neutral" && "bg-neutral-soft",
        tone === "danger" && "bg-danger-soft [&_b]:text-danger",
      )}
    >
      {children}
    </p>
  );
}

function Centre({
  mark,
  title,
  slot,
  children,
}: {
  mark: "tick" | "stop";
  title: string;
  slot: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col items-center gap-2.5 px-2 py-7 text-center" data-slot={slot}>
      <span
        aria-hidden
        className={cn(
          "grid size-14 place-items-center rounded-full",
          mark === "tick" ? "bg-success-soft text-success" : "bg-neutral-soft text-neutral",
        )}
      >
        {mark === "tick" ? <CheckIcon className="size-7" /> : <MinusIcon className="size-7" />}
      </span>
      <h1 className="text-lg font-semibold text-balance">{title}</h1>
      <p className="text-muted-foreground max-w-sm text-sm">{children}</p>
    </section>
  );
}

function Meter({ done, total }: { done: number; total: number }) {
  const share = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <span aria-hidden className="bg-neutral-soft flex h-2 overflow-hidden rounded-full">
      <span
        className="bg-success h-full transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: `${share}%` }}
      />
    </span>
  );
}

const TONES = {
  neutral: "bg-neutral-soft text-neutral",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
} as const;

function FileRow({
  name,
  path,
  line,
  label,
  tone,
  remove,
  retry,
  slot = "upload-file",
  state,
}: {
  name: string;
  path: string;
  line: string;
  label?: string;
  tone?: keyof typeof TONES;
  remove?: (() => void) | undefined;
  retry?: (() => void) | undefined;
  slot?: string;
  state?: string;
}) {
  return (
    <li
      className="border-border flex min-h-15 min-w-0 items-center gap-3 border-t px-3 py-2.5 first:border-t-0"
      data-slot={slot}
      data-state={state}
    >
      <span
        aria-hidden
        className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg text-xs font-semibold"
      >
        {tagOf(name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <FileName name={name} slot="upload-file-name" />
        {path ? <span className="text-faint text-xs [overflow-wrap:anywhere]">{path}</span> : null}
        <span className="text-muted-foreground text-xs tabular-nums">{line}</span>
      </span>
      {retry ? (
        <Button variant="secondary" size="sm" onClick={retry}>
          Retry
        </Button>
      ) : null}
      {label && tone ? (
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone])}>
          {label}
        </span>
      ) : null}
      {remove ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Take ${name} out`}
          className="size-11 shrink-0"
          onClick={remove}
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </li>
  );
}

function FileList({
  files,
  showAll,
  onShowAll,
  onRetry,
  onRemove,
}: {
  files: PageFile[];
  showAll: boolean;
  onShowAll: () => void;
  onRetry?: ((file: PageFile) => void) | undefined;
  /** Takes a file that can never be sent out of the list (review 1, M2). */
  onRemove?: ((file: PageFile) => void) | undefined;
}) {
  const groups = byFolder(files);
  const folders = groups.length > 1 || (groups[0] !== undefined && groups[0][0] !== "");
  // "Show all" draws at most ALL_ROWS (walk fix F1): a 757-file folder never paints 757 rows on
  // every update; the rest are counted, and still sent.
  const shown = showAll ? Math.min(files.length, ALL_ROWS) : FIRST_ROWS;
  const visible = shownGroups(groups, shown);
  return (
    <div className="flex flex-col gap-3" data-slot="upload-files">
      {visible.map(({ folder, list, rows }) => {
        const done = list.filter((file) => rowOf(file).label === "Done").length;
        return (
          <div key={folder || "-"} className="flex flex-col gap-1">
            {folders ? (
              <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {folder || "Files"} · {done} of {list.length}
              </span>
            ) : null}
            <ul className="border-border rounded-lg border">
              {rows.map((file) => {
                const row = rowOf(file);
                return (
                  <FileRow
                    key={file.key}
                    name={file.name}
                    path=""
                    line={row.line}
                    label={row.label}
                    tone={row.tone}
                    state={row.label}
                    retry={row.retry && onRetry ? () => onRetry(file) : undefined}
                    remove={row.dead && onRemove ? () => onRemove(file) : undefined}
                  />
                );
              })}
            </ul>
          </div>
        );
      })}
      {files.length > shown && !showAll ? (
        <button
          type="button"
          className="pressable min-h-11 text-left text-sm underline underline-offset-4"
          onClick={onShowAll}
        >
          + {files.length - shown} more
        </button>
      ) : null}
      {files.length > shown && showAll ? (
        <p className="text-muted-foreground text-sm" data-slot="upload-files-rest">
          and {files.length - shown} more, counted above
        </p>
      ) : null}
    </div>
  );
}

/** The first `limit` rows across the folders, each folder keeping its own total. */
function shownGroups(
  groups: [string, PageFile[]][],
  limit: number,
): { folder: string; list: PageFile[]; rows: PageFile[] }[] {
  const out: { folder: string; list: PageFile[]; rows: PageFile[] }[] = [];
  let left = limit;
  for (const [folder, list] of groups) {
    if (left <= 0) break;
    const rows = list.slice(0, left);
    left -= rows.length;
    out.push({ folder, list, rows });
  }
  return out;
}

function Chooser({
  empty,
  compact = false,
  onChoose,
}: {
  empty: boolean;
  /** Files are chosen: the two buttons only, on one line at the top (owner's walk). */
  compact?: boolean;
  onChoose: (files: File[]) => void;
}) {
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const take = (input: HTMLInputElement | null) => {
    if (!input?.files) return;
    onChoose([...input.files]);
    input.value = "";
  };
  return (
    <section
      className={cn(
        compact
          ? "flex flex-col items-start"
          : "border-control-border flex flex-col items-center gap-2.5 rounded-lg border-[1.5px] border-dashed px-4 py-5 text-center",
      )}
      data-slot="upload-choose"
    >
      {empty ? (
        <>
          <span aria-hidden className="bg-muted grid size-11 place-items-center rounded-full">
            <UploadIcon className="size-5" />
          </span>
          <b className="font-semibold">
            <span className="md:hidden">Choose the files to send</span>
            <span className="hidden md:inline">Drop files or folders here</span>
          </b>
          <span className="text-muted-foreground text-sm">
            <span className="md:hidden">
              Photos and videos from your phone, any size. Big videos take a while: keep this page
              open.
            </span>
            <span className="hidden md:inline">
              Any type, any size. Folders keep their structure.
            </span>
          </span>
        </>
      ) : null}
      <div className={cn("flex flex-wrap gap-2", !compact && "justify-center")}>
        <Button
          variant="secondary"
          onClick={() => filesInput.current?.click()}
          data-slot="upload-choose-files"
        >
          {empty ? "Choose files" : "Add more files"}
        </Button>
        <Button
          variant="secondary"
          className="hidden md:inline-flex"
          onClick={() => folderInput.current?.click()}
        >
          Choose a folder
        </Button>
      </div>
      {/* No `accept` on either input, on purpose (review 3, BS11; ADR-0010, originals never
          re-encoded): iOS Safari transcodes a photo to the first type an accept list names, and
          listing image/heic makes Safari 17+ convert JPEGs and PNGs to HEIC. With no list, the
          picker hands over the file as the phone keeps it. */}
      <input
        ref={filesInput}
        type="file"
        multiple
        hidden
        aria-label="Choose files"
        onChange={(event) => take(event.currentTarget)}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        hidden
        aria-label="Choose a folder"
        {...({ webkitdirectory: "" } as Record<string, string>)}
        onChange={(event) => take(event.currentTarget)}
      />
      {empty ? (
        <p className="text-muted-foreground text-xs md:hidden">
          Sending a whole folder? Open this link on a laptop to keep the folders as they are.
        </p>
      ) : null}
    </section>
  );
}

function NameStep({
  company,
  title,
  driveDown,
  backTo,
  onBack,
  onPrivacy,
  onRegister,
}: {
  /** The company's name from the Owner's Settings (`organizations.name`). */
  company: string;
  title: string;
  /** The studio's Drive can't take files now: said before the name, not after (walk, 10 Dec 2026). */
  driveDown: boolean;
  /** The name left by "Not ‹name›?": a way back to it (review 1, S2). */
  backTo: string | null;
  onBack: () => void;
  onPrivacy: () => void;
  onRegister: (name: string) => Promise<string | null>;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-4"
      data-slot="upload-name-step"
      onSubmit={async (event) => {
        event.preventDefault();
        if (value.trim() === "") {
          // Continue stays enabled; an empty name says why and puts the cursor there (walk, 10 Dec).
          setError("Type your name");
          input.current?.focus();
          return;
        }
        setPending(true);
        const refused = await onRegister(value);
        setPending(false);
        setError(refused);
      }}
    >
      <TaskHeading company={company} title={title} />
      {driveDown ? (
        <p className="bg-attention-soft rounded-lg px-3 py-2 text-sm" data-slot="upload-drive-down">
          The studio&apos;s Drive can&apos;t take files right now. You can still add your name and
          choose your files: they start by themselves as soon as it&apos;s back, while this page
          stays open.
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="upload-name" className="text-sm font-semibold">
          Your name
        </label>
        <input
          ref={input}
          id="upload-name"
          name="name"
          autoComplete="name"
          maxLength={NAME_MAX}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby="upload-name-hint"
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          className="border-control-border bg-card focus-visible:ring-ring aria-invalid:border-danger h-11 rounded-md border px-3 text-base outline-none focus-visible:ring-2"
        />
        <span
          id="upload-name-hint"
          className={cn("text-xs", error ? "text-danger" : "text-muted-foreground")}
          role={error ? "alert" : undefined}
        >
          {error ?? "The studio sees this name next to your files."}
        </span>
      </div>
      <p className="text-muted-foreground text-sm">
        Your name, the files you send, and your IP address and device are kept so the studio knows
        who sent what. IP and device are erased after 90 days. Questions? Ask the person who sent
        you this link.{" "}
        <button
          type="button"
          className="pressable min-h-11 underline underline-offset-4 md:min-h-0"
          onClick={onPrivacy}
        >
          How we use this
        </button>
      </p>
      <Dock>
        <div className="flex flex-col gap-2 md:flex-row">
          <Button
            type="submit"
            variant="primary"
            className="w-full md:w-auto"
            pending={pending}
            pendingLabel="Continuing…"
            data-slot="upload-continue"
          >
            Continue
          </Button>
          {backTo ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full md:w-auto"
              onClick={onBack}
              data-slot="upload-name-back"
            >
              Back, I&apos;m {backTo}
            </Button>
          ) : null}
        </div>
      </Dock>
    </form>
  );
}

/** Files from a drop, folders walked (their path kept as `maxoffPath`), the laptop's §4. */
async function droppedFiles(data: DataTransfer, onFound: (count: number) => void): Promise<File[]> {
  const entries = [...data.items]
    .map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null))
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return [...data.files];
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry, folder: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      ).catch(() => null);
      if (file) {
        Object.defineProperty(file, "maxoffPath", {
          value: folder ? `${folder}/${file.name}` : file.name,
        });
        out.push(file);
        // Told at most every 50 files: a 5,000-file folder doesn't repaint 5,000 times.
        if (out.length % 50 === 0) onFound(out.length);
      }
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve) =>
          reader.readEntries(resolve, () => resolve([])),
        );
        if (batch.length === 0) break;
        for (const child of batch) await walk(child, path);
      }
    }
  };
  for (const entry of entries) await walk(entry, "");
  return out;
}

/** MaxOff's mark: the app icon's logo tile with its geometric M (`public/icons/icon.svg`). */
function MaxOffMark() {
  return (
    <span
      aria-hidden
      className="bg-logo text-logo-foreground grid size-7 place-items-center rounded-md"
    >
      <svg viewBox="0 0 512 512" className="size-5" fill="none">
        <path
          d="M132 372V152l124 128 124-128v220"
          stroke="currentColor"
          strokeWidth="52"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/**
 * "Sending files to ‹company› for" over the task's title. The company's name is the Owner's
 * Settings → Company name (`organizations.name`), never typed into the code (owner, 10 Dec 2026);
 * a link that does not work shows neither (plan A6).
 */
function TaskHeading({ company, title }: { company: string; title: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground text-sm">
        Sending files to{" "}
        <span className="text-foreground font-medium" data-slot="upload-studio">
          {company}
        </span>{" "}
        for
      </span>
      <h1 className="text-xl font-semibold tracking-tight break-words" data-slot="upload-task">
        {title}
      </h1>
    </div>
  );
}
