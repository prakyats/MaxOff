import "server-only";

import { createServerSupabase } from "@/core/db/server";

import type { ExportMode, SectionName } from "../domain/everything";

/**
 * The fact of an export (DATA-MODEL `export_record`, `export_state`): never its content. Both
 * functions refuse anyone without `reports.all`.
 */

/** The last export's time and whether Full is suggested today: the export page's one read. */
export async function getExportState(): Promise<{ lastAt: string | null; suggestFull: boolean }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("export_state", { p_kind: "everything" }).single();
  if (error) throw error;
  return { lastAt: data.last_at, suggestFull: data.suggest_full };
}

/** Records the export (kind, mode, size, section names) and returns its time. */
export async function recordExport(input: {
  mode: ExportMode;
  bytes: number;
  sections: readonly SectionName[];
}): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("export_record", {
    p_kind: "everything",
    p_mode: input.mode,
    p_bytes: input.bytes,
    p_sections: [...input.sections],
  });
  if (error) throw error;
  return data;
}
