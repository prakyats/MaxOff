"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { rereadByItself } from "@/core/ui/navigation/own-reread";

/** After a person's own tap; and by itself through the one way. */
export function ReadsWell() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setTimeout(() => rereadByItself(() => router.refresh()), 1_000);
    return () => window.clearTimeout(timer);
  }, [router]);
  return <button type="button" onClick={() => router.refresh()} />;
}
