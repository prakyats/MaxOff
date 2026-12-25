/**
 * Which editors on the page hold unsaved changes (task 2.9). A module-level registry, like
 * `delayed-sends.ts`, so code that is not inside the editor can ask: refresh on return does not
 * refetch under someone's typing, and the Log out confirmation warns that changes will be lost.
 */
export const dirty = new Map<string, Ask | undefined>();

/** An editor's own "Discard changes?"; `resume` runs once they are discarded. */
type Ask = (resume: () => void) => void;

/** Registers or clears one editor's unsaved state, and how it asks before they are lost. */
export function setEditDirty(id: string, isDirty: boolean, ask?: Ask): void {
  if (isDirty) dirty.set(id, ask);
  else dirty.delete(id);
}

/** True while any editor on the page has changes that are not saved. */
export function anyEditDirty(): boolean {
  return dirty.size > 0;
}
