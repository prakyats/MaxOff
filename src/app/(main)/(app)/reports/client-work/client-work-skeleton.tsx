import type { ReactNode } from "react";

import { ByClientSkeleton } from "@/modules/reports";

/**
 * Client work · By client while it loads (v3.9), traced: the four tiles, then the "Clients" heading,
 * the laptop's column row and the client rows in the rows' own grid (`ByClientSkeleton`).
 */
export function ClientWorkSkeleton({
  slot = "loading-client-work-report",
  strip,
}: {
  /** The route's `loading.tsx` passes its own, so the page's streamed fallback is the only one. */
  slot?: string;
  /** The four facts' line, by the period asked for. */
  strip: ReactNode;
}) {
  return <ByClientSkeleton slot={slot} strip={strip} />;
}
