import { type Api } from "./as-member";

/**
 * What the Owner's walk of the calm Clients uses on staging: `calm-clients-items.walk.ts` makes it,
 * `calm-clients-steps.walk.ts` walks the Owner's own steps on it, `calm-clients-clear.walk.ts` closes it.
 */
/** The test Admin's client, so an Admin runs it. */
export const CLIENT = "WALK calm client";
export const CONTACT = "Asha Test";
/** A client the Owner runs, with one project of two deliverables: its buttons are on the page. */
export const OWN_CLIENT = "WALK client you run";
export const OWN_PROJECT = "WALK posts";
export const OWN_ITEMS = ["WALK post 1", "WALK post 2"] as const;
/** Monthly, four deliverables: one late, one due today, one tomorrow, one with no date; and one done. */
export const PROJECT = "WALK reels";
export const LATE = "WALK reel · late";
export const TODAY = "WALK reel · today";
export const TOMORROW = "WALK reel · tomorrow";
export const NO_DATE = "WALK reel · no date";
export const DONE = "WALK reel · done";
/** Made up, for a client that is no one's. */
export const AMOUNT = 12_000;

export async function walkClient(api: Api, name = CLIENT): Promise<string | undefined> {
  const [row] = await api<{ id: string }[]>(
    `clients?name=eq.${encodeURIComponent(name)}&state=neq.inactive&select=id`,
  );
  return row?.id;
}

export async function walkProject(
  api: Api,
  client: string,
  name = PROJECT,
): Promise<string | undefined> {
  const [row] = await api<{ id: string }[]>(
    `projects?client_id=eq.${client}&name=eq.${encodeURIComponent(name)}&select=id`,
  );
  return row?.id;
}
