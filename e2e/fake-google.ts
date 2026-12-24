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
 * - `GET|POST /drive/v3/files/:id/permissions`: a file's sharing, listed and added.
 * - `POST /drive/v3/files` (a folder), `PATCH /drive/v3/files/:id`, `GET /drive/v3/files/:id`:
 *   folders and files by id, with their name and type; a removed id is 404, a trashed one says so.
 * - `POST /upload/drive/v3/files?uploadType=resumable`: a session on this server (Location).
 * - `PUT` on a session: `Content-Range: bytes a-b/total` adds what the session lacks, never past a gap
 *   (308 with `Range` until complete, then 200 with id, size and md5Checksum); `bytes *\/total` asks
 *   where it stands. CORS lets the page read `Range` and the final answer.
 *
 * `/__fake/*` lets a spec look and steer: `state` (bytes received per session, and the bytes sent
 * twice), `add/:json` (a file or folder already there, as somebody put it there by hand), `remove/:id`,
 * `trash/:id`, `daily-limit/on|off` (the next session opens are refused as Google's daily upload
 * limit), `drop/:n` (the next n chunk PUTs fail mid-file), `slow/:ms` (every Google call answers
 * after ms, as across a real network, so a file stays mid-upload; 0 turns it off),
 * `rate/:bytesPerSecond` (one shared line for every chunk PUT, to measure speed; 0 turns it off),
 * `forget-session/:name` (Google loses every open session of a file of that name, as it does after
 * a week; review 3, B6), `fail/:n` (the next n chunk PUTs answer 503), `damage/:name` (the next file
 * of that name arrives with another checksum), `reset`.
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
};

// `node e2e/fake-google.ts` with FAKE_GOOGLE_PORT (playwright.config.ts passes it).
const port = Number(process.env.FAKE_GOOGLE_PORT);
if (!port) throw new Error("fake-google: FAKE_GOOGLE_PORT is needed");
const base = `http://127.0.0.1:${port}`;
let sessions = new Map<string, Session>();
let files = new Map<string, DriveFile>();
let removed = new Set<string>();
/** Each file's sharing, as `permissions.create` set it (`state` shows it). */
let permissions = new Map<string, Array<{ type: string; role: string; discoverable: boolean }>>();
let dailyLimit = false;
let drops = 0;
/** The next n chunk PUTs answer 503 (`fail/:n`). */
let fails = 0;
/** v5.0 (owner 18 Dec): the next N file updates (trash, untrash, move) answer 500, as a Drive outage. */
let patchFails = 0;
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
      })),
    });
  }
  const control =
    /^\/__fake\/(add|remove|trash|daily-limit|drop|slow|rate|forget-session|forget-finished|status-incomplete|damage|copy|fail|patch-fail)\/(.+)$/.exec(
      path,
    );
  if (control) {
    const [, what, arg] = control;
    // A file or folder already there (JSON: id, name, size, parents), as an earlier upload left it.
    if (what === "add") {
      const file = JSON.parse(decodeURIComponent(arg!)) as Omit<DriveFile, "md5" | "trashed">;
      files.set(file.id, { ...file, md5: "", trashed: false });
    }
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
      storageQuota: { limit: "2000000000000", usage: "1000000000000" },
    });
  }
  // files.list by name in a folder (v5.0: a finished session's file, looked for by its name).
  if (path === "/drive/v3/files" && req.method === "GET") {
    const q = url.searchParams.get("q") ?? "";
    const name = /name = '((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    const parent = /'((?:[^'\\]|\\.)*)' in parents/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    const notTrashed = q.includes("trashed = false");
    const found = [...files.values()].filter(
      (file) =>
        (name === undefined || file.name === name) &&
        (parent === undefined || file.parents.includes(parent)) &&
        (!notTrashed || !file.trashed) &&
        !removed.has(file.id),
    );
    return json(res, 200, {
      files: found.map((file) => ({
        id: file.id,
        size: String(file.size),
        ...(file.description ? { description: file.description } : {}),
      })),
    });
  }
  if (path === "/drive/v3/files" && req.method === "POST") {
    const meta = JSON.parse((await body(req)).toString() || "{}") as {
      name?: string;
      parents?: string[];
    };
    for (const parent of meta.parents ?? []) {
      if (!parent.startsWith("fake-root") && standing(parent) === "gone") {
        // Google's own answer, not the app's mistake: the app makes the missing folder again (R3).
        return json(res, 404, { error: { code: 404, message: `File not found: ${parent}` } });
      }
    }
    const file: DriveFile = {
      id: `folder-${randomUUID().slice(0, 12)}`,
      name: meta.name ?? "",
      size: 0,
      md5: "",
      parents: meta.parents ?? [],
      trashed: false,
    };
    files.set(file.id, file);
    return json(res, 200, { id: file.id });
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
      return json(res, 200, { id: `perm-${list.length}` });
    }
    return json(res, 200, { permissions: list.map(({ type, role }) => ({ type, role })) });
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
      };
      if (patchFails > 0) {
        patchFails -= 1;
        return json(res, 500, { error: { code: 500, message: "Backend Error" } });
      }
      const file = files.get(id);
      if (file) {
        if (typeof change.name === "string") file.name = change.name;
        if (typeof change.trashed === "boolean") file.trashed = change.trashed;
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
    const where = standing(id);
    if (!file || where === "gone")
      return json(res, 404, { error: { code: 404, message: "File not found" } });
    // As Google: a folder has no size and no checksum of its own.
    const folder = id.startsWith("folder-");
    return json(res, 200, {
      id,
      name: file.name,
      mimeType: folder ? FOLDER_MIME : "application/octet-stream",
      ...(folder ? {} : { size: String(file.size), md5Checksum: file.md5 }),
      parents: file.parents,
      trashed: where === "trashed",
    });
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
