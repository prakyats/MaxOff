/**
 * Whether an error means this tab runs an older build of MaxOff than the server (version skew,
 * owner walk 8 Dec 2026). A tab opened before a deploy keeps the old client: its first server
 * action names an action id the new server does not have (Next throws `UnrecognizedActionError`,
 * "Server Action … was not found on the server", from the `x-nextjs-action-not-found: 1`
 * answer), and a lazy part it loads asks for a chunk the new deployment no longer serves. Neither
 * is a bug in the screen, and neither ran anything on the server, so the answer is a reload, not
 * the error screen: `AppUpdatedNotice` offers it and the typed input stays until the person taps.
 *
 * "__name is not defined" came in the same walk, from the Worker's bundler wrapping an inline
 * script (gone with `keep_names: false`, 22 Dec 2026); it stays with them so it never blanks a form.
 */
const LOST_CHUNK_MESSAGES = [
  "loading chunk",
  "loading css chunk",
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
];

const STALE_MESSAGES = [
  "was not found on the server",
  "failed-to-find-server-action",
  "__name is not defined",
  ...LOST_CHUNK_MESSAGES,
];

const STALE_NAMES = ["UnrecognizedActionError", "ChunkLoadError"];

function isKnown(error: unknown, names: readonly string[], messages: readonly string[]): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (typeof name === "string" && names.includes(name)) return true;
  if (typeof message !== "string") return false;
  const lower = message.toLowerCase();
  return messages.some((known) => lower.includes(known));
}

export function isStaleDeployError(error: unknown): boolean {
  return isKnown(error, STALE_NAMES, STALE_MESSAGES);
}

/**
 * A part's code that did not load. Unlike the rest of the stale errors it is no proof of a new
 * build: a lost connection fails the same way, so the server is asked (`serverRunsAnotherBuild`).
 */
export function isLostChunkError(error: unknown): boolean {
  return isKnown(error, ["ChunkLoadError"], LOST_CHUNK_MESSAGES);
}

/**
 * Whether a thrown error means the request never got an answer from MaxOff (the phone lost its
 * connection, the request timed out at the network, the server was unreachable), as opposed to a
 * bug. Server actions answer refusals with a `Result`, never a throw, so a throw is either this
 * or a real error; a real error still goes to the error boundary (ARCHITECTURE §14.1).
 *
 * The browsers' own words for a failed `fetch`: Chrome "Failed to fetch", Firefox "NetworkError
 * when attempting to fetch resource.", Safari "Load failed"; and Next's when the answer was not
 * its own (a gateway's HTML error page): "An unexpected response was received from the server."
 *
 * An answer **cut off halfway** is the same thing for the person (v7.0): Chrome "network error",
 * an older Safari "The network connection was lost.", and React's "Connection closed." (its error
 * 412 in a production build) when the answer simply ended. Unknown, it put the error screen in the
 * page's place, and what was typed went with it.
 *
 * Beside the stale errors, in the file every page has: the error screens ask for it, and a file of its
 * own came with each of them once more (`network-error.ts` has the words a form says).
 */
const NETWORK_MESSAGES = [
  "failed to fetch",
  "networkerror",
  "load failed",
  "network request failed",
  "an unexpected response was received from the server",
  "network error",
  "the network connection was lost",
  "connection closed",
  "react.dev/errors/412",
];

export function isNetworkError(error: unknown): boolean {
  return error instanceof Error && isKnown(error, [], NETWORK_MESSAGES);
}

/** What an error screen says when what it was loading broke off (`error.tsx`). */
export const NETWORK_ERROR_SCREEN = {
  title: "Couldn't reach MaxOff",
  description: "Check your connection and try again.",
};

/**
 * Whether the server now runs another deployment than the one this page was built with. Both ids
 * come from Next's `deploymentId` (`core/lib/deployment-id.ts`): the page's on `<html
 * data-dpl-id>`, the server's from `GET /api/deployment`. A missing id on either side proves
 * nothing, and "local" builds (a developer's own) are never compared.
 */
export function deploymentChanged(
  clientId: string | null | undefined,
  serverId: string | null | undefined,
): boolean {
  if (!clientId || !serverId) return false;
  if (clientId === "local" || serverId === "local") return false;
  return clientId !== serverId;
}

/**
 * Whether the server runs another build than this page's, asked of `GET /api/deployment`; null
 * when it did not answer (offline, a dropped request, an error), which proves nothing either way.
 */
export async function serverRunsAnotherBuild(
  pageBuild: string | null | undefined,
  ask: typeof fetch = fetch,
): Promise<boolean | null> {
  try {
    const response = await ask("/api/deployment", { cache: "no-store" });
    if (!response.ok) return null;
    const { id } = (await response.json()) as { id?: string | null };
    return deploymentChanged(pageBuild, id);
  } catch {
    return null;
  }
}

export const APP_UPDATED_TITLE = "MaxOff was updated";
export const APP_UPDATED_DESCRIPTION = "Reload to carry on. Anything you typed is still here.";
/** The same, beside what was tapped, where a screen says itself why it didn't work. */
export const APP_UPDATED_MESSAGE = `${APP_UPDATED_TITLE}. Reload to carry on.`;
