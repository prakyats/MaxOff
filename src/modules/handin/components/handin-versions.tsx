"use client";

import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";

export type HandinVersionView = {
  key: string;
  label: string;
  /** A version sent back: an attention dot before its label. */
  sentBack: boolean;
  body: ReactNode;
};

/**
 * v5.0 layout (direction B, owner 18 Dec 2026): the Hand-in panel's head with its v2 / v1 switch
 * and the version shown under it. The switch is a **view control** (ARCHITECTURE §14.2 d): it
 * changes what the panel shows and never adds a history step. Every version's body stays mounted
 * and the others are only hidden, so files uploading into the open version keep going while an
 * earlier one is read. The bodies are drawn on the server; this part only chooses.
 */
export function HandinVersions({ head, views }: { head: ReactNode; views: HandinVersionView[] }) {
  const [shown, setShown] = useState(views[0]?.key ?? "");
  return (
    <>
      <header className="border-border flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-1.5">
        {head}
        {views.length > 1 ? (
          <div
            role="group"
            aria-label="Versions"
            data-slot="handin-version-switch"
            className="bg-muted ml-auto flex gap-1 rounded-lg p-1"
          >
            {views.map((view) => (
              <button
                key={view.key}
                type="button"
                aria-pressed={view.key === shown}
                data-slot="handin-version-option"
                onClick={() => setShown(view.key)}
                className={cn(
                  "pressable text-muted-foreground focus-visible:ring-ring flex min-h-11 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 md:min-h-7",
                  view.key === shown && "bg-background text-foreground shadow-sm",
                )}
              >
                {view.sentBack ? (
                  <span aria-hidden className="bg-attention mr-1.5 size-1.5 rounded-full" />
                ) : null}
                {view.label}
                {view.sentBack ? <span className="sr-only"> (changes requested)</span> : null}
              </button>
            ))}
          </div>
        ) : null}
      </header>
      {views.map((view) => (
        <div
          key={view.key}
          hidden={view.key !== shown}
          data-slot="handin-version-view"
          data-version={view.key}
          className="min-w-0"
        >
          {view.body}
        </div>
      ))}
    </>
  );
}
