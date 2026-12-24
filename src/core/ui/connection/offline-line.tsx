"use client";

import { OFFLINE_MESSAGE, useOnline } from "./online";

/**
 * The offline band's own words, first in a sheet that lies over the band on a phone (Me's, v7.5): its
 * commit buttons wait for the connection, and this says why.
 */
export function OfflineLine() {
  const online = useOnline();
  if (online) return null;
  return (
    <p role="status" data-slot="offline-line" className="text-muted-foreground text-sm">
      {OFFLINE_MESSAGE}
    </p>
  );
}
