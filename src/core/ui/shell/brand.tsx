import Link from "next/link";

import { cn } from "@/core/lib/utils";

/** The MaxOff wordmark, linking to the viewer's home (the mark alone in the sidebar's rail). */
export function Brand({ href, className }: { href: string; className?: string }) {
  return (
    <Link
      href={href}
      data-tip="MaxOff"
      className={cn(
        "pressable",
        // A 44px target on a phone (ARCHITECTURE §14.1): it is the way home from every screen.
        "focus-visible:ring-ring flex min-h-11 items-center gap-2 rounded-md outline-none focus-visible:ring-2 md:min-h-0",
        className,
      )}
    >
      <span
        aria-hidden
        className="bg-logo text-logo-foreground flex size-7 items-center justify-center rounded-md text-xs font-semibold"
      >
        M
      </span>
      <span className="text-sm font-semibold tracking-tight group-data-[state=rail]/sidebar:sr-only">
        MaxOff
      </span>
    </Link>
  );
}
