import "server-only";

import { createServerSupabase } from "@/core/db/server";
import type { ISODate } from "@/core/time";

import type { UndatedDeliverable } from "../domain/dates";

/**
 * v3.16: the caller's own clients' undated deliverables (`my_undated_deliverables()`, migration
 * `v316_dates_first`, pgTAP 184): an Admin's, never another Admin's; projects.manage, else
 * FORBIDDEN. Counts and names only.
 */
export async function listMyUndated(): Promise<UndatedDeliverable[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("my_undated_deliverables");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    itemId: row.item_id,
    title: row.title,
    projectId: row.project_id,
    projectName: row.project_name,
    clientId: row.client_id,
    clientName: row.client_name,
    cycleLabel: row.cycle_label,
    since: row.since as ISODate,
  }));
}
