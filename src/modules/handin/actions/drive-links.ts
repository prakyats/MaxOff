"use server";

import { after } from "next/server";
import { z } from "zod";

import { PASTED_TEXT_MAX, pastedLinkProblem, readPastedLink } from "@/core/drive/pasted-link";
import { action, AppError, ok, type Result } from "@/core/errors";
import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { assertPermission } from "@/core/permissions/server";
import { lookNow } from "@/modules/drive-links";

import * as repo from "../data/drive-links";
import type { NotCopied } from "../domain/drive-links";

/**
 * A pasted Google Drive link, the taps (v5.5, WORKFLOWS §5D): zod → permission → repository → Result. The rules are
 * the database's. What a tap asks of Google starts after its answer (`lookNow`), and the copying itself is the
 * every-minute job's, so nobody waits for Google with a finger on the button.
 */

const pasteSchema = z.object({
  taskId: z.uuid(),
  /** What was pasted: the link, or the whole message it came in. */
  text: z.string().max(PASTED_TEXT_MAX, "Paste only the link."),
  onBehalfOf: z.uuid().nullable(),
});

export const pasteDriveLink = action(
  async (input: z.input<typeof pasteSchema>): Promise<Result<{ linkId: string }>> => {
    const data = pasteSchema.parse(input);
    await assertPermission("tasks.work");
    const link = readPastedLink(data.text);
    if (!link.ok) throw new AppError("VALIDATION", pastedLinkProblem(link.reason));
    const linkId = await repo.pasteDriveLink({
      taskId: data.taskId,
      item: link,
      onBehalfOf: data.onBehalfOf,
    });
    revalidateScreens();
    after(() => lookNow(linkId));
    return ok({ linkId });
  },
);

const linkSchema = z.object({
  linkId: z.uuid(),
  onBehalfOf: z.uuid().nullable(),
  /** ✕ on a link nobody had asked to copy yet: refused (`CONFLICT`) once somebody has, so that it is asked first. */
  unstarted: z.boolean().default(false),
});
type LinkInput = z.input<typeof linkSchema>;

async function tap(what: repo.DriveLinkTap, input: LinkInput): Promise<Result<null>> {
  const data = linkSchema.parse(input);
  await assertPermission("tasks.work");
  await repo.tapDriveLink(what, data);
  revalidateScreens();
  after(() => lookNow(data.linkId));
  return ok(null);
}

/** "The upload is finished, copy it": kept, also while the link is still closed or being counted. */
export const startDriveLink = action(async (input: LinkInput) => tap("start", input));

/** Try again: on a link that is closed, failed, in part or stuck, or whose step in Drive failed. */
export const retryDriveLink = action(async (input: LinkInput) => tap("retry", input));

/** Leave out, until Mark done: the copy stops and what was copied goes to Drive's trash. */
export const leaveOutDriveLink = action(async (input: LinkInput) => tap("left_out", input));

/** Put back, until Mark done: out of the trash, and on with its copy. */
export const putBackDriveLink = action(async (input: LinkInput) => tap("put_back", input));

/** "3 not copied": which, and why. */
export const driveLinkNotCopied = action(
  async (input: { linkId: string }): Promise<Result<NotCopied[]>> => {
    const { linkId } = z.object({ linkId: z.uuid() }).parse(input);
    await assertPermission("tasks.work");
    return ok(await repo.readNotCopied(linkId));
  },
);
