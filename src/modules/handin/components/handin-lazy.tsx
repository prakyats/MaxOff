"use client";

import type { ComponentProps } from "react";

import { UploadIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { Button } from "@/core/ui/primitives/button";
import { AfterPage } from "@/core/ui/lazy/after-page";

import type { HandinAdder } from "./handin-adder";

const loadAdder = () => import("./handin-adder").then((module) => module.HandinAdder);

/**
 * The hand-in's interactive parts **loaded after the page** (ARCHITECTURE §19, the first-load
 * diet; `/tasks/[id]`'s budget is never raised): the add area with the upload engine. Until its
 * code is in, its own idle layout stands in, buttons not yet live. Mark done's line is drawn on the
 * server (`HandinDoneSummary`).
 */
export function HandinAdderLazy(props: ComponentProps<typeof HandinAdder>) {
  // Nothing in the version yet: the add area's one row (v5.0 layout), as the real one draws it.
  const compact = (props.listed ?? []).length === 0;
  return (
    <AfterPage
      load={loadAdder}
      props={props}
      fallback={
        // The add area's own idle layout, its buttons not yet live: nothing moves when the real
        // one replaces it (owner's walk, 18 Dec 2026: a one-line stand-in grew into it).
        <div className="flex min-w-0 flex-col gap-3" data-slot="handin-adder-pending" aria-busy>
          <div
            className={cn(
              compact
                ? "flex min-w-0 flex-wrap items-center gap-2"
                : "md:border-control-border flex min-w-0 flex-col items-start gap-2 md:items-center md:rounded-lg md:border md:border-dashed md:p-5 md:text-center",
            )}
          >
            <span
              className={cn(
                "hidden md:flex md:flex-col md:items-center md:gap-1",
                compact && "md:hidden",
              )}
            >
              <UploadIcon aria-hidden className="text-muted-foreground size-5" />
              <span className="text-sm">Drop files or folders here</span>
            </span>
            <div className={cn("flex flex-wrap gap-2", !compact && "md:justify-center")}>
              <Button disabled className="h-auto min-h-11 whitespace-normal md:h-8 md:min-h-0">
                <span className="md:hidden">Add photos and videos</span>
                <span className="hidden md:inline">Choose files</span>
              </Button>
              <Button disabled className="hidden h-11 md:inline-flex md:h-8">
                Choose a folder
              </Button>
            </div>
            <span className="text-muted-foreground hidden text-xs md:inline">
              {compact
                ? "or drop them anywhere on this page"
                : "Any file, any size. Folders are kept as they are."}
            </span>
          </div>
        </div>
      }
    />
  );
}
