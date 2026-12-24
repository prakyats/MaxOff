import "server-only";

import { createServerSupabase } from "@/core/db/server";

import { type SettingsOverview, toSettingsOverview } from "../domain/overview";

/**
 * What each line of the Settings page says is set now, in **one** read (`settings_overview()`,
 * DATA-MODEL §6 "The calm Settings' reads"): under the caller's own policies, a key only for a section
 * they may open; Crew are refused by the database.
 */
export async function readSettingsOverview(): Promise<SettingsOverview> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("settings_overview");
  if (error) throw error;
  return toSettingsOverview(data);
}
