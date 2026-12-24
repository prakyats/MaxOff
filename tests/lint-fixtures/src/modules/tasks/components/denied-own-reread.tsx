"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Nobody tapped for these: on a dead signal each would load the whole page. */
export function ReadsByItself({
  changes,
}: {
  changes: { subscribe: (hear: () => void) => () => void };
}) {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
    const timer = window.setTimeout(() => router.refresh(), 1_000);
    const onVisible = () => router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => window.clearTimeout(timer);
  }, [router]);
  setTimeout(() => router.refresh(), 5);
  changes.subscribe(() => router.refresh());
  return null;
}
