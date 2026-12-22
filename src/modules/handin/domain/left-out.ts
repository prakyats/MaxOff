/** What a left-out file's row says of Drive: what is still owed there, or how the last step ended. */
export function leftOutNote(file: {
  cleanup: "cancel" | "trash" | "untrash" | null;
  cleanupFailed: boolean;
  checkDrive: boolean;
  trashedAt: string | null;
  gone: boolean;
}): string | null {
  const { cleanup, cleanupFailed, checkDrive, trashedAt } = file;
  if (file.gone) return "No longer in Drive, so it stays left out.";
  if (cleanup === "untrash") {
    return cleanupFailed ? "Drive didn't put it back yet." : "Putting it back…";
  }
  if (cleanup === null && cleanupFailed) {
    return checkDrive
      ? "Still left out. Check Drive: MaxOff couldn't find this file there, so it put nothing back."
      : "Drive didn't put it back.";
  }
  if (checkDrive) {
    return "Left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.";
  }
  if (cleanupFailed) {
    return cleanup === "cancel"
      ? "Drive didn't stop its upload yet."
      : "Drive didn't move it to the trash yet.";
  }
  return trashedAt ? "In Drive's trash, where it can be restored for 30 days." : null;
}
