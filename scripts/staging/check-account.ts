/**
 * Whose Google Drive the `drive-copy-check` job may work in (`drive-copy.check.ts`). A Drive of at most 20 GB is a
 * test account's, so the studio's own can never be the one it writes to. A bigger one only when its owner has named
 * it: `DRIVE_CHECK_ACCOUNT`, compared with what Google itself says the connection is. Once an account is named, no
 * other will do, whatever its size. The answer never holds an address: the job's log is public.
 */
export const TEST_DRIVE_AT_MOST = 20_000_000_000;

/** Why the check may not work in this Drive; null when it may. */
export function refusedDrive(
  connected: { email: string; totalBytes: number | null },
  named: string | undefined,
): string | null {
  const wanted = named?.trim().toLowerCase() ?? "";
  if (wanted !== "")
    return connected.email.trim().toLowerCase() === wanted
      ? null
      : "Staging is connected to another Google account than DRIVE_CHECK_ACCOUNT names. Nothing was made there.";
  return connected.totalBytes !== null && connected.totalBytes <= TEST_DRIVE_AT_MOST
    ? null
    : "This Drive is bigger than a test account's, and DRIVE_CHECK_ACCOUNT doesn't name it. Nothing was made there.";
}
