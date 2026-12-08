"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { useTabPrefetchLeft } from "@/core/ui/navigation/tab-prefetch-gate";

/**
 * A plain `Link` whose prefetch waits until `waitForTab`'s own has left
 * (`navigation/tab-prefetch-gate.ts`): a server component's row (Today's own task rows,
 * `ApprovalPersonRow`) that must not prefetch ahead of the bar. The tap is a `Link`'s as ever.
 */
export function TabGatedLink({
  waitForTab,
  ...props
}: ComponentProps<typeof Link> & { waitForTab: string }) {
  const tabLeft = useTabPrefetchLeft(waitForTab);
  // pressable: none (a wrapper: the caller's className carries the row's pressed state)
  return <Link {...props} {...(tabLeft ? {} : { prefetch: false })} />;
}
