import { InfoIcon } from "lucide-react";
import { type ReactNode, Suspense } from "react";

import { getCurrentMember } from "@/core/auth/server";
import { nameShortener } from "@/core/lib/short-name";
import { checkThenRead } from "@/core/lib/start-early";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TabPages } from "@/core/ui/motion/after-first";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { RoleSwitch } from "@/core/ui/shell/viewer-role";
import { CLIENT_STATE_LABELS, CLIENT_STATE_NOTES } from "@/modules/clients";
import { ClientMenu } from "@/modules/clients/components/client-menu";
import { RecordReadReceipt } from "@/modules/notifications-center";

import { ClientHistoryButton } from "../client-history";
import { ClientTabs } from "../client-nav";
import { loadClient, loadPeople } from "../client";

/** Clients is the parent; Today opens a client too, and back returns there (§14.2 k, 6b.12). */
const BACK = { href: "/clients", label: "Clients", from: [{ path: "/today", label: "Today" }] };

/**
 * A client's page (3.4): one header over its two views (Work and About, the calm Clients, owner
 * 23 Dec 2026) with History in it, the ⋯ menu (Edit details for whoever edits it; who runs it and the
 * lifecycle for the Owner) and, for a Draft, Paused or Inactive client, a banner that names the state
 * and who can change it (kickoff 3 decision 17: those clients stay fully editable). **Under the name,
 * for the Owner only, who runs it** ("Admin Asha"), and the state when it is not Active; an Admin
 * reads neither: the client is theirs, and the banner says its state. **The header and tabs live
 * here** (2.7b), so a tab switch swaps only the view; the tabs need nothing but the id, so they paint
 * at once. The header is drawn at once too, with its back control and History; only its name, that
 * line and ⋯ stream in behind skeletons of themselves.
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
              <span className="flex h-6 items-center md:h-(--title-line)">
                <Skeleton className="h-5 w-40 max-w-full" />
              </span>
            }
          >
            <ClientName id={id} />
          </Suspense>
        }
        // The Owner's second line, at its own height while it streams in (X5+ M7: without it the
        // page below moved 13 px down). A span: the description is a <p>.
        description={
          <RoleSwitch
            variants={{
              owner: (
                <Suspense
                  fallback={
                    <span className="bg-muted inline-block h-3.5 w-24 rounded-md align-middle motion-safe:animate-pulse" />
                  }
                >
                  <ClientRunner id={id} />
                </Suspense>
              ),
              admin: null,
            }}
          />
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
      {/* v3.15 O1 (owner, 10 Dec 2026): a phone's header has no description line, so the Owner's
          second line sits under the title bar. */}
      <RoleSwitch
        variants={{
          owner: (
            <p className="text-muted-foreground -mt-2 mb-2 flex h-5 items-center text-sm md:hidden">
              <Suspense
                fallback={
                  <span className="bg-muted h-3.5 w-24 rounded-md motion-safe:animate-pulse" />
                }
              >
                <ClientRunner id={id} />
              </Suspense>
            </p>
          ),
          admin: null,
        }}
      />
      <ClientTabs clientId={id} />
      {/* Under the tabs, so it never moves them when it streams in. */}
      <Suspense fallback={null}>
        <StateBanner id={id} />
      </Suspense>
      <TabPages>{children}</TabPages>
    </>
  );
}

/** The header's parts that need the client: one `loadClient` read (`cache()`d) for all of them. */
async function ClientName({ id }: { id: string }) {
  const { client } = await loadClient(id);
  return client.name;
}

/**
 * The Owner's line under the name (locked drawing, page 4; the calm Clients, 23 Dec 2026): the state,
 * only when it is not Active, then who runs it, by first name ("Admin Asha"), "You run it" on the
 * Owner's own client, or that nobody does yet. The names come from `loadPeople`, which this layout's ⋯
 * already reads (`cache()`d): no read of its own.
 */
async function ClientRunner({ id }: { id: string }) {
  // The Owner's alone: the shell's switch only draws it, this decides (`cache()`d, no read of its own).
  if ((await getCurrentMember())?.role !== "owner") return null;
  const [{ client }, people] = await checkThenRead(loadClient(id), loadPeople());
  const name = client.adminId ? people.names[client.adminId] : undefined;
  const runner =
    client.adminId === null
      ? "No Admin yet"
      : client.adminId === people.ownerId
        ? "You run it"
        : `Admin ${name ? nameShortener(people.options.map((one) => one.name))(name) : ""}`.trim();
  return (
    <span className="inline-flex max-w-full items-center gap-2 align-top">
      {client.state === "active" ? null : (
        <StatusBadge status={client.state} label={CLIENT_STATE_LABELS[client.state]} />
      )}
      <span className="truncate" data-slot="client-header-runner">
        {runner}
      </span>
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
