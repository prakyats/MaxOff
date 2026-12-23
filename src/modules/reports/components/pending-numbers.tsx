"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Tasks by person's loading screen below its buttons, from the address it is going to (a loading screen
 * gets no search params): a line a person, or every number when that is what was asked for.
 */
export function PendingNumbers({ lines, all }: { lines: ReactNode; all: ReactNode }) {
  return useSearchParams().get("all") === "1" ? all : lines;
}
