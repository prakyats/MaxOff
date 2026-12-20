/**
 * A sidebar label (a nav row's, Help's): it fades while the sidebar changes width (`data-quiet`,
 * `sidebar-rail.ts`) and is screen-reader text in the rail, so the icon keeps it as its name
 * (owner 20 Dec 2026); transparent there too, so expanding starts it from nothing. Shared by the server-drawn sidebar and the client nav list.
 */
export const SIDEBAR_LABEL =
  "truncate transition-opacity duration-[120ms] group-data-[quiet]/sidebar:opacity-0 group-data-[state=rail]/sidebar:sr-only group-data-[state=rail]/sidebar:opacity-0 motion-reduce:transition-none";
