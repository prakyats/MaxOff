"use client";

import type { ComponentProps } from "react";

import { UploadIcon } from "lucide-react";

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
  return (
    <AfterPage
      load={loadAdder}
      props={props}
      fallback={
        // The add area's own idle layout, its buttons not yet live: nothing moves when the real
        // one replaces it (owner's walk, 18 Dec 2026: a one-line stand-in grew into it).
        <div className="flex min-w-0 flex-col gap-3" data-slot="handin-adder-pending" aria-busy>
          <div className="md:border-control-border flex min-w-0 flex-col items-start gap-2 md:items-center md:rounded-lg md:border md:border-dashed md:p-5 md:text-center">
            <span className="hidden md:flex md:flex-col md:items-center md:gap-1">
              <UploadIcon aria-hidden className="text-muted-foreground size-5" />
              <span className="text-sm">Drop files or folders here</span>
            </span>
            <div className="flex flex-wrap gap-2 md:justify-center">
              <Button disabled>
                <span className="md:hidden">Add photos and videos</span>
                <span className="hidden md:inline">Choose files</span>
              </Button>
              <Button disabled className="hidden md:inline-flex">
                Choose a folder
              </Button>
            </div>
            <span className="text-muted-foreground hidden text-xs md:inline">
              Any file, any size. Folders are kept as they are.
            </span>
          </div>
        </div>
      }
    />
  );
}
