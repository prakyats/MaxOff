import "server-only";

import { z } from "zod";

import {
  APP_SPEED_AT_ONCE,
  LONGEST_OPEN_MS,
  SHARED_SCREENS,
} from "@/core/observability/screen-speed";

import * as repo from "../data/app-speed";

const version = z.string().min(1).max(40);
const times = z.record(
  z.string(),
  z.array(z.number().int().min(0).max(LONGEST_OPEN_MS)).max(APP_SPEED_AT_ONCE),
);
/** A phone's times, or a laptop's under the word that says so. */
const appSpeedSchema = z.union([
  z.object({ version, times }),
  z.object({ version, laptop: times }),
]);

/**
 * The reports module's **background call** (ARCHITECTURE §4.4), `POST /api/app-speed`: a phone's or a
 * laptop's times, counted without a name (`core/observability/app-speed.ts`). Every member's sends them, so there
 * is no permission to ask for: the route has refused anyone who is not a signed-in active member, and
 * `app_speed_add` does too. A screen that is not timed here is left out and the others are kept: a phone
 * can still run the version before this one, whose screens had other names.
 */
export async function countAppSpeed(input: unknown): Promise<null> {
  const sent = appSpeedSchema.parse(input);
  const laptop = "laptop" in sent;
  const timed = Object.entries(laptop ? sent.laptop : sent.times).filter(
    ([screen, ms]) => SHARED_SCREENS.includes(screen) && ms.length > 0,
  );
  if (timed.length > 0) {
    await repo.addAppSpeed(sent.version, Object.fromEntries(timed), laptop);
  }
  return null;
}
