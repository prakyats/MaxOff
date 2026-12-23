/** The line into Approvals, for the tasks to decide that are not rows themselves. */
export function toApproveLine(count: number): string {
  return count === 1
    ? "1 task waiting for your approval"
    : `${count} tasks waiting for your approval`;
}
