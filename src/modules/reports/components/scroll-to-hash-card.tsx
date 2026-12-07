"use client";

import { useEffect } from "react";

/**
 * Where work is stuck's "Lata 3 · Yours 1" (v3.10) opens Client work · By Admin at that Admin's
 * card (`#admin-‹id›`). The cards stream in after the address is read, so the browser's own jump
 * to the hash finds nothing: this, drawn with the cards, brings the card into view once. It writes
 * no history.
 */
export function ScrollToHashCard() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id.startsWith("admin-")) return;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}
