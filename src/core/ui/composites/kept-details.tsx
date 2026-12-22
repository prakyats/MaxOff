"use client";

import { useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { openParts, withPart } from "@/core/ui/navigation/open-parts";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";

/**
 * A native `<details>` that Back finds as it was left (§14.2 d, g): "See all 8" opened, one of the lower
 * rows tapped, and the way back lands on that row again, not on a folded list. What is open stands in the
 * address, so it adds no history. Its rows stay the server's; before the page has hydrated it opens and
 * folds by itself, as any `<details>`.
 */
export function KeptDetails({
  part,
  slot,
  className,
  children,
}: {
  /** Its name in the address. */
  part: string;
  slot: string;
  className?: string;
  children: ReactNode;
}) {
  const params = useSearchParams();
  const [open, setOpen] = useState(() => openParts(params).includes(part));
  return (
    <details
      data-slot={slot}
      className={className}
      open={open}
      onToggle={(event) => {
        const now = event.currentTarget.open;
        if (now === open) return;
        setOpen(now);
        const { pathname, search, hash } = window.location;
        replaceViewAddress(withPart(`${pathname}${search}${hash}`, part, now));
      }}
    >
      {children}
    </details>
  );
}
