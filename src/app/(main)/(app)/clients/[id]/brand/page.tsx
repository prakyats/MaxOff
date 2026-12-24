import { redirect } from "next/navigation";

import { assertClientId } from "../client";

/**
 * The old Brand tab's address (3.4). The brand is on a client's About since the calm Clients (owner
 * 23 Dec 2026), so an old link lands there: a redirect that replaces the entry.
 */
export default async function ClientBrandPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<never> {
  const { id } = await params;
  assertClientId(id);
  redirect(`/clients/${id}/about`);
}
