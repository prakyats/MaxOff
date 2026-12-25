/**
 * The names an approval row's buttons carry for a tap made before the page is ready (`data-hold-tap`,
 * ARCHITECTURE §14.2 l).
 *
 * **Approve's holds what the row said** (whose it is, what and when, the note, and its state where the row says
 * one), in a few letters: the tap is for that item as it was read. If it has been decided or changed by
 * then, no button has the name any more, and nothing is approved (one changed in the very moment the page takes over
 * can still be: `pre-hydration.ts`). How long it has waited is left out:
 * that moves on by itself.
 */
export function approveHoldKey(
  group: string,
  row: {
    id: string;
    title: string;
    subtitle: string;
    note?: string | undefined;
    chip?: { status: string; label: string };
  },
): string {
  let words = 0;
  for (const letter of [row.chip?.status, row.chip?.label, row.title, row.subtitle, row.note].join(
    "\n",
  )) {
    words = (Math.imul(words, 31) + (letter.codePointAt(0) ?? 0)) | 0;
  }
  return `approve:${group}:${row.id}:${(words >>> 0).toString(36)}`;
}

/** Review only opens the item, so its name holds the item alone, whatever that says by then. */
export function reviewHoldKey(group: string, id: string): string {
  return `review:${group}:${id}`;
}
