/**
 * A file's name split for one line: the start, which the screen cuts with "…" where it runs out of room,
 * and the last `tail` characters, always shown, so the ending and the extension stay visible
 * ("VID_2026_…_01.mp4"). Null for a name short enough to show as it is. Pure.
 */
export function splitName(name: string, tail = 12): { head: string; tail: string } | null {
  const chars = Array.from(name);
  if (chars.length <= tail + 8) return null;
  return { head: chars.slice(0, -tail).join(""), tail: chars.slice(-tail).join("") };
}

/**
 * The places a long file name may break when it is shown whole: after "_", "-" or a full stop, never
 * inside the extension, and "v1 - " stays with the name it belongs to.
 */
export function breakableName(name: string): string[] {
  const version = /^(v\d+) - (?=.)/.exec(name);
  const rest = version ? name.slice(version[0].length) : name;
  // Each piece ends with its own "_", "-" or full stops.
  const parts = rest.match(/[^_.-]*[_.-]+|[^_.-]+/g) ?? [];
  const last = parts.length - 1;
  // "clip.mp4": the ending stays with what comes before its full stop.
  if (last > 0 && parts[last - 1]!.endsWith(".") && /^[a-z0-9]{2,5}$/i.test(parts[last]!)) {
    parts.splice(last - 1, 2, parts[last - 1]! + parts[last]!);
  }
  if (version) parts[0] = `${version[1]}\u00a0-\u00a0${parts[0] ?? ""}`;
  return parts;
}
