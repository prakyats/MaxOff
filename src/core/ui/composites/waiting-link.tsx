"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/core/lib/utils";
import { useTabPrefetchLeft } from "@/core/ui/navigation/tab-prefetch-gate";

/**
 * A plain link to another tab's screen that isn't fetched ahead before that tab itself is (`DrillLink`'s
 * `waitForTab`, `navigation/tab-prefetch-gate.ts`). The tap itself is untouched.
 */
export function WaitingLink({
  waitForTab,
  className,
  ...props
}: ComponentProps<typeof Link> & { waitForTab: string }) {
  const left = useTabPrefetchLeft(waitForTab);
  return (
    <Link
      {...props}
      {...(left ? {} : { prefetch: false })}
      className={cn("pressable-row", className)}
    />
  );
}
