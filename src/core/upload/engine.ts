/**
 * The browser upload engine (the contract and its behaviour: `./types.ts`). Plain TypeScript, no
 * React: a screen subscribes through `onChange` and draws the states.
 *
 * Each file runs one loop: open a session (the module's `openSession`), then PUT chunks to
 * Google's session address and follow Google's answer: 308 carries on from the `Range` it holds,
 * 200/201 is the finished file, 404/410/499 means the session is gone (a new one, from byte 0), 5xx,
 * 429 or a dropped connection retries the chunk with backoff after asking Google how much arrived
 * (an empty PUT, `bytes * /total`), and any other 4xx is final. Pausing (offline, or the person)
 * aborts the PUT in flight; on resume the file asks Google where it stands and sends only the rest.
 *
 * The session address is a credential for one file: it is never logged and never leaves here
 * except to Google. A session the module hands back as `resumed` (after a reload, or on another
 * visit) starts with the status question too, so only what Google lacks is sent.
 *
 * Each file's MD5 (`localMd5` in the done report, for the server to compare with Drive's) is fed
 * in order with the bytes Google confirms, from the chunk just sent. A span Google holds that this
 * engine did not send (a resumed session, a Range after an outage) is read back from the file in
 * chunk-sized pieces, so the whole file is never in memory. If Google's Range falls below what is
 * hashed, the hash restarts from 0. A file that cannot be read back gives a null MD5; the upload
 * itself carries on.
 */
import { systemClock } from "@/core/time/clock";

import { Md5 } from "./md5";

import type {
  EngineOptions,
  ItemState,
  OpenedSession,
  Report,
  UploadEngine,
  UploadItem,
} from "./types";

/** Added again after one of these, a file starts from the beginning; otherwise it is on its way. */
const ENDED: ReadonlySet<ItemState["state"]> = new Set(["refused", "failed", "done"]);
/** Google's rule: every chunk but the last is a multiple of 256 KiB. */
const CHUNK_QUANTUM = 256 * 1024;
const DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024;
const DEFAULT_CONCURRENCY = 2;
/** Files open at once in all: the server's limit per uploader (plan C4). */
const DEFAULT_MAX_OPEN = 6;
const DEFAULT_REPORT_EVERY_MS = 5000;
/** Tries per chunk before the file is `failed` (it can then be retried by hand). */
const MAX_CHUNK_TRIES = 6;
/** New sessions in one run after Google forgot the last one, before giving up. */
const MAX_SESSION_RESTARTS = 3;
/** Tries per `report` call before the engine lets that event go. */
const MAX_REPORT_TRIES = 6;
const BACKOFF_BASE_MS = 1000;
/** A chunk Google took faster than this grows; one slower than SLOW_CHUNK_MS shrinks. */
const FAST_CHUNK_MS = 8000;
const SLOW_CHUNK_MS = 20_000;
const MIN_CHUNK_BYTES = 4 * CHUNK_QUANTUM;
/**
 * Opens that failed in a row (every file) before new starts pause (review 3, B1): a server or a
 * network that is down is asked by one probe, backing off up to CIRCUIT_CAP_MS, not by every file.
 */
const CIRCUIT_AFTER = 5;
const CIRCUIT_BASE_MS = 5000;
const CIRCUIT_CAP_MS = 60_000;
/** A failed file that can be retried is retried by itself this many times, these far apart. */
const AUTO_RETRY_MS = [30_000, 120_000, 300_000];
/** How often the number of open files is reconsidered. */
const OPEN_WINDOW_MS = 4000;
const BACKOFF_CAP_MS = 32_000;
/** A "done" report keeps being asked, at most this far apart. */
const DONE_REPORT_CAP_MS = 60_000;

type ReportEvent = Parameters<Report>[0];

/** A chunk's bytes as sent, kept until Google answers so the hash need not read them again. */
type SentChunk = { start: number; bytes: Uint8Array<ArrayBuffer> };

/** What Google's answer to a PUT means for the loop. */
type Answer =
  | { kind: "incomplete"; received: number }
  | { kind: "done"; driveFileId: string; md5Checksum: string | null }
  | { kind: "gone" }
  | { kind: "transient"; reason: string }
  | { kind: "fatal"; reason: string };

type Entry = {
  item: UploadItem;
  state: ItemState;
  session: OpenedSession | null;
  /** A session being opened, shared by a run that resumes while the first is still waiting. */
  opening: Promise<Awaited<ReturnType<EngineOptions["openSession"]>>> | null;
  /** Bytes Google has confirmed. */
  sent: number;
  /** Ask Google where the session stands before sending more (after a pause or a failure). */
  needsStatus: boolean;
  /** Bumped whenever a run is started or stopped: a run whose number is old stops quietly. */
  gen: number;
  controller: AbortController | null;
  lastReportAt: number | null;
  /** Progress reports carry the newest number; an older one still being retried is dropped. */
  reportSeq: number;
  reporting: Promise<void>;
  /** The MD5 of bytes [0, hashed) of the file; null once the file could not be read back. */
  hash: Md5 | null;
  hashed: number;
  /** This file's chunk size now (adaptive, `maxChunkBytes`). */
  chunk: number;
  /** Google lost the last session: the next one must be new (review 1, S12). */
  sessionGone: boolean;
  /** The server's row for this file, kept after a lost session (review 3, B6): a failure is
   * still reported when Google lost the session and no new one could be opened. */
  fileId: string | null;
  /** Automatic retries this file has had (review 3, B1). */
  autoRetries: number;
  /** The file's MD5 from `hashFile`, read on its own (review 3, B5); null without it. */
  digest: Promise<string | null> | null;
};

/** Google's `Range: bytes=0-N` means N + 1 bytes arrived; no header means none. */
function receivedFrom(range: string | null): number {
  const match = range ? /bytes=0-(\d+)/.exec(range) : null;
  return match ? Number(match[1]) + 1 : 0;
}

async function readAnswer(response: Response): Promise<Answer> {
  const status = response.status;
  if (status === 308) {
    return { kind: "incomplete", received: receivedFrom(response.headers.get("range")) };
  }
  if (status === 200 || status === 201) {
    const body = (await response.json().catch(() => null)) as {
      id?: unknown;
      md5Checksum?: unknown;
    } | null;
    if (!body || typeof body.id !== "string" || body.id === "") {
      return { kind: "transient", reason: "Google gave no file id" };
    }
    return {
      kind: "done",
      driveFileId: body.id,
      md5Checksum: typeof body.md5Checksum === "string" ? body.md5Checksum : null,
    };
  }
  // 499: the session was cancelled (a file left out from elsewhere while it was being sent).
  if (status === 404 || status === 410 || status === 499) return { kind: "gone" };
  if (status === 429 || status >= 500) {
    return { kind: "transient", reason: `Google answered ${status}` };
  }
  return { kind: "fatal", reason: `Google refused the file (${status})` };
}

const DROPPED = "The connection dropped";
const STALLED = "The connection stalled";
/** A chunk with no byte leaving (or no answer once sent) this long is given up (BS2). */
const STALL_MS = 60_000;
/** Without progress events, a chunk is given a minute plus this rate (a very slow line). */
const FLOOR_BYTES_PER_S = 16 * 1024;
/** The screen hears of bytes in flight at most this often, per file (BS3). */
const IN_FLIGHT_EVERY_MS = 250;
/**
 * And the server of a task's own file this often while a piece isn't in yet: on a very slow line a piece takes longer
 * than the 15 minutes after which a file nothing moves is called stuck.
 */
const STILL_GOING_EVERY_MS = 4 * 60_000;

/**
 * Whether one byte of the file can still be read at `at` (or at 0). A file moved, deleted or still
 * being written by another program throws NotReadableError or NotFoundError here.
 */
async function readable(file: Blob, at: number): Promise<boolean> {
  try {
    const from = at < file.size ? at : 0;
    await file.slice(from, from + 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/** Exponential backoff with jitter: half the step fixed, half random. */
function backoffMs(attempt: number): number {
  const step = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (attempt - 1));
  return step / 2 + Math.random() * (step / 2);
}

/** Waits `ms`, or less if `signal` aborts first. Never rejects. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/**
 * The browser's own online state. Safe without `navigator` or `window` (server render, tests):
 * then it reads as online and never changes.
 */
function browserOnline(): NonNullable<EngineOptions["online"]> {
  return {
    isOnline() {
      const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
      return nav?.onLine ?? true;
    },
    subscribe(onChange) {
      const target = globalThis as {
        addEventListener?: (type: string, listener: () => void) => void;
        removeEventListener?: (type: string, listener: () => void) => void;
      };
      if (!target.addEventListener || !target.removeEventListener) return () => {};
      const on = () => onChange(true);
      const off = () => onChange(false);
      target.addEventListener("online", on);
      target.addEventListener("offline", off);
      return () => {
        target.removeEventListener?.("online", on);
        target.removeEventListener?.("offline", off);
      };
    },
  };
}

export function createUploadEngine(options: EngineOptions): UploadEngine {
  const chunkBytes = Math.max(
    CHUNK_QUANTUM,
    Math.floor((options.chunkBytes ?? DEFAULT_CHUNK_BYTES) / CHUNK_QUANTUM) * CHUNK_QUANTUM,
  );
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY));
  const maxOpen = Math.max(concurrency, Math.floor(options.maxOpen ?? DEFAULT_MAX_OPEN));
  const maxChunkBytes = Math.max(
    chunkBytes,
    Math.floor((options.maxChunkBytes ?? chunkBytes) / CHUNK_QUANTUM) * CHUNK_QUANTUM,
  );
  const openCap = Math.max(maxOpen, Math.floor(options.openCap ?? maxOpen));
  /** Files open at once now: from `maxOpen`, up to `openCap` while that keeps the line busier. */
  let openNow = maxOpen;
  /** Bytes Google confirmed in the current window, and the window before's rate. */
  let windowStart: number | null = null;
  let windowBytes = 0;
  let lastRate: number | null = null;
  const reportEveryMs = options.reportEveryMs ?? DEFAULT_REPORT_EVERY_MS;
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => systemClock().getTime());
  const online = options.online ?? browserOnline();

  const entries = new Map<string, Entry>();
  /** Keys waiting for a slot, first in first out. */
  const queue: string[] = [];
  /** Keys holding a slot. */
  const active = new Set<string>();
  /** Files Google finished whose "done" report has not been answered yet: they still count. */
  let reportingDone = 0;
  /** Files stopped mid-way (offline or by the person), in the order they were running. */
  const paused: Entry[] = [];
  /** Ends report retries on dispose. */
  const lifetime = new AbortController();
  let disposed = false;
  let pausedByPerson = false;
  let isOnline = online.isOnline();
  /** Waiters for the connection to come back (a "done" report, review 1 M4). */
  const onlineWaiters: Array<() => void> = [];
  function whenOnline(): Promise<void> {
    if (isOnline || disposed) return Promise.resolve();
    return new Promise((resolve) => onlineWaiters.push(resolve));
  }

  function setState(entry: Entry, state: ItemState): void {
    entry.state = state;
    if (disposed) return;
    try {
      options.onChange(entry.item.key, state);
    } catch {
      // A screen that throws never stops an upload.
    }
  }

  function uploading(entry: Entry): void {
    setState(entry, { state: "uploading", sent: entry.sent, total: entry.item.file.size });
  }

  /**
   * Counts bytes Google confirmed and, once a window has passed, moves the number of open files one
   * step while files are waiting: up while the rate holds or rises, down when it falls by 15 %.
   */
  function confirmed(bytes: number): void {
    if (openCap === maxOpen) return;
    const at = now();
    if (windowStart === null) windowStart = at;
    windowBytes += bytes;
    const span = at - windowStart;
    if (span < OPEN_WINDOW_MS) return;
    const rate = windowBytes / span;
    if (lastRate !== null && queue.length > 0) {
      // Probe up while more open files do not make the line slower; step back when they do.
      if (rate < lastRate * 0.85) {
        if (openNow > maxOpen) openNow -= 1;
      } else if (rate >= lastRate * 0.97 && openNow < openCap) {
        openNow += 1;
      }
    }
    lastRate = rate;
    windowStart = at;
    windowBytes = 0;
    pump();
  }

  /** Sends one report, retried with backoff; never throws, never blocks the upload. */
  function deliver(entry: Entry, event: ReportEvent): void {
    const seq = ++entry.reportSeq;
    entry.reporting = entry.reporting.then(async () => {
      for (let attempt = 1; ; attempt += 1) {
        if (disposed) return;
        // A newer report for this file already says more than this progress would. A failure is out of
        // date once the file has asked for its session again.
        const old = seq !== entry.reportSeq;
        if (old && (event.kind === "progress" || (event.kind === "failed" && options.askAgain)))
          return;
        try {
          await options.report(event);
          return;
        } catch {
          // A "done" report is never given up while the page is open (review 1, M4: dropped after
          // six tries, the file stayed "checking" for good): it waits for the connection and keeps
          // asking, at most a minute apart. Other reports go after MAX_REPORT_TRIES.
          if (event.kind !== "done" && attempt >= MAX_REPORT_TRIES) return;
          await sleep(Math.min(DONE_REPORT_CAP_MS, backoffMs(attempt)), lifetime.signal);
          if (event.kind === "done") await whenOnline();
        }
      }
    });
  }

  function reportProgress(entry: Entry): void {
    if (!entry.session) return;
    const at = now();
    if (entry.lastReportAt !== null && at - entry.lastReportAt < reportEveryMs) return;
    entry.lastReportAt = at;
    deliver(entry, {
      kind: "progress",
      fileId: entry.session.fileId,
      sent: entry.sent,
      total: entry.item.file.size,
    });
  }

  /** What has left the device of a piece Google hasn't confirmed yet; it was begun at `since`. */
  function reportStillGoing(entry: Entry, inFlight: number, since: number): void {
    if (!options.askAgain || !entry.session) return;
    const at = now();
    if (at - Math.max(entry.lastReportAt ?? 0, since) < STILL_GOING_EVERY_MS) return;
    entry.lastReportAt = at;
    const total = entry.item.file.size;
    // Never the whole file: that is Google's to say.
    const sent = Math.min(entry.sent + inFlight, total - 1);
    deliver(entry, { kind: "progress", fileId: entry.session.fileId, sent, total });
  }

  function fail(entry: Entry, reason: string, canRetry: boolean): void {
    entry.needsStatus = canRetry && entry.session !== null;
    setState(entry, { state: "failed", reason, canRetry });
    const fileId = entry.session?.fileId ?? entry.fileId;
    if (fileId) deliver(entry, { kind: "failed", fileId, reason });
    if (options.askAgain) entry.session = null;
    // An unattended upload finishes by itself (review 3, B1): a file that can be retried is,
    // a few times, minutes apart, before it waits for a person.
    const wait = canRetry ? AUTO_RETRY_MS[entry.autoRetries] : undefined;
    if (wait !== undefined) {
      entry.autoRetries += 1;
      const gen = entry.gen;
      setTimeout(() => {
        if (disposed || entry.gen !== gen || entry.state.state !== "failed") return;
        setState(entry, { state: "waiting" });
        queue.push(entry.item.key);
        pump();
      }, wait);
    }
  }

  /** Opens failed in a row, and until when new starts wait (the circuit, review 3, B1). */
  let openFailures = 0;
  let circuitTimer: ReturnType<typeof setTimeout> | null = null;
  function openFailed(): void {
    openFailures += 1;
    if (openFailures < CIRCUIT_AFTER) return;
    const wait = Math.min(CIRCUIT_CAP_MS, CIRCUIT_BASE_MS * 2 ** (openFailures - CIRCUIT_AFTER));
    if (circuitTimer) clearTimeout(circuitTimer);
    circuitTimer = setTimeout(() => {
      circuitTimer = null;
      pump();
    }, wait);
  }
  function openWorked(): void {
    openFailures = 0;
  }

  /**
   * Brings the file's MD5 up to `upTo` bytes (what Google confirmed): from the chunk just sent
   * where it covers the span, else read back from the file one chunk at a time. A run that has
   * been stopped (its `gen` is old) leaves the hash alone.
   */
  async function advanceHash(
    entry: Entry,
    gen: number,
    upTo: number,
    chunk: SentChunk | null,
  ): Promise<void> {
    if (entry.hash && upTo < entry.hashed) {
      // Google holds less than was hashed: start again from the first byte.
      entry.hash = new Md5();
      entry.hashed = 0;
    }
    while (entry.hash && entry.hashed < upTo) {
      const from = entry.hashed;
      let piece: Uint8Array;
      if (chunk && from >= chunk.start && from < chunk.start + chunk.bytes.length) {
        piece = chunk.bytes.subarray(
          from - chunk.start,
          Math.min(upTo, chunk.start + chunk.bytes.length) - chunk.start,
        );
      } else {
        const stop = Math.min(
          upTo,
          from + chunkBytes,
          chunk && chunk.start > from ? chunk.start : Number.POSITIVE_INFINITY,
        );
        try {
          piece = new Uint8Array(await entry.item.file.slice(from, stop).arrayBuffer());
        } catch {
          if (entry.gen === gen) entry.hash = null;
          return;
        }
        if (entry.gen !== gen || disposed) return;
        if (entry.hashed !== from || !entry.hash) continue;
        if (piece.length !== stop - from) {
          entry.hash = null;
          return;
        }
      }
      entry.hash.update(piece);
      entry.hashed = from + piece.length;
    }
  }

  async function put(
    url: string,
    contentRange: string,
    body: Blob | Uint8Array<ArrayBuffer> | null,
    signal: AbortSignal,
    onSent?: (bytes: number) => void,
  ): Promise<Answer> {
    // Each PUT has its own stop (review 3, BS2): a chunk that hangs is given up without stopping
    // the file, and answered as a dropped connection, so it is asked about and sent again.
    const own = new AbortController();
    const stop = () => own.abort();
    signal.addEventListener("abort", stop, { once: true });
    let stalled = false;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const arm = (ms: number) => {
      if (watchdog !== null) clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        stalled = true;
        own.abort();
      }, ms);
    };
    const size = body === null ? 0 : body instanceof Blob ? body.size : body.byteLength;
    try {
      let response: Response;
      if (options.sendChunk) {
        // Progress is visible: a minute with no byte leaving (or, once all have left, no answer).
        arm(STALL_MS);
        response = await options.sendChunk(url, { contentRange, body, signal: own.signal }, (n) => {
          arm(STALL_MS);
          onSent?.(n);
        });
      } else {
        arm(STALL_MS + (size / FLOOR_BYTES_PER_S) * 1000);
        response = await fetchImpl(url, {
          method: "PUT",
          headers: { "content-range": contentRange },
          body,
          signal: own.signal,
        });
      }
      return await readAnswer(response);
    } catch {
      return { kind: "transient", reason: stalled ? STALLED : DROPPED };
    } finally {
      if (watchdog !== null) clearTimeout(watchdog);
      signal.removeEventListener("abort", stop);
    }
  }

  /** One file's loop, from opening its session to Google's final answer. */
  async function run(entry: Entry, gen: number): Promise<void> {
    const controller = new AbortController();
    entry.controller = controller;
    const live = () => !disposed && entry.gen === gen;
    const total = entry.item.file.size;
    let tries = 0;
    let restarts = 0;
    let ask = entry.needsStatus;
    uploading(entry);

    for (;;) {
      if (!live()) return;

      if (!entry.session) {
        if (options.askAgain && !entry.opening) entry.reportSeq += 1;
        const opening = (entry.opening ??= Promise.resolve().then(() =>
          options.openSession(entry.item, { sessionGone: entry.sessionGone }),
        ));
        let opened: Awaited<typeof opening>;
        try {
          opened = await opening;
        } catch {
          if (entry.opening === opening) entry.opening = null;
          if (!live()) return;
          // Not the file's fault (review 3, B1): it waits again and the engine counts the failure;
          // enough in a row pause new starts behind one probe. Behind the others, so one file that
          // never gets an answer keeps nobody else waiting (v5.5).
          openFailed();
          setState(entry, { state: "waiting" });
          queue.push(entry.item.key);
          return;
        }
        if (entry.opening === opening) entry.opening = null;
        openWorked();
        // Cancelled and added again since: this answers the old try, and the new one asks for itself.
        if (entries.get(entry.item.key) !== entry) return;
        if ("refused" in opened) {
          // Final, even for a run that was paused meanwhile: no Google call, no report.
          forget(entry);
          setState(entry, { state: "refused", refused: opened.refused });
          return;
        }
        entry.sessionGone = false;
        if (!entry.session) {
          entry.session = opened;
          entry.fileId = opened.fileId;
          entry.sent = 0;
          entry.lastReportAt = null;
          // A run stopped while this was being opened (offline) asks Google first on resume, if
          // the session already held bytes (review 3, BS4).
          entry.needsStatus = opened.resumed === true;
        }
        // A session the module opened before: Google may already hold some or all of the file.
        ask = opened.resumed === true;
        continue;
      }

      const { sessionUrl } = entry.session;
      const start = entry.sent;
      const statusOnly = ask;
      let answer: Answer;
      /** The chunk's bytes, read once: sent to Google and fed to the hash. */
      let chunk: SentChunk | null = null;
      /** How long Google took over this chunk; null for a status question. */
      let took: number | null = null;
      if (statusOnly || start >= total) {
        answer = await put(sessionUrl, `bytes */${total}`, null, controller.signal);
      } else {
        const end = Math.min(start + entry.chunk, total);
        const blob = entry.item.file.slice(start, end);
        const began = now();
        // The slice goes as it is: the browser streams it from the file, with no copy in this page
        // and nothing read before it leaves (owner, 10 Dec 2026: the line is the only bottleneck).
        let toldAt = 0;
        const sending = put(
          sessionUrl,
          `bytes ${start}-${end - 1}/${total}`,
          blob,
          controller.signal,
          (bytes) => {
            if (!live()) return;
            const at = now();
            if (at - toldAt < IN_FLIGHT_EVERY_MS && bytes < end - start) return;
            toldAt = at;
            setState(entry, {
              state: "uploading",
              sent: entry.sent,
              total,
              inFlight: Math.min(bytes, end - start),
            });
            reportStillGoing(entry, Math.min(bytes, end - start), began);
          },
        );
        // Meanwhile the same bytes are read and hashed, so the line never waits on the MD5. If
        // Google keeps less than the whole chunk, the hash goes back to the chunk's start.
        let checkpoint: { hash: Md5; hashed: number } | null = null;
        if (entry.hash && entry.hashed === start) {
          checkpoint = { hash: entry.hash.clone(), hashed: start };
          try {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (entry.gen === gen && entry.hash && entry.hashed === start) {
              if (bytes.length === end - start) {
                entry.hash.update(bytes);
                entry.hashed = end;
                chunk = { start, bytes };
              } else {
                entry.hash = null;
              }
            }
          } catch {
            // Unreadable here: no MD5 for this file; the upload itself carries on.
            if (entry.gen === gen) entry.hash = null;
            checkpoint = null;
          }
        }
        answer = await sending;
        took = now() - began;
        const keptAll =
          answer.kind === "done" || (answer.kind === "incomplete" && answer.received >= end);
        if (checkpoint && !keptAll && entry.hash && entry.hashed === end) {
          entry.hash = checkpoint.hash;
          entry.hashed = checkpoint.hashed;
        }
      }
      if (!live()) return;
      ask = false;
      entry.needsStatus = false;

      switch (answer.kind) {
        case "incomplete": {
          entry.sent = Math.min(answer.received, total);
          await advanceHash(entry, gen, entry.sent, chunk);
          if (!live()) return;
          if (answer.received > start) {
            tries = 0;
            if (!statusOnly) confirmed(answer.received - start);
            if (took !== null && answer.received - start >= entry.chunk) {
              // The whole chunk in: a fast line gets bigger chunks, a slow one smaller.
              if (took < FAST_CHUNK_MS) entry.chunk = Math.min(maxChunkBytes, entry.chunk * 2);
              else if (took > SLOW_CHUNK_MS)
                entry.chunk = Math.max(MIN_CHUNK_BYTES, entry.chunk / 2);
            }
            uploading(entry);
            reportProgress(entry);
          } else if (statusOnly) {
            uploading(entry);
          } else {
            // Google took none of the chunk: counts as a try, then the chunk is sent again.
            tries += 1;
            if (tries >= MAX_CHUNK_TRIES) return fail(entry, "Google took none of the file", true);
            uploading(entry);
            await sleep(backoffMs(tries), controller.signal);
          }
          continue;
        }
        case "done": {
          if (!statusOnly) confirmed(total - start);
          entry.sent = total;
          const { fileId } = entry.session;
          await advanceHash(entry, gen, total, chunk);
          if (!live()) return;
          const inline = entry.hash && entry.hashed === total ? entry.hash.hex() : null;
          entry.hash = null;
          setState(entry, { state: "done", driveFileId: answer.driveFileId });
          // With `hashFile` the digest comes from its own reading of the file (review 3, B5): the
          // done report waits for it.
          const digest = entry.digest ?? Promise.resolve(inline);
          const { driveFileId, md5Checksum } = answer;
          // Until the server has heard, it still counts this file as uploading (plan C4).
          reportingDone += 1;
          void digest
            .catch(() => null)
            .then((localMd5) => {
              deliver(entry, { kind: "done", fileId, driveFileId, md5Checksum, localMd5 });
              return entry.reporting;
            })
            .finally(() => {
              reportingDone -= 1;
              pump();
            });
          return;
        }
        case "gone": {
          restarts += 1;
          entry.session = null;
          entry.sessionGone = true;
          entry.sent = 0;
          tries = 0;
          if (restarts > MAX_SESSION_RESTARTS) {
            return fail(entry, "Google kept losing the upload", true);
          }
          uploading(entry);
          continue;
        }
        case "transient": {
          // A failed status question is not a try: the chunk itself is sent next.
          if (statusOnly) continue;
          // The browser could not read the file itself (moved, or still copying from a camera
          // card; review 1, S11): no retry helps, the person must choose it again.
          if (answer.reason === DROPPED && !(await readable(entry.item.file, start))) {
            if (!live()) return;
            return fail(entry, "unreadable: the file could not be read", false);
          }
          tries += 1;
          // A chunk that failed: smaller ones from here, so a shaky line loses less each time.
          if (maxChunkBytes > chunkBytes) {
            entry.chunk = Math.max(
              MIN_CHUNK_BYTES,
              Math.floor(entry.chunk / 2 / CHUNK_QUANTUM) * CHUNK_QUANTUM,
            );
          }
          if (tries >= MAX_CHUNK_TRIES) return fail(entry, answer.reason, true);
          await sleep(backoffMs(tries), controller.signal);
          ask = true;
          continue;
        }
        case "fatal":
          return fail(entry, answer.reason, false);
      }
    }
  }

  /** Drops a file from the queue and the paused list (its run is over for good). */
  function forget(entry: Entry): void {
    const queued = queue.indexOf(entry.item.key);
    if (queued >= 0) queue.splice(queued, 1);
    const held = paused.indexOf(entry);
    if (held >= 0) paused.splice(held, 1);
  }

  function start(entry: Entry): void {
    entry.gen += 1;
    const gen = entry.gen;
    active.add(entry.item.key);
    run(entry, gen)
      .catch(() => {
        if (!disposed && entry.gen === gen) fail(entry, "The upload stopped unexpectedly", true);
      })
      .finally(() => {
        if (entry.gen === gen) {
          active.delete(entry.item.key);
          entry.controller = null;
        }
        pump();
      });
  }

  /** A file that needs more than one chunk: these keep to `concurrency`. */
  function isLarge(entry: Entry): boolean {
    return entry.item.file.size > chunkBytes;
  }

  /**
   * Starts waiting files, first in first out, while slots are free: at most `openNow` open in all
   * (sending, or done and still being reported) and at most `concurrency` large ones. A large file
   * at the head that must wait lets the small files behind it go first.
   */
  function pump(): void {
    if (disposed || pausedByPerson || !isOnline) return;
    if (openFailures >= CIRCUIT_AFTER) {
      // The circuit is open: nothing new until its wait is over, then one probe at a time.
      if (circuitTimer) return;
      if (active.size > 0) return;
      const probe = queue.shift();
      const entry = probe ? entries.get(probe) : undefined;
      if (entry) start(entry);
      return;
    }
    let large = 0;
    for (const key of active) {
      const entry = entries.get(key);
      if (entry && isLarge(entry)) large += 1;
    }
    let index = 0;
    while (index < queue.length && active.size + reportingDone < openNow) {
      const entry = entries.get(queue[index] as string);
      if (!entry) {
        queue.splice(index, 1);
        continue;
      }
      if (isLarge(entry) && large >= concurrency) {
        index += 1;
        continue;
      }
      queue.splice(index, 1);
      if (isLarge(entry)) large += 1;
      start(entry);
    }
  }

  function pauseWhy(): "offline" | "by_person" {
    return pausedByPerson ? "by_person" : "offline";
  }

  /** Stops every running file where it is; each asks Google where it stands on resume. */
  function halt(): void {
    for (const key of active) {
      const entry = entries.get(key);
      if (!entry) continue;
      entry.gen += 1;
      entry.controller?.abort();
      entry.controller = null;
      entry.needsStatus = entry.session !== null;
      paused.push(entry);
    }
    active.clear();
    refreshPaused();
  }

  function refreshPaused(): void {
    for (const entry of paused) {
      setState(entry, {
        state: "paused",
        sent: entry.sent,
        total: entry.item.file.size,
        why: pauseWhy(),
      });
    }
  }

  function carryOn(): void {
    if (disposed || pausedByPerson || !isOnline) return refreshPaused();
    const back = paused.splice(0);
    queue.unshift(...back.map((entry) => entry.item.key));
    pump();
  }

  const unsubscribe = online.subscribe((nowOnline) => {
    if (disposed || nowOnline === isOnline) return;
    isOnline = nowOnline;
    if (nowOnline) onlineWaiters.splice(0).forEach((resolve) => resolve());
    if (nowOnline) carryOn();
    else halt();
  });

  return {
    add(items) {
      if (disposed) return;
      for (const item of items) {
        const before = entries.get(item.key);
        if (before) {
          if (!ENDED.has(before.state.state)) continue;
          // An old try's own timers and answers stop with it.
          before.gen += 1;
          // So is its failure, if MaxOff hasn't been told of it yet: the file is on its way again.
          if (options.askAgain) before.reportSeq += 1;
        }
        const entry: Entry = {
          item,
          state: { state: "waiting" },
          session: null,
          opening: null,
          sent: 0,
          needsStatus: false,
          gen: 0,
          controller: null,
          lastReportAt: null,
          reportSeq: 0,
          reporting: Promise.resolve(),
          // With `hashFile` the file is hashed on its own, from the disk, as soon as it is added;
          // the engine then hashes nothing itself (review 3, B5).
          hash: options.hashFile ? null : new Md5(),
          hashed: 0,
          chunk: chunkBytes,
          sessionGone: false,
          fileId: null,
          autoRetries: 0,
          digest: options.hashFile ? options.hashFile(item.file).catch(() => null) : null,
        };
        entries.set(item.key, entry);
        queue.push(item.key);
        setState(entry, entry.state);
      }
      pump();
    },
    retry(key) {
      const entry = entries.get(key);
      if (disposed || !entry || entry.state.state !== "failed" || !entry.state.canRetry) return;
      setState(entry, { state: "waiting" });
      queue.push(key);
      pump();
    },
    cancel(key) {
      const entry = entries.get(key);
      if (disposed || !entry) return;
      if (entry.state.state === "done" || entry.state.state === "refused") return;
      entry.gen += 1;
      entry.controller?.abort();
      entry.controller = null;
      active.delete(key);
      forget(entry);
      setState(entry, { state: "refused", refused: "left_out" });
      pump();
    },
    pause() {
      if (disposed || pausedByPerson) return;
      pausedByPerson = true;
      halt();
    },
    resume() {
      if (disposed || !pausedByPerson) return;
      pausedByPerson = false;
      carryOn();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const key of active) {
        const entry = entries.get(key);
        if (!entry) continue;
        entry.gen += 1;
        entry.controller?.abort();
        entry.controller = null;
      }
      active.clear();
      queue.length = 0;
      lifetime.abort();
      if (circuitTimer) clearTimeout(circuitTimer);
      onlineWaiters.splice(0).forEach((resolve) => resolve());
      unsubscribe();
    },
    snapshot() {
      return new Map(Array.from(entries, ([key, entry]) => [key, entry.state]));
    },
  };
}
