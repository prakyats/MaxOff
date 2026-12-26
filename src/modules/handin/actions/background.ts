import "server-only";

import { z } from "zod";

import { AppError } from "@/core/errors";
import { canBeSaved } from "@/core/lib/savable-text";
import { assertPermission } from "@/core/permissions/server";

import * as repo from "../data/handin";
import { OTHER_PERSON } from "../domain/files";

/**
 * v5.0 hand-in's **background calls** (ARCHITECTURE §4.4): what the upload engine sends on its
 * own while files go to Google (start each file, report progress, say a file finished or
 * failed) and the card's re-read. Plain server functions behind `app/api/handin/*`, never server
 * actions, so a navigation is never held behind them. Each is zod → the permission → the
 * repository; the database decides the rest (DATA-MODEL §8b).
 */

const taskSchema = z.object({ taskId: z.uuid() });

/** Whose files they are, on the calls that change something: the page that picked them says so. */
const whose = { viewerId: z.uuid().optional() };

/**
 * The permission, and the same person as when the files were picked. The engine goes on across a sign-in in
 * the same browser, and the next person's session must never add, finish or leave out these: the caller
 * waits for their own (`adding-engine.ts`).
 */
async function assertTheirs(viewerId: string | undefined): Promise<string> {
  const member = await assertPermission("tasks.work");
  if (viewerId !== undefined && viewerId !== member.id) throw new AppError(OTHER_PERSON);
  return member.id;
}

const startSchema = z.object({
  ...whose,
  taskId: z.uuid(),
  name: z.string().min(1).max(1000),
  relativePath: z.string().max(4000),
  size: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  mimeType: z.string().max(200).nullable(),
  onBehalfOf: z.uuid().nullable(),
  sessionGone: z.boolean().optional(),
  /** The file this page is carrying on with, once it knows it. */
  fileId: z.uuid().optional(),
  /** Asked before for the same pick, so long ago, and no answer came. */
  askedMsAgo: z.number().int().min(0).optional(),
});

const progressSchema = z.object({
  ...whose,
  fileId: z.uuid(),
  bytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
});

const failSchema = z.object({
  ...whose,
  fileId: z.uuid(),
  reason: z.enum(["damaged", "gave_up", "unreadable"]),
});

const finishSchema = z.object({
  ...whose,
  fileId: z.uuid(),
  /** Google's id for the finished file, as the engine got it from the session's last answer. */
  driveFileId: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\w-]+$/),
  /** The engine's own MD5 of the bytes Google confirmed (`localMd5`), or null (size only). */
  localMd5: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .nullable(),
});

const leaveOutSchema = z.object({
  ...whose,
  fileId: z.uuid(),
  onBehalfOf: z.uuid().nullable(),
});

/** `GET /api/handin/versions?task=…`: the card's re-read while files upload. */
export async function readHandinVersions(input: unknown): Promise<repo.HandinRead> {
  const { taskId } = taskSchema.parse(input);
  await assertPermission("tasks.work");
  return repo.readHandin(taskId);
}

/** `POST /api/handin/start`: one chosen file. */
export async function startHandinFile(input: unknown): Promise<repo.StartAnswer> {
  const { viewerId, askedMsAgo, ...data } = startSchema.parse(input);
  const memberId = await assertTheirs(viewerId);
  // A name that can't be saved (v7.5): its row says so, before the database is asked.
  if (!canBeSaved(data.name) || !canBeSaved(data.relativePath)) {
    return { kind: "refused", refused: "bad_name" };
  }
  return repo.startFile(
    askedMsAgo === undefined ? data : { ...data, askedBefore: { memberId, msAgo: askedMsAgo } },
  );
}

/** `POST /api/handin/progress`. */
export async function reportHandinProgress(input: unknown): Promise<null> {
  const { viewerId, ...data } = progressSchema.parse(input);
  await assertTheirs(viewerId);
  await repo.reportProgress(data.fileId, data.bytes);
  return null;
}

/** `POST /api/handin/fail`. */
export async function failHandinFile(input: unknown): Promise<null> {
  const { viewerId, ...data } = failSchema.parse(input);
  await assertTheirs(viewerId);
  await repo.markFailed(data.fileId, data.reason);
  return null;
}

/** `POST /api/handin/finish`: Google said the file is complete; the Worker checks it itself. */
export async function finishHandinFile(input: unknown): Promise<{ state: "done" | "failed" }> {
  const { viewerId, ...data } = finishSchema.parse(input);
  await assertTheirs(viewerId);
  return { state: await repo.finishFile(data) };
}

/**
 * `POST /api/handin/leave-out`: a file whose ✕ was tapped before MaxOff had answered for it. The tap is
 * long over when the engine learns the file's id, so this is no server action (`leaveOutFile` is the tap's).
 */
export async function leaveOutHandinFile(input: unknown): Promise<repo.CleanupOutcome> {
  const { viewerId, ...data } = leaveOutSchema.parse(input);
  await assertTheirs(viewerId);
  return repo.leaveOut(data.fileId, data.onBehalfOf);
}

/** `POST /api/handin/check`: the reviewer's card on screen asks whether its files are still in Drive. */
export async function checkHandinInDrive(input: unknown): Promise<{ checked: number }> {
  const { taskId } = taskSchema.parse(input);
  await assertPermission("tasks.work");
  return { checked: await repo.checkHandinFiles(taskId) };
}
