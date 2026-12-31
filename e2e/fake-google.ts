/**
 * A fake Google for the upload flows (v4.5, security plan §7.3): the e2e server's Google calls come
 * here when `GOOGLE_API_ORIGIN_FOR_TESTS` names it (`src/core/drive/endpoints.ts`, a local run's
 * only), and so do the browser's resumable PUTs (the session address it hands out is its own). It
 * keeps everything in memory and answers as Google does, as far as MaxOff reads the answers:
 *
 * - `POST /token`: an access token for any refresh token or code (a code also gives a refresh
 *   token), with the permission its app has: a client id that starts with "own-" is the studio's
 *   own app, for the whole Drive (ADR-0020).
 * - `GET /drive/v3/about`: a 2 TB Drive, half used.
 * - `GET|POST /drive/v3/files/:id/permissions`, `DELETE …/permissions/:id`: a file's sharing, listed, added, ended.
 * - `POST /drive/v3/files` (a folder), `PATCH /drive/v3/files/:id`, `GET /drive/v3/files/:id`:
 *   folders and files by id, with their name and type; a removed id is 404, a trashed one says so.
 * - `POST /upload/drive/v3/files?uploadType=resumable`: a session on this server (Location).
 * - `GET /drive/v3/files?q=…`: a folder's files, by name, whole (every fact MaxOff asks for), or by a copy's
 *   marker; in pages.
 * - `GET /drive/v3/files/generateIds`, `POST /drive/v3/files/:id/copy` (v5.5): a file copied under the id
 *   chosen for it (409 when that is taken), as Google documents. A call with an API key and no account sees
 *   only what is open to anyone with its link: what `add` put there so, and the studio's own once shared so.
 * - `PUT` on a session: `Content-Range: bytes a-b/total` adds what the session lacks, never past a gap
 *   (308 with `Range` until complete, then 200 with id, size and md5Checksum); `bytes *\/total` asks
 *   where it stands. CORS lets the page read `Range` and the final answer.
 *
 * `/__fake/*` lets a spec look and steer: `state` (bytes received per session, and the bytes sent
 * twice), `add/:json` (a file or folder already there, as somebody put it there by hand; `owner: "other"`
 * makes it somebody else's, with `open`, `canCopy`, `canList`, `listed`, `mimeType`, `md5`, `key`), `change/:json`
 * (the same item, changed), `remove/:id`,
 * `trash/:id`, `daily-limit/on|off` (the next session opens are refused as Google's daily upload
 * limit), `drop/:n` (the next n chunk PUTs fail mid-file), `slow/:ms` (every Google call answers
 * after ms, as across a real network, so a file stays mid-upload; 0 turns it off),
 * `rate/:bytesPerSecond` (one shared line for every chunk PUT, to measure speed; 0 turns it off),
 * `forget-session/:name` (Google loses every open session of a file of that name, as it does after
 * a week; review 3, B6), `fail/:n` (the next n chunk PUTs answer 503), `copy-fault/:json` (v5.5: the next `times`
 * copies are refused with `status`, `reason` and `message`, or with `drop` made and never answered), `first/:names`
 * (every other copy waits for these, ten seconds at most), `used/:bytes`
 * (how full the Drive is), `damage/:name` (the next file of that name arrives with another checksum), `lag/{id, looks,
 * shows}` (a stranger's next lists of a folder that was just opened show only its first items), `reset`.
 *
 * Strict, as Google is (review 3): a chunk that is not the last must be a multiple of 256 KiB, the
 * `Content-Range` total must be the size the session was opened with, a chunk's body must be as
 * long as its range says, and no file finishes in a folder that is deleted or in the bin (a bin or
 * a delete reaches everything under it, as in Drive; a session opens in the bin, as Google allows,
 * and none in a deleted folder), and a folder is made only in one that is there.
 * Each refusal is a 400 (404 for the folder) and is counted in `state.violations`, so a spec can
 * prove the app never sent one. No copy of an upload's bytes is kept: each session's MD5 is fed as the bytes arrive.
 */
import { createHash, type Hash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Session = {
  id: string;
  name: string;
  /** What its upload said of it; a file put there by hand (`add`) has none. */
  description?: string;
  parents: string[];
  size: number;
  /** The MD5 of the bytes received so far, fed in order (no copy of the bytes is kept). */
  hash: Hash;
  received: number;
  twice: number;
  fileId: string | null;
};
type DriveFile = {
  id: string;
  name: string;
  description?: string;
  size: number;
  md5: string;
  parents: string[];
  trashed: boolean;
  /** Somebody else's file or folder (v5.5): what a pasted link leads to. The studio's own when left out. */
  owner?: "other";
  /** Anyone with its link may open it, with no account. */
  open?: boolean;
  canCopy?: boolean;
  /** False: an account that never opened it isn't shown it in its folder's list; asked for by its id, it is there. */
  listed?: boolean;
  /** False: its owner limited who sees what is in this folder; Google lists it as empty, with no error. */
  canList?: boolean;
  mimeType?: string;
  /** The resource key it needs. */
  key?: string;
  createdTime?: string;
  modifiedTime?: string;
  marker?: Record<string, string>;
  /** A folder that doesn't pass on who may see it (`inheritedPermissionsDisabled`). */
  limited?: boolean;
};
/** The next copies' answer: a refusal, or the work done and the line dropped. */
type CopyFault = {
  times: number;
  drop?: boolean;
  status?: number;
  reason?: string;
  message?: string;
};

// `node e2e/fake-google.ts` with FAKE_GOOGLE_PORT (playwright.config.ts passes it).
const port = Number(process.env.FAKE_GOOGLE_PORT);
if (!port) throw new Error("fake-google: FAKE_GOOGLE_PORT is needed");
const base = `http://127.0.0.1:${port}`;
let sessions = new Map<string, Session>();
let files = new Map<string, DriveFile>();
let removed = new Set<string>();
const permissionId = (type: string) => (type === "anyone" ? "anyoneWithLink" : `perm-${type}`);
/** Each file's sharing, as `permissions.create` set it (`state` shows it). */
let permissions = new Map<string, Array<{ type: string; role: string; discoverable: boolean }>>();
let dailyLimit = false;
let drops = 0;
/** The next n chunk PUTs answer 503 (`fail/:n`). */
let fails = 0;
/** v5.0 (owner 18 Dec): the next N file updates (trash, untrash, move) answer 500, as a Drive outage. */
let patchFails = 0;
let copyFault: CopyFault | null = null;
/** A folder that was just opened: a stranger's next `looks` lists of it show only its first `shows` items; so do an
 * account's in between, with `everyone`. */
type Lag = { id: string; looks: number; shows: number; everyone?: boolean; behind?: boolean };
let lag: Lag | null = null;
/** Copies made, in order, by name; ids handed out so far. */
let copied: string[] = [];
/** `first/:json`: every other copy waits until these are made, at most ten seconds from the first that waits. */
let first: { names: string[]; until: number } | null = null;
const theirTurn = () =>
  first === null ||
  first.names.every((name) => copied.includes(name)) ||
  performance.now() > first.until;
let idsGiven = 0;
let usedBytes = 1_000_000_000_000;
const LONG_AGO = "2026-12-01T04:00:00.000Z";
/** Sessions cancelled with a DELETE (Leave out while uploading), by name, and by their id. */
let cancelled: string[] = [];
let cancelledIds = new Set<string>();
/** Sessions (by name) whose status question answers "incomplete" even once finished: the race where
 * the last chunk lands while a cancel is on its way (the owner's re-walk, 19 Dec). */
let statusIncomplete = new Set<string>();
/** The next file of these names arrives damaged (`damage/:name`): Drive's checksum isn't the file's. */
let damaged = new Set<string>();
/** Requests Google itself would have refused (the strict rules above). */
let violations: string[] = [];
/** Which app each token call named, in order ("sign-in ‹client id›", "renewal ‹client id›"). */
let tokenCalls: string[] = [];
const KIB256 = 256 * 1024;
const FOLDER_MIME = "application/vnd.google-apps.folder";
/** Each chunk PUT's answer is held this long (`slow/:ms`). */
let slowMs = 0;
/** The uploader's line, shared by every PUT (`rate/:bytesPerSecond`; 0 = unlimited). */
let lineRate = 0;
let lineFreeAt = 0;

/** Waits as long as `bytes` take on the shared line after what is already on it. */
async function throughLine(bytes: number): Promise<void> {
  if (lineRate <= 0 || bytes === 0) return;
  // A line busy until a moment ago (a timer fires a little late) carries on from where it was, so
  // timer lateness never adds up; a line idle for longer starts again now.
  const at = performance.now();
  const start = at - lineFreeAt < 50 ? lineFreeAt : at;
  lineFreeAt = start + (bytes / lineRate) * 1000;
  await new Promise((resolve) => setTimeout(resolve, lineFreeAt - performance.now()));
}

function cors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "content-type, content-range, authorization, x-upload-content-type, x-upload-content-length",
  );
  res.setHeader("Access-Control-Expose-Headers", "Range, Location");
}

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/**
 * As in Drive, a bin or a delete takes everything under it: a file is "trashed" when it or any
 * folder above it is, and "gone" when it or any folder above it was removed.
 */
function standing(id: string): "ok" | "trashed" | "gone" {
  let trashed = false;
  let at: string | undefined = id;
  for (let depth = 0; at && depth < 32; depth += 1) {
    if (removed.has(at)) return "gone";
    if (at.startsWith("fake-root")) break;
    const file = files.get(at);
    if (!file) return "gone";
    trashed ||= file.trashed;
    at = file.parents[0];
  }
  return trashed ? "trashed" : "ok";
}

const isFolder = (file: DriveFile) =>
  file.mimeType === FOLDER_MIME || (!file.mimeType && file.id.startsWith("folder-"));

/**
 * Open to anyone with its link: somebody else's that was added as open, or the studio's own once it, or a folder
 * above it, is shared with anyone (a limited folder passes nothing on).
 */
function openToAll(file: DriveFile): boolean {
  if (file.owner === "other") return file.open === true;
  let at: string | undefined = file.id;
  for (let depth = 0; at && depth < 32; depth += 1) {
    if ((permissions.get(at) ?? []).some((one) => one.type === "anyone")) return true;
    if (files.get(at)?.limited) return false;
    at = files.get(at)?.parents[0];
  }
  return false;
}

/** Who asks: an account, or a stranger with an API key, who sees only what is open to anyone. */
function sees(req: IncomingMessage, file: DriveFile | undefined, byFolder = false): boolean {
  if (!file || standing(file.id) === "gone") return false;
  if (req.headers["x-goog-api-key"] !== undefined && !openToAll(file)) return false;
  const keys = String(req.headers["x-goog-drive-resource-keys"] ?? "").split(",");
  // Found in its folder, it is shown with the key it needs.
  return byFolder || !file.key || keys.includes(`${file.id}/${file.key}`);
}

/** A file as Google describes it, whole. What may be done with it is said of whoever asks: a stranger copies nothing. */
function described(file: DriveFile, stranger = false): Record<string, unknown> {
  const folder = isFolder(file);
  const doc = !folder && (file.mimeType ?? "").startsWith("application/vnd.google-apps.");
  return {
    id: file.id,
    name: file.name,
    ...(file.description ? { description: file.description } : {}),
    mimeType: folder ? FOLDER_MIME : (file.mimeType ?? "application/octet-stream"),
    // As Google: a folder has no size and no checksum of its own, nor has a Google document.
    ...(folder || doc ? {} : { size: String(file.size), md5Checksum: file.md5 }),
    parents: file.parents,
    trashed: standing(file.id) === "trashed",
    ownedByMe: file.owner !== "other",
    createdTime: file.createdTime ?? LONG_AGO,
    modifiedTime: file.modifiedTime ?? LONG_AGO,
    capabilities: {
      canCopy: !folder && !stranger && file.canCopy !== false,
      canListChildren: folder && file.canList !== false,
    },
    ...(file.key ? { resourceKey: file.key } : {}),
  };
}

const notFound = (res: ServerResponse, id: string) =>
  json(res, 404, {
    error: {
      code: 404,
      message: `File not found: ${id}.`,
      errors: [{ domain: "global", reason: "notFound", message: `File not found: ${id}.` }],
    },
  });

function finish(session: Session): DriveFile {
  for (const parent of session.parents) {
    if (!parent.startsWith("fake-root") && standing(parent) !== "ok") {
      violations.push(`${session.name} finished in a missing or binned folder ${parent}`);
    }
  }
  const file: DriveFile = {
    id: `fake-${session.id.slice(0, 12)}`,
    name: session.name,
    ...(session.description ? { description: session.description } : {}),
    size: session.received,
    md5: damaged.delete(session.name) ? "0".repeat(32) : session.hash.digest("hex"),
    parents: session.parents,
    trashed: false,
  };
  files.set(file.id, file);
  session.fileId = file.id;
  return file;
}

const server = createServer(async (req, res) => {
  cors(req, res);
  const url = new URL(req.url ?? "/", base);
  const path = url.pathname;
  if (req.method === "OPTIONS") return void res.writeHead(204).end();

  // --- the spec's controls ------------------------------------------------------------------
  if (path === "/__fake/health") return json(res, 200, { ok: true });
  if (path === "/__fake/reset") {
    sessions = new Map();
    files = new Map();
    removed = new Set();
    permissions = new Map();
    dailyLimit = false;
    drops = 0;
    fails = 0;
    patchFails = 0;
    copyFault = null;
    lag = null;
    copied = [];
    first = null;
    usedBytes = 1_000_000_000_000;
    cancelled = [];
    cancelledIds = new Set();
    statusIncomplete = new Set();
    damaged = new Set();
    violations = [];
    tokenCalls = [];
    slowMs = 0;
    lineRate = 0;
    lineFreeAt = 0;
    return json(res, 200, { ok: true });
  }
  if (path === "/__fake/state") {
    return json(res, 200, {
      violations,
      tokenCalls,
      cancelled,
      copied,
      sessions: [...sessions.values()].map((s) => ({
        name: s.name,
        size: s.size,
        received: s.received,
        twice: s.twice,
        done: s.fileId !== null,
      })),
      files: [...files.values()].map((f) => ({
        id: f.id,
        name: f.name,
        size: f.size,
        trashed: f.trashed,
        parents: f.parents,
        shared: permissions.get(f.id) ?? [],
        ...(f.owner ? { owner: f.owner } : {}),
        ...(standing(f.id) === "gone" ? { gone: true } : {}),
      })),
    });
  }
  const control =
    /^\/__fake\/(add|change|remove|trash|daily-limit|drop|slow|rate|forget-session|forget-finished|status-incomplete|damage|copy|copy-fault|first|lag|used|fail|patch-fail)\/(.+)$/.exec(
      path,
    );
  if (control) {
    const [, what, arg] = control;
    // A file or folder already there (JSON: id, name, size, parents), as an earlier upload left it.
    if (what === "add") {
      const file = JSON.parse(decodeURIComponent(arg!)) as Omit<DriveFile, "md5" | "trashed">;
      files.set(file.id, { md5: "", trashed: false, ...file });
    }
    if (what === "change") {
      const change = JSON.parse(decodeURIComponent(arg!)) as Partial<DriveFile> & { id: string };
      files.set(change.id, { ...files.get(change.id)!, ...change });
    }
    if (what === "copy-fault") copyFault = JSON.parse(decodeURIComponent(arg!)) as CopyFault;
    if (what === "first")
      first = { names: JSON.parse(decodeURIComponent(arg!)) as string[], until: Infinity };
    if (what === "lag") lag = JSON.parse(decodeURIComponent(arg!)) as Lag;
    if (what === "used") usedBytes = Number(arg);
    if (what === "remove") removed.add(arg!);
    if (what === "trash") {
      const file = files.get(arg!);
      if (file) file.trashed = true;
    }
    if (what === "daily-limit") dailyLimit = arg === "on";
    if (what === "drop") drops = Number(arg);
    if (what === "slow") slowMs = Number(arg);
    if (what === "rate") lineRate = Number(arg);
    if (what === "fail") fails = Number(arg);
    if (what === "patch-fail") patchFails = Number(arg);
    if (what === "status-incomplete") statusIncomplete.add(decodeURIComponent(arg!));
    if (what === "damage") damaged.add(decodeURIComponent(arg!));
    // A second file with the same name, size and folder (the "check Drive" case, 19 Dec).
    if (what === "copy") {
      const name = decodeURIComponent(arg!);
      const original = [...files.values()].find((file) => file.name === name);
      if (original) {
        const copy = {
          ...original,
          id: `copy-${randomUUID().slice(0, 12)}`,
          parents: [...original.parents],
        };
        files.set(copy.id, copy);
      }
    }
    // The owner's re-walk (19 Dec): Google forgets a session once it has finished.
    if (what === "forget-finished") {
      const name = decodeURIComponent(arg!);
      for (const [id, session] of sessions) {
        if (session.name === name && session.fileId) sessions.delete(id);
      }
    }
    if (what === "forget-session") {
      const name = decodeURIComponent(arg!);
      for (const [id, session] of sessions) {
        if (session.name === name && !session.fileId) sessions.delete(id);
      }
    }
    return json(res, 200, { ok: true });
  }

  // `slow/:ms`: every Google call answers that much later, as across a real network.
  if (slowMs > 0) await new Promise((resolve) => setTimeout(resolve, slowMs));

  // --- OAuth -----------------------------------------------------------------------------------
  if (path === "/token" && req.method === "POST") {
    const asked = new URLSearchParams((await body(req)).toString());
    const app = asked.get("client_id") ?? "";
    const signIn = asked.get("grant_type") === "authorization_code";
    tokenCalls.push(`${signIn ? "sign-in" : "renewal"} ${app}`);
    return json(res, 200, {
      access_token: `fake-access-${randomUUID()}`,
      expires_in: 3600,
      scope: `https://www.googleapis.com/auth/${app.startsWith("own-") ? "drive" : "drive.file"}`,
      ...(signIn ? { refresh_token: `fake-refresh-${randomUUID()}` } : {}),
    });
  }
  if (path === "/revoke") return json(res, 200, {});

  // --- Drive ------------------------------------------------------------------------------------
  if (path === "/drive/v3/about") {
    return json(res, 200, {
      user: { emailAddress: "test-drive@example.com", permissionId: "fake-account" },
      storageQuota: { limit: "2000000000000", usage: String(usedBytes) },
    });
  }
  // Ids for files about to be made (v5.5).
  if (path === "/drive/v3/files/generateIds") {
    const ids = Array.from({ length: Number(url.searchParams.get("count") ?? 10) }, () => {
      idsGiven += 1;
      return `1Made${String(idsGiven).padStart(12, "0")}${randomUUID().slice(0, 8)}`;
    });
    return json(res, 200, { ids });
  }
  // files.list by name in a folder (v5.0: a finished session's file, looked for by its name).
  if (path === "/drive/v3/files" && req.method === "GET") {
    const q = url.searchParams.get("q") ?? "";
    const name = /name = '((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    const parent = /'((?:[^'\\]|\\.)*)' in parents/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    const notTrashed = q.includes("trashed = false");
    const marker = /appProperties has \{ key='([^']+)' and value='([^']+)' \}/.exec(q);
    const holder = parent === undefined ? undefined : files.get(parent);
    // A stranger is told a closed folder isn't there; an account gets an empty list, with no error.
    if (holder && !sees(req, holder)) {
      return req.headers["x-goog-api-key"] !== undefined
        ? notFound(res, holder.id)
        : json(res, 200, { files: [] });
    }
    const stranger = req.headers["x-goog-api-key"] !== undefined;
    const late = lag !== null && lag.id === parent ? lag : null;
    if (late && stranger) {
      late.behind = late.looks > 0;
      late.looks -= 1;
    }
    const lags = late?.behind === true && (stranger || late.everyone === true);
    const all =
      holder?.canList === false
        ? []
        : [...files.values()].filter(
            (file) =>
              (name === undefined || file.name === name) &&
              (parent === undefined || file.parents.includes(parent)) &&
              (!notTrashed || !file.trashed) &&
              (!marker || file.marker?.[marker[1]!] === marker[2]) &&
              !removed.has(file.id) &&
              sees(req, file, true) &&
              (stranger || file.listed !== false),
          );
    const found = lags ? all.slice(0, late.shows) : all;
    const from = Number(url.searchParams.get("pageToken") ?? 0);
    const size = Number(url.searchParams.get("pageSize") ?? 100);
    return json(res, 200, {
      files: found.slice(from, from + size).map((file) => described(file, stranger)),
      ...(from + size < found.length ? { nextPageToken: String(from + size) } : {}),
    });
  }
  if (path === "/drive/v3/files" && req.method === "POST") {
    const meta = JSON.parse((await body(req)).toString() || "{}") as {
      id?: string;
      name?: string;
      parents?: string[];
      appProperties?: Record<string, string>;
    };
    for (const parent of meta.parents ?? []) {
      if (!parent.startsWith("fake-root") && standing(parent) === "gone") {
        // Google's own answer, not the app's mistake: the app makes the missing folder again (R3).
        return json(res, 404, { error: { code: 404, message: `File not found: ${parent}` } });
      }
    }
    if (meta.id && files.has(meta.id)) {
      return json(res, 409, {
        error: { code: 409, message: "A file already exists with the provided ID." },
      });
    }
    const file: DriveFile = {
      id: meta.id ?? `folder-${randomUUID().slice(0, 12)}`,
      mimeType: FOLDER_MIME,
      marker: meta.appProperties ?? {},
      name: meta.name ?? "",
      size: 0,
      md5: "",
      parents: meta.parents ?? [],
      trashed: false,
    };
    files.set(file.id, file);
    return json(res, 200, { id: file.id });
  }
  // A copy on Google's side (v5.5): under the id chosen for it, into the folder named.
  const copyOf = /^\/drive\/v3\/files\/([^/]+)\/copy$/.exec(path);
  if (copyOf && req.method === "POST") {
    const source = files.get(decodeURIComponent(copyOf[1]!));
    const meta = JSON.parse((await body(req)).toString() || "{}") as {
      id?: string;
      name?: string;
      description?: string;
      parents?: string[];
      appProperties?: Record<string, string>;
    };
    const parent = meta.parents?.[0] ?? "";
    const refuse = (status: number, reason: string, message: string) =>
      json(res, status, {
        error: { code: status, message, errors: [{ domain: "global", reason, message }] },
      });
    if (!source || !sees(req, source)) return notFound(res, decodeURIComponent(copyOf[1]!));
    if (!parent) violations.push(`a copy of ${source.name} names no folder`);
    if (standing(parent) === "gone") return notFound(res, parent);
    if (meta.id && files.has(meta.id)) {
      return refuse(409, "conflict", "A file already exists with the provided ID.");
    }
    const doc = (source.mimeType ?? "").startsWith("application/vnd.google-apps.");
    if (meta.id && doc) {
      return refuse(400, "invalid", "Generated IDs are not supported for Docs Editors formats.");
    }
    if (isFolder(source) || source.canCopy === false) {
      return refuse(403, "cannotCopyFile", "This file cannot be copied by the user.");
    }
    const fault = copyFault && copyFault.times > 0 ? copyFault : null;
    if (fault) fault.times -= 1;
    if (fault && !fault.drop) {
      return refuse(fault.status ?? 500, fault.reason ?? "", fault.message ?? "Backend Error");
    }
    const made: DriveFile = {
      id: meta.id ?? `1Doc${randomUUID().slice(0, 12)}`,
      name: meta.name ?? source.name,
      // A copy keeps its source's words unless it is given its own.
      ...((meta.description ?? source.description)
        ? { description: meta.description ?? source.description }
        : {}),
      size: source.size,
      md5: source.md5,
      ...(source.mimeType ? { mimeType: source.mimeType } : {}),
      parents: [parent],
      trashed: false,
      marker: meta.appProperties ?? {},
    };
    if (first && !first.names.includes(made.name)) {
      if (first.until === Infinity) first.until = performance.now() + 10_000;
      while (!theirTurn()) await new Promise((resolve) => setTimeout(resolve, 20));
    }
    files.set(made.id, made);
    copied.push(made.name);
    // The line drops once the work is done: the app never hears that it was.
    if (fault) return void req.socket.destroy();
    return json(res, 200, described(made));
  }
  // Sharing ended: "anyoneWithLink" is Google's own id for it.
  const ended = /^\/drive\/v3\/files\/([^/]+)\/permissions\/([^/]+)$/.exec(path);
  if (ended && req.method === "DELETE") {
    const id = decodeURIComponent(ended[1]!);
    const list = permissions.get(id) ?? [];
    const left = list.filter((one) => permissionId(one.type) !== ended[2]);
    if (left.length === list.length)
      return json(res, 404, { error: { code: 404, message: "Permission not found" } });
    permissions.set(id, left);
    return res.writeHead(204).end();
  }
  // Sharing (owner, 10 Dec 2026): a file's permissions, listed and added.
  const perms = /^\/drive\/v3\/files\/([^/]+)\/permissions$/.exec(path);
  if (perms) {
    const id = decodeURIComponent(perms[1]!);
    if (!files.has(id) && !id.startsWith("fake-root"))
      return json(res, 404, { error: { code: 404, message: "File not found" } });
    const list = permissions.get(id) ?? [];
    if (req.method === "POST") {
      const asked = JSON.parse((await body(req)).toString() || "{}") as {
        type?: string;
        role?: string;
        allowFileDiscovery?: boolean;
      };
      list.push({
        type: asked.type ?? "",
        role: asked.role ?? "",
        discoverable: asked.allowFileDiscovery !== false,
      });
      permissions.set(id, list);
      return json(res, 200, { id: permissionId(asked.type ?? "") });
    }
    return json(res, 200, {
      permissions: list.map(({ type, role }) => ({ id: permissionId(type), type, role })),
    });
  }
  const one = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
  if (one) {
    const id = decodeURIComponent(one[1]!);
    if (req.method === "PATCH") {
      // As Google's files.update: a rename, the trash (v5.0 Leave out / Put back) and a move
      // (addParents / removeParents, v5.0 "Earlier versions"); `patch-fail/:n` answers 500.
      const change = JSON.parse((await body(req)).toString() || "{}") as {
        name?: string;
        trashed?: boolean;
        inheritedPermissionsDisabled?: boolean;
      };
      if (patchFails > 0) {
        patchFails -= 1;
        return json(res, 500, { error: { code: 500, message: "Backend Error" } });
      }
      const file = files.get(id);
      if (file) {
        if (typeof change.name === "string") file.name = change.name;
        if (typeof change.trashed === "boolean") file.trashed = change.trashed;
        if (change.inheritedPermissionsDisabled) file.limited = true;
        const add = url.searchParams.get("addParents");
        const drop = url.searchParams.get("removeParents");
        if (add || drop) {
          // As Google: a parent the file already has is not added twice.
          const kept = file.parents.filter((p) => p !== drop);
          file.parents = add && !kept.includes(add) ? [...kept, add] : kept;
        }
      }
      return json(res, 200, { id });
    }
    // The studio's top folder (connectFakeDrive's "fake-root"): there unless a spec removed it.
    if (id.startsWith("fake-root") && !removed.has(id)) {
      const mimeType = FOLDER_MIME;
      return json(res, 200, { id, name: "MaxOff", mimeType, parents: [], trashed: false });
    }
    const file = files.get(id);
    return file && sees(req, file)
      ? json(res, 200, described(file, req.headers["x-goog-api-key"] !== undefined))
      : notFound(res, id);
  }

  // --- resumable uploads ----------------------------------------------------------------------
  if (path === "/upload/drive/v3/files" && req.method === "POST") {
    const meta = JSON.parse((await body(req)).toString() || "{}") as {
      name?: string;
      description?: string;
      parents?: string[];
    };
    if (dailyLimit) {
      // As Google answers it: undocumented, and told apart only by these words (core/drive/refusals.ts).
      const message = "User rate limit exceeded.";
      const reason = "userRateLimitExceeded";
      return json(res, 403, {
        error: { code: 403, message, errors: [{ domain: "usageLimits", reason, message }] },
      });
    }
    // As Google: no session in a deleted folder (404); one in the bin opens (a file finished
    // there is the violation, below: Google empties the bin after 30 days).
    for (const parent of meta.parents ?? []) {
      if (!parent.startsWith("fake-root") && standing(parent) === "gone") {
        return json(res, 404, { error: { code: 404, message: `File not found: ${parent}` } });
      }
    }
    const session: Session = {
      id: randomUUID(),
      name: meta.name ?? "",
      ...(meta.description ? { description: meta.description } : {}),
      parents: meta.parents ?? [],
      size: Number(req.headers["x-upload-content-length"] ?? 0),
      hash: createHash("md5"),
      received: 0,
      twice: 0,
      fileId: null,
    };
    sessions.set(session.id, session);
    res.writeHead(200, {
      Location: `${base}/upload/drive/v3/files?uploadType=resumable&upload_id=${session.id}`,
    });
    return void res.end();
  }
  // v5.0 Leave out while uploading (owner 18 Dec): a DELETE cancels the session; Google answers 499.
  if (path === "/upload/drive/v3/files" && req.method === "DELETE") {
    const id = url.searchParams.get("upload_id") ?? "";
    const session = sessions.get(id);
    if (!session) return json(res, 404, { error: { code: 404, message: "Session gone" } });
    sessions.delete(id);
    cancelled.push(session.name);
    cancelledIds.add(id);
    return void res.writeHead(499).end();
  }
  if (path === "/upload/drive/v3/files" && req.method === "PUT") {
    const uploadId = url.searchParams.get("upload_id") ?? "";
    const session = sessions.get(uploadId);
    // One that was cancelled still says so when it is asked again.
    const gone = () =>
      cancelledIds.has(uploadId)
        ? void res.writeHead(499).end()
        : json(res, 404, { error: { code: 404, message: "Session gone" } });
    if (!session) return gone();
    const range = String(req.headers["content-range"] ?? "");
    const answerStatus = () => {
      // Read after a wait: cancelled meanwhile, or `reset` by the next test, whose files and
      // sessions a request left over from the one before never touches.
      if (!sessions.has(uploadId)) return gone();
      if (session.fileId && statusIncomplete.has(session.name)) {
        res.writeHead(308, { Range: `bytes=0-${session.size - 2}` });
        return void res.end();
      }
      if (session.fileId) {
        const file = files.get(session.fileId)!;
        return json(res, 200, { id: file.id, size: String(file.size), md5Checksum: file.md5 });
      }
      if (session.received === 0) return void res.writeHead(308).end();
      res.writeHead(308, { Range: `bytes=0-${session.received - 1}` });
      return void res.end();
    };
    if (range.startsWith("bytes */")) {
      await body(req);
      return answerStatus();
    }
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
    if (!match) {
      await body(req);
      return json(res, 400, { error: { message: "bad Content-Range" } });
    }
    const start = Number(match[1]);
    const last = Number(match[2]);
    const total = Number(match[3]);
    const strict =
      total !== session.size
        ? `Content-Range total ${total} is not the session's ${session.size}`
        : last + 1 < total && (last + 1 - start) % KIB256 !== 0
          ? `a chunk of ${last + 1 - start} bytes that is not the last and not a multiple of 256 KiB`
          : last < start || last >= total
            ? `a bad range ${range}`
            : null;
    if (strict) {
      await body(req);
      violations.push(strict);
      return json(res, 400, { error: { code: 400, message: strict } });
    }
    if (fails > 0) {
      fails -= 1;
      await body(req);
      return json(res, 503, { error: { code: 503, message: "Backend Error" } });
    }
    if (drops > 0) {
      drops -= 1;
      // A connection lost mid-file: the bytes never arrive.
      return void req.socket.destroy();
    }
    let arrived = 0;
    if (start < session.received) session.twice += session.received - start;
    // The bytes cross the line as they arrive (`rate/:bytesPerSecond`), and Google keeps what
    // arrived, as a real resumable session does when a PUT is cut off: each at its own place in the
    // file, so the last of a cut-off PUT, arriving beside the next one, is not counted twice.
    try {
      for await (const piece of req) {
        const bytes = piece as Buffer;
        await throughLine(bytes.length);
        const from = start + arrived;
        arrived += bytes.length;
        if (from <= session.received && start + arrived > session.received) {
          const fresh = bytes.subarray(session.received - from);
          session.hash.update(fresh);
          session.received += fresh.length;
        }
      }
    } catch {
      return; // The page went away mid-chunk: nobody to answer.
    }
    if (arrived !== last + 1 - start) {
      violations.push(`a body of ${arrived} bytes for the range ${range}`);
      return json(res, 400, { error: { code: 400, message: "Body length does not match" } });
    }
    // Cancelled while its last bytes were on the line (or already in this server's buffer, the page
    // long gone): as at Google, a cancelled session never becomes a file.
    if (!sessions.has(uploadId)) return gone();
    if (session.received >= session.size && !session.fileId) finish(session);
    return answerStatus();
  }

  return json(res, 404, { error: { message: `fake Google has no ${req.method} ${path}` } });
});

server.listen(port, "127.0.0.1");
