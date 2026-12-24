/** What a held tap needs to know of the step back under way (`overlay-history.ts`). */
export interface HeldTapEnv {
  /** A closed layer's own step back has been asked for and has not landed. */
  landing: () => boolean;
  /** Runs its argument once it has, inside the popstate's dispatch. */
  landed: (fn: () => void) => void;
}

/** The link to a page of the app a plain tap was made on; null for any other tap. */
function pageLink(event: MouseEvent): HTMLAnchorElement | null {
  // A script's own click (the tap made again below) is never held.
  if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return null;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  return link;
}

/**
 * A link tapped while a closed layer's own step back is still landing (a sheet's Cancel, then at
 * once the header's back, a tab or a row, on a busy phone). Taken there and then, the header's back
 * counts its steps from the closed layer's entry and goes a page too far, and Next drops any other
 * move when the popstate arrives in the middle of it, so the tap did nothing (v7.0). It waits
 * instead, and the same tap is made once the step has landed; of several, the last one.
 */
export function createHeldTap(env: HeldTapEnv): (event: MouseEvent) => void {
  let held: HTMLAnchorElement | null = null;
  return (event) => {
    if (!env.landing()) return;
    const link = pageLink(event);
    if (!link) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const waiting = held !== null;
    held = link;
    if (waiting) return;
    env.landed(() => {
      // Out of the popstate's dispatch: Next's restore of the entry it landed on comes first.
      window.setTimeout(() => {
        const last = held;
        held = null;
        if (last?.isConnected) last.click();
      }, 0);
    });
  };
}
