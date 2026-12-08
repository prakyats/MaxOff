"use client";

import type { ReactNode } from "react";

/**
 * A compare row that brings its Admin's card into view (By Admin v2). A scroll, never a link: a
 * hash would add a history entry, and the view controls never do (ARCHITECTURE §14.2 d).
 */
export function ScrollToCard({
  target,
  label,
  className,
  children,
}: {
  target: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // pending: none — it only scrolls.
    <button
      type="button"
      aria-label={label}
      className={`pressable ${className ?? ""}`}
      onClick={() =>
        document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    >
      {children}
    </button>
  );
}
