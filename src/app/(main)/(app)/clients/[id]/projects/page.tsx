import { redirect } from "next/navigation";

import { assertClientId } from "../client";

/**
 * The old Projects tab's address (7.3). A client's projects are on its page since the calm Clients
 * (owner 23 Dec 2026: two tabs, Work and About), so a bookmark, or an app reopened where it was left,
 * lands there: a redirect that replaces the entry, so Back never stops on it. Every notice opens a
 * project's own page (`/clients/<id>/projects/<project>`), which never moved.
 */
export default async function ClientProjectsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<never> {
  const { id } = await params;
  assertClientId(id);
  redirect(`/clients/${id}`);
}
