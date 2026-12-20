import Link from "next/link";

import { cn } from "@/core/lib/utils";

/** The MaxOff mark, the "M" square: the wordmark's and the sidebar rail's (owner 20 Dec 2026). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-logo text-logo-foreground flex size-7 items-center justify-center rounded-md text-xs font-semibold",
        className,
      )}
    >
      M
    </span>
  );
}

/**
 * The MaxOff wordmark, linking to the viewer's home. In the sidebar the word fades with the labels
 * while the sidebar changes width, and the rail draws the mark alone at the same place
 * (`sidebar.tsx`).
 */
export function Brand({ href, className }: { href: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "pressable",
        // A 44px target on a phone (ARCHITECTURE §14.1): it is the way home from every screen.
        "focus-visible:ring-ring flex min-h-11 items-center gap-2 rounded-md outline-none focus-visible:ring-2 md:min-h-0",
        className,
      )}
    >
      <BrandMark />
      <span className="text-sm font-semibold tracking-tight transition-opacity duration-[120ms] group-data-[quiet]/sidebar:opacity-0 group-data-[state=rail]/sidebar:opacity-0 motion-reduce:transition-none">
        MaxOff
      </span>
    </Link>
  );
}
