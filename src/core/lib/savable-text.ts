/**
 * Whether the database can hold this text. Postgres keeps UTF-8, which has no zero character and
 * no half of a character (what an emoji cut in two leaves behind); a request that carries either
 * is refused whole. A name a device gives us asks here first, so the person reads which file it
 * is instead of a general error.
 */
export function canBeSaved(text: string): boolean {
  // With the `u` flag a whole pair is one character, so only a half matches.
  return !text.includes("\u0000") && !/\p{Surrogate}/u.test(text);
}
