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
 * A page MaxOff reads again by itself waits now. Without a connection Next answers the read by loading
 * the whole page, which would stop every file on its way.
 */
export function rereadWouldStopFiles(): boolean {
  return sending.size > 0 && !navigator.onLine;
}
