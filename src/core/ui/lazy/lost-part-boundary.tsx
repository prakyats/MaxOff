"use client";

import { Component, type ReactNode, useEffect } from "react";

import { isLostChunkError } from "@/core/ui/action/stale-deploy";
import { reportLazyFailure } from "@/core/ui/lazy/lazy-failed";

/**
 * Tells the window from an effect, never from `componentDidCatch`: a file lost while the page
 * starts is caught in the same commit that mounts the update notice, before its listener is on.
 */
function LostPart({ error }: { error: unknown }) {
  useEffect(() => reportLazyFailure(error), [error]);
  return null;
}

/**
 * Keeps the page when the file of the part inside does not load: the part is left out and the
 * window is told, as `AfterPage` does. For a part the server draws, which `AfterPage` would bring
 * in late (`PushBanner`). A part nobody may miss says so in its place: `instead` (Today's approvals,
 * `today/lost-rows.tsx`). Any other error goes on to the screen's own error page.
 *
 * A plain class on purpose: Next's `catchError` does the same, but its import put 9 KB on the first
 * load of every signed-in page (measured 22 Dec 2026).
 */
export class LostPartBoundary extends Component<
  { children: ReactNode; instead?: ReactNode },
  { caught: { error: unknown } | null }
> {
  override state: { caught: { error: unknown } | null } = { caught: null };

  static getDerivedStateFromError(error: unknown) {
    return { caught: { error } };
  }

  override render() {
    const { caught } = this.state;
    if (!caught) return this.props.children;
    if (!isLostChunkError(caught.error)) throw caught.error;
    return (
      <>
        <LostPart error={caught.error} />
        {this.props.instead}
      </>
    );
  }
}
