"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { unasked } from "@/core/ui/navigation/reread";

/**
 * Keeps Settings → Google Drive true when the Owner comes back to it (v4.0 walk, 26 Nov): a tab
 * left open while Google's consent ran in another tab, and a page brought back from the
 * back-forward cache (Back from Google), both showed the old state until a reload. Coming back
 * into view re-reads the status in place: `router.refresh()` adds no history entry (§14.2) and
 * nothing polls while the page is hidden.
 */
export function DriveStatusRefresh() {
  const router = useRouter();
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") unasked(() => router.refresh(), "here");
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) unasked(() => router.refresh(), "here");
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);
  return null;
}
