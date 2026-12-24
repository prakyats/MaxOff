"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";

export type ListOrder<Key extends string> = { by: Key; reversed: boolean };

/**
 * **A list's orders as quiet words** (owner's rule of 23 Dec 2026, nothing the live page had is lost:
 * the column headings a tap sorted by): "Client · State · Due", the one in use bright, the others
 * grey. A tap orders by it, a second tap turns it round (the arrow). A laptop's: a phone never had
 * them. A view control: it adds no history (§14.2 d).
 */
export function OrderWords<Key extends string>({
  words,
  order,
  onOrder,
  slot,
}: {
  words: readonly { by: Key; label: string }[];
  order: ListOrder<Key>;
  onOrder: (order: ListOrder<Key>) => void;
  slot: string;
}) {
  return (
    <div
      role="group"
      aria-label="Order"
      data-slot={slot}
      className="hidden items-center gap-1.5 text-sm md:ml-auto md:flex"
    >
      {words.map(({ by, label }, index) => {
        const on = order.by === by;
        const Arrow = order.reversed ? ArrowUpIcon : ArrowDownIcon;
        return (
          <span key={by} className="inline-flex items-center gap-1.5">
            {index > 0 ? (
              <span aria-hidden className="text-muted-foreground">
                ·
              </span>
            ) : null}
            {/* pending: none — a view control: it orders what the list holds, saves nothing. */}
            <button
              type="button"
              aria-pressed={on}
              data-order={by}
              title={on ? "Turn it round" : `Order by ${label}`}
              onClick={() => onOrder({ by, reversed: on ? !order.reversed : false })}
              className={cn(
                "pressable-row focus-visible:ring-ring hover:text-foreground inline-flex min-h-8 items-center gap-1 rounded px-1 outline-none focus-visible:ring-2",
                on ? "font-medium" : "text-muted-foreground",
              )}
            >
              {label}
              {on ? <Arrow className="size-3.5" aria-hidden /> : null}
            </button>
          </span>
        );
      })}
    </div>
  );
}
