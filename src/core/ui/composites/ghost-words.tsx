import { ghostText } from "@/core/lib/ghost-text";

/**
 * Words as grey bars, for an outline: as long as the words, so what wraps on the page wraps here too, and
 * without the words themselves (`ghostText`). Every loading screen goes to every role (`ByRole`), so what only
 * one role's page says is drawn with this: held by `src/app/outline-words.test.tsx`.
 */
export function GhostWords({ children }: { children: string }) {
  return (
    <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
      {ghostText(children)}
    </span>
  );
}
