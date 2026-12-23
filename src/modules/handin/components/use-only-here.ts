"use client";

import { useMemo } from "react";

import { onlyHere } from "../domain/rows";

import { useAdding, type Whose } from "./adding";

/**
 * How many of this device's files aren't in and are known to nobody else (`onlyHere`), kept live.
 * `counted`: the keys of the viewer's own files MaxOff counts as not in already.
 */
export function useOnlyHere(
  { taskId, version, viewerId, onBehalfOf }: Whose,
  counted: readonly string[],
): number {
  const whose = useMemo<Whose>(
    () => ({ taskId, version, viewerId, onBehalfOf }),
    [taskId, version, viewerId, onBehalfOf],
  );
  const { files } = useAdding(whose);
  return onlyHere(files.values(), new Set(counted)).length;
}
