import "server-only";

import { createServerSupabase } from "@/core/db/server";

import type { HeldEmails } from "./held-emails";

/**
 * Today's and yesterday's emails the daily limit held back, by the limit that held them
 * (`emails_held_back()`; `settings.manage`, the Owner: for an Admin the database answers with none).
 */
export async function readHeldEmails(): Promise<HeldEmails> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("emails_held_back");
  if (error) throw error;
  const held = (yesterday: boolean) => {
    const by = (cap: string) =>
      data.find((row) => row.yesterday === yesterday && row.cap === cap)?.held ?? 0;
    return { orgCap: by("org_cap"), memberCap: by("member_cap") };
  };
  return { today: held(false), yesterday: held(true) };
}
