import "server-only";

import type { Fetch } from "@/core/drive/google";
import { driveFilesSeen, forgetFolderChecks, prepareTaskFolder } from "@/core/drive/upload-session";
import { captureException, flushCaptured } from "@/core/observability/capture";
import { assertPermission } from "@/core/permissions/server";
import { type Clock, systemClock, todayIST } from "@/core/time";

import type { UploadCard, UploaderSheet } from "../domain/card";
import { driveCheckSchema, taskIdSchema, uploaderIdSchema } from "../domain/schemas";
import * as repo from "../data/links";
import { serviceClient, uploadService } from "../data/service";

/**
 * The Uploads card's **background calls** (ARCHITECTURE §4.4): plain server functions behind
 * route handlers (`/api/uploads/*`), because the card re-reads itself while something uploads
 * (WORKFLOWS §5B.3, the written exception to §10a) and the sheet's Drive check runs after the
 * sheet is on screen, both from effects, where a server action would hold a navigation. Each is
 * zod → `assertPermission()` → the repository; nothing is revalidated.
 */

/**
 * After a link is made (owner's walk W1): the task's Drive folder is made and shared now, so the
 * uploader's first file does not wait for the folder chain. Best effort, never awaited by the
 * Admin; a failure is reported and the first file makes the folder as before.
 */
export async function prepareUploadFolder(
  taskId: string,
  deps: { fetchImpl?: Fetch; clock?: Clock } = {},
): Promise<void> {
  try {
    const svc = uploadService();
    const facts = await svc.taskFolderFacts(taskId);
    if (!facts) return;
    const now = (deps.clock ?? systemClock)();
    await prepareTaskFolder({
      service: serviceClient(),
      orgId: facts.orgId,
      task: {
        client: facts.client,
        today: todayIST(() => now),
        task: { id: taskId, title: facts.title },
      },
      fetchImpl: deps.fetchImpl ?? ((input, init) => fetch(input, init)),
      now,
    });
  } catch (error) {
    captureException(error);
    await flushCaptured();
  }
}

/** `GET /api/uploads/card?task=`: the card, re-read while something is uploading. */
export async function readUploadCardFor(input: unknown): Promise<UploadCard> {
  const data = taskIdSchema.parse(input);
  await assertPermission("uploads.manage");
  return repo.readUploadCard(data.taskId);
}

/** `GET /api/uploads/sheet?uploader=`: one uploader's sheet. Never waits on Google. */
export async function readUploaderSheetFor(input: unknown): Promise<UploaderSheet> {
  const data = uploaderIdSchema.parse(input);
  await assertPermission("uploads.manage");
  return repo.readUploaderSheet(data.uploaderId);
}

/**
 * `POST /api/uploads/drive-check` ("Removed in Drive", Q7; DATA-MODEL §8a): sent by the sheet once
 * it is on screen, never on the task page's first render. The caller's own read of the sheet is
 * the permission and scope check (`upload_uploader_files`); then the sheet's received files not
 * checked in the last 10 minutes are claimed (`upload_drive_check_claim`, which stamps them, so
 * two Admins on one sheet read Drive once), Drive is asked for each one's metadata, and only a
 * 404 or the bin marks a file (`upload_drive_seen`). Answers the sheet as it now stands.
 */
export async function checkUploaderFilesInDrive(
  input: unknown,
  deps: { fetchImpl?: Fetch; clock?: Clock } = {},
): Promise<UploaderSheet> {
  const data = driveCheckSchema.parse(input);
  await assertPermission("uploads.manage");
  const sheet = await repo.readUploaderSheet(data.uploaderId);
  const onSheet = new Set(sheet.files.map((file) => file.id));
  const fileIds = data.fileIds.filter((id) => onSheet.has(id));
  if (fileIds.length === 0) return sheet;

  const now = (deps.clock ?? systemClock)();
  const service = serviceClient();
  const svc = uploadService(service);
  const claimed = await svc.driveCheckClaim(data.uploaderId, fileIds, now);
  if (claimed.length === 0) return sheet;
  // Past the claim the sheet is already on screen and right as it stands: a failure here is
  // reported (with its step) and the sheet answered as it was, never a 500 (walk, 10 Dec 2026).
  try {
    const orgId = await step("org", () => svc.uploaderOrg(data.uploaderId));
    if (!orgId) return sheet;

    let seen: Awaited<ReturnType<typeof driveFilesSeen>>;
    try {
      seen = await driveFilesSeen({
        service,
        orgId,
        driveFileIds: claimed.map((file) => file.drive_file_id),
        fetchImpl: deps.fetchImpl ?? fetch,
        now,
      });
    } catch {
      // The Drive needs reconnecting or Google is down: nothing is marked (DATA-MODEL §8a).
      return sheet;
    }
    let changed = false;
    const stateOf = new Map(sheet.files.map((file) => [file.id, file.state]));
    for (const file of claimed) {
      const outcome = seen.get(file.drive_file_id);
      if (!outcome) continue;
      // A file there stays as it is, unless it was "Removed in Drive" and is back from the bin
      // (review 1, N3: the database restores it, `upload_drive_seen`).
      if (outcome === "present" && stateOf.get(file.file_id) !== "missing_in_drive") continue;
      await step("seen", () => svc.driveSeen(file.file_id, outcome, now));
      changed = true;
    }
    // v4.5.1: a file gone usually means its folder went: this Worker's folder answers (R3, a
    // minute) are dropped, so a file sent again now makes the folder again instead of going in
    // the bin. (Another Worker keeps its answer for at most that minute: IDEAS.)
    if ([...seen.values()].some((outcome) => outcome !== "present")) forgetFolderChecks();
    return changed ? await step("reread", () => repo.readUploaderSheet(data.uploaderId)) : sheet;
  } catch (error) {
    const eventId = captureException(error);
    console.error(`[drive-check] kept the sheet (sentry event ${eventId}) [${stepLine(error)}]`);
    await flushCaptured();
    return sheet;
  }
}

/** A step of the Drive check that failed: its name and the database's error code, nothing else. */
class DriveCheckStepError extends Error {
  constructor(
    readonly step: string,
    readonly code: string | undefined,
    cause: unknown,
  ) {
    super(`${step}: failed${code ? ` (${code})` : ""}`, { cause });
    this.name = "DriveCheckStepError";
  }
}

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DriveCheckStepError) throw error;
    const code = (error as { code?: unknown } | null)?.code;
    throw new DriveCheckStepError(name, typeof code === "string" ? code : undefined, error);
  }
}

function stepLine(error: unknown): string {
  return error instanceof DriveCheckStepError
    ? `step ${error.step}${error.code ? `, pg ${error.code}` : ""}`
    : "step unknown";
}
