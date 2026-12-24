"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";

import { forgetWaits, LateScreen } from "./late-screen";

/** Whether what the app opened with here has been left: `at` names what stands here now. */
export function useLeftFirst(at: string): boolean {
  const [opened] = useState(at);
  const [left, setLeft] = useState(false);
  if (!left && at !== opened) setLeft(true);
  useEffect(() => forgetWaits(at), [at]);
  return left;
}

/**
 * A `<Suspense>` around what is come to inside the app, never around what the app opened with (ARCHITECTURE
 * §14.1, "A page's own outline is the first thing there"): `left` comes from `useLeftFirst`.
 *
 * **Why there is one:** when a page turns out to be gone, or not theirs, or fails, while its outline is still on
 * its way, React needs a place to hold it. With none it starts over and over and ends on "This page couldn't
 * load" (`quick-tap.spec.ts`). **Why not at first:** on a cold opening the outermost one is what React sends
 * first, an empty "Loading" before the page's own outline (`first-outline.spec.ts`).
 *
 * The children mount anew the moment it comes, which is the moment `at` changes: use it only where they do
 * anyway (a new screen, a tab's own page).
 */
export function AfterFirst({
  at,
  left,
  children,
}: {
  at: string;
  left: boolean;
  children: ReactNode;
}) {
  return left ? <Suspense fallback={<LateScreen at={at} />}>{children}</Suspense> : children;
}

/**
 * The pages under a layout with tabs. `RouteTransition` counts the whole record as one screen (`route-key.ts`),
 * so a record opened cold and then another of its tabs needs the same here.
 */
export function TabPages({ children }: { children: ReactNode }) {
  const at = usePathname();
  const left = useLeftFirst(at);
  return (
    <AfterFirst at={at} left={left}>
      {children}
    </AfterFirst>
  );
}
