import { nameParts } from "../domain/panel-view";

/**
 * A file's name on one line, cut in the middle where the row runs out of room ("VID_2026_…_01.mp4"),
 * the ending always shown; the full name in the title and for screen readers (walk, 10 Dec 2026).
 * A name flagged "Check before opening" is shown whole and wraps (plan D2, D3). No hooks.
 */
export function FileName({ name, slot }: { name: string; slot: string }) {
  const parts = nameParts(name);
  if (!parts) {
    return (
      <span className="font-medium [overflow-wrap:anywhere]" data-slot={slot}>
        {name}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 font-medium" data-slot={slot} title={name}>
      <span aria-hidden className="min-w-0 truncate">
        {parts.head}
      </span>
      <span aria-hidden className="shrink-0 whitespace-pre">
        {parts.tail}
      </span>
      <span className="sr-only">{name}</span>
    </span>
  );
}
