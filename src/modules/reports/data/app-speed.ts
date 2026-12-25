import "server-only";

import { createServerSupabase } from "@/core/db/server";
import type { ISODate } from "@/core/time";

import {
  type AppSpeed,
  SCREEN_NAMES,
  slowestFirst,
  type SpeedGroup,
  type SpeedScreen,
} from "../domain/app-speed";

/**
 * App speed (owner 23 and 24 Dec 2026; DATA-MODEL §9.z): how fast screens open on the team's phones and
 * laptops, counted apart. The tables are nobody's to read or write: `app_speed_add` and
 * `app_speed_add_laptop` count one device's times and keep nothing about the caller, and
 * `app_speed_devices` answers the Owner alone, typical times and never a count.
 */

/** Counts one device's times: each screen's pattern with its milliseconds. */
export async function addAppSpeed(
  version: string,
  times: Record<string, number[]>,
  laptop: boolean,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc(laptop ? "app_speed_add_laptop" : "app_speed_add", {
    p_version: version,
    p_times: times,
  });
  if (error) throw error;
}

/** How fast the screens open, for the Owner (`reports.all`; the database refuses anyone else). */
export async function getAppSpeed(): Promise<AppSpeed> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("app_speed_devices");
  if (error) throw error;
  const group = (laptop: boolean): SpeedGroup => {
    const screens = data.flatMap((row): SpeedScreen[] => {
      if (row.laptop !== laptop) return [];
      // The generated types cannot say it: null is every screen together, and nothing to compare with.
      const pattern = row.screen as string | null;
      // A screen MaxOff no longer has, or a name a device made up, is not one of the page's.
      const name = pattern === null ? "All screens" : SCREEN_NAMES[pattern];
      if (name === undefined) return [];
      return [
        {
          key: pattern ?? "all",
          name,
          ms: row.now_ms,
          // Null too: no release has openings enough, so the last 7 days together.
          since: row.since as ISODate | null,
          before: row.before_ms as number | null,
          days: row.days as (number | null)[],
        },
      ];
    });
    return {
      all: screens.find(({ key }) => key === "all") ?? null,
      screens: slowestFirst(screens.filter(({ key }) => key !== "all")),
    };
  };
  return { phones: group(false), laptops: group(true) };
}
