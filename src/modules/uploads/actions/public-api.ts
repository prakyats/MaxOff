import "server-only";

import type { ServiceSupabase } from "@/core/db/service";
import { DriveApiError, type Fetch } from "@/core/drive/google";
import { type FileSeen, UploadPolicyError } from "@/core/drive/resumable";
import { DriveBusyError, refreshDriveQuota } from "@/core/drive/server";
import {
  driveFilesSeen,
  DriveUnavailableError,
  forgetFolderChecks,
  openUploadSession,
  unsealSession,
} from "@/core/drive/upload-session";
import { AppError, fail, ok, type Result, toAppError } from "@/core/errors";
import { sameOrigin } from "@/core/http/origin";
import { SECURITY_HEADERS, UPLOAD_API_ROUTE_HEADERS } from "@/core/http/response-headers";
import { canBeSaved } from "@/core/lib/savable-text";
import { dispatchPushSoon } from "@/core/notifications/push/dispatch";
import { captureException } from "@/core/observability/capture";
import { type Clock, systemClock, todayIST } from "@/core/time";

import {
  BAD_LINK_MESSAGE,
  hasNul,
  NUL_MESSAGE,
  cleanIp,
  rateNetwork,
  type DoneAnswer,
  doneBodySchema,
  type FailedAnswer,
  failedBodySchema,
  isDailyUploadLimit,
  type ProgressAnswer,
  progressBodySchema,
  type RegisterAnswer,
  registerBodySchema,
  type ResolveAnswer,
  resolveBodySchema,
  type DeclareAnswer,
  type SaidDoneAnswer,
  saidDoneBodySchema,
  declareBodySchema,
  secondsUntil,
  type StartAnswer,
  startBodySchema,
  UPLOAD_API_MAX_BODY_BYTES,
} from "../domain/api";
import {
  deviceKeyHash,
  isTokenShaped,
  rateKeyHash,
  tokenFromBody,
  withoutToken,
  tokenHash,
} from "../domain/token";
import { readLinkKey } from "../data/link-key";
import { serviceClient, type StartRow, uploadService, type UploadService } from "../data/service";
import { hasSession, verifyFinished } from "./verify";

/**
 * The upload page's public API (v4.5, WORKFLOWS §5B.2; security plan A, B, C, F, J), behind the
 * route handlers `src/app/api/upload/<endpoint>/route.ts`. `/api/*` is public in the proxy, so
 * each call authenticates itself by the link's token, sent as `token` in the JSON body (never
 * <token>` and never in a URL (plan A8); no MaxOff session or cookie is read (plan B5, J7).
 *
 * The order of every call: same origin, JSON of at most 64 KB (C7), the network's bad-link block
 * (C1), link opens for `resolve` (C2), the token's shape, the body (zod), then the service-role
 * function, which checks the link is alive itself (A5). Any bad, unknown, stopped or unsealed link
 * gets **one** answer, byte for byte (A6), and counts as a bad-link attempt for the network.
 *
 * Never logged: the token, the device key, the session address, the IP (the network is counted
 * under an HMAC of it). An unexpected error goes to Sentry through the scrubber, and the log
 * line holds only its event id.
 */

/**
 * Plan J: on every answer: the app's security headers with the upload API's own on top (the same
 * list `next.config.ts` sets for `/api/upload/*`; the last one of a name wins).
 */
export const UPLOAD_API_HEADERS: Readonly<Record<string, string>> = Object.fromEntries(
  [...SECURITY_HEADERS, ...UPLOAD_API_ROUTE_HEADERS].map((header) => [header.key, header.value]),
);

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  INVALID_STATE: 409,
  REASON_REQUIRED: 400,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

function answer(result: Result<unknown>, status?: number): Response {
  return Response.json(result, {
    status: status ?? (result.ok ? 200 : (STATUS[result.error.code] ?? 500)),
    headers: UPLOAD_API_HEADERS,
  });
}

/** A file's own reports: never held by the bad-link block (review 2, R4). */
const REPORTS = new Set(["done", "progress", "failed"]);

/** The one answer for every link that does not work (plan A6): no title, no studio, no hint. */
function badLink(): Response {
  return answer(fail("NOT_FOUND", BAD_LINK_MESSAGE));
}

/**
 * The app's own origin for a link back to the task, which is not the page's when the upload page
 * has an origin of its own (plan J9, `upload.maxoff.in`): the configured app URL, else the page's.
 */
function appOrigin(pageOrigin: string): string {
  try {
    return process.env.NEXT_PUBLIC_APP_URL
      ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin
      : pageOrigin;
  } catch {
    return pageOrigin;
  }
}

/** What every handler is given once the token passed its shape check. */
export type PublicCall = {
  token: Uint8Array;
  ip: string | null;
  userAgent: string | null;
  /** The page's own origin (checked same as the request's): Google ties the session's CORS to it. */
  origin: string;
};

export type PublicDeps = {
  svc: UploadService;
  service: ServiceSupabase;
  fetchImpl: Fetch;
  clock: Clock;
  /** C8: one organisation's Drive quota read again (`core/drive`). */
  refreshQuota: typeof refreshDriveQuota;
  /** What Drive says of received files (`core/drive`): "already sent" is confirmed with it. */
  filesSeen: typeof driveFilesSeen;
};

function defaultDeps(): PublicDeps {
  const service = serviceClient();
  return {
    svc: uploadService(service),
    service,
    fetchImpl: fetch,
    clock: systemClock,
    refreshQuota: refreshDriveQuota,
    filesSeen: driveFilesSeen,
  };
}

async function device(deviceKey: string): Promise<Uint8Array> {
  return deviceKeyHash(deviceKey);
}

// --- The handlers -------------------------------------------------------------------------------

async function resolve(body: unknown, call: PublicCall, deps: PublicDeps): Promise<ResolveAnswer> {
  const data = resolveBodySchema.parse(body);
  const row = await deps.svc.resolve(
    call.token,
    data.deviceKey ? await device(data.deviceKey) : null,
  );
  if (!row) throw new AppError("NOT_FOUND");
  return {
    studioName: row.studio_name,
    taskTitle: row.task_title,
    canStart: row.can_start,
    waitSeconds: row.wait_seconds,
    uploader: row.uploader
      ? {
          name: row.uploader.name,
          files: row.uploader.files.map((file) => ({
            name: file.name,
            relativePath: file.relative_path,
            sizeBytes: Number(file.size_bytes),
            state: file.state,
          })),
        }
      : null,
  };
}

async function register(
  body: unknown,
  call: PublicCall,
  deps: PublicDeps,
): Promise<RegisterAnswer> {
  const data = registerBodySchema.parse(body);
  if (!canBeSaved(data.name)) throw new AppError("VALIDATION", NUL_MESSAGE);
  const row = await deps.svc.register({
    token: call.token,
    device: await device(data.deviceKey),
    name: data.name,
    ip: call.ip,
    userAgent: call.userAgent,
  });
  // The task's Admins may have been told (not on the task, too many names).
  dispatchPushSoon();
  // Never the uploader's id, nor whether the name matched someone on the task (S4).
  return "refused" in row ? { refused: "rate_limited" } : { registered: true };
}

async function start(body: unknown, call: PublicCall, deps: PublicDeps): Promise<StartAnswer> {
  const data = startBodySchema.parse(body);
  // Google opens no session for an empty file (`checkPolicy`); asked before a row is made.
  if (data.sizeBytes === 0) return { kind: "refused", refused: "empty" };
  // Half of a character in a name can't be saved (v7.5): this file's own answer, so the page says
  // so on its row and the files after it go on.
  if (!canBeSaved(data.name) || !canBeSaved(data.relativePath)) {
    return { kind: "refused", refused: "bad_name" };
  }
  // C8 (WORKFLOWS §5B.6; review pass 2): the space guard's quota is read again from Google when
  // the reading is older than 5 minutes. A failed read leaves the last one (the guard still
  // counts what Google took since).
  // Claimed, not only found stale (review 2, R6): one start refreshes it, stamped at once.
  const staleOrg = await deps.svc.quotaClaim(call.token);
  if (staleOrg) {
    await deps
      .refreshQuota({
        service: deps.service,
        orgId: staleOrg,
        fetchImpl: deps.fetchImpl,
        now: deps.clock(),
      })
      .catch(() => undefined);
  }
  const deviceHash = await device(data.deviceKey);
  const ask = () =>
    deps.svc.fileStart({
      token: call.token,
      device: deviceHash,
      name: data.name,
      relativePath: data.relativePath,
      sizeBytes: data.sizeBytes,
      mimeType: data.mimeType ?? null,
      ip: call.ip,
      userAgent: call.userAgent,
    });
  let row = await ask();
  if (row.result === "already_sent") {
    // Owner's re-check walk (data loss): a received file counts as already sent only once Drive
    // confirms its copy is there and not in the bin (a binned folder bins what is in it). A copy
    // gone is recorded "Removed in Drive" and the file is started again (its folders are made
    // again, R3); a copy Drive cannot answer for is never skipped: the file asks again soon.
    const confirmed = await confirmReceived(
      {
        token: call.token,
        device: deviceHash,
        name: data.name,
        relativePath: data.relativePath,
        sizeBytes: data.sizeBytes,
      },
      deps,
    );
    if (confirmed === "unknown") {
      return { kind: "wait", refused: "limit", reason: "busy", waitSeconds: 30 };
    }
    if (confirmed === "gone") row = await ask();
  }
  switch (row.result) {
    case "already_sent":
      return { kind: "already_sent", refused: "already_sent" };
    case "held":
      // The Owner may have been told (space_held).
      dispatchPushSoon();
      return { kind: "held", refused: "no_space", fileId: row.file_id };
    case "wait":
      return { kind: "wait", refused: "limit", reason: row.reason, waitSeconds: row.seconds };
    case "start":
      return openSession(row, call, deps, data.sessionGone);
  }
}

/**
 * Whether the received copy "already sent" matched is still in Drive: "there", "gone" (not found or
 * in the bin; recorded as Removed in Drive), or "unknown" (Drive could not be asked).
 */
async function confirmReceived(
  match: {
    token: Uint8Array;
    device: Uint8Array;
    name: string;
    relativePath: string;
    sizeBytes: number;
  },
  deps: PublicDeps,
): Promise<"there" | "gone" | "unknown"> {
  const found = await deps.svc.alreadySentFile(match);
  if (!found) return "gone";
  if (!found.driveFileId) return "unknown";
  const now = deps.clock();
  const seen = await deps
    .filesSeen({
      service: deps.service,
      orgId: found.orgId,
      driveFileIds: [found.driveFileId],
      fetchImpl: deps.fetchImpl,
      now,
    })
    .catch(() => new Map<string, FileSeen>());
  const outcome = seen.get(found.driveFileId);
  if (outcome === undefined) return "unknown";
  if (outcome === "present") return "there";
  await deps.svc.driveSeen(found.fileId, outcome, now);
  // Its folder may have been binned with it: the next session asks Drive about its folder again.
  forgetFolderChecks();
  return "gone";
}

/**
 * Opens (or hands back) the Google session for a file the database just let start: the task's
 * folder, the uploader's folder and the file's own folders, then the session with the file's
 * fixed name, parent, declared size and a description linking to the task (plan E2). The browser
 * gets the session address only (E1); the database keeps it sealed (E4).
 */
async function openSession(
  row: Extract<StartRow, { result: "start" }>,
  call: PublicCall,
  deps: PublicDeps,
  /** Google lost the session the page had: a new one, never that one again (review 1, S12). */
  sessionGone = false,
): Promise<StartAnswer> {
  if (row.session_uri_encrypted && !sessionGone) {
    try {
      const sessionUrl = await unsealSession(row.session_uri_encrypted);
      return { kind: "start", sessionUrl, fileId: row.file_id, resumed: true };
    } catch {
      // Sealed under another key, or Drive is off here: a new session below.
    }
  }
  const file = await deps.svc.fileRow(row.file_id);
  if (!file) throw new AppError("NOT_FOUND");
  const now = deps.clock();
  const top = row.folders[0];
  const cached = new Map(
    row.folders.flatMap((folder) =>
      folder.drive_folder_id ? [[folder.relative_path, folder.drive_folder_id] as const] : [],
    ),
  );
  const clientName = row.client_id ? await deps.svc.clientName(row.client_id) : null;
  try {
    const opened = await openUploadSession({
      service: deps.service,
      orgId: file.org_id,
      accountId: row.account_sub,
      task: {
        client: row.client_id ? { id: row.client_id, name: clientName ?? "Client" } : null,
        today: todayIST(() => now),
        task: { id: row.task_id, title: row.task_title },
      },
      top: top?.name ?? "Uploads",
      scope: `uploader:${row.uploader_id}`,
      relativePath: row.folders.at(-1)?.relative_path ?? "",
      subfolders: {
        find: async (relativePath) => cached.get(relativePath) ?? null,
        put: (relativePath, driveFolderId) =>
          deps.svc.folderPut({
            uploaderId: row.uploader_id,
            accountSub: row.account_sub,
            relativePath,
            driveFolderId,
          }),
        replace: async (relativePath, driveFolderId) => {
          const kept = await deps.svc.folderReplace({
            uploaderId: row.uploader_id,
            accountSub: row.account_sub,
            relativePath,
            driveFolderId,
          });
          cached.set(relativePath, kept);
          return kept;
        },
      },
      file: {
        name: row.name,
        size: Number(row.size_bytes),
        mimeType: row.mime_hint ?? "",
        description: `Sent through a MaxOff upload link for "${row.task_title}": ${appOrigin(call.origin)}/tasks/${row.task_id}`,
      },
      // "Any type, any size" (decided); the database already refused over 5 TB.
      policy: {},
      origin: call.origin,
      fetchImpl: deps.fetchImpl,
      now,
    });
    // First writer wins (review 2, R1): another start for this file may have stored its session
    // while this one opened its own; then that one goes to the page (and Google gets one copy).
    const kept = await deps.svc.sessionPut({
      fileId: row.file_id,
      accountSub: opened.accountId,
      parentId: opened.parentId,
      sealedSession: opened.sealedSession,
      replace: sessionGone,
    });
    if (kept !== opened.sealedSession) {
      return {
        kind: "start",
        sessionUrl: await unsealSession(kept),
        fileId: row.file_id,
        resumed: true,
      };
    }
    return { kind: "start", sessionUrl: opened.sessionUrl, fileId: row.file_id, resumed: false };
  } catch (error) {
    if (error instanceof DriveUnavailableError) {
      return { kind: "wait", refused: "limit", reason: "drive_unavailable", waitSeconds: 300 };
    }
    // Another start is making this file's folder and took too long: this file asks again soon.
    if (error instanceof DriveBusyError) {
      return { kind: "wait", refused: "limit", reason: "busy", waitSeconds: 10 };
    }
    if (error instanceof UploadPolicyError) return { kind: "refused", refused: error.reason };
    if (error instanceof DriveApiError && isDailyUploadLimit(error.status, error.message)) {
      // §5B.6: the link pauses new files (15 min, then an hour at a time today).
      const until = await deps.svc.dailyLimitHit(file.link_id, now);
      dispatchPushSoon();
      return {
        kind: "wait",
        refused: "limit",
        reason: "daily_limit",
        waitSeconds: secondsUntil(until, now),
      };
    }
    if (error instanceof DriveApiError && (error.status === 429 || error.status >= 500)) {
      return { kind: "wait", refused: "limit", reason: "busy", waitSeconds: 30 };
    }
    // Review 2, R5: Google's other refusals never become a 500 (and Sentry noise). Its per-user
    // rate limit waits a little; a full Drive waits for space like the space guard; anything else
    // is reported once and asked again later.
    if (
      error instanceof DriveApiError &&
      /rateLimitExceeded|userRateLimitExceeded/i.test(error.message)
    ) {
      return { kind: "wait", refused: "limit", reason: "busy", waitSeconds: 30 };
    }
    if (error instanceof DriveApiError && /storageQuotaExceeded|quota/i.test(error.message)) {
      return { kind: "wait", refused: "limit", reason: "drive_unavailable", waitSeconds: 300 };
    }
    if (error instanceof DriveApiError) {
      captureException(error);
      return { kind: "wait", refused: "limit", reason: "busy", waitSeconds: 60 };
    }
    throw error;
  }
}

async function progress(
  body: unknown,
  call: PublicCall,
  deps: PublicDeps,
): Promise<ProgressAnswer> {
  const data = progressBodySchema.parse(body);
  const recorded = await deps.svc.progress(
    call.token,
    await device(data.deviceKey),
    data.fileId,
    data.sent,
  );
  return { recorded };
}

async function failed(body: unknown, call: PublicCall, deps: PublicDeps): Promise<FailedAnswer> {
  const data = failedBodySchema.parse(body);
  await deps.svc.fileFailed(call.token, await device(data.deviceKey), data.fileId, data.reason);
  return { state: "failed" };
}

async function done(body: unknown, call: PublicCall, deps: PublicDeps): Promise<DoneAnswer> {
  const data = doneBodySchema.parse(body);
  const file = await deps.svc.ownFile(call.token, await device(data.deviceKey), data.fileId);
  if (!file) throw new AppError("NOT_FOUND");
  // A retry after the watch (or an earlier call) recorded it.
  if (file.state === "done" || file.state === "missing_in_drive") return { state: "done" };
  if (!hasSession(file)) {
    throw new AppError("INVALID_STATE", "This file is not on its way to Google.");
  }
  // At most one Google check per file per 5 seconds (review pass 2): a loop of `done` cannot burn
  // the studio's Drive API quota. The page's report is retried with backoff, so it asks again.
  if (!(await deps.svc.doneCheckClaim(data.fileId, deps.clock()))) {
    // Its own answer, never RATE_LIMITED (review 2, R5): that one holds every call on the page.
    return { state: "checking" };
  }
  const verdict = await verifyFinished({
    svc: deps.svc,
    service: deps.service,
    file,
    localMd5: data.localMd5 ?? null,
    browserDriveFileId: data.driveFileId ?? null,
    fetchImpl: deps.fetchImpl,
    now: deps.clock(),
  });
  switch (verdict.outcome) {
    case "done":
      return { state: "done" };
    case "failed":
      return { state: "failed", reason: verdict.reason };
    case "incomplete":
      return { state: "incomplete", received: verdict.received };
    case "not_ready":
      // The engine retries a report that failed.
      throw new AppError("INVALID_STATE", "Google doesn't show this file yet. Trying again.");
  }
}

async function saidDone(
  body: unknown,
  call: PublicCall,
  deps: PublicDeps,
): Promise<SaidDoneAnswer> {
  const data = saidDoneBodySchema.parse(body);
  await deps.svc.saidDone(call.token, await device(data.deviceKey));
  dispatchPushSoon();
  return { said: true };
}

async function declare(body: unknown, call: PublicCall, deps: PublicDeps): Promise<DeclareAnswer> {
  const data = declareBodySchema.parse(body);
  await deps.svc.declare(
    call.token,
    await device(data.deviceKey),
    data.pending,
    data.hiddenSkipped,
  );
  return { declared: true };
}

const HANDLERS = {
  resolve,
  register,
  start,
  progress,
  failed,
  done,
  "said-done": saidDone,
  declare,
} as const;

export type UploadEndpoint = keyof typeof HANDLERS;

// --- The wrapper --------------------------------------------------------------------------------

async function readJson(request: Request): Promise<{ body: unknown } | { refused: Response }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return { refused: answer(fail("VALIDATION", "Send JSON."), 415) };
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > UPLOAD_API_MAX_BODY_BYTES) {
    return { refused: answer(fail("VALIDATION", "This request is too large."), 413) };
  }
  // Read up to the cap and no further, whatever Content-Length said (or if it said nothing):
  // a body is never buffered whole before the 64 KB check (plan C7; review pass 2).
  const text = await readCapped(request, UPLOAD_API_MAX_BODY_BYTES);
  if (text === null) {
    return { refused: answer(fail("VALIDATION", "This request is too large."), 413) };
  }
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return { refused: answer(fail("VALIDATION", "Send JSON.")) };
  }
  // Pen test M4: a NUL would reach Postgres and fail as INTERNAL; it is refused here instead.
  if (hasNul(body)) return { refused: answer(fail("VALIDATION", NUL_MESSAGE)) };
  return { body };
}

/** The body as text, or null past `max` bytes (the stream is cancelled there). */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * One public call, end to end. `deps` is for the tests; the route passes none. Never throws:
 * every outcome is an answer with the plan J headers.
 */
export async function handleUploadApi(
  endpoint: UploadEndpoint,
  request: Request,
  deps: PublicDeps = defaultDeps(),
): Promise<Response> {
  try {
    const originHeader = request.headers.get("origin");
    if (!sameOrigin(originHeader, request.url)) return answer(fail("FORBIDDEN"));
    const origin = new URL(originHeader ?? request.url).origin;
    const read = await readJson(request);
    if ("refused" in read) return read.refused;

    const linkKey = readLinkKey();
    // No key here: no link can work, so every link gets the one answer.
    if (linkKey.mode === "off") return badLink();
    const now = deps.clock();
    const ip = cleanIp(request.headers.get("cf-connecting-ip"));
    const network = await rateKeyHash(linkKey.key, rateNetwork(ip));

    // One call for the network's checks (review 2, R6): the bad-link block (plan C1: refused every
    // link for 15 minutes; never a file's own report, review 2 R4), every public call (6,000 a
    // minute, owner 10 Dec 2026) and, for `resolve`, the link opens (C2).
    const gate = await deps.svc.rateGate(network, now, endpoint === "resolve");
    if (gate.badLink && !REPORTS.has(endpoint)) return badLink();
    const held = gate.call ?? gate.open;
    if (held) {
      return answer(
        fail("RATE_LIMITED", `Too many tries. Carrying on in ${secondsUntil(held, now)} s.`),
      );
    }
    const token = tokenFromBody(read.body);
    if (!token || !isTokenShaped(token)) {
      await deps.svc.rateHit("bad_link", network, now);
      return badLink();
    }

    const call: PublicCall = {
      token: await tokenHash(token),
      ip,
      userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      origin,
    };
    try {
      const data: unknown = await HANDLERS[endpoint](withoutToken(read.body), call, deps);
      return answer(ok(data));
    } catch (error) {
      const appError = toAppError(error);
      if (appError.code === "NOT_FOUND") {
        // Only a token that matches no link counts against the network (review 1, M1): a page whose
        // link was just stopped or replaced must not get its network, and the new link, blocked.
        // The answer is the same either way (plan A6).
        const known = await deps.svc.tokenKnown(call.token).catch(() => false);
        if (!known) await deps.svc.rateHit("bad_link", network, now);
        return badLink();
      }
      throw error;
    }
  } catch (error) {
    const appError = toAppError(error);
    if (appError.code !== "INTERNAL")
      return answer(fail(appError.code, appError.message, appError.fieldErrors));
    const eventId = captureException(appError.cause ?? appError);
    console.error(`[upload] ${endpoint} INTERNAL (sentry event ${eventId})`);
    return answer(fail("INTERNAL"));
  }
}

/** The route handlers' `POST` for each endpoint. */
export function uploadApiPost(endpoint: UploadEndpoint): (request: Request) => Promise<Response> {
  return (request) => handleUploadApi(endpoint, request);
}
