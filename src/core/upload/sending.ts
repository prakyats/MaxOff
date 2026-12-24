import { announceAppUpdated } from "@/core/ui/connection/app-updated";
import { anySendWaiting } from "@/core/ui/delayed-sends";
import { anyEditDirty } from "@/core/ui/edit/edit-guard";
import { anyWordsHere } from "@/core/ui/edit/typed-words";
import { serverRunsAnotherBuild } from "@/core/ui/action/stale-deploy";

/**
 * What this device is sending right now, whatever screen is open (v5.5). A module-level registry, like
 * `core/ui/delayed-sends.ts`, so the app around the uploads can ask. Closing or reloading MaxOff would
 * stop the files, so while there are any the browser asks first.
 */
const sending = new Map<object, () => void>();

const askFirst = (event: Event) => event.preventDefault();

/** `list`: one task's files on this device; `stop`: what ends them, or null once none is on its way. */
export function setSending(list: object, stop: (() => void) | null): void {
  if ((stop !== null) === sending.has(list)) return;
  const before = sending.size;
  if (stop) sending.set(list, stop);
  else sending.delete(list);
  if (before === 0) globalThis.addEventListener?.("beforeunload", askFirst);
  else if (sending.size === 0) globalThis.removeEventListener?.("beforeunload", askFirst);
}

export function anySending(): boolean {
  return sending.size > 0;
}

/** Signing out: whoever signs in here next never sends the files of the person before. */
export function stopAllSending(): void {
  for (const stop of [...sending.values()]) stop();
}

/**
 * Whether MaxOff has been updated since this page; null without an answer. The page's own build is asked of the
 * code, as the update notice does: Next takes it off the document as the page starts.
 */
const isNewer = () =>
  serverRunsAnotherBuild(process.env.NEXT_DEPLOYMENT_ID, (input, init) =>
    fetch(input, { ...init, signal: AbortSignal.timeout(ANSWER_MS) }),
  );

/** While typed words hold the read back: an update is said all the same, and nothing is loaded. */
export async function tellIfUpdated(): Promise<void> {
  if (!navigator.onLine || !anyWordsOrEdit()) return;
  if (await isNewer()) announceAppUpdated();
}

const anyWordsOrEdit = () => anyEditDirty() || anyWordsHere();

/**
 * What came of it: the page is being read; MaxOff gave no answer; the person has moved on, or is moving; or
 * MaxOff was updated, and what is on this page keeps it here.
 */
export type Reread = "read" | "no-answer" | "moved" | "updated";

/** How long MaxOff may take to say it is there. A signal that hangs is no signal. */
const ANSWER_MS = 8_000;

/**
 * Reads the page again (`router.refresh()`), **once MaxOff has answered**: Next answers a read that fails, and
 * one from a server updated since, by loading the whole page. With a dead signal that is "You're offline", and
 * what was typed, a message not sent yet and every file on its way go with it. So MaxOff is asked for its
 * version first. No answer: the page stays as it is. Another version: with nothing on this page to lose the
 * read goes on, and Next loads the new version with it, as ever; with something, it stays, and the notice
 * offers the reload. For whatever reads again without a change just saved: the app itself (`own-reread.ts`), a pull, Try
 * again, a form closed after a lost answer. `moving`: also while the screen is still on its way ("Still
 * loading", Retry).
 */
export async function rereadPage(refresh: () => void, moving?: "moving"): Promise<Reread> {
  const page = location.pathname;
  if (!navigator.onLine) return "no-answer";
  const newer = await isNewer();
  if (newer === null) return "no-answer";
  if (newer && (anySending() || anySendWaiting() || anyWordsOrEdit())) {
    announceAppUpdated();
    return "updated";
  }
  // Moved on meanwhile: the next page is read anyway.
  if (location.pathname !== page) return "moved";
  if (!moving && document.documentElement.hasAttribute("data-nav-pending")) return "moved";
  refresh();
  return "read";
}
