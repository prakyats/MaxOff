"use client";

import { MoreHorizontalIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { requestEdit } from "@/core/ui/edit/edit-requests";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";

import { CLIENT_ACTION_LABELS, clientEditKey, clientMenuMoves } from "../domain/clients";

import type { AdminOption, ClientActionKind, ClientRef } from "./client-action-dialogs";

/** Its windows (fields, a select, confirmations) are no part of the page: asked for as ⋯ opens. */
const loadDialogs = () => import("./client-action-dialogs");
const ClientActionDialog = dynamic(
  () => loadDialogs().then((module) => module.ClientActionDialog),
  { ssr: false },
);

/**
 * The ⋯ menu in a client's page header (3.4): **Edit details** (the edit pattern on About; from Work
 * it switches to About first with a replace, the tabs being views of one screen, §14.2 d), and for the
 * Owner the Admin and the lifecycle (`clients.manage`). A
 * layer like every menu (§14.2 a). An Admin's menu holds only Edit details.
 * **Delete** (v1.8 V5a 6c) is the Owner's, on a draft only (`canDelete`).
 * What the others open (`ClientActionDialog`) loads as the menu opens, while it is read, so the tap on a
 * line waits for nothing.
 */
export function ClientMenu({
  client,
  canManage,
  canDelete = false,
  admins,
}: {
  client: ClientRef;
  canManage: boolean;
  /** The Owner's Delete of a draft nothing ever pointed at (V5a 6c). */
  canDelete?: boolean;
  admins: readonly AdminOption[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [asked, setAsked] = useState<ClientActionKind | null>(null);
  const about = `/clients/${client.id}/about`;
  const moves = canManage ? clientMenuMoves(client) : [];
  const deletable = canDelete && client.state === "draft";

  function edit() {
    requestEdit(clientEditKey(client.id));
    if (pathname !== about) {
      closeOverlaysThen(() => router.replace(about, { scroll: false }));
    }
  }

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          // Edit alone (an Admin's menu) opens no window.
          if (open && canManage) void loadDialogs().catch(() => undefined);
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${client.name}`}
            data-slot="client-menu"
            className="size-11 md:size-8"
          >
            <MoreHorizontalIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48" title={client.name}>
          <DropdownMenuItem onSelect={edit}>Edit details</DropdownMenuItem>
          {canManage ? (
            <DropdownMenuItem onSelect={() => setAsked("admin")}>
              {client.adminId ? "Change who runs it" : "Choose who runs it"}
            </DropdownMenuItem>
          ) : null}
          {moves
            .filter((move) => move !== "close")
            .map((move) => (
              <DropdownMenuItem key={move} onSelect={() => setAsked(move)}>
                {CLIENT_ACTION_LABELS[move]}
              </DropdownMenuItem>
            ))}
          {moves.includes("close") ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setAsked("close")}>
                Close
              </DropdownMenuItem>
            </>
          ) : null}
          {deletable ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setAsked("delete")}>
                Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {asked ? (
        <ClientActionDialog
          kind={asked}
          client={client}
          admins={admins}
          onClose={() => setAsked(null)}
        />
      ) : null}
    </>
  );
}
