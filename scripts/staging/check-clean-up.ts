/**
 * What the `drive-copy-check` job does last, in somebody's real Drive (`drive-copy.check.ts`, and
 * `drive-copy.clean.ts` after a run that was cancelled): its open folder is closed to its link, and its one folder goes
 * to the trash. The second is asked for whatever became of the first. Each call has its own limit and is tried three
 * times, and one message names all that didn't happen. No id is ever said: the job's log is public.
 */
import { DriveApiError, driveCall, setTrashed } from "@/core/drive/google";

/** What this check says itself: nothing of anybody's Drive in it. */
export class Said extends Error {}

/** A failure at Google, by its status and reason alone: its words may hold a file's id. */
export const told = (what: string, error: unknown) =>
  error instanceof DriveApiError
    ? `${what}: Google answered ${error.status}${error.reason ? ` (${error.reason})` : ""}.`
    : `${what}: no answer from Google, or not the one it always gives (${error instanceof Error ? error.name : "unknown"}).`;

export type Made = {
  /** The check's one folder. */
  folder: string;
  /** The folder in it that was open to anyone with its link for a moment. */
  open?: string | undefined;
};

const TRIES = 3;
const CALL_MS = 25_000;
const BETWEEN_MS = 3_000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Nobody but the account sees it any more. */
export async function closeToLink(fetchImpl: typeof fetch, token: string, folder: string) {
  const path = `/files/${encodeURIComponent(folder)}/permissions`;
  const { permissions = [] } = await driveCall<{ permissions?: { id: string; type: string }[] }>(
    fetchImpl,
    token,
    `${path}?fields=permissions(id,type)`,
  );
  for (const one of permissions.filter(({ type }) => type === "anyone"))
    await driveCall(fetchImpl, token, `${path}/${encodeURIComponent(one.id)}`, {
      method: "DELETE",
    });
}

/** Closes and bins what the check made; what isn't there any more is done. Throws one message for all that failed. */
export async function cleanUp(
  {
    fetchImpl,
    token,
    wait = pause,
  }: { fetchImpl: typeof fetch; token: string; wait?: typeof pause },
  made: Made,
): Promise<void> {
  const limited: typeof fetch = (input, init) =>
    fetchImpl(input, { ...init, signal: AbortSignal.timeout(CALL_MS) });
  /** Null once it is done; otherwise what stands instead. */
  async function surely(otherwise: string, run: () => Promise<void>): Promise<string | null> {
    for (let turn = 1; ; turn += 1) {
      try {
        await run();
        return null;
      } catch (error) {
        if (error instanceof DriveApiError && error.status === 404) return null;
        if (turn === TRIES) return told(otherwise, error);
        await wait(BETWEEN_MS * turn);
      }
    }
  }
  const { folder, open } = made;
  const failed = [
    open === undefined
      ? null
      : await surely("The test folder stays open to anyone with its link", () =>
          closeToLink(limited, token, open),
        ),
    await surely("The check's folder isn't in the trash", () =>
      setTrashed(limited, token, { fileId: folder, trashed: true }),
    ),
  ].filter((one) => one !== null);
  if (failed.length > 0)
    throw new Said(
      `${failed.join(" ")} Delete "MaxOff check …" in that Drive's MaxOff folder by hand: that ends both.`,
    );
}
