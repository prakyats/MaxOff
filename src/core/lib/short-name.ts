import { displayName } from "./display-name";

/**
 * Short names for compact people lists (owner 20 Dec 2026: Team today lines, the Upcoming rows'
 * people, People's Today and Next booked words). A person is named by their first name; when two
 * active people share it, the last name's initial is added ("Ravi K", "Ravi S"); when even that
 * clashes, the full name. Person pages, reports and People's name column keep the full name
 * (`displayName`, Kickoff 4 decision 30). Pure.
 *
 * `roster` is the active people's full names; a name outside it (an inactive creator) is still
 * shortened against it.
 */
export function nameShortener(roster: readonly string[]): (name: string) => string {
  const parts = (name: string) => displayName(name, "").split(" ").filter(Boolean);
  const key = (word: string) => word.toLocaleLowerCase();
  const tidy = [...new Set(roster.map((name) => displayName(name, "")).filter(Boolean))];
  const firstCount = new Map<string, number>();
  const initialCount = new Map<string, number>();
  const withInitial = (words: string[]) => {
    const last = words.length > 1 ? words[words.length - 1] : undefined;
    return last ? `${words[0]} ${last.charAt(0).toLocaleUpperCase()}` : (words[0] ?? "");
  };
  for (const name of tidy) {
    const words = parts(name);
    const first = key(words[0] ?? "");
    firstCount.set(first, (firstCount.get(first) ?? 0) + 1);
    const short = key(withInitial(words));
    initialCount.set(short, (initialCount.get(short) ?? 0) + 1);
  }
  return (name: string) => {
    const words = parts(name);
    if (words.length === 0) return displayName(name);
    const full = words.join(" ");
    const inRoster = tidy.includes(full) ? 1 : 0;
    // Others who share the first name (this person counted once when on the roster).
    if ((firstCount.get(key(words[0] ?? "")) ?? 0) - inRoster === 0) return words[0] ?? full;
    const short = withInitial(words);
    if (short === words[0]) return full;
    return (initialCount.get(key(short)) ?? 0) - inRoster === 0 ? short : full;
  };
}
