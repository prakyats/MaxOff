import { InfoIcon } from "lucide-react";
import { type ReactNode, Suspense } from "react";

import { checkThenRead } from "@/core/lib/start-early";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { CLIENT_STATE_LABELS, CLIENT_STATE_NOTES } from "@/modules/clients";
import { ClientMenu } from "@/modules/clients/components/client-menu";
import { RecordReadReceipt } from "@/modules/notifications-center";

import { ClientHistoryButton } from "../client-history";
import { ClientTabs } from "../client-nav";
import { loadClient, loadPeople } from "../client";

/** Clients is the parent; Today opens a client too, and back returns there (§14.2 k, 6b.12). */
const BACK = { href: "/clients", label: "Clients", from: [{ path: "/today", label: "Today" }] };

/**
 * A client's page (3.4): one header over its views (Overview, Projects, Brand) with History in it, with the state,
 * the ⋯ menu (Edit details for whoever edits it; the Admin and the lifecycle for the Owner) and,
 * for a Draft, Paused or Inactive client, a banner that names the state and who can change it
 * (kickoff 3 decision 17: those clients stay fully editable). **The header and tabs live here**
 * (2.7b), so a tab switch swaps only the view; the tabs need nothing but the id, so they paint
 * at once. The header is drawn at once too, with its back control and History; only its name,
 * state and ⋯ stream in behind skeletons of themselves.
 */
export default async function ClientLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <>
      <Suspense fallback={null}>
        <RecordReadReceipt entity="clients" id={id} />
      </Suspense>
      {/* The header itself, its back control, History and the bell are drawn at once and never
          swapped: only the name, the state chip and ⋯ stream in, each behind a skeleton of itself.
          A tap on back while the client loads (before hydration too) lands on the element that
          stays, so it is never lost to the swap (fix-stable-back, 26 Nov 2026). */}
      <PageHeader
        // The title's own line height (24 px, 32 from md), as the project's loading screen.
        title={
          <Suspense
            fallback={
              <span className="flex h-6 items-center md:h-8">
                <Skeleton className="h-5 w-40 max-w-full" />
              </span>
            }
          >
            <ClientName id={id} />
          </Suspense>
        }
        // The state chip's line under the name (X5+ M7: without it the page below moved 13 px
        // down when the header streamed in). A span: the description is a <p>.
        description={
          <Suspense
            fallback={
              <span className="inline-flex items-center gap-2 align-middle">
                <span className="bg-muted inline-block h-5 w-16 rounded-full motion-safe:animate-pulse" />
                <span className="bg-muted inline-block h-3.5 w-24 rounded-md motion-safe:animate-pulse" />
              </span>
            }
          >
            <ClientState id={id} />
          </Suspense>
        }
        back={BACK}
        // History, then ⋯: the one detail-header anatomy (v1.8 consistency sweep); the old
        // Activity tab's path opens the sheet (`?history=1`).
        className="flex-wrap"
        menu={
          <>
            {/* Reads the history only when it opens, never with this layout (P2 item 6). */}
            <ClientHistoryButton clientId={id} />
            <Suspense fallback={null}>
              <ClientMenuFor id={id} />
            </Suspense>
          </>
        }
      />
      {/* v3.15 O1 (owner, 10 Dec 2026): a phone's header has no description line, so the state
          and who runs it sit under the title bar: "Active · Admin Lata". */}
      <p className="text-muted-foreground -mt-2 mb-2 flex h-5 items-center text-sm md:hidden">
        <Suspense
          fallback={<span className="bg-muted h-3.5 w-36 rounded-md motion-safe:animate-pulse" />}
        >
          <ClientStateLine id={id} />
        </Suspense>
      </p>
      <ClientTabs clientId={id} />
      {/* Under the tabs, so it never moves them when it streams in. */}
      <Suspense fallback={null}>
        <StateBanner id={id} />
      </Suspense>
      {children}
    </>
  );
}

/** The header's parts that need the client: one `loadClient` read (`cache()`d) for all of them. */
async function ClientName({ id }: { id: string }) {
  const { client } = await loadClient(id);
  return client.name;
}

/**
 * The state chip, then "Admin ‹name›" (locked drawing, page 4; owner 10 Dec 2026: the Admin's name
 * only, no project count). The names come from `loadPeople`, which this layout's ⋯ already reads
 * (`cache()`d): no read of its own. A client the Owner runs himself, or with no Admin, shows the
 * chip alone.
 */
async function ClientState({ id }: { id: string }) {
  const [{ client }, people] = await checkThenRead(loadClient(id), loadPeople());
  const admin =
    client.adminId && client.adminId !== people.ownerId ? people.names[client.adminId] : undefined;
  return (
    <span className="inline-flex max-w-full items-center gap-2 align-middle">
      <StatusBadge status={client.state} label={CLIENT_STATE_LABELS[client.state]} />
      {admin ? (
        <span className="truncate" data-slot="client-header-admin">
          Admin {admin}
        </span>
      ) : null}
    </span>
  );
}

/** v3.15 O1: the phone's line under the title: "Active · Admin Lata" (the state alone without one). */
async function ClientStateLine({ id }: { id: string }) {
  const [{ client }, people] = await checkThenRead(loadClient(id), loadPeople());
  const admin =
    client.adminId && client.adminId !== people.ownerId ? people.names[client.adminId] : undefined;
  return (
    <span className="truncate" data-slot="client-header-line">
      {CLIENT_STATE_LABELS[client.state]}
      {admin ? ` · Admin ${admin}` : ""}
    </span>
  );
}

/** ⋯, only for whoever edits the client; the Admins it offers are read after the access check. */
async function ClientMenuFor({ id }: { id: string }) {
  const [{ viewer, client, canManage, canEdit }, { assignees }] = await checkThenRead(
    loadClient(id),
    loadPeople(),
  );
  if (!canEdit) return null;
  return (
    <ClientMenu
      client={{ id: client.id, name: client.name, state: client.state, adminId: client.adminId }}
      canManage={canManage}
      canDelete={viewer.role === "owner"}
      admins={canManage ? assignees : []}
    />
  );
}

async function StateBanner({ id }: { id: string }) {
  const { client, canManage } = await loadClient(id);
  const note = CLIENT_STATE_NOTES[client.state];
  if (!note) return null;
  return (
    <p
      role="status"
      data-slot="client-state-banner"
      data-state={client.state}
      className="border-border bg-muted/50 mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
    >
      <InfoIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {note}{" "}
        <span className="text-muted-foreground">
          {canManage ? "Change it from ⋯." : "Only the Owner can change this."}
        </span>
      </span>
    </p>
  );
}
