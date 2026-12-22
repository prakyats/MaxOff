/**
 * Which folded parts of a screen are open in full, in the address (`/today?all=attention`): a view
 * control's own place (ARCHITECTURE §14.2 d), replaced and never history, so Back from a row in one finds
 * it open and the row where it was. Read by the part itself; a link may open one too.
 */
const OPEN_PARAM = "all";

/** The ids of the parts open in full. */
export function openParts(params: { get(name: string): string | null }): string[] {
  return (params.get(OPEN_PARAM) ?? "").split(",").filter(Boolean);
}

/** `href` with `part` open in full, or folded again, whatever else it says. */
export function withPart(href: string, part: string, open = true): string {
  // The base only lets a path be read: it never appears in the answer.
  const url = new URL(href, "http://app");
  const others = openParts(url.searchParams).filter((id) => id !== part);
  const parts = open ? [...others, part] : others;
  if (parts.length > 0) url.searchParams.set(OPEN_PARAM, parts.join(","));
  else url.searchParams.delete(OPEN_PARAM);
  // The commas as they are: a list, not a value to escape.
  return `${url.pathname}${url.search.replaceAll("%2C", ",")}${url.hash}`;
}
