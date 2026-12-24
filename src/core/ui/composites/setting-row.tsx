import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { markLive, VIEW_LINK_ATTRIBUTE } from "@/core/ui/navigation/attributes";

const ROW =
  "flex min-h-12 soft:min-h-(--row-h) w-full items-center gap-3 px-4 py-2.5 text-left text-sm";
/** Inside the line: a card cuts off what is drawn outside its lines. */
const RING =
  "focus-visible:ring-ring rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * One setting on one line (Me, v7.5): its name, its value on the right, and › when it opens
 * something (a page by `href`, a sheet by `onOpen`). Nothing is explained here: what it opens says
 * the rest. At large system text the value drops under the name rather than off the screen.
 */
export function SettingRow({
  title,
  value,
  trailing,
  href,
  replace,
  onOpen,
  slot,
  icon,
}: {
  title: ReactNode;
  value?: ReactNode;
  /** A control of its own at the row's end: instead of ›, or beside it when the row opens something too. */
  trailing?: ReactNode;
  href?: string;
  /**
   * A one-time step (§14.2 e): it takes this page's place in the history, also for a tap made before the
   * page is live (§14.2 l). From a client component only: the link marks itself live.
   */
  replace?: boolean;
  onOpen?: () => void;
  slot: string;
  /** Instead of › when the row acts at once (Reload app). */
  icon?: ReactNode;
}) {
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="text-name min-w-0 break-words">{title}</span>
        {value ? (
          <span
            className="text-muted-foreground min-w-0 text-(length:--fact-size) leading-(--fact-line) break-words"
            data-slot={`${slot}-value`}
          >
            {value}
          </span>
        ) : null}
      </span>
      {onOpen ? null : trailing}
      {href || onOpen
        ? (icon ?? (
            <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          ))
        : null}
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        {...(replace ? { replace, ref: markLive, [VIEW_LINK_ATTRIBUTE]: "" } : {})}
        data-slot={slot}
        className={cn(ROW, "pressable-row", RING)}
      >
        {body}
      </Link>
    );
  }
  if (onOpen) {
    const button = (
      <button
        type="button"
        onClick={onOpen}
        data-slot={slot}
        className={cn(ROW, "pressable-row", RING, trailing && "min-w-0 flex-1")}
      >
        {body}
      </button>
    );
    // Beside it, never in it: a button holds no control of its own.
    return trailing ? (
      <div className="flex items-center pr-0.5 md:pr-2">
        {button}
        {trailing}
      </div>
    ) : (
      button
    );
  }
  return (
    <div data-slot={slot} className={cn(ROW, trailing && "py-0.5 pr-0.5 md:pr-2")}>
      {body}
    </div>
  );
}
