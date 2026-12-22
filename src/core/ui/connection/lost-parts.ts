/**
 * What the app does when a part of the page failed to load (22 Dec 2026). The failure alone proves
 * nothing: a chunk the new build no longer serves and a dropped connection fail alike
 * (`ChunkLoadError`). So the server is asked which build it runs, and only another build is
 * announced ("MaxOff was updated").
 *
 * One question at a time, and at most one every `ASK_AGAIN_MS` however many parts were lost (a page
 * loads several at once). Offline, or with no answer, nothing is announced and the question is
 * still owed: it is put again when the connection is back, or with the next lost part.
 */
export const ASK_AGAIN_MS = 10_000;

export interface LostParts {
  /** A part's code did not load. */
  lost(): void;
  /** The connection is back. */
  backOnline(): void;
}

export function lostParts({
  ask,
  announce,
  online,
  now,
}: {
  /** Whether the server runs another build than this page's; null when it did not answer. */
  ask: () => Promise<boolean | null>;
  announce: () => void;
  online: () => boolean;
  /** Milliseconds, from any start. */
  now: () => number;
}): LostParts {
  let asking = false;
  let owed = false;
  let askedAt = Number.NEGATIVE_INFINITY;

  const put = async () => {
    if (asking || !online()) return;
    asking = true;
    askedAt = now();
    const anotherBuild = await ask();
    asking = false;
    if (anotherBuild === null) return;
    owed = false;
    if (anotherBuild) announce();
  };

  return {
    lost() {
      owed = true;
      if (now() - askedAt >= ASK_AGAIN_MS) void put();
    },
    backOnline() {
      if (owed) void put();
    },
  };
}
