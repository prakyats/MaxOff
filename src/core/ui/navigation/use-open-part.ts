"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { openParts, withPart } from "./open-parts";
import { replaceViewAddress } from "./view-address";

/**
 * Whether a folded part of the screen is open in full, and the way to open or fold it (§14.2 d, g). It
 * opens on the tap; the address follows (`replaceViewAddress`: no history). When the address changes by
 * another hand (the tab tapped again, Back to an entry with the part open), the part follows it, so what
 * is on screen and what Back finds are always the same.
 */
export function useOpenPart(part: string): [open: boolean, keepOpen: (open: boolean) => void] {
  const params = useSearchParams();
  const inAddress = openParts(params).includes(part);
  const [open, setOpen] = useState(inAddress);
  const [seen, setSeen] = useState(inAddress);
  if (inAddress !== seen) {
    setSeen(inAddress);
    setOpen(inAddress);
  }
  const keepOpen = (now: boolean) => {
    setOpen(now);
    const { pathname, search, hash } = window.location;
    replaceViewAddress(withPart(`${pathname}${search}${hash}`, part, now));
  };
  return [open, keepOpen];
}
