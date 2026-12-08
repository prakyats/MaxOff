/**
 * Unseen tracing text for a loading skeleton (advisor, 8 Dec 2026): a skeleton streams before the
 * page's permission check, so an Admin briefly receives the Owner's loading screens. It must carry
 * no sample fact, label or money-shaped text, only something that takes the same room: each
 * character becomes "x", the spaces stay (so the lines wrap where the real words do).
 */
export function ghostText(text: string): string {
  return text.replace(/\S/g, "x");
}
