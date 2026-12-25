"use client";

import { useEffect, useEffectEvent } from "react";

/** Runs `run` once as what it stands in is shown: a sheet of actions asks for their windows' code (`tapPart`). */
export function WhenShown({ run }: { run: () => void }): null {
  const onShown = useEffectEvent(run);
  useEffect(() => onShown(), []);
  return null;
}
