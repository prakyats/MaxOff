"use client";

import { useEffect } from "react";

/**
 * Where work is stuck's "Lata 3 · Yours 1" (v3.10) opens Client work · By Admin at that Admin's
 * card (`#admin-‹id›`). The cards stream in after the address is read, so the browser's own jump
 * to the hash finds nothing: this, drawn with the cards, brings the card into view once. It writes
 * no history. v3.11: Tasks by person's rows too (`#person-‹id›`, Month's "‹Name›'s tasks").
 */
export function ScrollToHashCard({ prefix = "admin-" }: { prefix?: string }) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id.startsWith(prefix)) return;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [prefix]);
  return null;
}
