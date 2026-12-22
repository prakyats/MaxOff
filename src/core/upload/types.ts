/**
 * The browser upload engine's contract (shared: v4.5 upload links, v5.0 hand-ins). The engine sends
 * files straight to Google Drive through resumable sessions the server opens
 * (`core/drive/resumable.ts`): it never sees a Drive credential and never sends bytes to MaxOff.
 * It knows nothing about links, tasks or versions: a module plugs in through `openSession`
 * (ask its own server action for a session for this file) and `report` (tell its own server what
 * happened), and draws its own screen from the engine's events.
 *
 * The engine: sends each file in chunks (a multiple of 256 KiB, Google's rule), two files at a
 * time; resumes a chunk from Google's `Range` answer; after a dropped connection, a reload or a
 * screen lock it asks Google how much arrived and sends only the rest; pauses while the browser is
 * offline and carries on when it is back; retries a failed chunk with backoff, and gives up on a
 * file only after its retries (the file is then `failed` and can be retried by hand).
 */

/** One file the person chose. `key` is the engine's own id for it, stable across a resume. */
export type UploadItem = {
  key: string;
  file: Blob & { name: string; type: string; size: number };
  /** The folder path inside what the person chose ("Day 1/CAM A"), or "" for a loose file. */
  relativePath: string;
};

/** What the module's server action gives back for one file. */
export type OpenedSession = {
  /** Google's session address (a credential for this one file: never logged). */
  sessionUrl: string;
  /** The module's own id for the file's row, passed back in every `report`. */
  fileId: string;
  /**
   * True when this is a session the module opened before (the same file after a reload or on
   * another visit): the engine first asks Google how much arrived and sends only the rest.
   */
  resumed?: boolean;
};

/** Why the module refused to open a session; shown on the file's row, never retried. */
export type SessionRefusal = {
  refused:
    | "too_big"
    | "type_not_allowed"
    | "empty"
    | "bad_name"
    | "stopped"
    | "limit"
    | "no_space"
    /** The same path, name and size is already in Drive from this sender (plan B4): "Already added". */
    | "already_sent"
    /** Stopped by the person while it was on its way (v5.0 Leave out, owner 18 Dec 2026). */
    | "left_out";
};

/** Asks the module's server for a session for this file (or the module's refusal). */
export type OpenSession = (
  item: UploadItem,
  /**
   * `sessionGone`: Google no longer has the session the module handed out (404, 410, or 499 once it
   * was cancelled), so a new one is needed, never that one again (review 1, S12).
   */
  context?: { sessionGone: boolean },
) => Promise<OpenedSession | SessionRefusal>;

/** Tells the module's server what happened to a file; awaited, retried by the engine on failure. */
export type Report = (
  event:
    | { kind: "progress"; fileId: string; sent: number; total: number }
    | {
        kind: "done";
        fileId: string;
        /** Google's id for the finished file, and its checksum when Google gives one. */
        driveFileId: string;
        md5Checksum: string | null;
        /**
         * The MD5 the engine computed from the file's own bytes (lower-case hex), for the server's
         * damaged-transfer check against Google's `md5Checksum` (plan F1/F2). Null only when it
         * could not be computed (the file could not be read back).
         */
        localMd5: string | null;
      }
    | { kind: "failed"; fileId: string; reason: string },
) => Promise<void>;

export type ItemState =
  | { state: "waiting" }
  | {
      state: "uploading";
      sent: number;
      total: number;
      /**
       * Bytes of the chunk now on its way that have left this device but Google has not yet
       * confirmed (review 3, BS3). For the screen only: never counted as sent, and only told when
       * `sendChunk` can see them.
       */
      inFlight?: number;
    }
  | { state: "paused"; sent: number; total: number; why: "offline" | "by_person" }
  | { state: "done"; driveFileId: string }
  | { state: "failed"; reason: string; canRetry: boolean }
  | { state: "refused"; refused: SessionRefusal["refused"] };

/** One PUT to Google's session address; `onSent` is told the bytes of `body` that have left. */
export type SendChunk = (
  url: string,
  request: {
    contentRange: string;
    body: Blob | Uint8Array<ArrayBuffer> | null;
    signal: AbortSignal;
  },
  onSent: (bytes: number) => void,
) => Promise<Response>;

export type EngineOptions = {
  openSession: OpenSession;
  report: Report;
  /** Called on every change, for the screen; never awaited. */
  onChange: (key: string, state: ItemState) => void;
  /** Bytes per chunk to start with; rounded down to a multiple of 256 KiB. Default 8 MiB. */
  chunkBytes?: number;
  /**
   * The largest chunk a file grows to on a fast, clean line (owner, 10 Dec 2026: the line must be
   * the only bottleneck; each chunk waits for Google's answer before the next, so a bigger chunk
   * wastes less of the line). A chunk Google takes in under 8 s doubles, one over 20 s or one that
   * fails halves (never below 1 MiB). Default `chunkBytes`: fixed.
   */
  maxChunkBytes?: number;
  /** Large files (more than one chunk) sent at once. Default 2. */
  concurrency?: number;
  /**
   * Files open at once in all: sending, or done and still being reported to the server. Small
   * files (one chunk) fill the slots large ones leave, so a folder of many small files is not held
   * to two at a time by per-file overhead (v4.5 walk, F1). Default 6, the server's limit per
   * uploader (plan C4).
   */
  maxOpen?: number;
  /**
   * The most files open at once when more help (owner, 10 Dec 2026): every 4 s, while files wait,
   * the engine compares the bytes Google confirmed with the 4 s before and opens one more slot
   * while that holds or rises, one fewer when it falls by 15 %, never below `maxOpen`. Default
   * `maxOpen`: fixed.
   */
  openCap?: number;
  /**
   * Hashes a file on its own, off the page's thread and straight from the disk (review 3, B5:
   * `createFileHasher`). The engine then hashes nothing itself, a resumed file sends at once, and
   * the done report waits for this digest. Without it, the engine hashes each chunk as it goes.
   */
  hashFile?: (file: Blob) => Promise<string | null>;
  /**
   * Sends one chunk's PUT and tells, as it goes, how many of its bytes have left this device
   * (review 3, BS2: `xhrSendChunk`, from XMLHttpRequest's upload progress). The row then moves
   * inside a chunk, and a chunk that sends nothing for a minute is given up and sent again.
   * Without it the engine uses `fetchImpl`, sees no progress, and gives a chunk a minute plus
   * 16 KiB a second.
   */
  sendChunk?: SendChunk;
  /**
   * A file sent again after it failed, by itself or by hand, asks the module for its session again
   * (v5.5): the module's server then knows it is on its way, which is what Mark done waits for, and
   * hands back the session it had. Default false: the file carries on without a word to the server.
   */
  askAgain?: boolean;
  /** How often to `report` progress for one file, at most, in ms. Default 5000. */
  reportEveryMs?: number;
  /** Injected for tests: the network, the clock, the online state. */
  fetchImpl?: typeof fetch;
  now?: () => number;
  online?: { isOnline(): boolean; subscribe(onChange: (online: boolean) => void): () => void };
};

export type UploadEngine = {
  /**
   * Adds files; they start as soon as a slot is free. A file already on its way is left alone; one
   * that ended (refused, failed, done) starts from the beginning, with the file given now.
   */
  add(items: readonly UploadItem[]): void;
  /** Retries a failed file (a new session if Google forgot the old one). */
  retry(key: string): void;
  /** Pauses everything (the person's choice) or resumes it. */
  pause(): void;
  resume(): void;
  /**
   * Stops one file for good (v5.0 Leave out, owner 18 Dec 2026): nothing more is sent, it never
   * opens a new session, and it reads as refused (`left_out`). A file already done is left as it is.
   */
  cancel(key: string): void;
  /** Stops sending; what Google holds stays (the session can be resumed until Google drops it). */
  dispose(): void;
  /** The current state of every file. */
  snapshot(): ReadonlyMap<string, ItemState>;
};
