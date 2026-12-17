/** "Show 200 more of 557", or "Show the other 58" when that is all of them (walk nit a). */
export function showMoreWords(step: number, left: number): string {
  return left <= step ? `Show the other ${left}` : `Show ${step} more of ${left}`;
}
