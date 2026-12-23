import { z } from "zod";

import { businessDateProblem, notADate } from "./business-date";
import { toISTDate } from "./ist";

/**
 * The zod half of `business-date.ts`, for the modules' schemas. A file of its own, never in the index:
 * the index is on every screen, and zod is not. A refused date stops the checks after it, which count days
 * from it.
 */

/** A business date as a form sends it (`2026-12-22`), with the module's own words for a missing one. */
export function businessDate(missing: string) {
  return z.string({ error: missing }).superRefine((value, context) => {
    const problem = businessDateProblem(value, missing);
    if (problem) context.addIssue({ code: "custom", message: problem, continue: false });
  });
}

const instant = z.iso.datetime({ offset: true });

/** A business moment (a deadline, an event's times), held to the same years by its IST day. */
export function businessInstant(missing: string) {
  return z.string({ error: missing }).superRefine((value, context) => {
    const problem = instant.safeParse(value).success
      ? businessDateProblem(toISTDate(value), missing)
      : notADate(value, missing);
    if (problem) context.addIssue({ code: "custom", message: problem, continue: false });
  });
}
