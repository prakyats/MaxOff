import "server-only";

import { z } from "zod";

import {
  APP_SPEED_AT_ONCE,
  LONGEST_OPEN_MS,
  SHARED_SCREENS,
} from "@/core/observability/screen-speed";

import * as repo from "../data/app-speed";

const appSpeedSchema = z.object({
  version: z.string().min(1).max(40),
  times: z.record(
    z.string(),
    z.array(z.number().int().min(0).max(LONGEST_OPEN_MS)).max(APP_SPEED_AT_ONCE),
  ),
});

/**
 * The reports module's **background call** (ARCHITECTURE §4.4), `POST /api/app-speed`: a phone's times,
 * counted without a name (`core/observability/app-speed.ts`). Every member's phone sends them, so there
 * is no permission to ask for: the route has refused anyone who is not a signed-in active member, and
 * `app_speed_add` does too. A screen that is not timed here is left out and the others are kept: a phone
 * can still run the version before this one, whose screens had other names.
 */
export async function countAppSpeed(input: unknown): Promise<null> {
  const { version, times } = appSpeedSchema.parse(input);
  const timed = Object.entries(times).filter(
    ([screen, ms]) => SHARED_SCREENS.includes(screen) && ms.length > 0,
  );
  if (timed.length > 0) await repo.addAppSpeed(version, Object.fromEntries(timed));
  return null;
}
