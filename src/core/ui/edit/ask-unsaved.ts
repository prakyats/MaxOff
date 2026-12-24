import { dirty } from "./edit-guard";

/**
 * Asks "Discard changes?" when an editor holds unsaved changes, and runs `resume` once they are
 * discarded: for what closes an editor without a link or the back gesture (the ✕ of the sheet it is
 * in). False when there is nothing to ask about. Loads with such a sheet, not with every page.
 */
export function askUnsaved(resume: () => void): boolean {
  const ask = [...dirty.values()].find((one) => one !== undefined);
  ask?.(resume);
  return ask !== undefined;
}
