/**
 * Unseen tracing text for a loading skeleton (advisor, 8 Dec 2026): a skeleton streams before the
 * page's permission check, so an Admin briefly receives the Owner's loading screens. It must carry
 * no sample fact, label or money-shaped text, only something that takes the same room: each
 * character becomes "x", the spaces stay (so the lines wrap where the real words do).
 */
export function ghostText(text: string): string {
  // Capitals stay wide ("X"), the "·" separator stays, everything else (letters, digits, ₹, commas)
  // is an "x": close to the real words' width, so the unseen lines wrap where the real ones do.
  return text.replace(/[^\s·]/g, (char) => (/\p{Lu}/u.test(char) ? "X" : "x"));
}
