import { keepTogetherParts } from "@/core/lib/keep-together";

/**
 * A short line drawn so a time range, a time and a date never split across lines, and no line
 * starts with "·" (owner's v6.5 walk, 20 Dec 2026; `core/lib/keep-together`). Each whole piece is a
 * span that does not wrap; the words are unchanged.
 */
export function KeepTogether({ text }: { text: string }) {
  return (
    <>
      {keepTogetherParts(text).map((part, index) =>
        part.whole ? (
          <span key={index} className="whitespace-nowrap">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
