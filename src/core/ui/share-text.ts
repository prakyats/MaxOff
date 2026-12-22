"use client";

/**
 * Hands words to somebody outside MaxOff: the phone's own share sheet, or, where there is none (a laptop), the
 * clipboard. Called from a tap, before anything is awaited, as both ask. Backing out of the sheet is no failure.
 */
export async function shareOrCopy(
  text: string,
): Promise<"shared" | "copied" | "closed" | "failed"> {
  if (isPhoneShare()) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "closed";
      // Refused by the browser: the clipboard is still there.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** A phone or a tablet that can share. A laptop's own share window is no help with a message. */
export function isPhoneShare(): boolean {
  return typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
}
