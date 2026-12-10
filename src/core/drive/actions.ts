"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createServerSupabase } from "@/core/db/server";
import { action, ok, type Result } from "@/core/errors";
import { assertPermission } from "@/core/permissions/server";

import { DRIVE_SETTINGS_PATH, revokeGrant, storedGrant } from "./connect";

/**
 * Settings → Google Drive → Disconnect (v4.0, `drive.manage`, Owner only): `drive_disconnect()`
 * drops the tokens and keeps the history (audited by the database); Google is asked to forget
 * MaxOff's access after the response (`after()`, best effort), so the Owner never waits on Google
 * (v4.0 walk: "Disconnecting…" took 5–8 s while the revoke ran in line). Nothing in Drive is moved or deleted. A database error is
 * thrown as it came: `action()` maps it (UNAUTHENTICATED, FORBIDDEN).
 */
export const disconnectDrive = action(async (): Promise<Result<null>> => {
  const member = await assertPermission("drive.manage");
  const grant = await storedGrant(member.id);
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("drive_disconnect");
  if (error) throw error;
  after(() => revokeGrant(grant));
  revalidatePath(DRIVE_SETTINGS_PATH);
  return ok(null);
});
