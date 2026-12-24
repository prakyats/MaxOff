import { isSignedOutError } from "@/core/auth/signed-out";
import type { Result } from "@/core/errors/result";
import { captureException } from "@/core/observability/client";
import { announceAppUpdated } from "@/core/ui/connection/app-updated";
import { commitLayer, noteCommitted, noteFailed } from "@/core/ui/overlay/overlay-history";

import { isNetworkError, isNextsOwn, NETWORK_ERROR_MESSAGE, thrownMessage } from "./network-error";
import { isStaleDeployError } from "./stale-deploy";

/**
 * A server action whose answer is only a message (v7.0): a Restore, a move up or down, an Undo in a
 * toast, a button on a card. It always comes back with a `Result`: a dropped connection, a session
 * that has ended or a tab from before an update is a refused one with the words for it, so the
 * button never stays on "Saving…", and the tap is never answered by silence or by the error screen.
 * `lost` is said when no answer came; a create passes `NETWORK_ERROR_CREATE_MESSAGE`, since it may
 * have been saved.
 *
 * The menu or sheet it was tapped in takes its history entry along once the answer is in, as
 * `useAction`'s does (`overlay-history`), so the next back is never a dead one.
 *
 * A form, a sheet or a dialog that commits uses `useAction` with `ActionStatus` instead: the slow
 * line and Retry. A component calls an action in no other way (`maxoff/answered-action`,
 * eslint.config.mjs).
 */
export async function answered<T>(
  call: () => Promise<Result<T>>,
  lost: string = NETWORK_ERROR_MESSAGE,
): Promise<Result<T>> {
  const layer = commitLayer();
  try {
    const result = await call();
    noteCommitted(layer);
    return result;
  } catch (error) {
    if (isNextsOwn(error)) throw error;
    noteFailed(layer);
    const stale = isStaleDeployError(error);
    if (stale) announceAppUpdated();
    // A fault of our own is still reported, as the error screens report theirs.
    else if (!isSignedOutError(error) && !isNetworkError(error)) {
      captureException(error);
      console.error(error);
    }
    return {
      ok: false,
      error: {
        code: "INTERNAL",
        message: thrownMessage(error, lost),
        ...(stale || isSignedOutError(error) ? { notRun: true } : {}),
      },
    };
  }
}
