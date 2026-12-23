import "server-only";

import { createServerSupabase } from "@/core/db/server";

/**
 * App speed (owner 23 Dec 2026; DATA-MODEL §9.z): how fast screens open on the team's phones. The
 * table is nobody's to read or write: `app_speed_add` counts a phone's times and keeps nothing about
 * the caller.
 */

/** Counts one phone's times: each screen's pattern with its milliseconds. */
export async function addAppSpeed(version: string, times: Record<string, number[]>): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("app_speed_add", { p_version: version, p_times: times });
  if (error) throw error;
}
