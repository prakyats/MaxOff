/**
 * Sizes as Google Drive shows them (v4.0 Drive, v4.5 uploads; owner's walk, 10 Dec 2026: the same
 * file read 2.7 MB here and 2.6 MB in Drive): binary steps, 1 KB = 1,024 bytes, with Drive's own
 * labels ("15 GB" of storage is 15 × 1024³ bytes). Pure and dependency-free, for server and browser
 * alike: "5.4 GB", "640 MB", "312 bytes".
 */
export function sizeWords(value: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"] as const;
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${Math.round(size)} bytes`;
  const rounded = size >= 100 ? Math.round(size) : Math.round(size * 10) / 10;
  return `${rounded} ${units[unit]}`;
}

/** "5.4 GB"; "3.1 of 5.4 GB" when both share a unit, else "640 MB of 1.2 GB". */
export function sizeOfWords(done: number, total: number): string {
  const a = sizeWords(done);
  const b = sizeWords(total);
  const [number, unit] = a.split(" ");
  return unit === b.split(" ")[1] ? `${number} of ${b}` : `${a} of ${b}`;
}
