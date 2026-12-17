/**
 * Whether an error means this tab runs an older build of MaxOff than the server (version skew,
 * owner walk 8 Dec 2026). A tab opened before a deploy keeps the old client: its first server
 * action names an action id the new server does not have (Next throws `UnrecognizedActionError`,
 * "Server Action … was not found on the server", from the `x-nextjs-action-not-found: 1`
 * answer), and a lazy part it loads asks for a chunk the new deployment no longer serves. Neither
 * is a bug in the screen, and neither ran anything on the server, so the answer is a reload, not
 * the error screen: `AppUpdatedNotice` offers it and the typed input stays until the person taps.
 *
 * "__name is not defined" came with the not-found action in the same walk (the new server's
 * bundle meeting the old client's call); it is classed with them so it never blanks a form.
 */
const STALE_MESSAGES = [
  "was not found on the server",
  "failed-to-find-server-action",
  "loading chunk",
  "loading css chunk",
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "__name is not defined",
];

const STALE_NAMES = new Set(["UnrecognizedActionError", "ChunkLoadError"]);

export function isStaleDeployError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (typeof name === "string" && STALE_NAMES.has(name)) return true;
  if (typeof message !== "string") return false;
  const lower = message.toLowerCase();
  return STALE_MESSAGES.some((known) => lower.includes(known));
}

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

export const APP_UPDATED_TITLE = "MaxOff was updated";
export const APP_UPDATED_DESCRIPTION = "Reload to carry on. Anything you typed is still here.";
