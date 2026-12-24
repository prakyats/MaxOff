"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { UnusedDeleteDialog } from "@/core/ui/composites/unused-delete-dialog";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { Label } from "@/core/ui/primitives/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { Textarea } from "@/core/ui/primitives/textarea";
import { toastResult } from "@/core/ui/toast";

import {
  activateClient,
  assignClientAdmin,
  closeClient,
  deleteDraftClient,
  draftClientUsage,
  pauseClient,
  reactivateClient,
} from "../actions/clients";
import {
  assigneeLabel,
  CLIENT_STATE_NOTES,
  type ClientAssignee,
  type ClientLifecycleAction,
  type ClientState,
} from "../domain/clients";
import { CLIENT_CLOSE_REASON_MAX } from "../domain/limits";

/** What the Owner's client actions need to know about the client. */
export type ClientRef = { id: string; name: string; state: ClientState; adminId: string | null };

/** Who the Owner may give a client to: an active Admin, or himself (v3.0.1). */
export type AdminOption = ClientAssignee;

export type ClientActionKind = ClientLifecycleAction | "admin" | "delete";

const COPY: Record<ClientLifecycleAction, { title: string; description: string; done: string }> = {
  activate: {
    title: "Activate",
    description: "Work can be added to it: projects, items and client-labelled tasks.",
    done: "is active",
  },
  pause: { title: "Pause", description: CLIENT_STATE_NOTES.paused, done: "is paused" },
  close: { title: "Close", description: CLIENT_STATE_NOTES.inactive, done: "is closed" },
  reactivate: {
    title: "Reactivate",
    description: "It becomes Active again, and new work can be added.",
    done: "is active again",
  },
};

/**
 * The window a client's ⋯ opens (WORKFLOWS §4, `clients.manage`; 3.4): the lifecycle moves through their
 * transition functions, each behind a confirmation whose red button names it ("Pause Sharma Weddings");
 * who runs it, whose button names the person ("Make Ravi the Admin", or "Run Sharma Weddings yourself"
 * when the Owner picks themself, v3.0.1); and **Delete** (v1.8 V5a 6c), a draft's alone, whose confirm
 * asks first whether another record uses it (its own edits never count). A move the state does not
 * allow is never offered (`clientMenuMoves`); the functions refuse it anyway. Its code comes as ⋯
 * opens, never with the page (ARCHITECTURE §19).
 */
export function ClientActionDialog({
  kind,
  client,
  admins,
  onClose,
}: {
  kind: ClientActionKind;
  client: ClientRef;
  admins: readonly AdminOption[];
  onClose: () => void;
}) {
  if (kind === "admin") return <AdminDialog client={client} admins={admins} onClose={onClose} />;
  if (kind === "close") return <CloseDialog client={client} onClose={onClose} />;
  if (kind === "delete") return <DeleteDialog client={client} onClose={onClose} />;
  return <MoveDialog kind={kind} client={client} onClose={onClose} />;
}

/** Once deleted, the page is gone: it leaves the dialog's entry, then the Clients list replaces it. */
function DeleteDialog({ client, onClose }: { client: ClientRef; onClose: () => void }) {
  const router = useRouter();
  return (
    <UnusedDeleteDialog
      kind="client"
      name={client.name}
      loadUsage={() => draftClientUsage({ clientId: client.id })}
      onOpenChange={(open) => (open ? undefined : onClose())}
      onConfirm={async () => {
        const result = await deleteDraftClient({ clientId: client.id });
        toastResult(result, { success: `${client.name} deleted` });
        if (!result.ok) return;
        closeOverlaysThen(() => router.replace("/clients", { scroll: false }));
        return false;
      }}
    />
  );
}

const MOVES = {
  activate: activateClient,
  pause: pauseClient,
  reactivate: reactivateClient,
} as const;

function MoveDialog({
  kind,
  client,
  onClose,
}: {
  kind: "activate" | "pause" | "reactivate";
  client: ClientRef;
  onClose: () => void;
}) {
  const copy = COPY[kind];
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={`${copy.title} ${client.name}?`}
      description={copy.description}
      confirmLabel={`${copy.title} ${client.name}`}
      onConfirm={async () => {
        const result = await MOVES[kind]({ clientId: client.id });
        toastResult(result, { success: `${client.name} ${copy.done}` });
      }}
    />
  );
}

function CloseDialog({ client, onClose }: { client: ClientRef; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const id = useId();
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={`Close ${client.name}?`}
      description={COPY.close.description}
      confirmLabel={`Close ${client.name}`}
      onConfirm={async () => {
        const result = await closeClient({ clientId: client.id, reason });
        toastResult(result, { success: `${client.name} ${COPY.close.done}` });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Reason (optional)</Label>
        <Textarea
          id={id}
          value={reason}
          maxLength={CLIENT_CLOSE_REASON_MAX}
          rows={3}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Recorded in the client's history."
        />
      </div>
    </ConfirmDialog>
  );
}

function AdminDialog({
  client,
  admins,
  onClose,
}: {
  client: ClientRef;
  admins: readonly AdminOption[];
  onClose: () => void;
}) {
  const [adminId, setAdminId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const offered = admins.filter((admin) => admin.id !== client.adminId);
  const chosen = offered.find((admin) => admin.id === adminId);
  const current = admins.find((admin) => admin.id === client.adminId);

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={client.adminId ? `Change who runs ${client.name}` : `Choose who runs ${client.name}`}
      description={
        current
          ? current.owner
            ? "You run it now. The Admin you choose sees it at once."
            : `${current.name} runs it now. Whoever you choose sees it at once and ${current.name} no longer does.`
          : "Whoever runs this client looks after its details, contacts, brand and work."
      }
      confirmLabel={
        chosen
          ? chosen.owner
            ? `Run ${client.name} yourself`
            : `Make ${chosen.name} the Admin`
          : "Assign"
      }
      onConfirm={async () => {
        if (!chosen) {
          setProblem("Choose who runs this client.");
          return false;
        }
        const result = await assignClientAdmin({ clientId: client.id, adminId: chosen.id });
        toastResult(result, {
          success: chosen.owner
            ? `You run ${client.name} now`
            : `${chosen.name} runs ${client.name} now`,
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Runs this client</Label>
        {offered.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            There is no one else to choose. Invite an Admin from People first.
          </p>
        ) : (
          <Select
            value={adminId}
            onValueChange={(next) => {
              setAdminId(next);
              setProblem(null);
            }}
          >
            <SelectTrigger id={id} className="w-full" aria-invalid={problem ? true : undefined}>
              <SelectValue placeholder="Choose who runs this client" />
            </SelectTrigger>
            <SelectContent>
              {offered.map((admin) => (
                <SelectItem key={admin.id} value={admin.id}>
                  {assigneeLabel(admin)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {problem ? <ErrorText>{problem}</ErrorText> : null}
      </div>
    </ConfirmDialog>
  );
}
