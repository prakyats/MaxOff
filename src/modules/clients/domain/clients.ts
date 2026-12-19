import type { Enums } from "@/core/db";

import type { BrandColor, BrandFont } from "./schemas";

export type ClientState = Enums<"client_state">;

export const CLIENT_STATES = [
  "draft",
  "active",
  "paused",
  "inactive",
] as const satisfies readonly ClientState[];

export const CLIENT_STATE_LABELS: Record<ClientState, string> = {
  draft: "Draft",
  active: "Active",
  paused: "Paused",
  inactive: "Inactive",
};

/** What a state means for the people who open the client (PRODUCT §4.4, shown in its banner). */
export const CLIENT_STATE_NOTES: Record<ClientState, string> = {
  draft: "Not active yet. Assign an Admin and activate it to start work.",
  active: "",
  paused:
    "Paused: everything stays visible and editable, but recurring projects create no new cycles.",
  inactive:
    "Inactive: stays searchable and editable, but no new projects, items or client-labelled tasks until it is reactivated.",
};

/** The record as the app shows it (the Owner sees every one; an Admin their assigned ones). */
export type Client = {
  id: string;
  name: string;
  legalName: string | null;
  state: ClientState;
  adminId: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  driveUrl: string | null;
  requirements: string | null;
  notes: string | null;
  customFields: Record<string, unknown>;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** A row of the client list (3.4): the record and the logo the list shows. */
export type ClientSummary = Client & { logoFileId: string | null };

export type ClientContact = {
  id: string;
  clientId: string;
  name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
  customFields: Record<string, unknown>;
  archivedAt: string | null;
};

export type ClientBrand = {
  clientId: string;
  logoFileId: string | null;
  colors: BrandColor[];
  fonts: BrandFont[];
  toneOfVoice: string | null;
  brandNotes: string | null;
};

export type ClientAdminAssignment = {
  id: string;
  adminId: string;
  assignedBy: string | null;
  fromAt: string;
  toAt: string | null;
};

/** The name and brand basics: what Staff see of a client (ADR-0005, `client_labels`). */
export type ClientLabel = {
  id: string;
  name: string;
  state: ClientState;
  logoFileId: string | null;
  colors: BrandColor[];
  fonts: BrandFont[];
  toneOfVoice: string | null;
  brandNotes: string | null;
};

export type ClientLifecycleAction = "activate" | "pause" | "close" | "reactivate";

/**
 * The lifecycle moves a state allows (WORKFLOWS §4), for the Owner's ⋯ menu (3.4). The functions
 * decide again in the database; this only keeps a screen from offering a move that would be
 * refused.
 */
export function clientLifecycleActions(state: ClientState): readonly ClientLifecycleAction[] {
  switch (state) {
    case "draft":
      return ["activate"];
    case "active":
      return ["pause", "close"];
    case "paused":
      return ["activate", "close"];
    case "inactive":
      return ["reactivate"];
  }
}

/**
 * What the Owner's ⋯ offers (3.4): the state's moves, except Activate while no Admin is
 * assigned (`client_activate` refuses it); the menu offers "Choose who runs it" instead.
 */
export function clientMenuMoves(
  client: Pick<Client, "state" | "adminId">,
): readonly ClientLifecycleAction[] {
  return clientLifecycleActions(client.state).filter(
    (move) => move !== "activate" || client.adminId !== null,
  );
}

export const CLIENT_ACTION_LABELS: Record<ClientLifecycleAction, string> = {
  activate: "Activate",
  pause: "Pause",
  close: "Close",
  reactivate: "Reactivate",
};

/** Sorts by name, case-insensitively; a stable order for lists and pickers. */
export function sortClients<T extends { name: string }>(clients: readonly T[]): T[] {
  return [...clients].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** The `EditableRecord` keys a ⋯ menu starts editing by (3.4). */
export function clientEditKey(clientId: string): string {
  return `client:${clientId}`;
}

/**
 * The list's filters (kickoff 3 decision 18): state, where the Owner's list opens on Active with
 * "All states" first, and the Admin (the Owner's list only), with "No Admin" for drafts.
 */
export const ALL = "all";
export const NO_ADMIN = "none";

export function matchesState(client: Pick<Client, "state">, value: string): boolean {
  return value === ALL || client.state === value;
}

/**
 * The clients the State filter hides that still have open work (v4.7.2, the Owner's audit of
 * 19 Dec 2026: a Draft client with 11 overdue deliverables was out of sight under Active), as the
 * line under the list: "+2 other clients with open work (1 Draft, 1 Paused)". Null when none.
 * Only the State filter counts: the other filters and the search are the viewer's own choice.
 */
export function otherClientsWithWorkLine(
  clients: readonly Pick<Client, "id" | "state">[],
  stateFilter: string,
  openOf: (clientId: string) => number,
): string | null {
  if (stateFilter === ALL) return null;
  const byState = new Map<ClientState, number>();
  for (const client of clients) {
    if (matchesState(client, stateFilter) || openOf(client.id) <= 0) continue;
    byState.set(client.state, (byState.get(client.state) ?? 0) + 1);
  }
  const count = [...byState.values()].reduce((sum, n) => sum + n, 0);
  if (count === 0) return null;
  const parts = CLIENT_STATES.filter((state) => byState.has(state)).map(
    (state) => `${byState.get(state)} ${CLIENT_STATE_LABELS[state]}`,
  );
  return `+${count} other ${count === 1 ? "client" : "clients"} with open work (${parts.join(", ")})`;
}

/**
 * `NO_ADMIN` is the Owner's own clients, "Yours" (v3.0.1 one truth): those with no Admin and
 * those he runs himself (`ownerId`), one choice, never two.
 */
export function matchesAdmin(
  client: Pick<Client, "adminId">,
  value: string,
  ownerId: string | null = null,
): boolean {
  if (value === ALL) return true;
  if (value === NO_ADMIN) return client.adminId === null || client.adminId === ownerId;
  return client.adminId === value;
}

/**
 * Who may run a client (v3.0.1, owner 2026-11-30, #89 7275905224): an active Admin, or the Owner
 * himself (`owner`). Offered only to the Owner (`clients.manage`), in every picker that names who
 * runs a client; the database checks it again (`app.client_check_admin`).
 */
export type ClientAssignee = { id: string; name: string; owner?: boolean };

/** "Ravi Kumar", or "Prishit Shah (Owner)" for the Owner. */
export function assigneeLabel(assignee: Pick<ClientAssignee, "name" | "owner">): string {
  return assignee.owner ? `${assignee.name} (Owner)` : assignee.name;
}

/**
 * The people a client can be given to, from the directory: the active Owner first, then the
 * active Admins by name. `except` leaves one person out (a hand-over's departing Admin).
 */
export function clientAssignees(
  members: readonly { id: string; fullName: string; role: string; status: string }[],
  except?: string,
): ClientAssignee[] {
  const active = members.filter((member) => member.status === "active" && member.id !== except);
  const owner = active
    .filter((member) => member.role === "owner")
    .map((member) => ({ id: member.id, name: member.fullName, owner: true }));
  const admins = active
    .filter((member) => member.role === "admin")
    .map((member) => ({ id: member.id, name: member.fullName }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...owner, ...admins];
}
