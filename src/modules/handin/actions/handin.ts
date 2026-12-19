"use server";

import { z } from "zod";

import { action, ok, type Result } from "@/core/errors";
import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { assertPermission } from "@/core/permissions/server";

import * as repo from "../data/handin";

/**
 * v5.0 hand-in, the actions (ARCHITECTURE §4: zod → permission → repository → Result). Thin: the
 * rules are the database's (`handin_*`, DATA-MODEL §8b). Leave out is a tap, so it is a server
 * action; the upload's own calls (start, progress, finish, fail) are sent by the upload engine on
 * its own, so they reach route handlers (`app/api/handin/*`, ARCHITECTURE §4.4) that call the
 * functions in `background.ts`.
 */

const leaveOutSchema = z.object({ fileId: z.uuid(), onBehalfOf: z.uuid().nullable() });

/**
 * Leave out (owner 18 Dec 2026: it frees the space). The answer says what Drive did: a file in
 * Drive moved to its trash (or not, when Drive refused: the file is kept and Try again shows), a
 * file on its way cancelled.
 */
export const leaveOutFile = action(
  async (input: z.input<typeof leaveOutSchema>): Promise<Result<repo.CleanupOutcome>> => {
    const data = leaveOutSchema.parse(input);
    await assertPermission("tasks.work");
    const outcome = await repo.leaveOut(data.fileId, data.onBehalfOf);
    revalidateScreens();
    return ok(outcome);
  },
);

/** Put back a file moved to Drive's trash, until Mark done (owner 18 Dec 2026). */
export const putBackFile = action(
  async (input: z.input<typeof leaveOutSchema>): Promise<Result<repo.CleanupOutcome>> => {
    const data = leaveOutSchema.parse(input);
    await assertPermission("tasks.work");
    const outcome = await repo.putBack(data.fileId, data.onBehalfOf);
    revalidateScreens();
    return ok(outcome);
  },
);

/** Try again on a trash, a cancel or a put back Drive refused (owner 18 Dec 2026). */
export const retryFileCleanup = action(
  async (input: z.input<typeof leaveOutSchema>): Promise<Result<repo.CleanupOutcome>> => {
    const data = leaveOutSchema.parse(input);
    await assertPermission("tasks.work");
    const outcome = await repo.retryCleanup(data.fileId, data.onBehalfOf);
    revalidateScreens();
    return ok(outcome);
  },
);
