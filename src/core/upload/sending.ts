import { serverRunsAnotherBuild } from "@/core/ui/action/stale-deploy";

/**
 * What this device is sending right now, whatever screen is open (v5.5). A module-level registry, like
 * `core/ui/delayed-sends.ts`, so the app around the uploads can ask. Closing or reloading MaxOff would
 * stop the files, so while there are any the browser asks first.
 */
const sending = new Set<object>();

const askFirst = (event: Event) => event.preventDefault();

/** `list`: one task's files on this device. */
export function setSending(list: object, on: boolean): void {
  if (on === sending.has(list)) return;
  const before = sending.size;
  if (on) sending.add(list);
  else sending.delete(list);
  if (before === 0) globalThis.addEventListener?.("beforeunload", askFirst);
  else if (sending.size === 0) globalThis.removeEventListener?.("beforeunload", askFirst);
}

export function anySending(): boolean {
  return sending.size > 0;
}

/**
 * Reads the page again (`router.refresh()`) when MaxOff itself wants to: a return to it, a notice, a
 * file's end. Next answers a read that fails, and one from a server updated since, by loading the whole
 * page, and every file on its way would stop with it. So while there are any, MaxOff is asked for its
 * version first; without an answer, or with another version, the page stays as it is. True once it is
 * being read.
 */
export async function rereadPage(refresh: () => void): Promise<boolean> {
  if (sending.size > 0 && !(await sameServerAnswers())) return false;
  refresh();
  return true;
}

async function sameServerAnswers(): Promise<boolean> {
  const page = location.pathname;
  // The page's own build is asked of the code, as the update notice does: Next takes it off the
  // document as the page starts. No answer proves nothing, so it stops the read too.
  if ((await serverRunsAnotherBuild(process.env.NEXT_DEPLOYMENT_ID)) !== false) return false;
  // Moved on meanwhile: the next page is read anyway.
  return location.pathname === page && !document.documentElement.hasAttribute("data-nav-pending");
}
