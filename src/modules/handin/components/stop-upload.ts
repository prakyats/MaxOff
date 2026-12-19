/**
 * Leave out while a file uploads (owner 18 Dec 2026): the Leave out button stops the browser's own
 * upload of that file first, so the engine never opens a new session for it, then the server
 * cancels Google's. The adder's engines register here; this file stays tiny so the Leave out
 * button never loads the adder (the page's first-load budget).
 */
type Stopper = (fileId: string) => boolean;

const stoppers = new Set<Stopper>();

/** An engine's way to stop one of its files by its id; returns how to unregister. */
export function registerStopper(stop: Stopper): () => void {
  stoppers.add(stop);
  return () => stoppers.delete(stop);
}

/** Stops this device's upload of the file, if this device is sending it. */
export function stopUploadOf(fileId: string): boolean {
  let stopped = false;
  for (const stop of stoppers) stopped = stop(fileId) || stopped;
  return stopped;
}
