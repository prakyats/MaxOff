/** Room left between the line and the edge it is brought clear of. */
const GAP_PX = 12;

type Span = { top: number; bottom: number };

/** How far a layer must scroll for `line` to stand inside `view`; 0 when it does already. */
export function scrollToShow(line: Span, view: Span, gap: number = GAP_PX): number {
  if (line.top < view.top) return line.top - view.top - gap;
  // A line taller than the view shows its start.
  if (line.bottom > view.bottom)
    return Math.min(line.bottom - view.bottom + gap, line.top - view.top - gap);
  return 0;
}

/**
 * A ref for a line that appears in a form after a tap (a lost connection, a refusal): brings it into
 * view when it came out of sight (v7.0). A long form on a phone scrolls under its pinned buttons, so
 * a line at its end or its top could appear where nobody was looking, and the tap seemed to do
 * nothing (New task). Only the form's own layer scrolls, never the page under it.
 */
export function showInLayer(line: HTMLElement | null): void {
  const layer = line?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
  if (!line || !layer) return;
  const view = layer.getBoundingClientRect();
  const foot = layer.querySelector<HTMLElement>('[data-slot="dialog-footer"]');
  const pinned =
    foot !== null && !foot.contains(line) && getComputedStyle(foot).position === "sticky";
  const bottom = pinned ? Math.min(view.bottom, foot.getBoundingClientRect().top) : view.bottom;
  const { top, bottom: lineEnds } = line.getBoundingClientRect();
  // Buttons under the line that aren't pinned come with it, whole: it had pushed Cancel off the sheet.
  const after =
    foot !== null &&
    !pinned &&
    !foot.contains(line) &&
    (line.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const span = { top, bottom: after ? foot.getBoundingClientRect().bottom : lineEnds };
  const move = scrollToShow(span, { top: view.top, bottom });
  if (move !== 0) layer.scrollTop += move;
}
