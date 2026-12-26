"use client";

import { ChevronRightIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/core/lib/utils";
import { useLessData } from "@/core/ui/navigation/less-data";

import { OverlayLink } from "./overlay-link";

/**
 * The person a window is about, by name at its head (`ReviewSheet`'s title, or the line under it):
 * the name opens their page (owner 26 Dec 2026). The window goes first, so Back finds the list with
 * nothing open (`OverlayLink`). It looks and wraps as the plain name did, with a quiet › behind it;
 * the 44 px to tap lie over the room around it and move nothing; a long name wraps before the window's ✕. Radix
 * gives a window's first focus to no link, so the name never takes it. Their page is read ahead
 * only under a pointer or a finger, as a row's window is.
 */
export function WindowPerson({
  memberId,
  name,
  held = false,
}: {
  memberId: string;
  name: string;
  /** The window can't be left just now (its Approve is on its way): the name does nothing, as its ✕. */
  held?: boolean;
}) {
  const router = useRouter();
  const lessData = useLessData();
  const href = `/people/${memberId}`;
  // The last word and the arrow stay on one line.
  const cut = name.lastIndexOf(" ") + 1;
  const ahead = () => {
    if (!lessData && !held) router.prefetch(href);
  };
  return (
    <OverlayLink
      href={href}
      prefetch={false}
      data-slot="window-person"
      aria-disabled={held || undefined}
      onPointerEnter={ahead}
      onPointerDown={ahead}
      onClick={(event) => {
        if (held) event.preventDefault();
      }}
      className={cn(
        "focus-visible:ring-ring relative inline-block max-w-[calc(100%-0.75rem)] rounded-md break-words underline-offset-4 outline-none focus-visible:ring-2",
        "after:absolute after:-inset-y-3 after:right-0 after:-left-2 after:content-['']",
        held ? "cursor-default" : "hover:underline",
      )}
    >
      {name.slice(0, cut)}
      <span className="whitespace-nowrap">
        {name.slice(cut)}
        <ChevronRightIcon
          aria-hidden
          className="text-faint ms-0.5 -me-1 inline size-4 align-[-0.125em]"
        />
      </span>
    </OverlayLink>
  );
}
