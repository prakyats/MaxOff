/**
 * The Owner's Select and Add deliverable, asked for in the project's ⋯ and answered by the list
 * (`CycleItems`), which draws them itself for an Admin (the calm Clients, owner 23 Dec 2026). The header
 * and the list are separate components, so they meet by this key (`core/ui/edit/edit-requests`).
 */
export type DeliverablesRequest = "select" | "add";

export function deliverablesKey(cycleId: string, what: DeliverablesRequest): string {
  return `deliverables:${what}:${cycleId}`;
}
