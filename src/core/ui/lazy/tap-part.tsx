"use client";

import { type ComponentType, useEffect, useState } from "react";

/**
 * A part a tap opens (a dialog, a sheet): its code comes a moment before that tap (`ahead`: as the ⋯ that leads to
 * it is reached or opens, `DropdownMenu`), or with it, and is drawn **as soon as it is there**.
 *
 * **Why not `next/dynamic`** (the owner's walk, 24 Dec 2026): it draws the part behind an empty Suspense boundary,
 * and React keeps whatever follows such a boundary back until 300 ms after it first stood empty, also when the
 * code has long arrived. After "Edit task" the menu went and for 350 ms nothing was on the screen. Held in state,
 * as `AfterPage` does, a part that is here is drawn with the tap itself.
 *
 * Nothing stands in its place until it comes. When it can't be had, the error is thrown as `next/dynamic` throws
 * it: the screen's own error page, or the `LostPartBoundary` around it, says so.
 */
export function tapPart<P extends object>(load: () => Promise<ComponentType<P>>) {
  let part: ComponentType<P> | null = null;
  const bring = async () => (part = await load());

  function TapPart(props: P) {
    const [Part, setPart] = useState(() => part);
    const [lost, setLost] = useState<{ error: unknown } | null>(null);
    const missing = Part === null;
    useEffect(() => {
      if (!missing) return;
      let cancelled = false;
      bring().then(
        (component) => {
          if (!cancelled) setPart(() => component);
        },
        (error: unknown) => {
          if (!cancelled) setLost({ error });
        },
      );
      return () => {
        cancelled = true;
      };
    }, [missing]);
    if (lost) throw lost.error;
    return Part ? <Part {...props} /> : null;
  }

  return Object.assign(TapPart, {
    /** Asks for the code before the tap. A failure is left to the tap, which asks again. */
    ahead: () => void bring().catch(() => undefined),
  });
}
